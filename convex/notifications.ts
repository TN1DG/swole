import { v } from 'convex/values'
import { paginationOptsValidator } from 'convex/server'
import { getAuthUserId } from '@convex-dev/auth/server'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { requireWriter } from './rateLimiter'
import type { Doc, Id } from './_generated/dataModel'
import { publicIdentity } from './identity'
import { queuePush, type PushPayload } from './push'

// How many unread notices the banner stack will ever need at once. Also the
// ceiling on the "mark superseded ones read" sweep below.
const MAX_UNREAD = 20

export type NotificationKind =
  | 'friend_request_received'
  | 'friend_request_accepted'
  | 'friend_training'
  | 'post_liked'
  | 'post_commented'
  | 'post_reposted'

// Who a notification is about. Kept local rather than importing friends.ts's
// `profileFor`: that one is private to its own file by the repo's
// domain-file convention, and this needs to resolve a *non-friend* (the
// sender of a friend request you haven't accepted yet).
//
// Deliberately falls back to the username, NOT the email the way
// friends.ts's profileFor does. A friend-request notice names someone you
// haven't accepted yet, so surfacing their email address here would leak it
// to a stranger; the username is already public (it's how people find each
// other). In practice onboarding requires both a username and a display
// name, so the final fallback is close to unreachable.
async function senderName(ctx: QueryCtx, userId: Id<'users'>): Promise<string> {
  return (await publicIdentity(ctx, userId)).displayName
}

// The device notification for a notice. Same wording as the in-app banner
// (src/components/NotificationsBanner.tsx), and the same place to land.
function pushFor(args: {
  kind: NotificationKind
  who: string
  fromUserId: Id<'users'>
  postId?: Id<'posts'>
  count: number
}): PushPayload {
  const { kind, who, fromUserId, postId, count } = args
  const others = count > 1 ? ` and ${count - 1} other${count > 2 ? 's' : ''}` : ''
  const post = postId ? `/feed/${postId}` : '/friends'
  switch (kind) {
    case 'friend_request_received':
      return { title: `${who} sent you a friend request`, url: '/friends?tab=chats' }
    case 'friend_request_accepted':
      return { title: `${who} accepted your friend request`, url: '/friends?tab=chats' }
    case 'friend_training':
      return {
        title: `${who} is in the gym 💪`,
        url: `/friends/${fromUserId}`,
        tag: `training-${fromUserId}`,
      }
    // One notification per post and kind: a busy post updates its count instead of
    // filling someone's lock screen.
    case 'post_liked':
      return { title: `${who}${others} liked your post`, url: post, tag: `like-${postId}` }
    case 'post_commented':
      return {
        title: `${who}${others} commented on your post`,
        url: post,
        tag: `comment-${postId}`,
      }
    case 'post_reposted':
      return { title: `${who}${others} reposted you`, url: post, tag: `repost-${postId}` }
  }
}

async function pushNotice(
  ctx: MutationCtx,
  args: {
    userId: Id<'users'>
    kind: NotificationKind
    fromUserId: Id<'users'>
    postId?: Id<'posts'>
  },
  count: number,
) {
  await queuePush(ctx, {
    toUserId: args.userId,
    fromUserId: args.fromUserId,
    payload: pushFor({ ...args, who: await senderName(ctx, args.fromUserId), count }),
  })
}

/**
 * Records a notification. A plain helper, not a Convex function: every caller
 * is already inside a mutation, so this runs in that same transaction — if
 * the surrounding action rolls back, so does its notification.
 *
 * Callers should treat this as best-effort and not let it block the real
 * work.
 */
export async function notify(
  ctx: MutationCtx,
  args: {
    userId: Id<'users'>
    kind: NotificationKind
    fromUserId: Id<'users'>
    workoutId?: Id<'workouts'>
    postId?: Id<'posts'>
    /**
     * Fold this into an existing unread notice about the same post instead
     * of stacking another row. The banner shows at most 3 at once, so
     * without this a post with a handful of likes buries every friend
     * request behind it within a day.
     *
     * Uses the same shape as markHandled below — take the unread page and
     * filter in JS — so it needs no new index.
     */
    coalesceOnPost?: boolean
  },
) {
  if (args.coalesceOnPost && args.postId !== undefined) {
    const unread = await ctx.db
      .query('notifications')
      .withIndex('by_user_readAt', (q) => q.eq('userId', args.userId).eq('readAt', undefined))
      .order('desc')
      .take(MAX_UNREAD)
    const existing = unread.find((n) => n.kind === args.kind && n.postId === args.postId)
    if (existing) {
      await ctx.db.patch(existing._id, {
        createdAt: Date.now(),
        // Whoever acted most recently is the one the banner names.
        fromUserId: args.fromUserId,
        count: (existing.count ?? 1) + 1,
      })
      await pushNotice(ctx, args, (existing.count ?? 1) + 1)
      return
    }
  }

  // Built field by field rather than spreading `args`: `undefined` is not a
  // valid Convex value, so an absent optional has to be genuinely absent.
  await ctx.db.insert('notifications', {
    userId: args.userId,
    kind: args.kind,
    fromUserId: args.fromUserId,
    createdAt: Date.now(),
    ...(args.workoutId !== undefined && { workoutId: args.workoutId }),
    ...(args.postId !== undefined && { postId: args.postId }),
  })
  await pushNotice(ctx, args, 1)
}

/**
 * Marks unread notifications of one kind from one person as read, for when
 * the user handles the underlying thing somewhere other than the banner —
 * e.g. accepting a friend request from the Friends page. Without this the
 * banner would keep saying "X sent you a friend request" after you'd already
 * accepted it.
 */
export async function markHandled(
  ctx: MutationCtx,
  userId: Id<'users'>,
  kind: NotificationKind,
  fromUserId: Id<'users'>,
) {
  const unread = await ctx.db
    .query('notifications')
    .withIndex('by_user_readAt', (q) => q.eq('userId', userId).eq('readAt', undefined))
    .take(MAX_UNREAD)

  const now = Date.now()
  for (const notification of unread) {
    if (notification.kind === kind && notification.fromUserId === fromUserId) {
      await ctx.db.patch(notification._id, { readAt: now })
    }
  }
}

// Notices that can be shown. Retired kinds never are, and training alerts only to
// a client that says it knows them: an older cached shell crashes on a kind it has
// no wording for.
type ShownNotice = Doc<'notifications'> & { kind: NotificationKind }

const includeTrainingArg = { includeTraining: v.optional(v.boolean()) }

function hiddenKinds(includeTraining: boolean | undefined): Doc<'notifications'>['kind'][] {
  return [
    'ping_received',
    'workout_finished_after_ping',
    ...(includeTraining ? [] : ['friend_training' as const]),
  ]
}

async function describeNotice(ctx: QueryCtx, notice: ShownNotice) {
  return {
    _id: notice._id,
    kind: notice.kind,
    fromUserId: notice.fromUserId,
    fromName: await senderName(ctx, notice.fromUserId),
    createdAt: notice.createdAt,
    workoutId: notice.workoutId ?? null,
    postId: notice.postId ?? null,
    othersCount: (notice.count ?? 1) - 1,
  }
}

// Every unread notification for the caller, newest first, with the sender's
// display name resolved for the banner copy.
export const listUnread = query({
  args: includeTrainingArg,
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return []

    const hidden = hiddenKinds(args.includeTraining)
    const unread = await ctx.db
      .query('notifications')
      .withIndex('by_user_readAt', (q) => q.eq('userId', userId).eq('readAt', undefined))
      .order('desc')
      .filter((q) => q.and(...hidden.map((kind) => q.neq(q.field('kind'), kind))))
      .take(MAX_UNREAD)

    return Promise.all(unread.map((n) => describeNotice(ctx, n as ShownNotice)))
  },
})

// The notifications inbox: read and unread together, newest first.
//
// Shipped alongside the feed rather than after it. The banner shows at most
// three at a time and has no overflow, so likes and comments would otherwise
// push friend requests off the only surface that ever displays them.
export const listRecent = query({
  args: { paginationOpts: paginationOptsValidator, ...includeTrainingArg },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return { page: [], isDone: true, continueCursor: '' }

    const hidden = hiddenKinds(args.includeTraining)
    // Not by_user_readAt: that orders by when things were read, which put
    // everything unread after everything read.
    const result = await ctx.db
      .query('notifications')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .order('desc')
      .filter((q) => q.and(...hidden.map((kind) => q.neq(q.field('kind'), kind))))
      .paginate(args.paginationOpts)

    const page = await Promise.all(
      result.page.map(async (n) => ({
        ...(await describeNotice(ctx, n as ShownNotice)),
        readAt: n.readAt ?? null,
      })),
    )
    return { ...result, page }
  },
})

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireWriter(ctx)

    const unread = await ctx.db
      .query('notifications')
      .withIndex('by_user_readAt', (q) => q.eq('userId', userId).eq('readAt', undefined))
      .take(MAX_UNREAD)

    const now = Date.now()
    for (const notification of unread) {
      await ctx.db.patch(notification._id, { readAt: now })
    }
    return { marked: unread.length }
  },
})

export const markRead = mutation({
  args: { notificationId: v.id('notifications') },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)

    const notification = await ctx.db.get(args.notificationId)
    if (!notification || notification.userId !== userId) {
      throw new Error('Notification not found')
    }
    if (notification.readAt !== undefined) return
    await ctx.db.patch(args.notificationId, { readAt: Date.now() })
  },
})
