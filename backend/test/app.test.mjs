import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { codeAt, stepNow } from '../lib/totp.mjs'

const ADMIN = 'http://admin.test'
let server, base, db, clock, sent

before(async () => {
  db = openDb(':memory:')
  clock = Date.now()
  sent = []
  const config = {
    ...readConfig({}),
    adminOrigin: ADMIN,
    siteUrl: 'https://ioxet.com',
    secureCookie: false,
    smtp: { host: 'smtp.test', port: 465 },
    notifyFrom: 'site@ioxet.com',
  }
  const app = createApp({ db, config, now: () => clock, mail: async (cfg, msg) => sent.push(msg), log: { error() {} } })
  server = http.createServer(app)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
  db.prepare('INSERT INTO users (username, name, role, pw_hash, must_change_pw, created_at) VALUES (?, ?, ?, ?, 1, ?)')
    .run('ramesh', 'Ramesh Test', 'admin', await hashPassword('temporary-pass-1'), clock)
})
after(() => server.close())

// A tiny browser: keeps one cookie, sends forms with the admin's Origin, never follows redirects.
function browser() {
  let cookie = ''
  const go = async (path, { form, origin = ADMIN, headers = {} } = {}) => {
    const res = await fetch(base + path, {
      method: form ? 'POST' : 'GET',
      redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded', origin } : {}),
        ...headers,
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    const text = await res.text()
    return { status: res.status, location: res.headers.get('location'), text, headers: res.headers }
  }
  const csrf = (text) => text.match(/name="csrf" value="([^"]+)"/)?.[1]
  return { go, csrf, get cookie() { return cookie } }
}

const code = (secret, offset = 0) => codeAt(secret, stepNow(clock) + offset)

test('signing in the first time forces a new password and an authenticator', async () => {
  const b = browser()
  let r = await b.go('/')
  assert.equal(r.status, 303)
  assert.equal(r.location, '/login')

  r = await b.go('/login', { form: { username: 'ramesh', password: 'wrong-password' } })
  assert.equal(r.status, 401)
  assert.match(r.text, /don&#39;t match/)

  r = await b.go('/login', { form: { username: 'Ramesh', password: 'temporary-pass-1' } })
  assert.equal(r.status, 303)
  assert.equal(r.location, '/account/password')
  assert.match(b.cookie, /^ioxet_admin=/)

  r = await b.go('/messages')
  assert.equal(r.location, '/account/password', 'other pages wait until the password is changed')

  r = await b.go('/account/password')
  const token = b.csrf(r.text)
  assert.ok(token)
  r = await b.go('/account/password', { form: { csrf: token, current: 'temporary-pass-1', password: 'short', again: 'short' } })
  assert.equal(r.status, 400)
  r = await b.go('/account/password', { form: { csrf: token, current: 'temporary-pass-1', password: 'a long new password 7', again: 'a long new password 7' } })
  assert.equal(r.location, '/account/authenticator')

  r = await b.go('/')
  assert.equal(r.location, '/account/authenticator', 'then the authenticator')
  r = await b.go('/account/authenticator')
  assert.match(r.text, /otpauth:\/\/totp\//)
  const secret = db.prepare('SELECT totp_secret FROM users WHERE username = ?').get('ramesh').totp_secret
  r = await b.go('/account/authenticator', { form: { csrf: b.csrf(r.text), code: '000000' } })
  assert.equal(r.status, 400)
  r = await b.go('/account/authenticator', { form: { csrf: b.csrf(r.text), code: code(secret) } })
  assert.equal(r.location, '/?welcome=1')

  r = await b.go('/')
  assert.equal(r.status, 200)
  assert.match(r.text, /Hello, Ramesh/)
  assert.equal(r.headers.get('cache-control'), 'no-store, no-transform')
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/)
  // The stylesheet address changes with its contents, and that address still serves it.
  const css = r.text.match(/href="(\/static\/admin\.css\?v=[0-9a-f]{10})"/)
  assert.ok(css, 'stylesheet link carries a version')
  r = await b.go(css[1])
  assert.equal(r.status, 200)
  assert.match(r.text, /\.tiles/)
})

test('later sign-ins need the code, and a code works only once', async () => {
  const secret = db.prepare('SELECT totp_secret FROM users WHERE username = ?').get('ramesh').totp_secret
  clock += 120000 // two minutes later, so the setup code is no longer current
  const b = browser()
  let r = await b.go('/login', { form: { username: 'ramesh', password: 'a long new password 7' } })
  assert.equal(r.location, '/login/code')
  r = await b.go('/')
  assert.equal(r.location, '/login', 'a password alone is not a sign-in')
  r = await b.go('/login/code', { form: { code: code(secret) } })
  assert.equal(r.location, '/')
  r = await b.go('/')
  assert.equal(r.status, 200)

  const b2 = browser()
  await b2.go('/login', { form: { username: 'ramesh', password: 'a long new password 7' } })
  r = await b2.go('/login/code', { form: { code: code(secret) } })
  assert.equal(r.status, 401, 'the same code cannot be used twice')
})

test('five wrong passwords lock the account for 15 minutes', async () => {
  const b = browser()
  for (let i = 0; i < 5; i++) await b.go('/login', { form: { username: 'ramesh', password: 'nope nope nope' } })
  let r = await b.go('/login', { form: { username: 'ramesh', password: 'a long new password 7' } })
  assert.equal(r.status, 429)
  assert.match(r.text, /locked/)
  clock += 16 * 60 * 1000
  r = await b.go('/login', { form: { username: 'ramesh', password: 'a long new password 7' } })
  assert.equal(r.location, '/login/code')
})

async function signedIn() {
  clock += 60000
  const secret = db.prepare('SELECT totp_secret FROM users WHERE username = ?').get('ramesh').totp_secret
  const b = browser()
  await b.go('/login', { form: { username: 'ramesh', password: 'a long new password 7' } })
  const r = await b.go('/login/code', { form: { code: code(secret) } })
  assert.equal(r.location, '/')
  return b
}

test('the contact form saves a message, emails a notice and sends people to the thanks page', async () => {
  const post = (form, origin = 'https://ioxet.com') =>
    fetch(base + '/api/contact', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin, 'x-real-ip': '203.0.113.9' },
      body: new URLSearchParams(form).toString(),
    })
  let r = await post({ name: 'Sita Sharma', email: 'Sita@Example.com', company: 'Himal Traders', topic: 'Amigaa demo', reply_by: 'WhatsApp', message: 'We would like a demo for our support team.', website: '' })
  assert.equal(r.status, 303)
  assert.equal(r.headers.get('location'), 'https://ioxet.com/contact/thanks/')
  const m = db.prepare('SELECT * FROM messages ORDER BY id DESC').get()
  assert.equal(m.email, 'sita@example.com')
  assert.equal(m.topic, 'Amigaa demo')
  await new Promise((res) => setTimeout(res, 20))
  assert.equal(sent.length, 1)
  assert.equal(sent[0].replyTo, 'sita@example.com')
  assert.match(sent[0].text, /We would like a demo/)

  r = await post({ name: 'Bot', email: 'bot@example.com', message: 'Buy now', website: 'http://spam.example' })
  assert.equal(r.headers.get('location'), 'https://ioxet.com/contact/thanks/', 'bots see the same page')
  assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get().n, 1, 'but nothing is kept')

  r = await post({ name: 'X', email: 'not-an-email', message: '' })
  assert.equal(r.headers.get('location'), 'https://ioxet.com/contact/problem/')

  r = await post({ name: 'Elsewhere', email: 'a@b.co', message: 'hello there' }, 'https://evil.example')
  assert.equal(r.headers.get('location'), 'https://ioxet.com/contact/problem/')

  for (let i = 0; i < 4; i++) await post({ name: 'Repeat Sender', email: 'r@example.com', message: 'hello again' })
  r = await post({ name: 'Repeat Sender', email: 'r@example.com', message: 'hello again' })
  assert.equal(r.headers.get('location'), 'https://ioxet.com/contact/busy/', 'one address can send 5 an hour')
})

test('messages can be read, marked handled and deleted', async () => {
  const b = await signedIn()
  let r = await b.go('/messages')
  assert.equal(r.status, 200)
  assert.match(r.text, /Sita Sharma/)
  const id = db.prepare("SELECT id FROM messages WHERE name = 'Sita Sharma'").get().id
  r = await b.go(`/messages/${id}`)
  assert.match(r.text, /Himal Traders/)
  const token = b.csrf(r.text)

  r = await b.go(`/messages/${id}/status`, { form: { csrf: 'wrong', status: 'handled' } })
  assert.equal(r.status, 403, 'a form without the right token is refused')
  r = await b.go(`/messages/${id}/status`, { form: { csrf: token, status: 'handled' }, origin: 'https://evil.example' })
  assert.equal(r.status, 403, 'a form from another site is refused')
  r = await b.go(`/messages/${id}/status`, { form: { csrf: token, status: 'handled' }, origin: 'null', headers: { 'sec-fetch-site': 'cross-site' } })
  assert.equal(r.status, 403, 'a null origin from another site is refused')
  r = await b.go(`/messages/${id}/status`, { form: { csrf: token, status: 'handled' } })
  assert.equal(r.status, 303)
  assert.equal(db.prepare('SELECT status FROM messages WHERE id = ?').get(id).status, 'handled')

  r = await b.go(`/messages/${id}/delete`, { form: { csrf: token } })
  assert.ok(db.prepare('SELECT 1 FROM messages WHERE id = ?').get(id), 'delete needs the confirm box')
  r = await b.go(`/messages/${id}/delete`, { form: { csrf: token, confirm: 'yes' } })
  assert.equal(db.prepare('SELECT 1 FROM messages WHERE id = ?').get(id), undefined)
})

test('an admin adds an editor, who cannot open admin-only pages', async () => {
  const b = await signedIn()
  let r = await b.go('/users/new')
  r = await b.go('/users', { form: { csrf: b.csrf(r.text), name: 'Asha Editor', username: 'asha', email: 'asha@ioxet.com', role: 'editor' } })
  assert.equal(r.status, 200)
  const temp = r.text.match(/<p class="secret">([^<]+)<\/p>/)[1]
  assert.match(temp, /^[\w-]{17}$/)

  const e = browser()
  r = await e.go('/login', { form: { username: 'asha', password: temp } })
  assert.equal(r.location, '/account/password')
  r = await e.go('/account/password')
  r = await e.go('/account/password', { form: { csrf: e.csrf(r.text), current: temp, password: 'editor password 123', again: 'editor password 123' } })
  r = await e.go('/account/authenticator')
  const secret = db.prepare("SELECT totp_secret FROM users WHERE username = 'asha'").get().totp_secret
  r = await e.go('/account/authenticator', { form: { csrf: e.csrf(r.text), code: code(secret) } })
  r = await e.go('/messages')
  assert.equal(r.status, 200)
  r = await e.go('/users')
  assert.equal(r.status, 403)
  r = await e.go('/activity')
  assert.equal(r.status, 403)

  // Turning the editor off signs them out at once.
  const asha = db.prepare("SELECT id FROM users WHERE username = 'asha'").get().id
  r = await b.go(`/users/${asha}`)
  r = await b.go(`/users/${asha}`, { form: { csrf: b.csrf(r.text), action: 'disable' } })
  assert.match(r.text, /turned off/i)
  r = await e.go('/messages')
  assert.equal(r.location, '/login')
})

test('the last admin cannot be removed, and the sign-in log records what happened', async () => {
  const b = await signedIn()
  const me = db.prepare("SELECT id FROM users WHERE username = 'ramesh'").get().id
  let r = await b.go(`/users/${me}`)
  r = await b.go(`/users/${me}`, { form: { csrf: b.csrf(r.text), action: 'disable' } })
  assert.equal(r.status, 403)
  r = await b.go('/activity')
  assert.match(r.text, /Locked for 15 minutes/)
  assert.match(r.text, /Turned off sign-in/)
  assert.doesNotMatch(r.text, /temporary-pass|password 7/, 'no passwords in the log')
})

test('signing out ends the session', async () => {
  const b = await signedIn()
  let r = await b.go('/')
  r = await b.go('/logout', { form: { csrf: b.csrf(r.text) } })
  assert.equal(r.location, '/login')
  r = await b.go('/')
  assert.equal(r.location, '/login')
})

test('a same-site form whose browser sends "Origin: null" still works', async () => {
  const b = browser()
  const r = await b.go('/login', { form: { username: 'nobody', password: 'not-a-real-password' }, origin: 'null', headers: { 'sec-fetch-site': 'same-origin' } })
  assert.equal(r.status, 401, 'it reaches the password check instead of being refused')
})
