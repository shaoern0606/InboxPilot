const VALID_CATEGORIES = new Set([
  "events",
  "important",
  "academic",
  "announcements",
  "low_priority"
]);

export async function classifyEmailWithGemini(email, settings) {
  const { geminiApiKey, geminiModel, userProfile } = settings;
  if (!geminiApiKey) {
    throw new Error("Gemini API key is not configured.");
  }

  const model = geminiModel || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

  const systemPrompt = `You are an intelligent email triage assistant for a university student/faculty member.
User profile and priorities:
"${userProfile}"

Analyze the email and return ONLY valid JSON with this exact schema:
{
  "category": "events" | "important" | "academic" | "announcements" | "low_priority",
  "importance": "high" | "medium" | "low",
  "is_event_to_register": boolean,
  "event_title": string or null,
  "registration_deadline": string or null,
  "summary": "1 concise sentence summarizing what this email is about",
  "reason": "1 short phrase explaining why this category/importance was assigned"
}

Category definitions:
- "events": Workshops, talks, hackathons, career fairs, competitions, or any event the user can sign up/register for.
- "important": Urgent deadlines, personal requests, scholarships, interview/application updates, or emails requiring action.
- "academic": Coursework, assignments, grades, exam schedules, lab notices, or academic advising.
- "announcements": General faculty newsletters, policy updates, or informational broadcasts not requiring immediate action.
- "low_priority": Unrelated department blasts, promotional emails, automated receipts, or clutter safe to delete/archive.`;

  const userContent = `From: ${email.from}
Date: ${email.date}
Subject: ${email.subject}
Body:
${email.bodyText || email.snippet}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userContent }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json"
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = {};
  }

  const category = VALID_CATEGORIES.has(parsed.category) ? parsed.category : "announcements";
  const importance = ["high", "medium", "low"].includes(parsed.importance)
    ? parsed.importance
    : "medium";

  return {
    category,
    importance,
    is_event_to_register: Boolean(parsed.is_event_to_register),
    event_title: parsed.event_title || null,
    registration_deadline: parsed.registration_deadline || null,
    summary: parsed.summary || email.snippet || email.subject,
    reason: parsed.reason || "Classified by Gemini AI"
  };
}
