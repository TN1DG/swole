import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { internal } from './_generated/api'
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { isBlockedEitherWay } from './friendships'
import { notify } from './notifications'
import { getOrCreateProfile } from './profiles'
import { requireWriter } from './rateLimiter'

/**
 * "Ada is in the gym": tells someone's friends when they complete the first set
 * of a workout. Not when they start one, so an accidental start tells nobody.
 *
 * Both sides have a switch (absent means on): the lifter can keep their training
 * to themselves, and a friend can decline to hear about it.
 */

// One alert per person per this long, however many workouts they log.
export const ALERT_COOLDOWN_MS = 3 * 60 * 60 * 1000

// Each friend costs a handful of reads and up to two writes.
const FAN_OUT_BATCH = 25
const RETIRE_BATCH = 100

/**
 * Called as a set is completed. Best effort: never throws, because nothing here
 * is worth losing a logged set over.
 */
export async function alertFriendsOnFirstSet(ctx: MutationCtx, workout: Doc<'workouts'>) {
  if (workout.friendsAlertedAt !== undefined) return
  try {
    const anyFriend = await ctx.db
      .query('friendships')
      .withIndex('by_user', (q) => q.eq('userId', workout.ownerId))
      .first()
    if (!anyFriend) return

    const profile = await getOrCreateProfile(ctx, workout.ownerId)
    if (profile.shareTrainingAlerts === false) return

    const now = Date.now()
    // Stamped even inside the cooldown, so this is decided once per workout.
    await ctx.db.patch(workout._id, { friendsAlertedAt: now })
    if (now - (profile.lastTrainingAlertAt ?? 0) < ALERT_COOLDOWN_MS) return

    await ctx.db.patch(profile._id, { lastTrainingAlertAt: now })
    await ctx.scheduler.runAfter(0, internal.trainingAlerts.fanOut, {
      workoutId: workout._id,
      cursor: null,
    })
  } catch (err) {
    console.error('Training alert failed', err)
  }
}

export const fanOut = internalMutation({
  args: { workoutId: v.id('workouts'), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    // Re-read every batch: finishing, discarding or opting out part-way through
    // stops the rest.
    const workout = await ctx.db.get(args.workoutId)
    if (!workout || workout.endedAt !== undefined) return
    const ownerProfile = await ctx.db
      .query('profiles')
      .withIndex('by_user', (q) => q.eq('userId', workout.ownerId))
      .unique()
    if (ownerProfile?.shareTrainingAlerts === false) return

    const { page, isDone, continueCursor } = await ctx.db
      .query('friendships')
      .withIndex('by_user', (q) => q.eq('userId', workout.ownerId))
      .paginate({ numItems: FAN_OUT_BATCH, cursor: args.cursor })

    for (const { friendId } of page) {
      const friendProfile = await ctx.db
        .query('profiles')
        .withIndex('by_user', (q) => q.eq('userId', friendId))
        .unique()
      if (friendProfile?.receiveTrainingAlerts === false) continue
      if (await isBlockedEitherWay(ctx, workout.ownerId, friendId)) continue
      await notify(ctx, {
        userId: friendId,
        kind: 'friend_training',
        fromUserId: workout.ownerId,
        workoutId: workout._id,
      })
    }

    if (!isDone) {
      await ctx.scheduler.runAfter(0, internal.trainingAlerts.fanOut, {
        workoutId: args.workoutId,
        cursor: continueCursor,
      })
    }
  },
})

/** Once the session is over, "is in the gym" is no longer true. */
export async function retireAlerts(ctx: MutationCtx, workout: Doc<'workouts'>) {
  if (workout.friendsAlertedAt === undefined) return
  await ctx.scheduler.runAfter(0, internal.trainingAlerts.retire, {
    workoutId: workout._id,
    cursor: null,
  })
}

export const retire = internalMutation({
  args: { workoutId: v.id('workouts'), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query('notifications')
      .withIndex('by_workoutId', (q) => q.eq('workoutId', args.workoutId))
      .paginate({ numItems: RETIRE_BATCH, cursor: args.cursor })

    const now = Date.now()
    for (const notice of page) {
      if (notice.kind === 'friend_training' && notice.readAt === undefined) {
        await ctx.db.patch(notice._id, { readAt: now })
      }
    }
    if (!isDone) {
      await ctx.scheduler.runAfter(0, internal.trainingAlerts.retire, {
        workoutId: args.workoutId,
        cursor: continueCursor,
      })
    }
  },
})

export const getSettings = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return null
    const profile = await ctx.db
      .query('profiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique()
    return {
      share: profile?.shareTrainingAlerts ?? true,
      receive: profile?.receiveTrainingAlerts ?? true,
    }
  },
})

export const setSettings = mutation({
  args: { share: v.optional(v.boolean()), receive: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)
    const profile = await getOrCreateProfile(ctx, userId)
    await ctx.db.patch(profile._id, {
      ...(args.share !== undefined && { shareTrainingAlerts: args.share }),
      ...(args.receive !== undefined && { receiveTrainingAlerts: args.receive }),
    })
  },
})
