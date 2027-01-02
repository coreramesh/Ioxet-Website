// admin.ioxet.com and pages.ioxet.com on Cloudflare: the same admin as backend/ (Node on the
// Oracle VM), run inside one SQLite-backed Durable Object, so its data lives in Cloudflare.
// Also takes the contact form from the ioxet.com Worker (entrypoint SiteContact, service binding).
// Setup steps are in CLOUDFLARE.md.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers'
import { timingSafeEqual } from 'node:crypto'
import { createApp, readConfig } from '../backend/lib/app.mjs'
import { hashPassword, tempPassword, setHashCost } from '../backend/lib/passwords.mjs'
import { esc } from '../backend/lib/http.mjs'
import { staticVersion } from '../backend/lib/static.mjs'
import { openDoDb } from './admin-sqlite.mjs'
import { runNodeHandler } from './node-adapter.mjs'

const ADMIN_HOST = 'admin.ioxet.com'
const PAGES_HOST = 'pages.ioxet.com'
const NOTIFY_FROM = 'website@notify.ioxet.com'
const HOUR = 60 * 60 * 1000

export class AdminApp extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      this.db = openDoDb(ctx.storage)
    })
    this.setupTries = []
  }

  app() {
    if (this.handle) return this.handle
    const env = this.env
    // Sign-in password checks must fit the plan's CPU limit (Workers Free: 10 ms a request).
    setHashCost(Number(env.PW_SCRYPT_N || 8192))
    const config = {
      ...readConfig({}),
      adminOrigin: `https://${ADMIN_HOST}`,
      pagesOrigin: `https://${PAGES_HOST}`,
      siteUrl: 'https://www.ioxet.com',
      siteOrigins: ['https://www.ioxet.com', 'https://ioxet.com'],
      secureCookie: true,
      // The contact notice goes out through Cloudflare Email Service; "smtp" only turns it on.
      smtp: env.CONTACT_EMAIL ? { cloudflare: true } : null,
      notifyFrom: NOTIFY_FROM,
      notifyTo: ['hello@ioxet.com'],
      github: env.GITHUB_TOKEN
        ? { token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO || 'coreramesh/Ioxet-Website', branch: env.GITHUB_BRANCH || 'main' }
        : null,
    }
    const mail = (_cfg, msg) => {
      const p = env.CONTACT_EMAIL.send({
        from: { email: NOTIFY_FROM, name: 'IOXET website' },
        to: msg.to,
        replyTo: msg.replyTo,
        subject: msg.subject,
        text: msg.text,
      })
      this.ctx.waitUntil(p.catch(() => {}))
      return p
    }
    this.handle = createApp({ db: this.db, config, mail })
    return this.handle
  }

  async fetch(request) {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + HOUR)
    const url = new URL(request.url)
    if (url.pathname === '/setup' && request.headers.get('host') === ADMIN_HOST) return this.setup(request)
    return runNodeHandler(this.app(), request)
  }

  // Clears out expired sign-ins once an hour (the Node server does this with a timer).
  async alarm() {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())
    await this.ctx.storage.setAlarm(Date.now() + HOUR)
  }

  // First admin user, only while there are no users at all, with the SETUP_CODE secret.
  // It shows a temporary password once; the first sign-in then asks for a new password and an
  // authenticator app, as with scripts/create-admin.mjs on the server.
  async setup(request) {
    const page = (status, body) =>
      new Response(setupPage(body), {
        status,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    const hasUsers = this.db.prepare('SELECT 1 FROM users LIMIT 1').get()
    if (hasUsers || !this.env.SETUP_CODE) return new Response('Not found', { status: 404 })
    if (request.method !== 'POST') return page(200, setupForm())

    const origin = request.headers.get('origin')
    if (origin && origin !== `https://${ADMIN_HOST}`) return page(403, '<p>This form must be sent from the admin itself.</p>')
    const now = Date.now()
    this.setupTries = this.setupTries.filter((t) => now - t < HOUR)
    if (this.setupTries.length >= 10) return page(429, '<p>Too many tries. Wait an hour and try again.</p>')
    this.setupTries.push(now)

    const form = Object.fromEntries(await request.formData())
    const code = Buffer.from(String(form.code || '')), want = Buffer.from(String(this.env.SETUP_CODE))
    if (code.length !== want.length || !timingSafeEqual(code, want)) return page(403, setupForm('That setup code is wrong.', form))
    const username = String(form.username || '').trim().toLowerCase()
    const name = String(form.name || '').trim().slice(0, 100)
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username) || !name) {
      return page(400, setupForm('User name: 3 to 40 lower-case letters, numbers, dots or dashes. Full name is needed too.', form))
    }
    this.app()
    const temp = tempPassword()
    this.db.prepare('INSERT INTO users (username, name, role, pw_hash, must_change_pw, created_at) VALUES (?, ?, ?, ?, 1, ?)')
      .run(username, name, 'admin', await hashPassword(temp), now)
    this.db.prepare("INSERT INTO audit (at, username, action, detail) VALUES (?, ?, 'user-added', 'first admin, from /setup')")
      .run(now, username)
    return page(200, `<p>Admin <strong>${esc(username)}</strong> is ready. This temporary password is shown only once:</p>
<p><code>${esc(temp)}</code></p>
<p><a href="/login">Sign in</a> with it. You'll then choose your own password and set up an authenticator app.</p>`)
  }
}

function setupForm(problem = '', v = {}) {
  return `${problem ? `<p class="note bad">${esc(problem)}</p>` : ''}
<form method="post" action="/setup">
  <label>Setup code<br><input name="code" type="password" autocomplete="off" required></label>
  <label>Your user name<br><input name="username" value="${esc(v.username)}" autocomplete="username" required></label>
  <label>Full name<br><input name="name" value="${esc(v.name)}" required></label>
  <button type="submit">Create the first admin</button>
</form>`
}

const setupPage = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Set up the IOXET admin</title>
<link rel="stylesheet" href="/static/admin.css?v=${staticVersion('admin.css')}"></head>
<body><main class="login"><h1>Set up the IOXET admin</h1>${body}</main></body></html>`

// Which app a request is for. workers.dev addresses show the admin, for trying it before
// admin.ioxet.com points here.
function forward(request, env, visitorIp) {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  headers.delete('x-real-ip')
  headers.set('x-real-ip', visitorIp || '')
  let host = url.hostname
  if (host !== ADMIN_HOST && host !== PAGES_HOST) {
    // Trying it on workers.dev: the admin checks that forms come from admin.ioxet.com.
    if (headers.get('origin') === url.origin) headers.set('origin', `https://${ADMIN_HOST}`)
    host = ADMIN_HOST
  }
  headers.set('host', host)
  const target = new URL(url.pathname + url.search, `https://${host}`)
  const stub = env.ADMIN_APP.get(env.ADMIN_APP.idFromName('admin'))
  return stub.fetch(new Request(target, { method: request.method, headers, body: request.body, redirect: 'manual' }))
}

export default {
  async fetch(request, env) {
    const res = await forward(request, env, request.headers.get('cf-connecting-ip'))
    const url = new URL(request.url)
    if (url.hostname === ADMIN_HOST || url.hostname === PAGES_HOST) return res
    // On workers.dev, keep the admin's own redirects on this address.
    const loc = res.headers.get('location')
    if (!loc || !loc.startsWith(`https://${ADMIN_HOST}`)) return res
    const out = new Response(res.body, res)
    out.headers.set('location', url.origin + loc.slice(`https://${ADMIN_HOST}`.length))
    return out
  },
}

// Called by the ioxet.com Worker for /api/contact (service binding, never reachable from the web),
// with the visitor's address in x-visitor-ip.
export class SiteContact extends WorkerEntrypoint {
  async fetch(request) {
    const url = new URL(request.url)
    const inner = new Request(`https://${ADMIN_HOST}/api/contact`, { method: request.method, headers: request.headers, body: request.body })
    const ip = request.headers.get('x-visitor-ip') || ''
    if (url.pathname !== '/api/contact') return new Response('Not found', { status: 404 })
    return forward(inner, this.env, ip)
  }
}
