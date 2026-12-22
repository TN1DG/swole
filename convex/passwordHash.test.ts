import { describe, expect, it } from 'vitest'
import { Scrypt } from 'lucia'
import { hashPassword, isLegacyScryptHash, verifyPassword } from './passwordHash'

describe('passwordHash', () => {
  it('verifies the password it hashed, and nothing else', async () => {
    const hash = await hashPassword('correct horse battery')
    expect(hash).toMatch(/^pbkdf2_sha256\$600000\$[0-9a-f]{32}\$[0-9a-f]{64}$/)
    expect(await verifyPassword('correct horse battery', hash)).toBe(true)
    expect(await verifyPassword('correct horse batterY', hash)).toBe(false)
  })

  it('salts every hash', async () => {
    expect(await hashPassword('same password')).not.toBe(await hashPassword('same password'))
  })

  it('treats differently composed but equivalent Unicode as the same password', async () => {
    // "é" as one code point vs "e" plus a combining accent.
    const hash = await hashPassword('caf\u00e9-password')
    expect(await verifyPassword('cafe\u0301-password', hash)).toBe(true)
  })

  // Old Scrypt hashes must be refused here, not checked: checking one in the
  // auth mutation is what timed out in production. convex/passwordUpgrade.ts
  // handles them in a Node action instead.
  it('refuses an old Scrypt hash instead of trying to check it', async () => {
    const legacy = await new Scrypt().hash('correct horse battery')
    expect(isLegacyScryptHash(legacy)).toBe(true)
    expect(await verifyPassword('correct horse battery', legacy)).toBe(false)
  })

  it('refuses malformed or tampered hashes', async () => {
    const hash = await hashPassword('correct horse battery')
    const [alg, , salt, key] = hash.split('$')
    for (const bad of [
      '',
      'garbage',
      `${alg}$0$${salt}$${key}`,
      `${alg}$99999999$${salt}$${key}`,
      `${alg}$600000$zz$${key}`,
      `${alg}$600000$${salt}$`,
      `bcrypt$600000$${salt}$${key}`,
    ]) {
      expect(await verifyPassword('correct horse battery', bad)).toBe(false)
    }
    expect(isLegacyScryptHash(hash)).toBe(false)
  })
})
