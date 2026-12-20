import { v, ConvexError, type ObjectType } from 'convex/values'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import { getAuthUserId } from '@convex-dev/auth/server'
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server'
import { internal } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import { assertRange, LIMITS } from './validation'
import { rateLimiter, requireWriter } from './rateLimiter'
import { caloriesFromMacros, DAY_MS, utcDayIndex } from './fitness'
import { envVar } from './env'

/**
 * Food logging for the Caloric Consistency page: manual entries, and photos
 * analyzed by a vision model through the Vercel AI Gateway.
 *
 * The photo flow follows the same two-step upload shape as avatars/post
 * photos (mint a URL, client PUTs the blob, adopt the storageId), plus a
 * third step this feature is the first to need: an `action` that reads the
 * blob back out, sends it to an external vision model, and writes the
 * structured result back through a mutation (actions have no `ctx.db`).
 */

// Largest food photo we'll accept — same ceiling as post photos (feed.ts). The
// client optimizes to ~300KB first (src/lib/optimizeImage.ts).
const MAX_FOOD_PHOTO_BYTES = 2 * 1024 * 1024

// Vision-capable model, routed through the Vercel AI Gateway (see
// AI_GATEWAY_API_KEY below). One named constant so swapping models later is
// a one-line change — check `curl https://ai-gateway.vercel.sh/v1/models`
// for what's current before changing it.
const FOOD_PHOTO_MODEL = 'anthropic/claude-haiku-4.5'

const FoodAnalysisSchema = z.object({
  description: z.string(),
  calories: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  fiberG: z.number(),
  confidence: z.enum(['low', 'medium', 'high']),
})

const EMPTY_TOTALS = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }

function todayRange(now: number): { start: number; end: number } {
  const start = utcDayIndex(now) * DAY_MS
  return { start, end: start + DAY_MS }
}

// A finite number can't be trusted from an LLM the way it can from a form —
// there's no user to show a validation error to. Clamp rather than throw, so
// a merely-generous estimate still saves instead of stranding the entry
// `pending` forever.
function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}

async function assertUnderDailyCap(
  ctx: MutationCtx,
  ownerId: Id<'users'>,
  at: number,
  adding = 1,
) {
  const { start, end } = todayRange(at)
  const sameDay = await ctx.db
    .query('foodLogs')
    .withIndex('by_owner_loggedAt', (q) =>
      q.eq('ownerId', ownerId).gte('loggedAt', start).lt('loggedAt', end),
    )
    .take(LIMITS.foodLogsPerDay)
  if (sameDay.length + adding > LIMITS.foodLogsPerDay) {
    throw new ConvexError("You've logged the max entries for that day")
  }
}

// When an entry was eaten. Clients send this to fill in a day they missed; left
// out, it's now. A day's slack each way covers time zones, and dinner copied
// from yesterday before today's dinner time.
function resolveLoggedAt(loggedAt: number | undefined, now: number): number {
  if (loggedAt === undefined) return now
  const earliest = now - (LIMITS.foodBackdateDays + 1) * DAY_MS
  if (!Number.isFinite(loggedAt) || loggedAt < earliest || loggedAt > now + DAY_MS) {
    throw new ConvexError(`You can only log the last ${LIMITS.foodBackdateDays} days`)
  }
  return loggedAt
}

// A food photo exists only to be read by the vision model — nothing in the app
// ever displays one — so it's freed the moment analysis ends, either way,
// instead of being stored forever for no reader.
async function releasePhoto(ctx: MutationCtx, entry: Doc<'foodLogs'>) {
  if (!entry.photoStorageId) return
  await ctx.storage.delete(entry.photoStorageId)
  await ctx.db.patch(entry._id, { photoStorageId: undefined })
}

// Step 1 of the photo flow: mint a one-shot upload URL. Rate-limited for the
// same reason as avatarUploadUrl — each call is permission to write a blob.
export const generateFoodPhotoUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireWriter(ctx)
    await rateLimiter.limit(ctx, 'foodPhotoUploadUrl', { key: userId, throws: true })
    return await ctx.storage.generateUploadUrl()
  },
})

// Step 2: adopt an uploaded blob as a pending food-log entry. Returns
// `{ ok: false, error }` on a bad upload rather than throwing, for the same
// reason setAvatar does — throwing after ctx.storage.delete would roll the
// delete back too and leave the rejected blob orphaned.
export const logPhotoEntry = mutation({
  args: { storageId: v.id('_storage') },
  handler: async (
    ctx,
    args,
  ): Promise<{ ok: true; foodLogId: Id<'foodLogs'> } | { ok: false; error: string }> => {
    const userId = await requireWriter(ctx)

    const metadata = await ctx.db.system.get('_storage', args.storageId)
    if (!metadata) return { ok: false, error: 'Upload not found — try again' }

    const wrongType =
      metadata.contentType !== undefined && !metadata.contentType.startsWith('image/')
    if (wrongType || metadata.size > MAX_FOOD_PHOTO_BYTES) {
      await ctx.storage.delete(args.storageId)
      return { ok: false, error: 'That file needs to be a photo under 2MB' }
    }

    const now = Date.now()
    await assertUnderDailyCap(ctx, userId, now)

    const foodLogId = await ctx.db.insert('foodLogs', {
      ownerId: userId,
      loggedAt: now,
      source: 'photo',
      status: 'pending',
      photoStorageId: args.storageId,
    })
    return { ok: true, foodLogId }
  },
})

// Step 3: send the uploaded photo to a vision model and save what comes
// back. Public (not internal) because the client calls it directly with
// `useAction` and awaits the result to fill the on-screen input boxes —
// unlike featureRequests.ts's fire-and-forget scheduled action, the UI here
// needs the answer, not just the side effect.
export const analyzeFoodPhoto = action({
  args: { foodLogId: v.id('foodLogs'), storageId: v.id('_storage') },
  handler: async (ctx, args): Promise<z.infer<typeof FoodAnalysisSchema>> => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) throw new ConvexError('Not signed in')
    await rateLimiter.limit(ctx, 'foodPhotoAnalyze', { key: userId, throws: true })

    // Actions have no ctx.db, so ownership is checked via an internal query
    // rather than a direct get — same "bind the args to each other and to
    // the caller" shape saveAnalysis/markAnalysisFailed already use below,
    // just applied before the read+external-call instead of only at the
    // write. Without this, any signed-in caller could point storageId at a
    // blob outside their own upload and get it described by the vision
    // model on the app's dime.
    const entry = await ctx.runQuery(internal.nutrition.getEntryForAnalysis, {
      foodLogId: args.foodLogId,
    })
    if (!entry || entry.ownerId !== userId || entry.photoStorageId !== args.storageId) {
      throw new ConvexError('Entry not found')
    }

    // Not configured on this deployment (e.g. a fresh preview — see
    // docs/domain-and-environments-plan.md for the same trap with auth env
    // vars) — fail with a message the UI can show, not an opaque error.
    if (!envVar('AI_GATEWAY_API_KEY')) {
      await ctx.runMutation(internal.nutrition.markAnalysisFailed, {
        foodLogId: args.foodLogId,
        ownerId: userId,
      })
      throw new ConvexError(
        'Food photo analysis is not set up on this deployment — log it manually instead.',
      )
    }

    const photoUrl = await ctx.storage.getUrl(args.storageId)
    if (!photoUrl) {
      await ctx.runMutation(internal.nutrition.markAnalysisFailed, {
        foodLogId: args.foodLogId,
        ownerId: userId,
      })
      throw new ConvexError('Could not read that photo — try again.')
    }

    let analysis: z.infer<typeof FoodAnalysisSchema>
    try {
      const result = await generateText({
        model: FOOD_PHOTO_MODEL,
        output: Output.object({ schema: FoodAnalysisSchema }),
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Estimate the nutritional content of the food shown in this photo. Use visual cues (plate size, portion, container) to judge quantity, and give one best-guess estimate rather than a range.',
              },
              { type: 'file', data: new URL(photoUrl), mediaType: 'image' },
            ],
          },
        ],
      })
      analysis = result.output
    } catch {
      await ctx.runMutation(internal.nutrition.markAnalysisFailed, {
        foodLogId: args.foodLogId,
        ownerId: userId,
      })
      throw new ConvexError('Could not analyze that photo just now — log it manually instead.')
    }

    const clamped = {
      description: analysis.description.trim().slice(0, LIMITS.foodDescriptionMaxLength) || 'Food',
      calories: clamp(analysis.calories, 0, LIMITS.calories),
      proteinG: clamp(analysis.proteinG, 0, LIMITS.macroGrams),
      carbsG: clamp(analysis.carbsG, 0, LIMITS.macroGrams),
      fatG: clamp(analysis.fatG, 0, LIMITS.macroGrams),
      fiberG: clamp(analysis.fiberG, 0, LIMITS.macroGrams),
    }
    await ctx.runMutation(internal.nutrition.saveAnalysis, {
      foodLogId: args.foodLogId,
      ownerId: userId,
      ...clamped,
    })
    return { ...clamped, confidence: analysis.confidence }
  },
})

/** Ownership lookup for analyzeFoodPhoto. Internal: actions have no ctx.db. */
export const getEntryForAnalysis = internalQuery({
  args: { foodLogId: v.id('foodLogs') },
  handler: async (ctx, args) => await ctx.db.get(args.foodLogId),
})

/** Writes a completed analysis. Internal: only analyzeFoodPhoto may call it. */
export const saveAnalysis = internalMutation({
  args: {
    foodLogId: v.id('foodLogs'),
    ownerId: v.id('users'),
    description: v.string(),
    calories: v.number(),
    proteinG: v.number(),
    carbsG: v.number(),
    fatG: v.number(),
    fiberG: v.number(),
  },
  handler: async (ctx, args) => {
    const entry = await ctx.db.get(args.foodLogId)
    if (!entry || entry.ownerId !== args.ownerId) return
    await releasePhoto(ctx, entry)
    await ctx.db.patch(args.foodLogId, {
      status: 'complete',
      description: args.description,
      calories: args.calories,
      proteinG: args.proteinG,
      carbsG: args.carbsG,
      fatG: args.fatG,
      fiberG: args.fiberG,
    })
  },
})

/** Marks a photo entry as failed so it stops showing "analyzing…" forever. */
export const markAnalysisFailed = internalMutation({
  args: { foodLogId: v.id('foodLogs'), ownerId: v.id('users') },
  handler: async (ctx, args) => {
    const entry = await ctx.db.get(args.foodLogId)
    if (!entry || entry.ownerId !== args.ownerId) return
    await releasePhoto(ctx, entry)
    await ctx.db.patch(args.foodLogId, { status: 'failed' })
  },
})

const manualFields = {
  description: v.optional(v.string()),
  calories: v.optional(v.number()),
  proteinG: v.optional(v.number()),
  carbsG: v.optional(v.number()),
  fatG: v.optional(v.number()),
  fiberG: v.optional(v.number()),
}

// At least one number is required; any omitted macro is simply not counted.
// A calorie count isn't required: if it's omitted but a macro was given, it's
// derived from the macros (4/4/9) so the day's calorie total stays honest
// whatever the client sent.
function cleanManualFields(args: ObjectType<typeof manualFields>) {
  const grams = (n: number | undefined, label: string) =>
    n === undefined ? undefined : assertRange(n, 0, LIMITS.macroGrams, label)
  const proteinG = grams(args.proteinG, 'Protein')
  const carbsG = grams(args.carbsG, 'Carbs')
  const fatG = grams(args.fatG, 'Fat')
  const fiberG = grams(args.fiberG, 'Fiber')
  const hasMacro = proteinG !== undefined || carbsG !== undefined || fatG !== undefined
  const rawCalories =
    args.calories ??
    (hasMacro ? caloriesFromMacros(proteinG ?? 0, carbsG ?? 0, fatG ?? 0) : undefined)
  if (rawCalories === undefined && fiberG === undefined) {
    throw new ConvexError('Enter at least one value')
  }
  return {
    description: args.description?.trim().slice(0, LIMITS.foodDescriptionMaxLength) || undefined,
    calories:
      rawCalories === undefined
        ? undefined
        : assertRange(rawCalories, 0, LIMITS.calories, 'Calories'),
    proteinG,
    carbsG,
    fatG,
    fiberG,
  }
}

// A hand-typed entry — no photo, complete immediately.
export const logManualEntry = mutation({
  args: { ...manualFields, loggedAt: v.optional(v.number()) },
  handler: async (ctx, { loggedAt, ...args }) => {
    const userId = await requireWriter(ctx)
    const fields = cleanManualFields(args)
    const at = resolveLoggedAt(loggedAt, Date.now())
    await assertUnderDailyCap(ctx, userId, at)
    return await ctx.db.insert('foodLogs', {
      ownerId: userId,
      loggedAt: at,
      source: 'manual',
      status: 'complete',
      ...fields,
    })
  },
})

// A database food times a number of servings. The macros are computed here from
// the database row, not taken from the client, so a "database" entry can't
// carry made-up numbers.
function servingFields(food: Doc<'foodDatabase'>, rawServings: number) {
  const servings = assertRange(
    rawServings,
    LIMITS.foodServingsMin,
    LIMITS.foodServingsMax,
    'Servings',
  )
  const scale = (n: number) => Math.round(n * servings * 10) / 10
  return {
    calories: Math.round(food.calories * servings),
    proteinG: scale(food.proteinG),
    carbsG: scale(food.carbsG),
    fatG: scale(food.fatG),
    fiberG: scale(food.fiberG),
    servings,
  }
}

export const logFood = mutation({
  args: {
    foodId: v.id('foodDatabase'),
    servings: v.number(),
    loggedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const food = await ctx.db.get(args.foodId)
    if (!food) throw new ConvexError('Food not found')
    const fields = servingFields(food, args.servings)
    const at = resolveLoggedAt(args.loggedAt, Date.now())
    await assertUnderDailyCap(ctx, userId, at)
    return await ctx.db.insert('foodLogs', {
      ownerId: userId,
      loggedAt: at,
      source: 'manual',
      status: 'complete',
      description: food.name,
      foodId: food._id,
      ...fields,
    })
  },
})

/** Logs copies of the caller's own past entries: a usual, or a previous day's. */
export const logAgain = mutation({
  args: {
    entries: v.array(v.object({ foodLogId: v.id('foodLogs'), loggedAt: v.optional(v.number()) })),
  },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    if (args.entries.length === 0 || args.entries.length > LIMITS.foodLogsPerDay) {
      throw new ConvexError('Choose something to add')
    }
    const now = Date.now()
    const copies = await Promise.all(
      args.entries.map(async ({ foodLogId, loggedAt }) => {
        const entry = await ctx.db.get(foodLogId)
        if (!entry || entry.ownerId !== userId || entry.status !== 'complete') {
          throw new ConvexError('Entry not found')
        }
        return { entry, at: resolveLoggedAt(loggedAt, now) }
      }),
    )
    const perDay = new Map<number, number>()
    for (const { at } of copies) {
      const day = utcDayIndex(at)
      perDay.set(day, (perDay.get(day) ?? 0) + 1)
    }
    for (const [day, adding] of perDay) {
      await assertUnderDailyCap(ctx, userId, day * DAY_MS, adding)
    }

    const ids: Id<'foodLogs'>[] = []
    for (const { entry, at } of copies) {
      const { _id, _creationTime, photoStorageId: _photo, ...fields } = entry
      ids.push(await ctx.db.insert('foodLogs', { ...fields, loggedAt: at }))
    }
    return ids
  },
})

async function getOwnedEntry(ctx: MutationCtx, foodLogId: Id<'foodLogs'>) {
  const userId = await requireWriter(ctx)
  const entry = await ctx.db.get(foodLogId)
  if (!entry || entry.ownerId !== userId) throw new ConvexError('Entry not found')
  return entry
}

/** Corrects how much of a database food was eaten. */
export const updateServings = mutation({
  args: { foodLogId: v.id('foodLogs'), servings: v.number() },
  handler: async (ctx, args) => {
    const entry = await getOwnedEntry(ctx, args.foodLogId)
    const food = entry.foodId && (await ctx.db.get(entry.foodId))
    if (!food) throw new ConvexError('Food not found')
    await ctx.db.patch(entry._id, servingFields(food, args.servings))
  },
})

/** Rewrites a hand-typed (or photo-estimated) entry. Anything omitted is cleared. */
export const updateManualEntry = mutation({
  args: { foodLogId: v.id('foodLogs'), ...manualFields },
  handler: async (ctx, { foodLogId, ...args }) => {
    const entry = await getOwnedEntry(ctx, foodLogId)
    if (entry.foodId || entry.status !== 'complete') {
      throw new ConvexError('That entry can only change its servings')
    }
    await ctx.db.patch(entry._id, cleanManualFields(args))
  },
})

export const deleteEntry = mutation({
  args: { foodLogId: v.id('foodLogs') },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)

    const entry = await ctx.db.get(args.foodLogId)
    if (!entry || entry.ownerId !== userId) throw new ConvexError('Entry not found')

    await ctx.db.delete(args.foodLogId)
    if (entry.photoStorageId) await ctx.storage.delete(entry.photoStorageId)
  },
})

function sumEntries(entries: Doc<'foodLogs'>[]) {
  return entries.reduce(
    (sum, e) => ({
      calories: sum.calories + (e.calories ?? 0),
      proteinG: sum.proteinG + (e.proteinG ?? 0),
      carbsG: sum.carbsG + (e.carbsG ?? 0),
      fatG: sum.fatG + (e.fatG ?? 0),
      fiberG: sum.fiberG + (e.fiberG ?? 0),
    }),
    { ...EMPTY_TOTALS },
  )
}

async function entriesBetween(
  ctx: QueryCtx,
  ownerId: Id<'users'>,
  start: number,
  end: number,
) {
  // Newest first. Local days can overlap two UTC ones, each with its own cap.
  const entries = await ctx.db
    .query('foodLogs')
    .withIndex('by_owner_loggedAt', (q) =>
      q.eq('ownerId', ownerId).gte('loggedAt', start).lt('loggedAt', end),
    )
    .order('desc')
    .take(LIMITS.foodLogsPerDay * 2)
  return {
    entries: entries.map((e) => ({
      _id: e._id,
      loggedAt: e.loggedAt,
      source: e.source,
      status: e.status,
      description: e.description ?? null,
      calories: e.calories ?? null,
      proteinG: e.proteinG ?? null,
      carbsG: e.carbsG ?? null,
      fatG: e.fatG ?? null,
      fiberG: e.fiberG ?? null,
      foodId: e.foodId ?? null,
      servings: e.servings ?? null,
    })),
    totals: sumEntries(entries),
  }
}

// A local day is 23 to 25 hours long, depending on clock changes.
const MAX_DAY_MS = 25 * 60 * 60 * 1000

/** One day's entries and totals. The client says when its local day starts and ends. */
export const getDay = query({
  args: { start: v.number(), end: v.number() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null || !(args.end - args.start <= MAX_DAY_MS)) {
      return { entries: [], totals: EMPTY_TOTALS }
    }
    return await entriesBetween(ctx, userId, args.start, args.end)
  },
})

/**
 * Totals for consecutive local days, given each one's start plus the end of the
 * last. `logged` is false for a day with nothing on it, which is a gap in the
 * diary and not a day of eating nothing: never average those in as zero.
 */
export const getWeek = query({
  args: { boundaries: v.array(v.number()) },
  handler: async (ctx, { boundaries }) => {
    const userId = await getAuthUserId(ctx)
    const first = boundaries[0]
    const last = boundaries[boundaries.length - 1]
    if (userId === null || first === undefined || last === undefined) return []
    if (boundaries.length > 8 || !(last - first <= 7 * MAX_DAY_MS)) return []

    const entries = await ctx.db
      .query('foodLogs')
      .withIndex('by_owner_loggedAt', (q) =>
        q.eq('ownerId', userId).gte('loggedAt', first).lt('loggedAt', last),
      )
      .take(LIMITS.foodLogsPerDay * 8)
    return boundaries.slice(0, -1).map((start, i) => {
      const end = boundaries[i + 1]!
      const onDay = entries.filter(
        (e) => e.status === 'complete' && e.loggedAt >= start && e.loggedAt < end,
      )
      return { start, logged: onDay.length > 0, ...sumEntries(onDay) }
    })
  },
})

const USUALS_DAYS = 30
const USUALS_SCAN_LIMIT = 500
const USUALS_LIMIT = 40
const NEARBY_MS = 2 * 60 * 60 * 1000

/**
 * Foods the caller has logged in the last month, likeliest first, each with the
 * amount they had last time. More often and more recent both count, and so does
 * having eaten it around this time of day.
 *
 * `now` is an argument because queries mustn't read the clock; the client rounds
 * it so the result stays cached.
 */
export const usuals = query({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return []
    const recent = await ctx.db
      .query('foodLogs')
      .withIndex('by_owner_loggedAt', (q) =>
        q.eq('ownerId', userId).gte('loggedAt', now - USUALS_DAYS * DAY_MS),
      )
      .order('desc')
      .take(USUALS_SCAN_LIMIT)

    const byFood = new Map<string, { latest: Doc<'foodLogs'>; score: number }>()
    for (const entry of recent) {
      if (entry.status !== 'complete' || !entry.description) continue
      const key = entry.foodId ?? entry.description.toLowerCase()
      const age = Math.max(0, now - entry.loggedAt)
      // Distance between two times of day, which needs no time zone.
      const apart = age % DAY_MS
      const nearby = Math.min(apart, DAY_MS - apart) <= NEARBY_MS
      const weight = (1 - age / (2 * USUALS_DAYS * DAY_MS)) * (nearby ? 3 : 1)
      const seen = byFood.get(key)
      if (seen) seen.score += weight
      else byFood.set(key, { latest: entry, score: weight })
    }
    return [...byFood.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, USUALS_LIMIT)
      .map(({ latest }) => ({
        foodLogId: latest._id,
        foodId: latest.foodId ?? null,
        description: latest.description!,
        servings: latest.servings ?? null,
        calories: latest.calories ?? 0,
        proteinG: latest.proteinG ?? 0,
        carbsG: latest.carbsG ?? 0,
        fatG: latest.fatG ?? 0,
      }))
  },
})

// Superseded by getDay, whose days are local rather than UTC. Kept for installed
// copies of the app that haven't updated yet.
export const getToday = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return { entries: [], totals: EMPTY_TOTALS }
    const { start, end } = todayRange(Date.now())
    return await entriesBetween(ctx, userId, start, end)
  },
})
