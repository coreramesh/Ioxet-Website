import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { openDb } from '../lib/db.mjs'
import { createApp, readConfig } from '../lib/app.mjs'
import { hashPassword } from '../lib/passwords.mjs'
import { codeAt, stepNow, newSecret } from '../lib/totp.mjs'
import * as P from '../lib/posts.mjs'

const ADMIN = 'http://admin.test'
const REPO = 'owner/site'

// A picture with real PNG width and height (1200 x 630).
const png = (w = 1200, h = 630) => {
  const b = Buffer.alloc(120, 1)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'ascii')
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

test('the text is checked and written out safely', () => {
  const raw = JSON.stringify([
    { t: 'h2', c: [{ x: 'Why <b>this</b>' }] },
    { t: 'p', c: [{ x: 'Read ' }, { x: 'the guide', a: 'javascript:alert(1)' }, { x: ' and ' }, { x: 'our page', a: '/contact/', b: true }, { x: '.' }] },
    { t: 'script', c: [{ x: 'alert(1)' }] },
    { t: 'img', name: 'missing.png', alt: 'x' },
    { t: 'img', name: 'ok-1a2b3c.png', alt: 'A chart "quoted"', caption: 'Figure 1' },
    { t: 'ul', items: [[{ x: 'one' }], [{ x: '' }], [{ x: 'two', i: true, onclick: 'x' }]] },
    { t: 'code', text: '<script>alert(1)</script>\n' },
    { t: 'hr' },
    { t: 'hr' },
    { t: 'table', head: true, rows: [[[{ x: 'Plan' }], [{ x: 'Price' }]], [[{ x: 'Basic' }], [{ x: 'NPR 10,000' }]]] },
  ])
  const { doc, notes, errors } = P.readDoc(raw, new Set(['ok-1a2b3c.png']))
  assert.deepEqual(errors, [])
  assert.deepEqual(doc.map((b) => b.t), ['h2', 'p', 'img', 'ul', 'code', 'hr', 'table'], 'unknown blocks, missing pictures and a second divider are dropped')
  assert.equal(notes.length, 2, 'the bad link and the missing picture are reported')
  assert.ok(doc[1].c.every((r) => r.a !== 'javascript:alert(1)'))
  assert.equal(doc[1].c[0].x, 'Read the guide and ', 'a dropped link leaves its words as plain text')
  assert.deepEqual(doc[3].items.length, 2)
  assert.equal(doc[3].items[1][0].onclick, undefined)
  const html = P.renderDoc(doc, { img: (n) => `img/posts/${n}`, size: () => [800, 400] })
  assert.match(html, /<h2>Why &lt;b&gt;this&lt;\/b&gt;<\/h2>/)
  assert.match(html, /<a href="\/contact\/"><strong>our page<\/strong><\/a>|<strong><a href="\/contact\/">our page<\/a><\/strong>/)
  assert.match(html, /<pre><code>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/code><\/pre>/)
  assert.match(html, /<img src="img\/posts\/ok-1a2b3c.png" alt="A chart &quot;quoted&quot;" width="800" height="400" loading="lazy"/)
  assert.match(html, /<thead><tr><th>Plan<\/th><th>Price<\/th><\/tr><\/thead>/)
  assert.doesNotMatch(html, /<script|javascript:/)
  assert.deepEqual(P.readDoc('not json').errors.length, 1)

  assert.equal(P.safeHref('https://user:pw@example.com'), null)
  assert.equal(P.safeHref('//evil.test'), null)
  assert.equal(P.safeHref('mailto:hello@ioxet.com'), 'mailto:hello@ioxet.com')
  assert.equal(P.safeHref('https://www.amigaa.com'), 'https://www.amigaa.com/')
  assert.deepEqual(P.imageSize(png(1600, 900)), [1600, 900])
  assert.equal(P.imageSize(Buffer.from('<svg/>')), null)
  assert.equal(P.slugify('  How Amigaa answers 1,000 calls!  '), 'how-amigaa-answers-1-000-calls')
  assert.equal(P.autoSummary([{ t: 'p', c: [{ x: 'Short text.' }] }]), 'Short text.')
})

test('the live file keeps other posts and sorts the newest first', () => {
  const a = { id: 1, slug: 'a', category: 'faqs', title: 'A', published: '2026-12-01', body: [] }
  const b = { id: 2, slug: 'b', category: 'general', title: 'B', published: '2026-12-10', body: [] }
  let file = P.withPost(null, 1, a)
  file = P.withPost(file, 2, b)
  assert.deepEqual(file.posts.map((p) => p.id), [2, 1])
  file = P.withPost(file, 1, { ...a, title: 'A2' })
  assert.deepEqual(file.posts.map((p) => p.title), ['B', 'A2'])
  assert.deepEqual(P.withPost(file, 2, null).posts.map((p) => p.id), [1])
  assert.deepEqual(P.postsOf({ posts: [{ ...a, slug: '../x' }, { ...b, category: 'nope' }, a] }).map((p) => p.id), [1], 'bad entries are skipped')
})

// ---------- the admin ----------

const files = new Map()
const commits = []
let head = 0
const json = (status, body) => ({ ok: status < 300, status, json: async () => body })
async function fakeGitHub(url, opts = {}) {
  const u = new URL(url)
  const method = opts.method || 'GET'
  const p = u.pathname.replace(`/repos/${REPO}`, '')
  const body = opts.body ? JSON.parse(opts.body) : null
  if (method === 'GET' && p === '/git/ref/heads/main') return json(200, { object: { sha: `c${head}` } })
  if (method === 'GET' && p.startsWith('/contents/')) {
    const f = files.get(p.slice('/contents/'.length))
    return f == null ? json(404, { message: 'Not Found' }) : json(200, { sha: 'x', content: Buffer.from(f).toString('base64') })
  }
  if (method === 'GET' && p.startsWith('/git/commits/')) return json(200, { tree: { sha: 't' } })
  if (method === 'POST' && p === '/git/blobs') {
    const text = body.encoding === 'base64' ? Buffer.from(body.content, 'base64') : Buffer.from(body.content)
    const sha = `b${commits.length}-${Math.random().toString(36).slice(2)}`
    fakeGitHub.blobs.set(sha, text)
    return json(201, { sha })
  }
  if (method === 'POST' && p === '/git/trees') return json(201, { sha: JSON.stringify(body.tree) })
  if (method === 'POST' && p === '/git/commits') {
    commits.push({ message: body.message, tree: JSON.parse(body.tree) })
    return json(201, { sha: `c${commits.length}` })
  }
  if (method === 'PATCH' && p === '/git/refs/heads/main') {
    head = Number(body.sha.slice(1))
    for (const e of commits[head - 1].tree) files.set(e.path, fakeGitHub.blobs.get(e.sha))
    return json(200, {})
  }
  return json(404, {})
}
fakeGitHub.blobs = new Map()

let server, port, db, clock
const secrets = {}
before(async () => {
  db = openDb(':memory:')
  clock = Date.now()
  const config = { ...readConfig({}), adminOrigin: ADMIN, secureCookie: false, github: { token: 'test-key', repo: REPO, branch: 'main' } }
  server = http.createServer(createApp({ db, config, now: () => clock, log: { error() {} }, fetchImpl: fakeGitHub }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  for (const [username, role, name] of [['ramesh', 'admin', 'Ramesh B'], ['sita', 'editor', 'Sita K'], ['hari', 'hr', 'Hari T']]) {
    secrets[username] = newSecret()
    db.prepare(`INSERT INTO users (username, name, role, pw_hash, must_change_pw, totp_secret, totp_enabled, created_at)
                VALUES (?, ?, ?, ?, 0, ?, 1, ?)`).run(username, name, role, await hashPassword('a long test password 1'), secrets[username], clock)
  }
})
after(() => server.close())

function browser() {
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
      const req = http.request({ host: '127.0.0.1', port, path, method: body ? 'POST' : 'GET',
        headers: { host: 'admin.test', ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': type, origin: ADMIN } : {}) } }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, location: res.headers.location, text: Buffer.concat(chunks).toString('utf8'), raw: Buffer.concat(chunks) }))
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
async function signIn(username) {
  clock += 60000
  const b = browser()
  await b.go('/login', { form: { username, password: 'a long test password 1' } })
  const r = await b.go('/login/code', { form: { code: codeAt(secrets[username], stepNow(clock)) } })
  assert.equal(r.location, '/')
  return b
}
const live = () => JSON.parse(files.get(P.POSTS_PATH).toString())
const BODY = (img) => JSON.stringify([
  { t: 'p', c: [{ x: 'Amigaa answers the phone in Nepali and English.' }] },
  ...(img ? [{ t: 'img', name: img, alt: 'The call screen' }] : []),
  { t: 'h2', c: [{ x: 'How it works' }] },
  { t: 'ol', items: [[{ x: 'A customer calls.' }], [{ x: 'Amigaa answers.' }]] },
])

test('HR writes a post and sends it for review; an editor publishes it', async () => {
  const hr = await signIn('hari')
  let r = await hr.go('/posts')
  assert.equal(r.status, 200)
  assert.match(r.text, /No posts yet/)
  assert.match(r.text, /href="\/posts"[^>]*>Posts/, 'Posts is in the menu for HR')
  r = await hr.go('/posts/new')
  const csrf = hr.csrf(r.text)
  r = await hr.go('/posts/new', { form: { csrf, title: '' } })
  assert.equal(r.status, 400)
  r = await hr.go('/posts/new', { form: { csrf, title: 'How a clinic uses Amigaa', category: 'use-cases' } })
  assert.match(r.location, /^\/posts\/\d+\?n=new$/)
  const id = r.location.match(/\d+/)[0]
  r = await hr.go(`/posts/${id}?n=new`)
  assert.equal(r.status, 200)
  assert.match(r.headers['content-security-policy'], /script-src 'self'/, 'the editor page may run its own script')
  assert.match(r.text, /<script src="\/static\/editor.js\?v=[a-f0-9]+" defer><\/script>/)
  assert.match(r.text, /value="how-a-clinic-uses-amigaa"/)
  assert.doesNotMatch(r.text, /Save and publish/, 'HR does not publish')

  // A picture is uploaded on its own and comes back as JSON.
  r = await hr.go(`/posts/${id}/images`, { multipart: { csrf: 'wrong', image: { filename: 'a.png', data: png() } } })
  assert.equal(r.status, 403)
  r = await hr.go(`/posts/${id}/images`, { multipart: { csrf, image: { filename: 'a.svg', data: Buffer.from('<svg onload=alert(1)>') } } })
  assert.equal(r.status, 400)
  assert.match(JSON.parse(r.text).error, /WebP, JPEG or PNG/)
  r = await hr.go(`/posts/${id}/images`, { multipart: { csrf, image: { filename: 'a.png', data: png() } } })
  assert.equal(r.status, 200)
  const pic = JSON.parse(r.text)
  assert.match(pic.name, /^how-a-clinic-uses-amigaa-[a-f0-9]{6}\.png$/)
  assert.equal(pic.url, `/posts/image/${pic.name}`)
  assert.deepEqual([pic.width, pic.height], [1200, 630])
  r = await hr.go(pic.url)
  assert.equal(r.headers['content-type'], 'image/png')

  const fields = { csrf, title: 'How a clinic uses Amigaa', category: 'use-cases', slug: 'clinic-calls', summary: '', related: 'amigaa', author_name: 'Hari T', body: BODY(pic.name) }
  r = await hr.go(`/posts/${id}`, { multipart: { ...fields, action: 'publish' } })
  assert.equal(r.status, 403)
  r = await hr.go(`/posts/${id}`, { multipart: { ...fields, action: 'review' } })
  assert.equal(r.status, 200)
  assert.match(r.text, /marked ready for review/)
  assert.equal(commits.length, 0, 'nothing reaches GitHub before an editor publishes')

  const editor = await signIn('sita')
  r = await editor.go('/posts?status=review')
  assert.match(r.text, /How a clinic uses Amigaa/)
  r = await editor.go('/posts?status=live')
  assert.match(r.text, /No post matches/)
  r = await editor.go(`/posts/${id}`)
  const ecsrf = editor.csrf(r.text)
  assert.match(r.text, /Save and publish/)
  r = await editor.go(`/posts/${id}`, { multipart: { ...fields, csrf: ecsrf, action: 'publish' } })
  assert.equal(r.status, 200, r.text.match(/class="note[^"]*">([^<]+)/)?.[1])
  assert.match(r.text, /Saved and published/)
  assert.equal(commits.length, 1)
  assert.match(commits[0].message, /^New post: How a clinic uses Amigaa/)
  assert.deepEqual(commits[0].tree.map((e) => e.path).sort(), [P.POSTS_PATH, `${P.POST_IMAGE_DIR}/${pic.name}`].sort(), 'the picture goes with the post')
  let posts = live().posts
  assert.equal(posts.length, 1)
  assert.equal(posts[0].slug, 'clinic-calls')
  assert.equal(posts[0].summary, 'Amigaa answers the phone in Nepali and English.', 'an empty summary uses the first paragraph')
  assert.deepEqual(posts[0].images[pic.name], [1200, 630])
  assert.equal(posts[0].author, 'Hari T')

  // Saving a change without publishing shows the post as changed; publishing again sends no picture twice.
  r = await editor.go(`/posts/${id}`, { multipart: { ...fields, csrf: ecsrf, title: 'How a dental clinic uses Amigaa', action: 'save' } })
  r = await editor.go('/posts?status=changed')
  assert.match(r.text, /How a dental clinic uses Amigaa/)
  r = await editor.go(`/posts/${id}`, { multipart: { ...fields, csrf: ecsrf, title: 'How a dental clinic uses Amigaa', action: 'publish' } })
  assert.equal(commits.length, 2)
  assert.deepEqual(commits[1].tree.map((e) => e.path), [P.POSTS_PATH])
  assert.match(commits[1].message, /^Post updated/)
  posts = live().posts
  assert.equal(posts[0].title, 'How a dental clinic uses Amigaa')

  // A second post by someone else; the list filters by author and category.
  r = await editor.go('/posts/new', { form: { csrf: ecsrf, title: 'Clinic calls', category: 'faqs' } })
  const id2 = r.location.match(/\d+/)[0]
  r = await editor.go(`/posts/${id2}`)
  assert.match(r.text, /value="clinic-calls-2"/, 'a new post gets an address of its own')
  r = await editor.go(`/posts/${id2}`, { multipart: { ...fields, csrf: ecsrf, category: 'faqs', slug: 'clinic-calls', action: 'save' } })
  assert.equal(r.status, 400, 'two posts cannot share an address')
  assert.match(r.text, /Another post already uses this address/)
  const hariId = db.prepare("SELECT id FROM users WHERE username = 'hari'").get().id
  r = await editor.go(`/posts?author=${hariId}`)
  assert.match(r.text, /dental clinic/)
  assert.doesNotMatch(r.text, /clinic-calls-2/)
  r = await editor.go('/posts?category=faqs&sort=title')
  assert.doesNotMatch(r.text, /dental clinic/)

  // HR can't change a post someone else started, or take one off the site.
  r = await hr.go(`/posts/${id2}`, { multipart: { ...fields, csrf, action: 'save' } })
  assert.equal(r.status, 403)
  r = await hr.go(`/posts/${id}/unpublish`, { form: { csrf } })
  assert.equal(r.status, 403)

  // Live posts can't be deleted; once taken off the site they can.
  r = await editor.go(`/posts/${id}/delete`, { form: { csrf: ecsrf, confirm: 'yes' } })
  assert.equal(r.status, 400)
  r = await editor.go(`/posts/${id}/unpublish`, { form: { csrf: ecsrf } })
  assert.match(r.text, /Taken off the site/)
  assert.deepEqual(live().posts, [])
  r = await editor.go(`/posts/${id}/delete`, { form: { csrf: ecsrf } })
  assert.equal(r.status, 400, 'the box must be ticked')
  r = await editor.go(`/posts/${id}/delete`, { form: { csrf: ecsrf, confirm: 'yes' } })
  assert.match(r.text, /Deleted/)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM post_images WHERE post_id = ?').get(id).n, 0, 'its pictures go too')
})

test('the editor script is served from the admin itself', async () => {
  const b = await signIn('ramesh')
  const r = await b.go('/static/editor.js')
  assert.equal(r.status, 200)
  assert.match(r.headers['content-type'], /javascript/)
  assert.match(r.text, /toBlocks/)
})
