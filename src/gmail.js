import { CATEGORIES } from "./config.js";

const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export function getAuthToken(interactive = false) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (!token) {
        reject(new Error("No OAuth token returned"));
      } else {
        resolve(token);
      }
    });
  });
}

export function removeCachedAuthToken(token) {
  return new Promise((resolve) => {
    chrome.identity.removeCachedAuthToken({ token }, () => resolve());
  });
}

async function gmailFetch(path, options = {}, interactive = false) {
  let token = await getAuthToken(interactive);
  const doRequest = (authToken) =>
    fetch(`${GMAIL_API_BASE}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

  let res = await doRequest(token);
  if (res.status === 401) {
    await removeCachedAuthToken(token);
    token = await getAuthToken(interactive);
    res = await doRequest(token);
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail API ${res.status}: ${errText}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

export async function ensureCategoryLabels(interactive = false) {
  const listData = await gmailFetch("/labels", {}, interactive);
  const existing = new Map((listData.labels || []).map((l) => [l.name, l.id]));
  const labelMap = {};

  for (const cat of CATEGORIES) {
    if (existing.has(cat.gmailLabel)) {
      labelMap[cat.id] = existing.get(cat.gmailLabel);
    } else {
      const created = await gmailFetch(
        "/labels",
        {
          method: "POST",
          body: JSON.stringify({
            name: cat.gmailLabel,
            labelListVisibility: "labelShow",
            messageListVisibility: "show"
          })
        },
        interactive
      );
      labelMap[cat.id] = created.id;
    }
  }
  return labelMap;
}

function decodeBase64Url(data) {
  if (!data) return "";
  const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
  try {
    const binStr = atob(base64);
    const bytes = Uint8Array.from(binStr, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}

function stripHtml(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function findBodyText(payload) {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.parts && payload.parts.length > 0) {
    for (const part of payload.parts) {
      const text = findBodyText(part);
      if (text) return text;
    }
  }
  if (payload.mimeType === "text/html" && payload.body?.data) {
    return stripHtml(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  return "";
}

export function extractEmailData(msg) {
  const headers = msg.payload?.headers || [];
  const getHeader = (name) =>
    headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

  const rawBody = findBodyText(msg.payload) || msg.snippet || "";
  const bodyText = rawBody.replace(/\s+/g, " ").trim().slice(0, 2800);

  return {
    id: msg.id,
    threadId: msg.threadId,
    subject: getHeader("Subject") || "(No Subject)",
    from: getHeader("From") || "Unknown Sender",
    date: getHeader("Date") || new Date(Number(msg.internalDate || Date.now())).toISOString(),
    internalDate: Number(msg.internalDate || Date.now()),
    snippet: msg.snippet || "",
    bodyText,
    labelIds: msg.labelIds || [],
    isUnread: (msg.labelIds || []).includes("UNREAD")
  };
}

export async function fetchNewInboxMessages(seenIdSet, interactive = false) {
  const isFirstScan = seenIdSet.size === 0;
  const pageSize = isFirstScan ? 30 : 50;
  const safetyCap = isFirstScan ? 30 : 500;

  const newRefs = [];
  let pageToken = null;
  let reachedKnown = false;

  while (!reachedKnown && newRefs.length < safetyCap) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const listRes = await gmailFetch(
      `/messages?q=${encodeURIComponent("in:inbox")}&maxResults=${pageSize}${tokenParam}`,
      {},
      interactive
    );

    const refs = listRes.messages || [];
    if (refs.length === 0) break;

    for (const ref of refs) {
      if (seenIdSet.has(ref.id)) {
        reachedKnown = true;
        break;
      }
      newRefs.push(ref);
      if (newRefs.length >= safetyCap) break;
    }

    if (isFirstScan || !listRes.nextPageToken) break;
    pageToken = listRes.nextPageToken;
  }

  if (newRefs.length === 0) return [];

  // Fetch full message details in batches of 10 to avoid rate spikes
  const detailed = [];
  for (let i = 0; i < newRefs.length; i += 10) {
    const chunk = newRefs.slice(i, i + 10);
    const results = await Promise.all(
      chunk.map((ref) => gmailFetch(`/messages/${ref.id}?format=full`, {}, interactive))
    );
    detailed.push(...results);
  }
  return detailed.map(extractEmailData);
}

export async function applyGmailLabel(messageId, labelId) {
  return gmailFetch(`/messages/${messageId}/modify`, {
    method: "POST",
    body: JSON.stringify({ addLabelIds: [labelId] })
  });
}

export async function trashMessage(messageId) {
  return gmailFetch(`/messages/${messageId}/trash`, { method: "POST" });
}

export async function archiveMessage(messageId) {
  return gmailFetch(`/messages/${messageId}/modify`, {
    method: "POST",
    body: JSON.stringify({ removeLabelIds: ["INBOX"] })
  });
}

export async function markAsRead(messageId) {
  return gmailFetch(`/messages/${messageId}/modify`, {
    method: "POST",
    body: JSON.stringify({ removeLabelIds: ["UNREAD"] })
  });
}

export async function batchMarkAsRead(messageIds) {
  if (!messageIds.length) return;
  return gmailFetch("/messages/batchModify", {
    method: "POST",
    body: JSON.stringify({
      ids: messageIds,
      removeLabelIds: ["UNREAD"]
    })
  });
}

export async function batchTrashMessages(messageIds) {
  if (!messageIds.length) return;
  return gmailFetch("/messages/batchModify", {
    method: "POST",
    body: JSON.stringify({
      ids: messageIds,
      addLabelIds: ["TRASH"],
      removeLabelIds: ["INBOX"]
    })
  });
}

export async function batchArchiveMessages(messageIds) {
  if (!messageIds.length) return;
  return gmailFetch("/messages/batchModify", {
    method: "POST",
    body: JSON.stringify({
      ids: messageIds,
      removeLabelIds: ["INBOX"]
    })
  });
}
