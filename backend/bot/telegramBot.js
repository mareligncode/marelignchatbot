import https from 'node:https'
import { Markup, Telegraf } from 'telegraf'
import { isDbConnected } from '../config/db.js'
import Task from '../models/Task.js'
import Note from '../models/Note.js'
import MessageLog from '../models/MessageLog.js'
import ContactRequest from '../models/ContactRequest.js'
import ContactSession from '../models/ContactSession.js'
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
import { checkRateLimit } from '../services/rateLimiter.js'

let botInstance = null
let botStatus = { running: false, username: null, message: 'Not started' }

export function getBotStatus() {
  return botStatus
}

function getAllowedOwnerIds() {
  const raw = process.env.ALLOWED_TELEGRAM_IDS || ''
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

/**
 * Anyone can chat with Marelign's bot publicly.
 * Private admin commands (/task, /tasks, /done, /note, /notes) are restricted
 * to ALLOWED_TELEGRAM_IDS once you set your ID in backend/.env.
 */
function isOwner(ctx) {
  const allowed = getAllowedOwnerIds()
  if (allowed.length === 0) return true
  const senderId = String(ctx.from?.id || '')
  return allowed.includes(senderId)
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

async function saveLog(ctx, command, userMessage, botReply, usedAi = false) {
  if (!isDbConnected()) return
  try {
    await MessageLog.create({
      telegramUserId: String(ctx.from?.id || ''),
      username: ctx.from?.username || ctx.from?.first_name || 'visitor',
      command,
      userMessage: String(userMessage || '').slice(0, 2000),
      botReply: String(botReply || '').slice(0, 4000),
      usedAi,
      channel: 'telegram',
    })
  } catch (error) {
    console.error('[Bot] Failed to save message log:', error.message)
  }
}

// Fallback in-memory session map (used only if MongoDB is disconnected)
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

const CONTACT_STEPS = [
  { key: 'name', question: '1/4) What is your name?' },
  { key: 'business', question: '2/4) What is your business or page name?' },
  {
    key: 'need',
    question: '3/4) What do you need help with? (e.g., Facebook Ads, Telegram bot, website, social media)',
  },
  {
    key: 'contact',
    question: '4/4) What is your phone number or Telegram @username so I can reach you?',
  },
]

function getOwnerChatId() {
  const explicit = process.env.OWNER_CHAT_ID?.trim()
  if (explicit) return explicit
  const allowed = getAllowedOwnerIds()
  return allowed[0] || ''
}

function getCancelKeyboard() {
  return Markup.keyboard([['Cancel']]).resize()
}

function getRateLimitMessage(text, retryAfterSeconds) {
  if (detectLanguage(text) === 'am') {
    return `⏳ ብዙ መልዕክቶችን በፍጥነት ልከዋል። እባክዎ ${retryAfterSeconds} ሰከንድ ቆይተው እንደገና ይሞክሩ ወይም «Contact me» የሚለውን ቁልፍ ይጫኑ።`
  }
  return `⏳ You're sending messages a bit fast. Please wait ${retryAfterSeconds}s and try again, or tap "Contact me" to reach me directly.`
}

// Persistent menu buttons shown right under the Telegram chat box
function getMainMenuKeyboard() {
  return Markup.keyboard([
    ['About me', 'Services'],
    ['My work', 'Prices'],
    ['Contact me'],
  ]).resize()
}

async function replyAndLog(ctx, command, replyText, usedAi = false, withMenu = true) {
  const userMessage = ctx.message?.text || command
  await saveLog(ctx, command, userMessage, replyText, usedAi)
  const safeText = replyText.length > 4000 ? `${replyText.slice(0, 3997)}...` : replyText
  return withMenu ? ctx.reply(safeText, getMainMenuKeyboard()) : ctx.reply(safeText)
}

function getPublicHelpText(persona) {
  return [
    `👇 Tap a button below or type any message and I'll reply as ${persona.displayName}!`,
    ``,
    `Quick Commands:`,
    `• /about — About me`,
    `• /services — Services I offer`,
    `• /work — My work & projects`,
    `• /prices — Starting prices`,
    `• /contact — Contact me`,
    `• /adidea <topic> — Get a Facebook Ad idea`,
    `• /hooks <topic> — Get 3 social media content hooks`,
    `• /ask <question> — Ask me anything`,
  ].join('\n')
}

function getOwnerHelpText() {
  return [
    ``,
    `🔐 Owner Commands (only for you):`,
    `• /task <text> — Add a task (#dev #social #ads #ai #personal)`,
    `• /tasks — Show pending tasks`,
    `• /done <number> — Mark task # as done`,
    `• /note <text> — Save a quick note or ad copy`,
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

  bot.start(async (ctx) => {
    const persona = await getPersona()
    const visitor = getVisitorName(ctx)
    const parts = [
      `Selam ${visitor}! 👋`,
      `I'm ${persona.displayName} — ${persona.headline} based in ${persona.location}.`,
      ``,
      `Ask me anything about web/MERN development, Telegram bots, social media, Facebook Ads, or AI — I'll respond right here!`,
      ``,
      getPublicHelpText(persona),
    ]
    if (isOwner(ctx) && getAllowedOwnerIds().length > 0) {
      parts.push(getOwnerHelpText())
    }
    await replyAndLog(ctx, '/start', parts.join('\n'))
  })

  bot.help(async (ctx) => {
    const persona = await getPersona()
    const text =
      isOwner(ctx) && getAllowedOwnerIds().length > 0
        ? `${getPublicHelpText(persona)}\n${getOwnerHelpText()}`
        : getPublicHelpText(persona)
    await replyAndLog(ctx, '/help', text)
  })

  // --- PUBLIC PROFILE BUTTONS & COMMANDS (Stored in MongoDB) ---
  async function sendAboutMe(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const persona = await getPersona()
    const reply = [
      `👋 About Me — ${persona.displayName}`,
      `${persona.headline} · ${persona.location}`,
      ``,
      persona.bio,
    ].join('\n')
    await replyAndLog(ctx, '/about', reply)
  }

  async function sendServices(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const persona = await getPersona()
    const reply = [
      `🛠️ Services I Offer:`,
      ``,
      persona.services,
      ``,
      `Tap "Prices" to see starting packages, or tap "Contact me" to send a request!`,
    ].join('\n')
    await replyAndLog(ctx, '/services', reply)
  }

  async function sendMyWork(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const persona = await getPersona()
    const reply = [
      `💼 My Work & Projects:`,
      ``,
      persona.myWork,
      ``,
      `Want something like this for your business? Tap "Contact me"!`,
    ].join('\n')
    await replyAndLog(ctx, '/work', reply)
  }

  async function sendPrices(ctx) {
    await clearContactSession(String(ctx.from?.id || ''))
    const persona = await getPersona()
    const reply = [
      `💰 Prices & Packages:`,
      ``,
      persona.prices,
    ].join('\n')
    await replyAndLog(ctx, '/prices', reply)
  }

  async function startContactFlow(ctx) {
    const userId = String(ctx.from?.id || '')
    const persona = await getPersona()
    await saveContactSession(userId, { stepIndex: 0, data: {} })

    const intro = [
      `📩 Let's get in touch — ${persona.displayName}`,
      ``,
      persona.contactInfo,
      ``,
      `To send me a quick request, please answer 4 short questions (tap Cancel anytime):`,
      ``,
      CONTACT_STEPS[0].question,
    ].join('\n')

    await saveLog(ctx, '/contact', ctx.message?.text || 'Contact me', intro, false)
    return ctx.reply(intro, getCancelKeyboard())
  }

  async function cancelContactFlow(ctx) {
    const userId = String(ctx.from?.id || '')
    const existing = await getContactSession(userId)
    if (!existing) {
      await replyAndLog(ctx, '/cancel', 'Nothing to cancel right now. Choose an option below!')
      return
    }
    await clearContactSession(userId)
    await replyAndLog(
      ctx,
      '/cancel',
      'Request cancelled. No problem—tap any button below or ask me anything!',
    )
  }

  bot.command('about', sendAboutMe)
  bot.hears(/^about me$/i, sendAboutMe)

  bot.command('services', sendServices)
  bot.hears(/^services$/i, sendServices)

  bot.command('work', sendMyWork)
  bot.hears(/^my work$/i, sendMyWork)

  bot.command('prices', sendPrices)
  bot.hears(/^prices$/i, sendPrices)

  bot.command('contact', startContactFlow)
  bot.hears(/^contact me$/i, startContactFlow)

  bot.command('cancel', cancelContactFlow)
  bot.hears(/^cancel$/i, cancelContactFlow)

  bot.command('status', async (ctx) => {
    const ownerCheck = isOwner(ctx)
    const pendingCount =
      ownerCheck && isDbConnected() ? await Task.countDocuments({ completed: false }) : 'Private'
    const noteCount = ownerCheck && isDbConnected() ? await Note.countDocuments() : 'Private'
    const reply = [
      `📊 Bot Status`,
      `• Time (Addis Ababa): ${getCurrentLocalTime()}`,
      `• AI Replies: ${isAiConfigured() ? '✅ Active' : '🆓 Free Built-In Mode'}`,
      `• Database: ${isDbConnected() ? '✅ Connected' : '❌ Disconnected'}`,
      `• Pending tasks: ${pendingCount}`,
      `• Saved notes: ${noteCount}`,
      `• Your Telegram ID: ${ctx.from?.id}`,
    ].join('\n')
    await replyAndLog(ctx, '/status', reply)
  })

  // --- OWNER-ONLY COMMANDS (Protected by ALLOWED_TELEGRAM_IDS) ---
  bot.command('task', async (ctx) => {
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/task', 'This command is private for managing my personal tasks. Feel free to send me any question instead!')
      return
    }
    const arg = getCommandArg(ctx)
    if (!arg) {
      await replyAndLog(ctx, '/task', 'Usage: /task Fix Meta pixel #ads')
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/task', 'MongoDB is not connected yet. Check MONGODB_URI in backend/.env.')
      return
    }
    const { text, category } = parseTextAndCategory(arg, 'personal')
    const task = await Task.create({
      title: text,
      category,
      source: 'telegram',
    })
    await replyAndLog(
      ctx,
      '/task',
      `✅ Task saved!\n"${task.title}"\nCategory: ${task.category.toUpperCase()}\n\nUse /tasks to view your list.`,
    )
  })

  bot.command('tasks', async (ctx) => {
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/tasks', 'This command is private. Ask me anything about my work or services instead!')
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/tasks', 'MongoDB is not connected yet. Check MONGODB_URI in backend/.env.')
      return
    }
    const tasks = await Task.find({ completed: false }).sort({ createdAt: 1 }).limit(20)
    if (tasks.length === 0) {
      await replyAndLog(ctx, '/tasks', '🎉 No pending tasks! Add one with /task <text>.')
      return
    }
    const lines = tasks.map((t, i) => `${i + 1}. [${t.category.toUpperCase()}] ${t.title}`)
    const reply = [
      `📝 Pending Tasks (${tasks.length}):`,
      '',
      ...lines,
      '',
      'Mark one done with /done <number> (example: /done 1)',
    ].join('\n')
    await replyAndLog(ctx, '/tasks', reply)
  })

  bot.command('done', async (ctx) => {
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/done', 'This command is private.')
      return
    }
    const arg = getCommandArg(ctx)
    const num = Number.parseInt(arg, 10)
    if (!num || num < 1) {
      await replyAndLog(ctx, '/done', 'Usage: /done 1 (use /tasks to see task numbers)')
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/done', 'MongoDB is not connected yet.')
      return
    }
    const tasks = await Task.find({ completed: false }).sort({ createdAt: 1 }).limit(20)
    const target = tasks[num - 1]
    if (!target) {
      await replyAndLog(ctx, '/done', `Could not find pending task #${num}. Send /tasks to check the list.`)
      return
    }
    target.completed = true
    await target.save()
    await replyAndLog(ctx, '/done', `☑️ Completed: "${target.title}"`)
  })

  bot.command('note', async (ctx) => {
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/note', 'This command is private. Feel free to chat with me normally!')
      return
    }
    const arg = getCommandArg(ctx)
    if (!arg) {
      await replyAndLog(ctx, '/note', 'Usage: /note Hook idea for shoe store ad #ads')
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/note', 'MongoDB is not connected yet. Check MONGODB_URI in backend/.env.')
      return
    }
    const { text, category } = parseTextAndCategory(arg, 'idea')
    const note = await Note.create({
      content: text,
      category,
      source: 'telegram',
    })
    await replyAndLog(
      ctx,
      '/note',
      `🗒️ Note saved!\n"${note.content}"\nCategory: ${note.category.toUpperCase()}`,
    )
  })

  bot.command('notes', async (ctx) => {
    if (!isOwner(ctx)) {
      await replyAndLog(ctx, '/notes', 'This command is private.')
      return
    }
    if (!isDbConnected()) {
      await replyAndLog(ctx, '/notes', 'MongoDB is not connected yet.')
      return
    }
    const notes = await Note.find().sort({ createdAt: -1 }).limit(5)
    if (notes.length === 0) {
      await replyAndLog(ctx, '/notes', 'No notes saved yet. Add one with /note <text>.')
      return
    }
    const lines = notes.map((n, i) => `${i + 1}. [${n.category.toUpperCase()}] ${n.content}`)
    await replyAndLog(ctx, '/notes', `🗒️ Latest Notes:\n\n${lines.join('\n\n')}`)
  })

  // --- PUBLIC AI & MARKETING COMMANDS (Replies AS Marelign) ---
  bot.command('adidea', async (ctx) => {
    const topic = getCommandArg(ctx)
    if (!topic) {
      await replyAndLog(ctx, '/adidea', 'Usage: /adidea online coffee delivery in Addis Ababa')
      return
    }

    if (isAiConfigured()) {
      const limit = checkRateLimit(`tg:${ctx.from?.id}`)
      if (!limit.allowed) {
        await replyAndLog(ctx, '/adidea', getRateLimitMessage(topic, limit.retryAfterSeconds), false)
        return
      }
      const prompt = `Someone asked for a Facebook Ad idea for "${topic}". Using only facts from my MongoDB data (never inventing prices, clients, or results), suggest a short framework and offer Contact me if they want a custom campaign.`
      const result = await askAssistant(prompt, `Visitor name: ${getVisitorName(ctx)}`)
      await replyAndLog(ctx, '/adidea', result.reply, result.usedAi)
      return
    }

    await replyAndLog(ctx, '/adidea', generateAdIdeaTemplate(topic), false)
  })

  bot.command('hooks', async (ctx) => {
    const topic = getCommandArg(ctx)
    if (!topic) {
      await replyAndLog(ctx, '/hooks', 'Usage: /hooks learning MERN stack as a beginner')
      return
    }
    await replyAndLog(ctx, '/hooks', generateSocialHookTemplates(topic), false)
  })

  bot.command('ask', async (ctx) => {
    const question = getCommandArg(ctx)
    if (!question) {
      await replyAndLog(ctx, '/ask', 'Usage: /ask Do you build websites or run Facebook ads?')
      return
    }
    const limit = checkRateLimit(`tg:${ctx.from?.id}`)
    if (!limit.allowed) {
      await replyAndLog(ctx, '/ask', getRateLimitMessage(question, limit.retryAfterSeconds), false)
      return
    }
    const result = await askAssistant(question, `Visitor name: ${getVisitorName(ctx)}`)
    await replyAndLog(ctx, '/ask', result.reply, result.usedAi)
  })

  bot.on('text', async (ctx) => {
    const text = ctx.message.text.trim()
    const userId = String(ctx.from?.id || '')

    if (text.startsWith('/')) {
      await clearContactSession(userId)
      await replyAndLog(ctx, text.split(' ')[0], 'Unknown command. Send /help to see available commands.')
      return
    }

    // Handle active "Contact me" step-by-step form (saved in MongoDB)
    const session = await getContactSession(userId)
    if (session) {
      const currentStep = CONTACT_STEPS[session.stepIndex]
      session.data[currentStep.key] = text
      session.stepIndex += 1

      if (session.stepIndex < CONTACT_STEPS.length) {
        await saveContactSession(userId, session)
        const nextQuestion = CONTACT_STEPS[session.stepIndex].question
        await saveLog(ctx, 'contact_form', text, nextQuestion, false)
        await ctx.reply(nextQuestion, getCancelKeyboard())
        return
      }

      // All 4 answers collected — clear session, save to MongoDB and notify owner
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

      const summary = [
        `• Name: ${name}`,
        `• Business: ${business}`,
        `• Need: ${need}`,
        `• Contact: ${contact}`,
      ].join('\n')

      const ownerChatId = getOwnerChatId()
      if (ownerChatId) {
        const ownerNotice = [
          `🔔 New Contact Request!`,
          ``,
          summary,
          `• From Telegram: ${getVisitorName(ctx)}${senderUsername ? ` (${senderUsername})` : ''} [ID: ${userId}]`,
          `• Saved in MongoDB: ${savedToDb ? 'Yes ✅' : 'No ❌'}`,
        ].join('\n')
        try {
          await ctx.telegram.sendMessage(ownerChatId, ownerNotice)
        } catch (error) {
          console.error('[Bot] Failed to send contact request to OWNER_CHAT_ID:', error.message)
        }
      } else {
        console.warn('[Bot] OWNER_CHAT_ID (or ALLOWED_TELEGRAM_IDS) is not set in backend/.env — request was not forwarded to Telegram.')
      }

      const persona = await getPersona()
      const confirmation = [
        `✅ Thank you, ${name}! I received your request:`,
        ``,
        summary,
        ``,
        `I (${persona.displayName}) will review it and reach out to you soon!`,
      ].join('\n')

      await replyAndLog(ctx, 'contact_submitted', confirmation, false)
      return
    }

    const limit = checkRateLimit(`tg:${userId}`)
    if (!limit.allowed) {
      await replyAndLog(ctx, 'rate_limited', getRateLimitMessage(text, limit.retryAfterSeconds), false)
      return
    }

    const result = await askAssistant(text, `Visitor name: ${getVisitorName(ctx)}`)
    await replyAndLog(ctx, 'chat', result.reply, result.usedAi)
  })

  bot.catch((error) => {
    console.error('[Bot] Runtime error:', error.message)
  })

  const maxAttempts = 3
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const me = await bot.telegram.getMe()
      // Launch polling without blocking Express startup indefinitely
      bot.launch().catch((error) => {
        console.error('[Bot] Polling stopped:', error.message)
        botStatus = { running: false, username: me.username, message: error.message }
      })
      botInstance = bot
      botStatus = {
        running: true,
        username: me.username,
        message: `Connected as @${me.username}`,
      }
      console.log(`[Bot] Telegram bot running as @${me.username}`)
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
      if (isNetworkReset) {
        console.warn('[Bot] Tip: Your internet/ISP may be resetting connections to api.telegram.org. Try switching Wi-Fi/hotspot, disabling firewall temporarily, or turning on a VPN.')
      }
      botStatus = {
        running: false,
        username: null,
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
