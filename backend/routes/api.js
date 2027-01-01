import express from 'express'
import mongoose from 'mongoose'
import { isDbConnected } from '../config/db.js'
import Task, { TASK_CATEGORIES, TASK_PRIORITIES } from '../models/Task.js'
import Note, { NOTE_CATEGORIES } from '../models/Note.js'
import MessageLog from '../models/MessageLog.js'
import Profile from '../models/Profile.js'
import ContactRequest, { REQUEST_CHANNELS, REQUEST_STATUSES } from '../models/ContactRequest.js'
import Faq from '../models/Faq.js'
import AdminUser, { ADMIN_ROLES } from '../models/AdminUser.js'
import Subscriber from '../models/Subscriber.js'
import {
  broadcastTelegramMessage,
  getBotStatus,
} from '../bot/telegramBot.js'
import { getChannelsStatus, sendChannelMessage } from '../services/omnichannelService.js'
import {
  authenticateAdmin,
  checkLoginRateLimit,
  clearLoginRateLimit,
  createSessionToken,
  hashPassword,
  isAdminAuthConfigured,
  requireAuth,
  requireRole,
  revokeSessionToken,
} from '../services/authService.js'
import { getBotSettings, updateBotSettings } from '../services/settingsService.js'
import {
  askAssistant,
  detectLanguage,
  generateAdIdeaTemplate,
  generateSocialHookTemplates,
  getAiProviderName,
  getCurrentLocalTime,
  getOwnerProfile,
  getPersona,
  isAiConfigured,
  parseTextAndCategory,
} from '../services/assistantService.js'
import { checkPersistentRateLimit } from '../services/rateLimiter.js'
import {
  synthesizeVoiceAudio,
  transcribeAndDetectAudio,
} from '../services/voiceService.js'

const router = express.Router()

function requireDb(req, res, next) {
  if (!isDbConnected()) {
    return res.status(503).json({
      error: 'MongoDB is not connected yet. Check MONGODB_URI in backend/.env and restart the server.',
    })
  }
  return next()
}

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id)
}

// Health & system status (public, safe summary only)
router.get('/health', async (req, res) => {
  const settings = await getBotSettings()
  res.json({
    ok: true,
    database: isDbConnected(),
    telegram: getBotStatus(),
    ai: {
      configured: isAiConfigured(),
      provider: getAiProviderName(),
    },
    voice: {
      enabled: settings.voiceEnabled,
      repliesEnabled: settings.voiceRepliesEnabled,
      maxSeconds: settings.maxVoiceSeconds,
    },
    maintenanceMode: settings.maintenanceMode,
    channels: getChannelsStatus(),
    authConfigured: isAdminAuthConfigured(),
    profile: getOwnerProfile(),
    localTime: getCurrentLocalTime(),
  })
})

// --- ADMIN AUTH (Public login endpoint) ---
router.post('/auth/login', async (req, res) => {
  if (!isAdminAuthConfigured() && !isDbConnected()) {
    return res.status(503).json({
      error:
        'Admin login is not configured yet. Set ADMIN_PASSWORD (at least 6 characters) and ADMIN_TOKEN_SECRET in backend/.env, then restart the backend.',
    })
  }

  const limit = checkLoginRateLimit(req.ip)
  if (!limit.allowed) {
    return res.status(429).json({
      error: `Too many login attempts. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
    })
  }

  const username = String(req.body?.username || '').trim()
  const password = String(req.body?.password || '')

  const account = await authenticateAdmin(username, password)
  if (!account) {
    return res.status(401).json({ error: 'Invalid username or password.' })
  }

  clearLoginRateLimit(req.ip)
  const token = createSessionToken(account.username, account.role)
  return res.json({
    token,
    user: { username: account.username, role: account.role },
  })
})

// Every route below this line requires a valid admin Bearer token
router.use(requireAuth)

router.get('/auth/me', (req, res) => {
  res.json({ user: req.admin })
})

router.post('/auth/logout', (req, res) => {
  revokeSessionToken(req.token)
  res.json({ ok: true })
})

// --- PHASE 5: ADVANCED ANALYTICS ---
router.get('/analytics', requireDb, async (req, res) => {
  const [
    totalSubscribers,
    optedInSubscribers,
    subByLang,
    voiceCount,
    textCount,
    feedbackUp,
    feedbackDown,
    unansweredCount,
    aiLogsCount,
    funnelRows,
  ] = await Promise.all([
    Subscriber.countDocuments(),
    Subscriber.countDocuments({ optedIn: true }),
    Subscriber.aggregate([{ $group: { _id: '$language', count: { $sum: 1 } } }]),
    MessageLog.countDocuments({ isVoice: true }),
    MessageLog.countDocuments({ isVoice: { $ne: true }, command: { $in: ['chat', '/ask'] } }),
    MessageLog.countDocuments({ feedback: 'up' }),
    MessageLog.countDocuments({ feedback: 'down' }),
    MessageLog.countDocuments({ isUnanswered: true }),
    MessageLog.countDocuments({ usedAi: true }),
    ContactRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ])

  const languages = { en: 0, am: 0, om: 0, auto: 0 }
  for (const row of subByLang) {
    if (languages[row._id] !== undefined) languages[row._id] = row.count
  }

  const funnel = { new: 0, contacted: 0, proposal: 0, won: 0, closed: 0 }
  for (const row of funnelRows) {
    if (funnel[row._id] !== undefined) funnel[row._id] = row.count
  }

  res.json({
    subscribers: { total: totalSubscribers, optedIn: optedInSubscribers, languages },
    messages: { voice: voiceCount, text: textCount, aiReplies: aiLogsCount, unanswered: unansweredCount },
    feedback: { up: feedbackUp, down: feedbackDown },
    funnel,
  })
})

// --- PHASE 5: BOT SETTINGS (Owner-only edit) ---
router.get('/settings', async (req, res) => {
  res.json(await getBotSettings())
})

router.put('/settings', requireDb, requireRole('owner'), async (req, res) => {
  const updated = await updateBotSettings(req.body || {})
  res.json(updated)
})

// --- PHASE 5: TEAM ACCOUNTS & RBAC (Owner-only) ---
router.get('/team', requireDb, requireRole('owner'), async (req, res) => {
  const users = await AdminUser.find({}, { passwordHash: 0 }).sort({ createdAt: 1 }).lean()
  res.json(users)
})

router.post('/team', requireDb, requireRole('owner'), async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const role = ADMIN_ROLES.includes(req.body?.role) ? req.body.role : 'agent'

  if (!username || username.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters.' })
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' })
  }

  const existing = await AdminUser.findOne({ username })
  if (existing) {
    return res.status(409).json({ error: 'Username already exists.' })
  }

  const created = await AdminUser.create({
    username,
    passwordHash: hashPassword(password),
    role,
    active: true,
  })
  return res.status(201).json({
    _id: created._id,
    username: created.username,
    role: created.role,
    active: created.active,
    createdAt: created.createdAt,
  })
})

router.delete('/team/:id', requireDb, requireRole('owner'), async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid user ID.' })
  }
  const target = await AdminUser.findById(req.params.id)
  if (!target) return res.status(404).json({ error: 'User not found.' })
  if (target.username === req.admin?.username) {
    return res.status(400).json({ error: 'You cannot delete your own logged-in account.' })
  }
  await AdminUser.findByIdAndDelete(req.params.id)
  return res.json({ deleted: true, id: req.params.id })
})

// --- PHASE 5: SUBSCRIBERS & BROADCASTS (Owner-only) ---
router.get('/subscribers', requireDb, requireRole('owner'), async (req, res) => {
  const [total, optedIn, recent] = await Promise.all([
    Subscriber.countDocuments(),
    Subscriber.countDocuments({ optedIn: true }),
    Subscriber.find().sort({ lastSeenAt: -1 }).limit(30).lean(),
  ])
  res.json({ total, optedIn, recent })
})

router.post('/broadcast', requireDb, requireRole('owner'), async (req, res) => {
  const text = String(req.body?.message || '').trim()
  const language = String(req.body?.language || 'all')
  if (!text) {
    return res.status(400).json({ error: 'Broadcast message cannot be empty.' })
  }
  try {
    const result = await broadcastTelegramMessage(text, language)
    await MessageLog.create({
      username: req.admin?.username || 'owner',
      command: 'broadcast',
      userMessage: `[Broadcast -> ${language.toUpperCase()}]`,
      botReply: text.slice(0, 4000),
      usedAi: false,
      channel: 'dashboard',
    })
    return res.json(result)
  } catch (error) {
    return res.status(502).json({ error: error.message })
  }
})

// Dashboard summary stats
router.get('/stats', async (req, res) => {
  if (!isDbConnected()) {
    return res.json({
      totalTasks: 0,
      pendingTasks: 0,
      completedTasks: 0,
      totalNotes: 0,
      totalLogs: 0,
      totalRequests: 0,
      newRequests: 0,
      byCategory: {},
      database: false,
    })
  }

  const [
    totalTasks,
    pendingTasks,
    completedTasks,
    totalNotes,
    totalLogs,
    totalRequests,
    newRequests,
    unansweredCount,
    catCounts,
  ] = await Promise.all([
    Task.countDocuments(),
    Task.countDocuments({ completed: false }),
    Task.countDocuments({ completed: true }),
    Note.countDocuments(),
    MessageLog.countDocuments(),
    ContactRequest.countDocuments(),
    ContactRequest.countDocuments({ status: 'new' }),
    MessageLog.countDocuments({ isUnanswered: true }),
    Task.aggregate([
      { $match: { completed: false } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
  ])

  const byCategory = {}
  for (const row of catCounts) {
    byCategory[row._id] = row.count
  }

  res.json({
    totalTasks,
    pendingTasks,
    completedTasks,
    totalNotes,
    totalLogs,
    totalRequests,
    newRequests,
    unansweredCount,
    byCategory,
    database: true,
  })
})

function sanitizeProfileTranslations(raw) {
  const cleanSection = (sec) => ({
    bio: String(sec?.bio || '').trim(),
    services: String(sec?.services || '').trim(),
    myWork: String(sec?.myWork || '').trim(),
    prices: String(sec?.prices || '').trim(),
    contactInfo: String(sec?.contactInfo || '').trim(),
  })
  return {
    am: cleanSection(raw?.am),
    om: cleanSection(raw?.om),
  }
}

function sanitizeFaqTranslations(raw) {
  const cleanFaq = (item) => ({
    question: String(item?.question || '').trim(),
    answer: String(item?.answer || '').trim(),
  })
  return {
    am: cleanFaq(raw?.am),
    om: cleanFaq(raw?.om),
  }
}

// --- BOT PERSONA ("Respond AS Me") ---
router.get('/profile', async (req, res) => {
  const persona = await getPersona('en')
  res.json(persona)
})

router.put('/profile', requireDb, async (req, res) => {
  const {
    displayName,
    headline,
    location,
    bio,
    services,
    myWork,
    prices,
    contactInfo,
    extraInstructions,
    translations,
  } = req.body || {}

  const cleanTranslations = sanitizeProfileTranslations(translations)

  const updated = await Profile.findOneAndUpdate(
    { key: 'owner' },
    {
      $set: {
        displayName: String(displayName || 'Marelign').trim(),
        headline: String(headline || '').trim(),
        location: String(location || 'Ethiopia').trim(),
        bio: String(bio || '').trim(),
        services: String(services || '').trim(),
        myWork: String(myWork || '').trim(),
        prices: String(prices || '').trim(),
        contactInfo: String(contactInfo || '').trim(),
        extraInstructions: String(extraInstructions || '').trim(),
        translations: cleanTranslations,
      },
    },
    { new: true, upsert: true, runValidators: true },
  ).lean()

  res.json({
    displayName: updated.displayName,
    headline: updated.headline,
    location: updated.location,
    bio: updated.bio,
    services: updated.services,
    myWork: updated.myWork,
    prices: updated.prices,
    contactInfo: updated.contactInfo,
    extraInstructions: updated.extraInstructions,
    translations: sanitizeProfileTranslations(updated.translations),
  })
})

// --- FAQs (Stored in MongoDB with EN/AM/OM and used directly by Gemini AI) ---
router.get('/faqs', requireDb, async (req, res) => {
  const faqs = await Faq.find().sort({ createdAt: -1 })
  res.json(faqs)
})

router.post('/faqs', requireDb, async (req, res) => {
  const question = String(req.body?.question || '').trim()
  const answer = String(req.body?.answer || '').trim()
  const category = String(req.body?.category || 'general').trim() || 'general'
  const translations = sanitizeFaqTranslations(req.body?.translations)
  if (!question || !answer) {
    return res.status(400).json({ error: 'Both question and answer are required.' })
  }
  const faq = await Faq.create({ question, answer, category, translations })
  res.status(201).json(faq)
})

router.put('/faqs/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid FAQ ID.' })
  }
  const question = String(req.body?.question || '').trim()
  const answer = String(req.body?.answer || '').trim()
  const category = String(req.body?.category || 'general').trim() || 'general'
  const translations = sanitizeFaqTranslations(req.body?.translations)
  if (!question || !answer) {
    return res.status(400).json({ error: 'Both question and answer are required.' })
  }
  const updated = await Faq.findByIdAndUpdate(
    req.params.id,
    { question, answer, category, translations },
    { new: true, runValidators: true },
  )
  if (!updated) return res.status(404).json({ error: 'FAQ not found.' })
  res.json(updated)
})

router.delete('/faqs/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid FAQ ID.' })
  }
  const deleted = await Faq.findByIdAndDelete(req.params.id)
  if (!deleted) return res.status(404).json({ error: 'FAQ not found.' })
  res.json({ deleted: true, id: req.params.id })
})

// --- UNIFIED INBOX: CONTACT REQUESTS (Telegram, Website, WhatsApp, Messenger, Instagram) ---
router.get('/requests', requireDb, async (req, res) => {
  const filter = {}
  if (req.query.status && REQUEST_STATUSES.includes(req.query.status)) {
    filter.status = req.query.status
  }
  if (req.query.channel && REQUEST_CHANNELS.includes(req.query.channel)) {
    filter.channel = req.query.channel
  }
  const requests = await ContactRequest.find(filter).sort({ createdAt: -1 })
  res.json(requests)
})

router.patch('/requests/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid request ID.' })
  }
  const updates = {}
  if (req.body?.status !== undefined) {
    if (!REQUEST_STATUSES.includes(req.body.status)) {
      return res.status(400).json({ error: 'Invalid status.' })
    }
    updates.status = req.body.status
  }
  if (typeof req.body?.adminNotes === 'string') {
    updates.adminNotes = req.body.adminNotes.trim().slice(0, 2000)
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields to update.' })
  }
  const updated = await ContactRequest.findByIdAndUpdate(
    req.params.id,
    updates,
    { new: true, runValidators: true },
  )
  if (!updated) return res.status(404).json({ error: 'Contact request not found.' })
  res.json(updated)
})

// Reply directly from Unified Inbox -> Client's channel (Telegram / WhatsApp / Messenger / Instagram)
router.post('/requests/:id/reply', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid request ID.' })
  }
  const text = String(req.body?.text || '').trim()
  if (!text) {
    return res.status(400).json({ error: 'Reply message cannot be empty.' })
  }

  const request = await ContactRequest.findById(req.params.id)
  if (!request) return res.status(404).json({ error: 'Contact request not found.' })

  const channel = request.channel || 'telegram'
  const recipientId = channel === 'telegram' ? request.telegramUserId : request.externalUserId
  if (!recipientId) {
    return res.status(400).json({ error: `No recipient ID saved for this ${channel} request.` })
  }

  try {
    await sendChannelMessage(channel, recipientId, text)
  } catch (error) {
    return res.status(502).json({ error: `Could not send ${channel} message: ${error.message}` })
  }

  request.replies.push({
    text,
    sentBy: req.admin?.username || 'admin',
    sentAt: new Date(),
  })
  if (request.status === 'new') {
    request.status = 'contacted'
  }
  await request.save()

  await MessageLog.create({
    telegramUserId: channel === 'telegram' ? recipientId : `${channel}:${recipientId}`,
    username: request.name || 'client',
    command: 'owner_reply',
    userMessage: `Reply to ${request.name} (${channel})`,
    botReply: text.slice(0, 4000),
    usedAi: false,
    channel: 'dashboard',
  })

  return res.json(request)
})

router.delete('/requests/:id', requireDb, requireRole('owner'), async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid request ID.' })
  }
  const deleted = await ContactRequest.findByIdAndDelete(req.params.id)
  if (!deleted) return res.status(404).json({ error: 'Contact request not found.' })
  res.json({ deleted: true, id: req.params.id })
})

// --- TASKS ---
router.get('/tasks', requireDb, async (req, res) => {
  const filter = {}
  if (req.query.category && TASK_CATEGORIES.includes(req.query.category)) {
    filter.category = req.query.category
  }
  if (req.query.status === 'pending') filter.completed = false
  if (req.query.status === 'completed') filter.completed = true

  const tasks = await Task.find(filter).sort({ completed: 1, createdAt: -1 })
  res.json(tasks)
})

router.post('/tasks', requireDb, async (req, res) => {
  const { title, category, priority, dueDate } = req.body || {}
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Task title is required.' })
  }

  const parsed = parseTextAndCategory(title, 'personal')
  const finalCategory = TASK_CATEGORIES.includes(category) ? category : parsed.category
  const finalPriority = TASK_PRIORITIES.includes(priority) ? priority : 'medium'

  const task = await Task.create({
    title: parsed.text,
    category: finalCategory,
    priority: finalPriority,
    dueDate: dueDate ? new Date(dueDate) : null,
    source: 'dashboard',
  })
  res.status(201).json(task)
})

router.patch('/tasks/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid task ID.' })
  }

  const updates = {}
  if (typeof req.body.completed === 'boolean') updates.completed = req.body.completed
  if (typeof req.body.title === 'string' && req.body.title.trim()) updates.title = req.body.title.trim()
  if (TASK_CATEGORIES.includes(req.body.category)) updates.category = req.body.category
  if (TASK_PRIORITIES.includes(req.body.priority)) updates.priority = req.body.priority
  if (req.body.dueDate !== undefined) updates.dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null

  const task = await Task.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
  if (!task) return res.status(404).json({ error: 'Task not found.' })
  res.json(task)
})

router.delete('/tasks/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid task ID.' })
  }
  const task = await Task.findByIdAndDelete(req.params.id)
  if (!task) return res.status(404).json({ error: 'Task not found.' })
  res.json({ deleted: true, id: req.params.id })
})

// --- NOTES ---
router.get('/notes', requireDb, async (req, res) => {
  const filter = {}
  if (req.query.category && NOTE_CATEGORIES.includes(req.query.category)) {
    filter.category = req.query.category
  }
  if (req.query.q && String(req.query.q).trim()) {
    const safeQ = String(req.query.q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    filter.$or = [
      { title: { $regex: safeQ, $options: 'i' } },
      { content: { $regex: safeQ, $options: 'i' } },
    ]
  }
  const notes = await Note.find(filter).sort({ createdAt: -1 })
  res.json(notes)
})

router.post('/notes', requireDb, async (req, res) => {
  const { title, content, category } = req.body || {}
  if (!content || !String(content).trim()) {
    return res.status(400).json({ error: 'Note content is required.' })
  }

  const parsed = parseTextAndCategory(content, 'idea')
  const finalCategory = NOTE_CATEGORIES.includes(category) ? category : parsed.category

  const note = await Note.create({
    title: String(title || '').trim(),
    content: parsed.text,
    category: finalCategory,
    source: 'dashboard',
  })
  res.status(201).json(note)
})

router.delete('/notes/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid note ID.' })
  }
  const note = await Note.findByIdAndDelete(req.params.id)
  if (!note) return res.status(404).json({ error: 'Note not found.' })
  res.json({ deleted: true, id: req.params.id })
})

// --- TELEGRAM & ASSISTANT LOGS ---
router.get('/logs', async (req, res) => {
  if (!isDbConnected()) return res.json([])
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 50)
  const logs = await MessageLog.find().sort({ createdAt: -1 }).limit(limit)
  res.json(logs)
})

// --- ASSISTANT PLAYGROUND (works free + with AI key) ---
router.post('/assistant/adidea', async (req, res) => {
  const topic = String(req.body?.topic || '').trim()
  if (!topic) {
    return res.status(400).json({ error: 'Please enter a product or campaign topic.' })
  }

  const mode = req.body?.mode === 'hooks' ? 'hooks' : 'adidea'
  let reply
  let usedAi = false
  let provider = 'Free Built-In Mode'

  if (mode === 'hooks') {
    if (isAiConfigured()) {
      const result = await askAssistant(
        `Give me 3 scroll-stopping social media content hooks and 1 short caption idea for: "${topic}".`,
      )
      reply = result.reply
      usedAi = result.usedAi
      provider = result.provider
    } else {
      reply = generateSocialHookTemplates(topic)
    }
  } else if (isAiConfigured()) {
    const result = await askAssistant(
      `Create a Facebook Ad copy for "${topic}" with: 1) Hook, 2) Short body text, 3) Clear Call to Action, 4) One testing or targeting tip.`,
    )
    reply = result.reply
    usedAi = result.usedAi
    provider = result.provider
  } else {
    reply = generateAdIdeaTemplate(topic)
  }

  if (isDbConnected()) {
    await MessageLog.create({
      username: getOwnerProfile().name,
      command: mode === 'hooks' ? '/hooks' : '/adidea',
      userMessage: topic,
      botReply: reply.slice(0, 4000),
      usedAi,
      channel: 'dashboard',
    })
  }

  res.json({ reply, usedAi, provider })
})

router.post('/assistant/ask', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim()
  if (!prompt) {
    return res.status(400).json({ error: 'Please type a message.' })
  }

  const limit = await checkPersistentRateLimit(`web:${req.ip || 'local'}`)
  if (!limit.allowed) {
    const lang = detectLanguage(prompt)
    return res.status(429).json({
      error:
        lang === 'am'
          ? `ብዙ መልዕክቶችን ልከዋል። እባክዎ ${limit.retryAfterSeconds} ሰከንድ ቆይተው ይሞክሩ።`
          : lang === 'om'
            ? `Ergaawwan baay'ee ergitan. Maaloo sekondii ${limit.retryAfterSeconds} eegaa yaalaa.`
            : `Too many messages. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
    })
  }

  const result = await askAssistant(prompt)

  if (isDbConnected()) {
    await MessageLog.create({
      username: getOwnerProfile().name,
      command: '/ask',
      userMessage: prompt,
      botReply: result.reply.slice(0, 4000),
      usedAi: result.usedAi,
      isUnanswered: Boolean(result.isUnanswered),
      channel: 'dashboard',
    })
  }

  res.json(result)
})

// Voice Assistant test endpoint for Dashboard AI Lab
router.post('/assistant/voice', async (req, res) => {
  const settings = await getBotSettings()
  if (!settings.voiceEnabled) {
    return res.status(503).json({ error: 'Voice feature is disabled in Settings.' })
  }
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is required for voice processing.' })
  }

  const limit = await checkPersistentRateLimit(`web_voice:${req.ip || 'local'}`)
  if (!limit.allowed) {
    return res.status(429).json({
      error: `Too many voice messages. Please wait ${limit.retryAfterSeconds} seconds.`,
    })
  }

  const { audioBase64, mimeType, preferredLang, duration } = req.body || {}
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return res.status(400).json({ error: 'Audio data is required.' })
  }

  const audioBuffer = Buffer.from(audioBase64, 'base64')
  if (audioBuffer.length === 0 || audioBuffer.length > 4 * 1024 * 1024) {
    return res.status(400).json({ error: 'Audio clip is empty or exceeds 4 MB limit.' })
  }

  try {
    const stt = await transcribeAndDetectAudio(
      audioBuffer,
      String(mimeType || 'audio/webm'),
      String(preferredLang || 'auto'),
    )
    if (!stt.transcript) {
      return res.json({
        transcript: '',
        language: stt.language,
        reply: 'Could not hear clearly. Please try speaking again closer to your microphone.',
        usedAi: false,
        provider: 'STT',
        audioBase64: null,
        audioMimeType: null,
      })
    }

    const aiResult = await askAssistant(
      stt.transcript,
      'Visitor testing via Dashboard AI Lab voice microphone.',
      preferredLang && preferredLang !== 'auto' ? preferredLang : stt.language,
    )

    let replyAudioBase64 = null
    let replyAudioMimeType = null
    if (settings.voiceRepliesEnabled) {
      const tts = await synthesizeVoiceAudio(aiResult.reply, aiResult.language || stt.language)
      if (tts?.buffer) {
        replyAudioBase64 = tts.buffer.toString('base64')
        replyAudioMimeType = tts.mimeType
      }
    }

    if (isDbConnected()) {
      await MessageLog.create({
        username: getOwnerProfile().name,
        command: 'voice',
        userMessage: stt.transcript.slice(0, 2000),
        botReply: aiResult.reply.slice(0, 4000),
        usedAi: aiResult.usedAi,
        isVoice: true,
        voiceDuration: Number(duration) || 0,
        isUnanswered: Boolean(aiResult.isUnanswered),
        channel: 'dashboard',
      })
    }

    return res.json({
      transcript: stt.transcript,
      language: aiResult.language || stt.language,
      reply: aiResult.reply,
      usedAi: aiResult.usedAi,
      provider: aiResult.provider,
      audioBase64: replyAudioBase64,
      audioMimeType: replyAudioMimeType,
    })
  } catch (error) {
    console.error('[API Voice] Error:', error.message)
    return res.status(500).json({ error: error.message || 'Voice processing failed.' })
  }
})

export default router
