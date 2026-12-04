import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { DAY_MS, epley1rm, utcWeekStart, weeklyPoints } from './fitness'
import {
  asUser,
  createBackend,
  createBuiltInExercise,
  createUser,
  logWorkoutOn,
  pointsOf,
  type T,
} from './test.helpers'
import type { Id } from './_generated/dataModel'
import { LIMITS } from './validation'

async function oneUser() {
  const t = createBackend()
  const exerciseId = await createBuiltInExercise(t)
  const user = asUser(t, await createUser(t, 'alice'))
  return { t, user, exerciseId }
}

type User = Awaited<ReturnType<typeof oneUser>>['user']
type ExerciseId = Awaited<ReturnType<typeof oneUser>>['exerciseId']

// Start a workout, log the given sets on one exercise, return ids.
// Each set: [weightKg, reps, completed, isWarmup?, toFailure?]
async function logWorkout(
  user: User,
  exerciseId: ExerciseId,
  sets: [number, number, boolean, boolean?, boolean?][],
) {
  const workoutId = await user.mutation(api.workouts.start, {})
  await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
  const active = await user.query(api.workouts.getActive, {})
  const workoutExerciseId = active!.exercises[0].workoutExerciseId

  // addExercise created set #1; add the rest.
  for (let i = 1; i < sets.length; i++) {
    await user.mutation(api.workouts.addSet, { workoutExerciseId })
  }
  const refreshed = await user.query(api.workouts.getActive, {})
  const setIds = refreshed!.exercises[0].sets.map((s) => s._id)

  for (const [i, [weightKg, reps, completed, isWarmup, toFailure]] of sets.entries()) {
    await user.mutation(api.workouts.updateSet, {
      setId: setIds[i],
      weightKg,
      reps,
      completed,
      ...(isWarmup ? { isWarmup } : {}),
      ...(toFailure ? { toFailure } : {}),
    })
  }
  return { workoutId, workoutExerciseId, setIds }
}

describe('finish', () => {
  it('discards incomplete sets and computes summary', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [
      [60, 5, true, true], // completed warm-up
      [100, 5, true], // completed working set
      [110, 1, false], // never completed -> discarded
    ])

    const summary = await user.mutation(api.workouts.finish, { workoutId })
    expect(summary.discarded).toBe(false)
    if (summary.discarded) throw new Error('unreachable')

    // Volume excludes the warm-up; set count includes it; incomplete gone.
    expect(summary.totalVolumeKg).toBe(500)
    expect(summary.completedSetCount).toBe(2)
    expect(summary.exerciseCount).toBe(1)

    const detail = await user.query(api.history.getDetail, { workoutId })
    expect(detail!.exercises[0].sets).toHaveLength(2)
  })

  it('discards the whole workout when nothing was completed', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [[100, 5, false]])

    const summary = await user.mutation(api.workouts.finish, { workoutId })
    expect(summary.discarded).toBe(true)
    expect(await user.query(api.history.getDetail, { workoutId })).toBeNull()
  })

  it('awards points for a completed workout, none for a discarded one', async () => {
    const { user, exerciseId } = await oneUser()

    const discarded = await logWorkout(user, exerciseId, [[100, 5, false]])
    await user.mutation(api.workouts.finish, { workoutId: discarded.workoutId })
    expect((await user.query(api.profiles.getMine, {}))!.pointsBalance).toBe(0)

    const completed = await logWorkout(user, exerciseId, [[100, 5, true]])
    await user.mutation(api.workouts.finish, { workoutId: completed.workoutId })
    // Compared against the pure function rather than a magic number, so a
    // retune of the curve doesn't need this test edited.
    expect((await user.query(api.profiles.getMine, {}))!.pointsBalance).toBe(
      weeklyPoints({ daysTrained: 1, volumeKg: 500, prCount: 1, streakWeeks: 1 }),
    )
  })

  it('gives a second workout on the same day no day-curve points', async () => {
    // The exploit this rework closes: under the old flat award, ten empty
    // workouts in an afternoon paid ten times.
    const { t, user, exerciseId } = await oneUser()
    const userId = await t.run(async (ctx) => (await ctx.db.query('users').first())!._id)

    await logWorkoutOn(t, user, exerciseId, { weightKg: 100, reps: 5 })
    const afterFirst = await pointsOf(t, userId)

    // Same weight and reps again: a tie is not a PR (beatsRecord needs
    // strictly greater), so only the volume garnish can move.
    await logWorkoutOn(t, user, exerciseId, { weightKg: 100, reps: 5 })
    const afterSecond = await pointsOf(t, userId)

    expect(afterSecond - afterFirst).toBeLessThan(10)
    expect(afterSecond).toBe(
      weeklyPoints({ daysTrained: 1, volumeKg: 1000, prCount: 1, streakWeeks: 1 }),
    )
  })

  it('gives a second workout on a different day the escalating award', async () => {
    const { t, user, exerciseId } = await oneUser()
    const userId = await t.run(async (ctx) => (await ctx.db.query('users').first())!._id)

    // Both inside one Mon-Sun week, so the week's curve is what's measured.
    const monday = utcWeekStart(Date.now()) + 12 * 3600_000
    await logWorkoutOn(t, user, exerciseId, { startedAt: monday, weightKg: 100, reps: 5 })
    const afterDay1 = await pointsOf(t, userId)
    await logWorkoutOn(t, user, exerciseId, { startedAt: monday + DAY_MS, weightKg: 100, reps: 5 })
    const afterDay2 = await pointsOf(t, userId)

    expect(afterDay2 - afterDay1).toBeGreaterThanOrEqual(15)
  })

  it('credits the week the workout STARTED in, not the week it finished in', async () => {
    const { t, user, exerciseId } = await oneUser()
    const userId = await t.run(async (ctx) => (await ctx.db.query('users').first())!._id)

    // 23:50 on the Sunday that just closed.
    const lastSunday = utcWeekStart(Date.now()) - 10 * 60_000
    await logWorkoutOn(t, user, exerciseId, { startedAt: lastSunday })

    const balance = await pointsOf(t, userId)
    expect(balance).toBeGreaterThan(0)

    // ...and it lands in last week's bucket, not this week's.
    const mine = (await user.query(api.profiles.getMine, {}))!
    expect(mine.weekPoints).toBe(0)
  })

  it('cannot finish twice or edit a finished workout', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId, workoutExerciseId, setIds } = await logWorkout(
      user,
      exerciseId,
      [[100, 5, true]],
    )
    await user.mutation(api.workouts.finish, { workoutId })

    await expect(user.mutation(api.workouts.finish, { workoutId })).rejects.toThrow(
      /already finished/i,
    )
    // History is immutable: no set/exercise mutations on a finished workout.
    await expect(
      user.mutation(api.workouts.updateSet, { setId: setIds[0], weightKg: 999 }),
    ).rejects.toThrow(/already finished/i)
    await expect(
      user.mutation(api.workouts.addSet, { workoutExerciseId }),
    ).rejects.toThrow(/already finished/i)
    await expect(
      user.mutation(api.workouts.addExercise, { workoutId, exerciseId }),
    ).rejects.toThrow(/already finished/i)
    await expect(user.mutation(api.workouts.cancel, { workoutId })).rejects.toThrow(
      /already finished/i,
    )
  })
})

describe('personal records', () => {
  it('first workout sets the first record', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [[100, 5, true]])
    const summary = await user.mutation(api.workouts.finish, { workoutId })

    expect(summary.discarded === false && summary.prCount).toBe(1)
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(100)
    expect(record.bestWeightReps).toBe(5)
    expect(record.bestEst1rm).toBeCloseTo(epley1rm(100, 5), 5)
  })

  it('heavier weight beats the record; est-1RM from the old set survives', async () => {
    const { user, exerciseId } = await oneUser()
    const w1 = await logWorkout(user, exerciseId, [[100, 5, true]])
    await user.mutation(api.workouts.finish, { workoutId: w1.workoutId })

    const w2 = await logWorkout(user, exerciseId, [[102.5, 3, true]])
    const summary = await user.mutation(api.workouts.finish, { workoutId: w2.workoutId })

    expect(summary.discarded === false && summary.prCount).toBe(1)
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(102.5)
    expect(record.bestWeightReps).toBe(3)
    // 102.5x3 has a LOWER est 1RM than 100x5 — the old 1RM must be kept.
    expect(record.bestEst1rm).toBeCloseTo(epley1rm(100, 5), 5)
  })

  it('more reps at the same weight is an est-1RM PR; best weight survives', async () => {
    const { user, exerciseId } = await oneUser()
    const w1 = await logWorkout(user, exerciseId, [[102.5, 3, true]])
    await user.mutation(api.workouts.finish, { workoutId: w1.workoutId })

    const w2 = await logWorkout(user, exerciseId, [[100, 8, true]])
    const summary = await user.mutation(api.workouts.finish, { workoutId: w2.workoutId })

    expect(summary.discarded === false && summary.prCount).toBe(1)
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(102.5) // kept
    expect(record.bestEst1rm).toBeCloseTo(epley1rm(100, 8), 5)
  })

  it('a lighter session is not a PR', async () => {
    const { user, exerciseId } = await oneUser()
    const w1 = await logWorkout(user, exerciseId, [[100, 5, true]])
    await user.mutation(api.workouts.finish, { workoutId: w1.workoutId })

    const w2 = await logWorkout(user, exerciseId, [[80, 5, true]])
    const summary = await user.mutation(api.workouts.finish, { workoutId: w2.workoutId })

    expect(summary.discarded === false && summary.prCount).toBe(0)
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(100)
  })

  it('warm-up sets never count toward records', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [
      [180, 1, true, true], // huge warm-up (mistagged? still: warm-up)
      [100, 5, true],
    ])
    await user.mutation(api.workouts.finish, { workoutId })

    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(100)
  })
})

describe('lifetime workout cap', () => {
  // Workouts were the one user-owned table with no ceiling, so `start`/`finish`
  // in a loop grew the database without bound. The counter is seeded here
  // rather than by creating 20k workouts, which is the whole point of storing
  // a count instead of doing a COUNT(*) on every start.
  async function seedStartedCount(t: T, userId: Id<'users'>, count: number) {
    await t.run(async (ctx) => {
      const profile = await ctx.db
        .query('profiles')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .unique()
      if (profile) await ctx.db.patch(profile._id, { workoutsStarted: count })
      else await ctx.db.insert('profiles', { userId, unitPreference: 'kg', workoutsStarted: count })
    })
  }

  it('counts each started workout, and re-opening an active one is free', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)

    const first = await user.mutation(api.workouts.start, {})
    // Already active — returns the same row without spending another slot.
    expect(await user.mutation(api.workouts.start, {})).toBe(first)

    const started = await t.run(async (ctx) => {
      const p = await ctx.db
        .query('profiles')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .unique()
      return p?.workoutsStarted
    })
    expect(started).toBe(1)
  })

  it('refuses to start once the lifetime cap is reached', async () => {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)

    await seedStartedCount(t, userId, LIMITS.workoutsPerUser)
    await expect(user.mutation(api.workouts.start, {})).rejects.toThrow(/limit/i)
  })
})

describe('input validation & caps', () => {
  it('rejects NaN, Infinity, negative, and absurd numbers', async () => {
    const { user, exerciseId } = await oneUser()
    const { setIds } = await logWorkout(user, exerciseId, [[100, 5, false]])
    const setId = setIds[0]

    for (const weightKg of [NaN, Infinity, -Infinity, -5, 1e308, 2000]) {
      await expect(
        user.mutation(api.workouts.updateSet, { setId, weightKg }),
      ).rejects.toThrow(/weight/i)
    }
    for (const reps of [NaN, Infinity, -1, 10_000]) {
      await expect(
        user.mutation(api.workouts.updateSet, { setId, reps }),
      ).rejects.toThrow(/reps/i)
    }
    // Sane values still work, fractional reps round.
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 102.5, reps: 7.6 })
    const active = await user.query(api.workouts.getActive, {})
    expect(active!.exercises[0].sets[0].weightKg).toBe(102.5)
    expect(active!.exercises[0].sets[0].reps).toBe(8)
  })

  it('rejects bad exercise fields', async () => {
    const { user } = await oneUser()
    await expect(
      user.mutation(api.exercises.create, { name: '   ', muscleGroup: 'Chest' }),
    ).rejects.toThrow(/name/i)
    await expect(
      user.mutation(api.exercises.create, {
        name: 'x'.repeat(81),
        muscleGroup: 'Chest',
      }),
    ).rejects.toThrow(/too long/i)
    await expect(
      user.mutation(api.exercises.create, { name: 'Wing Flap', muscleGroup: 'Wings' }),
    ).rejects.toThrow(/muscle group/i)
    await expect(
      user.mutation(api.exercises.create, {
        name: 'Laser Row',
        muscleGroup: 'Back',
        equipment: 'Laser',
      }),
    ).rejects.toThrow(/equipment/i)
  })

  it('rejects invalid localHour', async () => {
    const { user } = await oneUser()
    await expect(
      user.mutation(api.workouts.start, { localHour: 99 }),
    ).rejects.toThrow(/localHour/i)
  })

  it('caps sets per exercise at 30', async () => {
    const { user, exerciseId } = await oneUser()
    const workoutId = await user.mutation(api.workouts.start, {})
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    const active = await user.query(api.workouts.getActive, {})
    const workoutExerciseId = active!.exercises[0].workoutExerciseId

    for (let i = 1; i < 30; i++) {
      await user.mutation(api.workouts.addSet, { workoutExerciseId })
    }
    await expect(
      user.mutation(api.workouts.addSet, { workoutExerciseId }),
    ).rejects.toThrow(/max 30 sets/i)
  })

  it('caps exercises per workout at 30', async () => {
    const { user, exerciseId } = await oneUser()
    const workoutId = await user.mutation(api.workouts.start, {})
    for (let i = 0; i < 30; i++) {
      await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    }
    await expect(
      user.mutation(api.workouts.addExercise, { workoutId, exerciseId }),
    ).rejects.toThrow(/max 30 exercises/i)
  })
})

describe('misc lifecycle', () => {
  it('start is idempotent while a workout is active', async () => {
    const { user } = await oneUser()
    const first = await user.mutation(api.workouts.start, {})
    const second = await user.mutation(api.workouts.start, {})
    expect(second).toBe(first)
  })

  it('the same exercise twice in one workout aggregates into one record', async () => {
    const { user, exerciseId } = await oneUser()
    const workoutId = await user.mutation(api.workouts.start, {})
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    const active = await user.query(api.workouts.getActive, {})

    await user.mutation(api.workouts.updateSet, {
      setId: active!.exercises[0].sets[0]._id,
      weightKg: 100,
      reps: 5,
      completed: true,
    })
    await user.mutation(api.workouts.updateSet, {
      setId: active!.exercises[1].sets[0]._id,
      weightKg: 105,
      reps: 3,
      completed: true,
    })
    const summary = await user.mutation(api.workouts.finish, { workoutId })

    // One PR counted per improvement pass, records reflect the best of both.
    expect(summary.discarded).toBe(false)
    const records = await user.query(api.prs.listMine, {})
    expect(records).toHaveLength(1)
    expect(records[0].bestWeightKg).toBe(105)
    expect(records[0].bestEst1rm).toBeCloseTo(epley1rm(100, 5), 5)
  })
})

describe('moveExercise', () => {
  it('swaps order with the neighbor above/below, no-op past either end', async () => {
    const { t, user } = await oneUser()
    const bench = await createBuiltInExercise(t, 'Bench')
    const squat = await createBuiltInExercise(t, 'Squat')
    const row = await createBuiltInExercise(t, 'Row')

    const workoutId = await user.mutation(api.workouts.start, {})
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId: bench })
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId: squat })
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId: row })

    async function names() {
      const active = await user.query(api.workouts.getActive, {})
      return active!.exercises.map((e) => e.exercise.name)
    }

    expect(await names()).toEqual(['Bench', 'Squat', 'Row'])

    let active = await user.query(api.workouts.getActive, {})
    await user.mutation(api.workouts.moveExercise, {
      workoutExerciseId: active!.exercises[1].workoutExerciseId, // Squat
      direction: 'up',
    })
    expect(await names()).toEqual(['Squat', 'Bench', 'Row'])

    active = await user.query(api.workouts.getActive, {})
    await user.mutation(api.workouts.moveExercise, {
      workoutExerciseId: active!.exercises[0].workoutExerciseId, // Squat, now first
      direction: 'up',
    })
    expect(await names()).toEqual(['Squat', 'Bench', 'Row']) // no-op past the top

    active = await user.query(api.workouts.getActive, {})
    await user.mutation(api.workouts.moveExercise, {
      workoutExerciseId: active!.exercises[2].workoutExerciseId, // Row, last
      direction: 'down',
    })
    expect(await names()).toEqual(['Squat', 'Bench', 'Row']) // no-op past the bottom
  })

  it("bob cannot reorder alice's workout", async () => {
    const t = createBackend()
    const exerciseId = await createBuiltInExercise(t)
    const alice = asUser(t, await createUser(t, 'alice'))
    const bob = asUser(t, await createUser(t, 'bob'))

    const workoutId = await alice.mutation(api.workouts.start, {})
    await alice.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    await alice.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    const active = await alice.query(api.workouts.getActive, {})

    await expect(
      bob.mutation(api.workouts.moveExercise, {
        workoutExerciseId: active!.exercises[0].workoutExerciseId,
        direction: 'down',
      }),
    ).rejects.toThrow(/not found/i)
  })
})

describe('to-failure sets', () => {
  const F = true

  async function setsOf(user: User, workoutId: Id<'workouts'>) {
    const detail = await user.query(api.history.getDetail, { workoutId })
    return detail!.exercises[0].sets
  }

  it('estimates missing reps from the previous set, counting volume but no PR', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [
      [100, 8, true],
      [120, 0, true, false, F], // heavier, but reps unknown
    ])

    const summary = await user.mutation(api.workouts.finish, { workoutId })
    if (summary.discarded) throw new Error('unreachable')
    expect(summary.totalVolumeKg).toBe(100 * 8 + 120 * 8)

    const sets = await setsOf(user, workoutId)
    expect(sets[1]).toMatchObject({ reps: 8, toFailure: true, repsEstimated: true })

    // The record comes from the counted 100 kg set, not the estimated 120.
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(100)
  })

  it('falls back to the last session when nothing else in this workout has reps', async () => {
    const { user, exerciseId } = await oneUser()
    const first = await logWorkout(user, exerciseId, [[80, 10, true], [80, 7, true]])
    await user.mutation(api.workouts.finish, { workoutId: first.workoutId })

    const { workoutId } = await logWorkout(user, exerciseId, [[80, 0, true, false, F]])
    const summary = await user.mutation(api.workouts.finish, { workoutId })
    if (summary.discarded) throw new Error('unreachable')
    expect((await setsOf(user, workoutId))[0]).toMatchObject({ reps: 10, repsEstimated: true })
    expect(summary.totalVolumeKg).toBe(800)
    expect(summary.prCount).toBe(0)
  })

  it('leaves reps at 0 with no volume when there is nothing to estimate from', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [[100, 0, true, false, F]])

    const summary = await user.mutation(api.workouts.finish, { workoutId })
    if (summary.discarded) throw new Error('unreachable')
    expect(summary.totalVolumeKg).toBe(0)
    expect(summary.completedSetCount).toBe(1)
    const [set] = await setsOf(user, workoutId)
    expect(set.reps).toBe(0)
    expect(set.repsEstimated).toBeUndefined()
    expect(await user.query(api.prs.listMine, {})).toEqual([])
  })

  it('uses entered reps as-is, and they can set a record', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId } = await logWorkout(user, exerciseId, [[100, 5, true], [120, 3, true, false, F]])

    const summary = await user.mutation(api.workouts.finish, { workoutId })
    if (summary.discarded) throw new Error('unreachable')
    expect(summary.totalVolumeKg).toBe(500 + 360)
    const sets = await setsOf(user, workoutId)
    expect(sets[1].repsEstimated).toBeUndefined()
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightKg).toBe(120)
    expect(record.bestWeightReps).toBe(3)
  })

  it('keeps warm-up and to-failure mutually exclusive', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId, setIds } = await logWorkout(user, exerciseId, [[100, 5, false]])
    const setId = setIds[0]
    const current = async () => (await user.query(api.workouts.getActive, {}))!.exercises[0].sets[0]

    await user.mutation(api.workouts.updateSet, { setId, isWarmup: true })
    await user.mutation(api.workouts.updateSet, { setId, toFailure: true })
    expect(await current()).toMatchObject({ isWarmup: false, toFailure: true })

    await user.mutation(api.workouts.updateSet, { setId, isWarmup: true })
    const after = await current()
    expect(after.isWarmup).toBe(true)
    expect(after.toFailure).toBeUndefined()

    await expect(
      user.mutation(api.workouts.updateSet, { setId, isWarmup: true, toFailure: true }),
    ).rejects.toThrow(/warm-up/i)
    await user.mutation(api.workouts.cancel, { workoutId })
  })
})

describe('naming a finished workout', () => {
  async function finishWith(name: string | null, muscles: string[]) {
    const t = createBackend()
    const userId = await createUser(t, 'alice')
    const user = asUser(t, userId)
    const workoutId = await user.mutation(api.workouts.start, { localHour: 9 })
    if (name) await user.mutation(api.workouts.rename, { workoutId, name })
    for (const [i, muscle] of muscles.entries()) {
      const exerciseId = await t.run(async (ctx) =>
        ctx.db.insert('exercises', { name: `Lift ${i}`, muscleGroup: muscle, isCustom: false }),
      )
      await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
    }
    const active = await user.query(api.workouts.getActive, {})
    for (const entry of active!.exercises) {
      await user.mutation(api.workouts.updateSet, { setId: entry.sets[0]!._id, weightKg: 50, reps: 5, completed: true })
    }
    await user.mutation(api.workouts.finish, { workoutId })
    return (await t.run(async (ctx) => ctx.db.get(workoutId)))!.name
  }

  it('names it from what was trained', async () => {
    expect(await finishWith(null, ['Chest', 'Chest', 'Triceps'])).toBe('Chest & Triceps')
  })

  it('keeps a name you chose', async () => {
    expect(await finishWith('Push Day', ['Chest', 'Triceps'])).toBe('Push Day')
  })
})
