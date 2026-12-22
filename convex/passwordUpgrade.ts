import {
  modifyAccountCredentials,
  retrieveAccount,
  type ConvexCredentialsConfig,
  type GenericActionCtxWithAuthConfig,
} from '@convex-dev/auth/server'
import type { Value } from 'convex/values'
import { internal } from './_generated/api'
import type { DataModel } from './_generated/dataModel'
import { isLegacyScryptHash } from './passwordHash'

type Params = Partial<Record<string, Value | undefined>>
type Ctx = GenericActionCtxWithAuthConfig<DataModel>
type Authorize = (params: Params, ctx: Ctx) => Promise<unknown>

/**
 * Moves accounts with an old Scrypt hash onto PBKDF2 the next time they sign
 * in. See convex/passwordHash.ts for why the hash changed.
 *
 * It runs before the library's own sign-in, in the `auth:signIn` action:
 *
 *   1. Look the account up *without* a secret, which skips the in-mutation
 *      password check that times out.
 *   2. If its hash is old Scrypt, check the password in a Node action.
 *   3. If that matches, rewrite the hash as PBKDF2.
 *
 * Then the library's sign-in runs as normal, against a hash it can now check
 * in time. Its rate limit on failed attempts (`maxFailedAttempsPerHour` in
 * convex/auth.ts) still decides the outcome: a wrong password leaves the old
 * hash in place, the new verifier rejects it, and the library records the
 * failure. A right password on an account that is locked out gets upgraded
 * but is still refused, so the upgrade reveals nothing to someone guessing.
 */
async function upgradeLegacyHash(ctx: Ctx, params: Params): Promise<void> {
  const { email, password } = params
  if (params.flow !== 'signIn' || typeof email !== 'string' || typeof password !== 'string') return

  let hash: unknown
  try {
    const { account } = await retrieveAccount(ctx, { provider: 'password', account: { id: email } })
    hash = account.secret
  } catch {
    // No such account. The library's sign-in raises the same error next.
    return
  }
  if (typeof hash !== 'string' || !isLegacyScryptHash(hash)) return

  const matches = await ctx.runAction(internal.legacyPassword.verifyLegacyScrypt, { password, hash })
  if (matches) {
    await modifyAccountCredentials(ctx, { provider: 'password', account: { id: email, secret: password } })
  }
}

/**
 * Wraps a `Password()` provider so sign-in upgrades old hashes first.
 *
 * `Password()` keeps its real `authorize` on an internal `options` field that
 * the library merges over the provider when it starts up. There's no public
 * hook that runs before the password check, so this reaches into that field.
 * `@convex-dev/auth` is pinned to an exact 0.0.x version, and if an upgrade
 * moves the field this throws on deploy rather than quietly skipping the
 * upgrade. The legacy-hash tests in convex/emailAuth.test.ts cover the rest.
 */
export function withLegacyHashUpgrade(provider: ConvexCredentialsConfig): ConvexCredentialsConfig {
  const options = (provider as unknown as { options?: { authorize?: Authorize } }).options
  const authorize = options?.authorize
  if (!options || typeof authorize !== 'function') {
    throw new Error(
      'withLegacyHashUpgrade: Password() no longer exposes options.authorize. ' +
        'Check @convex-dev/auth for a new way to run code before the password check.',
    )
  }
  options.authorize = async (params, ctx) => {
    await upgradeLegacyHash(ctx, params)
    return authorize(params, ctx)
  }
  return provider
}
