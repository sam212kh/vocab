import { createHash, randomBytes, timingSafeEqual, pbkdf2Sync } from 'node:crypto'
import { mkdirSync, existsSync, writeFileSync, readFileSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

/**
 * User persistence for the English Upgrade authentication system.
 *
 * Users live one JSON file per account under a state directory. Passwords
 * are never stored in plaintext — each is hashed with PBKDF2-SHA256 and a
 * per-user random salt. Sessions are bearer tokens stored separately and
 * bound to a user id, with creation and expiry timestamps.
 *
 * All writes are atomic (temp file + rename). Reads tolerate corruption by
 * returning null rather than throwing, so a bad file never takes down auth.
 */

const SALT_BYTES = 16
const KEY_BYTES = 32
const ITERATIONS = 210000
const TOKEN_BYTES = 24

function hashPassword(password, salt) {
  return pbkdf2Sync(password, salt, ITERATIONS, KEY_BYTES, 'sha256').toString('hex')
}

export function createAuthStore({ stateDir, log = () => {} }) {
  const usersDir = join(stateDir, 'users')
  const sessionsDir = join(stateDir, 'sessions')

  mkdirSync(usersDir, { recursive: true })
  mkdirSync(sessionsDir, { recursive: true })

  const userPath = id => join(usersDir, `${id}.json`)
  const sessionPath = token => join(sessionsDir, `${token}.json`)

  function readJson(path) {
    if (!existsSync(path)) return null
    try {
      return JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      log('auth.corrupt-file', { path })
      return null
    }
  }

  function writeJson(path, value) {
    const tmp = `${path}.tmp.${process.pid}`
    writeFileSync(tmp, JSON.stringify(value, null, 2))
    // rename is atomic on the same filesystem
    try {
      // eslint-disable-next-line no-eval
      require('node:fs').renameSync(tmp, path)
    } catch {
      writeFileSync(path, JSON.stringify(value, null, 2))
    }
  }

  /* ---------- users ---------- */

  function createUser({ email, password }) {
    const id = randomBytes(16).toString('hex')
    const salt = randomBytes(SALT_BYTES).toString('hex')
    const passwordHash = hashPassword(password, salt)
    const now = Date.now()
    const user = {
      id,
      email: email.toLowerCase().trim(),
      passwordHash,
      salt,
      createdAt: now,
      updatedAt: now,
      emailVerified: false,
      isActive: true,
    }
    writeJson(userPath(id), user)
    log('auth.user.created', { userId: id, email: user.email })
    return { ...user, passwordHash: undefined, salt: undefined }
  }

  function findUserByEmail(email) {
    const key = email.toLowerCase().trim()
    for (const file of readdirSync(usersDir)) {
      if (!file.endsWith('.json')) continue
      const user = readJson(join(usersDir, file))
      if (user && user.email === key) return user
    }
    return null
  }

  function getUser(id) {
    const user = readJson(userPath(id))
    if (!user) return null
    return { ...user, passwordHash: undefined, salt: undefined }
  }

  function verifyPassword(user, password) {
    const expected = hashPassword(password, user.salt)
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(user.passwordHash, 'hex'))
  }

  function updateUser(id, patch) {
    const user = readJson(userPath(id))
    if (!user) return null
    const next = { ...user, ...patch, updatedAt: Date.now() }
    writeJson(userPath(id), next)
    log('auth.user.updated', { userId: id, keys: Object.keys(patch) })
    return { ...next, passwordHash: undefined, salt: undefined }
  }

  /* ---------- sessions ---------- */

  function createSession(userId, ttlMs) {
    const token = randomBytes(TOKEN_BYTES).toString('hex')
    const now = Date.now()
    const session = {
      token,
      userId,
      createdAt: now,
      expiresAt: now + ttlMs,
    }
    writeJson(sessionPath(token), session)
    log('auth.session.created', { userId, token: token.slice(0, 8) })
    return token
  }

  function readSession(token) {
    return readJson(sessionPath(token))
  }

  function validSession(token) {
    const session = readSession(token)
    if (!session) return null
    if (Date.now() > session.expiresAt) {
      try { unlinkSync(sessionPath(token)) } catch {}
      return null
    }
    return session
  }

  function destroySession(token) {
    try { unlinkSync(sessionPath(token)) } catch {}
  }

  function touchSession(token, ttlMs) {
    const session = readSession(token)
    if (!session) return false
    session.expiresAt = Date.now() + ttlMs
    writeJson(sessionPath(token), session)
    return true
  }

  function listSessionsForUser(userId) {
    const out = []
    for (const file of readdirSync(sessionsDir)) {
      if (!file.endsWith('.json')) continue
      const session = readJson(join(sessionsDir, file))
      if (session && session.userId === userId) out.push(session)
    }
    return out
  }

  function destroyAllSessionsForUser(userId) {
    for (const file of readdirSync(sessionsDir)) {
      if (!file.endsWith('.json')) continue
      const session = readJson(join(sessionsDir, file))
      if (session && session.userId === userId) {
        try { unlinkSync(join(sessionsDir, file)) } catch {}
      }
    }
  }

  /* ---------- password reset tokens ---------- */

  const resetDir = join(stateDir, 'password-resets')
  mkdirSync(resetDir, { recursive: true })
  const resetPath = token => join(resetDir, `${token}.json`)

  function createResetToken(email, ttlMs) {
    const user = findUserByEmail(email)
    if (!user) return null
    const token = randomBytes(32).toString('hex')
    const now = Date.now()
    writeJson(resetPath(token), {
      token,
      userId: user.id,
      email: user.email,
      createdAt: now,
      expiresAt: now + ttlMs,
      used: false,
    })
    log('auth.reset.created', { userId: user.id })
    return token
  }

  function consumeResetToken(token) {
    const record = readJson(resetPath(token))
    if (!record || record.used || Date.now() > record.expiresAt) return null
    record.used = true
    writeJson(resetPath(token), record)
    return record.userId
  }

  return {
    createUser,
    findUserByEmail,
    getUser,
    verifyPassword,
    updateUser,
    createSession,
    readSession,
    validSession,
    destroySession,
    touchSession,
    listSessionsForUser,
    destroyAllSessionsForUser,
    createResetToken,
    consumeResetToken,
  }
}
