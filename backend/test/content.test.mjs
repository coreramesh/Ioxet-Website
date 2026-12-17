import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { codeAt, stepNow, newSecret } from '../lib/totp.mjs'
import { changes, readMultipart, photoType, normalize } from '../lib/content.mjs'
import * as T from '../lib/team.mjs'

const ADMIN = 'http://admin.test'
let server, plainServer, port, plainPort, db, clock
const secrets = {}

// A small stand-in for GitHub's API: one branch, files by path, commits that move the branch.
const REPO = 'owner/site'
const gh = {
  head: 'c0',
  files: new Map(),
  blobs: new Map(),
  trees: new Map(),
  commits: new Map([['c0', { tree: 't0' }]]),
  calls: [],
  blobSha(text) {
    return 'b' + createHash('sha1').update(text).digest('hex').slice(0, 12)
  },
  put(path, text) {
    const sha = this.blobSha(text)
    this.blobs.set(sha, text)
    this.files.set(path, sha)
  },
}
const START = {
  email: 'hello@ioxet.com', phone: '+977-1', address: 'Office', city: 'Lalitpur, Nepal', hours: null, founded: '2025', teamSize: '13+',
  linkedin: null, facebook: null, x: null, amigaaUrl: 'https://www.amigaa.com', amigaaOneLiner: null, amigaaAudience: null,
  amigaaIntegrations: null, amigaaLanguages: null, amigaaDataHosting: null, amigaaPricing: 'NPR 10,000 a month', amigaaMonthlyPrice: 10000,
  amigaaTrial: null, oneErpUrl: null, oneErpStartUrl: null, oneErpLoginUrl: null, oneErpPricing: null, oneErpFreePlan: null,
  useCases: [{ product: 'Amigaa', who: null, automated: null, result: null }],
  team: [
    { name: 'Asha One', position: 'CEO', bio: 'Bio one.', links: [], photo: 'asha.webp' },
    { name: 'Bina Two', position: 'CTO', bio: '', links: [], photo: null },
  ],
}
gh.put('content/site.json', JSON.stringify(START, null, 2) + '\n')
gh.put('src/img/team/asha.webp', 'webp-bytes')

const json = (status, body) => ({ ok: status < 300, status, json: async () => body })
async function fakeGitHub(url, opts = {}) {
  const u = new URL(url)
  const method = opts.method || 'GET'
  gh.calls.push(`${method} ${u.pathname}`)
  assert.equal(opts.headers.authorization, 'Bearer test-key')
  const p = u.pathname.replace(`/repos/${REPO}`, '')
  const body = opts.body ? JSON.parse(opts.body) : null
  if (method === 'GET' && p === '/git/ref/heads/main') return json(200, { object: { sha: gh.head } })
  if (method === 'GET' && p === '/contents/content/site.json') {
    const sha = gh.files.get('content/site.json')
    return json(200, { sha, content: Buffer.from(gh.blobs.get(sha)).toString('base64') })
  }
  if (method === 'GET' && p === '/contents/src/img/team') {
    return json(200, [...gh.files.keys()].filter((k) => k.startsWith('src/img/team/')).map((k) => ({ name: k.split('/').pop() })))
  }
  if (method === 'GET' && p.startsWith('/git/commits/')) return json(200, { tree: { sha: gh.commits.get(p.split('/').pop()).tree } })
  if (method === 'POST' && p === '/git/blobs') {
    const text = body.encoding === 'base64' ? Buffer.from(body.content, 'base64').toString('latin1') : body.content
    const sha = gh.blobSha(text)
    gh.blobs.set(sha, text)
    return json(201, { sha })
  }
  if (method === 'POST' && p === '/git/trees') {
    const sha = 't' + (gh.trees.size + 1)
    gh.trees.set(sha, body.tree)
    return json(201, { sha })
  }
  if (method === 'POST' && p === '/git/commits') {
    assert.deepEqual(body.parents, [gh.head])
    const sha = 'c' + (gh.commits.size)
    gh.commits.set(sha, { tree: body.tree, message: body.message })
    return json(201, { sha })
  }
  if (method === 'PATCH' && p === '/git/refs/heads/main') {
    assert.equal(body.force, false)
    for (const e of gh.trees.get(gh.commits.get(body.sha).tree)) gh.files.set(e.path, e.sha)
    gh.head = body.sha
    return json(200, {})
  }
  if (method === 'GET' && p === '/actions/runs') return json(200, { workflow_runs: [{ status: 'completed', conclusion: 'success', html_url: 'https://github.test/run' }] })
  return json(404, {})
}

before(async () => {
  db = openDb(':memory:')
  clock = Date.now()
  const config = { ...readConfig({}), adminOrigin: ADMIN, secureCookie: false, github: { token: 'test-key', repo: REPO, branch: 'main' } }
  server = http.createServer(createApp({ db, config, now: () => clock, log: { error() {} }, fetchImpl: fakeGitHub }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  // The same admin without a GitHub key.
  plainServer = http.createServer(createApp({ db, config: { ...config, github: null }, now: () => clock, log: { error() {} } }))
  await new Promise((r) => plainServer.listen(0, '127.0.0.1', r))
  plainPort = plainServer.address().port
  for (const [username, role] of [['ramesh', 'admin'], ['sita', 'editor']]) {
    secrets[username] = newSecret()
    db.prepare(`INSERT INTO users (username, name, role, pw_hash, must_change_pw, totp_secret, totp_enabled, created_at)
                VALUES (?, ?, ?, ?, 0, ?, 1, ?)`).run(username, username, role, await hashPassword('a long test password 1'), secrets[username], clock)
  }
})
after(() => {
  server.close()
  plainServer.close()
})

function browser(p = port) {
  const jar = {}
  const go = async (path, { form, multipart } = {}) => {
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ')
    let body, type
    if (form) {
      body = new URLSearchParams(form).toString()
      type = 'application/x-www-form-urlencoded'
    }
    if (multipart) {
      const b = 'testboundary42'
      const parts = []
      for (const [k, v] of Object.entries(multipart)) {
        if (v && v.data) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"; filename="${v.filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`), v.data, Buffer.from('\r\n'))
        else parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
      }
      parts.push(Buffer.from(`--${b}--\r\n`))
      body = Buffer.concat(parts)
      type = `multipart/form-data; boundary=${b}`
    }
    const r = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: p, path, method: body ? 'POST' : 'GET',
        headers: { host: 'admin.test', ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': type, origin: ADMIN } : {}) } }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, location: res.headers.location, raw: Buffer.concat(chunks), text: Buffer.concat(chunks).toString('utf8') }))
      })
      req.on('error', reject)
      req.end(body)
    })
    for (const c of [].concat(r.headers['set-cookie'] || [])) {
      const [pair] = c.split(';')
      const i = pair.indexOf('=')
      if (pair.slice(i + 1)) jar[pair.slice(0, i)] = pair.slice(i + 1)
      else delete jar[pair.slice(0, i)]
    }
    return r
  }
  return { go, csrf: (t) => t.match(/name="csrf" value="([^"]+)"/)?.[1] }
}
async function signIn(username, p = port) {
  clock += 60000
  const b = browser(p)
  await b.go('/login', { form: { username, password: 'a long test password 1' } })
  const r = await b.go('/login/code', { form: { code: codeAt(secrets[username], stepNow(clock)) } })
  assert.equal(r.location, '/')
  return b
}
const draft = () => JSON.parse(db.prepare('SELECT draft FROM content_state').get().draft)
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)])

test('helpers: picture types, change lists and multipart forms', async () => {
  assert.equal(photoType(PNG).ext, 'png')
  assert.equal(photoType(Buffer.from('RIFF0000WEBPVP8 ')).ext, 'webp')
  assert.equal(photoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).ext, 'jpg')
  assert.equal(photoType(Buffer.from('<svg onload=alert(1)>')), null)
  const moved = normalize(START)
  assert.deepEqual(moved.contacts, [{ type: 'email', group: 'general', value: 'hello@ioxet.com', at: null }, { type: 'phone', group: 'general', value: '+977-1', at: null }])
  assert.deepEqual(moved.locations.map((l) => [l.city, l.country, l.address, l.main]), [['Lalitpur', 'Nepal', 'Office', true]])
  assert.equal(moved.phone, undefined, 'the old flat fields are dropped')
  assert.deepEqual(changes(START, moved), [], 'reading old content in the new shape is not a change')
  moved.contacts[1] = { ...moved.contacts[1], value: '+977-9800000002' }
  assert.deepEqual(changes(START, moved), ['Contacts: emails and phones'])
  assert.deepEqual(changes(START, { ...START, team: [START.team[1], START.team[0]] }), ['Team: new order'])
  assert.deepEqual(changes(START, { ...START, team: [START.team[0]] }), ['Team: removed Bina Two'])

  const body = Buffer.from('--xx\r\nContent-Disposition: form-data; name="a"\r\n\r\none\r\n--xx\r\nContent-Disposition: form-data; name="f"; filename="p.png"\r\n\r\n\r\nbin\r\n--xx--\r\n')
  const req = Object.assign([body], { headers: { 'content-type': 'multipart/form-data; boundary=xx', 'content-length': body.length } })
  const { fields, files } = await readMultipart(req, 1000, Error)
  assert.equal(fields.a, 'one')
  assert.equal(files.f.data.toString(), '\r\nbin', 'file bytes are kept exactly, even a leading line break')
})

test('without a GitHub key the page says publishing is not set up', async () => {
  const b = await signIn('ramesh', plainPort)
  const r = await b.go('/content')
  assert.equal(r.status, 200)
  assert.match(r.text, /Publishing isn&#39;t set up yet|Publishing isn't set up yet/)
})

let editor, admin

test('an editor loads the live content and saves drafts', async () => {
  editor = await signIn('sita')
  let r = await editor.go('/content')
  assert.equal(r.status, 200)
  assert.match(r.text, /Load the live content/)
  r = await editor.go('/content/company')
  assert.equal(r.location, '/content', 'nothing to edit before loading')

  r = await editor.go('/content')
  r = await editor.go('/content/load', { form: { csrf: editor.csrf(r.text) } })
  assert.equal(r.status, 200)
  assert.match(r.text, /No unpublished changes/)
  assert.equal(draft().phone, '+977-1')

  r = await editor.go('/content/contacts')
  const csrf = editor.csrf(r.text)
  assert.match(r.text, /value="\+977-1"/)
  r = await editor.go('/content/contacts', { form: { csrf, rows: '5', c0_type: 'email', c0_group: 'general', c0_value: 'not an email' } })
  assert.equal(r.status, 400, 'emails are checked')
  r = await editor.go('/content/contacts', { form: { csrf, rows: '5', c0_type: 'phone', c0_group: 'general', c0_value: 'call me' } })
  assert.equal(r.status, 400, 'phones are checked')
  r = await editor.go('/content/contacts', { form: { csrf, rows: '5', c0_type: 'email', c0_group: 'general', c0_value: 'hello@ioxet.com', c1_type: 'phone', c1_group: 'general', c1_value: '+977-9800000002', c2_type: 'email', c2_group: 'sales', c2_value: 'Sales@IOXET.com', c3_type: 'phone', c3_group: 'support', c3_value: '+977-9800000009', c3_remove: '1' } })
  assert.equal(r.status, 200)
  assert.deepEqual(draft().contacts, [
    { type: 'email', group: 'general', value: 'hello@ioxet.com', at: null },
    { type: 'phone', group: 'general', value: '+977-9800000002', at: null },
    { type: 'email', group: 'sales', value: 'sales@ioxet.com', at: null },
  ])
  assert.equal(draft().phone, undefined, 'saving moves the draft to the new shape')
  assert.match(r.text, /1 unpublished change/)
  assert.match(r.text, /Contacts: emails and phones/)
  assert.doesNotMatch(r.text, /Publish to ioxet.com/, 'editors do not publish')

  r = await editor.go('/content/contacts', { form: { csrf, rows: '1' } })
  assert.match(r.text, /Contacts: add at least one email/, 'with no email the site cannot be published')
  r = await editor.go('/content/contacts', { form: { csrf, rows: '3', c0_type: 'email', c0_group: 'general', c0_value: 'hello@ioxet.com', c1_type: 'phone', c1_group: 'general', c1_value: '+977-9800000002', c2_type: 'email', c2_group: 'sales', c2_value: 'sales@ioxet.com' } })

  r = await editor.go('/content/company')
  assert.match(r.text, /<option value="Nepal" selected>Nepal<\/option>/)
  const base = { csrf, count: '1', generalName: 'IOXET', founded: '2025', teamSize: '13+', main: '0', loc0_id: 'l1', loc0_legalName: 'IOXET Labs Pvt. Ltd.', loc0_country: 'Nepal', loc0_city: 'Lalitpur', loc0_address: 'Office' }
  r = await editor.go('/content/company', { form: { ...base, loc0_state: 'California' } })
  assert.equal(r.status, 400, "a US state isn't a province of Nepal")
  assert.match(r.text, /province of Nepal/)
  r = await editor.go('/content/company', { form: { ...base, generalName: '' } })
  assert.equal(r.status, 400, 'the general name is needed')
  r = await editor.go('/content/company', { form: { ...base, loc0_state: 'Bagmati', description: 'AI products from Nepal.', loc1_legalName: 'IOXET Inc.', loc1_name: 'US office', loc1_country: 'United States', loc1_state: 'Delaware', loc1_city: 'Wilmington', loc1_zip: '19801' } })
  assert.equal(r.status, 200)
  let locs = draft().locations
  assert.deepEqual(locs.map((l) => [l.city, l.state, l.main]), [['Lalitpur', 'Bagmati', true], ['Wilmington', 'Delaware', false]])
  assert.equal(draft().description, 'AI products from Nepal.')
  assert.match(locs[1].id, /^[a-z0-9]{2,12}$/)

  r = await editor.go('/content/contacts')
  assert.match(r.text, /All locations/)
  r = await editor.go('/content/contacts', { form: { csrf, rows: '4', c0_type: 'email', c0_group: 'general', c0_value: 'hello@ioxet.com', c1_type: 'phone', c1_group: 'general', c1_value: '+977-9800000002', c2_type: 'email', c2_group: 'sales', c2_value: 'sales@ioxet.com', c3_type: 'phone', c3_group: 'sales', c3_value: '+1 302 555 0100', c3_at: locs[1].id } })
  assert.equal(draft().contacts[3].at, locs[1].id)
  r = await editor.go('/content/company', { form: { ...base, count: '2', loc0_state: 'Bagmati', description: 'AI products from Nepal.', loc1_id: locs[1].id, loc1_legalName: 'IOXET Inc.', loc1_country: 'United States', loc1_city: 'Wilmington', loc1_remove: '1' } })
  assert.equal(r.status, 200)
  assert.equal(draft().locations.length, 1)
  assert.equal(draft().contacts[3].at, null, "a removed location's contacts move to all locations")
  r = await editor.go('/content/contacts', { form: { csrf, rows: '3', c0_type: 'email', c0_group: 'general', c0_value: 'hello@ioxet.com', c1_type: 'phone', c1_group: 'general', c1_value: '+977-9800000002', c2_type: 'email', c2_group: 'sales', c2_value: 'sales@ioxet.com' } })

  r = await editor.go('/content/social')
  assert.match(r.text, /X \(Twitter\)/)
  r = await editor.go('/content/social', { form: { csrf, rows: '3', s0_platform: 'linkedin', s0_url: 'javascript:alert(1)' } })
  assert.equal(r.status, 400, 'links must be https')
  r = await editor.go('/content/social', { form: { csrf, rows: '3', s0_platform: 'linkedin', s0_url: 'https://linkedin.com.evil.example/x' } })
  assert.equal(r.status, 400, "a link must be on the platform's own site")
  assert.match(r.text, /isn&#39;t a LinkedIn address|isn't a LinkedIn address/)
  r = await editor.go('/content/social', { form: { csrf, rows: '3', s0_platform: 'linkedin', s0_url: 'https://www.linkedin.com/company/ioxet/', s1_platform: 'github', s1_url: 'https://github.com/ioxet' } })
  assert.equal(r.status, 200)
  assert.deepEqual(draft().socials, [{ platform: 'linkedin', url: 'https://www.linkedin.com/company/ioxet/' }, { platform: 'github', url: 'https://github.com/ioxet' }])
  r = await editor.go('/content/publish', { form: { csrf } })
  assert.equal(r.status, 403)

  r = await editor.go('/content/calculator')
  r = await editor.go('/content/calculator', { form: { csrf, amigaaMonthlyPrice: '10,000' } })
  assert.equal(r.status, 200)
  assert.equal(draft().amigaaMonthlyPrice, 10000)
  r = await editor.go('/content/amigaa')
  assert.equal(r.status, 303)
})

test('products and services: the standard list, add, refuse clashes, draft, reorder, remove', async () => {
  let r = await editor.go('/content/offerings')
  assert.equal(r.status, 200)
  assert.match(r.text, /Amigaa/)
  assert.match(r.text, /Setup and training/)
  const csrf = editor.csrf(r.text)
  // Amigaa starts from the facts saved before (its website and price).
  r = await editor.go('/content/offerings/amigaa')
  assert.match(r.text, /https:\/\/www\.amigaa\.com/)
  assert.doesNotMatch(r.text, /name="slug"/, "a core product's address is fixed")
  r = await editor.go('/content/offerings/amigaa', { form: { csrf, name: 'Amigaa', one_liner: 'AI chatbots.', external_url: 'https://www.amigaa.com', trial: 'Free 30-day pilot', attr_label0: 'Price', attr_value0: 'NPR 10,000 a month', kind: 'service', status: 'draft', slug: 'elsewhere' } })
  assert.equal(r.status, 200)
  let a = draft().offerings.find((o) => o.id === 'amigaa')
  assert.deepEqual([a.kind, a.status, a.slug, a.trial], ['product', 'live', 'amigaa', 'Free 30-day pilot'])

  r = await editor.go('/content/offerings/new', { form: { csrf, kind: 'product', status: 'live', name: 'About', one_liner: 'Clash.' } })
  assert.equal(r.status, 400, 'a product cannot take a page the site already has')
  r = await editor.go('/content/offerings/new', { form: { csrf, kind: 'product', status: 'live', name: 'Taraju', one_liner: 'Scales.', external_url: 'javascript:alert(1)' } })
  assert.equal(r.status, 400)
  r = await editor.go('/content/offerings/new', { form: { csrf, kind: 'product', status: 'live', name: 'Taraju', one_liner: 'Scales.', features: 'Fast: Very.\n\nSafe', attr_label0: 'Languages' } })
  assert.equal(r.status, 400, 'an attribute needs a value')
  r = await editor.go('/content/offerings/new', { form: { csrf, kind: 'service', status: 'draft', name: 'Data Migration!', one_liner: 'We move your data.', features: 'Fast: Very.\n\nSafe' } })
  assert.equal(r.status, 200)
  const added = draft().offerings.at(-1)
  assert.deepEqual([added.kind, added.status, added.slug, added.features], ['service', 'draft', 'data-migration', ['Fast: Very.', 'Safe']])
  r = await editor.go('/content/offerings/new', { form: { csrf, kind: 'service', name: 'Data migration', one_liner: 'Again.' } })
  assert.equal(r.status, 400, 'two services cannot share an address')

  r = await editor.go(`/content/offerings/${added.id}/up`, { form: { csrf } })
  const services = draft().offerings.filter((o) => o.kind === 'service').map((o) => o.name)
  assert.deepEqual(services, ['Data Migration!', 'Setup and training'], 'moving up passes the products')
  r = await editor.go('/content')
  assert.match(r.text, /Products and Services: added Data Migration!/)
  r = await editor.go('/content/offerings/oneerp/remove', { form: { csrf } })
  assert.equal(r.status, 400, 'OneERP stays')
  r = await editor.go(`/content/offerings/${added.id}/remove`, { form: { csrf } })
  assert.equal(r.status, 200)
  assert.ok(!draft().offerings.some((o) => o.id === added.id))
})

test('use cases: half-filled rows are refused, empty rows are dropped', async () => {
  let r = await editor.go('/content/use-cases')
  const csrf = editor.csrf(r.text)
  r = await editor.go('/content/use-cases', { form: { csrf, product0: 'Amigaa', automated0: 'Answers on Messenger' } })
  assert.equal(r.status, 400)
  r = await editor.go('/content/use-cases', { form: { csrf, product0: 'OneERP', who0: 'A distributor in Lalitpur', automated0: 'Billing and stock', result0: 'Month-end in one day', product1: 'Amigaa' } })
  assert.equal(r.status, 200)
  assert.deepEqual(draft().useCases, [{ product: 'OneERP', who: 'A distributor in Lalitpur', automated: 'Billing and stock', result: 'Month-end in one day' }])
})

test('team: add with a photo, refuse a non-picture, reorder and remove', async () => {
  let r = await editor.go('/content/team/new')
  const csrf = editor.csrf(r.text)
  r = await editor.go('/content/team/new', { multipart: { csrf, name: 'Chandra Three', position: 'Designer', bio: '', links: '', photo: { filename: 'evil.png', data: Buffer.from('<svg/>') } } })
  assert.equal(r.status, 400)
  assert.match(r.text, /WebP, JPEG or PNG/)
  r = await editor.go('/content/team/new', { multipart: { csrf, name: 'Chandra Three', position: 'Designer', bio: 'Designs things.', links: 'https://www.linkedin.com/in/chandra/', photo: { filename: 'me.png', data: PNG } } })
  assert.equal(r.status, 200)
  const added = draft().team[2]
  assert.match(added.photo, /^chandra-three-[0-9a-f]{6}\.png$/)
  assert.deepEqual(added.links, ['https://www.linkedin.com/in/chandra/'])
  r = await editor.go(`/content/photo/${added.photo}`)
  assert.equal(r.status, 200)
  assert.equal(r.headers['content-type'], 'image/png')
  assert.ok(r.raw.equals(PNG))

  r = await editor.go('/content/team/2/up', { form: { csrf } })
  assert.equal(draft().team[1].name, 'Chandra Three')
  r = await editor.go('/content/team/2/remove', { form: { csrf } })
  assert.deepEqual(draft().team.map((m) => m.name), ['Asha One', 'Chandra Three'])

  r = await editor.go('/content/team/0', { multipart: { csrf, name: 'Asha One', position: 'Founder and CEO', bio: 'Bio one.', links: '' } })
  assert.equal(draft().team[0].photo, 'asha.webp', 'saving without a new photo keeps the current one')
})

test('team: role (Leader or General) and station (office), following the main office by default', async () => {
  const keep = db.prepare('SELECT draft FROM content_state').get().draft
  const d = JSON.parse(keep)
  const n = (d.team || []).length
  d.locations = [
    { id: 'l1', legalName: 'IOXET Labs Pvt. Ltd.', name: null, country: 'Nepal', state: null, city: 'Lalitpur', address: null, zip: null, main: true },
    { id: 'l2', legalName: 'Sample Inc.', name: null, country: 'United States', state: 'Delaware', city: 'Wilmington', address: null, zip: null, main: false },
  ]
  db.prepare('UPDATE content_state SET draft = ?').run(JSON.stringify(d))
  let r = await editor.go('/content/team/new')
  const csrf = editor.csrf(r.text)
  assert.match(r.text, /name="role" value="leader" checked/, 'a new person starts as a Leader')
  assert.match(r.text, /<option value="l1" selected>Lalitpur, Nepal \(main\)<\/option>/, 'the main office is chosen by default')
  r = await editor.go('/content/team/new', { multipart: { csrf, name: 'Dev Four', position: 'Developer', role: 'general', station: 'l2', bio: '', links: '' } })
  assert.equal(r.status, 200)
  assert.match(r.text, /<th>Role<\/th><th>Station<\/th>/)
  assert.match(r.text, /Wilmington, Delaware|Wilmington, United States/)
  let m = draft().team[n]
  assert.equal(m.role, 'general')
  assert.equal(m.station, 'l2')
  r = await editor.go(`/content/team/${n}`, { multipart: { csrf, name: 'Dev Four', position: 'Developer', role: 'boss', station: 'nowhere', bio: '', links: '' } })
  m = draft().team[n]
  assert.equal(m.role, 'leader', 'an unknown role falls back to Leader')
  assert.equal(m.station, null, 'an unknown office means the main one')
  assert.ok(changes(normalize(JSON.parse(keep)), normalize(draft())).includes('Team: added Dev Four'))
  db.prepare('UPDATE content_state SET draft = ?').run(keep)
})

test('team helpers: icons from profile links, groups and stations', () => {
  assert.equal(T.linkPlatform('https://www.linkedin.com/in/x/').key, 'linkedin')
  assert.equal(T.linkPlatform('https://x.com/abc').key, 'x')
  assert.equal(T.linkPlatform('https://evil-linkedin.com/in/x'), null)
  assert.equal(T.linkPlatform('not a link'), null)
  const c = { locations: [{ id: 'a', city: 'Lalitpur', country: 'Nepal', main: true }, { id: 'b', city: 'Wilmington', country: 'United States' }] }
  assert.equal(T.stationPlace(c, { station: 'b' }), 'Wilmington, United States')
  assert.equal(T.stationPlace(c, { station: 'gone' }), 'Lalitpur, Nepal')
  assert.equal(T.stationPlace(c, {}), 'Lalitpur, Nepal')
  const g = T.teamGroups([{ name: 'A' }, { name: 'B', role: 'general' }, { name: 'C', role: 'leader' }])
  assert.deepEqual(g.leaders.map((m) => m.name), ['A', 'C'])
  assert.deepEqual(g.general.map((m) => m.name), ['B'])
})

test('about page: admins only; text, stats with icons, values and pictures', async () => {
  let r = await editor.go('/content/about')
  assert.equal(r.status, 403, 'editors cannot change the About page')
  r = await editor.go('/content')
  assert.doesNotMatch(r.text, /href="\/content\/about"/)

  admin = await signIn('ramesh')
  r = await admin.go('/content')
  assert.match(r.text, /About page/)
  assert.match(r.text, /Shows the standard text/)
  r = await admin.go('/content/about')
  assert.equal(r.status, 200)
  assert.match(r.text, /We build software that does real work\./)
  assert.match(r.text, /value="Founded"/)
  assert.match(r.text, /name="st0_icon" value="calendar" checked/, 'the standard stats come with icons')
  const csrf = admin.csrf(r.text)
  const form = {
    csrf, vrows: '6',
    hero_kicker: 'About', hero_heading: 'Software that works.', hero_lead: 'We make Amigaa and OneERP.',
    st0_icon: 'calendar', st0_label: 'Founded', st0_value: '2025',
    st1_icon: '<svg onload=x>', st1_label: 'Team', st1_value: '13+',
    st2_icon: 'globe', st2_label: 'Customers', st2_value: '',
    mission_heading: 'Our mission', mission_text: 'Make work easier.',
    vision_heading: 'Our vision', vision_text: 'Lead the way.',
    values_heading: 'Our core values', values_intro: '',
    va0_icon: 'heart', va0_title: 'Care', va0_text: 'We care.',
    va3_icon: 'star', va3_title: 'Quality', va3_text: '',
    mission_image: { filename: 'evil.png', data: Buffer.from('<svg/>') },
  }
  r = await admin.go('/content/about', { multipart: form })
  assert.equal(r.status, 400)
  assert.match(r.text, /WebP, JPEG or PNG/)
  assert.match(r.text, /Fill in both the header and the content/)
  assert.match(r.text, /Fill in both the title and the text/)
  assert.equal(draft().about, undefined, 'nothing saved')

  form.st2_value = '40+'
  form.va3_text = 'We test everything.'
  form.mission_image = { filename: 'm.png', data: PNG }
  r = await admin.go('/content/about', { multipart: form })
  assert.equal(r.status, 200)
  const a = draft().about
  assert.equal(a.hero.heading, 'Software that works.')
  assert.deepEqual(a.stats.map((x) => [x.icon, x.label, x.value]), [['calendar', 'Founded', '2025'], [null, 'Team', '13+'], ['globe', 'Customers', '40+']], 'an unknown icon is dropped, never stored')
  assert.deepEqual(a.values.items.map((x) => x.title), ['Care', 'Quality'])
  assert.match(a.mission.image, /^about_mission-[0-9a-f]{6}\.png$/)
  assert.equal(a.vision.image, null)
  r = await admin.go(`/content/photo/${a.mission.image}`)
  assert.equal(r.headers['content-type'], 'image/png')
  r = await admin.go('/content')
  assert.match(r.text, /About: top section/)
  assert.match(r.text, /About: mission/)

  // Saving again without a picture keeps it; ticking Remove drops it.
  r = await admin.go('/content/about', { multipart: { ...form, mission_image: '' } })
  assert.equal(draft().about.mission.image, a.mission.image)
  const tooMany = { ...form, mission_image: '' }
  for (let i = 0; i < 9; i++) Object.assign(tooMany, { [`st${i}_label`]: `L${i}`, [`st${i}_value`]: `${i}` })
  r = await admin.go('/content/about', { multipart: tooMany })
  assert.equal(draft().about.stats.length, 6, 'at most six stats')
})

test('an admin publishes everything in one commit to main', async () => {
  admin = await signIn('ramesh')
  let r = await admin.go('/content')
  assert.match(r.text, /Publish to ioxet.com/)
  assert.match(r.text, /Team: removed Bina Two/)
  const photo = draft().team[1].photo
  r = await admin.go('/content/publish', { form: { csrf: admin.csrf(r.text) } })
  assert.equal(r.status, 200)
  assert.match(r.text, /Published/)
  assert.match(r.text, /ioxet.com is updated/)

  const live = JSON.parse(gh.blobs.get(gh.files.get('content/site.json')))
  assert.equal(live.contacts[1].value, '+977-9800000002')
  assert.equal(live.phone, undefined, 'the published file has the new shape')
  assert.equal(live.description, 'AI products from Nepal.')
  assert.equal(live.team[1].photo, photo)
  assert.ok(gh.files.has(`src/img/team/${photo}`), 'the new photo is in the same commit')
  const about = live.about
  assert.equal(about.hero.heading, 'Software that works.')
  assert.ok(gh.files.has(`src/img/about/${about.mission.image}`), 'the About picture goes in its own folder')
  assert.match(gh.commits.get(gh.head).message, /^Site content: .*Contacts: emails and phones/)
  assert.match(gh.commits.get(gh.head).message, /by ramesh\.$/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM content_photos').get().n, 0)

  r = await admin.go('/content')
  assert.match(r.text, /No unpublished changes/)
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE action = 'content-published'").get())
})

test('a change made on GitHub meanwhile is never overwritten', async () => {
  gh.put('content/site.json', JSON.stringify({ ...START, phone: 'changed on GitHub' }, null, 2))
  let r = await admin.go('/content/contacts')
  const csrf = admin.csrf(r.text)
  await admin.go('/content/contacts', { form: { csrf, rows: '2', c0_type: 'email', c0_group: 'general', c0_value: 'hello@ioxet.com', c1_type: 'phone', c1_group: 'general', c1_value: '+977-9800000003' } })
  const head = gh.head
  r = await admin.go('/content/publish', { form: { csrf } })
  assert.equal(r.status, 502)
  assert.match(r.text, /changed on GitHub since you started/)
  assert.equal(gh.head, head, 'nothing was committed')

  r = await admin.go('/content/load', { form: { csrf } })
  assert.equal(r.location, '/content', 'loading again needs a tick while there are changes')
  assert.equal(draft().contacts[1].value, '+977-9800000003')
  r = await admin.go('/content/load', { form: { csrf, confirm: 'yes' } })
  assert.match(r.text, /No unpublished changes/)
  assert.equal(draft().phone, 'changed on GitHub')
})

test('other pages: the text format makes safe HTML, and forms are checked', async () => {
  const OP = await import('../lib/otherpages.mjs')
  const html = OP.renderBody('## Head <b>\n\nA **bold** [link](/privacy/) and [ext](https://example.com) and [bad](javascript:alert(1)).\n\n- one\n- two <script>\n\n### Small', (p) => '../' + p)
  assert.match(html, /<h2>Head &lt;b&gt;<\/h2>/)
  assert.match(html, /<strong>bold<\/strong>/)
  assert.match(html, /<a href="\.\.\/privacy\/">link<\/a>/)
  assert.match(html, /<a href="https:\/\/example.com" rel="noopener">ext<\/a>/)
  assert.doesNotMatch(html, /href="javascript/)
  assert.match(html, /<ul><li>one<\/li><li>two &lt;script&gt;<\/li><\/ul>/)
  assert.match(html, /<h3>Small<\/h3>/)
  assert.deepEqual(OP.badLinks('[a](http://x.com) [b](/ok/) [c](mailto:hi@ioxet.com) [d](//evil.com)'), ['http://x.com', '//evil.com'])

  const std = OP.legalOf({}, 'terms')
  assert.equal(std.title, 'Terms of Use')
  assert.match(std.body, /laws of the government of Nepal/)
  let { page, errors } = OP.readLegal({ title: 'Terms of Use', body: std.body }, null, '2026-12-17')
  assert.deepEqual(errors, {})
  assert.equal(page.updated, '2026-12-17')
  ;({ page } = OP.readLegal({ title: 'Terms of Use', body: std.body, seo_title: 'Terms' }, { ...page, updated: '2026-12-01' }, '2026-12-20'))
  assert.equal(page.updated, '2026-12-01', 'a search title change alone keeps the date')
  ;({ errors } = OP.readLegal({ title: '', body: '[x](ftp://a)' }, null, '2026-12-17'))
  assert.ok(errors.title && errors.body)

  const f = OP.readFaqs({ q0: 'Second?', a0: 'B', o0: '2', q1: 'First?', a1: 'A', o1: '1', q2: 'Gone?', a2: 'C', rm2: '1', q3: '', a3: '' }, 4)
  assert.deepEqual(f.faqs, [{ q: 'First?', a: 'A' }, { q: 'Second?', a: 'B' }])
  assert.ok(OP.readFaqs({ q0: 'Only a question' }, 1).errors[0])
})

test('other pages: admins and editors edit and publish them alone; other roles cannot', async () => {
  const sita = await signIn('sita')
  let r = await sita.go('/content')
  assert.match(r.text, /Other pages/)
  const csrf = sita.csrf(r.text)
  // An unpublished change elsewhere, which must stay a draft.
  await sita.go('/content/contacts', { form: { csrf, rows: '2', c0_type: 'email', c0_group: 'general', c0_value: 'hello@ioxet.com', c1_type: 'phone', c1_group: 'general', c1_value: '+977-9800000077' } })

  r = await sita.go('/content/other')
  assert.equal(r.status, 200)
  assert.match(r.text, /Text from the old site/)
  r = await sita.go('/content/other/terms')
  assert.match(r.text, /Agreement Overview/)
  r = await sita.go('/content/other/terms', { form: { csrf, title: 'Terms of Use', body: 'Bad [link](http://insecure.test)' } })
  assert.equal(r.status, 400)
  r = await sita.go('/content/other/terms', { form: { csrf, title: 'Terms of Use', intro: 'Short.', body: '## One\n\nText.' } })
  assert.equal(r.status, 200)
  assert.equal(draft().pages.terms.body, '## One\n\nText.')
  assert.match(draft().pages.terms.updated, /^\d{4}-\d{2}-\d{2}$/)
  r = await sita.go('/content/other/faqs', { form: { csrf, rows: '3', q0: 'Is there a trial?', a0: 'Ask us.', o0: '1' } })
  assert.equal(r.status, 200)
  assert.match(r.text, /Terms of Use/)
  assert.match(r.text, /FAQs/)
  assert.match(r.text, /Publish other pages/)

  r = await sita.go('/content/other/publish', { form: { csrf } })
  assert.equal(r.status, 200)
  assert.match(r.text, /Published/)
  const live = JSON.parse(gh.blobs.get(gh.files.get('content/site.json')))
  assert.equal(live.pages.terms.body, '## One\n\nText.')
  assert.deepEqual(live.faqs, [{ q: 'Is there a trial?', a: 'Ask us.' }])
  assert.equal(live.phone, 'changed on GitHub', 'the unpublished contacts change was not published')
  assert.equal(live.contacts, undefined)
  assert.match(gh.commits.get(gh.head).message, /^Other pages: Terms of Use, FAQs/)
  assert.match(gh.commits.get(gh.head).message, /by sita\.$/)
  r = await sita.go('/content')
  assert.match(r.text, /1 unpublished change/, 'the contacts change is still waiting')
  assert.doesNotMatch(r.text, /Other pages: /)

  // Someone with another role (hr) can't open them.
  db.prepare(`INSERT INTO users (username, name, role, pw_hash, must_change_pw, totp_secret, totp_enabled, created_at)
              VALUES ('hari', 'hari', 'hr', ?, 0, ?, 1, ?)`).run(await hashPassword('a long test password 1'), (secrets.hari = newSecret()), clock)
  const hari = await signIn('hari')
  r = await hari.go('/content/other')
  assert.equal(r.status, 403)
})

test('products and services helpers: standard list, facts for the home page, lines', async () => {
  const OF = await import('../lib/offerings.mjs')
  const old = { amigaaUrl: 'https://www.amigaa.com', amigaaPricing: 'NPR 10,000 a month', oneErpStartUrl: 'https://oneerpx.com/start' }
  const list = OF.offeringsOf(old)
  assert.deepEqual(list.map((o) => OF.pathOf(o)), ['amigaa/', 'oneerp/', 'services/setup-and-training/'])
  assert.equal(OF.attrOf(list[0], 'price'), 'NPR 10,000 a month')
  assert.deepEqual(OF.productFacts(old), {}, 'before the list is saved, the old facts stand')
  const saved = { ...old, offerings: list.map((o) => (o.id === 'oneerp' ? { ...o, attributes: [{ label: 'Price', value: 'From NPR 2,000' }] } : o)) }
  assert.equal(OF.productFacts(saved).oneErpPricing, 'From NPR 2,000')
  assert.equal(OF.productFacts(saved).oneErpStartUrl, 'https://oneerpx.com/start')
  assert.deepEqual(OF.splitLine('Captures leads: Chats become leads.'), ['Captures leads', 'Chats become leads.'])
  assert.deepEqual(OF.splitLine('No heading here'), [null, 'No heading here'])
  assert.deepEqual(OF.offeringChanges(old, saved), ['Products and Services: OneERP'])
  assert.deepEqual(OF.offeringProblems({ offerings: list.filter((o) => o.id !== 'oneerp') }), ['Products and Services: OneERP is missing. Load the live content again.'])
})
