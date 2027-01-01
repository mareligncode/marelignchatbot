import { isDbConnected } from '../config/db.js'
import MessageLog from '../models/MessageLog.js'
import { askAssistant, detectLanguage } from './assistantService.js'
import { checkPersistentRateLimit } from './rateLimiter.js'
import { getBotSettings } from './settingsService.js'
import { t } from './i18n.js'
import { sendTelegramDirectMessage } from '../bot/telegramBot.js'

/**
 * Phase 7: Shared Omnichannel Engine
 * Connects Website Chat, WhatsApp Business, Facebook Messenger, and Instagram DM
 * to the EXACT same MongoDB-only Gemini AI brain (EN / AM / OM).
 */

export function getChannelsStatus() {
  return {
    website: { configured: true, label: 'Website Widget' },
    telegram: {
      configured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      label: 'Telegram Bot',
    },
    whatsapp: {
      configured: Boolean(
        process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
      ),
      label: 'WhatsApp Business',
    },
    messenger: {
      configured: Boolean(process.env.META_PAGE_ACCESS_TOKEN?.trim()),
      label: 'Facebook Messenger',
    },
    instagram: {
      configured: Boolean(process.env.META_PAGE_ACCESS_TOKEN?.trim()),
      label: 'Instagram DM',
    },
  }
}

/**
 * Sends a direct outbound message through the matching platform.
 */
export async function sendChannelMessage(channel, recipientId, text) {
  const cleanText = String(text || '').trim().slice(0, 2000)
  const cleanRecipient = String(recipientId || '').trim()
  if (!cleanRecipient || !cleanText) {
    throw new Error('Recipient ID and message text are required.')
  }

  if (channel === 'telegram') {
    return sendTelegramDirectMessage(cleanRecipient, cleanText)
  }

  if (channel === 'whatsapp') {
    const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim()
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
    if (!token || !phoneId) {
      throw new Error('WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not set in backend/.env.')
    }
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanRecipient,
        type: 'text',
        text: { body: cleanText },
      }),
    })
    if (!res.ok) {
      const errBody = await res.text()
      throw new Error(`WhatsApp API error (${res.status}): ${errBody.slice(0, 180)}`)
    }
    return res.json()
  }

  if (channel === 'messenger' || channel === 'instagram') {
    const pageToken = process.env.META_PAGE_ACCESS_TOKEN?.trim()
    if (!pageToken) {
      throw new Error('META_PAGE_ACCESS_TOKEN is not set in backend/.env.')
    }
    const res = await fetch('https://graph.facebook.com/v21.0/me/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pageToken}`,
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        recipient: { id: cleanRecipient },
        messaging_type: 'RESPONSE',
        message: { text: cleanText },
      }),
    })
    if (!res.ok) {
      const errBody = await res.text()
      throw new Error(`Meta Graph API error (${res.status}): ${errBody.slice(0, 180)}`)
    }
    return res.json()
  }

  throw new Error(`Direct replies are not supported for channel "${channel}".`)
}

/**
 * Processes an incoming message from ANY non-Telegram channel using the exact
 * same rate limiter, maintenance mode, MongoDB-only AI, and logging pipeline.
 */
export async function processIncomingOmnichannelMessage({
  channel,
  senderId,
  senderName = 'visitor',
  text,
  preferredLang = 'auto',
}) {
  const cleanText = String(text || '').trim()
  const settings = await getBotSettings()
  const effectivePref =
    preferredLang && preferredLang !== 'auto'
      ? preferredLang
      : settings.defaultLanguage || 'auto'
  const lang = detectLanguage(cleanText, effectivePref)

  if (settings.maintenanceMode) {
    return {
      reply: settings.maintenanceMessage || 'Briefly updating — please check back soon!',
      usedAi: false,
      isUnanswered: false,
      language: lang,
      provider: 'Maintenance',
    }
  }

  const limit = await checkPersistentRateLimit(`${channel}:${senderId}`)
  if (!limit.allowed) {
    return {
      reply: t(lang).rateLimit(limit.retryAfterSeconds),
      usedAi: false,
      isUnanswered: false,
      language: lang,
      provider: 'Rate Limited',
      rateLimited: true,
    }
  }

  const result = await askAssistant(
    cleanText,
    `Visitor: ${senderName} (channel: ${channel})`,
    effectivePref,
    `${channel}:${senderId}`,
  )

  if (isDbConnected()) {
    try {
      await MessageLog.create({
        telegramUserId: `${channel}:${senderId}`,
        username: String(senderName || 'visitor').slice(0, 80),
        command: 'chat',
        userMessage: cleanText.slice(0, 2000),
        botReply: result.reply.slice(0, 4000),
        usedAi: result.usedAi,
        isUnanswered: Boolean(result.isUnanswered),
        channel,
      })
    } catch (error) {
      console.error(`[Omnichannel:${channel}] Failed to log message:`, error.message)
    }
  }

  return result
}

/**
 * Extracts normalized inbound text messages from a Meta Webhook payload
 * covering WhatsApp Business Cloud API, Facebook Messenger, and Instagram DM.
 */
export function parseMetaWebhookPayload(body) {
  const events = []
  if (!body || !Array.isArray(body.entry)) return events

  // WhatsApp Business Cloud API format
  if (body.object === 'whatsapp_business_account') {
    for (const entry of body.entry) {
      for (const change of entry.changes || []) {
        const value = change.value || {}
        const contacts = value.contacts || []
        for (const msg of value.messages || []) {
          if (msg.type === 'text' && msg.text?.body) {
            const contact = contacts.find((c) => c.wa_id === msg.from)
            events.push({
              channel: 'whatsapp',
              senderId: String(msg.from),
              senderName: contact?.profile?.name || msg.from,
              text: String(msg.text.body).trim(),
            })
          }
        }
      }
    }
    return events
  }

  // Facebook Messenger & Instagram DM format
  if (body.object === 'page' || body.object === 'instagram') {
    const channel = body.object === 'instagram' ? 'instagram' : 'messenger'
    for (const entry of body.entry) {
      for (const item of entry.messaging || []) {
        if (item.message?.is_echo) continue
        if (item.sender?.id && item.message?.text) {
          events.push({
            channel,
            senderId: String(item.sender.id),
            senderName: `${channel}_${String(item.sender.id).slice(-4)}`,
            text: String(item.message.text).trim(),
          })
        }
      }
    }
  }

  return events
}
