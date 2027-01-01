# 24/7 Cloud Deployment Guide (Phase 6)

Deploy your bot and `#07324f` / `#fbad18` dashboard online so they run **24/7** even when your laptop is off!

---

## 1. Database — MongoDB Atlas (Free Tier)
1. Use your existing Atlas cluster (or create a free M0 cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas)).
2. Under **Network Access**, allow `0.0.0.0/0` (so cloud hosting can connect).
3. Copy your `MONGODB_URI` connection string.
4. Enable **backups** in Atlas when upgrading to production traffic.

---

## 2. Backend + Telegram Bot — Render (`backend/render.yaml`)
1. Push your repo to GitHub (confirm `.env` is NOT committed!).
2. Go to [render.com](https://render.com) → **New +** → **Web Service** → select your repo.
3. Set **Root Directory** to `backend`.
4. Build Command: `npm install` · Start Command: `npm start`.
5. Health Check Path: `/api/health/ready`.
6. Add these **Environment Variables** in Render:
   - `MONGODB_URI`
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_WEBHOOK_URL` = your Render URL (e.g. `https://marelign-assistant-api.onrender.com`)
   - `TELEGRAM_WEBHOOK_SECRET` = any random 32+ character string
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
   - `ADMIN_USERNAME` = `admin`
   - `ADMIN_PASSWORD` = strong password
   - `ADMIN_TOKEN_SECRET` = long random string (32+ chars)
   - `OWNER_CHAT_ID` & `ALLOWED_TELEGRAM_IDS` = your Telegram ID
   - `CLIENT_ORIGIN` = your Vercel frontend URL (e.g. `https://marelign-dashboard.vercel.app`)
7. Deploy! You should see:
   `[Bot] Telegram bot running via WEBHOOK as @...`

---

## 3. Admin Dashboard — Vercel (`frontend/vercel.json`)
1. Go to [vercel.com](https://vercel.com) → **Add New Project** → select your repo.
2. Set **Root Directory** to `frontend`.
3. Add Environment Variable:
   - `VITE_API_URL` = your Render backend URL (no trailing slash, e.g. `https://marelign-assistant-api.onrender.com`)
4. Deploy! Copy the Vercel URL and update `CLIENT_ORIGIN` on Render.

---

## 4. Security Checklist Before Launch
- [ ] Run `/revoke` in `@BotFather` if your bot token was ever pasted in public chat/logs.
- [ ] Set a strong `ADMIN_PASSWORD` and random `ADMIN_TOKEN_SECRET` (32+ chars).
- [ ] Set `TELEGRAM_WEBHOOK_SECRET` so only Telegram can hit `/api/telegram/webhook`.
- [ ] Enable **Maintenance Mode** in the dashboard **Settings** tab whenever testing big updates.
- [ ] Optional: Point [UptimeRobot](https://uptimerobot.com/) (free) at `/api/health/ready` every 5 minutes to keep the API awake and alert you if anything goes down.
