import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import {
  createBackend,
  createBuiltInExercise,
  deleteAccountAndPurge,
  twoFriends,
  userWithUsername,
  type T,
} from './test.helpers'

type Person = Awaited<ReturnType<typeof userWithUsername>>

const store = (t: T, size = 64) =>
  t.run(async (ctx) => await ctx.storage.store(new Blob([new Uint8Array(size)], { type: 'image/webp' })))

const fileCount = (t: T) =>
  t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).length)

/** An active workout with two exercises. */
async function activeWorkout(t: T, who: Person) {
  const workoutId = await who.user.mutation(api.workouts.start, {})
  for (const name of ['Bench', 'Squat']) {
    await who.user.mutation(api.workouts.addExercise, {
      workoutId,
      exerciseId: await createBuiltInExercise(t, name),
    })
  }
  const active = (await who.user.query(api.workouts.getActive, {}))!
  const [bench, squat] = active.exercises.map((e) => e.workoutExerciseId)
  return { workoutId, bench: bench!, squat: squat! }
}

async function addPhoto(
  t: T,
  who: Person,
  workoutExerciseId: Id<'workoutExercises'>,
  size = { width: 600, height: 800 },
) {
  const storageId = await store(t)
  return await who.user.mutation(api.workoutPhotos.setPhoto, { workoutExerciseId, storageId, ...size })
}

async function completeAll(who: Person) {
  const active = (await who.user.query(api.workouts.getActive, {}))!
  for (const entry of active.exercises) {
    await who.user.mutation(api.workouts.updateSet, {
      setId: entry.sets[0]!._id,
      weightKg: 60,
      reps: 5,
      completed: true,
    })
  }
}

const history = async (who: Person) =>
  (
    await who.user.query(api.history.listCompleted, {
      paginationOpts: { numItems: 10, cursor: null },
    })
  ).page

async function solo() {
  const t = createBackend()
  const alice = await userWithUsername(t, 'alice')
  return { t, alice, ...(await activeWorkout(t, alice)) }
}

describe('adding a photo', () => {
  it('works during the workout, and never exposes the storage id', async () => {
    const { t, alice, bench } = await solo()
    expect(await addPhoto(t, alice, bench)).toEqual({ ok: true })

    const active = (await alice.user.query(api.workouts.getActive, {}))!
    expect(active.exercises[0]!.photo).toMatchObject({ width: 600, height: 800 })
    expect(JSON.stringify(active)).not.toContain('photoStorageId')
  })

  it('works after the workout is finished', async () => {
    const { t, alice, workoutId, bench } = await solo()
    await completeAll(alice)
    await alice.user.mutation(api.workouts.finish, { workoutId })
    expect(await addPhoto(t, alice, bench)).toEqual({ ok: true })
    const detail = (await alice.user.query(api.history.getDetail, { workoutId }))!
    expect(detail.exercises[0]!.photo).not.toBeNull()
  })

  it("refuses someone else's workout, and frees the upload", async () => {
    const { t, bench } = await solo()
    const eve = await userWithUsername(t, 'eve')
    expect(await addPhoto(t, eve, bench)).toMatchObject({ ok: false })
    expect(await fileCount(t)).toBe(0)
    await expect(
      eve.user.mutation(api.workoutPhotos.removePhoto, { workoutExerciseId: bench }),
    ).rejects.toThrow(/not found/i)
  })

  // The type check isn't covered: convex-test doesn't record content types.
  it('refuses a file that is too large, and frees it', async () => {
    const { t, alice, bench } = await solo()
    const storageId = await store(t, 1024 * 1024 + 1)
    expect(
      await alice.user.mutation(api.workoutPhotos.setPhoto, {
        workoutExerciseId: bench,
        storageId,
        width: 10,
        height: 10,
      }),
    ).toMatchObject({ ok: false })
    expect(await fileCount(t)).toBe(0)
  })

  it('requires sign-in', async () => {
    const { t } = await solo()
    await expect(t.mutation(api.workoutPhotos.generateUploadUrl, {})).rejects.toThrow(/not signed in/i)
  })
})

describe('the cover', () => {
  it('is the first photo in exercise order, whichever was added first', async () => {
    const { t, alice, workoutId, bench, squat } = await solo()
    await completeAll(alice)
    await alice.user.mutation(api.workouts.finish, { workoutId })
    expect((await history(alice))[0]!.cover).toBeNull()

    await addPhoto(t, alice, squat, { width: 800, height: 600 })
    expect((await history(alice))[0]!.cover).toMatchObject({ width: 800, height: 600 })
    await addPhoto(t, alice, bench, { width: 600, height: 800 })
    expect((await history(alice))[0]!.cover).toMatchObject({ width: 600, height: 800 })
  })

  it('is seen by friends, not by strangers', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    const carol = await userWithUsername(t, 'carol')
    const { workoutId, bench } = await activeWorkout(t, alice)
    await completeAll(alice)
    await alice.user.mutation(api.workouts.finish, { workoutId })
    await addPhoto(t, alice, bench)

    const seen = await bob.user.query(api.friends.friendWorkouts, { userId: alice.userId })
    expect(seen!.workouts[0]!.cover).not.toBeNull()
    const detail = await bob.user.query(api.friends.getFriendWorkoutDetail, { workoutId })
    expect(detail!.exercises[0]!.photo).not.toBeNull()

    expect(await carol.user.query(api.friends.friendWorkouts, { userId: alice.userId })).toBeNull()
    expect(await carol.user.query(api.friends.getFriendWorkoutDetail, { workoutId })).toBeNull()
  })
})

describe('freeing storage', () => {
  async function withPhotos() {
    const s = await solo()
    await addPhoto(s.t, s.alice, s.bench)
    await addPhoto(s.t, s.alice, s.squat)
    expect(await fileCount(s.t)).toBe(2)
    return s
  }

  it('on replacing', async () => {
    const { t, alice, bench } = await withPhotos()
    await addPhoto(t, alice, bench)
    expect(await fileCount(t)).toBe(2)
  })

  it('on removing the photo', async () => {
    const { t, alice, bench } = await withPhotos()
    await alice.user.mutation(api.workoutPhotos.removePhoto, { workoutExerciseId: bench })
    expect(await fileCount(t)).toBe(1)
    const active = (await alice.user.query(api.workouts.getActive, {}))!
    expect(active.exercises[0]!.photo).toBeNull()
  })

  it('on removing the exercise', async () => {
    const { t, alice, bench } = await withPhotos()
    await alice.user.mutation(api.workouts.removeExercise, { workoutExerciseId: bench })
    expect(await fileCount(t)).toBe(1)
  })

  it('on cancelling', async () => {
    const { t, alice, workoutId } = await withPhotos()
    await alice.user.mutation(api.workouts.cancel, { workoutId })
    expect(await fileCount(t)).toBe(0)
  })

  it('on finishing with nothing done', async () => {
    const { t, alice, workoutId } = await withPhotos()
    await alice.user.mutation(api.workouts.finish, { workoutId })
    expect(await fileCount(t)).toBe(0)
  })

  it('on finishing with one exercise unfinished, keeping the other', async () => {
    const { t, alice, workoutId } = await withPhotos()
    const active = (await alice.user.query(api.workouts.getActive, {}))!
    await alice.user.mutation(api.workouts.updateSet, {
      setId: active.exercises[0]!.sets[0]!._id,
      weightKg: 60,
      reps: 5,
      completed: true,
    })
    await alice.user.mutation(api.workouts.finish, { workoutId })
    expect(await fileCount(t)).toBe(1)
  })

  it('on deleting the workout', async () => {
    const { t, alice, workoutId } = await withPhotos()
    await completeAll(alice)
    await alice.user.mutation(api.workouts.finish, { workoutId })
    await alice.user.mutation(api.history.deleteWorkout, { workoutId })
    expect(await fileCount(t)).toBe(0)
  })

  it('on deleting the account', async () => {
    const { t, alice } = await withPhotos()
    await deleteAccountAndPurge(t, alice.user)
    expect(await fileCount(t)).toBe(0)
  })
})
