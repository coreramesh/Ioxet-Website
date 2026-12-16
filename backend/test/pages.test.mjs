import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { codeAt, stepNow, newSecret } from '../lib/totp.mjs'
import { assemble, slugProblem, normalizeCode, newCode } from '../lib/clientpages.mjs'

const ADMIN = 'http://admin.test'
const PAGES = 'http://pages.test'
let server, port, db, clock
const secrets = {}

// Stands in for api.ioxet.com when the old pages are copied.
const OLD = {
  'https://old.test/api/sites/?format=json': {
    json: {
      data: [
        { slug: 'bank-pitch', title: 'Bank pitch', is_public: true, is_published: true },
        { slug: 'secret-brief', title: 'Secret brief', is_public: false, is_published: true },
        { slug: 'draft-one', title: 'Draft', is_public: true, is_published: false },
      ],
    },
  },
  'https://old.test/bank-pitch/': { text: '<!doctype html><html><head><title>Bank pitch</title><link href="/static/a.css"></head><body><img src="/media/logo.png"><a href="https://x.test/">x</a></body></html>' },
  'https://old.test/secret-brief/': { text: '<html><body>Brief</body></html>' },
}
const fakeFetch = async (url) => {
  const hit = OLD[url]
  if (!hit) return { ok: false, status: 404 }
  return { ok: true, status: 200, json: async () => hit.json, text: async () => hit.text }
}

before(async () => {
  db = openDb(':memory:')
  clock = Date.now()
  const config = { ...readConfig({}), adminOrigin: ADMIN, pagesOrigin: PAGES, oldPagesBase: 'https://old.test', secureCookie: false }
  const app = createApp({ db, config, now: () => clock, log: { error() {} }, fetchImpl: fakeFetch })
  server = http.createServer(app)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  for (const [username, role] of [['ramesh', 'admin'], ['sita', 'editor'], ['hari', 'hr']]) {
    secrets[username] = newSecret()
    db.prepare(`INSERT INTO users (username, name, role, pw_hash, must_change_pw, totp_secret, totp_enabled, created_at)
                VALUES (?, ?, ?, ?, 0, ?, 1, ?)`).run(username, username, role, await hashPassword('a long test password 1'), secrets[username], clock)
  }
})
after(() => server.close())

// Plain HTTP with a chosen Host header, so one server can be both addresses.
function request(path, { host = 'admin.test', method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host, ...headers } }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (c) => (text += c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, location: res.headers.location }))
    })
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

// A tiny browser for one address: keeps cookies, never follows redirects.
function browser(host, origin) {
  const jar = {}
  const go = async (path, { form, headers = {}, from = origin } = {}) => {
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ')
    const r = await request(path, {
      host,
      method: form ? 'POST' : 'GET',
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded', origin: from } : {}),
        ...headers,
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    })
    for (const c of [].concat(r.headers['set-cookie'] || [])) {
      const [pair] = c.split(';')
      const i = pair.indexOf('=')
      const v = pair.slice(i + 1)
      if (v) jar[pair.slice(0, i)] = v
      else delete jar[pair.slice(0, i)]
    }
    return r
  }
  const csrf = (text) => text.match(/name="csrf" value="([^"]+)"/)?.[1]
  return { go, csrf, jar }
}

async function signIn(username) {
  clock += 60000
  const b = browser('admin.test', ADMIN)
  await b.go('/login', { form: { username, password: 'a long test password 1' } })
  const r = await b.go('/login/code', { form: { code: codeAt(secrets[username], stepNow(clock)) } })
  assert.equal(r.location, '/')
  return b
}
const visitor = () => browser('pages.test', PAGES)

let adminB, pageId

test('slugs, codes and page assembly', () => {
  assert.equal(slugProblem('bank-pitch'), null)
  assert.ok(slugProblem('Bank'))
  assert.ok(slugProblem('-x'))
  assert.ok(slugProblem('a--b'))
  assert.ok(slugProblem('static'))
  assert.match(newCode(), /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/)
  assert.equal(normalizeCode(' abcd efgh-jk '), 'ABCDEFGHJK')

  const whole = assemble({ title: 'T', html: '<html><head></head><body><p>x</p></body></html>', css: 'p{}', js: 'alert(1)</script>' })
  assert.match(whole, /<style>\np\{\}\n<\/style>\n<\/head>/)
  assert.match(whole, /alert\(1\)<\\\/script>\n<\/script>\n<\/body>/)
  const part = assemble({ title: '<b>', html: '<p>hi</p>', css: '', js: '' })
  assert.match(part, /<title>&lt;b&gt;<\/title>/)
  assert.match(part, /<p>hi<\/p>/)
})

test('an admin adds a page; HR cannot see client pages', async () => {
  adminB = await signIn('ramesh')
  let r = await adminB.go('/pages/new')
  assert.equal(r.status, 200)
  const csrf = adminB.csrf(r.text)

  r = await adminB.go('/pages', { form: { csrf, title: 'Bad', slug: 'Has Spaces', html: '<p>x</p>', needs_code: '0' } })
  assert.equal(r.status, 400)

  r = await adminB.go('/pages', { form: { csrf, title: 'Prabhu pitch', slug: '', html: '<h1>Hello Prabhu</h1>', needs_code: '0' } })
  assert.equal(r.status, 200)
  assert.match(r.text, /Page added/)
  const page = db.prepare('SELECT * FROM pages WHERE slug = ?').get('prabhu-pitch')
  assert.ok(page, 'the address is made from the title')
  assert.equal(page.published, 0)
  pageId = page.id

  r = await adminB.go('/pages', { form: { csrf, title: 'Again', slug: 'prabhu-pitch', html: '<p>x</p>' } })
  assert.equal(r.status, 400)
  assert.match(r.text, /already uses this address/)

  const hr = await signIn('hari')
  r = await hr.go('/pages')
  assert.equal(r.status, 403)
  const ed = await signIn('sita')
  r = await ed.go('/pages')
  assert.equal(r.status, 200)
  assert.match(r.text, /Prabhu pitch/)
  assert.doesNotMatch(r.text, /Copy the old pages/, 'only an admin copies old pages')
  r = await ed.go('/pages/import', { form: { csrf: ed.csrf(r.text) } })
  assert.equal(r.status, 403)
})

test('a draft is hidden; a live public page opens for anyone', async () => {
  const v = visitor()
  let r = await v.go('/prabhu-pitch/')
  assert.equal(r.status, 404, 'drafts are not served')
  r = await v.go('/prabhu-pitch')
  assert.equal(r.status, 303)
  assert.equal(r.location, '/prabhu-pitch/')

  r = await adminB.go(`/pages/${pageId}`)
  const preview = r.text.match(/href="http:\/\/pages\.test\/prabhu-pitch\/\?preview=([^"]+)"/)?.[1]
  assert.ok(preview, 'the admin shows a preview link')
  r = await v.go(`/prabhu-pitch/?preview=${preview}`)
  assert.equal(r.status, 200, 'the preview link opens a draft')
  assert.match(r.text, /Hello Prabhu/)
  clock += 16 * 60 * 1000
  r = await v.go(`/prabhu-pitch/?preview=${preview}`)
  assert.equal(r.status, 404, 'the preview link ends after 15 minutes')
  r = await v.go(`/prabhu-pitch/?preview=${preview.replace(/.$/, 'x')}`)
  assert.equal(r.status, 404)

  r = await adminB.go(`/pages/${pageId}`)
  r = await adminB.go(`/pages/${pageId}`, { form: { csrf: adminB.csrf(r.text), action: 'save', title: 'Prabhu pitch', slug: 'prabhu-pitch', html: '<h1>Hello Prabhu</h1>', css: 'h1{color:red}', js: '', needs_code: '0', published: '1' } })
  assert.equal(r.status, 200)
  assert.match(r.text, /Saved/)

  r = await v.go('/prabhu-pitch/')
  assert.equal(r.status, 200)
  assert.match(r.text, /Hello Prabhu/)
  assert.match(r.text, /h1\{color:red\}/)
  assert.match(r.headers['x-robots-tag'], /noindex/)
  assert.doesNotMatch(r.headers['content-security-policy'], /default-src/, 'client pages may load their own scripts and styles')
  assert.equal(db.prepare('SELECT views FROM pages WHERE id = ?').get(pageId).views, 1)

  r = await v.go('/robots.txt')
  assert.match(r.text, /Disallow: \//)
  r = await v.go('/login/')
  assert.equal(r.status, 404, 'the pages address never serves the admin')
  r = await v.go('/static/admin.css')
  assert.equal(r.status, 404)
  r = await v.go('/')
  assert.equal(r.status, 404)
})

test('a page behind a code: wrong code, right code, used up, turned off', async () => {
  let r = await adminB.go(`/pages/${pageId}`)
  r = await adminB.go(`/pages/${pageId}`, { form: { csrf: adminB.csrf(r.text), action: 'save', title: 'Prabhu pitch', slug: 'prabhu-pitch', html: '<h1>Hello Prabhu</h1>', needs_code: '1', published: '1' } })
  assert.equal(r.status, 200)

  const v = visitor()
  r = await v.go('/prabhu-pitch/')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.text, /Hello Prabhu/)
  assert.match(r.text, /name="code"/)
  assert.match(r.headers['content-security-policy'], /default-src 'none'/)

  r = await adminB.go(`/pages/${pageId}/codes`, { form: { csrf: adminB.csrf(r.text) || adminB.csrf((await adminB.go(`/pages/${pageId}`)).text), label: 'Prabhu IT', max_uses: '1', days: '7' } })
  assert.equal(r.status, 200)
  const shown = r.text.match(/class="secret">([A-Z0-9-]+)</)?.[1]
  assert.ok(shown, 'the new code is shown once')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM page_codes WHERE code_hash LIKE ?').get(`%${shown}%`).n, 0, 'codes are stored hashed')
  r = await adminB.go(`/pages/${pageId}`)
  assert.doesNotMatch(r.text, new RegExp(shown), 'and not shown again')

  r = await v.go('/prabhu-pitch/', { form: { code: 'AAAA-BBBB-CC' } })
  assert.equal(r.status, 401)
  r = await v.go('/prabhu-pitch/', { form: { code: shown }, from: 'https://evil.test' })
  assert.equal(r.status, 403, 'the code form must come from the page itself')

  r = await v.go('/prabhu-pitch/', { form: { code: shown.toLowerCase().replace(/-/g, ' ') } })
  assert.equal(r.status, 303)
  assert.equal(r.location, '/prabhu-pitch/')
  assert.match(r.headers['set-cookie'][0], /Path=\/prabhu-pitch\/; HttpOnly; SameSite=Lax/)
  r = await v.go('/prabhu-pitch/')
  assert.equal(r.status, 200)
  assert.match(r.text, /Hello Prabhu/)
  assert.equal(r.headers['cache-control'], 'private, no-store')

  const other = visitor()
  r = await other.go('/prabhu-pitch/', { form: { code: shown } })
  assert.equal(r.status, 401, 'a one-time code is used up')
  assert.match(r.text, /code has ended/)

  r = await adminB.go(`/pages/${pageId}`)
  assert.match(r.text, /Prabhu IT/)
  assert.match(r.text, /Used up/)
  const codeId = db.prepare('SELECT id FROM page_codes WHERE page_id = ?').get(pageId).id
  r = await adminB.go(`/pages/${pageId}/codes/${codeId}/revoke`, { form: { csrf: adminB.csrf(r.text) } })
  assert.equal(r.status, 200)
  r = await v.go('/prabhu-pitch/')
  assert.doesNotMatch(r.text, /Hello Prabhu/, 'turning the code off closes the page for people who used it')
})

test('a code ends on its date, and reusable codes work many times', async () => {
  let r = await adminB.go(`/pages/${pageId}`)
  r = await adminB.go(`/pages/${pageId}/codes`, { form: { csrf: adminB.csrf(r.text), label: '', max_uses: '', days: '1' } })
  const shown = r.text.match(/class="secret">([A-Z0-9-]+)</)[1]
  for (let i = 0; i < 3; i++) {
    r = await visitor().go('/prabhu-pitch/', { form: { code: shown } })
    assert.equal(r.status, 303)
  }
  const v = visitor()
  await v.go('/prabhu-pitch/', { form: { code: shown } })
  clock += 25 * 60 * 60 * 1000
  r = await v.go('/prabhu-pitch/')
  assert.doesNotMatch(r.text, /Hello Prabhu/, 'the page closes when the code expires')
  r = await visitor().go('/prabhu-pitch/', { form: { code: shown } })
  assert.equal(r.status, 401)
})

test('too many wrong codes from one place are slowed down', async () => {
  let last
  for (let i = 0; i < 12; i++) last = await visitor().go('/prabhu-pitch/', { form: { code: 'ZZZZ-ZZZZ-ZZ' }, headers: { 'x-real-ip': '10.9.9.9' } })
  assert.equal(last.status, 429)
})

test('copying the old pages reads them once and skips what is already here', async () => {
  adminB = await signIn('ramesh') // the earlier sign-in ran out when the clock moved a day
  let r = await adminB.go('/pages')
  r = await adminB.go('/pages/import', { form: { csrf: adminB.csrf(r.text) } })
  assert.equal(r.status, 200)
  const bank = db.prepare('SELECT * FROM pages WHERE slug = ?').get('bank-pitch')
  assert.equal(bank.published, 1)
  assert.equal(bank.needs_code, 0)
  assert.match(bank.html, /src="https:\/\/old\.test\/media\/logo\.png"/, 'root links point back at the old site')
  assert.match(bank.html, /href="https:\/\/x\.test\/"/)
  assert.equal(db.prepare('SELECT needs_code FROM pages WHERE slug = ?').get('secret-brief').needs_code, 1)
  assert.equal(db.prepare('SELECT 1 FROM pages WHERE slug = ?').get('draft-one'), undefined)

  r = await adminB.go('/pages')
  r = await adminB.go('/pages/import', { form: { csrf: adminB.csrf(r.text) } })
  assert.match(r.text, /already here/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pages').get().n, 3)

  r = await visitor().go('/bank-pitch/')
  assert.equal(r.status, 200)
  assert.match(r.text, /Bank pitch/)
})

test('deleting a page takes its address down', async () => {
  let r = await adminB.go(`/pages/${pageId}`)
  r = await adminB.go(`/pages/${pageId}`, { form: { csrf: adminB.csrf(r.text), action: 'delete', confirm: 'yes' } })
  assert.equal(r.status, 200)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM page_codes WHERE page_id = ?').get(pageId).n, 0)
  r = await visitor().go('/prabhu-pitch/')
  assert.equal(r.status, 404)
  const log = db.prepare("SELECT action FROM audit WHERE action LIKE 'page%' ORDER BY id").all().map((x) => x.action)
  assert.ok(log.includes('page-added') && log.includes('page-code-made') && log.includes('page-code-off') && log.includes('pages-imported') && log.includes('page-deleted'))
})
