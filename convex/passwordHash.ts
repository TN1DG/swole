/**
 * Password hashing for the Password provider in convex/auth.ts.
 *
 * Why this exists instead of the library default: `@convex-dev/auth` hashes and
 * checks passwords with Lucia's Scrypt, which is plain JavaScript, and it does
 * so *inside a mutation*. Mutations get one second. In December 2026 the Convex
 * runtime started running pure-JS number crunching roughly 40x slower than
 * Node: one Scrypt hash took 14.5s on a real deployment against ~100ms locally.
 * Every sign-in, sign-up and password reset then died at the one-second limit,
 * and the sign-in page reported that as "Wrong email or password".
 *
 * PBKDF2 via Web Crypto runs natively, outside the JS interpreter: 600,000
 * iterations measured 78ms on the same deployment. 600,000 is OWASP's current
 * floor for PBKDF2-HMAC-SHA256.
 *
 * Hashes written before this change are Scrypt (`<salt>:<key>`, both hex).
 * `verifyPassword` deliberately rejects them, because checking one inside a
 * mutation is exactly what times out. convex/passwordUpgrade.ts checks them in
 * a Node action instead and rewrites them in this format on the next sign-in.
 */

const ALGORITHM = 'pbkdf2_sha256'
const ITERATIONS = 600_000
// A stored hash names its own iteration count so it can be raised later
// without breaking existing accounts. The cap only stops a corrupt row from
// pinning a mutation; nothing legitimate is anywhere near it.
const MAX_ITERATIONS = 5_000_000
const SALT_BYTES = 16
const KEY_BITS = 256

// Lucia's Scrypt output: a 16-byte salt and a 64-byte key, hex, colon-joined.
const LEGACY_SCRYPT = /^[0-9a-f]{32}:[0-9a-f]{128}$/

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!
  return diff === 0
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    // NFKC, as Lucia did, so the same typed password always gives the same bytes.
    new TextEncoder().encode(password.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    KEY_BITS,
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const key = await derive(password, salt, ITERATIONS)
  return `${ALGORITHM}$${ITERATIONS}$${toHex(salt)}$${toHex(key)}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 4 || parts[0] !== ALGORITHM) return false
  const iterations = Number(parts[1])
  const salt = fromHex(parts[2]!)
  const expected = fromHex(parts[3]!)
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return false
  if (!salt || !expected || expected.length === 0) return false
  return constantTimeEqual(await derive(password, salt, iterations), expected)
}

export function isLegacyScryptHash(stored: string): boolean {
  return LEGACY_SCRYPT.test(stored)
}
