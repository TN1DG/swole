import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { ALERT_COOLDOWN_MS } from './trainingAlerts'
import {
  createBackend,
  createBuiltInExercise,
  makeFriends,
  twoFriends,
  userWithUsername,
  type T,
} from './test.helpers'

type Person = Awaited<ReturnType<typeof userWithUsername>>

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers)

async function startWorkout(t: T, who: Person) {
  const exerciseId = await createBuiltInExercise(t)
  const workoutId = await who.user.mutation(api.workouts.start, {})
  await who.user.mutation(api.workouts.addExercise, { workoutId, exerciseId })
  return workoutId
}

async function completeSet(t: T, who: Person, completed = true) {
  const active = await who.user.query(api.workouts.getActive, {})
  await who.user.mutation(api.workouts.updateSet, {
    setId: active!.exercises[0]!.sets[0]!._id,
    weightKg: 60,
    reps: 5,
    completed,
  })
  await settle(t)
}

const alerts = async (who: Person) =>
  (await who.user.query(api.notifications.listUnread, { includeTraining: true })).filter(
    (n) => n.kind === 'friend_training',
  )

const noticeCount = (t: T) =>
  t.run(async (ctx) => (await ctx.db.query('notifications').collect()).length)

async function train(t: T, who: Person): Promise<Id<'workouts'>> {
  const workoutId = await startWorkout(t, who)
  await completeSet(t, who)
  return workoutId
}

async function trainThenCancel(t: T, who: Person) {
  await who.user.mutation(api.workouts.cancel, { workoutId: await train(t, who) })
  await settle(t)
}

describe('training alerts', () => {
  it('tells friends on the first completed set, not on starting', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    await startWorkout(t, alice)
    await settle(t)
    expect(await alerts(bob)).toEqual([])

    await completeSet(t, alice)
    expect(await alerts(bob)).toMatchObject([{ fromUserId: alice.userId, fromName: 'alice' }])
    expect(await alerts(alice)).toEqual([])
  })

  it('tells them once per workout', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    await train(t, alice)
    await completeSet(t, alice, false)
    await completeSet(t, alice)
    expect(await alerts(bob)).toHaveLength(1)
  })

  it('waits out the cooldown between workouts', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    await trainThenCancel(t, alice)
    await trainThenCancel(t, alice)
    expect(await noticeCount(t)).toBe(1)

    vi.setSystemTime(Date.now() + ALERT_COOLDOWN_MS)
    await train(t, alice)
    expect(await noticeCount(t)).toBe(2)
    expect(await alerts(bob)).toHaveLength(1)
  })

  it('respects both switches, which default to on', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    expect(await alice.user.query(api.trainingAlerts.getSettings, {})).toEqual({
      share: true,
      receive: true,
    })

    await bob.user.mutation(api.trainingAlerts.setSettings, { receive: false })
    await trainThenCancel(t, alice)
    expect(await noticeCount(t)).toBe(0)

    await bob.user.mutation(api.trainingAlerts.setSettings, { receive: true })
    await alice.user.mutation(api.trainingAlerts.setSettings, { share: false })
    vi.setSystemTime(Date.now() + ALERT_COOLDOWN_MS)
    await train(t, alice)
    expect(await noticeCount(t)).toBe(0)
  })

  it('never reaches a stranger', async () => {
    const t = createBackend()
    const { alice } = await twoFriends(t)
    const carol = await userWithUsername(t, 'carol')
    await train(t, alice)
    expect(await alerts(carol)).toEqual([])
  })

  it.each([true, false])('is silent across a block (blocked by the friend: %s)', async (byFriend) => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    const [blocker, blocked] = byFriend ? [bob, alice] : [alice, bob]
    await blocker.user.mutation(api.feed.blockUser, { userId: blocked.userId })
    await train(t, alice)
    expect(await alerts(bob)).toEqual([])
  })

  it.each(['finish', 'cancel'] as const)('is retired on %s', async (how) => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    const workoutId = await train(t, alice)
    expect(await alerts(bob)).toHaveLength(1)
    await alice.user.mutation(api.workouts[how], { workoutId })
    await settle(t)
    expect(await alerts(bob)).toEqual([])
  })

  it('reaches every friend, past one batch', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    for (let i = 0; i < 30; i++) {
      const friend = await userWithUsername(t, `friend${i}`)
      await makeFriends(t, alice.userId, friend.userId)
    }
    await train(t, alice)
    expect(await noticeCount(t)).toBe(30)
  })

  // An older cached shell crashes on a kind it has no wording for.
  it('is left out for clients that do not ask for it', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    await train(t, alice)
    expect(await bob.user.query(api.notifications.listUnread, {})).toEqual([])
    const { page } = await bob.user.query(api.notifications.listRecent, {
      paginationOpts: { numItems: 10, cursor: null },
    })
    expect(page).toEqual([])
  })
})

describe('"in the gym now" on a friend\'s page', () => {
  const since = async (viewer: Person, who: Person) =>
    (await viewer.user.query(api.friends.friendWorkouts, { userId: who.userId }))?.trainingSince

  it('shows from the first set until the workout ends', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    const workoutId = await startWorkout(t, alice)
    expect(await since(bob, alice)).toBeNull()
    await completeSet(t, alice)
    expect(await since(bob, alice)).toEqual(expect.any(Number))
    await alice.user.mutation(api.workouts.finish, { workoutId })
    await settle(t)
    expect(await since(bob, alice)).toBeNull()
  })

  it('is hidden by the switch, by a block, and from a public viewer', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    const carol = await userWithUsername(t, 'carol')
    await train(t, alice)
    await t.run(async (ctx) => {
      const profile = await ctx.db
        .query('profiles')
        .withIndex('by_user', (q) => q.eq('userId', alice.userId))
        .unique()
      await ctx.db.patch(profile!._id, { workoutsPublic: true })
    })
    expect(await since(carol, alice)).toBeNull()

    await alice.user.mutation(api.trainingAlerts.setSettings, { share: false })
    expect(await since(bob, alice)).toBeNull()
    await alice.user.mutation(api.trainingAlerts.setSettings, { share: true })
    expect(await since(bob, alice)).toEqual(expect.any(Number))
    await alice.user.mutation(api.feed.blockUser, { userId: bob.userId })
    expect(await since(bob, alice)).toBeNull()
  })
})

describe('retired pings', () => {
  it('still answer an old cached shell', async () => {
    const t = createBackend()
    const { alice, bob } = await twoFriends(t)
    expect(await alice.user.query(api.pings.getAckPrompt, {})).toBeNull()
    expect(await alice.user.query(api.pings.getThread, { friendUserId: bob.userId })).toEqual([])
    await expect(
      alice.user.mutation(api.pings.send, { toUserId: bob.userId }),
    ).rejects.toThrow(/refresh/i)
  })
})
