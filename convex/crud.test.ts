import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { epley1rm } from './fitness'
import { asUser, createBackend, createBuiltInExercise, createUser, logWorkoutOn, pointsOf, twoFriends } from './test.helpers'

// Changing and deleting things after they were made.

async function setup() {
  const t = createBackend()
  const bench = await createBuiltInExercise(t)
  const userId = await createUser(t, 'alice')
  return { t, bench, userId, user: asUser(t, userId) }
}
type User = Awaited<ReturnType<typeof setup>>['user']

async function draftOf(user: User, workoutId: Id<'workouts'>) {
  const detail = (await user.query(api.history.getDetail, { workoutId }))!
  return {
    workoutId,
    name: detail.name,
    exercises: detail.exercises.map((e) => ({
      workoutExerciseId: e.workoutExerciseId as Id<'workoutExercises'> | undefined,
      exerciseId: e.exercise._id,
      sets: e.sets.map((s) => ({
        setId: s._id as Id<'sets'> | undefined,
        weightKg: s.weightKg,
        reps: s.reps,
        repsLeft: s.repsLeft,
        repsRight: s.repsRight,
        isWarmup: s.isWarmup,
        toFailure: s.toFailure ?? false,
      })),
    })),
  }
}

describe('history.updateWorkout', () => {
  it('lowers a mistyped record back to the real best', async () => {
    const { t, user, bench } = await setup()
    const first = await logWorkoutOn(t, user, bench, { daysAgo: 2, weightKg: 100, reps: 5 })
    const typo = await logWorkoutOn(t, user, bench, { daysAgo: 1, weightKg: 600, reps: 5 })

    const draft = await draftOf(user, typo)
    draft.exercises[0].sets[0].weightKg = 60
    await user.mutation(api.history.updateWorkout, draft)

    const [record] = await user.query(api.prs.listMine, {})
    expect(record).toMatchObject({ bestWeightKg: 100, bestWeightReps: 5, workoutId: first })
    expect(record.bestEst1rm).toBeCloseTo(epley1rm(100, 5), 5)
    const detail = await user.query(api.history.getDetail, { workoutId: typo })
    expect(detail).toMatchObject({ volumeKg: 300, setCount: 1, prCount: 0 })
  })

  it('credits a record when an edit makes one', async () => {
    const { t, user, bench } = await setup()
    await logWorkoutOn(t, user, bench, { daysAgo: 2, weightKg: 100, reps: 5 })
    const second = await logWorkoutOn(t, user, bench, { daysAgo: 1, weightKg: 90, reps: 5 })

    const draft = await draftOf(user, second)
    draft.exercises[0].sets[0].weightKg = 110
    await user.mutation(api.history.updateWorkout, draft)

    const [record] = await user.query(api.prs.listMine, {})
    expect(record).toMatchObject({ bestWeightKg: 110, workoutId: second })
    expect((await user.query(api.history.getDetail, { workoutId: second }))!.prCount).toBe(1)
  })

  it('adds, removes and renumbers sets and exercises', async () => {
    const { t, user, bench } = await setup()
    const squat = await createBuiltInExercise(t, 'Squat')
    const workoutId = await logWorkoutOn(t, user, bench, { weightKg: 50, reps: 5 })

    const draft = await draftOf(user, workoutId)
    const blank = { setId: undefined, repsLeft: undefined, repsRight: undefined, toFailure: false }
    draft.name = '  Push  '
    draft.exercises[0].sets.unshift({ ...blank, weightKg: 20, reps: 10, isWarmup: true })
    draft.exercises.push({
      workoutExerciseId: undefined,
      exerciseId: squat,
      sets: [{ ...blank, weightKg: 80, reps: 5, isWarmup: false }],
    })
    await user.mutation(api.history.updateWorkout, draft)

    let detail = (await user.query(api.history.getDetail, { workoutId }))!
    expect(detail.name).toBe('Push')
    expect(detail.exercises.map((e) => e.exercise.name)).toEqual(['Bench Press', 'Squat'])
    expect(detail.exercises[0].sets.map((s) => [s.setNumber, s.weightKg, s.isWarmup])).toEqual([[1, 20, true], [2, 50, false]])
    // The warm-up doesn't count.
    expect(detail).toMatchObject({ volumeKg: 650, setCount: 3 })

    const again = await draftOf(user, workoutId)
    again.exercises.shift()
    await user.mutation(api.history.updateWorkout, again)
    detail = (await user.query(api.history.getDetail, { workoutId }))!
    expect(detail.exercises.map((e) => e.exercise.name)).toEqual(['Squat'])
    // Nothing of the removed exercise is left, its record included.
    expect((await user.query(api.prs.listMine, {})).map((r) => r.exerciseId)).toEqual([squat])
    expect(await t.run((ctx) => ctx.db.query('sets').collect())).toHaveLength(1)
  })

  it('keeps the points balance equal to what the workouts were awarded', async () => {
    const { t, user, userId, bench } = await setup()
    const workoutId = await logWorkoutOn(t, user, bench, { weightKg: 50, reps: 5 })
    const draft = await draftOf(user, workoutId)
    draft.exercises[0].sets[0].weightKg = 500
    await user.mutation(api.history.updateWorkout, draft)
    await user.mutation(api.history.updateWorkout, await draftOf(user, workoutId))

    const awarded = await t.run(async (ctx) => (await ctx.db.get(workoutId))!.pointsAwarded)
    expect(await pointsOf(t, userId)).toBe(awarded)
  })

  it('takes the weaker side on a unilateral exercise', async () => {
    const { t, user, bench } = await setup()
    const workoutId = await logWorkoutOn(t, user, bench, { weightKg: 20, reps: 8 })
    await t.run(async (ctx) => {
      const we = (await ctx.db.query('workoutExercises').first())!
      await ctx.db.patch(we._id, { unilateral: true })
    })
    const draft = await draftOf(user, workoutId)
    Object.assign(draft.exercises[0].sets[0], { reps: 10, repsLeft: 10, repsRight: 7 })
    await user.mutation(api.history.updateWorkout, draft)
    const detail = (await user.query(api.history.getDetail, { workoutId }))!
    expect(detail.exercises[0].sets[0]).toMatchObject({ reps: 7, repsLeft: 10, repsRight: 7 })
    expect(detail.volumeKg).toBe(20 * 17)
  })

  it('refuses other people, unfinished workouts, foreign ids and empty workouts', async () => {
    const { t, user, bench } = await setup()
    const mine = await logWorkoutOn(t, user, bench, { daysAgo: 1 })
    const other = await logWorkoutOn(t, user, bench)
    const draft = await draftOf(user, mine)
    const foreign = await draftOf(user, other)
    const stranger = asUser(t, await createUser(t, 'mallory'))

    await expect(stranger.mutation(api.history.updateWorkout, draft)).rejects.toThrow(/not found/i)
    await expect(user.mutation(api.history.updateWorkout, { ...draft, exercises: foreign.exercises })).rejects.toThrow(/not found/i)
    await expect(
      user.mutation(api.history.updateWorkout, { ...draft, exercises: [...draft.exercises, ...draft.exercises] }),
    ).rejects.toThrow(/not found/i)
    await expect(user.mutation(api.history.updateWorkout, { ...draft, exercises: [] })).rejects.toThrow(/at least one/i)

    const active = await user.mutation(api.workouts.start, {})
    await expect(user.mutation(api.history.updateWorkout, { ...draft, workoutId: active })).rejects.toThrow(/finish/i)
  })
})

describe('exercises.remove', () => {
  const custom = { name: 'Landmine Press', muscleGroup: 'Shoulders', equipment: 'Barbell' }

  it('deletes an unused one, and its favorite', async () => {
    const { t, user } = await setup()
    const id = await user.mutation(api.exercises.create, custom)
    await user.mutation(api.favorites.toggle, { exerciseId: id })
    expect(await user.mutation(api.exercises.remove, { id })).toEqual({ archived: false })
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull()
    expect(await user.query(api.favorites.myFavoriteIds, {})).toEqual([])
  })

  it('hides a used one but keeps it in history and routines', async () => {
    const { t, user } = await setup()
    const id = await user.mutation(api.exercises.create, custom)
    const inRoutine = await user.mutation(api.exercises.create, { ...custom, name: 'Sled' })
    await user.mutation(api.routines.create, { name: 'Legs', exercises: [{ exerciseId: inRoutine, targetSets: 3 }] })
    const workoutId = await logWorkoutOn(t, user, id)

    expect(await user.mutation(api.exercises.remove, { id })).toEqual({ archived: true })
    expect(await user.mutation(api.exercises.remove, { id: inRoutine })).toEqual({ archived: true })

    const names = (await user.query(api.exercises.list, {})).map((e) => e.name)
    expect(names).toEqual(['Bench Press'])
    const detail = await user.query(api.history.getDetail, { workoutId })
    expect(detail!.exercises[0].exercise.name).toBe('Landmine Press')
    expect((await user.query(api.routines.list, {}))[0].exercises[0].name).toBe('Sled')
  })

  it("refuses built-ins and other people's", async () => {
    const { t, user, bench } = await setup()
    const id = await user.mutation(api.exercises.create, custom)
    const stranger = asUser(t, await createUser(t, 'mallory'))
    await expect(user.mutation(api.exercises.remove, { id: bench })).rejects.toThrow(/not found/i)
    await expect(stranger.mutation(api.exercises.remove, { id })).rejects.toThrow(/not found/i)
  })
})

describe('feed.editCaption', () => {
  it('lets only the author change or clear it', async () => {
    const t = createBackend()
    const bench = await createBuiltInExercise(t)
    const { alice, bob } = await twoFriends(t)
    const workoutId = await logWorkoutOn(t, alice.user, bench)
    const made = await alice.user.mutation(api.feed.createPost, { workoutId, visibility: 'friends', caption: 'esay' })
    if (!made.ok) throw new Error(made.error)
    const { postId } = made
    const caption = async () => (await bob.user.query(api.feed.getPost, { postId }))!.post.caption

    await alice.user.mutation(api.feed.editCaption, { postId, caption: ' easy ' })
    expect(await caption()).toBe('easy')
    await expect(bob.user.mutation(api.feed.editCaption, { postId, caption: 'x' })).rejects.toThrow(/not found/i)
    await alice.user.mutation(api.feed.editCaption, { postId, caption: '  ' })
    expect((await caption()) ?? null).toBeNull()
  })
})

describe('journal.update', () => {
  it('rewrites a comment, deletes an emptied one, and is private', async () => {
    const { t, user, bench } = await setup()
    const workoutId = await logWorkoutOn(t, user, bench)
    const detail = (await user.query(api.history.getDetail, { workoutId }))!
    await user.mutation(api.journal.save, { workoutExerciseId: detail.exercises[0].workoutExerciseId, text: 'one' })
    const list = async () => (await user.query(api.journal.listMine, { paginationOpts: { numItems: 5, cursor: null } })).page
    const entryId = (await list())[0]._id

    await user.mutation(api.journal.update, { entryId, text: 'two' })
    expect((await list())[0].text).toBe('two')
    const stranger = asUser(t, await createUser(t, 'mallory'))
    await expect(stranger.mutation(api.journal.update, { entryId, text: 'x' })).rejects.toThrow(/not found/i)
    await user.mutation(api.journal.update, { entryId, text: ' ' })
    expect(await list()).toEqual([])
  })
})
