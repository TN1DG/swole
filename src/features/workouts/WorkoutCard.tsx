import { Link } from 'react-router-dom'
import { Box, Typography } from '@mui/material'
import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../../convex/_generated/api'
import { formatDuration } from '../../../convex/fitness'
import { GlassTile } from '../../components/GlassTile'
import { formatShortDate } from '../../lib/dates'
import { photoShape, type PhotoShape } from '../../lib/photoShape'
import { useWeightUnit } from '../../lib/useWeightUnit'

type Workout = FunctionReturnType<typeof api.history.listCompleted>['page'][number]

const CARD_HEIGHT = 120
const PHOTO_HEIGHT = 96
const PHOTO_WIDTH: Record<PhotoShape, number> = { portrait: 72, square: 96, landscape: 128 }
const MAX_EXERCISES = 4

/**
 * A finished workout in a list: yours (History) or a friend's. Every card is the
 * same height whatever the photo or the number of exercises; only the photo's
 * frame changes, to suit its orientation.
 */
export function WorkoutCard({ workout, to }: { workout: Workout; to: string }) {
  const { formatWeightWithUnit } = useWeightUnit()
  const { cover } = workout
  const shown = workout.exercises.slice(0, MAX_EXERCISES)
  const hidden = workout.exercises.length - shown.length

  return (
    <Link to={to} style={{ textDecoration: 'none', display: 'block' }}>
      <GlassTile
        sx={{
          display: 'flex',
          gap: 1.5,
          height: CARD_HEIGHT,
          p: '11px', // + the 1px border = 12
          borderRadius: '8px',
          overflow: 'hidden',
          color: 'text.primary',
        }}
      >
        {cover && (
          <Box
            component="img"
            src={cover.url}
            alt=""
            loading="lazy"
            decoding="async"
            sx={{
              flexShrink: 0,
              width: PHOTO_WIDTH[photoShape(cover)],
              height: PHOTO_HEIGHT,
              objectFit: 'cover',
              borderRadius: '6px',
              bgcolor: 'surface2.main',
            }}
          />
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1 }}>
            <Typography noWrap sx={{ minWidth: 0, fontWeight: 600, lineHeight: 1.35 }}>
              {workout.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
              {formatShortDate(workout.startedAt)}
            </Typography>
          </Box>
          <Typography
            noWrap
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}
          >
            {formatDuration(workout.durationMs)} · {formatWeightWithUnit(workout.totalVolumeKg)} ·{' '}
            {workout.setCount} sets
          </Typography>
          <Box
            component="ul"
            sx={{
              m: 0,
              mt: 0.25,
              p: 0,
              listStyle: 'none',
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              columnGap: 1,
            }}
          >
            {shown.map((ex, i) => (
              <Typography key={i} noWrap component="li" variant="caption" sx={{ lineHeight: 1.4 }}>
                {ex.setCount} × {ex.name}
              </Typography>
            ))}
          </Box>
          {hidden > 0 && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }}>
              +{hidden} more
            </Typography>
          )}
        </Box>
      </GlassTile>
    </Link>
  )
}
