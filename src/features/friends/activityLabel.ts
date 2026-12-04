import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../../convex/_generated/api'

type Activity = FunctionReturnType<typeof api.friendThread.lastActivity>[number]

// One-line, icon-prefixed summary of a friend's most recent activity, for
// the Friends-list row preview. Pure formatting only — the query already
// picked which activity is "most recent" (see convex/friendThread.ts).
export function formatLastActivity(activity: Activity): { icon: 'photo' | 'challenge' | 'won' | null; text: string } {
  if (activity.kind === 'message') {
    return {
      icon: activity.hasImage ? 'photo' : null,
      text: (activity.isMine ? 'You: ' : '') + (activity.text || 'Photo'),
    }
  }

  // challenge
  if (activity.status === 'pending') {
    return { icon: 'challenge', text: activity.isMine ? 'Challenge sent' : 'New challenge' }
  }
  if (activity.status === 'active') {
    return { icon: 'challenge', text: 'Challenge active' }
  }
  if (activity.status === 'declined') {
    return { icon: 'challenge', text: 'Challenge declined' }
  }
  if (activity.status === 'cancelled') {
    return { icon: 'challenge', text: 'Challenge cancelled' }
  }
  // resolved
  if (activity.outcome === 'won') return { icon: 'won', text: 'You won the challenge!' }
  if (activity.outcome === 'lost') return { icon: 'challenge', text: 'Challenge lost' }
  return { icon: 'challenge', text: 'Challenge tied' }
}
