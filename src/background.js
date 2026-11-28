import {
  addSeenIds,
  CATEGORY_MAP,
  getCachedEmails,
  getSeenIds,
  getSettings,
  saveCachedEmails,
  updateScanState
} from "./config.js";
import { classifyEmailWithGemini } from "./gemini.js";
import {
  applyGmailLabel,
  archiveMessage,
  batchArchiveMessages,
  batchMarkAsRead,
  batchTrashMessages,
  ensureCategoryLabels,
  fetchNewInboxMessages,
  markAsRead,
  trashMessage
} from "./gmail.js";
import { formatEmailAlertHtml, sendTelegramMessage } from "./telegram.js";

const ALARM_NAME = "facultyMailScan";

async function scheduleAlarm() {
  const settings = await getSettings();
  const minutes = Math.max(1, Number(settings.pollIntervalMinutes) || 5);
  await chrome.alarms.clear(ALARM_NAME);
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: minutes });
}

async function updateBadge(emails) {
  const urgentCount = emails.filter(
    (e) =>
      e.ai &&
      (e.ai.importance === "high" || e.ai.is_event_to_register) &&
      e.isUnread
  ).length;

  await chrome.action.setBadgeText({
    text: urgentCount > 0 ? String(urgentCount) : ""
  });
  await chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
}

function showDesktopNotification(email, ai) {
  const catTitle = CATEGORY_MAP[ai.category]?.title || "Important Email";
  const prefix = ai.is_event_to_register ? "🎟️ Event to Register" : `🚨 ${catTitle}`;
  const notifId = `email:${email.threadId}:${Date.now()}`;

  chrome.notifications.create(notifId, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("assets/icon128.png"),
    title: `${prefix}: ${email.subject}`,
    message: ai.summary || email.snippet,
    priority: 2
  });
}

export async function runEmailScan(interactive = false) {
  const settings = await getSettings();
  if (!settings.geminiApiKey) {
    const err = "Please add your Gemini API key in Settings first.";
    await updateScanState({ isScanning: false, lastError: err });
    return { ok: false, error: err };
  }

  await updateScanState({ isScanning: true, lastError: null });

  try {
    const [existingCached, seenIds] = await Promise.all([getCachedEmails(), getSeenIds()]);
    const existingMap = new Map(existingCached.map((e) => [e.id, e]));
    const seenIdSet = new Set(seenIds);

    const newMessages = await fetchNewInboxMessages(seenIdSet, interactive);

    let labelMap = null;
    if (settings.autoLabelGmail && newMessages.length > 0) {
      labelMap = await ensureCategoryLabels(interactive);
    }

    const newlyProcessed = [];
    let newlyClassified = 0;

    for (const msg of newMessages) {
      const prev = existingMap.get(msg.id);
      if (prev && prev.ai) {
        newlyProcessed.push({ ...msg, ai: prev.ai, notified: prev.notified });
        continue;
      }

      const ai = await classifyEmailWithGemini(msg, settings);
      newlyClassified += 1;

      if (settings.autoLabelGmail && labelMap && labelMap[ai.category]) {
        try {
          await applyGmailLabel(msg.id, labelMap[ai.category]);
        } catch (labelErr) {
          console.warn("Failed to apply Gmail label:", labelErr);
        }
      }

      const shouldNotify = ai.importance === "high" || ai.is_event_to_register;
      if (shouldNotify) {
        if (settings.desktopNotifications) {
          showDesktopNotification(msg, ai);
        }
        if (settings.telegramEnabled && settings.telegramBotToken && settings.telegramChatId) {
          try {
            await sendTelegramMessage(
              settings.telegramBotToken,
              settings.telegramChatId,
              formatEmailAlertHtml(msg, ai)
            );
          } catch (tgErr) {
            console.warn("Telegram alert failed:", tgErr);
          }
        }
      }

      newlyProcessed.push({ ...msg, ai, notified: shouldNotify });
    }

    const mergedMap = new Map(existingCached.map((e) => [e.id, e]));
    for (const item of newlyProcessed) {
      mergedMap.set(item.id, item);
    }

    const updatedList = Array.from(mergedMap.values()).sort(
      (a, b) => b.internalDate - a.internalDate
    );

    await addSeenIds(newMessages.map((m) => m.id));
    await saveCachedEmails(updatedList);
    await updateBadge(updatedList);
    await updateScanState({
      isScanning: false,
      lastScanAt: Date.now(),
      lastError: null
    });

    return { ok: true, total: updatedList.length, newlyClassified };
  } catch (err) {
    const msg = err?.message || String(err);
    await updateScanState({ isScanning: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

async function removeFromCache(ids) {
  const idSet = new Set(ids);
  const cached = await getCachedEmails();
  const next = cached.filter((e) => !idSet.has(e.id));
  await saveCachedEmails(next);
  await updateBadge(next);
  return next;
}

async function markReadInCache(ids) {
  const idSet = new Set(ids);
  const cached = await getCachedEmails();
  const next = cached.map((e) => (idSet.has(e.id) ? { ...e, isUnread: false } : e));
  await saveCachedEmails(next);
  await updateBadge(next);
  return next;
}

chrome.runtime.onInstalled.addListener(() => {
  scheduleAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  scheduleAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    runEmailScan(false);
  }
});

chrome.notifications.onClicked.addListener((notifId) => {
  if (notifId.startsWith("email:")) {
    const parts = notifId.split(":");
    const threadId = parts[1];
    if (threadId) {
      chrome.tabs.create({ url: `https://mail.google.com/mail/u/0/#inbox/${threadId}` });
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "SCAN_NOW": {
        const res = await runEmailScan(true);
        sendResponse(res);
        break;
      }
      case "UPDATE_ALARM": {
        await scheduleAlarm();
        sendResponse({ ok: true });
        break;
      }
      case "TRASH_EMAIL": {
        await trashMessage(message.id);
        await removeFromCache([message.id]);
        sendResponse({ ok: true });
        break;
      }
      case "ARCHIVE_EMAIL": {
        await archiveMessage(message.id);
        await removeFromCache([message.id]);
        sendResponse({ ok: true });
        break;
      }
      case "MARK_READ": {
        await markAsRead(message.id);
        await markReadInCache([message.id]);
        sendResponse({ ok: true });
        break;
      }
      case "BATCH_MARK_READ": {
        await batchMarkAsRead(message.ids || []);
        await markReadInCache(message.ids || []);
        sendResponse({ ok: true });
        break;
      }
      case "BATCH_TRASH": {
        await batchTrashMessages(message.ids || []);
        await removeFromCache(message.ids || []);
        sendResponse({ ok: true });
        break;
      }
      case "BATCH_ARCHIVE": {
        await batchArchiveMessages(message.ids || []);
        await removeFromCache(message.ids || []);
        sendResponse({ ok: true });
        break;
      }
      case "TEST_TELEGRAM": {
        await sendTelegramMessage(
          message.botToken,
          message.chatId,
          "✅ <b>InboxPilot</b>: Telegram alerts are connected and working!"
        );
        sendResponse({ ok: true });
        break;
      }
      default:
        sendResponse({ ok: false, error: "Unknown message type" });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });
  return true;
});
