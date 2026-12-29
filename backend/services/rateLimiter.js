/**
 * Simple in-memory per-user sliding-window rate limiter.
 * Prevents spam and protects your Gemini API quota.
 *
 * Configure via backend/.env:
 *   RATE_LIMIT_MAX=8           (max AI messages per user per window)
 *   RATE_LIMIT_WINDOW_MS=60000 (window size in milliseconds, default 1 minute)
 */

const userBuckets = new Map()

function getConfig() {
  const maxRequests = Math.max(1, Number.parseInt(process.env.RATE_LIMIT_MAX, 10) || 8)
  const windowMs = Math.max(5000, Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 60000)
  return { maxRequests, windowMs }
}

export function checkRateLimit(key) {
  const userKey = String(key || 'anonymous')
  const { maxRequests, windowMs } = getConfig()
  const now = Date.now()
  const cutoff = now - windowMs

  const timestamps = (userBuckets.get(userKey) || []).filter((ts) => ts > cutoff)

  if (timestamps.length >= maxRequests) {
    const oldestInWindow = timestamps[0]
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000))
    userBuckets.set(userKey, timestamps)
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      maxRequests,
      windowMs,
    }
  }

  timestamps.push(now)
  userBuckets.set(userKey, timestamps)

  // Periodically prune stale buckets to keep memory tiny
  if (userBuckets.size > 1000) {
    for (const [k, list] of userBuckets.entries()) {
      const fresh = list.filter((ts) => ts > cutoff)
      if (fresh.length === 0) userBuckets.delete(k)
      else userBuckets.set(k, fresh)
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - timestamps.length),
    retryAfterSeconds: 0,
    maxRequests,
    windowMs,
  }
}
