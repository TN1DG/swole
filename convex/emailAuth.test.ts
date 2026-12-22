import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportJWK, exportPKCS8, generateKeyPair } from 'jose'
import { Scrypt } from 'lucia'
import { api } from './_generated/api'
import { createBackend } from './test.helpers'

// Unlike every other test file, this one exercises the *real* `auth:signIn`
// action end to end (not just mutations gated by a mocked identity), so it
// needs the same JWT signing keys a real deployment gets from
// scripts/setup-auth-env.mjs — generated once here instead, since these
// never need to be stable across runs.
let jwtPrivateKey: string
let jwks: string
beforeAll(async () => {
  const keys = await generateKeyPair('RS256', { extractable: true })
  jwtPrivateKey = (await exportPKCS8(keys.privateKey)).trimEnd().replace(/\n/g, ' ')
  jwks = JSON.stringify({ keys: [{ use: 'sig', ...(await exportJWK(keys.publicKey)) }] })
})

function mockFetchOk() {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// The email body is plain text: "Your password reset code is 123456. ...".
// Codes are stored hashed at rest (convex/emailAuth.ts never persists them in
// the clear), so tests recover the code the same way a real inbox would:
// from the sent message body.
function extractCode(fetchMock: ReturnType<typeof mockFetchOk>): string {
  const call = fetchMock.mock.calls.at(-1)!
  const body = JSON.parse(call[1].body)
  const match = /code is (\d{6})/.exec(body.text)
  if (!match) throw new Error(`No code found in email body: ${body.text}`)
  return match[1]
}

beforeEach(() => {
  vi.useFakeTimers()
  // Only set on real deployments via scripts/setup-auth-env.mjs; the auth
  // library needs it to build the verification-code URL even though our
  // OTP flow never uses that URL (see convex/emailAuth.ts).
  process.env.SITE_URL = 'http://localhost:5173'
  process.env.CONVEX_SITE_URL = 'http://localhost:5173'
  process.env.RESEND_API_KEY = 'test-key'
  process.env.JWT_PRIVATE_KEY = jwtPrivateKey
  process.env.JWKS = jwks
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete process.env.RESEND_API_KEY
  delete process.env.SITE_URL
  delete process.env.CONVEX_SITE_URL
  delete process.env.JWT_PRIVATE_KEY
  delete process.env.JWKS
})

describe('sign up', () => {
  it('signs in immediately, no verification email sent', async () => {
    const fetchMock = mockFetchOk()
    const t = createBackend()

    // Password() is only configured with `reset` (see convex/auth.ts) — no
    // `verify` — so signUp returns real tokens straight away.
    const result = await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signUp', email: 'alice@test.local', password: 'longenough123' },
    })
    expect(result.tokens).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  // Explicit timeout: this test has to create 21 accounts to trip a limit of
  // 20, and each sign-up runs a real password hash, so it takes ~4.8s of
  // genuine work. That sat 3% under vitest's 5s default, which made it fail
  // intermittently on a loaded machine — a timeout, so the summary reported
  // "1 failed" with no assertion error and no test name. Raise this rather
  // than the global timeout; every other test here finishes in under 700ms,
  // and a 5s default is what catches a genuinely hung one.
  it('throttles a flood of new-account creation app-wide', { timeout: 30_000 }, async () => {
    const t = createBackend()

    // The 'signUp' fixed-window limit (convex/rateLimiter.ts) allows 20
    // new accounts per 10 minutes, app-wide — it fires via
    // callbacks.afterUserCreatedOrUpdated (convex/auth.ts) only for brand
    // new accounts, not ordinary logins.
    for (let i = 0; i < 20; i++) {
      const result = await t.action(api.auth.signIn, {
        provider: 'password',
        params: { flow: 'signUp', email: `flood${i}@test.local`, password: 'longenough123' },
      })
      expect(result.tokens).toBeTruthy()
    }

    await expect(
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { flow: 'signUp', email: 'flood20@test.local', password: 'longenough123' },
      }),
    ).rejects.toThrow(/rate/i)

    // Ordinary sign-in to an already-created account is unaffected.
    const signedIn = await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signIn', email: 'flood0@test.local', password: 'longenough123' },
    })
    expect(signedIn.tokens).toBeTruthy()
  })
})

describe('password reset', () => {
  it('requests a reset code, verifies it, and signs in with the new password', async () => {
    const fetchMock = mockFetchOk()
    const t = createBackend()

    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signUp', email: 'erin@test.local', password: 'originalpass1' },
    })

    // Capture the pre-reset session so we can confirm it gets invalidated.
    const sessionsBefore = await t.run(async (ctx) => {
      const account = await ctx.db
        .query('authAccounts')
        .withIndex('providerAndAccountId', (q) =>
          q.eq('provider', 'password').eq('providerAccountId', 'erin@test.local'),
        )
        .unique()
      return ctx.db
        .query('authSessions')
        .withIndex('userId', (q) => q.eq('userId', account!.userId))
        .collect()
    })
    expect(sessionsBefore.length).toBe(1)

    const started = await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'reset', email: 'erin@test.local' },
    })
    expect(started.tokens ?? null).toBeNull()
    const resetBody = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(resetBody.subject).toMatch(/reset/i)

    const result = await t.action(api.auth.signIn, {
      provider: 'password',
      params: {
        flow: 'reset-verification',
        email: 'erin@test.local',
        code: extractCode(fetchMock),
        newPassword: 'brandnewpass1',
      },
    })
    expect(result.tokens).toBeTruthy()

    // Old password no longer works, new one does.
    await expect(
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { flow: 'signIn', email: 'erin@test.local', password: 'originalpass1' },
      }),
    ).rejects.toThrow()
    const signedInAgain = await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signIn', email: 'erin@test.local', password: 'brandnewpass1' },
    })
    expect(signedInAgain.tokens).toBeTruthy()

    // The session that existed before the reset was invalidated.
    const sessionsAfter = await t.run(async (ctx) => {
      const account = await ctx.db
        .query('authAccounts')
        .withIndex('providerAndAccountId', (q) =>
          q.eq('provider', 'password').eq('providerAccountId', 'erin@test.local'),
        )
        .unique()
      return ctx.db
        .query('authSessions')
        .withIndex('userId', (q) => q.eq('userId', account!.userId))
        .collect()
    })
    expect(sessionsAfter.some((s) => s._id === sessionsBefore[0]._id)).toBe(false)
  })

  it('rejects a wrong reset code', async () => {
    // The stub is still needed (the reset flow sends a mail), but this test
    // asserts on the rejection, not on what was sent.
    mockFetchOk()
    const t = createBackend()

    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signUp', email: 'frank@test.local', password: 'originalpass1' },
    })
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'reset', email: 'frank@test.local' },
    })

    await expect(
      t.action(api.auth.signIn, {
        provider: 'password',
        params: {
          flow: 'reset-verification',
          email: 'frank@test.local',
          code: '000000',
          newPassword: 'brandnewpass1',
        },
      }),
    ).rejects.toThrow(/could not verify code/i)
  })

  it('throttles repeated reset requests for the same email', async () => {
    const fetchMock = mockFetchOk()
    const t = createBackend()

    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signUp', email: 'dave@test.local', password: 'longenough123' },
    })
    expect(fetchMock).not.toHaveBeenCalled()

    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'reset', email: 'dave@test.local' },
    })
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'reset', email: 'dave@test.local' },
    })
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'reset', email: 'dave@test.local' },
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    // 4th send within the 15-minute window is throttled.
    await expect(
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { flow: 'reset', email: 'dave@test.local' },
      }),
    ).rejects.toThrow(/too many/i)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

// Production sign-in broke in December 2026 because the library's pure-JS
// Scrypt stopped fitting in the one-second auth mutation (convex/passwordHash.ts).
// convex-test doesn't enforce that limit, so these tests can't catch the timing
// itself. What they pin is what keeps it from coming back: new hashes are
// PBKDF2, and accounts still on Scrypt can sign in and get moved over.
describe('password hashing', () => {
  async function storedSecret(t: ReturnType<typeof createBackend>, email: string) {
    return t.run(async (ctx) => {
      const account = await ctx.db
        .query('authAccounts')
        .withIndex('providerAndAccountId', (q) =>
          q.eq('provider', 'password').eq('providerAccountId', email),
        )
        .unique()
      return { id: account!._id, secret: account!.secret }
    })
  }

  // Sign up normally, then swap the hash for one Lucia's Scrypt wrote: exactly
  // what an account created before the change looks like.
  async function legacyAccount(t: ReturnType<typeof createBackend>, email: string, password: string) {
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signUp', email, password: 'placeholder-pass' },
    })
    const legacyHash = await new Scrypt().hash(password)
    const { id } = await storedSecret(t, email)
    await t.run((ctx) => ctx.db.patch(id, { secret: legacyHash }))
    return legacyHash
  }

  it('stores new passwords as PBKDF2', async () => {
    const t = createBackend()
    await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signUp', email: 'gina@test.local', password: 'longenough123' },
    })
    expect((await storedSecret(t, 'gina@test.local')).secret).toMatch(/^pbkdf2_sha256\$/)
  })

  it('signs in an account still on the old Scrypt hash, and upgrades it', async () => {
    const t = createBackend()
    await legacyAccount(t, 'hank@test.local', 'oldschoolpass1')

    const result = await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signIn', email: 'hank@test.local', password: 'oldschoolpass1' },
    })
    expect(result.tokens).toBeTruthy()
    expect((await storedSecret(t, 'hank@test.local')).secret).toMatch(/^pbkdf2_sha256\$/)

    // And the upgraded hash keeps working.
    const again = await t.action(api.auth.signIn, {
      provider: 'password',
      params: { flow: 'signIn', email: 'hank@test.local', password: 'oldschoolpass1' },
    })
    expect(again.tokens).toBeTruthy()
  })

  it('refuses a wrong password on an old account and leaves its hash alone', async () => {
    const t = createBackend()
    const legacyHash = await legacyAccount(t, 'ivy@test.local', 'oldschoolpass1')

    await expect(
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { flow: 'signIn', email: 'ivy@test.local', password: 'wrongpassword1' },
      }),
    ).rejects.toThrow()
    expect((await storedSecret(t, 'ivy@test.local')).secret).toBe(legacyHash)
  })

  it('still refuses an unknown email', async () => {
    const t = createBackend()
    await expect(
      t.action(api.auth.signIn, {
        provider: 'password',
        params: { flow: 'signIn', email: 'nobody@test.local', password: 'whatever123' },
      }),
    ).rejects.toThrow()
  })
})
