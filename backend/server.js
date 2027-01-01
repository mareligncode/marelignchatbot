import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import { connectDatabase, isDbConnected } from './config/db.js'
import apiRouter from './routes/api.js'
import publicRouter from './routes/publicRoutes.js'
import {
  getBotStatus,
  handleTelegramWebhookUpdate,
  startTelegramBot,
  stopTelegramBot,
} from './bot/telegramBot.js'
import { ensureDefaultProfile } from './services/assistantService.js'
import { ensureDefaultSettings } from './services/settingsService.js'
import { ensureOwnerAdminUser } from './services/authService.js'

const app = express()
const PORT = Number(process.env.PORT) || 5000
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173'

app.disable('x-powered-by')
app.set('trust proxy', 1)

// Phase 6: Built-in HTTP security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()')
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
})

// Allow the React dashboard to talk to this API
app.use(
  cors({
    origin: CLIENT_ORIGIN.split(',').map((origin) => origin.trim()),
  }),
)

// Sized for base64 voice uploads (<= 4 MB audio) while blocking giant payloads
app.use(express.json({ limit: '6mb' }))

// Phase 6: Telegram HTTPS Webhook endpoint (used when TELEGRAM_WEBHOOK_URL is set)
app.post('/api/telegram/webhook', (req, res) => {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (expectedSecret) {
    const provided = req.headers['x-telegram-bot-api-secret-token']
    if (provided !== expectedSecret) {
      return res.status(403).json({ ok: false, error: 'Invalid webhook secret.' })
    }
  }
  return handleTelegramWebhookUpdate(req, res)
})

// Production readiness check for cloud uptime monitors (Render / Railway / UptimeRobot)
app.get('/api/health/ready', (req, res) => {
  const dbOk = isDbConnected()
  const bot = getBotStatus()
  res.status(dbOk ? 200 : 503).json({
    ready: dbOk,
    database: dbOk,
    telegram: bot.running,
    mode: bot.mode,
    uptimeSeconds: Math.round(process.uptime()),
  })
})

// Root message
app.get('/', (req, res) => {
  res.json({
    name: `${process.env.OWNER_NAME || 'Marelign'}'s Personal Assistant API`,
    health: '/api/health',
  })
})

// Phase 7: Public Website Widget & Meta Webhooks (must be mounted before auth)
app.use('/api', publicRouter)

// All protected dashboard API endpoints live under /api
app.use('/api', apiRouter)

// 404 handler (Express 5 compatible)
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` })
})

// Global error handler
app.use((err, req, res, _next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload too large (max 6 MB).' })
  }
  console.error('[Server] Unhandled error:', err.message)
  res.status(500).json({ error: 'Something went wrong on the server.' })
})

async function startServer() {
  await connectDatabase()
  await Promise.all([
    ensureDefaultProfile(),
    ensureDefaultSettings(),
    ensureOwnerAdminUser(),
  ])

  const server = app.listen(PORT, () => {
    console.log(`[API] Server running at http://localhost:${PORT}`)
  })

  await startTelegramBot()

  const shutdown = (signal) => {
    console.log(`\n[Server] Shutting down (${signal})...`)
    stopTelegramBot(signal)
    server.close(() => process.exit(0))
  }

  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
}

startServer()
