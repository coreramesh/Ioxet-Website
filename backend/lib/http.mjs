// Small HTTP helpers: form bodies, cookies, security headers, redirects and a rate limiter.

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Reads an application/x-www-form-urlencoded body, refusing anything larger than `limit` bytes.
export async function readForm(req, limit = 16 * 1024) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (type !== 'application/x-www-form-urlencoded') throw new HttpError(415, 'Unsupported form type')
  const declared = Number(req.headers['content-length'] || 0)
  if (declared > limit) throw new HttpError(413, 'Form too large')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'Form too large')
    chunks.push(chunk)
  }
  const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
  const out = {}
  for (const [k, v] of params) if (!(k in out)) out[k] = v
  return out
}

export function parseCookies(req) {
  const out = {}
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const k = part.slice(0, i).trim()
    if (k in out) continue
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim())
    } catch {
      // A cookie we didn't set; ignore it.
    }
  }
  return out
}

// The client address. The server only listens on 127.0.0.1 behind nginx, which sets X-Real-IP.
export const clientIp = (req) =>
  String(req.headers['x-real-ip'] || req.socket.remoteAddress || '').slice(0, 64)

export const agentOf = (req) => String(req.headers['user-agent'] || '').slice(0, 300)

// Admin pages: no scripts at all, styles only from this server, never framed, never cached.
export const ADMIN_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'X-Robots-Tag': 'noindex, nofollow',
  // no-transform stops Cloudflare from rewriting admin pages (its email hiding needs a script,
  // which the admin doesn't allow, so addresses showed as "[email protected]").
  'Cache-Control': 'no-store, no-transform',
}

export function send(res, status, body, headers = {}) {
  if (res.headersSent) return
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body))
  res.writeHead(status, { ...ADMIN_HEADERS, 'Content-Length': buf.length, ...headers })
  res.end(buf)
}

export const html = (res, status, body, headers = {}) =>
  send(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', ...headers })

export function redirect(res, location, headers = {}) {
  if (res.headersSent) return
  res.writeHead(303, { ...ADMIN_HEADERS, Location: location, 'Content-Length': 0, ...headers })
  res.end()
}

// Fixed-window counter in memory. The app runs as one process, so this is enough.
export class RateLimiter {
  constructor() {
    this.buckets = new Map()
  }
  // Counts one hit for `key`. Returns false once more than `max` hits fall in `windowMs`.
  hit(key, max, windowMs, now = Date.now()) {
    let b = this.buckets.get(key)
    if (!b || now - b.start >= windowMs) {
      b = { start: now, count: 0 }
      this.buckets.set(key, b)
    }
    b.count++
    if (this.buckets.size > 50000) this.sweep(now, windowMs)
    return b.count <= max
  }
  sweep(now, windowMs) {
    for (const [k, b] of this.buckets) if (now - b.start >= windowMs) this.buckets.delete(k)
  }
}

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
