# Marelign's Personal Assistant Bot (MERN + Telegraf)

A beginner-friendly personal assistant built for **Marelign** (Developer, Social Media Manager, Facebook Ads Specialist & AI Enthusiast in Ethiopia).

It connects:
- **Telegram Bot (`Telegraf`)** — capture tasks, notes, Facebook ad ideas, and chat from your phone.
- **Backend API (`Node.js + Express`)** — handles bot + dashboard requests.
- **Database (`MongoDB + Mongoose`)** — stores your tasks, notes, and chat logs.
- **Admin Dashboard (`React + Vite`)** — manage everything from your browser.

---

## Project Folders

```text
marelignchatbot/
├── backend/                # Express API, MongoDB models, Telegram bot
│   ├── bot/telegramBot.js
│   ├── config/db.js
│   ├── models/
│   ├── routes/api.js
│   ├── services/assistantService.js
│   ├── .env.example        # Copy values into backend/.env
│   └── server.js
└── frontend/               # React + Vite Admin Dashboard
    ├── src/
    │   ├── api.js
    │   ├── App.jsx
    │   └── index.css
    └── vite.config.js
```

---

## Quick Beginner Setup

### 1. Create your Telegram Bot Token (free)
1. Open Telegram and search for **`@BotFather`**.
2. Send `/newbot` and follow the steps (give it a name and username ending in `bot`).
3. Copy the **HTTP API token** it gives you.

### 2. Set up MongoDB (choose one)
- **Option A (Cloud — easiest, free)**: Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas), add your IP, create a database user, and copy your `mongodb+srv://...` connection string.
- **Option B (Local)**: Install MongoDB Community Server and use `mongodb://127.0.0.1:27017/marelign_assistant`.

### 3. Configure secrets in `backend/.env`
Open `backend/.env` (never push this file to GitHub!) and fill in values matching `backend/.env.example`:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/marelign_assistant
TELEGRAM_BOT_TOKEN=paste_your_botfather_token_here
ALLOWED_TELEGRAM_IDS=
OWNER_NAME=Marelign
OWNER_TIMEZONE=Africa/Addis_Ababa
CLIENT_ORIGIN=http://localhost:5173

# Optional AI chat (leave blank to use Free Built-In Mode!)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite

OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
```

> **Tip:** Both **Free Built-In Mode** and **AI Mode** work out of the box.
> - Leave `GEMINI_API_KEY` and `OPENAI_API_KEY` blank for 100% free commands & FB Ad templates.
> - Add a free-tier `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/) (or an `OPENAI_API_KEY`) to unlock full AI chat replies!

### 4. Run the Backend
In terminal 1:
```powershell
cd backend
npm install
npm start
```
(If you have `nodemon` installed globally, you can also use `npm run dev`.)

You should see:
- `[DB] Connected to MongoDB: ...`
- `[API] Server running at http://localhost:5000`
- `[Bot] Telegram bot running as @your_bot_username`

### 5. Run the Frontend Dashboard
In terminal 2:
```powershell
cd frontend
npm install
npm run dev
```
Open **http://localhost:5173** in your browser.

---

## Telegram Bot Commands

| Command | What it does |
| --- | --- |
| `/start` | Welcome message, Addis Ababa time, status & menu |
| `/help` | Shows all available commands |
| `/task <text>` | Saves a task (auto-tags or add `#dev`, `#social`, `#ads`, `#ai`) |
| `/tasks` | Lists your pending tasks |
| `/done <number>` | Marks task `#` as completed |
| `/note <text>` | Saves an idea, prompt, or ad copy note |
| `/notes` | Shows your 5 latest notes |
| `/adidea <topic>` | Generates a Facebook Ad copy framework (AI-powered if key is set) |
| `/hooks <topic>` | Generates 3 scroll-stopping social media content hooks |
| `/ask <question>` | Chats with your assistant |
| `/status` | Shows DB status, AI mode, and your Telegram User ID |

> **Security Tip:** After sending `/status` to your bot, copy your Telegram ID and paste it into `ALLOWED_TELEGRAM_IDS=` in `backend/.env` so only **you** can control your bot!
