import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import { asUser, createBackend, createUser } from './test.helpers'
import { ALL_SEED_FOODS } from './foodSeed'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('seed.seedAll', () => {
  it('seeds every table and is idempotent', async () => {
    const t = createBackend()

    const first = await t.mutation(internal.seed.seedAll, {})
    expect(first[0]).toMatch(/^Seeded \d+ exercises\.$/)
    expect(first[1]).toBe(`Seeding ${ALL_SEED_FOODS.length} foods.`)
    // Foods go in over several scheduled batches.
    await t.finishAllScheduledFunctions(vi.runAllTimers)

    const second = await t.mutation(internal.seed.seedAll, {})
    expect(second).toEqual(['Already seeded — skipped.', 'Already seeded — skipped.'])

    const user = asUser(t, await createUser(t, 'alice'))
    const { foods } = await user.query(api.foods.search, { text: 'grilled plantain' })
    expect(foods[0]?.name).toMatch(/^Grilled plantain/)
    expect((await user.query(api.exercises.list, {})).length).toBeGreaterThan(0)
  })
})
