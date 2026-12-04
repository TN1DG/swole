import { v } from 'convex/values'
import { mutation, type MutationCtx, type QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { checkMessagePhoto } from './messages'
import { rateLimiter, requireWriter } from './rateLimiter'

/**
 * One photo per exercise in a workout. The first, in exercise order, is the
 * workout's cover on its card.
 *
 * Allowed on finished workouts as well as active ones, unlike everything else in
 * workouts.ts: a photo changes no numbers, so records can't drift. Who can see
 * one is whoever can see the workout; the gate is in the queries that return it.
 */

export type WorkoutPhoto = { url: string; width: number; height: number }

// Only a URL ever leaves the server, never the storage id: holding an id is what
// lets a caller adopt a blob.
export async function photoOf(
  ctx: QueryCtx,
  entry: Doc<'workoutExercises'>,
): Promise<WorkoutPhoto | null> {
  if (!entry.photoStorageId) return null
  const url = await ctx.storage.getUrl(entry.photoStorageId)
  if (!url) return null
  return { url, width: entry.photoWidth ?? 1, height: entry.photoHeight ?? 1 }
}

/** `entries` must already be in exercise order. */
export async function coverOf(
  ctx: QueryCtx,
  entries: Doc<'workoutExercises'>[],
): Promise<WorkoutPhoto | null> {
  const first = entries.find((entry) => entry.photoStorageId !== undefined)
  return first ? await photoOf(ctx, first) : null
}

/** The only way a workoutExercises row may be deleted: its photo goes with it. */
export async function deleteWorkoutExercise(ctx: MutationCtx, entry: Doc<'workoutExercises'>) {
  if (entry.photoStorageId) await ctx.storage.delete(entry.photoStorageId)
  await ctx.db.delete(entry._id)
}

async function ownedEntry(
  ctx: MutationCtx,
  userId: Id<'users'>,
  workoutExerciseId: Id<'workoutExercises'>,
) {
  const entry = await ctx.db.get(workoutExerciseId)
  if (!entry) return null
  const workout = await ctx.db.get(entry.workoutId)
  return workout?.ownerId === userId ? entry : null
}

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireWriter(ctx)
    await rateLimiter.limit(ctx, 'workoutPhotoUploadUrl', { key: userId, throws: true })
    return await ctx.storage.generateUploadUrl()
  },
})

/**
 * Problems come back as a result rather than a thrown error, so that deleting the
 * rejected upload isn't rolled back with it.
 */
export const setPhoto = mutation({
  args: {
    workoutExerciseId: v.id('workoutExercises'),
    storageId: v.id('_storage'),
    width: v.number(),
    height: v.number(),
  },
  handler: async (ctx, args): Promise<{ ok: true } | { ok: false; error: string }> => {
    const userId = await requireWriter(ctx)
    const checked = await checkMessagePhoto(ctx, args)
    if ('missing' in checked) return { ok: false, error: checked.missing }
    if ('refused' in checked) {
      await ctx.storage.delete(args.storageId)
      return { ok: false, error: checked.refused }
    }

    const entry = await ownedEntry(ctx, userId, args.workoutExerciseId)
    if (!entry) {
      // Most likely removed while the photo was uploading.
      await ctx.storage.delete(args.storageId)
      return { ok: false, error: 'That exercise is no longer in the workout' }
    }

    if (entry.photoStorageId && entry.photoStorageId !== args.storageId) {
      await ctx.storage.delete(entry.photoStorageId)
    }
    await ctx.db.patch(entry._id, {
      photoStorageId: args.storageId,
      photoWidth: checked.fields.imageWidth,
      photoHeight: checked.fields.imageHeight,
    })
    return { ok: true }
  },
})

export const removePhoto = mutation({
  args: { workoutExerciseId: v.id('workoutExercises') },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const entry = await ownedEntry(ctx, userId, args.workoutExerciseId)
    if (!entry) throw new Error('Not found')
    if (!entry.photoStorageId) return
    await ctx.storage.delete(entry.photoStorageId)
    await ctx.db.patch(entry._id, {
      photoStorageId: undefined,
      photoWidth: undefined,
      photoHeight: undefined,
    })
  },
})
