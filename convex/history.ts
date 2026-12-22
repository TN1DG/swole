import { v, ConvexError } from 'convex/values'
import { paginationOptsValidator } from 'convex/server'
import { getAuthUserId } from '@convex-dev/auth/server'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { requireWriter } from './rateLimiter'
import type { Doc, Id } from './_generated/dataModel'
import { beatsRecord, epley1rm, setVolumeKg, weakerSide } from './fitness'
import { deleteExerciseComment, deleteWorkoutComments } from './journal'
import { reconcileWeek } from './points'
import { assertRange, cleanName, LIMITS } from './validation'
import { coverOf, deleteWorkoutExercise, photoOf } from './workoutPhotos'

// exerciseHistory looks at this many recent completed workouts at most, so
// the query stays within Convex read limits as history grows for years.
const HISTORY_SCAN_LIMIT = 200

// Working sets = completed, not warm-up, with real weight/reps.
function workingSets(sets: Doc<'sets'>[]) {
  return sets.filter((s) => s.completed && !s.isWarmup && s.weightKg > 0 && s.reps > 0)
}

// One workout's summary card: exercises + set count + total volume. Shared
// by the owner's own history list and the friend-workouts view (same shape,
// different whose workouts).
export async function summarizeWorkout(ctx: QueryCtx | MutationCtx, workout: Doc<'workouts'>) {
  const workoutExercises = await ctx.db
    .query('workoutExercises')
    .withIndex('by_workout', (q) => q.eq('workoutId', workout._id))
    .collect()

  let totalVolumeKg = 0
  let setCount = 0
  const exercises: { name: string; setCount: number }[] = []

  for (const we of workoutExercises.sort((a, b) => a.position - b.position)) {
    const sets = await ctx.db
      .query('sets')
      .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', we._id))
      .collect()
    const exercise = await ctx.db.get(we.exerciseId)
    setCount += sets.length
    totalVolumeKg += workingSets(sets).reduce((sum, s) => sum + setVolumeKg(s), 0)
    exercises.push({ name: exercise?.name ?? '?', setCount: sets.length })
  }

  return {
    _id: workout._id,
    name: workout.name,
    startedAt: workout.startedAt,
    durationMs: (workout.endedAt ?? workout.startedAt) - workout.startedAt,
    totalVolumeKg,
    setCount,
    exercises,
    // `sort` above sorted in place, so these are in exercise order.
    cover: await coverOf(ctx, workoutExercises),
  }
}

// ---------- queries ----------

// Completed workouts, newest first, paginated (the list grows forever, so
// the client asks for pages instead of the whole table).
export const listCompleted = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) {
      return { page: [], isDone: true, continueCursor: '' }
    }

    const result = await ctx.db
      .query('workouts')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .order('desc')
      .filter((q) => q.neq(q.field('endedAt'), undefined))
      .paginate(args.paginationOpts)

    const page = await Promise.all(result.page.map((workout) => summarizeWorkout(ctx, workout)))

    // Same pagination envelope Convex produced, with our enriched page.
    return { ...result, page }
  },
})

// A calendar view never needs more than a month(+padding) at a time — bounded
// range instead of paginated, since that's realistically a few dozen rows.
const MAX_CALENDAR_RANGE_MS = 40 * 24 * 60 * 60 * 1000

// Completed workouts whose startedAt falls in [startMs, endMs) — the
// CalendarView groups these into local calendar days client-side (see
// src/features/history/CalendarView.tsx for why that grouping lives there
// and not here: the app has no server-side timezone concept).
export const listForCalendar = query({
  args: { startMs: v.number(), endMs: v.number() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return []
    if (args.endMs <= args.startMs || args.endMs - args.startMs > MAX_CALENDAR_RANGE_MS) {
      throw new Error('Invalid range')
    }

    const workouts = await ctx.db
      .query('workouts')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .filter((q) =>
        q.and(
          q.neq(q.field('endedAt'), undefined),
          q.gte(q.field('startedAt'), args.startMs),
          q.lt(q.field('startedAt'), args.endMs),
        ),
      )
      .collect()

    return Promise.all(workouts.map((w) => summarizeWorkout(ctx, w)))
  },
})

// Every exercise + its sets for a workout, ordered — shared by getDetail
// (owner-only) and friends.getFriendWorkoutDetail (friend/public read-only),
// which differ only in who's allowed to call and whose PR list gets checked.
export async function getWorkoutExercises(ctx: QueryCtx | MutationCtx, workoutId: Id<'workouts'>) {
  const workoutExercises = await ctx.db
    .query('workoutExercises')
    .withIndex('by_workout', (q) => q.eq('workoutId', workoutId))
    .collect()

  return Promise.all(
    workoutExercises
      .sort((a, b) => a.position - b.position)
      .map(async (we) => {
        const sets = await ctx.db
          .query('sets')
          .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', we._id))
          .collect()
        return {
          workoutExerciseId: we._id,
          exercise: (await ctx.db.get(we.exerciseId))!,
          sets: sets.sort((a, b) => a.setNumber - b.setNumber),
          photo: await photoOf(ctx, we),
          benchAngle: we.benchAngle,
          unilateral: we.unilateral ?? false,
        }
      }),
  )
}

// Which of an owner's records a workout's sets may be measured against for
// the "conquered" red slash. A record only applies to the workout that set it
// and to workouts logged afterwards — slashing sets in workouts that happened
// BEFORE the PR would rewrite history with knowledge the lifter didn't have
// yet. The explicit `workoutId` check isn't redundant with the timestamp one:
// a PR's `achievedAt` is stamped at finish time, which is always *after* its
// own workout's `startedAt`.
//
// Shared with friends.getFriendWorkoutDetail, which passes the *owner's*
// records — a friend's PR is theirs, never the viewer's.
export function eligibleRecordsFor(records: Doc<'personalRecords'>[], workout: Doc<'workouts'>) {
  return records
    .filter((r) => r.workoutId === workout._id || workout.startedAt >= r.achievedAt)
    .map((r) => ({
      exerciseId: r.exerciseId,
      bestWeightKg: r.bestWeightKg,
      bestEst1rm: r.bestEst1rm,
    }))
}

// Full workout detail: every exercise with every set, plus which exercises
// earned a PR in this workout (records still pointing at it).
export const getDetail = query({
  args: { workoutId: v.id('workouts') },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return null

    const workout = await ctx.db.get(args.workoutId)
    if (!workout || workout.ownerId !== userId) return null

    const exercises = await getWorkoutExercises(ctx, workout._id)

    const records = await ctx.db
      .query('personalRecords')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .collect()
    const prExerciseIds = records
      .filter((r) => r.workoutId === workout._id)
      .map((r) => r.exerciseId)

    return {
      ...workout,
      exercises,
      prExerciseIds,
      eligibleRecords: eligibleRecordsFor(records, workout),
    }
  },
})

// Per-exercise progress across completed workouts (for the chart), oldest first.
export const exerciseHistory = query({
  args: { exerciseId: v.id('exercises') },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return []

    // Newest-first, capped scan — old history beyond the cap simply falls
    // off the chart rather than blowing up the query.
    //
    // `.take()`, not `.collect()` then slice: the cap has to apply to what the
    // database *reads*, not to what survives filtering afterwards. Collecting
    // first meant every workout the account had ever logged was loaded to show
    // a 200-point chart, so this query grew without bound and would eventually
    // trip Convex's per-transaction read limit and fail outright.
    //
    // +1 because at most one workout can be unfinished — `start` returns the
    // existing active one instead of creating a second, and `cancel` deletes
    // rather than marking. So one extra row is enough to still yield
    // HISTORY_SCAN_LIMIT finished ones. `by_owner_startedAt` orders by the
    // field this actually means by "newest", and is prefix-usable for owner.
    const workouts = await ctx.db
      .query('workouts')
      .withIndex('by_owner_startedAt', (q) => q.eq('ownerId', userId))
      .order('desc')
      .take(HISTORY_SCAN_LIMIT + 1)

    const sessions: {
      workoutId: Id<'workouts'>
      startedAt: number
      topWeightKg: number
      topWeightReps: number
      bestE1rm: number
      volumeKg: number
      setCount: number
    }[] = []

    for (const workout of workouts
      .filter((w) => w.endedAt !== undefined)
      .slice(0, HISTORY_SCAN_LIMIT)) {
      const workoutExercises = await ctx.db
        .query('workoutExercises')
        .withIndex('by_workout', (q) => q.eq('workoutId', workout._id))
        .collect()

      const matching = workoutExercises.filter((we) => we.exerciseId === args.exerciseId)
      if (matching.length === 0) continue

      let top: Doc<'sets'> | null = null
      let bestE1rm = 0
      let volumeKg = 0
      let setCount = 0

      for (const we of matching) {
        const sets = await ctx.db
          .query('sets')
          .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', we._id))
          .collect()
        for (const s of workingSets(sets)) {
          setCount++
          volumeKg += setVolumeKg(s)
          // Estimated reps (to-failure sets logged without a count) add
          // volume but stay out of the top set and e1RM, like records.
          if (s.repsEstimated) continue
          bestE1rm = Math.max(bestE1rm, epley1rm(s.weightKg, s.reps))
          if (!top || s.weightKg > top.weightKg ||
              (s.weightKg === top.weightKg && s.reps > top.reps)) {
            top = s
          }
        }
      }
      if (!top) continue

      sessions.push({
        workoutId: workout._id,
        startedAt: workout.startedAt,
        topWeightKg: top.weightKg,
        topWeightReps: top.reps,
        bestE1rm,
        volumeKg,
        setCount,
      })
    }

    return sessions.sort((a, b) => a.startedAt - b.startedAt)
  },
})

// ---------- mutations ----------

type RecordCandidate = Omit<Doc<'personalRecords'>, '_id' | '_creationTime'>

// Rebuild these exercises' records from scratch by replaying what history remains,
// oldest first. Used after a workout is deleted or edited, so records never point at
// numbers that are gone. One walk however many exercises, since it reads all of it.
//
// Returns, per exercise, the workouts that beat the record as it stood then.
async function recomputeRecords(
  ctx: MutationCtx,
  userId: Id<'users'>,
  exerciseIds: Iterable<Id<'exercises'>>,
) {
  const best = new Map<Id<'exercises'>, RecordCandidate | null>()
  const setBy = new Map<Id<'exercises'>, Set<Id<'workouts'>>>()
  for (const exerciseId of exerciseIds) {
    best.set(exerciseId, null)
    setBy.set(exerciseId, new Set())
    const existing = await ctx.db
      .query('personalRecords')
      .withIndex('by_owner_exercise', (q) => q.eq('ownerId', userId).eq('exerciseId', exerciseId))
      .unique()
    if (existing) await ctx.db.delete(existing._id)
  }

  const workouts = await ctx.db
    .query('workouts')
    .withIndex('by_owner', (q) => q.eq('ownerId', userId))
    .collect()

  for (const workout of workouts
    .filter((w) => w.endedAt !== undefined)
    .sort((a, b) => a.startedAt - b.startedAt)) {
    const workoutExercises = await ctx.db
      .query('workoutExercises')
      .withIndex('by_workout', (q) => q.eq('workoutId', workout._id))
      .collect()

    for (const we of workoutExercises) {
      if (!best.has(we.exerciseId)) continue
      const sets = await ctx.db
        .query('sets')
        .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', we._id))
        .collect()
      for (const s of workingSets(sets).filter((s) => !s.repsEstimated)) {
        const prev = best.get(we.exerciseId) ?? null
        if (prev !== null && !beatsRecord(s.weightKg, s.reps, prev)) continue
        best.set(we.exerciseId, {
          ownerId: userId,
          exerciseId: we.exerciseId,
          bestWeightKg: Math.max(prev?.bestWeightKg ?? 0, s.weightKg),
          bestWeightReps: prev === null || s.weightKg > prev.bestWeightKg ? s.reps : prev.bestWeightReps,
          bestEst1rm: Math.max(prev?.bestEst1rm ?? 0, epley1rm(s.weightKg, s.reps)),
          achievedAt: workout.endedAt ?? workout.startedAt,
          workoutId: workout._id,
        })
        setBy.get(we.exerciseId)!.add(workout._id)
      }
    }
  }

  for (const record of best.values()) if (record) await ctx.db.insert('personalRecords', record)
  return setBy
}

const editedSet = v.object({
  // Absent for a set added while editing.
  setId: v.optional(v.id('sets')),
  weightKg: v.number(),
  reps: v.number(),
  // Unilateral exercises send these two as well.
  repsLeft: v.optional(v.number()),
  repsRight: v.optional(v.number()),
  isWarmup: v.boolean(),
  toFailure: v.boolean(),
})

/**
 * Saves an edited finished workout, whole. Exercises and sets left out are deleted;
 * ones without an id are added.
 *
 * One mutation rather than the live workout's per-field ones, because every number
 * here feeds records and points: they're recomputed once, in the same transaction,
 * so nobody ever sees a workout that disagrees with them.
 *
 * Feed posts keep the snapshot they were published with, as in deleteWorkout.
 */
export const updateWorkout = mutation({
  args: {
    workoutId: v.id('workouts'),
    name: v.string(),
    exercises: v.array(
      v.object({
        workoutExerciseId: v.optional(v.id('workoutExercises')),
        exerciseId: v.id('exercises'),
        sets: v.array(editedSet),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const workout = await ctx.db.get(args.workoutId)
    if (!workout || workout.ownerId !== userId) throw new ConvexError('Workout not found')
    if (workout.endedAt === undefined) throw new ConvexError('Finish the workout first')

    const name = cleanName(args.name, 80, 'Workout name')
    if (args.exercises.length === 0) throw new ConvexError('Keep at least one exercise, or delete the workout')
    if (args.exercises.length > LIMITS.exercisesPerWorkout) {
      throw new ConvexError(`Max ${LIMITS.exercisesPerWorkout} exercises`)
    }

    const before = await ctx.db
      .query('workoutExercises')
      .withIndex('by_workout', (q) => q.eq('workoutId', args.workoutId))
      .collect()
    const removed = new Map(before.map((we) => [we._id, we]))
    const affected = new Set(before.map((we) => we.exerciseId))

    let volumeKg = 0
    let setCount = 0
    for (const [position, entry] of args.exercises.entries()) {
      if (entry.sets.length === 0) throw new ConvexError('Every exercise needs at least one set')
      if (entry.sets.length > LIMITS.setsPerExercise) {
        throw new ConvexError(`Max ${LIMITS.setsPerExercise} sets per exercise`)
      }

      let workoutExerciseId = entry.workoutExerciseId
      let unilateral = false
      if (workoutExerciseId !== undefined) {
        // Also catches one listed twice, and one from another workout.
        const existing = removed.get(workoutExerciseId)
        if (!existing) throw new ConvexError('Exercise not found')
        removed.delete(workoutExerciseId)
        unilateral = existing.unilateral ?? false
        if (existing.position !== position) await ctx.db.patch(workoutExerciseId, { position })
      } else {
        const exercise = await ctx.db.get(entry.exerciseId)
        if (!exercise || (exercise.ownerId !== undefined && exercise.ownerId !== userId)) {
          throw new ConvexError('Exercise not found')
        }
        affected.add(entry.exerciseId)
        workoutExerciseId = await ctx.db.insert('workoutExercises', {
          workoutId: args.workoutId,
          exerciseId: entry.exerciseId,
          position,
        })
      }

      const oldSets = new Map(
        (
          await ctx.db
            .query('sets')
            .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', workoutExerciseId))
            .collect()
        ).map((s) => [s._id, s]),
      )
      for (const [index, edited] of entry.sets.entries()) {
        const old = edited.setId && oldSets.get(edited.setId)
        if (edited.setId && !old) throw new ConvexError('Set not found')
        if (old) oldSets.delete(old._id)

        const cleaned = cleanSet(edited, unilateral)
        const fields = {
          ...cleaned,
          setNumber: index + 1,
          completed: true,
          // Still Swole's guess unless the count was changed.
          repsEstimated:
            old?.repsEstimated &&
            old.reps === cleaned.reps &&
            old.repsLeft === cleaned.repsLeft &&
            old.repsRight === cleaned.repsRight
              ? true
              : undefined,
        }
        if (old) await ctx.db.patch(old._id, fields)
        else await ctx.db.insert('sets', { workoutExerciseId, ...fields })

        setCount++
        if (!fields.isWarmup && fields.weightKg > 0 && fields.reps > 0) volumeKg += setVolumeKg(fields)
      }
      for (const s of oldSets.values()) await ctx.db.delete(s._id)
    }

    for (const we of removed.values()) {
      const sets = await ctx.db
        .query('sets')
        .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', we._id))
        .collect()
      for (const s of sets) await ctx.db.delete(s._id)
      await deleteWorkoutExercise(ctx, we)
      await deleteExerciseComment(ctx, we._id)
    }

    const setBy = await recomputeRecords(ctx, userId, affected)
    const prCount = [...setBy.values()].filter((ids) => ids.has(args.workoutId)).length
    await ctx.db.patch(args.workoutId, { name, volumeKg, setCount, prCount })
    // After the patch: it re-reads this row to price the week.
    await reconcileWeek(ctx, userId, workout.startedAt)
  },
})

function cleanSet(
  set: { weightKg: number; reps: number; repsLeft?: number; repsRight?: number; isWarmup: boolean; toFailure: boolean },
  unilateral: boolean,
) {
  if (set.isWarmup && set.toFailure) throw new ConvexError('A set cannot be both a warm-up and to failure')
  const count = (n: number) => Math.round(assertRange(n, 0, LIMITS.reps, 'Reps'))
  const left = count(set.repsLeft ?? set.reps)
  const right = count(set.repsRight ?? set.reps)
  return {
    weightKg: assertRange(set.weightKg, 0, LIMITS.weightKg, 'Weight'),
    reps: unilateral ? weakerSide(left, right) : count(set.reps),
    repsLeft: unilateral ? left : undefined,
    repsRight: unilateral ? right : undefined,
    isWarmup: set.isWarmup,
    toFailure: set.toFailure || undefined,
  }
}

// Delete a completed workout and its children, then fix affected records.
export const deleteWorkout = mutation({
  args: { workoutId: v.id('workouts') },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)

    const workout = await ctx.db.get(args.workoutId)
    if (!workout || workout.ownerId !== userId) throw new Error('Workout not found')

    const workoutExercises = await ctx.db
      .query('workoutExercises')
      .withIndex('by_workout', (q) => q.eq('workoutId', args.workoutId))
      .collect()

    const affectedExerciseIds = [...new Set(workoutExercises.map((we) => we.exerciseId))]

    for (const we of workoutExercises) {
      const sets = await ctx.db
        .query('sets')
        .withIndex('by_workoutExercise', (q) => q.eq('workoutExerciseId', we._id))
        .collect()
      for (const s of sets) await ctx.db.delete(s._id)
      await deleteWorkoutExercise(ctx, we)
    }
    await deleteWorkoutComments(ctx, args.workoutId)
    await ctx.db.delete(args.workoutId)

    // Claw the points back. Without this, delete-and-relog is a points
    // printer and the "balance == sum of pointsAwarded" invariant the
    // leaderboard rests on stops holding. reconcileWeek re-prices every
    // surviving workout in the week too, since removing day 1 of a three-day
    // week moves days 2 and 3 back down the curve.
    //
    // Scoped to the deleted workout's own week. Deleting the only session of
    // some past week also shortens the streak, which should in principle
    // lower every LATER week's multiplier — recomputing all of them is
    // unbounded, so that drift is accepted. The live leaderboard is
    // unaffected either way; it re-derives the current streak on every read.
    if (workout.endedAt !== undefined) {
      await reconcileWeek(ctx, userId, workout.startedAt, workout.pointsAwarded ?? 0)

      // Mirror of the increment in workouts.finish. Only completed workouts
      // were ever counted, so only completed ones are subtracted. Floored at
      // zero so a profile that predates the backfill can't go negative.
      const profile = await ctx.db
        .query('profiles')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .unique()
      if (profile) {
        await ctx.db.patch(profile._id, {
          workoutsCompleted: Math.max(0, (profile.workoutsCompleted ?? 0) - 1),
        })
      }
    }

    // Any feed post about this workout is UNLINKED, not deleted. The post
    // carries its own snapshot of the stats, so it stands on its own — and
    // silently destroying someone's post and its comment thread because they
    // tidied their workout history would be worse than a post whose "view
    // full workout" link is simply absent.
    const posts = await ctx.db
      .query('posts')
      .withIndex('by_workout', (q) => q.eq('workoutId', args.workoutId))
      .collect()
    for (const post of posts) {
      await ctx.db.patch(post._id, { workoutId: undefined })
    }

    await recomputeRecords(ctx, userId, affectedExerciseIds)
  },
})
