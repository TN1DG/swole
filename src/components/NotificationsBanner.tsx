import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { Button, Typography } from '@mui/material'
import type { FunctionReturnType } from 'convex/server'
import { api } from '../../convex/_generated/api'
import { InlineNotice } from './InlineNotice'

type Notification = FunctionReturnType<typeof api.notifications.listUnread>[number]

// How many stack at once. The rest stay unread until these are cleared and
// the next ones surface, or until the reader taps the header bell / "See
// all" link to open the full /notifications inbox instead.
const MAX_VISIBLE = 3

// What each kind says and where tapping it goes. Kept as one lookup rather
// than a switch inside the render so adding a kind is a single edit.
function describe(notification: Notification, trainingOthers = 0): { text: string; actionLabel: string; to: string } {
  const who = notification.fromName
  switch (notification.kind) {
    case 'friend_request_received':
      return { text: `${who} sent you a friend request`, actionLabel: 'View', to: '/friends' }
    case 'friend_request_accepted':
      return { text: `${who} accepted your friend request`, actionLabel: 'View', to: '/friends' }
    case 'friend_training': {
      const others = trainingOthers > 0 ? ` and ${trainingOthers} other${trainingOthers > 1 ? 's' : ''}` : ''
      return {
        text: `${who}${others} ${trainingOthers > 0 ? 'are' : 'is'} in the gym 💪`,
        actionLabel: 'View',
        to: trainingOthers > 0 ? '/notifications' : `/friends/${notification.fromUserId}`,
      }
    }
    case 'post_liked':
    case 'post_commented':
    case 'post_reposted': {
      const others =
        notification.othersCount > 0
          ? ` and ${notification.othersCount} other${notification.othersCount > 1 ? 's' : ''}`
          : ''
      const verb =
        notification.kind === 'post_liked'
          ? 'liked your post'
          : notification.kind === 'post_commented'
            ? 'commented on your post'
            : 'reposted you'
      return {
        text: `${who}${others} ${verb}`,
        actionLabel: 'View',
        to: notification.postId ? `/feed/${notification.postId}` : '/notifications',
      }
    }
    // A kind from a newer server than this bundle must not crash the app.
    default:
      return { text: `New activity from ${who}`, actionLabel: 'View', to: '/notifications' }
  }
}

// App-wide (mounted once in AppLayout, not per-route) so a notice raised
// while you're deep in a workout still reaches you.
export function NotificationsBanner() {
  const notifications = useQuery(api.notifications.listUnread, { includeTraining: true })
  const markRead = useMutation(api.notifications.markRead)
  const navigate = useNavigate()

  // Hide instantly on tap; the server round-trip that actually marks it read
  // would otherwise leave the banner on screen for a beat.
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  if (!notifications) return null
  const undismissed = notifications.filter((n) => !dismissed.has(n._id))
  // However many friends are training, they take one line between them, so they
  // never crowd a friend request out of the stack.
  const training = undismissed.filter((n) => n.kind === 'friend_training')
  const trainingPeople = new Set(training.map((n) => n.fromUserId)).size
  const lines = undismissed.filter((n) => n.kind !== 'friend_training' || n === training[0])
  const visible = lines.slice(0, MAX_VISIBLE)
  if (visible.length === 0) return null
  // Anything past the third has nowhere to go in this stack, so point at the
  // inbox rather than silently queueing it behind the others.
  const overflow = lines.length - visible.length

  function hide(notices: Notification[]) {
    setDismissed((prev) => new Set([...prev, ...notices.map((n) => n._id)]))
  }

  const markOne = (n: Notification) => markRead({ notificationId: n._id }).catch(() => {})
  // Everything one line of the stack stands for.
  const group = (n: Notification) => (n.kind === 'friend_training' ? training : [n])
  const othersFor = (n: Notification) => (n.kind === 'friend_training' ? trainingPeople - 1 : 0)

  async function handleAction(notification: Notification) {
    hide(group(notification))
    await Promise.all(group(notification).map(markOne))
    navigate(describe(notification, othersFor(notification)).to)
  }

  return (
    <>
      {visible.map((notification) => {
        const { text, actionLabel } = describe(notification, othersFor(notification))
        return (
          <InlineNotice
            key={notification._id}
            onDismiss={() => {
              hide(group(notification))
              for (const n of group(notification)) void markOne(n)
            }}
            action={
              <Button
                variant="contained"
                size="small"
                onClick={() => void handleAction(notification)}
              >
                {actionLabel}
              </Button>
            }
          >
            {text}
          </InlineNotice>
        )
      })}
      {overflow > 0 && (
        <Typography
          component={Link}
          to="/notifications"
          variant="body2"
          color="primary.main"
          sx={{ display: 'block', mb: 1.5, textDecoration: 'underline' }}
        >
          See all {undismissed.length} notifications
        </Typography>
      )}
    </>
  )
}
