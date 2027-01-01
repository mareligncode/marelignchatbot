import https from 'node:https'
import { Markup, Telegraf } from 'telegraf'
import { isDbConnected } from '../config/db.js'
import Task from '../models/Task.js'
import Note from '../models/Note.js'
import MessageLog from '../models/MessageLog.js'
import ContactRequest from '../models/ContactRequest.js'
import ContactSession from '../models/ContactSession.js'
import UserPreference from '../models/UserPreference.js'
import Subscriber from '../models/Subscriber.js'
import { getBotSettings } from '../services/settingsService.js'
import {
  askAssistant,
  detectLanguage,
  generateAdIdeaTemplate,
  generateSocialHookTemplates,
  getCurrentLocalTime,
  getPersona,
  isAiConfigured,
  parseTextAndCategory,
} from '../services/assistantService.js'
import {
  BUTTON_REGEX,
  MENU_BUTTONS,
  getContactSteps,
  getLanguageLabel,
  getLanguagePickerRows,
  getMainMenuRows,
  t,
} from '../services/i18n.js'
import { checkPersistentRateLimit } from '../services/rateLimiter.js'
import {
  downloadTelegramVoice,
  synthesizeVoiceAudio,
  transcribeAndDetectAudio,
} from '../services/voiceService.js'

let botInstance = null
let botStatus = { running: false, username: null, mode: 'stopped', message: 'Not started' }

export function getBotStatus() {
  return botStatus
}

/**
 * Allows the Admin Dashboard to send a direct message straight to a client's
 * Telegram chat (Phase 4: Human Handoff & Reply from Dashboard).
 */
export async function sendTelegramDirectMessage(chatId, text) {
  if (!botInstance) {
    throw new Error('Telegram bot is not currently running.')
  }
  const cleanId = String(chatId || '').trim()
  if (!cleanId) {
    throw new Error('Client Telegram chat ID is missing.')
  }
  return botInstance.telegram.sendMessage(cleanId, String(text || '').slice(0, 4000))
}

/**
 * Broadcasts an announcement ONLY to opted-in Telegram subscribers.
 */
export async function broadcastTelegramMessage(text, filterLang = 'all') {
  if (!botInstance) {
    throw new Error('Telegram bot is not currently running.')
  }
  if (!isDbConnected()) {
    throw new Error('MongoDB is required for broadcasts.')
  }
  const query = { optedIn: true }
  if (['en', 'am', 'om'].includes(filterLang)) {
    query.language = filterLang
  }
  const subscribers = await Subscriber.find(query).lean()
  let sent = 0
  let failed = 0
  const message = String(text || '').trim().slice(0, 3900)

  for (const sub of subscribers) {
    try {
      await botInstance.telegram.sendMessage(sub.telegramUserId, message)
      sent += 1
    } catch (error) {
      failed += 1
      // Auto opt-out users who blocked the bot
      if (String(error.message || '').includes('403')) {
        await Subscriber.updateOne({ _id: sub._id }, { $set: { optedIn: false } }).catch(() => {})
      }
    }
    // Small pause respects Telegram flood limits (~30 msg/sec max)
    await new Promise((resolve) => setTimeout(resolve, 60))
  }

  return { total: subscribers.length, sent, failed }
}

/**
 * Feeds an incoming HTTPS webhook update straight into Telegraf (Phase 6).
 */
export async function handleTelegramWebhookUpdate(req, res) {
  if (!botInstance) {
    return res.status(503).json({ ok: false, error: 'Bot is not initialized.' })
  }
  try {
    await botInstance.handleUpdate(req.body, res)
    if (!res.headersSent) res.json({ ok: true })
  } catch (error) {
    console.error('[Webhook] Failed to process update:', error.message)
    if (!res.headersSent) res.status(500).json({ ok: false })
  }
}

async function trackSubscriber(ctx, language = null) {
  if (!isDbConnected() || !ctx.from?.id) return
  const userId = String(ctx.from.id)
  const update = {
    firstName: String(ctx.from.first_name || '').slice(0, 100),
    username: String(ctx.from.username || '').slice(0, 100),
    lastSeenAt: new Date(),
  }
  if (language) update.language = language
  try {
    await Subscriber.findOneAndUpdate(
      { telegramUserId: userId },
      { $set: update, $setOnInsert: { optedIn: true } },
      { upsert: true },
    )
  } catch {
    // Non-blocking analytics/subscriber tracking
  }
}

function getAllowedOwnerIds() {
  const raw = process.env.ALLOWED_TELEGRAM_IDS || ''
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

function isOwner(ctx) {
  const allowed = getAllowedOwnerIds()
  if (allowed.length === 0) return true
  const senderId = String(ctx.from?.id || '')
  return allowed.includes(senderId)
}

function isExplicitOwner(ctx) {
  const allowed = getAllowedOwnerIds()
  const ownerChat = process.env.OWNER_CHAT_ID?.trim()
  const senderId = String(ctx.from?.id || '')
  if (!senderId) return false
  return allowed.includes(senderId) || (ownerChat && senderId === ownerChat)
}

function getVisitorName(ctx) {
  return ctx.from?.first_name || ctx.from?.username || 'there'
}

function getCommandArg(ctx) {
  const text = ctx.message?.text || ''
  const firstSpace = text.indexOf(' ')
  if (firstSpace === -1) return ''
  return text.slice(firstSpace + 1).trim()
}

// --- USER PREFERENCES (Language + Voice Replies in MongoDB + fallback) ---
const langFallbackCache = new Map()
const voiceFallbackCache = new Map()

async function getUserVoicePref(userId) {
  if (!userId) return true
  if (isDbConnected()) {
    try {
      const doc = await UserPreference.findOne({ telegramUserId: userId }).lean()
      if (typeof doc?.voiceReplies === 'boolean') return doc.voiceReplies
    } catch (error) {
      console.error('[Bot] Failed to load voice preference:', error.message)
    }
  }
  return voiceFallbackCache.has(userId) ? voiceFallbackCache.get(userId) : true
}

async function setUserVoicePref(userId, voiceReplies) {
  if (!userId) return
  voiceFallbackCache.set(userId, voiceReplies)
  if (isDbConnected()) {
    try {
      await UserPreference.findOneAndUpdate(
        { telegramUserId: userId },
        { $set: { voiceReplies, updatedAt: new Date() } },
        { upsert: true },
      )
    } catch (error) {
      console.error('[Bot] Failed to save voice preference:', error.message)
    }
  }
}

async function getUserLangPref(userId) {
  if (!userId) return 'auto'
  if (isDbConnected()) {
    try {
      const doc = await UserPreference.findOne({ telegramUserId: userId }).lean()
      if (doc?.language) return doc.language
    } catch (error) {
      console.error('[Bot] Failed to load language preference:', error.message)
    }
  }
  return langFallbackCache.get(userId) || 'auto'
}

async function setUserLangPref(userId, language) {
  if (!userId) return
  langFallbackCache.set(userId, language)
  if (isDbConnected()) {
    try {
      await UserPreference.findOneAndUpdate(
        { telegramUserId: userId },
        { $set: { language, updatedAt: new Date() } },
        { upsert: true },
      )
    } catch (error) {
      console.error('[Bot] Failed to save language preference:', error.message)
    }
  }
}

async function resolveLang(ctx, sampleText = '') {
  const userId = String(ctx.from?.id || '')
  const savedPref = await getUserLangPref(userId)
  const settings = await getBotSettings()
  const pref = savedPref === 'auto' ? settings.defaultLanguage || 'auto' : savedPref
  const resolved = detectLanguage(sampleText || ctx.message?.text || '', pref)
  return { pref, lang: resolved }
}

// --- LOGGING ---
async function saveLog(ctx, command, userMessage, botReply, usedAi = false, meta = {}) {
  if (!isDbConnected()) return null
  try {
    return await MessageLog.create({
      telegramUserId: String(ctx.from?.id || ''),
      username: ctx.from?.username || ctx.from?.first_name || 'visitor',
      command,
      userMessage: String(userMessage || '').slice(0, 2000),
      botReply: String(botReply || '').slice(0, 4000),
      usedAi,
      isVoice: Boolean(meta.isVoice),
      voiceDuration: Number(meta.duration) || 0,
      isUnanswered: Boolean(meta.isUnanswered),
      channel: 'telegram',
    })
  } catch (error) {
    console.error('[Bot] Failed to save message log:', error.message)
    return null
  }
}

/**
 * Builds inline quick-action + feedback buttons under AI replies.
 */
function buildAiInlineKeyboard(lang = 'en', logId = '') {
  const pricesLabel = lang === 'am' ? 'ዋጋዎች' : lang === 'om' ? 'Gatiiwwan' : 'Prices'
  const contactLabel = lang === 'am' ? 'አግኙኝ' : lang === 'om' ? 'Na qunnamaa' : 'Contact me'
  const rows = []
  if (logId) {
    rows.push([
      Markup.button.callback('👍', `fb:up:${logId}`),
      Markup.button.callback('👎', `fb:down:${logId}`),
    ])
  }
  rows.push([
    Markup.button.callback(pricesLabel, 'act:prices'),
    Markup.button.callback(contactLabel, 'act:contact'),
  ])
  return Markup.inlineKeyboard(rows)
}

// --- CONTACT SESSION STORAGE (MongoDB + in-memory fallback) ---
const contactSessions = new Map()

async function getContactSession(userId) {
  if (!userId) return null
  if (isDbConnected()) {
    try {
      const doc = await ContactSession.findOne({ telegramUserId: userId }).lean()
      if (!doc) return null
      return {
        stepIndex: doc.stepIndex || 0,
        data: {
          name: doc.data?.name || '',
          business: doc.data?.business || '',
          need: doc.data?.need || '',
          contact: doc.data?.contact || '',
        },
      }
    } catch (error) {
      console.error('[Bot] Failed to load contact session:', error.message)
    }
  }
  return contactSessions.get(userId) || null
}

async function saveContactSession(userId, session) {
  if (!userId) return
  if (isDbConnected()) {
    try {
      await ContactSession.findOneAndUpdate(
        { telegramUserId: userId },
        {
          $set: {
            stepIndex: session.stepIndex,
            data: session.data,
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      )
      return
    } catch (error) {
      console.error('[Bot] Failed to save contact session:', error.message)
    }
  }
  contactSessions.set(userId, session)
}

async function clearContactSession(userId) {
  if (!userId) return
  contactSessions.delete(userId)
  if (isDbConnected()) {
    try {
      await ContactSession.deleteOne({ telegramUserId: userId })
    } catch (error) {
      console.error('[Bot] Failed to clear contact session:', error.message)
    }
  }
}

function getOwnerChatId() {
  const explicit = process.env.OWNER_CHAT_ID?.trim()
  if (explicit) return explicit
  const allowed = getAllowedOwnerIds()
  return allowed[0] || ''
}

function getMainMenuKeyboard(lang = 'en') {
  return Markup.keyboard(getMainMenuRows(lang)).resize()
}

function getCancelKeyboard(lang = 'en') {
  const label = (MENU_BUTTONS[lang] || MENU_BUTTONS.en).cancel
  return Markup.keyboard([[label]]).resize()
}

function getLanguageKeyboard() {
  return Markup.keyboard(getLanguagePickerRows()).resize()
}

async function replyAndLog(ctx, command, replyText, usedAi = false, lang = 'en') {
  const userMessage = ctx.message?.text || command
  await saveLog(ctx, command, userMessage, replyText, usedAi)
  const safeText = replyText.length > 4000 ? `${replyText.slice(0, 3997)}...` : replyText
  return ctx.reply(safeText, getMainMenuKeyboard(lang))
}

function getOwnerHelpText() {
  return [
    ``,
    `🔐 Owner Commands (only for you):`,
    `• /task <text> — Add a task (#dev #social #ads #ai #personal)`,
    `• /tasks — Show pending tasks`,
    `• /done <number> — Mark task # as done`,
    `• /note <text> — Save a quick note or fact`,
    `• /notes — Show latest 5 notes`,
    `• /status — Check DB, AI mode, and your Telegram ID`,
  ].join('\n')
}

export async function startTelegramBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()

  if (!token) {
    botStatus = {
      running: false,
      username: null,
      message: 'TELEGRAM_BOT_TOKEN not set in backend/.env',
    }
    console.warn('[Bot] TELEGRAM_BOT_TOKEN is missing in backend/.env — skipping Telegram bot startup.')
    console.warn('[Bot] The Express API & dashboard will still work!')
    return null
  }

  // Force IPv4 and disable keep-alive to avoid Windows/Node "read ECONNRESET" errors with api.telegram.org
  const telegramAgent = new https.Agent({
    family: 4,
    keepAlive: false,
  })

  const bot = new Telegraf(token, {
    telegram: {
      agent: telegramAgent,
      timeout: 30000,
    },
  })

  // Phase 5: Subscriber tracking + live Maintenance Mode middleware
  bot.use(async (ctx, next) => {
    if (ctx.from?.id) {
      trackSubscriber(ctx)
    }
    const settings = await getBotSettings()
    if (settings.maintenanceMode && !isExplicitOwner(ctx)) {
      if (ctx.message || ctx.callbackQuery) {
        if (ctx.callbackQuery) await ctx.answerCbQuery('Maintenance mode').catch(() => {})
        await ctx.reply(settings.maintenanceMessage || 'Briefly updating — please check back soon!')
      }
      return
    }
    return next()
  })

  // Broadcast opt-in / opt-out commands
  bot.command('subscribe', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (isDbConnected() && ctx.from?.id) {
      await Subscriber.findOneAndUpdate(
        { telegramUserId: String(ctx.from.id) },
        { $set: { optedIn: true, lastSeenAt: new Date() } },
        { upsert: true },
      )
    }
    await replyAndLog(ctx, '/subscribe', '✅ You are subscribed to updates & announcements. Send /unsubscribe anytime to stop.', false, lang)
  })

  bot.command('unsubscribe', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (isDbConnected() && ctx.from?.id) {
      await Subscriber.updateOne(
        { telegramUserId: String(ctx.from.id) },
        { $set: { optedIn: false } },
      )
    }
    await replyAndLog(ctx, '/unsubscribe', '🔕 You have unsubscribed from announcements. Send /subscribe anytime to rejoin.', false, lang)
  })

  bot.start(async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    const persona = await getPersona(lang)
    const strings = t(lang)
    const parts = [
      strings.welcome(getVisitorName(ctx), persona),
      ``,
      strings.help(persona.displayName),
    ]
    if (isOwner(ctx) && getAllowedOwnerIds().length > 0) {
      parts.push(getOwnerHelpText())
    }
    await replyAndLog(ctx, '/start', parts.join('\n'), false, lang)
  })

  bot.help(async (ctx) => {
    const persona = await getPersona()
    const { lang } = await resolveLang(ctx, '')
    const strings = t(lang)
    const text =
      isOwner(ctx) && getAllowedOwnerIds().length > 0
        ? `${strings.help(persona.displayName)}\n${getOwnerHelpText()}`
        : strings.help(persona.displayName)
    await replyAndLog(ctx, '/help', text, false, lang)
  })

  // --- LANGUAGE SWITCHER (English / አማርኛ / Afaan Oromoo / Auto) ---
  async function sendLanguagePicker(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const userId = String(ctx.from?.id || '')
    const pref = await getUserLangPref(userId)
    const lang = pref === 'auto' ? 'en' : pref
    const promptText = t(lang).langPrompt(getLanguageLabel(pref))
    await saveLog(ctx, '/lang', ctx.message?.text || 'Language', promptText, false)
    return ctx.reply(promptText, getLanguageKeyboard())
  }

  async function applyLanguageChoice(ctx, newPref) {
    const userId = String(ctx.from?.id || '')
    await setUserLangPref(userId, newPref)
    await trackSubscriber(ctx, newPref)
    const menuLang = newPref === 'auto' ? 'en' : newPref
    const msg = t(menuLang).langUpdated(getLanguageLabel(newPref))
    await replyAndLog(ctx, '/lang', msg, false, menuLang)
  }

  bot.command('lang', sendLanguagePicker)
  bot.hears(BUTTON_REGEX.language, sendLanguagePicker)

  // Toggle voice note replies ON/OFF per user
  bot.command('voice', async (ctx) => {
    const userId = String(ctx.from?.id || '')
    const { lang } = await resolveLang(ctx, '')
    const arg = getCommandArg(ctx).toLowerCase()
    const current = await getUserVoicePref(userId)
    const next = arg === 'on' ? true : arg === 'off' ? false : !current
    await setUserVoicePref(userId, next)
    const msg = next ? t(lang).voiceToggleOn : t(lang).voiceToggleOff
    await replyAndLog(ctx, '/voice', msg, false, lang)
  })
  bot.hears(/^english$/i, (ctx) => applyLanguageChoice(ctx, 'en'))
  bot.hears(/^(አማርኛ|amharic)$/i, (ctx) => applyLanguageChoice(ctx, 'am'))
  bot.hears(/^(afaan oromoo|afaan oromo|oromo|oromoo)$/i, (ctx) => applyLanguageChoice(ctx, 'om'))
  bot.hears(/^(auto|auto \(detect\))$/i, (ctx) => applyLanguageChoice(ctx, 'auto'))

  // --- PUBLIC PROFILE BUTTONS & COMMANDS (Stored in MongoDB with EN/AM/OM) ---
  async function sendAboutMe(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const { lang } = await resolveLang(ctx, ctx.message?.text)
    const persona = await getPersona(lang)
    await replyAndLog(ctx, '/about', t(lang).aboutHeader(persona), false, lang)
  }

  async function sendServices(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const { lang } = await resolveLang(ctx, ctx.message?.text)
    const persona = await getPersona(lang)
    await replyAndLog(ctx, '/services', t(lang).servicesHeader(persona), false, lang)
  }

  async function sendMyWork(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const { lang } = await resolveLang(ctx, ctx.message?.text)
    const persona = await getPersona(lang)
    await replyAndLog(ctx, '/work', t(lang).workHeader(persona), false, lang)
  }

  async function sendPrices(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const { lang } = await resolveLang(ctx, ctx.message?.text)
    const persona = await getPersona(lang)
    await replyAndLog(ctx, '/prices', t(lang).pricesHeader(persona), false, lang)
  }

  async function startContactFlow(ctx) {
    const userId = String(ctx.from?.id || '')
    const { lang } = await resolveLang(ctx, ctx.message?.text)
    const persona = await getPersona(lang)
    const steps = getContactSteps(lang)
    await saveContactSession(userId, { stepIndex: 0, data: {} })

    const intro = t(lang).contactIntro(persona, steps[0].question)
    await saveLog(ctx, '/contact', ctx.message?.text || 'Contact me', intro, false)
    return ctx.reply(intro, getCancelKeyboard(lang))
  }

  async function cancelContactFlow(ctx) {
    const userId = String(ctx.from?.id || '')
    const { lang } = await resolveLang(ctx, ctx.message?.text)
    const existing = await getContactSession(userId)
    if (!existing) {
      await replyAndLog(ctx, '/cancel', t(lang).cancelNothing, false, lang)
      return
    }
    await clearContactSession(userId)
    await replyAndLog(ctx, '/cancel', t(lang).cancelDone, false, lang)
  }

  bot.command('about', sendAboutMe)
  bot.hears(BUTTON_REGEX.about, sendAboutMe)

  bot.command('services', sendServices)
  bot.hears(BUTTON_REGEX.services, sendServices)

  bot.command('work', sendMyWork)
  bot.hears(BUTTON_REGEX.work, sendMyWork)

  bot.command('prices', sendPrices)
  bot.hears(BUTTON_REGEX.prices, sendPrices)

  bot.command('contact', startContactFlow)
  bot.hears(BUTTON_REGEX.contact, startContactFlow)

  bot.command('cancel', cancelContactFlow)
  bot.hears(BUTTON_REGEX.cancel, cancelContactFlow)

  bot.command('status', async (ctx) => {
    const userId = String(ctx.from?.id || '')
    const pref = await getUserLangPref(userId)
    const ownerCheck = isOwner(ctx)
    const pendingCount =
      ownerCheck && isDbConnected() ? await Task.countDocuments({ completed: false }) : 'Private'
    const noteCount = ownerCheck && isDbConnected() ? await Note.countDocuments() : 'Private'
    const reply = [
      `📊 Bot Status`,
      `• Time (Addis Ababa): ${getCurrentLocalTime()}`,
      `• Language setting: ${getLanguageLabel(pref)}`,
      `• AI Replies: ${isAiConfigured() ? '✅ Active' : '🆓 Free Built-In Mode'}`,
      `• Database: ${isDbConnected() ? '✅ Connected' : '❌ Disconnected'}`,
      `• Pending tasks: ${pendingCount}`,
      `• Saved notes: ${noteCount}`,
      `• Your Telegram ID: ${ctx.from?.id}`,
    ].join('\n')
    await replyAndLog(ctx, '/status', reply, false, pref === 'auto' ? 'en' : pref)
  })

  // --- OWNER-ONLY COMMANDS (Protected by ALLOWED_TELEGRAM_IDS) ---
  bot.command('task', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/task', 'This command is private. Ask me anything about my work instead!', false, lang)
      return
    }
    const arg = getCommandArg(ctx)
    if (!arg) {
      await replyAndLog(ctx, '/task', 'Usage: /task Fix Meta pixel #ads', false, lang)
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/task', 'MongoDB is not connected yet.', false, lang)
      return
    }
    const { text, category } = parseTextAndCategory(arg, 'personal')
    const task = await Task.create({ title: text, category, source: 'telegram' })
    await replyAndLog(
      ctx,
      '/task',
      `✅ Task saved!\n"${task.title}"\nCategory: ${task.category.toUpperCase()}`,
      false,
      lang,
    )
  })

  bot.command('tasks', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/tasks', 'This command is private.', false, lang)
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/tasks', 'MongoDB is not connected yet.', false, lang)
      return
    }
    const tasks = await Task.find({ completed: false }).sort({ createdAt: 1 }).limit(20)
    if (tasks.length === 0) {
      await replyAndLog(ctx, '/tasks', '🎉 No pending tasks! Add one with /task <text>.', false, lang)
      return
    }
    const lines = tasks.map((item, i) => `${i + 1}. [${item.category.toUpperCase()}] ${item.title}`)
    await replyAndLog(
      ctx,
      '/tasks',
      `📝 Pending Tasks (${tasks.length}):\n\n${lines.join('\n')}\n\nUse /done <number>`,
      false,
      lang,
    )
  })

  bot.command('done', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/done', 'This command is private.', false, lang)
      return
    }
    const num = Number.parseInt(getCommandArg(ctx), 10)
    if (!num || num < 1) {
      await replyAndLog(ctx, '/done', 'Usage: /done 1', false, lang)
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/done', 'MongoDB is not connected yet.', false, lang)
      return
    }
    const tasks = await Task.find({ completed: false }).sort({ createdAt: 1 }).limit(20)
    const target = tasks[num - 1]
    if (!target) {
      await replyAndLog(ctx, '/done', `Could not find pending task #${num}.`, false, lang)
      return
    }
    target.completed = true
    await target.save()
    await replyAndLog(ctx, '/done', `☑️ Completed: "${target.title}"`, false, lang)
  })

  bot.command('note', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/note', 'This command is private.', false, lang)
      return
    }
    const arg = getCommandArg(ctx)
    if (!arg) {
      await replyAndLog(ctx, '/note', 'Usage: /note Hook idea for shoe store ad #ads', false, lang)
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/note', 'MongoDB is not connected yet.', false, lang)
      return
    }
    const { text, category } = parseTextAndCategory(arg, 'idea')
    const note = await Note.create({ content: text, category, source: 'telegram' })
    await replyAndLog(
      ctx,
      '/note',
      `🗒️ Note saved!\n"${note.content}"\nCategory: ${note.category.toUpperCase()}`,
      false,
      lang,
    )
  })

  bot.command('notes', async (ctx) => {
    const { lang } = await resolveLang(ctx, '')
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/notes', 'This command is private.', false, lang)
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/notes', 'MongoDB is not connected yet.', false, lang)
      return
    }
    const notes = await Note.find().sort({ createdAt: -1 }).limit(5)
    if (notes.length === 0) {
      await replyAndLog(ctx, '/notes', 'No notes saved yet.', false, lang)
      return
    }
    const lines = notes.map((n, i) => `${i + 1}. [${n.category.toUpperCase()}] ${n.content}`)
    await replyAndLog(ctx, '/notes', `🗒️ Latest Notes:\n\n${lines.join('\n\n')}`, false, lang)
  })

  // --- PUBLIC AI & MARKETING COMMANDS ---
  bot.command('adidea', async (ctx) => {
    const topic = getCommandArg(ctx)
    const { pref, lang } = await resolveLang(ctx, topic)
    if (!topic) {
      await replyAndLog(ctx, '/adidea', 'Usage: /adidea online coffee delivery in Addis Ababa', false, lang)
      return
    }

    if (isAiConfigured()) {
      const limit = await checkPersistentRateLimit(`tg:${ctx.from?.id}`)
      if (!limit.allowed) {
        await replyAndLog(ctx, '/adidea', t(lang).rateLimit(limit.retryAfterSeconds), false, lang)
        return
      }
      const prompt = `Someone asked for a Facebook Ad idea for "${topic}". Using only facts from my MongoDB data (never inventing prices, clients, or results), suggest a short framework and offer to contact me for a custom campaign.`
      const result = await askAssistant(prompt, `Visitor name: ${getVisitorName(ctx)}`, pref, String(ctx.from?.id || ''))
      await replyAndLog(ctx, '/adidea', result.reply, result.usedAi, result.language || lang)
      return
    }

    await replyAndLog(ctx, '/adidea', generateAdIdeaTemplate(topic), false, lang)
  })

  bot.command('hooks', async (ctx) => {
    const topic = getCommandArg(ctx)
    const { lang } = await resolveLang(ctx, topic)
    if (!topic) {
      await replyAndLog(ctx, '/hooks', 'Usage: /hooks learning MERN stack as a beginner', false, lang)
      return
    }
    await replyAndLog(ctx, '/hooks', generateSocialHookTemplates(topic), false, lang)
  })

  bot.command('ask', async (ctx) => {
    const question = getCommandArg(ctx)
    const userId = String(ctx.from?.id || '')
    const { pref, lang } = await resolveLang(ctx, question)
    if (!question) {
      await replyAndLog(ctx, '/ask', 'Usage: /ask Do you build websites or run Facebook ads?', false, lang)
      return
    }
    const limit = await checkPersistentRateLimit(`tg:${userId}`)
    if (!limit.allowed) {
      await replyAndLog(ctx, '/ask', t(lang).rateLimit(limit.retryAfterSeconds), false, lang)
      return
    }
    const result = await askAssistant(question, `Visitor name: ${getVisitorName(ctx)}`, pref, userId)
    const replyLang = result.language || lang
    const logDoc = await saveLog(ctx, '/ask', question, result.reply, result.usedAi, {
      isUnanswered: result.isUnanswered,
    })
    const safeText = result.reply.length > 4000 ? `${result.reply.slice(0, 3997)}...` : result.reply
    await ctx.reply(safeText, buildAiInlineKeyboard(replyLang, logDoc?._id?.toString() || ''))
  })

  // --- VOICE MESSAGES (Speech-to-Text + Grounded AI + Optional Voice Reply) ---
  bot.on('voice', async (ctx) => {
    const userId = String(ctx.from?.id || '')
    const duration = Number(ctx.message?.voice?.duration) || 0
    const { pref, lang: initialLang } = await resolveLang(ctx, '')
    const settings = await getBotSettings()

    if (!settings.voiceEnabled) {
      await replyAndLog(ctx, 'voice', t(initialLang).voiceDisabled, false, initialLang)
      return
    }

    const limit = await checkPersistentRateLimit(`tg:${userId}`)
    if (!limit.allowed) {
      await replyAndLog(
        ctx,
        'rate_limited',
        t(initialLang).rateLimit(limit.retryAfterSeconds),
        false,
        initialLang,
      )
      return
    }

    const maxSec = settings.maxVoiceSeconds || 45
    if (duration > maxSec) {
      await replyAndLog(ctx, 'voice', t(initialLang).voiceTooLong(maxSec), false, initialLang)
      return
    }

    if (!isAiConfigured() || !process.env.GEMINI_API_KEY?.trim()) {
      const persona = await getPersona(initialLang)
      await replyAndLog(ctx, 'voice', t(initialLang).voiceFailed(persona.displayName), false, initialLang)
      return
    }

    try {
      await ctx.sendChatAction('typing')
      const audioBuffer = await downloadTelegramVoice(ctx, ctx.message.voice.file_id)
      const mimeType = ctx.message.voice.mime_type || 'audio/ogg'
      const stt = await transcribeAndDetectAudio(audioBuffer, mimeType, pref)
      const replyLang = pref === 'auto' ? stt.language : pref
      const strings = t(replyLang)

      if (!stt.transcript) {
        await saveLog(ctx, 'voice', `[Voice ${duration}s]`, strings.voiceNotClear, false, {
          isVoice: true,
          duration,
        })
        await ctx.reply(strings.voiceNotClear, getMainMenuKeyboard(replyLang))
        return
      }

      const aiResult = await askAssistant(
        stt.transcript,
        `Visitor name: ${getVisitorName(ctx)} (via voice message)`,
        replyLang,
        userId,
      )
      const fullReply = `${strings.voiceHeard(stt.transcript)}\n\n${aiResult.reply}`
      const voiceLogDoc = await saveLog(ctx, 'voice', stt.transcript, fullReply, aiResult.usedAi, {
        isVoice: true,
        duration,
        isUnanswered: aiResult.isUnanswered,
      })

      await ctx.reply(
        fullReply.length > 4000 ? `${fullReply.slice(0, 3997)}...` : fullReply,
        buildAiInlineKeyboard(replyLang, voiceLogDoc?._id?.toString() || ''),
      )

      const wantsVoiceReply = await getUserVoicePref(userId)
      if (wantsVoiceReply && settings.voiceRepliesEnabled) {
        await ctx.sendChatAction('record_voice').catch(() => {})
        const audioReply = await synthesizeVoiceAudio(aiResult.reply, replyLang)
        if (audioReply?.buffer) {
          await ctx.replyWithAudio(
            { source: audioReply.buffer, filename: audioReply.filename },
            { title: 'Reply from Marelign' },
          )
        }
      }
    } catch (error) {
      console.error('[Voice] Processing failed:', error.message)
      const persona = await getPersona(initialLang)
      const fallbackMsg = t(initialLang).voiceFailed(persona.displayName)
      await saveLog(ctx, 'voice', `[Voice ${duration}s]`, fallbackMsg, false, {
        isVoice: true,
        duration,
      })
      await ctx.reply(fallbackMsg, getMainMenuKeyboard(initialLang))
    }
  })

  // --- TEXT MESSAGES (Active Contact Form OR Multilingual Grounded AI) ---
  bot.on('text', async (ctx) => {
    const text = ctx.message.text.trim()
    const userId = String(ctx.from?.id || '')
    const { pref, lang } = await resolveLang(ctx, text)
    const strings = t(lang)

    if (text.startsWith('/')) {
      await clearContactSession(userId)
      await replyAndLog(ctx, text.split(' ')[0], strings.unknownCmd, false, lang)
      return
    }

    // Active "Contact me" 4-step form
    const session = await getContactSession(userId)
    if (session) {
      const steps = getContactSteps(lang)
      const currentStep = steps[session.stepIndex]
      session.data[currentStep.key] = text
      session.stepIndex += 1

      if (session.stepIndex < steps.length) {
        await saveContactSession(userId, session)
        const nextQuestion = steps[session.stepIndex].question
        await saveLog(ctx, 'contact_form', text, nextQuestion, false)
        await ctx.reply(nextQuestion, getCancelKeyboard(lang))
        return
      }

      await clearContactSession(userId)
      const { name, business, need, contact } = session.data
      const senderUsername = ctx.from?.username ? `@${ctx.from.username}` : ''

      let savedToDb = false
      if (isDbConnected()) {
        try {
          await ContactRequest.create({
            name,
            business,
            need,
            contact,
            telegramUserId: userId,
            telegramUsername: senderUsername,
          })
          savedToDb = true
        } catch (error) {
          console.error('[Bot] Failed to save contact request:', error.message)
        }
      }

      const sl = strings.summaryLabels
      const summary = [
        `• ${sl.name}: ${name}`,
        `• ${sl.business}: ${business}`,
        `• ${sl.need}: ${need}`,
        `• ${sl.contact}: ${contact}`,
      ].join('\n')

      const ownerChatId = getOwnerChatId()
      if (ownerChatId) {
        const ownerNotice = [
          `🔔 New Contact Request! (${lang.toUpperCase()})`,
          ``,
          `• Name: ${name}`,
          `• Business: ${business}`,
          `• Need: ${need}`,
          `• Contact: ${contact}`,
          `• From Telegram: ${getVisitorName(ctx)}${senderUsername ? ` (${senderUsername})` : ''} [ID: ${userId}]`,
          `• Saved in MongoDB: ${savedToDb ? 'Yes ✅' : 'No ❌'}`,
        ].join('\n')
        try {
          await ctx.telegram.sendMessage(ownerChatId, ownerNotice)
        } catch (error) {
          console.error('[Bot] Failed to send contact request to OWNER_CHAT_ID:', error.message)
        }
      }

      const persona = await getPersona()
      const confirmation = strings.contactConfirmed(name, summary, persona.displayName)
      await replyAndLog(ctx, 'contact_submitted', confirmation, false, lang)
      return
    }

    const limit = await checkPersistentRateLimit(`tg:${userId}`)
    if (!limit.allowed) {
      await replyAndLog(ctx, 'rate_limited', strings.rateLimit(limit.retryAfterSeconds), false, lang)
      return
    }

    const result = await askAssistant(text, `Visitor name: ${getVisitorName(ctx)}`, pref, userId)
    const replyLang = result.language || lang
    const logDoc = await saveLog(ctx, 'chat', text, result.reply, result.usedAi, {
      isUnanswered: result.isUnanswered,
    })
    const safeText = result.reply.length > 4000 ? `${result.reply.slice(0, 3997)}...` : result.reply
    await ctx.reply(safeText, buildAiInlineKeyboard(replyLang, logDoc?._id?.toString() || ''))
  })

  // --- INLINE BUTTON CALLBACKS (Feedback 👍/👎 & Quick Actions) ---
  bot.on('callback_query', async (ctx) => {
    const data = String(ctx.callbackQuery?.data || '')

    if (data.startsWith('fb:')) {
      const [, rating, logId] = data.split(':')
      if ((rating === 'up' || rating === 'down') && logId && isDbConnected()) {
        try {
          await MessageLog.findByIdAndUpdate(logId, { feedback: rating })
        } catch (error) {
          console.error('[Bot] Failed to save feedback:', error.message)
        }
      }
      await ctx.answerCbQuery(rating === 'up' ? 'Thanks for the feedback! 👍' : 'Thanks! I will improve this answer.')
      return
    }

    if (data === 'act:prices') {
      await ctx.answerCbQuery()
      await sendPrices(ctx)
      return
    }

    if (data === 'act:contact') {
      await ctx.answerCbQuery()
      await startContactFlow(ctx)
      return
    }

    await ctx.answerCbQuery()
  })

  bot.catch((error) => {
    console.error('[Bot] Runtime error:', error.message)
  })

  const webhookBaseUrl = process.env.TELEGRAM_WEBHOOK_URL?.trim().replace(/\/$/, '')
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || ''

  const maxAttempts = 3
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const me = await bot.telegram.getMe()
      botInstance = bot

      if (webhookBaseUrl) {
        const webhookUrl = `${webhookBaseUrl}/api/telegram/webhook`
        await bot.telegram.setWebhook(
          webhookUrl,
          webhookSecret ? { secret_token: webhookSecret } : undefined,
        )
        botStatus = {
          running: true,
          username: me.username,
          mode: 'webhook',
          message: `Webhook active as @${me.username}`,
        }
        console.log(`[Bot] Telegram bot running via WEBHOOK as @${me.username} -> ${webhookUrl}`)
        return bot
      }

      // Local development: polling mode
      await bot.telegram.deleteWebhook({ drop_pending_updates: false }).catch(() => {})
      bot.launch().catch((error) => {
        console.error('[Bot] Polling stopped:', error.message)
        botStatus = { running: false, username: me.username, mode: 'stopped', message: error.message }
      })
      botStatus = {
        running: true,
        username: me.username,
        mode: 'polling',
        message: `Connected as @${me.username}`,
      }
      console.log(`[Bot] Telegram bot running via polling as @${me.username}`)
      return bot
    } catch (error) {
      const isNetworkReset =
        error.message.includes('ECONNRESET') ||
        error.message.includes('ETIMEDOUT') ||
        error.message.includes('ENOTFOUND')

      if (isNetworkReset && attempt < maxAttempts) {
        console.warn(`[Bot] Connection attempt ${attempt}/${maxAttempts} failed (${error.message}). Retrying in 2s...`)
        await new Promise((resolve) => setTimeout(resolve, 2000))
        continue
      }

      console.error('[Bot] Failed to start Telegram bot:', error.message)
      botStatus = {
        running: false,
        username: null,
        mode: 'error',
        message: error.message,
      }
      return null
    }
  }

  return null
}

export function stopTelegramBot(signal) {
  if (botInstance) {
    try {
      botInstance.stop(signal)
      botInstance = null
      botStatus = { running: false, username: null, message: `Stopped (${signal})` }
    } catch {
      // Ignore stop errors during shutdown
    }
  }
}
