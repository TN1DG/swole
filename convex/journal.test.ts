import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import {
  asUser,
  createBackend,
  createBuiltInExercise,
  createUser,
  deleteAccountAndPurge,
  twoFriends,
  type T,
} from './test.helpers'
import type { Id } from './_generated/dataModel'
import { LIMITS } from './validation'

type Caller = ReturnType<typeof asUser>

const ALL = { paginationOpts: { numItems: 50, cursor: null } }
const entries = (t: T) => t.run((ctx) => ctx.db.query('journalEntries').collect())

/** A live workout with one exercise and one set, commented on. */
async function commented(user: Caller, exerciseId: Id<'exercises'>, text = 'Shoulder felt tight') {
  const workoutId = await user.mutation(api.workouts.start, {})
  await user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
  const entry = (await user.query(api.workouts.getActive, {}))!.exercises[0]
  const workoutExerciseId = entry.workoutExerciseId
  await user.mutation(api.journal.save, { workoutExerciseId, text })
  return { workoutId, workoutExerciseId, setId: entry.sets[0]._id }
}

async function oneUser() {
  const t = createBackend()
  const exerciseId = await createBuiltInExercise(t)
  const user = asUser(t, await createUser(t, 'alice'))
  return { t, user, exerciseId }
}

describe('journal comments', () => {
  it('keeps one per exercise, edited in place, and empty text deletes it', async () => {
    const { t, user, exerciseId } = await oneUser()
    const { workoutId, workoutExerciseId } = await commented(user, exerciseId)

    await user.mutation(api.journal.save, { workoutExerciseId, text: '  Better today ' })
    expect(await user.query(api.journal.forWorkout, { workoutId })).toEqual([
      { workoutExerciseId, text: 'Better today' },
    ])

    await user.mutation(api.journal.save, { workoutExerciseId, text: '   ' })
    expect(await entries(t)).toEqual([])
  })

  it('refuses one that is too long', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutExerciseId } = await commented(user, exerciseId)
    await expect(
      user.mutation(api.journal.save, { workoutExerciseId, text: 'x'.repeat(LIMITS.noteLength + 1) }),
    ).rejects.toThrow()
  })

  it('can still be edited once the workout is finished', async () => {
    const { user, exerciseId } = await oneUser()
    const { workoutId, workoutExerciseId, setId } = await commented(user, exerciseId)
    await user.mutation(api.workouts.updateSet, { setId, weightKg: 60, reps: 5, completed: true })
    await user.mutation(api.workouts.finish, { workoutId })
    await user.mutation(api.journal.save, { workoutExerciseId, text: 'Looking back, too light' })

    const { page } = await user.query(api.journal.listMine, ALL)
    expect(page).toMatchObject([{ workoutId, text: 'Looking back, too light', inProgress: false }])
  })
})

describe('journal privacy', () => {
  it('shows nothing to a friend, through the journal or the workout', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    const exerciseId = await createBuiltInExercise(t)
    const { workoutId, workoutExerciseId, setId } = await commented(alice.user, exerciseId, 'PRIVATE')
    await alice.user.mutation(api.workouts.updateSet, { setId, weightKg: 60, reps: 5, completed: true })
    await alice.user.mutation(api.workouts.finish, { workoutId })

    expect(await bob.user.query(api.journal.forWorkout, { workoutId })).toEqual([])
    expect((await bob.user.query(api.journal.listMine, ALL)).page).toEqual([])
    const seen = await bob.user.query(api.friends.getFriendWorkoutDetail, { workoutId })
    expect(seen!.exercises).toHaveLength(1)
    expect(JSON.stringify(seen)).not.toContain('PRIVATE')

    await expect(bob.user.mutation(api.journal.save, { workoutExerciseId, text: 'hi' })).rejects.toThrow('Not found')
    const [entry] = await entries(t)
    await expect(bob.user.mutation(api.journal.remove, { entryId: entry._id })).rejects.toThrow('Not found')
  })
})

describe('journal lifetime', () => {
  it('goes when the exercise is removed', async () => {
    const { t, user, exerciseId } = await oneUser()
    const { workoutExerciseId } = await commented(user, exerciseId)
    await user.mutation(api.workouts.removeExercise, { workoutExerciseId })
    expect(await entries(t)).toEqual([])
  })

  it('goes when the workout is discarded, by choice or for having no completed sets', async () => {
    const { t, user, exerciseId } = await oneUser()
    const first = await commented(user, exerciseId)
    await user.mutation(api.workouts.cancel, { workoutId: first.workoutId })
    expect(await entries(t)).toEqual([])

    const second = await commented(user, exerciseId)
    await user.mutation(api.workouts.finish, { workoutId: second.workoutId })
    expect(await entries(t)).toEqual([])
  })

  it('outlives a skipped exercise, then goes with the workout', async () => {
    const { t, user, exerciseId } = await oneUser()
    const other = await createBuiltInExercise(t, 'Squat')
    const { workoutId } = await commented(user, exerciseId, 'Skipped, shoulder sore')
    await user.mutation(api.workouts.addExercise, { workoutId, exerciseId: other })
    const squat = (await user.query(api.workouts.getActive, {}))!.exercises[1]
    await user.mutation(api.workouts.updateSet, { setId: squat.sets[0]._id, weightKg: 100, reps: 5, completed: true })
    await user.mutation(api.workouts.finish, { workoutId })
    expect(await entries(t)).toMatchObject([{ text: 'Skipped, shoulder sore' }])

    await user.mutation(api.history.deleteWorkout, { workoutId })
    expect(await entries(t)).toEqual([])
  })

  it('goes with the account', async () => {
    const { t, user, exerciseId } = await oneUser()
    await commented(user, exerciseId)
    await deleteAccountAndPurge(t, user)
    expect(await entries(t)).toEqual([])
  })
})
