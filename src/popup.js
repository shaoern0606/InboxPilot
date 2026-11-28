import { CATEGORIES, getCachedEmails, getScanState } from "./config.js";

const scanBtn = document.getElementById("scanBtn");
const boardBtn = document.getElementById("boardBtn");
const settingsBtn = document.getElementById("settingsBtn");
const statusText = document.getElementById("statusText");
const totalText = document.getElementById("totalText");
const errorBox = document.getElementById("errorBox");
const pillGrid = document.getElementById("pillGrid");
const urgentList = document.getElementById("urgentList");

function formatTime(ts) {
  if (!ts) return "Never scanned";
  return `Last scan: ${new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function render() {
  const [emails, scanState] = await Promise.all([getCachedEmails(), getScanState()]);

  statusText.textContent = scanState.isScanning ? "Scanning..." : formatTime(scanState.lastScanAt);
  totalText.textContent = `${emails.length} triaged`;
  scanBtn.disabled = Boolean(scanState.isScanning);

  if (scanState.lastError) {
    errorBox.style.display = "block";
    errorBox.textContent = scanState.lastError;
  } else {
    errorBox.style.display = "none";
  }

  // Category counts
  pillGrid.innerHTML = "";
  for (const cat of CATEGORIES) {
    const count = emails.filter((e) => e.ai?.category === cat.id).length;
    const pill = document.createElement("div");
    pill.className = "cat-pill";
    pill.innerHTML = `<span class="cat-dot" style="background:${cat.color}"></span><span>${escapeHtml(
      cat.title
    )}</span><strong>${count}</strong>`;
    pillGrid.appendChild(pill);
  }

  // Urgent & events
  const highlights = emails.filter(
    (e) => e.ai && (e.ai.importance === "high" || e.ai.is_event_to_register || e.ai.category === "events")
  );

  urgentList.innerHTML = "";
  if (highlights.length === 0) {
    urgentList.innerHTML = `<div class="empty-state">No urgent or event emails found yet. Click <b>Scan Now</b> or <b>Open Board</b> to view all categories.</div>`;
    return;
  }

  for (const email of highlights.slice(0, 12)) {
    const card = document.createElement("div");
    card.className = `email-card ${email.isUnread ? "unread" : ""}`;
    const ai = email.ai;
    const badgeHtml = ai.is_event_to_register
      ? `<span class="badge badge-event">🎟️ Event</span>`
      : `<span class="badge badge-high">High</span>`;

    const deadlineHtml = ai.registration_deadline
      ? `<div class="email-deadline">⏰ Deadline: ${escapeHtml(ai.registration_deadline)}</div>`
      : "";

    card.innerHTML = `
      <div class="email-top">
        <div class="email-subject">${escapeHtml(email.subject)}</div>
        ${badgeHtml}
      </div>
      <div class="email-from">${escapeHtml(email.from)}</div>
      <div class="email-summary">${escapeHtml(ai.summary)}</div>
      ${deadlineHtml}
      <div class="email-actions">
        <button data-action="open">Open</button>
        ${email.isUnread ? `<button data-action="read">Mark Read</button>` : ""}
        <button data-action="archive">Archive</button>
        <button data-action="trash" class="btn-danger">Delete</button>
      </div>
    `;

    card.querySelector('[data-action="open"]').addEventListener("click", () => {
      chrome.tabs.create({ url: `https://mail.google.com/mail/u/0/#inbox/${email.threadId}` });
    });

    const readBtn = card.querySelector('[data-action="read"]');
    if (readBtn) {
      readBtn.addEventListener("click", async () => {
        await chrome.runtime.sendMessage({ type: "MARK_READ", id: email.id });
        render();
      });
    }

    card.querySelector('[data-action="archive"]').addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "ARCHIVE_EMAIL", id: email.id });
      render();
    });

    card.querySelector('[data-action="trash"]').addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "TRASH_EMAIL", id: email.id });
      render();
    });

    urgentList.appendChild(card);
  }
}

scanBtn.addEventListener("click", async () => {
  scanBtn.disabled = true;
  statusText.textContent = "Scanning...";
  await chrome.runtime.sendMessage({ type: "SCAN_NOW" });
  await render();
});

boardBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("src/dashboard.html") });
});

settingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

render();
