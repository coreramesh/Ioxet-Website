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
import * as VP from './views-pages.mjs'
import * as CP from './clientpages.mjs'
import * as C from './content.mjs'
import * as CO from './company.mjs'
import * as AB from './about.mjs'
import * as OP from './otherpages.mjs'
import * as OF from './offerings.mjs'
import * as VC from './views-content.mjs'
import * as P from './posts.mjs'
import * as VPo from './views-posts.mjs'

const STATIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'static')
const STATIC_TYPES = { '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.js': 'text/javascript; charset=utf-8' }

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
  pages: ['admin', 'editor'],
  importPages: ['admin'],
  content: ['admin', 'editor'],
  publishContent: ['admin'],
  about: ['admin'],
  // Other pages (Terms, Privacy, FAQs): admins and editors both edit and publish them.
  otherPages: ['admin', 'editor'],
  // Posts: every signed-in member writes; admins and editors edit anyone's post and publish.
  posts: ['admin', 'editor', 'hr'],
  publishPosts: ['admin', 'editor'],
}

// The post editor is the one admin page that runs a script: its own, from this server.
const EDITOR_CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data: blob:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"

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
    pagesOrigin: (env.PAGES_ORIGIN || 'https://pages.ioxet.com').replace(/\/$/, ''),
    oldPagesBase: env.OLD_PAGES_BASE || 'https://api.ioxet.com',
    // Site content (step 3): a GitHub key that can update the website repository's main branch.
    github: env.GITHUB_TOKEN
      ? { token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO || 'coreramesh/Ioxet-Website', branch: env.GITHUB_BRANCH || 'main' }
      : null,
  }
}

export function createApp({ db, config, mail = sendMail, now = () => Date.now(), log = console, fetchImpl = fetch }) {
  const limiter = new RateLimiter()
  const pageSecret = CP.pageSecret(db)
  const pagesHost = new URL(config.pagesOrigin).host.toLowerCase()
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

  // ---------- client pages (admin) ----------

  const PAGE_LIMIT = 12 * 1024 * 1024 // the form is URL-encoded, so HTML grows on the way in
  const pageById = (id) => db.prepare('SELECT * FROM pages WHERE id = ?').get(id)
  const previewUrl = (page) =>
    `${config.pagesOrigin}/${page.slug}/?preview=${CP.sign(pageSecret, 'p', page.id, 0, now() + CP.PREVIEW_MS)}`

  function pagesList(res, ctx, note) {
    const pages = db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM page_codes c WHERE c.page_id = p.id AND c.revoked = 0
                                 AND (c.expires_at IS NULL OR c.expires_at > ?) AND (c.max_uses IS NULL OR c.uses < c.max_uses)) AS active_codes
                              FROM pages p ORDER BY p.updated_at DESC`).all(now())
    html(res, 200, VP.pagesListPage({ ...ctx, counts: counts(ctx.user), pages, origin: config.pagesOrigin, note, canImport: CAN.importPages.includes(ctx.user.role), now: now() }))
  }

  function pageDetail(res, ctx, page, extra = {}, status = 200) {
    const codes = db.prepare('SELECT * FROM page_codes WHERE page_id = ? ORDER BY created_at DESC, id DESC').all(page.id)
    const uses = db.prepare(`SELECT u.at, u.ip, c.label, c.ends_with FROM page_code_uses u JOIN page_codes c ON c.id = u.code_id
                             WHERE c.page_id = ? ORDER BY u.at DESC, u.id DESC LIMIT 50`).all(page.id)
    html(res, status, VP.pageDetailPage({ ...ctx, counts: counts(ctx.user), page, codes, uses, origin: config.pagesOrigin, previewUrl: previewUrl(page), now: now(), ...extra }))
  }

  // Reads and checks the page form. Returns { values, errors }.
  function pageValues(form, id) {
    const values = {
      title: String(form.title || '').trim().slice(0, 200),
      slug: String(form.slug || '').trim().toLowerCase(),
      html: String(form.html || ''),
      css: String(form.css || ''),
      js: String(form.js || ''),
      needs_code: form.needs_code === '1' ? 1 : 0,
      published: form.published === '1' ? 1 : 0,
    }
    if (!values.slug) values.slug = CP.slugFrom(values.title)
    const errors = {}
    if (!values.title) errors.title = 'Add a title.'
    const problem = CP.slugProblem(values.slug)
    if (problem) errors.slug = problem
    else if (db.prepare('SELECT 1 FROM pages WHERE slug = ? AND id != ?').get(values.slug, id ?? -1)) errors.slug = 'Another page already uses this address.'
    if (values.published && !values.html.trim()) errors.html = 'Add the HTML before making the page live.'
    if (values.html.length > 5 * 1024 * 1024 || values.css.length > 1024 * 1024 || values.js.length > 1024 * 1024) errors.html = 'The page is too large (5 MB of HTML, 1 MB each of CSS and JavaScript).'
    return { values, errors }
  }

  async function pagesPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, PAGE_LIMIT)
    checkCsrf(form, ctx.session)
    const { values, errors } = pageValues(form)
    if (Object.keys(errors).length) return html(res, 400, VP.newPagePage({ ...ctx, counts: counts(ctx.user), values, errors, origin: config.pagesOrigin }))
    const t = now()
    const r = db.prepare(`INSERT INTO pages (slug, title, html, css, js, published, needs_code, created_at, updated_at, updated_by)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(values.slug, values.title, values.html, values.css, values.js, values.published, values.needs_code, t, t, ctx.user.id)
    audit(db, { user: ctx.user, action: 'page-added', detail: `/${values.slug}/`, ip: clientIp(req) })
    const page = pageById(Number(r.lastInsertRowid))
    pageDetail(res, ctx, page, { note: { kind: 'ok', text: page.needs_code ? 'Page added. Make an access code for it below.' : 'Page added.' } })
  }

  async function pagePost(req, res, ctx, id) {
    checkOrigin(req)
    const form = await readForm(req, PAGE_LIMIT)
    checkCsrf(form, ctx.session)
    const page = pageById(id)
    if (!page) return html(res, 404, V.notFoundPage())
    const ip = clientIp(req)
    if (form.action === 'delete') {
      if (form.confirm !== 'yes') return redirect(res, `/pages/${id}`)
      db.prepare('DELETE FROM pages WHERE id = ?').run(id)
      audit(db, { user: ctx.user, action: 'page-deleted', detail: `/${page.slug}/`, ip })
      return pagesList(res, ctx, { kind: 'ok', text: `Deleted ${page.title}. Its address no longer works.` })
    }
    if (form.action !== 'save') throw new HttpError(400, 'Unknown action.')
    const { values, errors } = pageValues(form, id)
    if (Object.keys(errors).length) return pageDetail(res, ctx, page, { values, errors, note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }, 400)
    db.prepare(`UPDATE pages SET slug = ?, title = ?, html = ?, css = ?, js = ?, published = ?, needs_code = ?, updated_at = ?, updated_by = ? WHERE id = ?`)
      .run(values.slug, values.title, values.html, values.css, values.js, values.published, values.needs_code, now(), ctx.user.id, id)
    audit(db, { user: ctx.user, action: 'page-saved', detail: `/${values.slug}/${values.slug !== page.slug ? ` (was /${page.slug}/)` : ''}`, ip })
    const moved = values.slug !== page.slug ? ` The address changed, so the old link /${page.slug}/ no longer works.` : ''
    pageDetail(res, ctx, pageById(id), { note: { kind: 'ok', text: `Saved.${moved}` } })
  }

  async function codesPost(req, res, ctx, id) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const page = pageById(id)
    if (!page) return html(res, 404, V.notFoundPage())
    const maxUses = ['1', '5', '20'].includes(form.max_uses) ? Number(form.max_uses) : null
    const days = ['1', '7', '30', '90'].includes(form.days) ? Number(form.days) : null
    const code = CP.newCode()
    const t = now()
    db.prepare(`INSERT INTO page_codes (page_id, code_hash, ends_with, label, max_uses, expires_at, created_at, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, CP.hashCode(pageSecret, code), code.slice(-2), String(form.label || '').trim().slice(0, 100), maxUses, days ? t + days * 24 * 60 * MIN : null, t, ctx.user.id)
    audit(db, { user: ctx.user, action: 'page-code-made', detail: `/${page.slug}/${form.label ? ` for ${String(form.label).slice(0, 60)}` : ''}`, ip: clientIp(req) })
    pageDetail(res, ctx, page, { shownCode: code })
  }

  async function codeRevokePost(req, res, ctx, id, codeId) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const page = pageById(id)
    const code = db.prepare('SELECT * FROM page_codes WHERE id = ? AND page_id = ?').get(codeId, id)
    if (!page || !code) return html(res, 404, V.notFoundPage())
    db.prepare('UPDATE page_codes SET revoked = 1 WHERE id = ?').run(codeId)
    audit(db, { user: ctx.user, action: 'page-code-off', detail: `/${page.slug}/ ····${code.ends_with}`, ip: clientIp(req) })
    pageDetail(res, ctx, page, { note: { kind: 'ok', text: 'Code turned off. Anyone who opened the page with it is shut out.' } })
  }

  async function importPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    try {
      const results = await CP.importOldPages(db, { base: config.oldPagesBase, fetchImpl, user: ctx.user, now: now() })
      const copied = results.filter((r) => r.result.startsWith('copied')).length
      audit(db, { user: ctx.user, action: 'pages-imported', detail: `${copied} copied from ${config.oldPagesBase}`, ip: clientIp(req) })
      html(res, 200, VP.importResultPage({ ...ctx, counts: counts(ctx.user), results }))
    } catch (e) {
      log.error(`Copying old pages failed: ${e.message}`)
      html(res, 502, VP.importResultPage({ ...ctx, counts: counts(ctx.user), results: [], error: `Couldn't read the old site: ${e.message}` }))
    }
  }

  // ---------- site content ----------

  const gh = config.github ? C.gitHub({ ...config.github, fetchImpl }) : null
  const contentState = () => db.prepare('SELECT * FROM content_state WHERE id = 1').get() || null
  const pendingPhotos = () => new Set(db.prepare('SELECT name FROM content_photos').all().map((r) => r.name))
  const saveDraft = (draft, user) =>
    db.prepare('UPDATE content_state SET draft = ?, updated_at = ?, updated_by = ? WHERE id = 1').run(JSON.stringify(draft), now(), user.id)
  const ghNote = (e) => ({ kind: 'bad', text: e instanceof C.GitHubError ? e.message : `Couldn't reach GitHub: ${e.message}` })

  async function contentHomePage(res, ctx, note, status = 200) {
    const state = contentState()
    let changes = [], problems = [], last = null, deploy = null
    if (state) {
      const base = C.normalize(JSON.parse(state.base)), draft = C.normalize(JSON.parse(state.draft))
      changes = C.changes(base, draft)
      problems = C.problems(draft, new Set([...JSON.parse(state.repo_photos), ...pendingPhotos()]))
      last = db.prepare('SELECT * FROM content_publishes ORDER BY id DESC LIMIT 1').get() || null
      if (last && gh && now() - last.at < 6 * 60 * MIN) {
        try {
          deploy = { run: await gh.deployOf(last.commit_sha) }
        } catch (e) {
          deploy = { error: "Couldn't read the site update's progress from GitHub." }
        }
      }
    }
    html(res, status, VC.contentHome({ ...ctx, counts: counts(ctx.user), configured: !!gh, state, changes, problems, canPublish: CAN.publishContent.includes(ctx.user.role), canAbout: CAN.about.includes(ctx.user.role), canOther: CAN.otherPages.includes(ctx.user.role), last, deploy, note }))
  }

  async function contentLoad(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    if (!gh) return redirect(res, '/content')
    const state = contentState()
    if (state && C.changes(C.normalize(JSON.parse(state.base)), C.normalize(JSON.parse(state.draft))).length && form.confirm !== 'yes') return redirect(res, '/content')
    let live
    try {
      live = await gh.load()
    } catch (e) {
      log.error(`Loading site content failed: ${e.message}`)
      return contentHomePage(res, ctx, ghNote(e), 502)
    }
    const text = JSON.stringify(live.content)
    db.prepare(`INSERT INTO content_state (id, base, base_sha, repo_photos, draft, loaded_at, updated_at, updated_by) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET base = excluded.base, base_sha = excluded.base_sha, repo_photos = excluded.repo_photos,
                draft = excluded.draft, loaded_at = excluded.loaded_at, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .run(text, live.blobSha, JSON.stringify(live.photos), text, now(), now(), ctx.user.id)
    db.prepare('DELETE FROM content_photos').run()
    audit(db, { user: ctx.user, action: 'content-loaded', ip: clientIp(req) })
    contentHomePage(res, ctx, { kind: 'ok', text: 'Loaded what is live on ioxet.com now.' })
  }

  async function contentPublish(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!gh || !state) return redirect(res, '/content')
    const base = C.normalize(JSON.parse(state.base)), draft = C.normalize(JSON.parse(state.draft))
    const changes = C.changes(base, draft)
    if (!changes.length) return contentHomePage(res, ctx, { kind: 'ok', text: 'Nothing to publish: the draft matches what is live.' })
    const pending = pendingPhotos()
    const problems = C.problems(draft, new Set([...JSON.parse(state.repo_photos), ...pending]))
    if (problems.length) return contentHomePage(res, ctx, { kind: 'bad', text: 'Not published. Fix the points listed below first.' }, 400)
    const used = new Set(C.usedPhotos(draft).filter((p) => pending.has(p)))
    const photos = [...used].map((name) => db.prepare('SELECT name, data FROM content_photos WHERE name = ?').get(name))
    const summary = changes.slice(0, 6).join('; ') + (changes.length > 6 ? `; and ${changes.length - 6} more` : '')
    let done
    try {
      done = await gh.publish({
        content: draft,
        baseBlobSha: state.base_sha,
        photos,
        message: `Site content: ${summary}\n\nPublished from admin.ioxet.com by ${ctx.user.username}.`,
      })
    } catch (e) {
      log.error(`Publishing site content failed: ${e.message}`)
      const text = e.status === 409
        ? 'Not published: the website\'s content was changed on GitHub since you started. Load the live content again below, then make your changes again.'
        : `Not published. ${ghNote(e).text}`
      return contentHomePage(res, ctx, { kind: 'bad', text }, 502)
    }
    const repoPhotos = [...new Set([...JSON.parse(state.repo_photos), ...used])]
    db.prepare('UPDATE content_state SET base = draft, base_sha = ?, repo_photos = ? WHERE id = 1').run(done.blobSha, JSON.stringify(repoPhotos))
    db.prepare('DELETE FROM content_photos').run()
    db.prepare('INSERT INTO content_publishes (at, user_id, username, commit_sha, summary) VALUES (?, ?, ?, ?, ?)').run(now(), ctx.user.id, ctx.user.username, done.commit, summary)
    audit(db, { user: ctx.user, action: 'content-published', detail: summary.slice(0, 200), ip: clientIp(req) })
    contentHomePage(res, ctx, { kind: 'ok', text: 'Published. ioxet.com updates in about 2 minutes.' })
  }

  async function sectionPost(req, res, ctx, key) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const { values, errors } = C.readSection(key, form)
    if (Object.keys(errors).length) {
      return html(res, 400, VC.sectionPage({ ...ctx, counts: counts(ctx.user), key, values, errors, note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }))
    }
    saveDraft({ ...C.normalize(JSON.parse(state.draft)), ...values }, ctx.user)
    contentHomePage(res, ctx, { kind: 'ok', text: `${C.SECTIONS[key].title}: draft saved.` })
  }

  // Company and locations, emails and phones, social media (company.mjs).
  async function companyPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, 128 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const count = Math.min(Math.max(parseInt(form.count, 10) || 0, 0), CO.MAX_LOCATIONS)
    const { values, shown, errors } = CO.readCompany(form, count)
    if (Object.keys(errors).length) {
      const page = { ...ctx, counts: counts(ctx.user), values, locations: shown, errors, note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }
      return html(res, 400, VC.companyPage(page))
    }
    const draft = C.normalize(JSON.parse(state.draft))
    const ids = new Set(values.locations.map((l) => l.id))
    const contacts = draft.contacts.map((x) => (x.at && !ids.has(x.at) ? { ...x, at: null } : x))
    saveDraft({ ...draft, ...values, contacts }, ctx.user)
    contentHomePage(res, ctx, { kind: 'ok', text: 'Company and locations: draft saved.' })
  }

  async function contactsPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, 64 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const rows = Math.min(Math.max(parseInt(form.rows, 10) || 0, 0), CO.MAX_CONTACTS + 3)
    const { list, errors } = CO.readContacts(form, rows, draft.locations.map((l) => l.id))
    if (Object.keys(errors).length) {
      return html(res, 400, VC.contactsPage({ ...ctx, counts: counts(ctx.user), list, locations: draft.locations, errors, note: { kind: 'bad', text: 'Not saved. Check the rows marked below.' } }))
    }
    saveDraft({ ...draft, contacts: list }, ctx.user)
    contentHomePage(res, ctx, { kind: 'ok', text: 'Emails and phones: draft saved.' })
  }

  async function socialsPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, 64 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const rows = Math.min(Math.max(parseInt(form.rows, 10) || 0, 0), CO.MAX_SOCIALS + 3)
    const { list, errors } = CO.readSocials(form, rows)
    if (Object.keys(errors).length) {
      return html(res, 400, VC.socialsPage({ ...ctx, counts: counts(ctx.user), list, errors, note: { kind: 'bad', text: 'Not saved. Check the links marked below.' } }))
    }
    saveDraft({ ...draft, socials: list }, ctx.user)
    contentHomePage(res, ctx, { kind: 'ok', text: 'Social media: draft saved.' })
  }

  async function useCasesPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, 64 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const { list, errors } = C.readUseCases(form)
    if (Object.keys(errors).length) {
      return html(res, 400, VC.useCasesPage({ ...ctx, counts: counts(ctx.user), list, errors, note: { kind: 'bad', text: 'Not saved. Check the use cases marked below.' } }))
    }
    saveDraft({ ...C.normalize(JSON.parse(state.draft)), useCases: list }, ctx.user)
    contentHomePage(res, ctx, { kind: 'ok', text: 'Use cases: draft saved.' })
  }

  async function memberPost(req, res, ctx, index) {
    checkOrigin(req)
    const { fields, files } = await C.readMultipart(req, 2 * 1024 * 1024, HttpError)
    checkCsrf(fields, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const team = draft.team || []
    if (index != null && !team[index]) return html(res, 404, V.notFoundPage())
    const old = index != null ? team[index] : {}
    const { member, errors } = C.readMember(fields, (draft.locations || []).map((l) => l.id))
    member.photo = fields.no_photo === '1' ? null : old.photo || null
    const file = files.photo
    let kind = null
    if (file) {
      kind = C.photoType(file.data)
      if (!kind) errors.photo = 'Use a WebP, JPEG or PNG picture.'
      else if (file.data.length > C.PHOTO_MAX) errors.photo = 'The picture is larger than 600 KB. Make it smaller and try again.'
    }
    if (Object.keys(errors).length) {
      return html(res, 400, VC.memberPage({ ...ctx, counts: counts(ctx.user), index, member: { ...member, photo: old.photo || null }, locations: draft.locations, errors, pending: pendingPhotos(), note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }))
    }
    if (file) {
      member.photo = `${C.slugName(member.name)}-${randomBytes(3).toString('hex')}.${kind.ext}`
      db.prepare('INSERT INTO content_photos (name, type, data, created_at, created_by) VALUES (?, ?, ?, ?, ?)').run(member.photo, kind.type, file.data, now(), ctx.user.id)
    }
    if (index == null) team.push(member)
    else team[index] = member
    saveDraft({ ...draft, team }, ctx.user)
    html(res, 200, VC.teamPage({ ...ctx, counts: counts(ctx.user), team, locations: draft.locations, pending: pendingPhotos(), note: { kind: 'ok', text: `${member.name}: draft saved.` } }))
  }

  // The About page (about.mjs): admins only. One form, with an optional picture each for mission and vision.
  async function aboutPost(req, res, ctx) {
    checkOrigin(req)
    const { fields, files } = await C.readMultipart(req, 3 * 1024 * 1024, HttpError)
    checkCsrf(fields, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const now0 = AB.aboutOf(draft)
    const images = {}
    const fileErrors = {}
    const uploads = {}
    for (const k of ['mission', 'vision']) {
      images[k] = fields[`${k}_no_image`] === '1' ? null : now0[k]?.image || null
      const file = files[`${k}_image`]
      if (!file) continue
      const kind = C.photoType(file.data)
      if (!kind) fileErrors[`${k}_image`] = 'Use a WebP, JPEG or PNG picture.'
      else if (file.data.length > AB.IMAGE_MAX) fileErrors[`${k}_image`] = 'The picture is larger than 1 MB. Make it smaller and try again.'
      else uploads[k] = { kind, data: file.data }
    }
    const { about, shown, errors } = AB.readAbout(fields, images)
    Object.assign(errors, fileErrors)
    if (Object.keys(errors).length) {
      // Show what was typed, with the pictures as they were before this form.
      const keep = { ...shown, mission: { ...shown.mission, image: now0.mission?.image || null }, vision: { ...shown.vision, image: now0.vision?.image || null } }
      return html(res, 400, VC.aboutPage({ ...ctx, counts: counts(ctx.user), about: keep, errors, pending: pendingPhotos(), note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }))
    }
    for (const [k, u] of Object.entries(uploads)) {
      const name = `about_${k}-${randomBytes(3).toString('hex')}.${u.kind.ext}`
      db.prepare('INSERT INTO content_photos (name, type, data, created_at, created_by) VALUES (?, ?, ?, ?, ?)').run(name, u.kind.type, u.data, now(), ctx.user.id)
      about[k].image = name
    }
    saveDraft({ ...draft, about }, ctx.user)
    contentHomePage(res, ctx, { kind: 'ok', text: 'About page: draft saved.' })
  }

  // ---------- Other pages: Terms, Privacy, FAQs ----------

  // Today's date in Nepal, for the "Last updated" line.
  const todayNepal = () => new Date(now() + (5 * 60 + 45) * MIN).toISOString().slice(0, 10)
  const otherHome = (res, ctx, note, status = 200) => {
    const state = contentState()
    const base = C.normalize(JSON.parse(state.base)), draft = C.normalize(JSON.parse(state.draft))
    html(res, status, VC.otherPagesPage({ ...ctx, counts: counts(ctx.user), draft, changes: OP.otherChanges(base, draft), configured: !!gh, note }))
  }

  async function legalPost(req, res, ctx, key) {
    checkOrigin(req)
    const form = await readForm(req, 160 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const { page, errors } = OP.readLegal(form, draft.pages?.[key] || null, todayNepal())
    if (Object.keys(errors).length) {
      return html(res, 400, VC.legalPage({ ...ctx, counts: counts(ctx.user), key, page, errors, note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }))
    }
    saveDraft({ ...draft, pages: { ...(draft.pages || {}), [key]: page } }, ctx.user)
    otherHome(res, ctx, { kind: 'ok', text: `${OP.LEGAL[key].label}: draft saved.` })
  }

  async function faqsPost(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, 200 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const rows = Math.min(Math.max(parseInt(form.rows, 10) || 0, 0), OP.MAX_FAQS + 5)
    const { faqs, shown, errors } = OP.readFaqs(form, rows)
    if (Object.keys(errors).length) {
      return html(res, 400, VC.faqsPage({ ...ctx, counts: counts(ctx.user), list: shown, errors, note: { kind: 'bad', text: 'Not saved. Check the rows marked below.' } }))
    }
    saveDraft({ ...draft, faqs }, ctx.user)
    otherHome(res, ctx, { kind: 'ok', text: 'FAQs: draft saved.' })
  }

  // Publishes the Other pages alone: the live content with only Terms, Privacy and FAQs taken
  // from the draft, so an editor never publishes someone's unfinished changes elsewhere.
  async function otherPublish(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!gh || !state) return redirect(res, '/content')
    const liveRaw = JSON.parse(state.base)
    const draft = C.normalize(JSON.parse(state.draft))
    const changes = OP.otherChanges(C.normalize(liveRaw), draft)
    if (!changes.length) return otherHome(res, ctx, { kind: 'ok', text: 'Nothing to publish: the Other pages match what is live.' })
    const next = OP.withOtherPages(liveRaw, draft)
    const summary = changes.map((c) => c.replace(/^Other pages: /, '')).join(', ')
    let done
    try {
      done = await gh.publish({
        content: next,
        baseBlobSha: state.base_sha,
        message: `Other pages: ${summary}\n\nPublished from admin.ioxet.com by ${ctx.user.username}.`,
      })
    } catch (e) {
      log.error(`Publishing other pages failed: ${e.message}`)
      const text = e.status === 409
        ? 'Not published: the website\'s content was changed on GitHub since you started. An admin can load the live content again on the Site content page.'
        : `Not published. ${ghNote(e).text}`
      return otherHome(res, ctx, { kind: 'bad', text }, 502)
    }
    db.prepare('UPDATE content_state SET base = ?, base_sha = ? WHERE id = 1').run(JSON.stringify(next), done.blobSha)
    db.prepare('INSERT INTO content_publishes (at, user_id, username, commit_sha, summary) VALUES (?, ?, ?, ?, ?)').run(now(), ctx.user.id, ctx.user.username, done.commit, `Other pages: ${summary}`)
    audit(db, { user: ctx.user, action: 'content-published', detail: `Other pages: ${summary}`.slice(0, 200), ip: clientIp(req) })
    otherHome(res, ctx, { kind: 'ok', text: 'Published. ioxet.com updates in about 2 minutes.' })
  }

  // ---------- Products and Services (offerings.mjs) ----------

  const offeringsList = (res, ctx, note, status = 200) => {
    const state = contentState()
    const base = C.normalize(JSON.parse(state.base)), draft = C.normalize(JSON.parse(state.draft))
    html(res, status, VC.offeringsPage({ ...ctx, counts: counts(ctx.user), list: OF.offeringsOf(draft), base: OF.offeringsOf(base), note }))
  }

  async function offeringPost(req, res, ctx, id) {
    checkOrigin(req)
    const form = await readForm(req, 96 * 1024)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const list = OF.offeringsOf(draft).slice()
    const i = id == null ? -1 : list.findIndex((o) => o.id === id)
    if (id != null && i < 0) return html(res, 404, V.notFoundPage())
    if (id == null && list.length >= OF.MAX_OFFERINGS) throw new HttpError(400, 'The list is full.')
    const before = i >= 0 ? list[i] : null
    const { item, errors } = OF.readOffering(form, list.filter((_, j) => j !== i), before, () => randomBytes(3).toString('hex'))
    if (Object.keys(errors).length) {
      return html(res, 400, VC.offeringPage({ ...ctx, counts: counts(ctx.user), item, isNew: id == null, errors, note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }))
    }
    if (i >= 0) list[i] = item
    else list.push(item)
    saveDraft({ ...draft, offerings: list }, ctx.user)
    offeringsList(res, ctx, { kind: 'ok', text: `${item.name}: draft saved.` })
  }

  async function offeringMove(req, res, ctx, id, how) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const list = OF.offeringsOf(draft).slice()
    const i = list.findIndex((o) => o.id === id)
    if (i < 0) return html(res, 404, V.notFoundPage())
    let note
    if (how === 'remove') {
      if (OF.isCore(list[i])) throw new HttpError(400, 'Amigaa and OneERP stay on the site.')
      const [gone] = list.splice(i, 1)
      note = `${gone.name} will be taken off the site when you publish.`
    } else {
      // Move past the next entry of the same kind, so products and services each keep their order.
      const step = how === 'up' ? -1 : 1
      let j = i + step
      while (j >= 0 && j < list.length && list[j].kind !== list[i].kind) j += step
      if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]
      note = 'Order changed.'
    }
    saveDraft({ ...draft, offerings: list }, ctx.user)
    offeringsList(res, ctx, { kind: 'ok', text: note })
  }

  async function teamMove(req, res, ctx, index, how) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    const team = draft.team || []
    if (!team[index]) return html(res, 404, V.notFoundPage())
    let note
    if (how === 'remove') {
      const [gone] = team.splice(index, 1)
      note = `${gone.name} will be taken off the About page when you publish.`
    } else {
      const to = how === 'up' ? index - 1 : index + 1
      if (to >= 0 && to < team.length) [team[index], team[to]] = [team[to], team[index]]
      note = 'Order changed.'
    }
    saveDraft({ ...draft, team }, ctx.user)
    html(res, 200, VC.teamPage({ ...ctx, counts: counts(ctx.user), team, locations: draft.locations, pending: pendingPhotos(), note: { kind: 'ok', text: note } }))
  }

  async function contentRoutes(req, res, ctx, path, method, allow) {
    allow('content')
    if (path === '/content') {
      if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
      return contentHomePage(res, ctx)
    }
    if (path === '/content/load' && method === 'POST') return contentLoad(req, res, ctx)
    if (path === '/content/publish' && method === 'POST') {
      allow('publishContent')
      return contentPublish(req, res, ctx)
    }
    let m = path.match(/^\/content\/photo\/([a-z0-9_-]+\.(?:webp|jpg|png))$/)
    if (m && method === 'GET') {
      const p = db.prepare('SELECT type, data FROM content_photos WHERE name = ?').get(m[1])
      if (!p) return html(res, 404, V.notFoundPage())
      return send(res, 200, Buffer.from(p.data), { 'Content-Type': p.type, 'Cache-Control': 'private, max-age=600' })
    }
    const state = contentState()
    if (!state) return redirect(res, '/content')
    const draft = C.normalize(JSON.parse(state.draft))
    if (path === '/content/company') {
      if (method === 'POST') return companyPost(req, res, ctx)
      const { generalName, description, founded, teamSize, hours } = draft
      return html(res, 200, VC.companyPage({ ...ctx, counts: counts(ctx.user), values: { generalName, description, founded, teamSize, hours }, locations: draft.locations }))
    }
    if (path === '/content/about') {
      allow('about')
      if (method === 'POST') return aboutPost(req, res, ctx)
      return html(res, 200, VC.aboutPage({ ...ctx, counts: counts(ctx.user), about: AB.aboutOf(draft), edited: !!draft.about, pending: pendingPhotos() }))
    }
    if (path.startsWith('/content/other')) {
      allow('otherPages')
      if (path === '/content/other' && method === 'GET') return otherHome(res, ctx)
      if (path === '/content/other/publish' && method === 'POST') return otherPublish(req, res, ctx)
      if (path === '/content/other/faqs') {
        if (method === 'POST') return faqsPost(req, res, ctx)
        return html(res, 200, VC.faqsPage({ ...ctx, counts: counts(ctx.user), list: OP.faqsOf(draft) }))
      }
      const lm = path.match(/^\/content\/other\/(terms|privacy)$/)
      if (lm) {
        if (method === 'POST') return legalPost(req, res, ctx, lm[1])
        return html(res, 200, VC.legalPage({ ...ctx, counts: counts(ctx.user), key: lm[1], page: OP.legalOf(draft, lm[1]), edited: !!draft.pages?.[lm[1]] }))
      }
      return html(res, 404, V.notFoundPage())
    }
    if (path === '/content/contacts') {
      if (method === 'POST') return contactsPost(req, res, ctx)
      return html(res, 200, VC.contactsPage({ ...ctx, counts: counts(ctx.user), list: draft.contacts, locations: draft.locations }))
    }
    if (path === '/content/social') {
      if (method === 'POST') return socialsPost(req, res, ctx)
      return html(res, 200, VC.socialsPage({ ...ctx, counts: counts(ctx.user), list: draft.socials }))
    }
    m = path.match(/^\/content\/(calculator)$/)
    if (m) {
      if (method === 'POST') return sectionPost(req, res, ctx, m[1])
      return html(res, 200, VC.sectionPage({ ...ctx, counts: counts(ctx.user), key: m[1], values: draft }))
    }
    // The old Amigaa and OneERP forms moved into Products and Services.
    m = path.match(/^\/content\/(amigaa|oneerp)$/)
    if (m && method === 'GET') return redirect(res, `/content/offerings/${m[1]}`)
    if (path === '/content/offerings' && method === 'GET') return offeringsList(res, ctx)
    if (path === '/content/offerings/new') {
      if (method === 'POST') return offeringPost(req, res, ctx, null)
      return html(res, 200, VC.offeringPage({ ...ctx, counts: counts(ctx.user), item: null, isNew: true }))
    }
    m = path.match(/^\/content\/offerings\/([a-z0-9-]{1,40})$/)
    if (m) {
      if (method === 'POST') return offeringPost(req, res, ctx, m[1])
      const item = OF.findOffering(draft, m[1])
      if (!item) return html(res, 404, V.notFoundPage())
      return html(res, 200, VC.offeringPage({ ...ctx, counts: counts(ctx.user), item, isNew: false }))
    }
    m = path.match(/^\/content\/offerings\/([a-z0-9-]{1,40})\/(up|down|remove)$/)
    if (m && method === 'POST') return offeringMove(req, res, ctx, m[1], m[2])
    if (path === '/content/use-cases') {
      if (method === 'POST') return useCasesPost(req, res, ctx)
      return html(res, 200, VC.useCasesPage({ ...ctx, counts: counts(ctx.user), list: draft.useCases || [] }))
    }
    if (path === '/content/team' && method === 'GET') {
      return html(res, 200, VC.teamPage({ ...ctx, counts: counts(ctx.user), team: draft.team || [], locations: draft.locations, pending: pendingPhotos() }))
    }
    if (path === '/content/team/new') {
      if (method === 'POST') {
        if ((draft.team || []).length >= C.MAX_TEAM) throw new HttpError(400, 'The team list is full.')
        return memberPost(req, res, ctx, null)
      }
      return html(res, 200, VC.memberPage({ ...ctx, counts: counts(ctx.user), index: null, member: null, locations: draft.locations, pending: pendingPhotos() }))
    }
    m = path.match(/^\/content\/team\/(\d{1,3})$/)
    if (m) {
      const i = Number(m[1])
      if (method === 'POST') return memberPost(req, res, ctx, i)
      const member = (draft.team || [])[i]
      if (!member) return html(res, 404, V.notFoundPage())
      return html(res, 200, VC.memberPage({ ...ctx, counts: counts(ctx.user), index: i, member, locations: draft.locations, pending: pendingPhotos() }))
    }
    m = path.match(/^\/content\/team\/(\d{1,3})\/(up|down|remove)$/)
    if (m && method === 'POST') return teamMove(req, res, ctx, Number(m[1]), m[2])
    return html(res, 404, V.notFoundPage())
  }

  // ---------- client pages (what visitors see on the pages address) ----------

  const PAGE_HEADERS = {
    'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'",
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  }
  const PLAIN_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  const unlockCookie = (page) => `${config.secureCookie ? '__Secure-' : ''}iox_p${page.id}`

  function servePage(res, page, cacheable, countView) {
    if (countView) db.prepare('UPDATE pages SET views = views + 1, last_viewed_at = ? WHERE id = ?').run(now(), page.id)
    html(res, 200, CP.assemble(page), { ...PAGE_HEADERS, 'Cache-Control': cacheable ? 'public, max-age=60' : 'private, no-store' })
  }

  // The code a visitor already unlocked this page with, if it still counts.
  function unlockedBy(req, page) {
    const token = CP.verify(pageSecret, 'u', parseCookies(req)[unlockCookie(page)], now())
    if (!token || token.pageId !== page.id) return null
    const code = db.prepare('SELECT * FROM page_codes WHERE id = ? AND page_id = ?').get(token.codeId, page.id)
    if (!code || code.revoked || (code.expires_at && code.expires_at <= now())) return null
    return code
  }

  async function pagesSite(req, res, url) {
    const method = req.method
    const p = url.pathname
    if (p === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', { 'Content-Type': 'text/plain' })
    if (p === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' })
    const missing = () => html(res, 404, VP.missingPage(), { 'Content-Security-Policy': PLAIN_CSP })
    const m = p.match(/^\/([a-z0-9-]{1,60})(\/?)$/i)
    if (!m || !['GET', 'HEAD', 'POST'].includes(method)) return missing()
    const slug = m[1].toLowerCase()
    if (!m[2] || m[1] !== slug) return redirect(res, `/${slug}/${url.search}`, { 'Cache-Control': 'no-store' })
    const page = db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug)
    if (!page) return missing()

    // An admin's preview link opens drafts and coded pages for a short while.
    const preview = CP.verify(pageSecret, 'p', url.searchParams.get('preview'), now())
    if (method !== 'POST' && preview && preview.pageId === page.id) return servePage(res, page, false, false)
    if (!page.published) return missing()
    if (!page.needs_code) return method === 'POST' ? missing() : servePage(res, page, true, true)

    const action = `/${slug}/`
    const ask = (status, error) => html(res, status, VP.unlockPage({ title: page.title, error, action }), { 'Content-Security-Policy': PLAIN_CSP })
    if (method !== 'POST') return unlockedBy(req, page) ? servePage(res, page, false, true) : ask(200)

    const origin = req.headers.origin
    const sameSite = !origin || origin === config.pagesOrigin || (origin === 'null' && req.headers['sec-fetch-site'] === 'same-origin')
    if (!sameSite) return ask(403, 'Open the page from its own address and try again.')
    const ip = clientIp(req)
    if (!limiter.hit(`unlock:${ip}`, 10, 15 * MIN)) return ask(429, 'Too many tries from here. Wait 15 minutes and try again.')
    let form
    try {
      form = await readForm(req, 2048)
    } catch {
      return ask(400, 'Type the code and try again.')
    }
    const code = db.prepare('SELECT * FROM page_codes WHERE page_id = ? AND code_hash = ?').get(page.id, CP.hashCode(pageSecret, form.code))
    if (!code || CP.codeState(code, now()) !== 'active') {
      return ask(401, code ? 'That code has ended. Ask the person who shared this page for a new one.' : "That code didn't work. Check it and try again.")
    }
    db.prepare('UPDATE page_codes SET uses = uses + 1 WHERE id = ?').run(code.id)
    db.prepare('INSERT INTO page_code_uses (code_id, at, ip, agent) VALUES (?, ?, ?, ?)').run(code.id, now(), ip, agentOf(req))
    const until = Math.min(now() + CP.UNLOCK_MS, code.expires_at || Infinity)
    const value = CP.sign(pageSecret, 'u', page.id, code.id, until)
    res.setHeader('Set-Cookie', `${unlockCookie(page)}=${value}; Path=/${slug}/; HttpOnly; SameSite=Lax${config.secureCookie ? '; Secure' : ''}; Max-Age=${Math.floor((until - now()) / 1000)}`)
    redirect(res, action, { 'Cache-Control': 'no-store' })
  }

  // ---------- static files ----------

  // ---------- Posts (posts.mjs) ----------

  const postRow = (id) => db.prepare('SELECT * FROM posts WHERE id = ?').get(id) || null
  const canEditPost = (user, row) => CAN.publishPosts.includes(user.role) || row.author_id === user.id
  const postImages = (id) => db.prepare('SELECT name, type, width, height, in_repo FROM post_images WHERE post_id = ?').all(id)
  const offeringsForPosts = () => {
    const state = contentState()
    return state ? OF.offeringsOf(C.normalize(JSON.parse(state.base))) : OF.offeringsOf({})
  }
  const authorsList = () => db.prepare(`SELECT DISTINCT u.id, COALESCE(NULLIF(u.name, ''), u.username) AS name FROM posts p JOIN users u ON u.id = p.author_id ORDER BY name`).all()

  function postsList(res, ctx, url, note, status = 200) {
    const q = url ? url.searchParams : new URLSearchParams()
    const f = {
      category: P.CATEGORY_KEYS.includes(q.get('category')) ? q.get('category') : '',
      status: Object.keys(P.STATUS_NAMES).includes(q.get('status')) ? q.get('status') : '',
      author: /^\d{1,9}$/.test(q.get('author') || '') ? q.get('author') : '',
      sort: ['updated', 'published', 'title', 'category'].includes(q.get('sort')) ? q.get('sort') : 'updated',
      q: String(q.get('q') || '').trim().slice(0, 80),
    }
    let rows = db.prepare(`SELECT p.*, COALESCE(NULLIF(u.name, ''), u.username) AS author_user FROM posts p LEFT JOIN users u ON u.id = p.author_id`).all()
      .map((r) => ({ ...r, state: P.statusOf(r) }))
    if (f.category) rows = rows.filter((r) => r.category === f.category)
    if (f.status) rows = rows.filter((r) => r.state === f.status)
    if (f.author) rows = rows.filter((r) => String(r.author_id) === f.author)
    if (f.q) rows = rows.filter((r) => r.title.toLowerCase().includes(f.q.toLowerCase()))
    const by = {
      updated: (a, b) => b.updated_at - a.updated_at,
      published: (a, b) => (b.published_at || 0) - (a.published_at || 0) || b.updated_at - a.updated_at,
      title: (a, b) => a.title.localeCompare(b.title),
      category: (a, b) => P.CATEGORY_KEYS.indexOf(a.category) - P.CATEGORY_KEYS.indexOf(b.category) || b.updated_at - a.updated_at,
    }[f.sort]
    rows.sort(by)
    const total = db.prepare('SELECT COUNT(*) n FROM posts').get().n
    html(res, status, VPo.postsPage({ ...ctx, counts: counts(ctx.user), rows, filters: f, authors: authorsList(), total, canPublish: CAN.publishPosts.includes(ctx.user.role), configured: !!gh, note }))
  }

  function editorPage(res, ctx, row, extra = {}, status = 200) {
    const images = postImages(row.id)
    html(res, status, VPo.postEditor({
      ...ctx,
      counts: counts(ctx.user),
      post: row,
      state: P.statusOf(row),
      images,
      offerings: offeringsForPosts(),
      canPublish: CAN.publishPosts.includes(ctx.user.role),
      configured: !!gh,
      ...extra,
    }), { 'Content-Security-Policy': EDITOR_CSP })
  }

  async function postNew(req, res, ctx) {
    checkOrigin(req)
    const form = await readForm(req, 8 * 1024)
    checkCsrf(form, ctx.session)
    const others = db.prepare('SELECT id, slug FROM posts').all()
    const { post, errors } = P.readPostFields({ ...form, slug: '' }, { others })
    if (errors.title || errors.category) {
      return html(res, 400, VPo.newPostPage({ ...ctx, counts: counts(ctx.user), values: form, errors, note: { kind: 'bad', text: 'Not started. Check the fields marked below.' } }))
    }
    // A new post's address is made from its title; a number is added if another post has it.
    let slug = post.slug, n = 2
    while (others.some((o) => o.slug === slug)) slug = `${post.slug.slice(0, 64)}-${n++}`
    const t = now()
    const { lastInsertRowid: id } = db.prepare(`INSERT INTO posts (slug, category, title, author_id, author_name, created_at, updated_at, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(slug, post.category, post.title, ctx.user.id, ctx.user.name || ctx.user.username, t, t, ctx.user.id)
    audit(db, { user: ctx.user, action: 'post-created', detail: post.title.slice(0, 120), ip: clientIp(req) })
    redirect(res, `/posts/${id}?n=new`)
  }

  async function postImageUpload(req, res, ctx, row) {
    checkOrigin(req)
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'Content-Type': 'application/json; charset=utf-8' })
    let parts
    try {
      parts = await C.readMultipart(req, P.IMAGE_MAX + 64 * 1024, HttpError)
    } catch (e) {
      return json(e.status === 413 ? 413 : 400, { error: e.status === 413 ? 'The picture is larger than 900 KB. Make it smaller and try again.' : "The picture couldn't be read." })
    }
    if (!same(parts.fields.csrf, ctx.session.csrf)) return json(403, { error: 'This page expired. Save your text somewhere, reload the page and try again.' })
    if (!canEditPost(ctx.user, row)) return json(403, { error: "You can't change this post." })
    const file = parts.files.image
    const kind = file && C.photoType(file.data)
    if (!kind) return json(400, { error: 'Use a WebP, JPEG or PNG picture.' })
    if (file.data.length > P.IMAGE_MAX) return json(413, { error: 'The picture is larger than 900 KB. Make it smaller and try again.' })
    if (db.prepare('SELECT COUNT(*) n FROM post_images WHERE post_id = ?').get(row.id).n >= 40) return json(400, { error: 'This post has 40 pictures already.' })
    const size = P.imageSize(file.data)
    const name = `${(row.slug || 'post').slice(0, 40).replace(/-+$/, '')}-${randomBytes(3).toString('hex')}.${kind.ext}`
    db.prepare('INSERT INTO post_images (name, post_id, type, data, width, height, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(name, row.id, kind.type, file.data, size?.[0] ?? null, size?.[1] ?? null, now(), ctx.user.id)
    json(200, { name, url: `/posts/image/${name}`, width: size?.[0] ?? null, height: size?.[1] ?? null })
  }

  // Copies the post as it is now into content/posts.json on GitHub, with any pictures not there yet.
  async function publishPost(row, user) {
    const images = db.prepare('SELECT name, data, width, height, in_repo FROM post_images WHERE post_id = ?').all(row.id)
    const sizes = Object.fromEntries(images.filter((i) => i.width && i.height).map((i) => [i.name, [i.width, i.height]]))
    const before = row.live ? JSON.parse(row.live) : null
    const today = todayNepal()
    const shape = P.liveShape(row, { author: row.author_name, sizes, published: before?.published || today, updated: today })
    const used = new Set([...P.imagesOf(shape.body), ...(shape.cover ? [shape.cover] : [])])
    const fresh = images.filter((i) => used.has(i.name) && !i.in_repo)
    const done = await gh.updateJson({
      path: P.POSTS_PATH,
      update: (cur) => P.withPost(cur, row.id, shape),
      files: fresh.map((i) => ({ path: `${P.POST_IMAGE_DIR}/${i.name}`, data: i.data })),
      message: `${before ? 'Post updated' : 'New post'}: ${shape.title}\n\nPublished from admin.ioxet.com by ${user.username}.`,
    })
    for (const i of fresh) db.prepare('UPDATE post_images SET in_repo = 1 WHERE name = ?').run(i.name)
    db.prepare("UPDATE posts SET live = ?, published_at = COALESCE(published_at, ?), status = 'draft' WHERE id = ?").run(JSON.stringify(shape), now(), row.id)
    db.prepare('INSERT INTO content_publishes (at, user_id, username, commit_sha, summary) VALUES (?, ?, ?, ?, ?)').run(now(), user.id, user.username, done.commit, `Post: ${shape.title}`.slice(0, 300))
    return done
  }

  async function postSave(req, res, ctx, row) {
    checkOrigin(req)
    const { fields, files } = await C.readMultipart(req, P.IMAGE_MAX + 1024 * 1024, HttpError)
    checkCsrf(fields, ctx.session)
    if (!canEditPost(ctx.user, row)) throw new HttpError(403, "You can't change this post.")
    const action = ['save', 'review', 'publish'].includes(fields.action) ? fields.action : 'save'
    if (action === 'publish' && !CAN.publishPosts.includes(ctx.user.role)) throw new HttpError(403, 'Only admins and editors publish posts.')
    const others = db.prepare('SELECT id, slug FROM posts WHERE id != ?').all(row.id)
    const offerings = offeringsForPosts()
    const { post, errors } = P.readPostFields(fields, { others, offerings })
    const names = new Set(db.prepare('SELECT name FROM post_images WHERE post_id = ?').all(row.id).map((r) => r.name))
    const { doc, notes, errors: docErrors } = P.readDoc(fields.body, names)
    if (docErrors.length) errors.body = docErrors.join(' ')
    const authorName = String(fields.author_name || '').replace(/\s+/g, ' ').trim().slice(0, 80) || row.author_name
    let cover = fields.no_cover === '1' ? null : row.cover
    const file = files.cover
    let kind = null
    if (file) {
      kind = C.photoType(file.data)
      if (!kind) errors.cover = 'Use a WebP, JPEG or PNG picture.'
      else if (file.data.length > P.IMAGE_MAX) errors.cover = 'The picture is larger than 900 KB. Make it smaller and try again.'
    }
    const next = { ...row, ...post, author_name: authorName, body: JSON.stringify(doc), cover }
    if (action === 'publish' && !doc.length) errors.body = 'Write the text before publishing.'
    if (Object.keys(errors).length) {
      return editorPage(res, ctx, next, { errors, note: { kind: 'bad', text: 'Not saved. Check the fields marked below.' } }, 400)
    }
    if (file) {
      const size = P.imageSize(file.data)
      cover = `${post.slug.slice(0, 40).replace(/-+$/, '')}-cover-${randomBytes(3).toString('hex')}.${kind.ext}`
      db.prepare('INSERT INTO post_images (name, post_id, type, data, width, height, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(cover, row.id, kind.type, file.data, size?.[0] ?? null, size?.[1] ?? null, now(), ctx.user.id)
      next.cover = cover
    }
    const status = action === 'review' ? 'review' : row.status
    db.prepare(`UPDATE posts SET slug = ?, category = ?, title = ?, summary = ?, body = ?, cover = ?, cover_alt = ?, related = ?, seo_title = ?, seo_description = ?,
      author_name = ?, status = ?, updated_at = ?, updated_by = ? WHERE id = ?`)
      .run(next.slug, next.category, next.title, next.summary, next.body, next.cover, next.cover_alt, next.related, next.seo_title, next.seo_description,
        next.author_name, status, now(), ctx.user.id, row.id)
    audit(db, { user: ctx.user, action: action === 'review' ? 'post-review' : 'post-saved', detail: next.title.slice(0, 120), ip: clientIp(req) })
    const leftOut = notes.length ? ` ${notes.join(' ')}` : ''
    if (action !== 'publish') {
      const text = action === 'review' ? 'Saved and marked ready for review. An admin or editor can publish it.' : 'Draft saved.'
      return editorPage(res, ctx, postRow(row.id), { note: { kind: notes.length ? 'warn' : 'ok', text: text + leftOut } })
    }
    if (!gh) return editorPage(res, ctx, postRow(row.id), { note: { kind: 'bad', text: 'Draft saved, but not published: the admin has no GitHub key yet.' } })
    try {
      await publishPost(postRow(row.id), ctx.user)
    } catch (e) {
      log.error(`Publishing post ${row.id} failed: ${e.message}`)
      return editorPage(res, ctx, postRow(row.id), { note: ghNote(e) }, 502)
    }
    audit(db, { user: ctx.user, action: 'post-published', detail: next.title.slice(0, 120), ip: clientIp(req) })
    editorPage(res, ctx, postRow(row.id), { note: { kind: 'ok', text: `Saved and published. ioxet.com updates in about 2 minutes.${leftOut}` } })
  }

  async function postUnpublish(req, res, ctx, row) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    if (!row.live) return editorPage(res, ctx, row, { note: { kind: 'ok', text: 'This post is not on the site.' } })
    if (!gh) return editorPage(res, ctx, row, { note: { kind: 'bad', text: 'Not changed: the admin has no GitHub key yet.' } })
    let done
    try {
      done = await gh.updateJson({
        path: P.POSTS_PATH,
        update: (cur) => P.withPost(cur, row.id, null),
        message: `Post taken off the site: ${row.title}\n\nFrom admin.ioxet.com by ${ctx.user.username}.`,
      })
    } catch (e) {
      log.error(`Unpublishing post ${row.id} failed: ${e.message}`)
      return editorPage(res, ctx, row, { note: ghNote(e) }, 502)
    }
    db.prepare('UPDATE posts SET live = NULL, published_at = NULL WHERE id = ?').run(row.id)
    db.prepare('INSERT INTO content_publishes (at, user_id, username, commit_sha, summary) VALUES (?, ?, ?, ?, ?)').run(now(), ctx.user.id, ctx.user.username, done.commit, `Post taken off: ${row.title}`.slice(0, 300))
    audit(db, { user: ctx.user, action: 'post-unpublished', detail: row.title.slice(0, 120), ip: clientIp(req) })
    editorPage(res, ctx, postRow(row.id), { note: { kind: 'ok', text: 'Taken off the site. ioxet.com updates in about 2 minutes. The draft is kept here.' } })
  }

  async function postDelete(req, res, ctx, row) {
    checkOrigin(req)
    const form = await readForm(req)
    checkCsrf(form, ctx.session)
    if (row.live) return editorPage(res, ctx, row, { note: { kind: 'bad', text: 'This post is on the site. Take it off the site first, then delete it.' } }, 400)
    if (form.confirm !== 'yes') return editorPage(res, ctx, row, { note: { kind: 'bad', text: 'Not deleted. Tick the box to confirm.' } }, 400)
    db.prepare('DELETE FROM posts WHERE id = ?').run(row.id)
    audit(db, { user: ctx.user, action: 'post-deleted', detail: row.title.slice(0, 120), ip: clientIp(req) })
    postsList(res, ctx, null, { kind: 'ok', text: `Deleted "${row.title}".` })
  }

  async function postRoutes(req, res, ctx, path, method, url, allow) {
    allow('posts')
    if (path === '/posts') {
      if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
      return postsList(res, ctx, url)
    }
    if (path === '/posts/new') {
      if (method === 'POST') return postNew(req, res, ctx)
      return html(res, 200, VPo.newPostPage({ ...ctx, counts: counts(ctx.user), values: { category: P.CATEGORY_KEYS.includes(url.searchParams.get('category')) ? url.searchParams.get('category') : '' } }))
    }
    let m = path.match(/^\/posts\/image\/([a-z0-9-]+\.(?:webp|jpg|png))$/)
    if (m && method === 'GET') {
      const p = db.prepare('SELECT type, data FROM post_images WHERE name = ?').get(m[1])
      if (!p) return html(res, 404, V.notFoundPage())
      return send(res, 200, Buffer.from(p.data), { 'Content-Type': p.type, 'Cache-Control': 'private, max-age=3600' })
    }
    m = path.match(/^\/posts\/(\d{1,9})(?:\/(images|unpublish|delete))?$/)
    if (!m) return html(res, 404, V.notFoundPage())
    const row = postRow(Number(m[1]))
    if (!row) return html(res, 404, V.notFoundPage())
    if (!m[2]) {
      if (method === 'POST') return postSave(req, res, ctx, row)
      const fresh = url.searchParams.get('n') === 'new'
      return editorPage(res, ctx, row, {
        readOnly: !canEditPost(ctx.user, row),
        note: fresh ? { kind: 'ok', text: 'Started. Write the text below and save it as often as you like.' } : null,
      })
    }
    if (method !== 'POST') throw new HttpError(405, 'Method not allowed')
    if (m[2] === 'images') return postImageUpload(req, res, ctx, row)
    if (m[2] === 'unpublish') {
      allow('publishPosts')
      return postUnpublish(req, res, ctx, row)
    }
    if (!canEditPost(ctx.user, row)) throw new HttpError(403, "You can't change this post.")
    return postDelete(req, res, ctx, row)
  }

  async function staticFile(res, name) {
    if (!/^(?:fonts\/)?[a-z0-9.-]+\.(css|svg|woff2|js)$/.test(name)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' })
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
      // The pages address only ever serves client pages, never the admin.
      const host = String(req.headers.host || '').toLowerCase()
      if (host === pagesHost) return await pagesSite(req, res, url)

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

      if (path === '/content' || path.startsWith('/content/')) return await contentRoutes(req, res, ctx, path, method, allow)
      if (path === '/posts' || path.startsWith('/posts/')) return await postRoutes(req, res, ctx, path, method, url, allow)

      if (path === '/pages') {
        allow('pages')
        if (method === 'POST') return await pagesPost(req, res, ctx)
        return pagesList(res, ctx)
      }
      if (path === '/pages/new' && method === 'GET') {
        allow('pages')
        return html(res, 200, VP.newPagePage({ user, session, counts: counts(user), origin: config.pagesOrigin }))
      }
      if (path === '/pages/import' && method === 'POST') {
        allow('importPages')
        return await importPost(req, res, ctx)
      }
      m = path.match(/^\/pages\/(\d{1,9})$/)
      if (m) {
        allow('pages')
        const id = Number(m[1])
        if (method === 'POST') return await pagePost(req, res, ctx, id)
        const page = pageById(id)
        if (!page) return html(res, 404, V.notFoundPage())
        return pageDetail(res, ctx, page)
      }
      m = path.match(/^\/pages\/(\d{1,9})\/codes$/)
      if (m && method === 'POST') {
        allow('pages')
        return await codesPost(req, res, ctx, Number(m[1]))
      }
      m = path.match(/^\/pages\/(\d{1,9})\/codes\/(\d{1,9})\/revoke$/)
      if (m && method === 'POST') {
        allow('pages')
        return await codeRevokePost(req, res, ctx, Number(m[1]), Number(m[2]))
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
