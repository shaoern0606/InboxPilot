# InboxPilot — Smart Gmail Triage & Event Alerts

A Chrome Extension (Manifest V3) that uses **Google Gemini AI** to automatically read, summarize, and categorize your Gmail inbox so you never miss important emails or registerable events.

## Features
- **AI Categorization & Auto-Labeling in Gmail**: Automatically creates and applies `AI/Events & Registration`, `AI/Important & Action`, `AI/Academic & Coursework`, `AI/Announcements`, and `AI/Low Priority` labels directly inside your Gmail account.
- **Multi-Column Triage Board (`Open Board`)**: View all categorized emails side-by-side in 5 folder columns, with search, 1-click **Open**, **Archive**, **Delete**, and **Archive All / Delete All** per column.
- **Desktop Notifications**: Instant Chrome notification when an urgent email or registerable event arrives.
- **Telegram Bot Alerts**: Sends a formatted alert with the AI summary, registration deadline, and direct Gmail link straight to your Telegram. *(Telegram works directly from the extension with no backend server required, unlike WhatsApp Business API.)*

---

## Setup Guide

### 1. Load the Extension in Chrome
1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder:
   `/Users/shaoern/.gemini/antigravity/scratch/gmail-ai-triage-extension`
4. Copy the **Extension ID** shown on the card (e.g., `abcdefghijklmnop...`).

### 2. Enable Gmail API & Create an OAuth Client ID
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Search for **Gmail API** and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal if using Google Workspace), fill in an app name, and add your Gmail address under **Test users**.
   - Add scope: `https://www.googleapis.com/auth/gmail.modify`.
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Chrome Extension**
   - Item ID: paste your **Extension ID** from Step 1.
5. Copy the generated Client ID (`...apps.googleusercontent.com`), paste it into `manifest.json` under `"oauth2" -> "client_id"`, and click the **Reload** icon on `chrome://extensions/`.

### 3. Configure Gemini AI & Telegram in Extension Settings
1. Click the **InboxPilot** extension icon → **⚙️ Settings**.
2. Paste your **Gemini API Key** from [Google AI Studio](https://aistudio.google.com/).
3. Customize **Your Profile & What Counts as Important** (e.g., your faculty, major, and event interests).
4. *(Optional)* Enable **Telegram Bot Alerts**:
   - Message **@BotFather** on Telegram (`/newbot`) to get your **Bot Token**.
   - Open a chat with your new bot and send `/start`.
   - Open `https://api.telegram.org/botYOUR_BOT_TOKEN/getUpdates` in your browser and copy the numeric `"id"` under `"chat":{"id": ...}` (where `"is_bot": false`).
   - Paste both into Settings and click **Send Test Telegram Message**.
5. Click **Save Settings**, then click **Scan Now** in the popup or board!
