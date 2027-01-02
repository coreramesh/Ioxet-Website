// Password hashing with scrypt from Node's crypto. Stored as scrypt$N$r$p$salt$hash (base64).
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto'

let N = 32768
const R = 8, P = 1, LEN = 32

// The cost for new hashes. Each stored hash keeps its own cost, so old ones still check.
export function setHashCost(n) {
  if (![2048, 4096, 8192, 16384, 32768, 65536].includes(n)) throw new Error(`Unsupported scrypt cost ${n}`)
  N = n
}

const run = (pw, salt, n, r, p, len) =>
  new Promise((res, rej) =>
    scrypt(pw, salt, len, { N: n, r, p, maxmem: 256 * n * r + 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))))

export async function hashPassword(pw) {
  const salt = randomBytes(16)
  const key = await run(String(pw), salt, N, R, P, LEN)
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
}

// When the user name doesn't exist we still hash, so a wrong name takes as long as a wrong password.
let dummy
export async function checkPassword(pw, stored) {
  let real = true
  if (!stored) {
    dummy ||= await hashPassword(randomBytes(24).toString('hex'))
    stored = dummy
    real = false
  }
  const [alg, n, r, p, salt, hash] = String(stored).split('$')
  if (alg !== 'scrypt' || !salt || !hash) return false
  const want = Buffer.from(hash, 'base64')
  const got = await run(String(pw ?? ''), Buffer.from(salt, 'base64'), +n, +r, +p, want.length)
  return timingSafeEqual(want, got) && real
}

// Rules for a new password: 12 to 200 characters, not containing the user name, not one repeated character.
export function passwordProblem(pw, username = '') {
  pw = String(pw ?? '')
  if (pw.length < 12) return 'Use at least 12 characters.'
  if (pw.length > 200) return 'Use at most 200 characters.'
  if (username && pw.toLowerCase().includes(String(username).toLowerCase())) return "Don't include your user name."
  if (/^(.)\1+$/.test(pw)) return 'Use more than one kind of character.'
  return null
}

// A random temporary password an admin gives a new user, who must change it at first sign-in.
export function tempPassword() {
  const s = randomBytes(15).toString('base64url')
  return `${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 15)}`
}
