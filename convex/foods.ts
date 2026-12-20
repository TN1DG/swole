import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { query } from './_generated/server'

// The reference food database behind the Nutrition page's search. Same
// "auth-gated but not owner-scoped" shape as exercises.ts:list: the data itself
// isn't private, but nothing in this app answers queries for a signed-out caller.

const CANDIDATES = 100
const RESULTS = 20
const MAX_WORDS = 7

const wordsIn = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
// "plantains" should find "plantain".
const singular = (word: string) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word)

/**
 * Foods matching what was typed, best first. Foods with every word come first,
 * but a food with only some of them still shows, so "grilled plantain" never
 * comes up empty while there's any plantain at all. `exact` says whether
 * anything had every word.
 */
export const search = query({
  args: { text: v.string() },
  handler: async (ctx, args) => {
    const words = wordsIn(args.text).slice(0, MAX_WORDS)
    if (words.length === 0 || (await getAuthUserId(ctx)) === null) return { exact: true, foods: [] }

    const stems = words.map(singular)
    // The index matches whole words, except the last, which can be half typed.
    const terms = [...words.filter((w, i) => w !== stems[i]), ...stems].join(' ')
    const candidates = await ctx.db
      .query('foodDatabase')
      .withSearchIndex('search_name', (q) => q.search('name', terms))
      .take(CANDIDATES)

    const ranked = candidates
      .map((food) => {
        const name = wordsIn(food.name)
        const matched = stems.filter((stem) => name.some((w) => w.startsWith(stem))).length
        // "dodo" means the plantain, not the start of "dodol".
        const whole = stems.filter((stem) => name.some((w) => singular(w) === stem)).length
        return { food, matched, whole, leads: name[0]?.startsWith(stems[0]!) ? 1 : 0 }
      })
      // Ties keep the index's own order of relevance.
      .sort((a, b) => b.matched - a.matched || b.whole - a.whole || b.leads - a.leads)
    return {
      exact: ranked[0]?.matched === stems.length,
      foods: ranked.slice(0, RESULTS).map((r) => r.food),
    }
  },
})

// Superseded by `search`: the database is now too big to send whole. Kept, and
// capped, for installed copies of the app that haven't updated yet.
export const list = query({
  args: {},
  handler: async (ctx) => {
    if ((await getAuthUserId(ctx)) === null) return []
    return await ctx.db.query('foodDatabase').take(2500)
  },
})
