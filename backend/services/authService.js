import crypto from 'node:crypto'

/**
 * Lightweight, zero-dependency admin authentication using Node's built-in crypto.
 * - Password comparison uses scrypt + timingSafeEqual (prevents timing attacks).
 * - Session tokens are HMAC-SHA256 signed with expiration (24 hours).
 * - Includes login attempt rate limiting to slow down brute-force attacks.
 */

const TOKEN_TTL_SECONDS = 60 * 60 * 24 // 24 hours
const fallbackSecret = crypto.randomBytes(32).toString('hex')
const loginAttempts = new Map()

function getSecret() {
  return process.env.ADMIN_TOKEN_SECRET?.trim() || fallbackSecret
}

export function getAdminUsername() {
  return (process.env.ADMIN_USERNAME || 'admin').trim()
}

export function isAdminAuthConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length >= 6)
}

function hashValue(value) {
  return crypto.scryptSync(String(value), getSecret(), 32)
}

function safeEqual(a, b) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifyAdminCredentials(username, password) {
  if (!isAdminAuthConfigured()) return false

  const expectedUser = getAdminUsername()
  const expectedPass = process.env.ADMIN_PASSWORD.trim()

  const userMatch = safeEqual(
    hashValue(String(username || '').trim().toLowerCase()),
    hashValue(expectedUser.toLowerCase()),
  )
  const passMatch = safeEqual(hashValue(String(password || '')), hashValue(expectedPass))
  return userMatch && passMatch
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString('base64url')
}

function base64UrlDecode(value) {
  return Buffer.from(value, 'base64url').toString('utf8')
}

function sign(data) {
  return crypto.createHmac('sha256', getSecret()).update(data).digest('base64url')
}

export function createSessionToken(username) {
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    sub: username,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  }
  const encodedPayload = base64UrlEncode(JSON.stringify(payload))
  const signature = sign(encodedPayload)
  return `${encodedPayload}.${signature}`
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null

  const [encodedPayload, providedSig] = parts
  const expectedSig = sign(encodedPayload)
  if (!safeEqual(providedSig, expectedSig)) return null

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload))
    const now = Math.floor(Date.now() / 1000)
    if (!payload.exp || payload.exp < now) return null
    return payload
  } catch {
    return null
  }
}

export function checkLoginRateLimit(ip) {
  const key = String(ip || 'unknown')
  const windowMs = 5 * 60 * 1000 // 5 minutes
  const maxAttempts = 8
  const now = Date.now()
  const cutoff = now - windowMs

  const recent = (loginAttempts.get(key) || []).filter((ts) => ts > cutoff)
  if (recent.length >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000))
    loginAttempts.set(key, recent)
    return { allowed: false, retryAfterSeconds }
  }

  recent.push(now)
  loginAttempts.set(key, recent)
  return { allowed: true, retryAfterSeconds: 0 }
}

export function clearLoginRateLimit(ip) {
  loginAttempts.delete(String(ip || 'unknown'))
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

  const payload = verifySessionToken(token)
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized. Please log in.' })
  }

  req.admin = { username: payload.sub }
  return next()
}
