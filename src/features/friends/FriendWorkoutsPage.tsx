import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'convex/react'
import { Box, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { WorkoutCard } from '../workouts/WorkoutCard'
import { TrainingNow } from './TrainingNow'
import { NowPlayingCard } from '../spotify/NowPlayingCard'
import { BackIcon } from '../../components/icons'

// Read-only: a friend's (or a public opt-in user's) workout history. Same
// card shape as your own History tab; tapping one opens a read-only detail
// view (FriendWorkoutDetailPage).
export function FriendWorkoutsPage() {
  const { userId } = useParams()
  const data = useQuery(api.friends.friendWorkouts, { userId: userId as Id<'users'> })

  return (
    <Box>
      <Typography component={Link} to="/friends" variant="body2" color="text.secondary" sx={{ textDecoration: 'none' }}>
        <BackIcon /> Friends
      </Typography>

      {data === undefined ? (
        <Typography sx={{ mt: 4, textAlign: 'center' }} color="text.secondary">
          Loading…
        </Typography>
      ) : data === null ? (
        <Typography sx={{ mt: 4, textAlign: 'center' }} color="text.secondary">
          Can't view this — you're not friends, and their workouts aren't public.
        </Typography>
      ) : (
        <>
          <Typography noWrap variant="h4" sx={{ mt: 1, fontWeight: 'bold' }}>
            {data.displayName}
          </Typography>
          {data.trainingSince !== null && <TrainingNow since={data.trainingSince} />}
          <NowPlayingCard userId={userId as Id<'users'>} />
          {data.workouts.length === 0 ? (
            <Typography sx={{ mt: 4, textAlign: 'center' }} color="text.secondary">
              No workouts logged yet.
            </Typography>
          ) : (
            <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              {data.workouts.map((w) => (
                <WorkoutCard key={w._id} workout={w} to={`/friends/${userId}/${w._id}`} />
              ))}
            </Box>
          )}
        </>
      )}
    </Box>
  )
}
