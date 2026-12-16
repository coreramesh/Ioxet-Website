// Time-based one-time codes (RFC 6238, the kind authenticator apps make): SHA-1, 30 seconds, 6 digits.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buf) {
  let bits = 0, value = 0, out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0, value = 0
  const out = []
  for (const ch of clean) {
    value = ((value << 5) | ALPHABET.indexOf(ch)) & 0xffff
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export const newSecret = () => base32Encode(randomBytes(20))

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const off = h[h.length - 1] & 15
  const n = ((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]
  return String(n % 1e6).padStart(6, '0')
}

export const stepNow = (now = Date.now()) => Math.floor(now / 30000)

// Returns the matching time step (one step either side allowed for clock drift), or null.
// The caller stores the step and refuses any step at or before it, so a code works only once.
export function verify(secret, code, lastStep = -1, now = Date.now()) {
  const given = String(code || '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(given)) return null
  const cur = stepNow(now)
  for (const step of [cur - 1, cur, cur + 1]) {
    if (step <= lastStep) continue
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(given))) return step
  }
  return null
}

export const otpauthUri = (secret, account, issuer = 'IOXET Admin') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`

// Groups a secret in fours so it's easier to type into an app: ABCD EFGH ...
export const spaced = (secret) => secret.replace(/(.{4})/g, '$1 ').trim()
