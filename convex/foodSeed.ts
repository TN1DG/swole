import { internalMutation } from './_generated/server'
import { internal } from './_generated/api'
import { SEED_FOODS, type SeedFood } from './foodSeedData'
import { REGIONAL_SEED_FOODS } from './foodSeedRegional'
import { INDIAN_SEED_FOODS } from './foodSeedIndian'
import { USDA_SEED_FOODS } from './foodSeedUsda'

// Kept apart from foods.ts so that searching doesn't load this data.

// Every food the database should contain: the original list, then the additions
// (see my_data_sets/regional/SOURCES.md), which the generator has already
// de-duplicated against it.
export const ALL_SEED_FOODS: SeedFood[] = [
  ...SEED_FOODS,
  ...REGIONAL_SEED_FOODS,
  ...INDIAN_SEED_FOODS,
  ...USDA_SEED_FOODS,
]

// Too many to insert in one transaction.
const BATCH = 1500

// Inserts every seed food whose name isn't already there, a batch at a time,
// scheduling itself until done. Additive rather than all-or-nothing, so a
// deployment seeded before a batch of new foods was added picks them up on the
// next run. Never updates or deletes rows: foodLogs.foodId points at them.
// Run it through seed:seedAll.
export const seed = internalMutation({
  args: {},
  handler: async (ctx): Promise<string> => {
    const existing = new Set((await ctx.db.query('foodDatabase').collect()).map((f) => f.name))
    const missing = ALL_SEED_FOODS.filter((f) => !existing.has(f.name))
    if (missing.length === 0) return 'Already seeded — skipped.'

    for (const food of missing.slice(0, BATCH)) {
      await ctx.db.insert('foodDatabase', food)
    }
    if (missing.length > BATCH) await ctx.scheduler.runAfter(0, internal.foodSeed.seed, {})
    return `Seeding ${missing.length} foods.`
  },
})
