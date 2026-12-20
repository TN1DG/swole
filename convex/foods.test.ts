import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import { asUser, createBackend, createUser, type T } from './test.helpers'
import { ALL_SEED_FOODS } from './foodSeed'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function seedAll(t: T) {
  const result = await t.mutation(internal.foodSeed.seed, {})
  await t.finishAllScheduledFunctions(vi.runAllTimers)
  return result
}

describe('foodSeed.seed', () => {
  // A deployment seeded before a batch of foods was added must still get them.
  it('adds every missing food across batches, keeps existing rows, then does nothing', async () => {
    const t = createBackend()
    const keptId = await t.run(async (ctx) => ctx.db.insert('foodDatabase', ALL_SEED_FOODS[0]!))

    expect(await seedAll(t)).toBe(`Seeding ${ALL_SEED_FOODS.length - 1} foods.`)

    const rows = await t.run(async (ctx) => ctx.db.query('foodDatabase').collect())
    expect(rows).toHaveLength(ALL_SEED_FOODS.length)
    expect(rows.some((r) => r._id === keptId)).toBe(true)
    expect(await seedAll(t)).toBe('Already seeded — skipped.')
  })

  it('has no duplicate names', () => {
    const names = ALL_SEED_FOODS.map((f) => f.name.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
  })

  it('includes foods from across the diaspora', () => {
    const names = ALL_SEED_FOODS.map((f) => f.name.toLowerCase())
    for (const word of [
      'boli', 'dodo', 'jollof', 'egusi', 'injera', 'tagine', 'callaloo', 'ackee', 'koshari',
      'moussaka', 'lahmacun', 'butter chicken', 'pho', 'bibimbap', 'pad thai', 'adobo',
    ]) {
      expect(names.some((n) => n.includes(word)), word).toBe(true)
    }
  })
})

describe('foods.search', () => {
  async function withFoods(...names: string[]) {
    const t = createBackend()
    await t.run(async (ctx) => {
      for (const name of names) await ctx.db.insert('foodDatabase', { ...ALL_SEED_FOODS[0]!, name })
    })
    const user = asUser(t, await createUser(t, 'alice'))
    return async (text: string) => {
      const { exact, foods } = await user.query(api.foods.search, { text })
      return { exact, names: foods.map((f) => f.name) }
    }
  }

  it('puts foods with every word first, whatever their order', async () => {
    const search = await withFoods('Plantain chips', 'Grilled plantain', 'Grilled halloumi')
    const { exact, names } = await search('plantains grilled')
    expect(exact).toBe(true)
    expect(names[0]).toBe('Grilled plantain')
  })

  it('still offers the closest foods when nothing has every word', async () => {
    const search = await withFoods('Plantain chips', 'Banana')
    expect(await search('grilled plantain')).toEqual({ exact: false, names: ['Plantain chips'] })
  })

  it('puts a whole word ahead of one that only starts the same', async () => {
    const search = await withFoods('Dodol', 'Fried plantain, dodo')
    expect((await search('dodo')).names).toEqual(['Fried plantain, dodo', 'Dodol'])
  })

  it('finds a half-typed word, and nothing for no words', async () => {
    const search = await withFoods('Plantain chips', 'Hummus')
    expect((await search('plant')).names).toEqual(['Plantain chips'])
    expect((await search('hummus')).names).toEqual(['Hummus'])
    expect((await search(' , ')).names).toEqual([])
  })

  it('returns nothing when signed out', async () => {
    const t = createBackend()
    await t.run(async (ctx) => ctx.db.insert('foodDatabase', ALL_SEED_FOODS[0]!))
    expect((await t.query(api.foods.search, { text: ALL_SEED_FOODS[0]!.name })).foods).toEqual([])
    expect(await t.query(api.foods.list, {})).toEqual([])
  })
})
