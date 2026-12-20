import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { DAY_MS } from './fitness'
import { LIMITS } from './validation'
import { asUser, createBackend, createUser, deleteAccountAndPurge, type T } from './test.helpers'

// Puts a blob straight into file storage, standing in for the browser's POST
// to the generated upload URL — same helper shape as avatars.test.ts.
async function storeBlob(t: T, blob: Blob): Promise<Id<'_storage'>> {
  return await t.run(async (ctx) => await ctx.storage.store(blob))
}

function jpegBlob(sizeBytes = 64): Blob {
  return new Blob([new Uint8Array(sizeBytes)], { type: 'image/jpeg' })
}

async function storedFileCount(t: T): Promise<number> {
  return await t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length)
}

describe('logManualEntry', () => {
  it('logs an entry and it shows up in today totals', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, {
      calories: 500,
      proteinG: 40,
      carbsG: 50,
      fatG: 15,
    })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.totals).toMatchObject({ calories: 500, proteinG: 40, carbsG: 50, fatG: 15 })
    expect(today.entries).toHaveLength(1)
    expect(today.entries[0]).toMatchObject({ source: 'manual', status: 'complete' })
  })

  it('sums multiple entries', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, { calories: 300 })
    await user.mutation(api.nutrition.logManualEntry, { calories: 200 })

    expect((await user.query(api.nutrition.getToday, {})).totals.calories).toBe(500)
  })

  it('derives calories from the macros when none are given', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, { proteinG: 40, carbsG: 50, fatG: 20 })

    // 40*4 + 50*4 + 20*9 = 540
    expect((await user.query(api.nutrition.getToday, {})).totals).toMatchObject({
      calories: 540,
      proteinG: 40,
      carbsG: 50,
      fatG: 20,
    })
  })

  it('keeps an explicit calorie count over the macro math', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, { calories: 700, proteinG: 40, fatG: 20 })

    expect((await user.query(api.nutrition.getToday, {})).totals.calories).toBe(700)
  })

  it('does not invent calories for a fiber-only entry', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, { fiberG: 6 })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.totals).toMatchObject({ calories: 0, fiberG: 6 })
    expect(today.entries[0]).toMatchObject({ calories: null })
  })

  // Set when a manual entry comes from the FoodPicker (a food-database pick)
  // rather than hand-typed macros, so "Today's entries" shows its name
  // instead of the generic "Manual entry" fallback.
  it('saves an optional description', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, { description: 'Banana', calories: 105 })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.entries[0]).toMatchObject({ description: 'Banana' })
  })

  it('rejects an empty entry', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    await expect(user.mutation(api.nutrition.logManualEntry, {})).rejects.toThrow(
      /at least one value/i,
    )
  })

  it('rejects an out-of-range value', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    await expect(
      user.mutation(api.nutrition.logManualEntry, { calories: -1 }),
    ).rejects.toThrow(/between/i)
    await expect(
      user.mutation(api.nutrition.logManualEntry, { calories: LIMITS.calories + 1 }),
    ).rejects.toThrow(/between/i)
  })

  it('requires sign-in', async () => {
    const t: T = createBackend()
    await expect(
      t.mutation(api.nutrition.logManualEntry, { calories: 100 }),
    ).rejects.toThrow(/not signed in/i)
  })

  it('caps entries per day', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)

    // Inserted directly rather than looping the real mutation: a loop that
    // long also trips the blanket per-user write budget (rateLimiter.ts
    // userWrite, capacity 60) before it ever reaches this cap, which would
    // test the wrong limit. This puts the account at the cap in one step so
    // only foodLogsPerDay is under test.
    await t.run(async (ctx) => {
      for (let i = 0; i < LIMITS.foodLogsPerDay; i++) {
        await ctx.db.insert('foodLogs', {
          ownerId: userId,
          loggedAt: Date.now(),
          source: 'manual',
          status: 'complete',
          calories: 1,
        })
      }
    })

    await expect(
      user.mutation(api.nutrition.logManualEntry, { calories: 1 }),
    ).rejects.toThrow(/max entries/i)
  })
})

describe('logFood', () => {
  async function seedFood(t: T) {
    return await t.run(async (ctx) =>
      ctx.db.insert('foodDatabase', {
        name: 'Almonds (1 oz)',
        category: 'Nut',
        calories: 164,
        proteinG: 6,
        carbsG: 6,
        fatG: 14,
        fiberG: 3.5,
      }),
    )
  }

  it('logs a database food scaled by servings, named after the food', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const foodId = await seedFood(t)

    await user.mutation(api.nutrition.logFood, { foodId, servings: 1.5 })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.entries[0]).toMatchObject({
      description: 'Almonds (1 oz)',
      servings: 1.5,
      calories: 246,
      proteinG: 9,
      carbsG: 9,
      fatG: 21,
      fiberG: 5.3,
    })
    expect(today.totals).toMatchObject({ calories: 246, proteinG: 9, fatG: 21 })
  })

  it('rejects servings outside the allowed range', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const foodId = await seedFood(t)

    await expect(user.mutation(api.nutrition.logFood, { foodId, servings: 0 })).rejects.toThrow(/Servings/)
    await expect(
      user.mutation(api.nutrition.logFood, { foodId, servings: LIMITS.foodServingsMax + 1 }),
    ).rejects.toThrow(/Servings/)
    await expect(user.mutation(api.nutrition.logFood, { foodId, servings: NaN })).rejects.toThrow(/Servings/)
  })

  it('rejects a food that no longer exists', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const foodId = await seedFood(t)
    await t.run(async (ctx) => ctx.db.delete(foodId))

    await expect(user.mutation(api.nutrition.logFood, { foodId, servings: 1 })).rejects.toThrow(
      /Food not found/,
    )
  })

  it('counts toward the daily entry cap', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)
    const foodId = await seedFood(t)
    await t.run(async (ctx) => {
      for (let i = 0; i < LIMITS.foodLogsPerDay; i++) {
        await ctx.db.insert('foodLogs', {
          ownerId: userId,
          loggedAt: Date.now(),
          source: 'manual',
          status: 'complete',
          calories: 1,
        })
      }
    })

    await expect(user.mutation(api.nutrition.logFood, { foodId, servings: 1 })).rejects.toThrow(
      /max entries/,
    )
  })
})

describe('getToday — day bucketing', () => {
  it('excludes entries from other days', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)

    await user.mutation(api.nutrition.logManualEntry, { calories: 100 })
    // Directly insert a row from yesterday — bypasses the mutation (which
    // always stamps `now`) so the query's own day-range filter is what's
    // actually under test, not the insert path.
    await t.run(async (ctx) => {
      await ctx.db.insert('foodLogs', {
        ownerId: userId,
        loggedAt: Date.now() - DAY_MS,
        source: 'manual',
        status: 'complete',
        calories: 9999,
      })
    })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.totals.calories).toBe(100)
    expect(today.entries).toHaveLength(1)
  })

  it('returns empty totals when signed out', async () => {
    const t: T = createBackend()
    const today = await t.query(api.nutrition.getToday, {})
    expect(today).toEqual({
      entries: [],
      totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
    })
  })
})

describe('deleteEntry', () => {
  it('removes the row and frees its photo blob', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    const storageId = await storeBlob(t, jpegBlob())
    const logged = await user.mutation(api.nutrition.logPhotoEntry, { storageId })
    if (!logged.ok) throw new Error('expected ok')

    await user.mutation(api.nutrition.deleteEntry, { foodLogId: logged.foodLogId })

    expect((await user.query(api.nutrition.getToday, {})).entries).toHaveLength(0)
    expect(await storedFileCount(t)).toBe(0)
  })

  it("rejects deleting someone else's entry", async () => {
    const t = createBackend()
    const alice = asUser(t, await createUser(t, 'alice'))
    const bob = asUser(t, await createUser(t, 'bob'))

    await alice.mutation(api.nutrition.logManualEntry, { calories: 100 })
    const [entry] = (await alice.query(api.nutrition.getToday, {})).entries

    await expect(
      bob.mutation(api.nutrition.deleteEntry, { foodLogId: entry._id }),
    ).rejects.toThrow(/not found/i)
  })
})

describe('logPhotoEntry', () => {
  it('creates a pending entry for a valid image', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    const storageId = await storeBlob(t, jpegBlob())
    const result = await user.mutation(api.nutrition.logPhotoEntry, { storageId })
    expect(result).toMatchObject({ ok: true })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.entries[0]).toMatchObject({ source: 'photo', status: 'pending' })
  })

  // Note: like profiles.ts:setAvatar, the sibling contentType rejection
  // can't be exercised here — convex-test's storage.store records only
  // sha256 and size, never a contentType — but it's the same branch as the
  // size check below, so the reject-and-clean-up behaviour is still covered.
  it('rejects an oversized photo and deletes the rejected upload', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    const storageId = await storeBlob(t, jpegBlob(2 * 1024 * 1024 + 1))
    const result = await user.mutation(api.nutrition.logPhotoEntry, { storageId })
    expect(result).toMatchObject({ ok: false })
    expect(await storedFileCount(t)).toBe(0)
  })

  it('requires sign-in', async () => {
    const t: T = createBackend()
    const storageId = await storeBlob(t, jpegBlob())
    await expect(
      t.mutation(api.nutrition.logPhotoEntry, { storageId }),
    ).rejects.toThrow(/not signed in/i)
  })
})

// Enforcement is deliberately conditional on AI_GATEWAY_API_KEY being set —
// same "off when unconfigured, and that must fail closed with a clear
// message rather than hang" shape as convex/turnstile.test.ts.
describe('analyzeFoodPhoto — not configured', () => {
  const KEY = 'AI_GATEWAY_API_KEY'
  beforeEach(() => {
    delete process.env[KEY]
  })
  afterEach(() => {
    delete process.env[KEY]
  })

  it('fails closed and marks the entry failed', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    const storageId = await storeBlob(t, jpegBlob())
    const logged = await user.mutation(api.nutrition.logPhotoEntry, { storageId })
    if (!logged.ok) throw new Error('expected ok')

    await expect(
      user.action(api.nutrition.analyzeFoodPhoto, { foodLogId: logged.foodLogId, storageId }),
    ).rejects.toThrow(/not set up/i)

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.entries[0]).toMatchObject({ status: 'failed' })
    // Nothing will ever read this photo again, so it isn't kept.
    expect(await storedFileCount(t)).toBe(0)
  })
})

describe('saveAnalysis', () => {
  it('completes the entry and frees the photo, which nothing displays', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)

    const storageId = await storeBlob(t, jpegBlob())
    const logged = await user.mutation(api.nutrition.logPhotoEntry, { storageId })
    if (!logged.ok) throw new Error('expected ok')

    await t.mutation(internal.nutrition.saveAnalysis, {
      foodLogId: logged.foodLogId,
      ownerId: userId,
      description: 'Oats',
      calories: 300,
      proteinG: 10,
      carbsG: 50,
      fatG: 5,
      fiberG: 8,
    })

    const today = await user.query(api.nutrition.getToday, {})
    expect(today.entries[0]).toMatchObject({ status: 'complete', description: 'Oats' })
    expect(await storedFileCount(t)).toBe(0)
  })
})

describe('analyzeFoodPhoto — ownership', () => {
  // These exercise the check ahead of the AI_GATEWAY_API_KEY gate, so they
  // pass with or without the key set — set here to isolate them from that
  // other failure mode.
  beforeEach(() => {
    process.env.AI_GATEWAY_API_KEY = 'test-key'
  })
  afterEach(() => {
    delete process.env.AI_GATEWAY_API_KEY
  })

  it("rejects analyzing someone else's entry", async () => {
    const t = createBackend()
    const alice = asUser(t, await createUser(t, 'alice'))
    const bob = asUser(t, await createUser(t, 'bob'))

    const storageId = await storeBlob(t, jpegBlob())
    const logged = await alice.mutation(api.nutrition.logPhotoEntry, { storageId })
    if (!logged.ok) throw new Error('expected ok')

    await expect(
      bob.action(api.nutrition.analyzeFoodPhoto, { foodLogId: logged.foodLogId, storageId }),
    ).rejects.toThrow(/not found/i)
  })

  it("rejects a storageId that doesn't match the entry's own photo", async () => {
    const t = createBackend()
    const alice = asUser(t, await createUser(t, 'alice'))

    const storageId = await storeBlob(t, jpegBlob())
    const logged = await alice.mutation(api.nutrition.logPhotoEntry, { storageId })
    if (!logged.ok) throw new Error('expected ok')

    const otherStorageId = await storeBlob(t, jpegBlob())
    await expect(
      alice.action(api.nutrition.analyzeFoodPhoto, {
        foodLogId: logged.foodLogId,
        storageId: otherStorageId,
      }),
    ).rejects.toThrow(/not found/i)
  })
})

describe('account deletion', () => {
  it('frees a food photo blob', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))

    await user.mutation(api.nutrition.logManualEntry, { calories: 100 })
    const storageId = await storeBlob(t, jpegBlob())
    await user.mutation(api.nutrition.logPhotoEntry, { storageId })
    expect(await storedFileCount(t)).toBe(1)

    await deleteAccountAndPurge(t, user)

    expect(await storedFileCount(t)).toBe(0)
  })
})

describe('logging to another day', () => {
  it('fills in yesterday, which getDay then shows', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const yesterday = Date.now() - DAY_MS
    await user.mutation(api.nutrition.logManualEntry, { calories: 300, loggedAt: yesterday })
    await user.mutation(api.nutrition.logManualEntry, { calories: 100 })

    const day = await user.query(api.nutrition.getDay, { start: yesterday - 1000, end: yesterday + 1000 })
    expect(day.totals.calories).toBe(300)
    expect(day.entries).toHaveLength(1)
  })

  it('refuses times too far back or ahead', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    for (const days of [-(LIMITS.foodBackdateDays + 2), 2]) {
      await expect(
        user.mutation(api.nutrition.logManualEntry, { calories: 1, loggedAt: Date.now() + days * DAY_MS }),
      ).rejects.toThrow(/only log the last/)
    }
  })
})

describe('getWeek', () => {
  it('totals each day and marks blank ones as not logged', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const now = Date.now()
    await user.mutation(api.nutrition.logManualEntry, { calories: 300, loggedAt: now - 2 * DAY_MS })
    await user.mutation(api.nutrition.logManualEntry, { calories: 200, loggedAt: now - 2 * DAY_MS })
    const boundaries = [3, 2, 1].map((d) => now - d * DAY_MS + 1000).concat(now + 1000)
    const week = await user.query(api.nutrition.getWeek, { boundaries })
    expect(week.map((d) => [d.logged, d.calories])).toEqual([
      [true, 500],
      [false, 0],
      [false, 0],
    ])
  })
})

describe('usuals and logAgain', () => {
  const log = (user: ReturnType<typeof asUser>, description: string, calories: number, ago: number) =>
    user.mutation(api.nutrition.logManualEntry, { description, calories, loggedAt: Date.now() - ago })

  it('puts what you eat at this time of day first, with the latest amount', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    await log(user, 'Oats', 300, 2 * DAY_MS)
    await log(user, 'oats', 350, DAY_MS)
    for (const d of [1, 2, 3]) await log(user, 'Steak', 600, d * DAY_MS - DAY_MS / 2)

    const usuals = await user.query(api.nutrition.usuals, { now: Date.now() })
    expect(usuals.map((u) => [u.description, u.calories])).toEqual([
      ['oats', 350],
      ['Steak', 600],
    ])
  })

  it('copies several entries at once, leaving the originals', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const ids = [await log(user, 'Oats', 300, DAY_MS), await log(user, 'Eggs', 150, DAY_MS)]
    await user.mutation(api.nutrition.logAgain, { entries: ids.map((foodLogId) => ({ foodLogId })) })

    expect((await user.query(api.nutrition.getToday, {})).totals.calories).toBe(450)
    expect(await t.run(async (ctx) => (await ctx.db.query('foodLogs').collect()).length)).toBe(4)
  })

  it("won't copy someone else's entry, or show it to them", async () => {
    const t = createBackend()
    const alice = asUser(t, await createUser(t, 'alice'))
    const bob = asUser(t, await createUser(t, 'bob'))
    const foodLogId = await log(alice, 'Oats', 300, 0)
    await expect(bob.mutation(api.nutrition.logAgain, { entries: [{ foodLogId }] })).rejects.toThrow(/not found/i)
    expect(await bob.query(api.nutrition.usuals, { now: Date.now() })).toEqual([])
  })

  it('counts the whole batch toward the daily cap', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)
    const foodLogId = await log(user, 'Oats', 300, 0)
    const entries = Array.from({ length: LIMITS.foodLogsPerDay }, () => ({ foodLogId }))
    await expect(user.mutation(api.nutrition.logAgain, { entries })).rejects.toThrow(/max entries/)
  })
})

describe('editing an entry', () => {
  it('rescales a database food from its own numbers', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const foodId = await t.run((ctx) =>
      ctx.db.insert('foodDatabase', {
        name: 'Rice', category: 'Grain', calories: 200, proteinG: 4, carbsG: 44, fatG: 0.4, fiberG: 1,
      }),
    )
    const foodLogId = await user.mutation(api.nutrition.logFood, { foodId, servings: 2 })
    await user.mutation(api.nutrition.updateServings, { foodLogId, servings: 1.5 })
    const { entries } = await user.query(api.nutrition.getToday, {})
    expect(entries[0]).toMatchObject({ servings: 1.5, calories: 300, proteinG: 6 })

    // Otherwise its numbers would no longer match the food it's named after.
    await expect(
      user.mutation(api.nutrition.updateManualEntry, { foodLogId, calories: 1 }),
    ).rejects.toThrow(/only change its servings/)
  })

  it('rewrites a manual entry, for its owner only', async () => {
    const t = createBackend()
    const user = asUser(t, await createUser(t, 'alice'))
    const bob = asUser(t, await createUser(t, 'bob'))
    const foodLogId = await user.mutation(api.nutrition.logManualEntry, { description: 'Stew', calories: 900, fatG: 5 })
    await expect(
      bob.mutation(api.nutrition.updateManualEntry, { foodLogId, calories: 1 }),
    ).rejects.toThrow(/not found/i)
    await user.mutation(api.nutrition.updateManualEntry, { foodLogId, description: 'Stew', calories: 400 })
    const { entries } = await user.query(api.nutrition.getToday, {})
    expect(entries[0]).toMatchObject({ description: 'Stew', calories: 400, fatG: null })
  })
})
