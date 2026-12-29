import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import { connectDatabase } from './config/db.js'
import apiRouter from './routes/api.js'
import { startTelegramBot, stopTelegramBot } from './bot/telegramBot.js'
import { ensureDefaultProfile } from './services/assistantService.js'

const app = express()
const PORT = Number(process.env.PORT) || 5000
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173'

// Allow the React dashboard to talk to this API
app.use(
  cors({
    origin: CLIENT_ORIGIN.split(',').map((origin) => origin.trim()),
  }),
)
app.use(express.json())

// Root message so visiting http://localhost:5000 shows a friendly response
app.get('/', (req, res) => {
  res.json({
    name: `${process.env.OWNER_NAME || 'Marelign'}'s Personal Assistant API`,
    health: '/api/health',
  })
})

// All dashboard API endpoints live under /api
app.use('/api', apiRouter)

// 404 handler for unknown routes (Express 5 compatible)
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` })
})

// Global error handler
app.use((err, req, res, _next) => {
  console.error('[Server] Unhandled error:', err.message)
  res.status(500).json({ error: 'Something went wrong on the server.' })
})

async function startServer() {
  await connectDatabase()
  await ensureDefaultProfile()

  const server = app.listen(PORT, () => {
    console.log(`[API] Server running at http://localhost:${PORT}`)
  })

  await startTelegramBot()

  // Graceful shutdown when pressing Ctrl+C
  const shutdown = (signal) => {
    console.log(`\n[Server] Shutting down (${signal})...`)
    stopTelegramBot(signal)
    server.close(() => process.exit(0))
  }

  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
}

startServer()
