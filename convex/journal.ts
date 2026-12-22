import { v } from 'convex/values'
import { paginationOptsValidator } from 'convex/server'
import { getAuthUserId } from '@convex-dev/auth/server'
import { mutation, query, type MutationCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { requireWriter } from './rateLimiter'
import { cleanText, LIMITS } from './validation'

/**
 * The Workout Journal: one private comment per exercise per workout.
 *
 * Its own table rather than a field on workoutExercises so that no friend or feed
 * query can return one by accident: they never read this table. Everything here
 * is the owner's only.
 *
 * Like photos, comments can be changed after the workout is finished: they touch
 * no numbers, so records can't drift.
 */

export async function deleteExerciseComment(
  ctx: MutationCtx,
  workoutExerciseId: Id<'workoutExercises'>,
) {
  const entry = await ctx.db
    .query('journalEntries')
    .withIndex('by_workoutExerciseId', (q) => q.eq('workoutExerciseId', workoutExerciseId))
    .unique()
  if (entry) await ctx.db.delete(entry._id)
}

/** Includes comments on exercises that finishing dropped; see workouts.finish. */
export async function deleteWorkoutComments(ctx: MutationCtx, workoutId: Id<'workouts'>) {
  const entries = ctx.db
    .query('journalEntries')
    .withIndex('by_workoutId', (q) => q.eq('workoutId', workoutId))
  for await (const entry of entries) await ctx.db.delete(entry._id)
}

/** Writes this exercise's comment. Empty text deletes it. */
export const save = mutation({
  args: { workoutExerciseId: v.id('workoutExercises'), text: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const workoutExercise = await ctx.db.get(args.workoutExerciseId)
    const workout = workoutExercise && (await ctx.db.get(workoutExercise.workoutId))
    if (!workoutExercise || workout?.ownerId !== userId) throw new Error('Not found')

    if (!args.text.trim()) {
      await deleteExerciseComment(ctx, args.workoutExerciseId)
      return
    }
    const text = cleanText(args.text, LIMITS.noteLength, 'Comment')
    const existing = await ctx.db
      .query('journalEntries')
      .withIndex('by_workoutExerciseId', (q) => q.eq('workoutExerciseId', args.workoutExerciseId))
      .unique()
    if (existing) {
      await ctx.db.patch(existing._id, { text, updatedAt: Date.now() })
      return
    }
    const exercise = await ctx.db.get(workoutExercise.exerciseId)
    await ctx.db.insert('journalEntries', {
      ownerId: userId,
      workoutId: workoutExercise.workoutId,
      workoutExerciseId: args.workoutExerciseId,
      exerciseId: workoutExercise.exerciseId,
      exerciseName: exercise?.name ?? 'Exercise',
      text,
      updatedAt: Date.now(),
    })
  },
})

/**
 * Rewrites a comment from the journal. By entry, not by exercise like `save`,
 * because finishing can have deleted the exercise it was on. Empty deletes it.
 */
export const update = mutation({
  args: { entryId: v.id('journalEntries'), text: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const entry = await ctx.db.get(args.entryId)
    if (!entry || entry.ownerId !== userId) throw new Error('Not found')
    if (!args.text.trim()) {
      await ctx.db.delete(entry._id)
      return
    }
    await ctx.db.patch(entry._id, {
      text: cleanText(args.text, LIMITS.noteLength, 'Comment'),
      updatedAt: Date.now(),
    })
  },
})

export const remove = mutation({
  args: { entryId: v.id('journalEntries') },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const entry = await ctx.db.get(args.entryId)
    if (!entry || entry.ownerId !== userId) throw new Error('Not found')
    await ctx.db.delete(entry._id)
  },
})

/** The caller's comments on one of their workouts. Anyone else gets none. */
export const forWorkout = query({
  args: { workoutId: v.id('workouts') },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return []
    const entries = await ctx.db
      .query('journalEntries')
      .withIndex('by_workoutId', (q) => q.eq('workoutId', args.workoutId))
      .take(100)
    return entries
      .filter((entry) => entry.ownerId === userId)
      .map(({ workoutExerciseId, text }) => ({ workoutExerciseId, text }))
  },
})

// Same reach as routines.lastPerformance, so the query stays bounded.
const REMINDER_SCAN_LIMIT = 50

/**
 * What the caller wrote about each exercise in this live workout the last time
 * it came up, so advice to yourself reaches the session it was meant for.
 *
 * Only the last time: once you've trained the exercise again without commenting,
 * an older "go heavier" no longer applies. A session that skipped the exercise
 * counts only if it was commented on.
 */
export const remindersFor = query({
  args: { workoutId: v.id('workouts') },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    const current = await ctx.db.get(args.workoutId)
    if (userId === null || current?.ownerId !== userId || current.endedAt !== undefined) return []

    const exercisesIn = (workoutId: Id<'workouts'>) =>
      ctx.db
        .query('workoutExercises')
        .withIndex('by_workout', (q) => q.eq('workoutId', workoutId))
        .take(LIMITS.exercisesPerWorkout)

    const unresolved = new Set((await exercisesIn(current._id)).map((we) => we.exerciseId))
    const reminders: { exerciseId: Id<'exercises'>; text: string; startedAt: number }[] = []
    if (unresolved.size === 0) return reminders

    const past = await ctx.db
      .query('workouts')
      .withIndex('by_owner_startedAt', (q) => q.eq('ownerId', userId).lt('startedAt', current.startedAt))
      .order('desc')
      .take(REMINDER_SCAN_LIMIT)
    for (const workout of past) {
      const [comments, trained] = await Promise.all([
        ctx.db
          .query('journalEntries')
          .withIndex('by_workoutId', (q) => q.eq('workoutId', workout._id))
          .take(100),
        exercisesIn(workout._id),
      ])
      for (const exerciseId of [...unresolved]) {
        // More than one if the exercise was in that workout twice.
        const texts = comments.filter((c) => c.exerciseId === exerciseId).map((c) => c.text)
        if (texts.length > 0) {
          reminders.push({ exerciseId, text: texts.join('\n'), startedAt: workout.startedAt })
        } else if (!trained.some((we) => we.exerciseId === exerciseId)) {
          continue
        }
        unresolved.delete(exerciseId)
      }
      if (unresolved.size === 0) break
    }
    return reminders
  },
})

export const listMine = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return { page: [], isDone: true, continueCursor: '' }
    const result = await ctx.db
      .query('journalEntries')
      .withIndex('by_ownerId', (q) => q.eq('ownerId', userId))
      .order('desc')
      .paginate(args.paginationOpts)
    const page = await Promise.all(
      result.page.map(async (entry) => {
        const workout = await ctx.db.get(entry.workoutId)
        return {
          _id: entry._id,
          workoutId: entry.workoutId,
          exerciseName: entry.exerciseName,
          text: entry.text,
          workoutName: workout?.name ?? 'Workout',
          startedAt: workout?.startedAt ?? entry._creationTime,
          inProgress: workout?.endedAt === undefined,
        }
      }),
    )
    return { ...result, page }
  },
})
