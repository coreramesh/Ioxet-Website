// Saves the admin's pages, filled with sample data, as plain HTML files that can be looked at
// without a server (for the preview). It runs the real app on a throwaway database and signs in
// the same way a person would, so the pages are exactly what the admin shows.
//   node --disable-warning=ExperimentalWarning scripts/snapshot.mjs <output folder>
import http from 'node:http'
import { mkdtemp, mkdir, writeFile, cp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { newSecret, codeAt, stepNow } from '../lib/totp.mjs'

const out = process.argv[2]
if (!out) {
  console.error('Usage: node scripts/snapshot.mjs <output folder>')
  process.exit(1)
}
const HERE = dirname(fileURLToPath(import.meta.url))
const work = await mkdtemp(join(tmpdir(), 'ioxet-admin-snap-'))
const db = openDb(join(work, 'snap.db'))

let clock = Date.now()
const config = { ...readConfig({}), secureCookie: false, smtp: null }
const server = http.createServer(createApp({ db, config, now: () => clock, log: { error() {} } }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`
const ADMIN = config.adminOrigin

// Sample people. The secret is made up here and thrown away with the database.
const secret = newSecret()
const add = async (username, name, role, extra = {}) =>
  db.prepare(`INSERT INTO users (username, name, email, role, pw_hash, must_change_pw, totp_secret, totp_enabled, created_at, last_login_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(username, name, extra.email || '', role, await hashPassword('sample-password-1'), extra.mustChange ? 1 : 0,
      extra.totp ? secret : null, extra.totp ? 1 : 0, clock - 86400000 * 3, extra.lastLogin || null)
await add('ramesh', 'Ramesh', 'admin', { totp: true })
await add('editor.sample', 'Sample Editor', 'editor', { totp: true, lastLogin: clock - 3600000 * 5 })
await add('hr.sample', 'Sample HR', 'hr', { mustChange: true })

function browser() {
  let cookie = ''
  const go = async (path, { form, origin = ADMIN } = {}) => {
    const res = await fetch(base + path, {
      method: form ? 'POST' : 'GET',
      redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded', origin } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    return { status: res.status, location: res.headers.get('location'), text: await res.text() }
  }
  const csrf = (text) => text.match(/name="csrf" value="([^"]+)"/)?.[1]
  return { go, csrf }
}

// Sample contact messages, sent through the real form handler.
const visitor = browser()
const samples = [
  ['Sample Visitor One', 'one@example.com', 'Example Traders', '', 'Amigaa demo', 'Email',
    'We get the same questions about delivery and prices every day on Messenger. Could we see how Amigaa would answer them?'],
  ['Sample Visitor Two', 'two@example.com', 'Example Clinic', '+977 980 0000000', 'OneERP demo', 'Phone call',
    'Looking at OneERP for billing and stock across two branches. What does a setup look like?'],
  ['Sample Visitor Three', 'three@example.com', '', '', 'Pricing', 'WhatsApp',
    'Is the monthly price the same for a small shop with one person answering messages?'],
]
for (const [name, email, company, phone, topic, reply_by, message] of samples) {
  clock += 3600000 * 2
  await visitor.go('/api/contact', { form: { name, email, company, phone, topic, reply_by, message, website: '' }, origin: 'https://ioxet.com' })
}

const pages = {}
const loggedOut = browser()
pages['login.html'] = (await loggedOut.go('/login')).text

// Sign in as the admin: password, then the code.
const b = browser()
clock += 60000
await b.go('/login', { form: { username: 'ramesh', password: 'sample-password-1' } })
pages['code.html'] = (await b.go('/login/code')).text
let r = await b.go('/login/code', { form: { csrf: b.csrf(pages['code.html']), code: codeAt(secret, stepNow(clock)) } })
if (r.status !== 303) throw new Error('sample sign-in failed')

// One message already handled, so the list shows both kinds.
const msg1 = await b.go('/messages/1')
await b.go('/messages/1/status', { form: { csrf: b.csrf(msg1.text), status: 'handled' } })

pages['index.html'] = (await b.go('/')).text
pages['messages.html'] = (await b.go('/messages')).text
pages['messages-all.html'] = (await b.go('/messages?status=all')).text
pages['message.html'] = (await b.go('/messages/3')).text
pages['users.html'] = (await b.go('/users')).text
pages['user-new.html'] = (await b.go('/users/new')).text
pages['user.html'] = (await b.go('/users/2')).text
pages['account.html'] = (await b.go('/account')).text
pages['password.html'] = (await b.go('/account/password')).text
pages['authenticator.html'] = (await b.go('/account/authenticator')).text
pages['activity.html'] = (await b.go('/activity')).text

// The first-sign-in screens, as the sample HR user would see them.
const hr = browser()
await hr.go('/login', { form: { username: 'hr.sample', password: 'sample-password-1' } })
pages['first-password.html'] = (await hr.go('/account/password')).text

server.close()
db.close()
await rm(work, { recursive: true, force: true })

// Point links at the saved files. Anything that would change data goes nowhere.
const LINKS = {
  '/': 'index.html', '/login': 'login.html', '/login/code': 'code.html', '/messages': 'messages.html',
  '/messages?status=new': 'messages.html', '/messages?status=all': 'messages-all.html',
  '/messages?status=handled': 'messages-all.html', '/users': 'users.html', '/users/new': 'user-new.html',
  '/account': 'account.html', '/account/password': 'password.html',
  '/account/authenticator': 'authenticator.html', '/activity': 'activity.html',
}
const link = (path) => {
  if (path.startsWith('/static/')) return path.slice(1)
  if (LINKS[path]) return LINKS[path]
  if (/^\/messages\/\d+$/.test(path)) return 'message.html'
  if (/^\/users\/\d+$/.test(path)) return 'user.html'
  return '#'
}
const BANNER = '<div class="preview-banner">Preview with sample data. Pages: ' +
  [['index.html', 'Overview'], ['messages.html', 'Messages'], ['message.html', 'One message'], ['users.html', 'Users'],
    ['user.html', 'One user'], ['activity.html', 'Sign-in log'], ['account.html', 'Account'], ['login.html', 'Sign-in'],
    ['first-password.html', 'First sign-in'], ['authenticator.html', 'Authenticator']]
    .map(([f, n]) => `<a href="${f}">${n}</a>`).join(' · ') +
  ' · <a href="../index.html">Back to the site</a></div>'
// On the two sign-in screens the button moves on to the next screen, so the flow can be tried.
const NEXT = { 'login.html': 'code.html', 'code.html': 'index.html' }
await mkdir(out, { recursive: true })
for (const [file, text] of Object.entries(pages)) {
  const html = text
    .replace(/(href|src)="(\/[^"]*)"/g, (_, attr, path) => `${attr}="${link(path.replace(/&amp;/g, '&'))}"`)
    .replace(/action="[^"]*"/g, `action="${NEXT[file] || '#'}"`)
    .replace(/method="post"/g, 'method="get"')
    .replace(/<body([^>]*)>/, `<body$1>${BANNER}`)
  await writeFile(join(out, file), html)
}
await cp(join(HERE, '..', 'static'), join(out, 'static'), { recursive: true })
const css = await readFile(join(out, 'static', 'admin.css'), 'utf8')
await writeFile(join(out, 'static', 'admin.css'), css +
  '\n/* Preview only */\n.preview-banner { background: #fff4d6; color: #5c4400; text-align: center; padding: 8px 16px; font-size: 14px; border-bottom: 1px solid #f0d98c; }\n.preview-banner a { color: inherit; font-weight: 600; }\n')
console.log(`Saved ${Object.keys(pages).length} admin pages to ${out}`)
