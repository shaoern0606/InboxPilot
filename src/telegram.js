function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendTelegramMessage(botToken, chatId, htmlText) {
  if (!botToken || !chatId) {
    throw new Error("Telegram Bot Token and Chat ID are required.");
  }

  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: true
    })
  });

  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(`Telegram API error: ${data.description || res.status}`);
  }
  return data;
}

export function formatEmailAlertHtml(email, ai) {
  const badge = ai.is_event_to_register
    ? "🎟️ <b>EVENT TO REGISTER</b>"
    : "🚨 <b>IMPORTANT EMAIL</b>";

  const lines = [
    badge,
    "",
    `<b>Subject:</b> ${escapeHtml(email.subject)}`,
    `<b>From:</b> ${escapeHtml(email.from)}`,
    `<b>Summary:</b> ${escapeHtml(ai.summary)}`
  ];

  if (ai.event_title) {
    lines.push(`<b>Event:</b> ${escapeHtml(ai.event_title)}`);
  }
  if (ai.registration_deadline) {
    lines.push(`<b>Deadline:</b> ${escapeHtml(ai.registration_deadline)}`);
  }

  const gmailUrl = `https://mail.google.com/mail/u/0/#inbox/${email.threadId}`;
  lines.push("", `<a href="${gmailUrl}">Open in Gmail</a>`);
  return lines.join("\n");
}
