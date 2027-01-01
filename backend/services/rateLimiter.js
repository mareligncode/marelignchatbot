import { isDbConnected } from '../config/db.js'
import RateLimitBucket from '../models/RateLimitBucket.js'
import { getBotSettings } from './settingsService.js'

/**
 * Phase 6: Sliding-window per-user rate limiter.
 * - Uses MongoDB (`rate_limit_buckets` with TTL) when connected so limits
 *   survive server restarts and multi-instance deployments.
 * - Falls back cleanly to in-memory Map if MongoDB is offline.
 * - Reads live `rateLimitMax` and `rateLimitWindowSeconds` from BotSettings!
 */

const userBuckets = new Map()

function evaluateBucket(timestamps, maxRequests, windowMs, now) {
  const cutoff = now - windowMs
  const fresh = (timestamps || []).filter((ts) => ts > cutoff)

  if (fresh.length >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((fresh[0] + windowMs - now) / 1000))
    return {
      allowed: false,
      timestamps: fresh,
      remaining: 0,
      retryAfterSeconds,
      maxRequests,
      windowMs,
    }
  }

  fresh.push(now)
  return {
    allowed: true,
    timestamps: fresh,
    remaining: Math.max(0, maxRequests - fresh.length),
    retryAfterSeconds: 0,
    maxRequests,
    windowMs,
  }
}

/**
 * Synchronous in-memory check (used as fallback or for unit tests).
 */
export function checkRateLimit(key, override = null) {
  const userKey = String(key || 'anonymous')
  const maxRequests = Math.max(
    1,
    override?.maxRequests || Number.parseInt(process.env.RATE_LIMIT_MAX, 10) || 8,
  )
  const windowMs = Math.max(
    5000,
    override?.windowMs || Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000,
  )
  const now = Date.now()
  const result = evaluateBucket(userBuckets.get(userKey), maxRequests, windowMs, now)
  userBuckets.set(userKey, result.timestamps)

  if (userBuckets.size > 1000) {
    const cutoff = now - windowMs
    for (const [k, list] of userBuckets.entries()) {
      const fresh = list.filter((ts) => ts > cutoff)
      if (fresh.length === 0) userBuckets.delete(k)
      else userBuckets.set(k, fresh)
    }
  }

  return {
    allowed: result.allowed,
    remaining: result.remaining,
    retryAfterSeconds: result.retryAfterSeconds,
    maxRequests: result.maxRequests,
    windowMs: result.windowMs,
  }
}

/**
 * Persistent MongoDB-backed rate limit check reading live BotSettings.
 */
export async function checkPersistentRateLimit(key) {
  const settings = await getBotSettings()
  const maxRequests = settings.rateLimitMax || 8
  const windowMs = (settings.rateLimitWindowSeconds || 60) * 1000

  if (!isDbConnected()) {
    return checkRateLimit(key, { maxRequests, windowMs })
  }

  const userKey = String(key || 'anonymous')
  const now = Date.now()

  try {
    const doc = await RateLimitBucket.findOne({ key: userKey }).lean()
    const result = evaluateBucket(doc?.timestamps || [], maxRequests, windowMs, now)
    await RateLimitBucket.findOneAndUpdate(
      { key: userKey },
      {
        $set: {
          timestamps: result.timestamps,
          expiresAt: new Date(now + windowMs + 10000),
        },
      },
      { upsert: true },
    )
    return {
      allowed: result.allowed,
      remaining: result.remaining,
      retryAfterSeconds: result.retryAfterSeconds,
      maxRequests: result.maxRequests,
      windowMs: result.windowMs,
    }
  } catch (error) {
    console.error('[RateLimit] MongoDB check failed, using memory:', error.message)
    return checkRateLimit(key, { maxRequests, windowMs })
  }
}
