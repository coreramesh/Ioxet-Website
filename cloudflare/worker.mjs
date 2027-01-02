// www.ioxet.com on Cloudflare. Does what nginx on the Oracle VM did:
// ioxet.com -> www.ioxet.com, /new-preview/* -> /, the contact form, headers and caching.
// Everything else is the static site built into dist/.

const CANONICAL_HOST = 'www.ioxet.com'
// The admin (and its message store) still runs on the Oracle VM.
const CONTACT_BACKEND = 'https://admin.ioxet.com/api/contact'
const CONTACT_TIMEOUT_MS = 8000

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

const FINGERPRINTED = /^\/((styles\.[0-9a-f]+\.css)|(roi\.[0-9a-f]+\.js)|(motion\.[0-9a-f]+\.js)|fonts\/.+\.woff2)$/i

function redirect(location, status) {
  return new Response(null, { status, headers: { Location: location, 'Cache-Control': 'no-store' } })
}

function withHeaders(response, url) {
  const res = new Response(response.body, response)
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v)
  if (FINGERPRINTED.test(url.pathname) && res.status === 200) {
    res.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  }
  // The workers.dev and preview addresses must never show up in search results.
  if (url.hostname !== CANONICAL_HOST) res.headers.set('X-Robots-Tag', 'noindex')
  return res
}

async function contact(request, env) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST', 'Content-Type': 'text/plain' } })
  }
  const body = await request.arrayBuffer()
  if (body.byteLength > 16 * 1024) return new Response('Too large', { status: 413 })
  const headers = new Headers()
  for (const name of ['content-type', 'origin', 'referer', 'user-agent']) {
    const v = request.headers.get(name)
    if (v) headers.set(name, v)
  }
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) {
    headers.set('X-Real-IP', ip)
    headers.set('X-Visitor-IP', ip)
  }
  headers.set('X-Forwarded-Proto', 'https')
  try {
    // The admin Worker (ioxet-admin) saves the message and emails hello@ioxet.com. Its
    // SiteContact entrypoint is reachable only through this service binding.
    const res = env.ADMIN
      ? await env.ADMIN.fetch(new Request('https://admin.ioxet.com/api/contact', { method: 'POST', headers, body, redirect: 'manual' }))
      : await fetch(CONTACT_BACKEND, {
          method: 'POST', headers, body, redirect: 'manual',
          signal: AbortSignal.timeout(CONTACT_TIMEOUT_MS),
        })
    // The admin answers with a redirect to /contact/thanks/ or /contact/problem/.
    if (res.status >= 500 || res.status === 404) return redirect('/contact/busy/', 303)
    return new Response(null, { status: res.status, headers: { Location: res.headers.get('location') || '/contact/busy/', 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error(`Contact form: ${e?.message || e}`)
    // Admin unreachable: the busy page offers email instead.
    return redirect('/contact/busy/', 303)
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.hostname === 'ioxet.com') {
      url.protocol = 'https:'
      url.hostname = CANONICAL_HOST
      return redirect(url.toString(), 301)
    }
    if (url.pathname === '/new-preview' || url.pathname.startsWith('/new-preview/')) {
      const rest = url.pathname.slice('/new-preview'.length) || '/'
      return redirect(rest + url.search, 301)
    }
    if (url.pathname === '/api/contact') return contact(request, env)
    // Never serve hidden files.
    if (/\/\./.test(url.pathname)) return withHeaders(await env.ASSETS.fetch(new URL('/__not-found__/', url)), url)

    return withHeaders(await env.ASSETS.fetch(request), url)
  },
}
