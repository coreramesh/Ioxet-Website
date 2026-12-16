// Client pages: stand-alone HTML pages made for one client or one pitch, served at
// pages.ioxet.com/<slug>/. A page can be public, or need an access code. Codes are stored only as
// keyed hashes; the code itself is shown once, when it is made.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const MIN = 60 * 1000
export const UNLOCK_MS = 12 * 60 * MIN // how long a correct code keeps a page open in that browser
export const PREVIEW_MS = 15 * MIN // how long an admin's preview link works
export const RESERVED = new Set(['static', 'healthz', 'robots.txt', 'favicon.ico', 'api', 'admin'])

// Lower-case letters, numbers and single dashes, 1 to 60 long.
export const slugProblem = (slug) => {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(slug) || slug.includes('--')) {
    return 'Use lower-case letters, numbers and dashes, like client-name or bank-pitch.'
  }
  if (RESERVED.has(slug)) return 'That address is kept for the system. Pick another.'
  return null
}

export const slugFrom = (title) =>
  String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

// The key that signs unlock cookies and preview links and hashes codes. Made once, kept in the database.
export function pageSecret(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'page_secret'").get()
  if (row) return Buffer.from(row.value, 'base64')
  const fresh = randomBytes(32)
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('page_secret', ?)").run(fresh.toString('base64'))
  return Buffer.from(db.prepare("SELECT value FROM settings WHERE key = 'page_secret'").get().value, 'base64')
}

// Codes look like K7QM-2XRP-9D: no 0/O or 1/I/L, so they're easy to read out over the phone.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newCode() {
  let s = ''
  for (let i = 0; i < 10; i++) s += ALPHABET[randomInt(ALPHABET.length)]
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`
}
export const normalizeCode = (code) =>
  String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').slice(0, 40)
export const hashCode = (secret, code) => createHmac('sha256', secret).update(`code:${normalizeCode(code)}`).digest('hex')

const mac = (secret, text) => createHmac('sha256', secret).update(text).digest('base64url')
const sameText = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

// A signed value: kind.pageId.codeId.expires.mac
export function sign(secret, kind, pageId, codeId, expires) {
  const body = `${kind}.${pageId}.${codeId}.${expires}`
  return `${body}.${mac(secret, body)}`
}
export function verify(secret, kind, token, now) {
  const parts = String(token || '').split('.')
  if (parts.length !== 5 || parts[0] !== kind) return null
  const [, pageId, codeId, expires, sig] = parts
  if (!sameText(sig, mac(secret, parts.slice(0, 4).join('.')))) return null
  if (!(Number(expires) > now)) return null
  return { pageId: Number(pageId), codeId: Number(codeId), expires: Number(expires) }
}

// Whether a code may still open its page.
export const codeState = (c, now) =>
  c.revoked ? 'revoked' : c.expires_at && c.expires_at <= now ? 'expired' : c.max_uses != null && c.uses >= c.max_uses ? 'used' : 'active'

// The page as one HTML document. A full document (with <html> or a doctype) is served as written,
// with the CSS and JavaScript boxes added inside it; anything else is wrapped in a plain document.
export function assemble(page) {
  const css = page.css.trim() ? `<style>\n${page.css}\n</style>` : ''
  const js = page.js.trim() ? `<script>\n${page.js.replace(/<\/script/gi, '<\\/script')}\n</script>` : ''
  const src = page.html
  if (/<!doctype\s+html|<html[\s>]/i.test(src)) {
    let out = src
    if (css) out = /<\/head>/i.test(out) ? out.replace(/<\/head>/i, `${css}\n</head>`) : css + out
    if (js) out = /<\/body>/i.test(out) ? out.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${js}\n</body>`) : out + js
    return out
  }
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
${css}
</head>
<body>
${src}
${js}
</body>
</html>`
}

// Copies the published pages of the old site generator (api.ioxet.com) into this database.
// It only reads from the old site. Links that start with "/" are pointed back at the old address,
// so pictures and files the pages use keep loading from there. Pages whose address is already
// taken here are skipped, so running it twice changes nothing.
export async function importOldPages(db, { base = 'https://api.ioxet.com', fetchImpl = fetch, user = null, now = Date.now() } = {}) {
  const origin = new URL(base).origin
  const res = await fetchImpl(`${origin}/api/sites/?format=json`, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`The old site list answered ${res.status}.`)
  const body = await res.json()
  const list = Array.isArray(body) ? body : body.data || body.results || []
  const done = []
  for (const site of list) {
    const slug = String(site.slug || '').toLowerCase()
    if (!site.is_published || slugProblem(slug)) {
      done.push({ slug, title: site.title, result: 'skipped: not published' })
      continue
    }
    if (db.prepare('SELECT 1 FROM pages WHERE slug = ?').get(slug)) {
      done.push({ slug, title: site.title, result: 'skipped: already here' })
      continue
    }
    const page = await fetchImpl(`${origin}/${encodeURIComponent(slug)}/`, { headers: { accept: 'text/html' } })
    if (!page.ok) {
      done.push({ slug, title: site.title, result: `skipped: the old page answered ${page.status}` })
      continue
    }
    let html = await page.text()
    if (html.length > 5 * 1024 * 1024) {
      done.push({ slug, title: site.title, result: 'skipped: larger than 5 MB' })
      continue
    }
    html = html.replace(/(\s(?:src|href|action|poster)\s*=\s*["'])\/(?!\/)/gi, `$1${origin}/`).replace(/url\((["']?)\/(?!\/)/gi, `url($1${origin}/`)
    db.prepare(`INSERT INTO pages (slug, title, html, published, needs_code, source, created_at, updated_at, updated_by)
                VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)`)
      .run(slug, String(site.title || slug).slice(0, 200), html, site.is_public === false ? 1 : 0, `${origin}/${slug}/`, now, now, user?.id ?? null)
    done.push({ slug, title: site.title, result: site.is_public === false ? 'copied: needs a code (make one for it)' : 'copied' })
  }
  return done
}
