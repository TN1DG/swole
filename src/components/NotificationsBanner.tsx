import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { Button, ButtonBase, IconButton, Typography } from '@mui/material'
import type { FunctionReturnType } from 'convex/server'
import { api } from '../../convex/_generated/api'
import { GlassTile } from './GlassTile'
import { CloseIcon } from './icons'

type Notification = FunctionReturnType<typeof api.notifications.listUnread>[number]

// What each kind says and where tapping it goes. Kept as one lookup rather
// than a switch inside the render so adding a kind is a single edit.
function describe(notification: Notification, trainingOthers = 0): { text: string; to: string } {
  const who = notification.fromName
  switch (notification.kind) {
    case 'friend_request_received':
      return { text: `${who} sent you a friend request`, to: '/friends' }
    case 'friend_request_accepted':
      return { text: `${who} accepted your friend request`, to: '/friends' }
    case 'friend_training': {
      const others = trainingOthers > 0 ? ` and ${trainingOthers} other${trainingOthers > 1 ? 's' : ''}` : ''
      return {
        text: `${who}${others} ${trainingOthers > 0 ? 'are' : 'is'} in the gym`,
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
        to: notification.postId ? `/feed/${notification.postId}` : '/notifications',
      }
    }
    // A kind from a newer server than this bundle must not crash the app.
    default:
      return { text: `New activity from ${who}`, to: '/notifications' }
  }
}

// App-wide (mounted once in AppLayout, not per-route) so a notice raised
// while you're deep in a workout still reaches you.
export function NotificationsBanner() {
  const notifications = useQuery(api.notifications.listUnread, { includeTraining: true })
  const markRead = useMutation(api.notifications.markRead)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Cached: the Workout tab already subscribes to it.
  const active = useQuery(api.workouts.getActive)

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
  const current = lines[0]
  if (!current) return null
  // The page itself lists them.
  if (pathname === '/notifications') return null
  // Mid-workout the screen belongs to the workout. The bell still shows a dot.
  if (pathname === '/' && active) return null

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

  const { text } = describe(current, othersFor(current))
  const more = lines.length - 1

  return (
    <GlassTile sx={{ mb: 2, display: 'flex', alignItems: 'center', pl: 1.5, borderColor: 'rgb(var(--color-accent-rgb) / 0.3)' }}>
      <ButtonBase
        onClick={() => void handleAction(current)}
        sx={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'flex-start', textAlign: 'left' }}
      >
        <Typography noWrap variant="body2">
          {text}
        </Typography>
      </ButtonBase>
      {more > 0 && (
        <Button component={Link} to="/notifications" size="small" aria-label={`See all ${lines.length} notifications`} sx={{ flexShrink: 0, minWidth: 0 }}>
          +{more}
        </Button>
      )}
      <IconButton
        aria-label="Dismiss"
        sx={{ flexShrink: 0, width: 44, height: 44, color: 'text.secondary' }}
        onClick={() => {
          hide(group(current))
          for (const n of group(current)) void markOne(n)
        }}
      >
        <CloseIcon size={16} />
      </IconButton>
    </GlassTile>
  )
}
