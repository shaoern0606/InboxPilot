import { CATEGORIES, getCachedEmails, getScanState } from "./config.js";

const board = document.getElementById("board");
const searchInput = document.getElementById("searchInput");
const scanBtn = document.getElementById("scanBtn");
const settingsBtn = document.getElementById("settingsBtn");
const dashStatus = document.getElementById("dashStatus");
const errorBox = document.getElementById("errorBox");

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function matchesQuery(email, q) {
  if (!q) return true;
  const hay = `${email.subject} ${email.from} ${email.ai?.summary || ""}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

async function renderBoard() {
  const [emails, scanState] = await Promise.all([getCachedEmails(), getScanState()]);
  const query = searchInput.value.trim();

  scanBtn.disabled = Boolean(scanState.isScanning);
  dashStatus.textContent = scanState.isScanning
    ? "Scanning Gmail with Gemini AI..."
    : scanState.lastScanAt
    ? `Last scanned ${new Date(scanState.lastScanAt).toLocaleString()}`
    : "Not scanned yet";

  if (scanState.lastError) {
    errorBox.style.display = "block";
    errorBox.textContent = scanState.lastError;
  } else {
    errorBox.style.display = "none";
  }

  board.innerHTML = "";

  for (const cat of CATEGORIES) {
    const colEmails = emails.filter(
      (e) => (e.ai?.category || "announcements") === cat.id && matchesQuery(e, query)
    );

    const col = document.createElement("section");
    col.className = "column";

    const header = document.createElement("div");
    header.className = "column-header";
    header.style.borderTopColor = cat.color;
    header.innerHTML = `
      <div class="column-title-row">
        <span>${escapeHtml(cat.title)}</span>
        <span class="column-count">${colEmails.length}</span>
      </div>
      <div style="font-size: 11px; color: #64748b;">${escapeHtml(cat.description)}</div>
      <div class="column-bulk-actions">
        <button data-bulk="read" ${colEmails.length === 0 ? "disabled" : ""}>Mark All Read</button>
        <button data-bulk="archive" ${colEmails.length === 0 ? "disabled" : ""}>Archive All</button>
        <button data-bulk="trash" class="btn-danger" ${colEmails.length === 0 ? "disabled" : ""}>Delete All</button>
      </div>
    `;

    header.querySelector('[data-bulk="read"]').addEventListener("click", async () => {
      await chrome.runtime.sendMessage({
        type: "BATCH_MARK_READ",
        ids: colEmails.map((e) => e.id)
      });
      renderBoard();
    });

    header.querySelector('[data-bulk="archive"]').addEventListener("click", async () => {
      if (!confirm(`Archive all ${colEmails.length} emails in "${cat.title}"?`)) return;
      await chrome.runtime.sendMessage({
        type: "BATCH_ARCHIVE",
        ids: colEmails.map((e) => e.id)
      });
      renderBoard();
    });

    header.querySelector('[data-bulk="trash"]').addEventListener("click", async () => {
      if (!confirm(`Move all ${colEmails.length} emails in "${cat.title}" to Gmail Trash?`)) return;
      await chrome.runtime.sendMessage({
        type: "BATCH_TRASH",
        ids: colEmails.map((e) => e.id)
      });
      renderBoard();
    });

    const cardsWrap = document.createElement("div");
    cardsWrap.className = "column-cards";

    if (colEmails.length === 0) {
      cardsWrap.innerHTML = `<div class="empty-state">No emails in this folder</div>`;
    } else {
      for (const email of colEmails) {
        const ai = email.ai || {};
        const impClass =
          ai.importance === "high"
            ? "badge-high"
            : ai.importance === "low"
            ? "badge-low"
            : "badge-medium";

        const card = document.createElement("article");
        card.className = `email-card ${email.isUnread ? "unread" : ""}`;
        card.innerHTML = `
          <div class="email-top">
            <div class="email-subject">${escapeHtml(email.subject)}</div>
            <span class="badge ${impClass}">${escapeHtml((ai.importance || "med").toUpperCase())}</span>
          </div>
          <div class="email-from">${escapeHtml(email.from)}</div>
          <div class="email-summary">${escapeHtml(ai.summary || email.snippet)}</div>
          ${
            ai.registration_deadline
              ? `<div class="email-deadline">⏰ Deadline: ${escapeHtml(ai.registration_deadline)}</div>`
              : ""
          }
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
            renderBoard();
          });
        }

        card.querySelector('[data-action="archive"]').addEventListener("click", async () => {
          await chrome.runtime.sendMessage({ type: "ARCHIVE_EMAIL", id: email.id });
          renderBoard();
        });

        card.querySelector('[data-action="trash"]').addEventListener("click", async () => {
          await chrome.runtime.sendMessage({ type: "TRASH_EMAIL", id: email.id });
          renderBoard();
        });

        cardsWrap.appendChild(card);
      }
    }

    col.appendChild(header);
    col.appendChild(cardsWrap);
    board.appendChild(col);
  }
}

scanBtn.addEventListener("click", async () => {
  scanBtn.disabled = true;
  dashStatus.textContent = "Scanning Gmail with Gemini AI...";
  await chrome.runtime.sendMessage({ type: "SCAN_NOW" });
  await renderBoard();
});

settingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

searchInput.addEventListener("input", () => {
  renderBoard();
});

renderBoard();
