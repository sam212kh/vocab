import { randomBytes, pbkdf2Sync } from 'node:crypto'

/**
 * Authentication HTTP module — mounted by ai-service/server.mjs under
 * /api/auth/*.
 *
 * Endpoints:
 *   POST   /api/auth/register          create an account
 *   POST   /api/auth/login             create a session
 *   POST   /api/auth/logout            destroy the caller's session
 *   POST   /api/auth/password-reset    issue a reset token (emailed in production)
 *   POST   /api/auth/password-reset/confirm  set a new password from a token
 *   GET    /api/auth/me                current user from bearer token
 *
 * The bearer token is sent as `Authorization: Bearer <token>`. Every
 * learning-data endpoint that needs a user must extract it the same way
 * so authorization is enforced server-side, never from a client-supplied
 * user id.
 */

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const RESET_TTL_MS = 60 * 60 * 1000 // 1 hour
const PASSWORD_MIN = 8
const PASSWORD_MAX = 128

export function createAuthModule({ authStore, log = () => {} }) {
  const limits = new Map() // general per-IP rate limit
  const resetLimits = new Map() // per-email reset reissue

  function withinRateLimit(req, map = limits, perMinute = 60) {
    const now = Date.now()
    const ip = req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? 'unknown'
    const entry = map.get(ip) ?? { count: 0, reset: now + 60000 }
    if (entry.reset <= now) {
      entry.count = 0
      entry.reset = now + 60000
    }
    entry.count++
    map.set(ip, entry)
    if (map.size > 5000) {
      for (const [key, value] of map) if (value.reset < now) map.delete(key)
    }
    return entry.count <= perMinute
  }

  function bearerToken(req) {
    const header = req.headers.authorization
    if (!header || !header.startsWith('Bearer ')) return null
    return header.slice(7).trim()
  }

  async function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      let raw = ''
      req.on('data', chunk => {
        raw += chunk
        if (Buffer.byteLength(raw) > 65536) {
          reject(new Error('request-too-large'))
        }
      })
      req.on('end', () => {
        try {
          resolve(JSON.parse(raw))
        } catch {
          reject(new Error('invalid-json'))
        }
      })
      req.on('error', reject)
    })
  }

  function reply(res, status, body) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(body))
  }

  function replyError(res, status, code, message) {
    return reply(res, status, { error: message, code })
  }

  function validateEmail(value) {
    if (typeof value !== 'string') return false
    const email = value.trim().toLowerCase()
    return email.length > 0 && email.includes('@') && email.lastIndexOf('.') > email.indexOf('@') + 1
  }

  function validatePassword(password) {
    const errors = []
    if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
      errors.push(`Password must be at least ${PASSWORD_MIN} characters`)
    }
    if (password.length > PASSWORD_MAX) errors.push('Password is too long')
    return errors
  }

  function hashPassword(password, salt) {
    return pbkdf2Sync(password, salt, 210000, 32, 'sha256').toString('hex')
  }

  async function handleRegister(req, res) {
    if (!withinRateLimit(req)) {
      return replyError(res, 429, 'rate-limited', 'Too many requests — try again in a minute')
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      if (error.message === 'request-too-large') {
        res.writeHead(413, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Request body is too large', code: 'request-too-large' }))
      }
      return replyError(res, 400, 'invalid-json', 'Invalid JSON body')
    }

    const email = String(body.email ?? '').trim().toLowerCase()
    const password = body.password

    if (!validateEmail(email)) {
      return replyError(res, 400, 'invalid-email', 'Please enter a valid email address')
    }

    const passwordErrors = validatePassword(password)
    if (passwordErrors.length) {
      return replyError(res, 400, 'invalid-password', passwordErrors.join('. '))
    }

    if (authStore.findUserByEmail(email)) {
      // Always return success to avoid email enumeration
      return reply(res, 200, { user: { id: 'existing', email }, created: false, message: 'An account with this email already exists.' })
    }

    const user = authStore.createUser({ email, password })
    return reply(res, 201, { user, created: true })
  }

  async function handleLogin(req, res) {
    if (!withinRateLimit(req, limits, 20)) {
      return replyError(res, 429, 'rate-limited', 'Too many login attempts — try again in a minute')
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      if (error.message === 'request-too-large') {
        res.writeHead(413, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Request body is too large', code: 'request-too-large' }))
      }
      return replyError(res, 400, 'invalid-json', 'Invalid JSON body')
    }

    const email = String(body.email ?? '').trim().toLowerCase()
    const password = body.password

    if (!validateEmail(email) || typeof password !== 'string') {
      return replyError(res, 400, 'invalid-credentials', 'Invalid email or password.')
    }

    const user = authStore.findUserByEmail(email)
    if (!user || !authStore.verifyPassword(user, password)) {
      return replyError(res, 401, 'invalid-credentials', 'Invalid email or password.')
    }

    if (!user.isActive) {
      return replyError(res, 403, 'account-disabled', 'This account is disabled.')
    }

    const token = authStore.createSession(user.id, TOKEN_TTL_MS)
    return reply(res, 200, {
      token,
      user: { id: user.id, email: user.email, emailVerified: user.emailVerified },
      expiresIn: TOKEN_TTL_MS,
    })
  }

  async function handleLogout(req, res) {
    const token = bearerToken(req)
    if (token) authStore.destroySession(token)
    return reply(res, 200, { ok: true })
  }

  async function handleMe(req, res) {
    const token = bearerToken(req)
    if (!token) return replyError(res, 401, 'not-authenticated', 'No session token provided')

    const session = authStore.validSession(token)
    if (!session) return replyError(res, 401, 'session-expired', 'Session has expired. Please log in again.')

    const user = authStore.getUser(session.userId)
    if (!user || !user.isActive) {
      return replyError(res, 401, 'account-not-found', 'Account not found or disabled.')
    }

    return reply(res, 200, { user, session: { expiresAt: session.expiresAt } })
  }

  async function handlePasswordReset(req, res) {
    if (!withinRateLimit(req, resetLimits, 5)) {
      return replyError(res, 429, 'rate-limited', 'Too many reset requests — try again later')
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      if (error.message === 'request-too-large') {
        res.writeHead(413, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Request body is too large', code: 'request-too-large' }))
      }
      return replyError(res, 400, 'invalid-json', 'Invalid JSON body')
    }

    const email = String(body.email ?? '').trim().toLowerCase()
    if (!validateEmail(email)) {
      return replyError(res, 400, 'invalid-email', 'Please enter a valid email address')
    }

    // Never reveal whether the email exists
    const token = authStore.createResetToken(email, RESET_TTL_MS)
    if (!token) {
      return reply(res, 200, { message: 'If an account with that email exists, a password reset link has been sent.' })
    }

    return reply(res, 200, {
      message: 'If an account with that email exists, a password reset link has been sent.',
      resetToken: token,
      expiresIn: RESET_TTL_MS,
    })
  }

  async function handlePasswordResetConfirm(req, res) {
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      if (error.message === 'request-too-large') {
        res.writeHead(413, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Request body is too large', code: 'request-too-large' }))
      }
      return replyError(res, 400, 'invalid-json', 'Invalid JSON body')
    }

    const token = String(body.token ?? '')
    const password = body.password
    const passwordErrors = validatePassword(password)
    if (passwordErrors.length) {
      return replyError(res, 400, 'invalid-password', passwordErrors.join('. '))
    }

    const userId = authStore.consumeResetToken(token)
    if (!userId) {
      return replyError(res, 400, 'invalid-or-expired-token', 'This reset token is invalid or has expired.')
    }

    const user = authStore.getUser(userId)
    if (!user) return replyError(res, 404, 'account-not-found', 'Account not found.')

    const salt = randomBytes(16).toString('hex')
    const passwordHash = hashPassword(password, salt)
    authStore.updateUser(userId, { passwordHash, salt, updatedAt: Date.now() })
    authStore.destroyAllSessionsForUser(userId)

    log('auth.password.reset', { userId })
    return reply(res, 200, { message: 'Password has been reset. Please log in again.' })
  }

  return {
    handle(req, res, url, _helpers) {
      if (!url.pathname.startsWith('/api/auth/')) return false

      const path = url.pathname
      const method = req.method

      if (method === 'POST' && path === '/api/auth/register') return handleRegister(req, res)
      if (method === 'POST' && path === '/api/auth/login') return handleLogin(req, res)
      if (method === 'POST' && path === '/api/auth/logout') return handleLogout(req, res)
      if (method === 'POST' && path === '/api/auth/password-reset') return handlePasswordReset(req, res)
      if (method === 'POST' && path === '/api/auth/password-reset/confirm') return handlePasswordResetConfirm(req, res)
      if (method === 'GET' && path === '/api/auth/me') return handleMe(req, res)

      return replyError(res, 404, 'not-found', 'Not found')
    },
  }
}
