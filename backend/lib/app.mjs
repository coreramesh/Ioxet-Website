// The admin app and the public contact endpoint, as one request handler.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HttpError, readForm, parseCookies, clientIp, agentOf, send, html, redirect, RateLimiter } from './http.mjs'
import { audit } from './db.mjs'
import { hashPassword, checkPassword, passwordProblem, tempPassword } from './passwords.mjs'
import * as totp from './totp.mjs'
import { checkContact, saveMessage, notice } from './contact.mjs'
import { sendMail } from './mailer.mjs'
import * as V from './views.mjs'

const STATIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'static')
const STATIC_TYPES = { '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

const MIN = 60 * 1000
const CODE_STAGE_MS = 5 * MIN
const IDLE_MS = 60 * MIN
const MAX_SESSION_MS = 12 * 60 * MIN
const LOCK_AFTER = 5
const LOCK_MS = 15 * MIN

const CAN = {
  messages: ['admin', 'editor'],
  deleteMessages: ['admin'],
  users: ['admin'],
  activity: ['admin'],
}

const sha = (s) => createHash('sha256').update(s).digest('hex')
const same = (a, b) => {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''))
  return x.length === y.length && timingSafeEqual(x, y)
}

export function readConfig(env = process.env) {
  const list = (v, d) => String(v ?? d).split(',').map((s) => s.trim()).filter(Boolean)
  return {
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 8360),
    dbFile: env.DB_FILE || '/var/lib/ioxet-admin/admin.db',
    adminOrigin: env.ADMIN_ORIGIN || 'https://admin.ioxet.com',
    siteUrl: (env.SITE_URL || 'https://ioxet.com').replace(/\/$/, ''),
    siteOrigins: list(env.SITE_ORIGINS, 'https://ioxet.com,https://www.ioxet.com'),
    secureCookie: env.COOKIE_SECURE !== '0',
    smtp: env.SMTP_HOST
      ? { host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587), user: env.SMTP_USER || '', pass: env.SMTP_PASS || '' }
      : null,
    notifyTo: list(env.NOTIFY_TO, 'hello@ioxet.com'),
    notifyFrom: env.NOTIFY_FROM || env.SMTP_USER || '',
  }
}

export function createApp({ db, config, mail = sendMail, now = () => Date.now(), log = console }) {
  const limiter = new RateLimiter()
  const cookieName = config.secureCookie ? '__Host-ioxet_admin' : 'ioxet_admin'
  const cookie = (value, maxAgeS) =>
    `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict${config.secureCookie ? '; Secure' : ''}; Max-Age=${maxAgeS}`
  const clearCookie = cookie('', 0)

  // ---------- sessions ----------

  function startSession(res, user, stage, req) {
    const token = randomBytes(32).toString('base64url')
    const t = now()
    const ttl = stage === 'code' ? CODE_STAGE_MS : MAX_SESSION_MS
    db.prepare(`INSERT INTO sessions (id_hash, user_id, stage, csrf, created_at, last_seen, expires_at, ip, agent)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(sha(token), user.id, stage, randomBytes(24).toString('base64url'), t, t, t + ttl, clientIp(req), agentOf(req))
    res.setHeader('Set-Cookie', cookie(token, Math.floor(ttl / 1000)))
  }

  function endSession(res, session) {
    if (session) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(session.id_hash)
    res.setHeader('Set-Cookie', clearCookie)
  }

  function loadSession(req) {
    const token = parseCookies(req)[cookieName]
    if (!token || token.length > 100) return null
    const s = db.prepare('SELECT * FROM sessions WHERE id_hash = ?').get(sha(token))
    if (!s) return null
    const t = now()
    const idleOut = s.stage === 'full' && t - s.last_seen > IDLE_MS
    if (t > s.expires_at || idleOut) {
      db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(s.id_hash)
      return null
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id)
    if (!user || user.disabled) {
      db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(s.id_hash)
      return null
    }
    if (s.stage === 'full' && t - s.last_seen > MIN) db.prepare('UPDATE sessions SET last_seen = ? WHERE id_hash = ?').run(t, s.id_hash)
    return { session: s, user }
  }

  const signOutUserEverywhere = (userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)

  // ---------- helpers ----------

  const counts = (user) => {
    if (!CAN.messages.includes(user.role)) return {}
    const t = now()
    return {
      messages: db.prepare("SELECT COUNT(*) n FROM messages WHERE status = 'new'").get().n,
      week: db.prepare('SELECT COUNT(*) n FROM messages WHERE created_at > ?').get(t - 7 * 24 * 60 * MIN).n,
      total: db.prepare('SELECT COUNT(*) n FROM messages').get().n,
    }
  }

  // Admin forms must come from the admin's own address. Some browsers send "Origin: null" for a
  // form on the same site; then the browser's own Sec-Fetch-Site header has to say same-origin.
  function checkOrigin(req) {
    const origin = req.headers.origin
    if (!origin || origin === config.adminOrigin) return
    if (origin === 'null' && req.headers['sec-fetch-site'] === 'same-origin') return
    throw new HttpError(403, 'This form must be sent from the admin itself.')
  }

  function checkCsrf(form, session) {
    if (!same(form.csrf, session.csrf)) throw new HttpError(403, 'This form expired. Go back, reload the page and try again.')
  }

  function lockState(user) {
    return user && user.locked_until > now()
  }

  function recordFailure(user, req, action) {
    audit(db, { user, action, ip: clientIp(req) })
    if (!user) return
    const n = user.failed_count + 1
    if (n >= LOCK_AFTER) {
      db.prepare('UPDATE users SET failed_count = 0, locked_until = ? WHERE id = ?').run(now() + LOCK_MS, user.id)
      audit(db, { user, action: 'locked', ip: clientIp(req) })
    } else {
      db.prepare('UPDATE users SET failed_count = ? WHERE id = ?').run(n, user.id)
    }
  }

  // Where a signed-in user must go before anything else: new password first, then the authenticator.
  const forcedStep = (user) => (user.must_change_pw ? '/account/password' : !user.totp_enabled ? '/account/authenticator' : null)

  // ---------- public contact form ----------

  async function contact(req, res) {
    const back = (path) => redirect(res, `${config.siteUrl}${path}`, { 'Cache-Control': 'no-store' })
    const origin = req.headers.origin
    if (origin && !config.siteOrigins.includes(origin)) return back('/contact/problem/')
    const ip = clientIp(req)
    if (!limiter.hit(`contact:${ip}`, 5, 60 * MIN) || !limiter.hit('contact:all', 300, 24 * 60 * MIN)) {
      return back('/contact/busy/')
    }
    let form
    try {
      form = await readForm(req, 24 * 1024)
    } catch {
      return back('/contact/problem/')
    }
    const { ok, spam, fields } = checkContact(form)
    if (spam) return back('/contact/thanks/') // Bots get the same answer and nothing is kept.
    if (!ok) return back('/contact/problem/')
    const id = saveMessage(db, fields, { ip, agent: agentOf(req) })
    back('/contact/thanks/')
    if (config.smtp && config.notifyFrom) {
      const n = notice(fields, id, config.adminOrigin)
      mail(config.smtp, { from: `IOXET website <${config.notifyFrom}>`, envelopeFrom: config.notifyFrom, to: config.notifyTo, replyTo: fields.email, subject: n.subject, text: n.text })
        .then(() => db.prepare('UPDATE messages SET notified = 1 WHERE id = ?').run(id))
        .catch((e) => log.error(`Email notice for message ${id} failed: ${e.message}`))
    }
  }

  // ---------- sign-in ----------

  async function loginPost(req, res) {
    checkOrigin(req)
    const ip = clientIp(req)
    const form = await readForm(req)
    const username = String(form.username || '').trim().slice(0, 60)
    if (!limiter.hit(`login:${ip}`, 20, 15 * MIN)) {
      return html(res, 429, V.loginPage({ username, note: { kind: 'bad', text: 'Too many tries from here. Wait 15 minutes and try again.' } }))
    }
    const user = username ? db.prepare('SELECT * FROM users WHERE username = ?').get(username) : null
    const good = await checkPassword(form.password || '', user?.pw_hash)
    if (lockState(user)) {
      return html(res, 429, V.loginPage({ username, note: { kind: 'bad', text: 'Too many wrong tries. This account is locked for 15 minutes.' } }))
    }
    if (!good || !user || user.disabled) {
      recordFailure(user && !user.disabled ? user : null, req, 'login-failed')
      if (!user) audit(db, { action: 'login-failed', detail: `unknown name ${username.slice(0, 40)}`, ip })
      return html(res, 401, V.loginPage({ username, note: { kind: 'bad', text: "That user name and password don't match." } }))
    }
    const old = loadSession(req)
    if (old) endSession(res, old.session)
    if (user.totp_enabled) {
      startSession(res, user, 'code', req)
      return redirect(res, '/login/code')
    }
    // First sign-in: a temporary password and no authenticator yet. They set both up before anything else.
    finishLogin(req, res, user)
  }

  function finishLogin(req, res, user) {
    const t = now()
    db.prepare('UPDATE users SET failed_count = 0, locked_until = 0, last_login_at = ? WHERE id = ?').run(t, user.id)
    audit(db, { user, action: 'login', ip: clientIp(req) })
    startSession(res, user, 'full', req)
    redirect(res, forcedStep(user) || '/')
  }

  async function codePost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req)
    const user = ctx.user
    if (lockState(user)) {
      endSession(res, ctx.session)
      return html(res, 429, V.loginPage({ note: { kind: 'bad', text: 'Too many wrong tries. This account is locked for 15 minutes.' } }))
    }
    const step = totp.verify(user.totp_secret, form.code, user.totp_last_step, now())
    if (step === null) {
      recordFailure(user, req, 'code-failed')
      return html(res, 401, V.codePage({ note: { kind: 'bad', text: "That code didn't work. Wait for a new one and try again." } }))
    }
    db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, user.id)
    endSession(res, ctx.session)
    finishLogin(req, res, { ...user, totp_last_step: step })
  }

  // ---------- account ----------

  async function passwordPost(req, res, ctx) {
    const { user, session } = ctx
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, session)
    const forced = Boolean(user.must_change_pw)
    const again = (error) => html(res, 400, V.passwordPage({ user, session, counts: counts(user), forced, error }))
    if (!(await checkPassword(form.current || '', user.pw_hash))) return again(forced ? "The temporary password isn't right." : "Your current password isn't right.")
    const problem = passwordProblem(form.password, user.username)
    if (problem) return again(problem)
    if (form.password !== form.again) return again("The two new passwords don't match.")
    if (await checkPassword(form.password, user.pw_hash)) return again('Choose a password different from the old one.')
    db.prepare('UPDATE users SET pw_hash = ?, must_change_pw = 0 WHERE id = ?').run(await hashPassword(form.password), user.id)
    audit(db, { user, action: 'password-changed', ip: clientIp(req) })
    // Other devices are signed out; this one gets a fresh session.
    signOutUserEverywhere(user.id)
    startSession(res, user, 'full', req)
    const next = !user.totp_enabled ? '/account/authenticator' : '/account?done=password'
    redirect(res, next)
  }

  function authenticatorGet(req, res, ctx) {
    const { user, session } = ctx
    if (user.totp_enabled) return redirect(res, '/account')
    let secret = user.totp_secret
    if (!secret) {
      secret = totp.newSecret()
      db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(secret, user.id)
    }
    html(res, 200, V.authenticatorPage({ user, session, counts: counts(user), forced: !forcedStepDone(user), secretSpaced: totp.spaced(secret), uri: totp.otpauthUri(secret, user.username) }))
  }
  const forcedStepDone = (user) => user.totp_enabled

  async function authenticatorPost(req, res, ctx) {
    const { user, session } = ctx
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, session)
    if (user.totp_enabled) return redirect(res, '/account')
    if (!user.totp_secret) return redirect(res, '/account/authenticator')
    const step = totp.verify(user.totp_secret, form.code, -1, now())
    if (step === null) {
      return html(res, 400, V.authenticatorPage({ user, session, counts: counts(user), forced: true, secretSpaced: totp.spaced(user.totp_secret), uri: totp.otpauthUri(user.totp_secret, user.username), error: "That code didn't match. Check the key was typed exactly, then try the newest code." }))
    }
    db.prepare('UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?').run(step, user.id)
    audit(db, { user, action: '2fa-on', ip: clientIp(req) })
    redirect(res, '/?welcome=1')
  }

  // ---------- messages ----------

  function messagesGet(req, res, ctx, url) {
    const status = ['new', 'handled', 'all'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'new'
    const per = 25
    const where = status === 'all' ? '' : 'WHERE status = ?'
    const args = status === 'all' ? [] : [status]
    const total = db.prepare(`SELECT COUNT(*) n FROM messages ${where}`).get(...args).n
    const pages = Math.max(1, Math.ceil(total / per))
    const pg = Math.min(pages, Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1))
    const rows = db.prepare(`SELECT * FROM messages ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...args, per, (pg - 1) * per)
    html(res, 200, V.messagesPage({ ...ctx, counts: counts(ctx.user), rows, status, page: pg, pages }))
  }

  function messageGet(req, res, ctx, id, note) {
    const m = db.prepare('SELECT * FROM messages WHERE id = ?').get(id)
    if (!m) return html(res, 404, V.notFoundPage())
    const by = m.handled_by ? db.prepare('SELECT name, username FROM users WHERE id = ?').get(m.handled_by) : null
    html(res, 200, V.messagePage({ ...ctx, counts: counts(ctx.user), m, handledBy: by && (by.name || by.username), note }))
  }

  async function messageStatusPost(req, res, ctx, id) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const status = form.status === 'handled' ? 'handled' : 'new'
    db.prepare('UPDATE messages SET status = ?, handled_by = ?, handled_at = ? WHERE id = ?')
      .run(status, status === 'handled' ? ctx.user.id : null, status === 'handled' ? now() : null, id)
    redirect(res, `/messages/${id}`)
  }

  async function messageDeletePost(req, res, ctx, id) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    if (form.confirm !== 'yes') return redirect(res, `/messages/${id}`)
    const m = db.prepare('SELECT name, created_at FROM messages WHERE id = ?').get(id)
    if (m) {
      db.prepare('DELETE FROM messages WHERE id = ?').run(id)
      audit(db, { user: ctx.user, action: 'message-deleted', detail: `#${id}`, ip: clientIp(req) })
    }
    redirect(res, '/messages')
  }

  // ---------- users ----------

  const usersList = () => db.prepare('SELECT * FROM users ORDER BY disabled, role, name COLLATE NOCASE').all()
  const activeAdmins = () => db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND disabled = 0").get().n

  async function usersPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const values = {
      name: String(form.name || '').trim().slice(0, 100),
      username: String(form.username || '').trim().toLowerCase().slice(0, 40),
      email: String(form.email || '').trim().toLowerCase().slice(0, 200),
      role: V.ROLE_NAMES[form.role] ? form.role : '',
    }
    const errors = {}
    if (values.name.length < 2) errors.name = 'Add their name.'
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(values.username)) errors.username = 'Use 3 to 40 letters, numbers, dots or dashes.'
    else if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(values.username)) errors.username = 'That user name is taken.'
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'That email looks wrong.'
    if (!values.role) errors.role = 'Pick a role.'
    if (Object.keys(errors).length) return html(res, 400, V.newUserPage({ ...ctx, counts: counts(ctx.user), values, errors }))
    const temp = tempPassword()
    const r = db.prepare('INSERT INTO users (username, name, email, role, pw_hash, must_change_pw, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(values.username, values.name, values.email, values.role, await hashPassword(temp), now())
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid))
    audit(db, { user: ctx.user, action: 'user-added', detail: `${target.username} as ${V.ROLE_NAMES[target.role]}`, ip: clientIp(req) })
    html(res, 200, V.tempPasswordPage({ ...ctx, counts: counts(ctx.user), target, temp, isNew: true }))
  }

  async function userPost(req, res, ctx, id) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id)
    if (!target) return html(res, 404, V.notFoundPage())
    if (target.id === ctx.user.id) throw new HttpError(403, 'Use your Account page to change your own password and authenticator. Another admin manages your role.')
    const ip = clientIp(req)
    const show = (note) => html(res, 200, V.userPage({ ...ctx, counts: counts(ctx.user), target: db.prepare('SELECT * FROM users WHERE id = ?').get(id), note, isSelf: false }))
    const lastAdmin = target.role === 'admin' && !target.disabled && activeAdmins() <= 1
    switch (form.action) {
      case 'role': {
        if (!V.ROLE_NAMES[form.role]) return show({ kind: 'bad', text: 'Pick a role.' })
        if (lastAdmin && form.role !== 'admin') return show({ kind: 'bad', text: 'There must always be at least one admin.' })
        db.prepare('UPDATE users SET role = ? WHERE id = ?').run(form.role, id)
        signOutUserEverywhere(id)
        audit(db, { user: ctx.user, action: 'user-role', detail: `${target.username} to ${V.ROLE_NAMES[form.role]}`, ip })
        return show({ kind: 'ok', text: 'Role saved. They were signed out so it applies straight away.' })
      }
      case 'reset-password': {
        const temp = tempPassword()
        db.prepare('UPDATE users SET pw_hash = ?, must_change_pw = 1, failed_count = 0, locked_until = 0 WHERE id = ?').run(await hashPassword(temp), id)
        signOutUserEverywhere(id)
        audit(db, { user: ctx.user, action: 'user-reset-password', detail: target.username, ip })
        return html(res, 200, V.tempPasswordPage({ ...ctx, counts: counts(ctx.user), target, temp, isNew: false }))
      }
      case 'reset-2fa': {
        db.prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_last_step = -1 WHERE id = ?').run(id)
        signOutUserEverywhere(id)
        audit(db, { user: ctx.user, action: 'user-reset-2fa', detail: target.username, ip })
        return show({ kind: 'ok', text: 'Authenticator reset. They set up a new one at their next sign-in.' })
      }
      case 'disable': {
        if (lastAdmin) return show({ kind: 'bad', text: 'There must always be at least one admin who can sign in.' })
        db.prepare('UPDATE users SET disabled = 1 WHERE id = ?').run(id)
        signOutUserEverywhere(id)
        audit(db, { user: ctx.user, action: 'user-disabled', detail: target.username, ip })
        return show({ kind: 'ok', text: 'Sign-in turned off and signed out everywhere.' })
      }
      case 'enable': {
        db.prepare('UPDATE users SET disabled = 0, failed_count = 0, locked_until = 0 WHERE id = ?').run(id)
        audit(db, { user: ctx.user, action: 'user-enabled', detail: target.username, ip })
        return show({ kind: 'ok', text: 'Sign-in turned on.' })
      }
      default:
        throw new HttpError(400, 'Unknown action.')
    }
  }

  // ---------- static files ----------

  async function staticFile(res, name) {
    if (!/^(?:fonts\/)?[a-z0-9.-]+\.(css|svg|woff2)$/.test(name)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' })
    try {
      const body = await readFile(join(STATIC_DIR, name))
      const ext = name.slice(name.lastIndexOf('.'))
      send(res, 200, body, { 'Content-Type': STATIC_TYPES[ext], 'Cache-Control': 'public, max-age=3600' })
    } catch {
      send(res, 404, 'Not found', { 'Content-Type': 'text/plain' })
    }
  }

  // ---------- router ----------

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://admin.local')
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const method = req.method
    try {
      if (path === '/api/contact') {
        if (method !== 'POST') return send(res, 405, 'Method not allowed', { Allow: 'POST', 'Content-Type': 'text/plain' })
        return await contact(req, res)
      }
      if (path === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' })
      if (path.startsWith('/static/')) return await staticFile(res, path.slice(8))
      if (path === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', { 'Content-Type': 'text/plain' })

      if (path === '/login') {
        if (method === 'POST') return await loginPost(req, res)
        const ctx = loadSession(req)
        if (ctx?.session.stage === 'full') return redirect(res, '/')
        return html(res, 200, V.loginPage())
      }

      const ctx = loadSession(req)
      if (path === '/login/code') {
        if (!ctx || ctx.session.stage !== 'code') return redirect(res, '/login')
        if (method === 'POST') return await codePost(req, res, ctx)
        return html(res, 200, V.codePage())
      }
      if (!ctx || ctx.session.stage !== 'full') {
        if (method === 'POST') throw new HttpError(403, 'You were signed out. Sign in again.')
        return redirect(res, '/login')
      }

      const { user, session } = ctx
      if (path === '/logout' && method === 'POST') {
        checkOrigin(req)
        const form = await readForm(req)
        checkCsrf(form, session)
        audit(db, { user, action: 'logout', ip: clientIp(req) })
        endSession(res, session)
        return redirect(res, '/login')
      }

      // New password and authenticator come before every other page.
      const forced = forcedStep(user)
      if (path === '/account/password') {
        if (method === 'POST') return await passwordPost(req, res, ctx)
        return html(res, 200, V.passwordPage({ user, session, counts: counts(user), forced: Boolean(user.must_change_pw) }))
      }
      if (forced === '/account/password') return redirect(res, forced)
      if (path === '/account/authenticator') {
        if (method === 'POST') return await authenticatorPost(req, res, ctx)
        return authenticatorGet(req, res, ctx)
      }
      if (forced) return redirect(res, forced)

      const allow = (what) => {
        if (!CAN[what].includes(user.role)) throw new HttpError(403, "Your role doesn't include this page.")
      }

      if (path === '/' && method === 'GET') {
        const canMessages = CAN.messages.includes(user.role)
        const recent = canMessages ? db.prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT 5').all() : []
        const prev = db.prepare("SELECT at FROM audit WHERE user_id = ? AND action = 'login' ORDER BY at DESC LIMIT 1 OFFSET 1").get(user.id)
        return html(res, 200, V.overview({ user, session, counts: counts(user), recent, lastLogin: prev?.at }))
      }
      if (path === '/account' && method === 'GET') {
        const done = url.searchParams.get('done')
        return html(res, 200, V.accountPage({ user, session, counts: counts(user), note: done === 'password' ? { kind: 'ok', text: 'Password changed. Other devices were signed out.' } : null }))
      }
      if (path === '/account/sign-out-all' && method === 'POST') {
        checkOrigin(req)
        const form = await readForm(req)
        checkCsrf(form, session)
        signOutUserEverywhere(user.id)
        audit(db, { user, action: 'sign-out-all', ip: clientIp(req) })
        res.setHeader('Set-Cookie', clearCookie)
        return redirect(res, '/login')
      }

      if (path === '/messages' && method === 'GET') {
        allow('messages')
        return messagesGet(req, res, ctx, url)
      }
      let m = path.match(/^\/messages\/(\d{1,9})$/)
      if (m && method === 'GET') {
        allow('messages')
        return messageGet(req, res, ctx, Number(m[1]))
      }
      m = path.match(/^\/messages\/(\d{1,9})\/status$/)
      if (m && method === 'POST') {
        allow('messages')
        return await messageStatusPost(req, res, ctx, Number(m[1]))
      }
      m = path.match(/^\/messages\/(\d{1,9})\/delete$/)
      if (m && method === 'POST') {
        allow('deleteMessages')
        return await messageDeletePost(req, res, ctx, Number(m[1]))
      }

      if (path === '/users') {
        allow('users')
        if (method === 'POST') return await usersPost(req, res, ctx)
        return html(res, 200, V.usersPage({ user, session, counts: counts(user), users: usersList() }))
      }
      if (path === '/users/new' && method === 'GET') {
        allow('users')
        return html(res, 200, V.newUserPage({ user, session, counts: counts(user) }))
      }
      m = path.match(/^\/users\/(\d{1,9})$/)
      if (m) {
        allow('users')
        const id = Number(m[1])
        if (method === 'POST') return await userPost(req, res, ctx, id)
        const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id)
        if (!target) return html(res, 404, V.notFoundPage())
        return html(res, 200, V.userPage({ user, session, counts: counts(user), target, isSelf: target.id === user.id }))
      }

      if (path === '/activity' && method === 'GET') {
        allow('activity')
        const rows = db.prepare('SELECT * FROM audit ORDER BY at DESC, id DESC LIMIT 200').all()
        return html(res, 200, V.activityPage({ user, session, counts: counts(user), rows }))
      }

      return html(res, 404, V.notFoundPage())
    } catch (e) {
      if (e instanceof HttpError) return html(res, e.status, V.errorPage(e.status, e.message))
      log.error(e)
      return html(res, 500, V.errorPage(500, 'The admin hit an error. Try again, and tell the team if it keeps happening.'))
    }
  }
}
