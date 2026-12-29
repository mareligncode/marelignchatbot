import express from 'express'
import mongoose from 'mongoose'
import { isDbConnected } from '../config/db.js'
import Task, { TASK_CATEGORIES, TASK_PRIORITIES } from '../models/Task.js'
import Note, { NOTE_CATEGORIES } from '../models/Note.js'
import MessageLog from '../models/MessageLog.js'
import Profile from '../models/Profile.js'
import ContactRequest, { REQUEST_STATUSES } from '../models/ContactRequest.js'
import Faq from '../models/Faq.js'
import { getBotStatus } from '../bot/telegramBot.js'
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  createSessionToken,
  isAdminAuthConfigured,
  requireAuth,
  verifyAdminCredentials,
} from '../services/authService.js'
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
import { checkRateLimit } from '../services/rateLimiter.js'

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
router.get('/health', (req, res) => {
  res.json({
    ok: true,
    database: isDbConnected(),
    telegram: getBotStatus(),
    ai: {
      configured: isAiConfigured(),
      provider: getAiProviderName(),
    },
    authConfigured: isAdminAuthConfigured(),
    profile: getOwnerProfile(),
    localTime: getCurrentLocalTime(),
  })
})

// --- ADMIN AUTH (Public login endpoint) ---
router.post('/auth/login', (req, res) => {
  if (!isAdminAuthConfigured()) {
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

  if (!verifyAdminCredentials(username, password)) {
    return res.status(401).json({ error: 'Invalid username or password.' })
  }

  clearLoginRateLimit(req.ip)
  const token = createSessionToken(username)
  return res.json({
    token,
    user: { username },
  })
})

// Every route below this line requires a valid admin Bearer token
router.use(requireAuth)

router.get('/auth/me', (req, res) => {
  res.json({ user: req.admin })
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
    catCounts,
  ] = await Promise.all([
    Task.countDocuments(),
    Task.countDocuments({ completed: false }),
    Task.countDocuments({ completed: true }),
    Note.countDocuments(),
    MessageLog.countDocuments(),
    ContactRequest.countDocuments(),
    ContactRequest.countDocuments({ status: 'new' }),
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
    byCategory,
    database: true,
  })
})

// --- BOT PERSONA ("Respond AS Me") ---
router.get('/profile', async (req, res) => {
  const persona = await getPersona()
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
  } = req.body || {}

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
  })
})

// --- FAQs (Stored in MongoDB and used directly by Gemini AI) ---
router.get('/faqs', requireDb, async (req, res) => {
  const faqs = await Faq.find().sort({ createdAt: -1 })
  res.json(faqs)
})

router.post('/faqs', requireDb, async (req, res) => {
  const question = String(req.body?.question || '').trim()
  const answer = String(req.body?.answer || '').trim()
  const category = String(req.body?.category || 'general').trim() || 'general'
  if (!question || !answer) {
    return res.status(400).json({ error: 'Both question and answer are required.' })
  }
  const faq = await Faq.create({ question, answer, category })
  res.status(201).json(faq)
})

router.put('/faqs/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid FAQ ID.' })
  }
  const question = String(req.body?.question || '').trim()
  const answer = String(req.body?.answer || '').trim()
  const category = String(req.body?.category || 'general').trim() || 'general'
  if (!question || !answer) {
    return res.status(400).json({ error: 'Both question and answer are required.' })
  }
  const updated = await Faq.findByIdAndUpdate(
    req.params.id,
    { question, answer, category },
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

// --- CONTACT REQUESTS (Leads from Telegram "Contact me" flow) ---
router.get('/requests', requireDb, async (req, res) => {
  const filter = {}
  if (req.query.status && REQUEST_STATUSES.includes(req.query.status)) {
    filter.status = req.query.status
  }
  const requests = await ContactRequest.find(filter).sort({ createdAt: -1 })
  res.json(requests)
})

router.patch('/requests/:id', requireDb, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid request ID.' })
  }
  if (!REQUEST_STATUSES.includes(req.body?.status)) {
    return res.status(400).json({ error: 'Invalid status.' })
  }
  const updated = await ContactRequest.findByIdAndUpdate(
    req.params.id,
    { status: req.body.status },
    { new: true, runValidators: true },
  )
  if (!updated) return res.status(404).json({ error: 'Contact request not found.' })
  res.json(updated)
})

router.delete('/requests/:id', requireDb, async (req, res) => {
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

  const limit = checkRateLimit(`web:${req.ip || 'local'}`)
  if (!limit.allowed) {
    const lang = detectLanguage(prompt)
    return res.status(429).json({
      error:
        lang === 'am'
          ? `ብዙ መልዕክቶችን ልከዋል። እባክዎ ${limit.retryAfterSeconds} ሰከንድ ቆይተው ይሞክሩ።`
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
      channel: 'dashboard',
    })
  }

  res.json(result)
})

export default router
