import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import {
  createBackend,
  userWithUsername,
  type T,
  deleteAccountAndPurge,
} from './test.helpers'

describe('friend request notifications', () => {
  it('notifies the recipient when a request arrives', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')

    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })

    expect(await bob.user.query(api.notifications.listUnread, {})).toMatchObject([
      { kind: 'friend_request_received', fromUserId: alice.userId, fromName: 'alice' },
    ])
    // The sender gets nothing yet — only the recipient.
    expect(await alice.user.query(api.notifications.listUnread, {})).toEqual([])
  })

  it('notifies the sender on accept and retires the recipient notice', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')

    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })
    const [incoming] = await bob.user.query(api.friends.myIncomingRequests, {})
    await bob.user.mutation(api.friends.acceptFriendRequest, { requestId: incoming.requestId })

    expect(await alice.user.query(api.notifications.listUnread, {})).toMatchObject([
      { kind: 'friend_request_accepted', fromUserId: bob.userId },
    ])
    // Bob's "alice sent you a friend request" is stale now that he accepted
    // it from the Friends page rather than the banner.
    expect(await bob.user.query(api.notifications.listUnread, {})).toEqual([])
  })

  it('retires the recipient notice when the request is declined', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')

    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })
    const [incoming] = await bob.user.query(api.friends.myIncomingRequests, {})
    await bob.user.mutation(api.friends.declineFriendRequest, { requestId: incoming.requestId })

    expect(await bob.user.query(api.notifications.listUnread, {})).toEqual([])
    expect(await alice.user.query(api.notifications.listUnread, {})).toEqual([])
  })
})

describe('sender naming', () => {
  it('prefers the display name', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')
    await alice.user.mutation(api.profiles.updateDisplayName, { displayName: 'Alice A' })

    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })

    expect((await bob.user.query(api.notifications.listUnread, {}))[0].fromName).toBe('Alice A')
  })

  // A friend-request notice names someone you haven't accepted yet, so it
  // must never surface their email address (unlike friends.ts's profileFor,
  // which does fall back to email for people you're already friends with).
  it('falls back to the username, never the email', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')

    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })

    const { fromName } = (await bob.user.query(api.notifications.listUnread, {}))[0]
    expect(fromName).toBe('alice')
    expect(fromName).not.toContain('@')
  })
})

describe('markRead', () => {
  it('removes a notification from the unread list', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')
    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })

    const [notification] = await bob.user.query(api.notifications.listUnread, {})
    await bob.user.mutation(api.notifications.markRead, { notificationId: notification._id })

    expect(await bob.user.query(api.notifications.listUnread, {})).toEqual([])
  })

  it("refuses to mark someone else's notification read", async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')
    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })

    const [notification] = await bob.user.query(api.notifications.listUnread, {})
    await expect(
      alice.user.mutation(api.notifications.markRead, { notificationId: notification._id }),
    ).rejects.toThrow(/not found/i)
  })

  it('requires sign-in', async () => {
    const t: T = createBackend()
    expect(await t.query(api.notifications.listUnread, {})).toEqual([])
  })
})

describe('the inbox', () => {
  it('lists newest first, whether or not older ones have been read', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')
    const carol = await userWithUsername(t, 'carol')
    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })
    await bob.user.mutation(api.notifications.markAllRead, {})
    await carol.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })

    const { page } = await bob.user.query(api.notifications.listRecent, {
      paginationOpts: { numItems: 10, cursor: null },
    })
    expect(page.map((n) => n.fromName)).toEqual(['carol', 'alice'])
  })

  it('never shows the retired ping kinds', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')
    await t.run(async (ctx) => {
      for (const kind of ['ping_received', 'workout_finished_after_ping'] as const) {
        await ctx.db.insert('notifications', {
          userId: bob.userId,
          fromUserId: alice.userId,
          kind,
          createdAt: 1,
        })
      }
    })
    expect(await bob.user.query(api.notifications.listUnread, { includeTraining: true })).toEqual([])
    const { page } = await bob.user.query(api.notifications.listRecent, {
      includeTraining: true,
      paginationOpts: { numItems: 10, cursor: null },
    })
    expect(page).toEqual([])
  })
})

describe('account deletion', () => {
  it('clears notifications in both directions', async () => {
    const t = createBackend()
    const alice = await userWithUsername(t, 'alice')
    const bob = await userWithUsername(t, 'bob')

    // alice -> bob (bob receives one, referencing alice as sender)
    await alice.user.mutation(api.friends.sendFriendRequest, { username: 'bob' })
    expect(await bob.user.query(api.notifications.listUnread, {})).toHaveLength(1)

    await deleteAccountAndPurge(t, alice.user)

    // Bob's notice pointed at a now-deleted sender; it should be gone rather
    // than rendering as "Someone".
    expect(await bob.user.query(api.notifications.listUnread, {})).toEqual([])
    const remaining = await t.run(async (ctx) => ctx.db.query('notifications').collect())
    expect(remaining).toEqual([])
  })
})
