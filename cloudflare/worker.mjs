// www.ioxet.com on Cloudflare. Does what nginx on the Oracle VM did:
// ioxet.com -> www.ioxet.com, /new-preview/* -> /, headers and caching, plus the contact form.
// Everything else is the static site built into dist/.

import { checkContact, notice } from '../backend/lib/contact.mjs'

const CANONICAL_HOST = 'www.ioxet.com'
// The contact form is handled here and emailed to hello@ioxet.com through Cloudflare Email
// Service (binding CONTACT_EMAIL), so it works without the Oracle VM. See CLOUDFLARE.md.
const CONTACT_TO = 'hello@ioxet.com'
const CONTACT_FROM = { email: 'website@notify.ioxet.com', name: 'IOXET website' }
const SITE_ORIGINS = ['https://www.ioxet.com', 'https://ioxet.com']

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

async function contact(request, env, url) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST', 'Content-Type': 'text/plain' } })
  }
  // Only forms posted from this site (also its workers.dev preview address).
  const origin = request.headers.get('origin')
  if (origin && origin !== url.origin && !SITE_ORIGINS.includes(origin)) return redirect('/contact/problem/', 303)

  // A few messages a minute from one address at most.
  const ip = request.headers.get('cf-connecting-ip') || 'unknown'
  if (env.CONTACT_LIMIT) {
    const { success } = await env.CONTACT_LIMIT.limit({ key: `contact:${ip}` })
    if (!success) return redirect('/contact/busy/', 303)
  }

  const size = Number(request.headers.get('content-length') || 0)
  if (size > 24 * 1024) return redirect('/contact/problem/', 303)
  let form
  try {
    form = Object.fromEntries(await request.formData())
  } catch {
    return redirect('/contact/problem/', 303)
  }

  const { ok, spam, fields } = checkContact(form)
  if (spam) return redirect('/contact/thanks/', 303) // Bots get the same answer and nothing is sent.
  if (!ok) return redirect('/contact/problem/', 303)

  const n = notice(fields, 0, '')
  try {
    await env.CONTACT_EMAIL.send({
      from: CONTACT_FROM,
      to: CONTACT_TO,
      replyTo: { email: fields.email, name: fields.name },
      subject: n.subject,
      text: n.text + `\nSent from ${url.hostname}, ${new Date().toISOString()}\n`,
    })
  } catch (e) {
    console.error(`Contact email failed: ${e?.code || ''} ${e?.message || e}`)
    return redirect('/contact/busy/', 303) // The busy page offers email instead.
  }
  return redirect('/contact/thanks/', 303)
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
    if (url.pathname === '/api/contact') return contact(request, env, url)
    // Never serve hidden files.
    if (/\/\./.test(url.pathname)) return withHeaders(await env.ASSETS.fetch(new URL('/__not-found__/', url)), url)

    return withHeaders(await env.ASSETS.fetch(request), url)
  },
}
