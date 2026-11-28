import { getSettings, saveSettings, updateScanState } from "./config.js";

const fields = {
  geminiApiKey: document.getElementById("geminiApiKey"),
  geminiModel: document.getElementById("geminiModel"),
  userProfile: document.getElementById("userProfile"),
  autoLabelGmail: document.getElementById("autoLabelGmail"),
  pollIntervalMinutes: document.getElementById("pollIntervalMinutes"),
  desktopNotifications: document.getElementById("desktopNotifications"),
  telegramEnabled: document.getElementById("telegramEnabled"),
  telegramBotToken: document.getElementById("telegramBotToken"),
  telegramChatId: document.getElementById("telegramChatId")
};

const saveBtn = document.getElementById("saveBtn");
const saveStatus = document.getElementById("saveStatus");
const testTelegramBtn = document.getElementById("testTelegramBtn");
const telegramStatus = document.getElementById("telegramStatus");

async function load() {
  const s = await getSettings();
  fields.geminiApiKey.value = s.geminiApiKey;
  fields.geminiModel.value = s.geminiModel;
  fields.userProfile.value = s.userProfile;
  fields.autoLabelGmail.checked = Boolean(s.autoLabelGmail);
  fields.pollIntervalMinutes.value = s.pollIntervalMinutes;
  fields.desktopNotifications.checked = Boolean(s.desktopNotifications);
  fields.telegramEnabled.checked = Boolean(s.telegramEnabled);
  fields.telegramBotToken.value = s.telegramBotToken;
  fields.telegramChatId.value = s.telegramChatId;
}

saveBtn.addEventListener("click", async () => {
  await saveSettings({
    geminiApiKey: fields.geminiApiKey.value.trim(),
    geminiModel: fields.geminiModel.value,
    userProfile: fields.userProfile.value.trim(),
    autoLabelGmail: fields.autoLabelGmail.checked,
    pollIntervalMinutes: Math.max(1, Number(fields.pollIntervalMinutes.value) || 5),
    desktopNotifications: fields.desktopNotifications.checked,
    telegramEnabled: fields.telegramEnabled.checked,
    telegramBotToken: fields.telegramBotToken.value.trim(),
    telegramChatId: fields.telegramChatId.value.trim()
  });

  await updateScanState({ lastError: null });
  await chrome.runtime.sendMessage({ type: "UPDATE_ALARM" });
  saveStatus.textContent = "Saved!";
  setTimeout(() => {
    saveStatus.textContent = "";
  }, 2500);
});

testTelegramBtn.addEventListener("click", async () => {
  telegramStatus.textContent = "Sending...";
  telegramStatus.style.color = "#64748b";
  const res = await chrome.runtime.sendMessage({
    type: "TEST_TELEGRAM",
    botToken: fields.telegramBotToken.value.trim(),
    chatId: fields.telegramChatId.value.trim()
  });
  if (res?.ok) {
    telegramStatus.textContent = "Sent! Check your Telegram.";
    telegramStatus.style.color = "#16a34a";
  } else {
    telegramStatus.textContent = `Error: ${res?.error || "Failed"}`;
    telegramStatus.style.color = "#dc2626";
  }
});

load();
