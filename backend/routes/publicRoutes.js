import express from 'express'
import cors from 'cors'
import { isDbConnected } from '../config/db.js'
import ContactRequest from '../models/ContactRequest.js'
import { getPersona } from '../services/assistantService.js'
import { getBotSettings } from '../services/settingsService.js'
import {
  parseMetaWebhookPayload,
  processIncomingOmnichannelMessage,
  sendChannelMessage,
} from '../services/omnichannelService.js'
import { checkPersistentRateLimit } from '../services/rateLimiter.js'
import { sendTelegramDirectMessage } from '../bot/telegramBot.js'

const router = express.Router()

// Public widget routes allow embedding on any portfolio/client website
const openWidgetCors = cors({ origin: '*' })

router.options('/public/chat', openWidgetCors)
router.options('/public/lead', openWidgetCors)
router.options('/public/widget-config', openWidgetCors)

// Safe public widget configuration
router.get('/public/widget-config', openWidgetCors, async (req, res) => {
  const [persona, settings] = await Promise.all([getPersona('en'), getBotSettings()])
  res.json({
    displayName: persona.displayName,
    headline: persona.headline,
    location: persona.location,
    workingHours: settings.workingHours,
    defaultLanguage: settings.defaultLanguage,
    maintenanceMode: settings.maintenanceMode,
  })
})

// Website Live Chat Widget endpoint
router.post('/public/chat', openWidgetCors, async (req, res) => {
  const message = String(req.body?.message || '').trim()
  const sessionId = String(req.body?.sessionId || req.ip || 'anon').slice(0, 80)
  const visitorName = String(req.body?.visitorName || 'Website Visitor').slice(0, 60)
  const preferredLang = ['auto', 'en', 'am', 'om'].includes(req.body?.language)
    ? req.body.language
    : 'auto'

  if (!message) {
    return res.status(400).json({ error: 'Message is required.' })
  }
  if (message.length > 1000) {
    return res.status(400).json({ error: 'Message is too long (max 1000 chars).' })
  }

  const result = await processIncomingOmnichannelMessage({
    channel: 'website',
    senderId: sessionId,
    senderName: visitorName,
    text: message,
    preferredLang,
  })

  if (result.rateLimited) {
    return res.status(429).json({ error: result.reply })
  }

  return res.json({
    reply: result.reply,
    language: result.language,
    usedAi: result.usedAi,
  })
})

// Website Lead Submission -> Unified Requests CRM + instant owner Telegram alert
router.post('/public/lead', openWidgetCors, async (req, res) => {
  const limit = await checkPersistentRateLimit(`web_lead:${req.ip || 'anon'}`)
  if (!limit.allowed) {
    return res.status(429).json({
      error: `Please wait ${limit.retryAfterSeconds} seconds before sending another request.`,
    })
  }

  const name = String(req.body?.name || '').trim()
  const business = String(req.body?.business || 'Website inquiry').trim()
  const need = String(req.body?.need || '').trim()
  const contact = String(req.body?.contact || '').trim()

  if (!name || !need || !contact) {
    return res.status(400).json({ error: 'Name, need, and contact are required.' })
  }
  if (!isDbConnected()) {
    return res.status(503).json({ error: 'Database is temporarily unavailable.' })
  }

  const saved = await ContactRequest.create({
    name: name.slice(0, 120),
    business: business.slice(0, 160),
    need: need.slice(0, 1500),
    contact: contact.slice(0, 160),
    channel: 'website',
    externalUserId: String(req.body?.sessionId || '').slice(0, 80),
  })

  const ownerChatId =
    process.env.OWNER_CHAT_ID?.trim() ||
    (process.env.ALLOWED_TELEGRAM_IDS || '').split(',')[0]?.trim()

  if (ownerChatId) {
    const alert = [
      `🌐 New Website Lead!`,
      ``,
      `• Name: ${saved.name}`,
      `• Business: ${saved.business}`,
      `• Need: ${saved.need}`,
      `• Contact: ${saved.contact}`,
    ].join('\n')
    sendTelegramDirectMessage(ownerChatId, alert).catch((err) => {
      console.error('[Website Lead] Owner Telegram alert failed:', err.message)
    })
  }

  return res.status(201).json({ ok: true, id: saved._id })
})

// --- META UNIFIED WEBHOOK (WhatsApp Business, Facebook Messenger, Instagram DM) ---
router.get('/webhooks/meta', (req, res) => {
  const mode = req.query['hub.mode']
  const token = req.query['hub.verify_token']
  const challenge = req.query['hub.challenge']
  const expectedToken = process.env.META_VERIFY_TOKEN?.trim()

  if (mode === 'subscribe' && expectedToken && token === expectedToken) {
    console.log('[Meta Webhook] Verified successfully!')
    return res.status(200).send(challenge)
  }
  return res.status(403).send('Verification failed')
})

router.post('/webhooks/meta', async (req, res) => {
  // Always ACK Meta immediately (Meta retries if response takes > 20s)
  res.status(200).send('EVENT_RECEIVED')

  const events = parseMetaWebhookPayload(req.body)
  for (const ev of events) {
    try {
      const result = await processIncomingOmnichannelMessage({
        channel: ev.channel,
        senderId: ev.senderId,
        senderName: ev.senderName,
        text: ev.text,
      })
      if (result.reply) {
        await sendChannelMessage(ev.channel, ev.senderId, result.reply)
      }
    } catch (error) {
      console.error(`[Meta Webhook:${ev.channel}] Error:`, error.message)
    }
  }
})

export default router
