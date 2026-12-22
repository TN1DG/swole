'use node'

import { scrypt, timingSafeEqual } from 'node:crypto'
import { v } from 'convex/values'
import { internalAction } from './_generated/server'
import { isLegacyScryptHash } from './passwordHash'

/**
 * Checks a password against a hash written by Lucia's Scrypt, the library
 * default before convex/passwordHash.ts.
 *
 * This runs in the Node runtime because Node's scrypt is native: ~120ms on a
 * real deployment, where the pure-JS version takes 14.5s and cannot fit in the
 * one-second mutation the auth library would run it in. Only
 * convex/passwordUpgrade.ts calls it, on sign-in, to move an account onto the
 * new hash.
 *
 * Parameters match Lucia's `Scrypt` exactly: N=16384, r=16, p=1, a 64-byte key,
 * the NFKC-normalised password, and the salt's hex *text* (not its decoded
 * bytes) as the salt.
 */
export const verifyLegacyScrypt = internalAction({
  args: { password: v.string(), hash: v.string() },
  returns: v.boolean(),
  handler: async (_ctx, { password, hash }) => {
    if (!isLegacyScryptHash(hash)) return false
    const [salt, key] = hash.split(':') as [string, string]
    const derived = await new Promise<Buffer>((resolve, reject) => {
      scrypt(
        password.normalize('NFKC'),
        salt,
        64,
        // N * r * 128 = 32 MiB; Node's default memory ceiling is exactly that,
        // which it refuses, so give it headroom.
        { N: 16384, r: 16, p: 1, maxmem: 64 * 1024 * 1024 },
        (err, buf) => (err ? reject(err) : resolve(buf)),
      )
    })
    return timingSafeEqual(derived, Buffer.from(key, 'hex'))
  },
})
