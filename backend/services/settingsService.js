import { isDbConnected } from '../config/db.js'
import BotSettings from '../models/BotSettings.js'

/**
 * Live company bot settings stored in MongoDB with short in-memory cache.
 * Falls back cleanly to .env values when MongoDB is disconnected.
 */
let cachedSettings = null
let cacheTime = 0
const CACHE_TTL_MS = 10000

export function getDefaultSettings() {
  return {
    defaultLanguage: 'auto',
    voiceEnabled: String(process.env.VOICE_ENABLED ?? 'true').toLowerCase() !== 'false',
    voiceRepliesEnabled:
      String(process.env.VOICE_REPLY_ENABLED ?? 'true').toLowerCase() !== 'false',
    maxVoiceSeconds: Number.parseInt(process.env.MAX_VOICE_SECONDS, 10) || 45,
    rateLimitMax: Number.parseInt(process.env.RATE_LIMIT_MAX, 10) || 8,
    rateLimitWindowSeconds: Math.max(
      10,
      Math.round((Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000) / 1000),
    ),
    workingHours: 'Mon–Sat, 8:30 AM – 6:30 PM EAT (Ethiopia)',
    maintenanceMode: false,
    maintenanceMessage:
      'I am briefly updating my bot right now. Please try again shortly or check back soon!',
  }
}

export async function ensureDefaultSettings() {
  if (!isDbConnected()) return getDefaultSettings()
  try {
    const existing = await BotSettings.findOne({ key: 'global' }).lean()
    if (!existing) {
      const created = await BotSettings.create({ key: 'global', ...getDefaultSettings() })
      console.log('[Settings] Seeded default BotSettings in MongoDB.')
      cachedSettings = normalizeSettings(created)
      cacheTime = Date.now()
      return cachedSettings
    }
    cachedSettings = normalizeSettings(existing)
    cacheTime = Date.now()
    return cachedSettings
  } catch (error) {
    console.error('[Settings] Failed to seed settings:', error.message)
    return getDefaultSettings()
  }
}

function normalizeSettings(doc) {
  const defaults = getDefaultSettings()
  if (!doc) return defaults
  return {
    defaultLanguage: ['auto', 'en', 'am', 'om'].includes(doc.defaultLanguage)
      ? doc.defaultLanguage
      : defaults.defaultLanguage,
    voiceEnabled: typeof doc.voiceEnabled === 'boolean' ? doc.voiceEnabled : defaults.voiceEnabled,
    voiceRepliesEnabled:
      typeof doc.voiceRepliesEnabled === 'boolean'
        ? doc.voiceRepliesEnabled
        : defaults.voiceRepliesEnabled,
    maxVoiceSeconds:
      Number.isFinite(doc.maxVoiceSeconds) && doc.maxVoiceSeconds >= 5 && doc.maxVoiceSeconds <= 180
        ? doc.maxVoiceSeconds
        : defaults.maxVoiceSeconds,
    rateLimitMax:
      Number.isFinite(doc.rateLimitMax) && doc.rateLimitMax >= 1 && doc.rateLimitMax <= 60
        ? doc.rateLimitMax
        : defaults.rateLimitMax,
    rateLimitWindowSeconds:
      Number.isFinite(doc.rateLimitWindowSeconds) &&
      doc.rateLimitWindowSeconds >= 10 &&
      doc.rateLimitWindowSeconds <= 3600
        ? doc.rateLimitWindowSeconds
        : defaults.rateLimitWindowSeconds,
    workingHours: String(doc.workingHours || defaults.workingHours).trim(),
    maintenanceMode: Boolean(doc.maintenanceMode),
    maintenanceMessage: String(doc.maintenanceMessage || defaults.maintenanceMessage).trim(),
  }
}

export async function getBotSettings() {
  if (cachedSettings && Date.now() - cacheTime < CACHE_TTL_MS) {
    return cachedSettings
  }
  if (!isDbConnected()) return getDefaultSettings()

  try {
    const doc = await BotSettings.findOne({ key: 'global' }).lean()
    cachedSettings = normalizeSettings(doc)
    cacheTime = Date.now()
    return cachedSettings
  } catch (error) {
    console.error('[Settings] Failed to load settings:', error.message)
    return getDefaultSettings()
  }
}

export async function updateBotSettings(payload = {}) {
  const clean = normalizeSettings({ ...(await getBotSettings()), ...payload })
  const updated = await BotSettings.findOneAndUpdate(
    { key: 'global' },
    { $set: clean },
    { new: true, upsert: true, runValidators: true },
  ).lean()
  cachedSettings = normalizeSettings(updated)
  cacheTime = Date.now()
  return cachedSettings
}
