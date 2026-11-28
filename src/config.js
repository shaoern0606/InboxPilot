export const CATEGORIES = [
  {
    id: "events",
    title: "Events & Registration",
    gmailLabel: "AI/Events & Registration",
    color: "#7c3aed",
    bgLight: "#f5f3ff",
    description: "Workshops, talks, hackathons, career fairs, or events you can register for."
  },
  {
    id: "important",
    title: "Important & Action",
    gmailLabel: "AI/Important & Action",
    color: "#dc2626",
    bgLight: "#fef2f2",
    description: "Urgent deadlines, personal requests, or messages requiring your response."
  },
  {
    id: "academic",
    title: "Academic & Coursework",
    gmailLabel: "AI/Academic & Coursework",
    color: "#2563eb",
    bgLight: "#eff6ff",
    description: "Course updates, assignments, exams, research, or academic advising."
  },
  {
    id: "announcements",
    title: "Announcements",
    gmailLabel: "AI/Announcements",
    color: "#d97706",
    bgLight: "#fffbeb",
    description: "General faculty newsletters, campus updates, and informational notices."
  },
  {
    id: "low_priority",
    title: "Low Priority",
    gmailLabel: "AI/Low Priority",
    color: "#64748b",
    bgLight: "#f8fafc",
    description: "Unrelated department blasts, promotions, or emails safe to archive/delete."
  }
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export const DEFAULT_SETTINGS = {
  geminiApiKey: "",
  geminiModel: "gemini-3.5-flash-lite",
  userProfile:
    "I am a university student. I care deeply about events I can register for (workshops, talks, hackathons, career fairs), scholarships, internship opportunities, course/exam deadlines, and messages directly relevant to me. General faculty blasts or unrelated department notices are low priority.",
  pollIntervalMinutes: 5,
  autoLabelGmail: true,
  desktopNotifications: true,
  telegramEnabled: false,
  telegramBotToken: "",
  telegramChatId: ""
};

export async function getSettings() {
  const data = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
}

export async function saveSettings(newSettings) {
  const merged = { ...(await getSettings()), ...newSettings };
  await chrome.storage.local.set({ settings: merged });
  return merged;
}

export async function getCachedEmails() {
  const data = await chrome.storage.local.get("cachedEmails");
  return data.cachedEmails || [];
}

export async function saveCachedEmails(emails) {
  // Keep up to 300 most recent triaged emails in local storage
  const trimmed = emails.slice(0, 300);
  await chrome.storage.local.set({ cachedEmails: trimmed });
  return trimmed;
}

export async function getScanState() {
  const data = await chrome.storage.local.get("scanState");
  return data.scanState || { lastScanAt: null, lastError: null, isScanning: false };
}

export async function updateScanState(patch) {
  const current = await getScanState();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ scanState: next });
  return next;
}

export async function getSeenIds() {
  const data = await chrome.storage.local.get("seenIds");
  return data.seenIds || [];
}

export async function addSeenIds(newIds) {
  if (!newIds.length) return;
  const existing = await getSeenIds();
  const merged = Array.from(new Set([...newIds, ...existing])).slice(0, 1000);
  await chrome.storage.local.set({ seenIds: merged });
}
