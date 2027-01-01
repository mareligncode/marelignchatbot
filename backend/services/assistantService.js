import { isDbConnected } from '../config/db.js'
import Profile from '../models/Profile.js'
import Note from '../models/Note.js'
import Faq from '../models/Faq.js'
import MessageLog from '../models/MessageLog.js'
import { detectLanguage, t } from './i18n.js'

export { detectLanguage }

/**
 * Shared assistant brain used by both the Telegram bot and the Express API.
 * Personality: Speaks AS Marelign (first-person) using ONLY data stored in MongoDB.
 * Language: Replies strictly in the user's language (English, Amharic, or Afaan Oromo).
 * Grounding: Never invents prices, clients, or results. If unsure, offers "Contact me".
 */

export function getDefaultPersona() {
  const name = process.env.OWNER_NAME || 'Marelign'
  return {
    displayName: name,
    headline: 'Developer · Social Media Manager · Facebook Ads Specialist · AI Enthusiast',
    location: 'Ethiopia',
    bio: `I am ${name}, a developer, social media manager, Facebook Ads specialist, and AI enthusiast based in Ethiopia. I build modern web apps and Telegram bots (MERN stack), manage social media growth, and run result-focused Meta/Facebook ad campaigns.`,
    services:
      '- Web & MERN Stack Development (React, Node.js, Express, MongoDB)\n- Custom Telegram Bots & AI Automation\n- Social Media Management & Content Strategy (hooks, reels, captions)\n- Facebook / Meta Ads Setup, Targeting & Optimization',
    myWork:
      '1) Personal AI Telegram Bot (Sample)\nMERN stack + Telegraf + Gemini AI bot with an admin dashboard to manage tasks, notes, and client replies.\n\n2) Local Business Facebook Ads Campaign (Sample)\nCreated scroll-stopping hooks and click-to-message ads to generate consistent customer inquiries.\n\n3) Social Media Content Plan (Sample)\nMonthly content calendar with Reel hooks, captions, and posting strategy for higher engagement.',
    prices:
      'Sample Starting Packages (edit these anytime in your dashboard):\n\n- Custom Telegram Bot: Starting from 5,000 ETB (depends on features)\n- Facebook / Meta Ads Setup: Starting from 3,000 ETB / campaign (ad spend not included)\n- Social Media Management: Starting from 6,000 ETB / month\n- MERN Website / Web App: Custom quote based on pages & features\n\nSend me your project details for an exact quote!',
    contactInfo:
      'Sample Contact Info (edit in your dashboard):\n- Telegram: @your_username\n- Phone / WhatsApp: +251 9XX XXX XXX\n- Email: yourname@example.com\n- Location: Ethiopia (Addis Ababa / EAT)\n\nSend me a message right here and I will reply personally!',
    extraInstructions:
      'Respond warmly, clearly, and confidently in the first person ("I", "me", "my"). Match the visitor\'s language (Amharic or English). Never invent prices, clients, or results.',
  }
}

/**
 * Ensures MongoDB has a Profile document with editable sample data for all 5
 * Telegram buttons (About me, Services, My work, Prices, Contact me).
 * Never overwrites fields you have already customized.
 */
export async function ensureDefaultProfile() {
  if (!isDbConnected()) return null

  const defaults = getDefaultPersona()
  try {
    const existing = await Profile.findOne({ key: 'owner' })
    if (!existing) {
      const created = await Profile.create({ key: 'owner', ...defaults })
      console.log('[Persona] Seeded sample profile data in MongoDB (edit anytime in dashboard!).')
      return created
    }

    let changed = false
    for (const [field, value] of Object.entries(defaults)) {
      if (!existing[field] || !String(existing[field]).trim()) {
        existing[field] = value
        changed = true
      }
    }
    if (changed) {
      await existing.save()
      console.log('[Persona] Added missing sample button fields to your MongoDB profile.')
    }
    await ensureDefaultFaqs()
    return existing
  } catch (error) {
    console.error('[Persona] Failed to seed default profile:', error.message)
    return null
  }
}

async function ensureDefaultFaqs() {
  if (!isDbConnected()) return
  try {
    const count = await Faq.countDocuments()
    if (count > 0) return
    await Faq.insertMany([
      {
        question: 'What services do you offer?',
        answer:
          'I offer MERN stack web development, custom Telegram bots with AI automation, social media management, and Facebook/Meta Ads setup and optimization.',
        category: 'services',
        translations: {
          am: {
            question: 'ምን አይነት አገልግሎቶችን ትሰጣለህ?',
            answer:
              'የMERN ድረ-ገጽ ግንባታ፣ የAI Telegram ቦቶች፣ የሶሻል ሚዲያ አስተዳደር እና የFacebook/Meta ማስታወቂያ አገልግሎቶችን እሰጣለሁ።',
          },
          om: {
            question: 'Tajaajiloota akkamii kennita?',
            answer:
              'Weebsaayitii MERN, Telegram bot AI waliin, bulchiinsa sooshaal miidiyaa, fi beeksisa Facebook/Meta nan hojjedha.',
          },
        },
      },
      {
        question: 'How do I start a project with you?',
        answer:
          'Tap the "Contact me" button and share your name, business, what you need, and phone number or Telegram username. I will review it and reply personally.',
        category: 'general',
        translations: {
          am: {
            question: 'ከአንተ ጋር ስራ እንዴት መጀመር እችላለሁ?',
            answer:
              '«አግኙኝ» የሚለውን ቁልፍ ይጫኑና ስምዎን፣ ድርጅትዎን፣ ፍላጎትዎን እና ስልክ ወይም Telegram username ይላኩ። በግሌ አይቼ እመልስልዎታለሁ።',
          },
          om: {
            question: 'Si waliin hojii akkamittin jalqaba?',
            answer:
              'Qubee "Na qunnamaa" tuqaa; maqaa, daldala, maal akka barbaaddan, fi bilbila ykn Telegram username keessan naaf ergaa. Dhuunfaan isiniif deebisa.',
          },
        },
      },
      {
        question: 'Which languages do you speak?',
        answer: 'I can communicate in English, Amharic, and Afaan Oromo.',
        category: 'general',
        translations: {
          am: {
            question: 'የትኞቹን ቋንቋዎች ትናገራለህ?',
            answer: 'በEnglish፣ በአማርኛ እና በAfaan Oromoo መግባባት እችላለሁ።',
          },
          om: {
            question: 'Afaanota kam dubbatta?',
            answer: 'English, አማርኛ fi Afaan Oromoo dubbachuu nan danda’a.',
          },
        },
      },
    ])
    console.log('[FAQ] Seeded 3 multilingual sample FAQs in MongoDB (edit anytime in dashboard!).')
  } catch (error) {
    console.error('[FAQ] Failed to seed default FAQs:', error.message)
  }
}

function emptyLocalizedSections() {
  return { bio: '', services: '', myWork: '', prices: '', contactInfo: '' }
}

/**
 * Picks a localized field when present, otherwise cleanly falls back to English.
 */
function pickLocalized(doc, lang, field, fallback) {
  if (lang === 'am' || lang === 'om') {
    const translated = doc?.translations?.[lang]?.[field]
    if (translated && String(translated).trim()) {
      return String(translated).trim()
    }
  }
  const base = doc?.[field]
  return base && String(base).trim() ? String(base).trim() : fallback
}

export async function getPersona(lang = 'en') {
  const defaults = getDefaultPersona()
  const baseTranslations = {
    am: emptyLocalizedSections(),
    om: emptyLocalizedSections(),
  }

  if (!isDbConnected()) {
    return { ...defaults, translations: baseTranslations }
  }

  try {
    const doc = await Profile.findOne({ key: 'owner' }).lean()
    if (!doc) return { ...defaults, translations: baseTranslations }

    const translations = {
      am: { ...emptyLocalizedSections(), ...(doc.translations?.am || {}) },
      om: { ...emptyLocalizedSections(), ...(doc.translations?.om || {}) },
    }

    return {
      displayName: doc.displayName || defaults.displayName,
      headline: doc.headline || defaults.headline,
      location: doc.location || defaults.location,
      bio: pickLocalized(doc, lang, 'bio', defaults.bio),
      services: pickLocalized(doc, lang, 'services', defaults.services),
      myWork: pickLocalized(doc, lang, 'myWork', defaults.myWork),
      prices: pickLocalized(doc, lang, 'prices', defaults.prices),
      contactInfo: pickLocalized(doc, lang, 'contactInfo', defaults.contactInfo),
      extraInstructions: doc.extraInstructions || defaults.extraInstructions,
      translations,
    }
  } catch (error) {
    console.error('[Persona] Failed to load profile:', error.message)
    return { ...defaults, translations: baseTranslations }
  }
}

/**
 * Tokenizes English, Amharic (Ethiopic), and Afaan Oromo (Qubee) text
 * for lightweight keyword relevance scoring without external ML packages.
 */
function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2)
}

/**
 * Selects the most relevant FAQs for a visitor's question across EN/AM/OM.
 * - If total FAQs <= limit, returns all FAQs so nothing is ever skipped.
 * - If larger (50–500+ items), ranks by keyword overlap and returns top `limit`.
 */
export function selectRelevantFaqs(faqs, query, lang = 'en', limit = 15) {
  if (!Array.isArray(faqs) || faqs.length === 0) return []
  if (faqs.length <= limit) return faqs

  const queryTokens = new Set(tokenize(query))
  if (queryTokens.size === 0) return faqs.slice(0, limit)

  const scored = faqs.map((faq) => {
    const haystack = [
      faq.question,
      faq.answer,
      faq.category,
      faq.translations?.am?.question,
      faq.translations?.am?.answer,
      faq.translations?.om?.question,
      faq.translations?.om?.answer,
    ]
      .filter(Boolean)
      .join(' ')
    const tokens = tokenize(haystack)
    let score = 0
    for (const token of tokens) {
      if (queryTokens.has(token)) score += 2
    }
    // Slight boost when the FAQ already has a native translation in the user's language
    if ((lang === 'am' || lang === 'om') && faq.translations?.[lang]?.answer?.trim()) {
      score += 0.5
    }
    return { faq, score }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map((item) => item.faq)
}

function formatLocalizedFaq(faq, lang) {
  const tr = lang === 'am' || lang === 'om' ? faq.translations?.[lang] : null
  const q = tr?.question?.trim() || faq.question
  const a = tr?.answer?.trim() || faq.answer
  return { question: q, answer: a }
}

/**
 * Loads ONLY owner-authored public knowledge from MongoDB (Profile + FAQs + Notes).
 * Never exposes private Tasks, ContactRequests, or other users' MessageLogs.
 */
async function loadMongoKnowledgeBase() {
  if (!isDbConnected()) {
    return { available: false, profile: null, faqs: [], notes: [] }
  }

  try {
    const [profileDoc, faqs, notes] = await Promise.all([
      Profile.findOne({ key: 'owner' }).lean(),
      Faq.find({}, { question: 1, answer: 1, category: 1, translations: 1 })
        .sort({ createdAt: 1 })
        .limit(250)
        .lean(),
      Note.find({}, { title: 1, content: 1, category: 1 }).sort({ updatedAt: -1 }).limit(25).lean(),
    ])
    return {
      available: Boolean(profileDoc || faqs.length > 0 || notes.length > 0),
      profile: profileDoc,
      faqs: faqs || [],
      notes: notes || [],
    }
  } catch (error) {
    console.error('[Knowledge] Failed to load MongoDB knowledge base:', error.message)
    return { available: false, profile: null, faqs: [], notes: [] }
  }
}

export function getOwnerProfile() {
  const name = process.env.OWNER_NAME || 'Marelign'
  const timezone = process.env.OWNER_TIMEZONE || 'Africa/Addis_Ababa'

  return {
    name,
    roles: [
      'Developer',
      'Social Media Manager',
      'Facebook Ads Specialist',
      'AI Enthusiast',
    ],
    location: 'Ethiopia',
    timezone,
  }
}

export function getCurrentLocalTime() {
  const { timezone } = getOwnerProfile()
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date())
  } catch {
    return new Date().toUTCString()
  }
}

const CATEGORY_KEYWORDS = {
  ads: ['ad', 'ads', 'facebook', 'meta', 'pixel', 'roas', 'campaign', 'cta', 'budget', 'targeting', 'audience', 'cpc', 'cpm'],
  social: ['post', 'reel', 'tiktok', 'instagram', 'caption', 'hook', 'content', 'video', 'story', 'followers', 'social'],
  dev: ['code', 'bug', 'api', 'react', 'node', 'mongo', 'mongodb', 'express', 'git', 'github', 'deploy', 'server', 'frontend', 'backend', 'css', 'js'],
  ai: ['ai', 'prompt', 'gpt', 'gemini', 'llm', 'bot', 'automation', 'agent', 'chatgpt', 'model'],
}

export function parseTextAndCategory(rawText, fallbackCategory = 'personal') {
  const trimmed = String(rawText || '').trim()
  let category = null
  let cleanText = trimmed

  const tagMatch = trimmed.match(/(?:^|\s)#(dev|social|ads|ai|personal|idea)\b/i)
  if (tagMatch) {
    category = tagMatch[1].toLowerCase()
    cleanText = trimmed.replace(tagMatch[0], ' ').replace(/\s+/g, ' ').trim()
  }

  if (!category) {
    const lower = cleanText.toLowerCase()
    for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower))) {
        category = cat
        break
      }
    }
  }

  if (!category) {
    category = fallbackCategory
  }

  if (fallbackCategory === 'idea' && !['dev', 'social', 'ads', 'ai', 'idea'].includes(category)) {
    category = 'idea'
  }
  if (fallbackCategory === 'personal' && !['dev', 'social', 'ads', 'ai', 'personal'].includes(category)) {
    category = 'personal'
  }

  return { text: cleanText || trimmed, category }
}

export function isAiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim())
}

export function getAiProviderName() {
  if (process.env.GEMINI_API_KEY?.trim()) return `Gemini (${process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'})`
  if (process.env.OPENAI_API_KEY?.trim()) return `OpenAI (${process.env.OPENAI_MODEL || 'gpt-4o-mini'})`
  return 'Free Built-In Mode'
}

export function generateAdIdeaTemplate(topic) {
  const subject = String(topic || '').trim() || 'your product or service'
  const { name } = getOwnerProfile()

  return [
    `📢 Facebook Ad Framework for: "${subject}"`,
    ``,
    `1) Scroll-Stopping Hook:`,
    `Tired of struggling with ${subject}? Here is a clearer way to reach real customers.`,
    ``,
    `2) Primary Text (Problem → Solution):`,
    `Most businesses try ${subject} without a simple message and clear call to action.`,
    `Keep it short, highlight the main benefit, and tell people the exact next step.`,
    ``,
    `3) Call to Action (CTA):`,
    `Send a message on Telegram or Messenger today to learn more!`,
    ``,
    `Want ${name} to build a custom campaign for you? Tap "Contact me"!`,
  ].join('\n')
}

export function generateSocialHookTemplates(topic) {
  const subject = String(topic || '').trim() || 'growing online'

  return [
    `🎬 3 Social Media Hooks for: "${subject}"`,
    ``,
    `Hook 1 (Mistake angle):`,
    `"Stop making this 1 mistake with ${subject} — it can hurt your reach."`,
    ``,
    `Hook 2 (Quick tip angle):`,
    `"If I had to start ${subject} from zero today, here are the 3 steps I'd try first."`,
    ``,
    `Hook 3 (Curiosity angle):`,
    `"Most beginners ignore this simple idea for ${subject}."`,
    ``,
    `Need help with your content strategy? Tap "Contact me"!`,
  ].join('\n')
}

/**
 * Strictly grounded system prompt using ONLY data loaded from MongoDB.
 */
function buildStrictSystemPrompt(kb, lang, query = '') {
  const p = kb.profile || {}
  const ownerName = p.displayName || process.env.OWNER_NAME || 'Marelign'
  const bio = pickLocalized(p, lang, 'bio', '(not provided)')
  const services = pickLocalized(p, lang, 'services', '(not provided)')
  const myWork = pickLocalized(p, lang, 'myWork', '(not provided)')
  const prices = pickLocalized(p, lang, 'prices', '(not provided)')
  const contactInfo = pickLocalized(p, lang, 'contactInfo', '(not provided)')

  const languageRule =
    lang === 'am'
      ? 'LANGUAGE RULE: Reply strictly in natural, polite Amharic (አማርኛ). Translate facts faithfully from the MONGODB DATA if needed without adding any new facts.'
      : lang === 'om'
        ? 'LANGUAGE RULE: Reply strictly in natural, polite Afaan Oromoo (Qubee Latin script). Translate facts faithfully from the MONGODB DATA if needed without adding any new facts.'
        : 'LANGUAGE RULE: Reply strictly in clear, polite English.'

  const firstPersonRule =
    lang === 'am'
      ? 'Always speak in the FIRST PERSON ("እኔ", "የእኔ").'
      : lang === 'om'
        ? 'Always speak in the FIRST PERSON ("ani", "koo", "keessan").'
        : 'Always speak in the FIRST PERSON ("I", "me", "my").'

  const contactButtonName =
    lang === 'am' ? 'አግኙኝ' : lang === 'om' ? 'Na qunnamaa' : 'Contact me'

  const relevantFaqs = selectRelevantFaqs(kb.faqs || [], query, lang, 15)
  const faqsBlock =
    relevantFaqs.length > 0
      ? relevantFaqs
          .map((f, i) => {
            const loc = formatLocalizedFaq(f, lang)
            return `Q${i + 1}: ${loc.question}\nA${i + 1}: ${loc.answer}`
          })
          .join('\n\n')
      : '(No FAQs stored yet.)'

  const notesBlock =
    kb.notes.length > 0
      ? kb.notes
          .map((n, i) => `${i + 1}. [${(n.category || 'note').toUpperCase()}] ${n.title ? `${n.title}: ` : ''}${n.content}`)
          .join('\n')
      : '(No additional notes stored yet.)'

  return [
    `You ARE ${ownerName}. A visitor is chatting with you on your personal Telegram bot or website.`,
    firstPersonRule,
    `NEVER greet the visitor as "${ownerName}" and NEVER say "I am ${ownerName}'s assistant".`,
    languageRule,
    ``,
    `=== STRICT ACCURACY RULES (DO NOT BREAK) ===`,
    `1. Answer ONLY using facts explicitly written in the MONGODB DATA section below.`,
    `2. NEVER invent, guess, or assume ANY prices, discounts, client names, companies, testimonials, follower counts, ad ROI/ROAS, revenue, statistics, results, or delivery timelines.`,
    `3. If the user asks about something NOT explicitly in the MONGODB DATA below, or if you are even slightly unsure, DO NOT guess — politely say you don't have that exact detail right now and invite them to tap "${contactButtonName}" (or send /contact).`,
    `4. Keep answers concise, warm, and direct (usually 2–5 sentences).`,
    ``,
    `=== MONGODB DATA (YOUR ONLY SOURCE OF TRUTH) ===`,
    `Name: ${ownerName}`,
    `Headline: ${p.headline || '(not provided)'}`,
    `Location: ${p.location || '(not provided)'}`,
    ``,
    `About me:\n${bio}`,
    ``,
    `Services:\n${services}`,
    ``,
    `My work:\n${myWork}`,
    ``,
    `Prices:\n${prices}`,
    ``,
    `Contact info:\n${contactInfo}`,
    ``,
    `Relevant FAQs:\n${faqsBlock}`,
    ``,
    `Owner notes / extra facts:\n${notesBlock}`,
    ``,
    `Owner style rules:\n${p.extraInstructions || '(none)'}`,
  ].join('\n')
}

function getUnsureOrErrorReply(lang, reason = 'unsure', ownerName = 'Marelign') {
  const strings = t(lang)
  if (reason === 'error') return strings.apiError(ownerName)
  return strings.unsure(ownerName)
}

/**
 * Detects when the AI couldn't answer from MongoDB data and offered "Contact me".
 * Used by the Unanswered Questions Tracker in the Admin Dashboard.
 */
export function detectUnansweredReply(replyText, usedAi = false) {
  if (!usedAi) return true
  const text = String(replyText || '').toLowerCase()
  const markers = [
    "don't have that exact detail",
    "do not have that exact detail",
    "never want to guess",
    "don't have that information",
    "not in my info",
    "not sure about",
    "tap \"contact me\"",
    "tap 'contact me'",
    "send /contact",
    "ዝርዝር መረጃ ስለሌለኝ",
    "መገመት አልፈልግም",
    "«አግኙኝ»",
    "tilmaamuu hin barbaadu",
    "odeeffannoon mirkanaa'e",
    "\"na qunnamaa\"",
  ]
  return markers.some((m) => text.includes(m))
}

/**
 * Loads the last `limit` chat/voice turns for a Telegram user so follow-up
 * questions ("What about monthly?") work naturally while staying grounded.
 */
async function loadRecentHistory(telegramUserId, limit = 4) {
  if (!telegramUserId || !isDbConnected()) return []
  try {
    const docs = await MessageLog.find(
      {
        telegramUserId: String(telegramUserId),
        command: { $in: ['chat', '/ask', 'voice'] },
      },
      { userMessage: 1, botReply: 1 },
    )
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()

    return docs.reverse().map((d) => ({
      user: String(d.userMessage || '').slice(0, 600),
      model: String(d.botReply || '').replace(/^🎤[^:]+:\s*"[^"]*"\s*/i, '').slice(0, 800),
    }))
  } catch (error) {
    console.error('[Memory] Failed to load recent history:', error.message)
    return []
  }
}

async function callGeminiApi(prompt, systemPrompt, contextText, history = []) {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`

  const userContent = contextText
    ? `${contextText}\n\nQuestion:\n${prompt}`
    : prompt

  const contents = []
  for (const turn of history) {
    if (turn.user) contents.push({ role: 'user', parts: [{ text: turn.user }] })
    if (turn.model) contents.push({ role: 'model', parts: [{ text: turn.model }] })
  }
  contents.push({ role: 'user', parts: [{ text: userContent }] })

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemPrompt }],
      },
      contents,
      generationConfig: {
        // Low temperature keeps replies strictly grounded in MongoDB data
        temperature: 0.2,
        maxOutputTokens: 600,
      },
    }),
  })

  if (!response.ok) {
    const bodyText = await response.text()
    let reason = bodyText.slice(0, 180)
    try {
      const parsed = JSON.parse(bodyText)
      if (parsed?.error?.message) reason = parsed.error.message
    } catch {
      // Keep raw snippet
    }
    throw new Error(`Gemini API error (${response.status}): ${reason}`)
  }

  const data = await response.json()
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim()

  if (!text) {
    throw new Error('Gemini API returned an empty response.')
  }

  return text
}

async function callOpenAiApi(prompt, systemPrompt, contextText, history = []) {
  const apiKey = process.env.OPENAI_API_KEY?.trim()
  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini'

  const userContent = contextText
    ? `${contextText}\n\nQuestion:\n${prompt}`
    : prompt

  const messages = [{ role: 'system', content: systemPrompt }]
  for (const turn of history) {
    if (turn.user) messages.push({ role: 'user', content: turn.user })
    if (turn.model) messages.push({ role: 'assistant', content: turn.model })
  }
  messages.push({ role: 'user', content: userContent })

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      max_tokens: 600,
    }),
  })

  if (!response.ok) {
    const bodyText = await response.text()
    throw new Error(`OpenAI API error (${response.status}): ${bodyText.slice(0, 180)}`)
  }

  const data = await response.json()
  const text = data?.choices?.[0]?.message?.content?.trim()

  if (!text) {
    throw new Error('OpenAI API returned an empty response.')
  }

  return text
}

/**
 * Answers a typed or transcribed question using ONLY Marelign's MongoDB data,
 * with short-term multi-turn conversation memory per Telegram user.
 */
export async function askAssistant(
  prompt,
  contextText = '',
  preferredLang = 'auto',
  telegramUserId = '',
) {
  const trimmed = String(prompt || '').trim()
  const lang = detectLanguage(trimmed, preferredLang)
  const fallbackName = process.env.OWNER_NAME || 'Marelign'

  if (!trimmed) {
    return {
      reply: t(lang).unsure(fallbackName),
      usedAi: false,
      isUnanswered: true,
      provider: getAiProviderName(),
      language: lang,
    }
  }

  // Strictly require MongoDB data so the AI never answers from imagination
  const [kb, history] = await Promise.all([
    loadMongoKnowledgeBase(),
    loadRecentHistory(telegramUserId, 4),
  ])

  if (!kb.available) {
    return {
      reply: getUnsureOrErrorReply(lang, 'unsure', fallbackName),
      usedAi: false,
      isUnanswered: true,
      provider: 'MongoDB Unavailable',
      language: lang,
    }
  }

  const ownerName = kb.profile?.displayName || fallbackName
  const systemPrompt = buildStrictSystemPrompt(kb, lang, trimmed)

  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const reply = await callGeminiApi(trimmed, systemPrompt, contextText, history)
      return {
        reply,
        usedAi: true,
        isUnanswered: detectUnansweredReply(reply, true),
        provider: getAiProviderName(),
        language: lang,
      }
    } catch (error) {
      console.error('[AI] Gemini call failed:', error.message)
      return {
        reply: getUnsureOrErrorReply(lang, 'error', ownerName),
        usedAi: false,
        isUnanswered: true,
        provider: 'Fallback (API Error)',
        error: error.message,
        language: lang,
      }
    }
  }

  if (process.env.OPENAI_API_KEY?.trim()) {
    try {
      const reply = await callOpenAiApi(trimmed, systemPrompt, contextText, history)
      return {
        reply,
        usedAi: true,
        isUnanswered: detectUnansweredReply(reply, true),
        provider: getAiProviderName(),
        language: lang,
      }
    } catch (error) {
      console.error('[AI] OpenAI call failed:', error.message)
      return {
        reply: getUnsureOrErrorReply(lang, 'error', ownerName),
        usedAi: false,
        isUnanswered: true,
        provider: 'Fallback (API Error)',
        error: error.message,
        language: lang,
      }
    }
  }

  return {
    reply: getUnsureOrErrorReply(lang, 'unsure', ownerName),
    usedAi: false,
    isUnanswered: true,
    provider: 'Free Built-In Mode',
    language: lang,
  }
}
