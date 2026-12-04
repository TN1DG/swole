import { v, ConvexError } from 'convex/values'
import { mutation, query } from './_generated/server'

/**
 * Friend gym pings are gone, replaced by automatic training alerts
 * (trainingAlerts.ts). What's left answers app shells cached from before: this
 * is a precaching PWA, an old shell queries getAckPrompt on every screen, and a
 * query that no longer exists crashes it. Remove, together with the gymPings
 * table and the ping notification kinds, once those shells have aged out.
 */

export const getAckPrompt = query({
  args: {},
  handler: async (): Promise<null> => null,
})

export const getThread = query({
  args: { friendUserId: v.id('users') },
  handler: async (): Promise<never[]> => [],
})

export const send = mutation({
  args: { toUserId: v.id('users') },
  handler: async () => {
    throw new ConvexError('Pings are now automatic. Refresh Swole to update.')
  },
})

export const acknowledge = mutation({
  args: { pingId: v.id('gymPings') },
  handler: async () => null,
})

export const dismissPrompt = mutation({
  args: { pingId: v.id('gymPings') },
  handler: async () => null,
})
