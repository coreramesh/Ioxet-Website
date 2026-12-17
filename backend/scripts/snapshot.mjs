// Saves the admin's pages, filled with sample data, as plain HTML files that can be looked at
// without a server (for the preview). It runs the real app on a throwaway database and signs in
// the same way a person would, so the pages are exactly what the admin shows.
//   node --disable-warning=ExperimentalWarning scripts/snapshot.mjs <output folder>
import http from 'node:http'
import { mkdtemp, mkdir, writeFile, cp, readFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { newSecret, codeAt, stepNow } from '../lib/totp.mjs'
import { assemble } from '../lib/clientpages.mjs'
import { deflateSync } from 'node:zlib'

const out = process.argv[2]
if (!out) {
  console.error('Usage: node scripts/snapshot.mjs <output folder>')
  process.exit(1)
}
const HERE = dirname(fileURLToPath(import.meta.url))
const work = await mkdtemp(join(tmpdir(), 'ioxet-admin-snap-'))
const db = openDb(join(work, 'snap.db'))

let clock = Date.now()
const config = { ...readConfig({}), secureCookie: false, smtp: null, github: { token: 'preview', repo: 'preview/site', branch: 'main' } }
// The old client pages, by the titles and addresses the old site lists. The preview doesn't read the
// old site: each copy here holds a short note instead of the real page, which the real button copies.
const OLD_PAGES = [
  ['secode-investor-dashboard', 'SECODE Investor Dashboard'],
  ['palika-agent', 'Palika Agent — AI Governance Platform | IOXET Labs'],
  ['sta-lucia', 'Sta. Lucia Group — AI Strategy Intelligence Brief'],
  ['fraud-management-system', 'Fraud Management System'],
  ['securebank-for-prabhu', 'SecureBank AI Platform for Prabhu Bank'],
]
const fakeOld = async (url) => {
  if (url.endsWith('/api/sites/?format=json')) {
    return { ok: true, status: 200, json: async () => ({ data: OLD_PAGES.map(([slug, title]) => ({ slug, title, is_public: true, is_published: true })) }) }
  }
  return { ok: true, status: 200, text: async () => '<p>In the preview this is a stand-in. The real button copies the page itself from the old site.</p>' }
}
// GitHub, for the preview: answers with the site's real content file and photo names from this
// repository, and accepts the Publish without sending anything anywhere.
const siteJson = await readFile(join(HERE, '..', '..', 'content', 'site.json'), 'utf8')
const teamPhotos = (await readdir(join(HERE, '..', '..', 'src', 'img', 'team')))
const ok = (body) => ({ ok: true, status: 200, json: async () => body })
const fakeGitHub = async (url, opts = {}) => {
  const p = new URL(url).pathname.replace('/repos/preview/site', '')
  if (p === '/git/ref/heads/main') return ok({ object: { sha: 'c1' } })
  if (p === '/contents/content/site.json') return ok({ sha: 'b1', content: Buffer.from(siteJson).toString('base64') })
  if (p === '/contents/src/img/team') return ok(teamPhotos.map((name) => ({ name })))
  if (p === '/contents/src/img/about') return { ok: false, status: 404, json: async () => ({}) }
  if (p === '/contents/content/posts.json') return { ok: false, status: 404, json: async () => ({}) }
  if (p.startsWith('/git/commits/') && (opts.method || 'GET') === 'GET') return ok({ tree: { sha: 't1' } })
  if (p === '/actions/runs') return ok({ workflow_runs: [{ status: 'completed', conclusion: 'success', html_url: '#' }] })
  return ok({ sha: 'x' + Math.random().toString(16).slice(2) })
}
const fetchAll = (url, opts) => (String(url).startsWith('https://api.github.com/') ? fakeGitHub(url, opts) : fakeOld(url, opts))
const server = http.createServer(createApp({ db, config, now: () => clock, log: { error() {} }, fetchImpl: fetchAll }))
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
  const go = async (path, { form, multipart, origin = ADMIN } = {}) => {
    let body
    if (multipart) {
      body = new FormData()
      for (const [k, v] of Object.entries(multipart)) body.append(k, v)
    }
    const res = await fetch(base + path, {
      method: form || multipart ? 'POST' : 'GET',
      redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded', origin } : {}),
        ...(multipart ? { origin } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : body,
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    return { status: res.status, location: res.headers.get('location'), text: await res.text() }
  }
  const csrf = (text) => text.match(/name="csrf" value="([^"]+)"/)?.[1]
  return { go, csrf, cookie: () => cookie }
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

// A small PNG drawn here (a few bars on a light background), for the sample post pictures.
function samplePng(seed = 0, w = 960, h = 540) {
  const crc = (buf) => {
    let c = ~0
    for (const byte of buf) {
      c ^= byte
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
    }
    return ~c >>> 0
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const c = Buffer.alloc(4)
    c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const raw = Buffer.alloc((w * 3 + 1) * h)
  const bars = [0.35, 0.55, 0.45, 0.75, 0.62, 0.88]
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1)
    for (let x = 0; x < w; x++) {
      let col = [236, 239, 243]
      const i = Math.floor((x - 120) / 130)
      const inBar = i >= 0 && i < 6 && (x - 120) % 130 < 80 && y > h - 70 - bars[(i + seed) % 6] * (h - 140) && y < h - 70
      if (inBar) col = i === 5 ? [27, 117, 187] : [185, 190, 199]
      raw.set(col, row + 1 + x * 3)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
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

// Client pages: copy the old ones, add a sample page that needs a code, and make a code for it.
pages['pages-import.html'] = (await b.go('/pages/import', { form: { csrf: b.csrf(pages['index.html']) } })).text
pages['page-new.html'] = (await b.go('/pages/new')).text
clock += 3600000
await b.go('/pages', {
  form: {
    csrf: b.csrf(pages['page-new.html']), title: 'Sample client brief', slug: 'sample-brief', needs_code: '1', published: '1', css: '', js: '',
    html: '<main style="font-family:system-ui;max-width:640px;margin:60px auto;padding:0 20px"><h1>Sample client brief</h1><p>A page like this is written in the admin and opens at pages.ioxet.com/sample-brief/ once the visitor types their code.</p></main>',
  },
})
const sampleId = db.prepare('SELECT id FROM pages WHERE slug = ?').get('sample-brief').id
const detail = await b.go(`/pages/${sampleId}`)
await b.go(`/pages/${sampleId}/codes`, { form: { csrf: b.csrf(detail.text), label: 'Sample Bank, IT team', max_uses: '', days: '30' } })
pages['page-code.html'] = (await b.go(`/pages/${sampleId}/codes`, { form: { csrf: b.csrf(detail.text), label: 'Sample Bank, board', max_uses: '1', days: '7' } })).text
const sampleCode = pages['page-code.html'].match(/class="secret">([A-Z0-9-]+)</)[1]
pages['pages.html'] = (await b.go('/pages')).text

// What a visitor sees on the pages address: the code form, then the page.
const PAGES_HOST = new URL(config.pagesOrigin).host
const onPages = (path, form) => new Promise((resolve, reject) => {
  const body = form ? new URLSearchParams(form).toString() : ''
  const req = http.request({ host: '127.0.0.1', port: server.address().port, path, method: form ? 'POST' : 'GET',
    headers: { host: PAGES_HOST, ...(form ? { 'content-type': 'application/x-www-form-urlencoded', origin: config.pagesOrigin } : {}) } }, (res) => {
    let text = ''
    res.setEncoding('utf8')
    res.on('data', (c) => (text += c))
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
  })
  req.on('error', reject)
  req.end(body)
})
pages['unlock.html'] = (await onPages('/sample-brief/')).text
pages['unlock-wrong.html'] = (await onPages('/sample-brief/', { code: 'AAAA-BBBB-CC' })).text
const opened = await onPages('/sample-brief/', { code: sampleCode })
if (opened.status !== 303) throw new Error('sample code did not open the page')
pages['client-page.html'] = assemble(db.prepare('SELECT * FROM pages WHERE id = ?').get(sampleId))
clock += 1800000 // half an hour later (the session stays open)
pages['page.html'] = (await b.go(`/pages/${sampleId}`)).text

// Site content: load what is live, make a sample change, then show the screens.
pages['content-start.html'] = (await b.go('/content')).text
await b.go('/content/load', { form: { csrf: b.csrf(pages['content-start.html']) } })
const uc = await b.go('/content/use-cases')
await b.go('/content/use-cases', { form: { csrf: b.csrf(uc.text), product0: 'Amigaa', who0: 'Sample customer', automated0: 'Sample: answers delivery and price questions on Messenger', result0: 'Sample result, to be replaced with a real one' } })
// A sample second office, so the location screens show more than one.
const co = await b.go('/content/company')
const coForm = {}
for (const m of co.text.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"[^>]*>/g)) if (!/type="(checkbox|radio)"/.test(m[0]) || /\schecked/.test(m[0])) coForm[m[1]] = m[2].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
for (const m of co.text.matchAll(/<select[^>]*name="([^"]+)"[^>]*>[\s\S]*?<\/select>/g)) {
  const sel = m[0].match(/<option value="([^"]*)" selected>/)
  if (sel) coForm[m[1]] = sel[1]
}
const n = Number(coForm.count)
Object.assign(coForm, { csrf: b.csrf(co.text), main: '0', [`loc${n}_legalName`]: 'Sample Company Inc.', [`loc${n}_name`]: 'Sample US office', [`loc${n}_country`]: 'United States', [`loc${n}_state`]: 'Delaware', [`loc${n}_city`]: 'Wilmington' })
const saved = await b.go('/content/company', { form: coForm })
if (saved.status !== 200) throw new Error('sample location was not saved')
pages['content.html'] = (await b.go('/content')).text
pages['content-company.html'] = (await b.go('/content/company')).text
pages['content-contacts.html'] = (await b.go('/content/contacts')).text
pages['content-social.html'] = (await b.go('/content/social')).text
// The About editor, with the first icon picker opened to show the choice of icons.
pages['content-about.html'] = (await b.go('/content/about')).text.replace('<details class="ipk">', '<details class="ipk" open>')
pages['content-calculator.html'] = (await b.go('/content/calculator')).text
// Products and Services: the list, the Amigaa entry, and a sample draft service.
pages['content-amigaa.html'] = (await b.go('/content/offerings/amigaa')).text
pages['content-offering-new.html'] = (await b.go('/content/offerings/new')).text
const sv = await b.go('/content/offerings/new', { form: { csrf: b.csrf(pages['content-offering-new.html']), kind: 'service', status: 'draft', name: 'Sample service', one_liner: 'A sample service, kept as a draft so it is not on the site.', features: 'Sample feature: What it gives you.' } })
if (sv.status !== 200) throw new Error('sample service was not saved')
pages['content-offerings.html'] = sv.text
pages['content-use-cases.html'] = (await b.go('/content/use-cases')).text
// Sample people marked General, one at the sample US office, so the team list shows roles and stations.
const tn = await b.go('/content/team/new')
const usId = (tn.text.match(/<option value="([^"]+)">Wilmington/) || [])[1]
for (const [i, station] of [[1, ''], [2, usId || ''], [3, '']]) {
  const r = await b.go('/content/team/new', { multipart: { csrf: b.csrf(tn.text), name: `Sample person ${i}`, position: 'Sample position', role: 'general', station, bio: '', links: '' } })
  if (r.status !== 200) throw new Error('sample team member was not saved')
}
pages['content-team.html'] = (await b.go('/content/team')).text
pages['content-member.html'] = (await b.go('/content/team/1')).text
// Other pages: the Terms editor with the text from the old site, and two sample questions.
pages['content-terms.html'] = (await b.go('/content/other/terms')).text
const fq = await b.go('/content/other/faqs', { form: { csrf: b.csrf(tn.text), rows: '2', q0: 'Sample question 1?', a0: 'Sample answer. Answers can have **bold** words and [links](/contact/).', o0: '1', q1: 'Sample question 2?', a1: 'Another sample answer.', o1: '2' } })
if (fq.status !== 200) throw new Error('sample FAQs were not saved')
pages['content-other.html'] = fq.text
pages['content-faqs.html'] = (await b.go('/content/other/faqs')).text
pages['content-published.html'] = (await b.go('/content/publish', { form: { csrf: b.csrf(pages['content.html']) } })).text
pages['activity.html'] = (await b.go('/activity')).text

// Posts: four sample posts in different states, and the editor with formatted text and pictures.
const pics = {}
const addPost = async (title, category, fields, action, picCount = 0) => {
  clock += 3600000
  const n = await b.go('/posts/new')
  const made = await b.go('/posts/new', { form: { csrf: b.csrf(n.text), title, category } })
  const id = made.location.match(/\d+/)[0]
  const names = []
  for (let i = 0; i < picCount; i++) {
    const fd = new FormData()
    fd.append('csrf', b.csrf(n.text))
    fd.append('image', new Blob([samplePng(i)], { type: 'image/png' }), 'sample.png')
    const r = await fetch(`${base}/posts/${id}/images`, { method: 'POST', body: fd, headers: { cookie: b.cookie(), origin: ADMIN } })
    const j = await r.json()
    if (!j.name) throw new Error('sample picture was not uploaded')
    pics[j.name] = samplePng(i)
    names.push(j.name)
  }
  const body = typeof fields.body === 'function' ? fields.body(names) : fields.body
  const r = await b.go(`/posts/${id}`, { multipart: { csrf: b.csrf(n.text), title, category, slug: '', summary: '', related: '', author_name: 'Ramesh', ...fields, body: JSON.stringify(body), action } })
  if (r.status !== 200) throw new Error(`sample post was not saved: ${r.status}`)
  return id
}
const t = (x, m = {}) => ({ x, ...m })
const caseId = await addPost('Sample: answering clinic questions with Amigaa', 'use-cases', {
  summary: 'A sample use case, to show how a post looks.',
  related: 'amigaa',
  body: (names) => [
    { t: 'p', c: [t('This is a '), t('sample post', { b: true }), t(' to show the editor. Select text and use the buttons above to format it.')] },
    { t: 'h2', c: [t('The problem')] },
    { t: 'p', c: [t('Front desk staff answer the same questions every day. '), t('Calls pile up', { i: true }), t(' at busy times.')] },
    { t: 'h2', c: [t('What the clinic set up')] },
    { t: 'ol', items: [[t('Wrote its common questions and answers into Amigaa.')], [t('Added the AI teammate to its website.')], [t('Asked it to collect appointment requests.')]] },
    { t: 'img', name: names[0], alt: 'A sample chart', caption: 'A caption goes under a picture.' },
    { t: 'quote', c: [t('A quote from the customer would go here.')] },
    { t: 'table', head: true, rows: [[[t('Plan')], [t('Price')]], [[t('Amigaa')], [t('NPR 10,000 a month')]]] },
    { t: 'p', c: [t('See '), t('Amigaa', { a: '/amigaa/' }), t(' or '), t('book a demo', { a: '/contact/#demo' }), t('.')] },
  ],
}, 'publish', 1)
await addPost('Sample: your first week with OneERP', 'docs', { related: 'oneerp', body: [{ t: 'p', c: [t('A sample guide, published and then changed.')] }] }, 'publish')
const docId = String(Number(caseId) + 1)
await b.go(`/posts/${docId}`, { multipart: { csrf: b.csrf(pages['content.html']), title: 'Sample: your first week with OneERP (changed)', category: 'docs', slug: 'sample-your-first-week-with-oneerp', author_name: 'Ramesh', body: JSON.stringify([{ t: 'p', c: [t('A sample guide, published and then changed.')] }]), action: 'save' } })
await addPost('Sample: a longer answer to a common question', 'faqs', { body: [{ t: 'p', c: [t('Sent for review by someone who writes but does not publish.')] }] }, 'review')
await addPost('Sample: news from IOXET Labs', 'general', { body: [{ t: 'p', c: [t('A draft.')] }] }, 'save')
pages['posts.html'] = (await b.go('/posts')).text
pages['post-new.html'] = (await b.go('/posts/new')).text
pages['post-edit.html'] = (await b.go(`/posts/${caseId}`)).text

// The first-sign-in screens, as the sample HR user would see them.
const hr = browser()
await hr.go('/login', { form: { username: 'hr.sample', password: 'sample-password-1' } })
pages['first-password.html'] = (await hr.go('/account/password')).text
// The authenticator setup, as someone who has picked a password but not set up the app yet.
await add('setup.sample', 'Sample Setup', 'editor', {})
const setup = browser()
await setup.go('/login', { form: { username: 'setup.sample', password: 'sample-password-1' } })
pages['authenticator.html'] = (await setup.go('/account/authenticator')).text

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
  '/pages': 'pages.html', '/pages/new': 'page-new.html',
  '/content': 'content.html', '/content/company': 'content-company.html', '/content/contacts': 'content-contacts.html', '/content/social': 'content-social.html', '/content/about': 'content-about.html', '/content/calculator': 'content-calculator.html',
  '/content/offerings': 'content-offerings.html', '/content/offerings/new': 'content-offering-new.html', '/content/offerings/amigaa': 'content-amigaa.html', '/content/use-cases': 'content-use-cases.html', '/content/team': 'content-team.html',
  '/content/team/new': 'content-member.html', '/content/other': 'content-other.html', '/content/other/terms': 'content-terms.html',
  '/content/other/privacy': 'content-terms.html', '/content/other/faqs': 'content-faqs.html',
  '/posts': 'posts.html', '/posts/new': 'post-new.html',
}
const link = (path) => {
  if (path.startsWith('/static/')) return path.split('?')[0].slice(1)
  if (LINKS[path]) return LINKS[path]
  if (/^\/messages\/\d+$/.test(path)) return 'message.html'
  if (/^\/users\/\d+$/.test(path)) return 'user.html'
  if (/^\/pages\/\d+$/.test(path)) return 'page.html'
  if (/^\/content\/team\/\d+$/.test(path)) return 'content-member.html'
  if (/^\/content\/offerings\/[a-z0-9-]+$/.test(path)) return 'content-amigaa.html'
  if (/^\/posts\/\d+$/.test(path)) return 'post-edit.html'
  if (/^\/posts\?/.test(path)) return 'posts.html'
  if (/^\/posts\/image\/[a-z0-9.-]+$/.test(path)) return 'posts-img/' + path.split('/').pop()
  return '#'
}
const BANNER = '<div class="preview-banner">Preview with sample data. Pages: ' +
  [['index.html', 'Overview'], ['messages.html', 'Messages'], ['message.html', 'One message'], ['users.html', 'Users'],
    ['user.html', 'One user'], ['pages.html', 'Client pages'], ['page.html', 'One page'], ['page-code.html', 'New code'],
    ['unlock.html', 'Code form (visitor)'], ['content.html', 'Site content'], ['content-company.html', 'Company'], ['content-contacts.html', 'Emails and phones'], ['content-social.html', 'Social media'], ['content-about.html', 'About page'], ['content-offerings.html', 'Products and Services'], ['content-amigaa.html', 'One product'], ['content-team.html', 'Team'],
    ['content-other.html', 'Other pages'], ['content-terms.html', 'Terms editor'], ['content-faqs.html', 'FAQs'],
    ['content-published.html', 'After Publish'], ['posts.html', 'Posts'], ['post-edit.html', 'Post editor'], ['post-new.html', 'New post'], ['activity.html', 'Sign-in log'], ['account.html', 'Account'], ['login.html', 'Sign-in'],
    ['first-password.html', 'First sign-in'], ['authenticator.html', 'Authenticator']]
    .map(([f, n]) => `<a href="${f}">${n}</a>`).join(' · ') +
  ' · <a href="../index.html">Back to the site</a></div>'
// On the two sign-in screens the button moves on to the next screen, so the flow can be tried.
const NEXT = { 'login.html': 'code.html', 'code.html': 'index.html', 'unlock.html': 'client-page.html', 'unlock-wrong.html': 'client-page.html' }
await mkdir(out, { recursive: true })
for (const [file, text] of Object.entries(pages)) {
  const html = text
    .replace(new RegExp(`href="${config.pagesOrigin}/[^"]*"`, 'g'), 'href="unlock.html"')
    .replace(/(href|src)="(\/[^"]*)"/g, (_, attr, path) => `${attr}="${link(path.replace(/&amp;/g, '&'))}"`)
    .replace(/action="[^"]*"/g, `action="${NEXT[file] || '#'}"`)
    .replace(/method="post"/g, 'method="get"')
    .replace(/<body([^>]*)>/, `<body$1>${BANNER}`)
  await writeFile(join(out, file), html)
}
await cp(join(HERE, '..', 'static'), join(out, 'static'), { recursive: true })
await mkdir(join(out, 'posts-img'), { recursive: true })
for (const [name, data] of Object.entries(pics)) await writeFile(join(out, 'posts-img', name), data)
const css = await readFile(join(out, 'static', 'admin.css'), 'utf8')
await writeFile(join(out, 'static', 'admin.css'), css +
  '\n/* Preview only */\n.preview-banner { background: #fff4d6; color: #5c4400; text-align: center; padding: 8px 16px; font-size: 14px; border-bottom: 1px solid #f0d98c; }\n.preview-banner a { color: inherit; font-weight: 600; }\n')
console.log(`Saved ${Object.keys(pages).length} admin pages to ${out}`)
