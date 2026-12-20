import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { setVolumeKg, weakerSide } from './fitness'
import { asUser, createBackend, createBuiltInExercise, createUser } from './test.helpers'

async function liveExercise() {
  const t = createBackend()
  const exerciseId = await createBuiltInExercise(t)
  const user = asUser(t, await createUser(t, 'alice'))
  const workoutId = await user.mutation(api.workouts.start, {})
  await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
  const entry = async () => (await user.query(api.workouts.getActive, {}))!.exercises[0]
  const { workoutExerciseId, sets } = await entry()
  return { t, user, exerciseId, workoutId, workoutExerciseId, setId: sets[0]._id, entry }
}

describe('unilateral maths', () => {
  it('uses the weaker side for records, or the only side done', () => {
    expect(weakerSide(10, 8)).toBe(8)
    expect(weakerSide(0, 8)).toBe(8)
    expect(weakerSide(0, 0)).toBe(0)
  })
  it('counts both sides toward volume', () => {
    expect(setVolumeKg({ weightKg: 20, reps: 8, repsLeft: 10, repsRight: 8 })).toBe(360)
    expect(setVolumeKg({ weightKg: 20, reps: 8 })).toBe(160)
  })
})

describe('setUnilateral', () => {
  it('copies reps to both sides, and back to the weaker one', async () => {
    const { user, workoutExerciseId, setId, entry } = await liveExercise()
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 20, reps: 10 })
    await user.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: true })
    expect((await entry()).sets[0]).toMatchObject({ reps: 10, repsLeft: 10, repsRight: 10 })

    await user.mutation(api.workouts.updateSet, { setId, repsLeft: 12, repsRight: 9 })
    expect((await entry()).sets[0]).toMatchObject({ reps: 9, repsLeft: 12, repsRight: 9 })

    await user.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: false })
    const { unilateral, sets } = await entry()
    expect(unilateral).toBe(false)
    expect(sets[0].reps).toBe(9)
    expect(sets[0].repsLeft).toBeUndefined()
  })

  it('carries both sides to the next set', async () => {
    const { user, workoutExerciseId, setId, entry } = await liveExercise()
    await user.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: true })
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 20, repsLeft: 12, repsRight: 9 })
    await user.mutation(api.workouts.addSet, { workoutExerciseId })
    expect((await entry()).sets[1]).toMatchObject({ reps: 9, repsLeft: 12, repsRight: 9 })
  })

  it('is for the owner only', async () => {
    const { t, workoutExerciseId } = await liveExercise()
    const other = asUser(t, await createUser(t, 'bob'))
    await expect(
      other.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: true }),
    ).rejects.toThrow()
    await expect(other.mutation(api.workouts.setBenchAngle, { workoutExerciseId, angle: 30 })).rejects.toThrow()
  })

  it('adds both sides into volume and sets the record from the weaker one', async () => {
    const { user, workoutId, workoutExerciseId, setId } = await liveExercise()
    await user.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: true })
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 20, repsLeft: 10, repsRight: 8, completed: true })
    const summary = await user.mutation(api.workouts.finish, { workoutId })
    expect(summary).toMatchObject({ totalVolumeKg: 360 })
    const [record] = await user.query(api.prs.listMine, {})
    expect(record.bestWeightReps).toBe(8)
  })

  it('fills both sides when it estimates a set to failure', async () => {
    const { user, workoutId, workoutExerciseId, setId } = await liveExercise()
    await user.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: true })
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 20, repsLeft: 10, repsRight: 10, completed: true })
    await user.mutation(api.workouts.addSet, { workoutExerciseId })
    const second = (await user.query(api.workouts.getActive, {}))!.exercises[0].sets[1]
    await user.mutation(api.workouts.updateSet, {
      setId: second._id,
      repsLeft: 0,
      repsRight: 0,
      toFailure: true,
      completed: true,
    })
    await user.mutation(api.workouts.finish, { workoutId })
    const set = (await user.query(api.history.getDetail, { workoutId }))!.exercises[0].sets[1]
    expect(set.repsEstimated).toBe(true)
    expect(set.reps).toBeGreaterThan(0)
    expect([set.repsLeft, set.repsRight]).toEqual([set.reps, set.reps])
  })
})

describe('bench angle', () => {
  it('saves, rounds and clears, within 0 to 90', async () => {
    const { user, workoutExerciseId, entry } = await liveExercise()
    await user.mutation(api.workouts.setBenchAngle, { workoutExerciseId, angle: 30.4 })
    expect((await entry()).benchAngle).toBe(30)
    await expect(user.mutation(api.workouts.setBenchAngle, { workoutExerciseId, angle: 91 })).rejects.toThrow()
    await user.mutation(api.workouts.setBenchAngle, { workoutExerciseId, angle: null })
    expect((await entry()).benchAngle).toBeUndefined()
  })
})

describe('starting from a routine', () => {
  it('brings back last time’s sides and angle', async () => {
    const { user, exerciseId, workoutId, workoutExerciseId, setId, entry } = await liveExercise()
    await user.mutation(api.workouts.setUnilateral, { workoutExerciseId, unilateral: true })
    await user.mutation(api.workouts.setBenchAngle, { workoutExerciseId, angle: 45 })
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 20, repsLeft: 10, repsRight: 8, completed: true })
    await user.mutation(api.workouts.finish, { workoutId })

    const routineId = await user.mutation(api.routines.create, {
      name: 'Push',
      exercises: [{ exerciseId, targetSets: 1 }],
    })
    await user.mutation(api.routines.startFromRoutine, { routineId })
    const again = await entry()
    expect(again).toMatchObject({ unilateral: true, benchAngle: 45 })
    expect(again.sets[0]).toMatchObject({ weightKg: 20, reps: 8, repsLeft: 10, repsRight: 8 })
  })
})
