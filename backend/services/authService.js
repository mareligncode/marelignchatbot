import crypto from 'node:crypto'
import { isDbConnected } from '../config/db.js'
import AdminUser from '../models/AdminUser.js'

/**
 * Phase 5 & 6: Hardened Admin Auth + Role-Based Access Control (RBAC).
 * - Per-user salted scrypt password hashes (`salt:hash`)
 * - timingSafeEqual checks (prevents timing attacks)
 * - HMAC-SHA256 signed tokens with 24-hour expiration + server-side logout revocation
 * - Supports both `owner` (full access) and `agent` (CRM/FAQ access) roles
 */

const TOKEN_TTL_SECONDS = 60 * 60 * 24 // 24 hours
const fallbackSecret = crypto.randomBytes(32).toString('hex')
const loginAttempts = new Map()
const revokedTokens = new Map() // tokenId -> expTimestamp

function getSecret() {
  return process.env.ADMIN_TOKEN_SECRET?.trim() || fallbackSecret
}

export function getAdminUsername() {
  return (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase()
}

export function isAdminAuthConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length >= 6)
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPasswordHash(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false
  const [salt, keyHex] = storedHash.split(':')
  if (!salt || !keyHex) return false
  const keyBuf = Buffer.from(keyHex, 'hex')
  const derivedBuf = crypto.scryptSync(String(password), salt, 32)
  if (keyBuf.length !== derivedBuf.length) return false
  return crypto.timingSafeEqual(keyBuf, derivedBuf)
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

/**
 * Ensures the primary .env owner account exists in AdminUser when DB is connected.
 */
export async function ensureOwnerAdminUser() {
  if (!isDbConnected() || !isAdminAuthConfigured()) return null
  const username = getAdminUsername()
  try {
    const existing = await AdminUser.findOne({ username })
    if (!existing) {
      await AdminUser.create({
        username,
        passwordHash: hashPassword(process.env.ADMIN_PASSWORD.trim()),
        role: 'owner',
        active: true,
      })
      console.log(`[Auth] Synced owner account "${username}" in MongoDB.`)
    }
    return true
  } catch (error) {
    console.error('[Auth] Failed to sync owner account:', error.message)
    return null
  }
}

/**
 * Verifies credentials against MongoDB team accounts first, falling back to
 * .env owner credentials cleanly (always returns { username, role } or null).
 */
export async function authenticateAdmin(username, password) {
  const cleanUser = String(username || '').trim().toLowerCase()
  const cleanPass = String(password || '')
  if (!cleanUser || !cleanPass) return null

  if (isDbConnected()) {
    try {
      const account = await AdminUser.findOne({ username: cleanUser, active: true }).lean()
      if (account && verifyPasswordHash(cleanPass, account.passwordHash)) {
        return { username: account.username, role: account.role || 'agent' }
      }
    } catch (error) {
      console.error('[Auth] DB auth lookup error:', error.message)
    }
  }

  // Fallback to .env owner account
  if (isAdminAuthConfigured()) {
    const expectedUser = getAdminUsername()
    const expectedPass = process.env.ADMIN_PASSWORD.trim()
    const userMatch = safeEqual(hashValue(cleanUser), hashValue(expectedUser))
    const passMatch = safeEqual(hashValue(cleanPass), hashValue(expectedPass))
    if (userMatch && passMatch) {
      return { username: expectedUser, role: 'owner' }
    }
  }

  return null
}

// Synchronous helper kept for compatibility/testing against .env owner credentials
export function verifyAdminCredentials(username, password) {
  if (!isAdminAuthConfigured()) return false
  const expectedUser = getAdminUsername()
  const expectedPass = process.env.ADMIN_PASSWORD.trim()
  const userMatch = safeEqual(
    hashValue(String(username || '').trim().toLowerCase()),
    hashValue(expectedUser),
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

export function createSessionToken(username, role = 'owner') {
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    jti: crypto.randomBytes(12).toString('hex'),
    sub: String(username || '').toLowerCase(),
    role: role === 'agent' ? 'agent' : 'owner',
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  }
  const encodedPayload = base64UrlEncode(JSON.stringify(payload))
  const signature = sign(encodedPayload)
  return `${encodedPayload}.${signature}`
}

export function revokeSessionToken(token) {
  const payload = verifySessionToken(token)
  if (!payload?.jti) return
  revokedTokens.set(payload.jti, payload.exp || Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS)
  // Prune expired revocations
  const now = Math.floor(Date.now() / 1000)
  if (revokedTokens.size > 500) {
    for (const [jti, exp] of revokedTokens.entries()) {
      if (exp < now) revokedTokens.delete(jti)
    }
  }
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
    if (payload.jti && revokedTokens.has(payload.jti)) return null
    return payload
  } catch {
    return null
  }
}

export function checkLoginRateLimit(ip) {
  const key = String(ip || 'unknown')
  const windowMs = 5 * 60 * 1000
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

  req.admin = { username: payload.sub, role: payload.role || 'owner' }
  req.token = token
  return next()
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const role = req.admin?.role || ''
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({
        error: 'Forbidden: only the Owner account can perform this action.',
      })
    }
    return next()
  }
}
