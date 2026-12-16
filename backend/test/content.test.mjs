import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHash } from 'node:crypto'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { codeAt, stepNow, newSecret } from '../lib/totp.mjs'
import { changes, readMultipart, photoType } from '../lib/content.mjs'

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
  assert.deepEqual(changes(START, { ...START, phone: '+977-2' }), ['Company and contact: Phone'])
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

  r = await editor.go('/content/company')
  const csrf = editor.csrf(r.text)
  r = await editor.go('/content/company', { form: { csrf, email: '', phone: '+977-2' } })
  assert.equal(r.status, 400, 'the contact email is required')
  r = await editor.go('/content/company', { form: { csrf, email: 'hello@ioxet.com', phone: '+977-2', linkedin: 'javascript:alert(1)' } })
  assert.equal(r.status, 400, 'links must be https')
  r = await editor.go('/content/company', { form: { csrf, email: 'hello@ioxet.com', phone: '+977-2', address: 'Office', city: 'Lalitpur, Nepal', founded: '2025', teamSize: '13+' } })
  assert.equal(r.status, 200)
  assert.match(r.text, /1 unpublished change/)
  assert.match(r.text, /Company and contact: Phone/)
  assert.doesNotMatch(r.text, /Publish to ioxet.com/, 'editors do not publish')
  r = await editor.go('/content/publish', { form: { csrf } })
  assert.equal(r.status, 403)

  r = await editor.go('/content/amigaa')
  r = await editor.go('/content/amigaa', { form: { csrf, amigaaPricing: 'NPR 10,000 a month', amigaaMonthlyPrice: '10,000', amigaaTrial: 'Free 30-day pilot', amigaaUrl: 'https://www.amigaa.com' } })
  assert.equal(r.status, 200)
  assert.equal(draft().amigaaMonthlyPrice, 10000)
  assert.equal(draft().amigaaTrial, 'Free 30-day pilot')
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
  assert.equal(live.phone, '+977-2')
  assert.equal(live.team[1].photo, photo)
  assert.ok(gh.files.has(`src/img/team/${photo}`), 'the new photo is in the same commit')
  assert.match(gh.commits.get(gh.head).message, /^Site content: .*Phone/)
  assert.match(gh.commits.get(gh.head).message, /by ramesh\.$/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM content_photos').get().n, 0)

  r = await admin.go('/content')
  assert.match(r.text, /No unpublished changes/)
  assert.ok(db.prepare("SELECT 1 FROM audit WHERE action = 'content-published'").get())
})

test('a change made on GitHub meanwhile is never overwritten', async () => {
  gh.put('content/site.json', JSON.stringify({ ...START, phone: 'changed on GitHub' }, null, 2))
  let r = await admin.go('/content/company')
  const csrf = admin.csrf(r.text)
  await admin.go('/content/company', { form: { csrf, email: 'hello@ioxet.com', phone: '+977-3' } })
  const head = gh.head
  r = await admin.go('/content/publish', { form: { csrf } })
  assert.equal(r.status, 502)
  assert.match(r.text, /changed on GitHub since you started/)
  assert.equal(gh.head, head, 'nothing was committed')

  r = await admin.go('/content/load', { form: { csrf } })
  assert.equal(r.location, '/content', 'loading again needs a tick while there are changes')
  assert.equal(draft().phone, '+977-3')
  r = await admin.go('/content/load', { form: { csrf, confirm: 'yes' } })
  assert.match(r.text, /No unpublished changes/)
  assert.equal(draft().phone, 'changed on GitHub')
})
