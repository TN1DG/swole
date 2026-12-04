import { useState } from 'react'
import { usePaginatedQuery, useQuery } from 'convex/react'
import { Box, Button, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import { formatShortDate } from '../../lib/dates'
import { useWeightUnit } from '../../lib/useWeightUnit'
import { BarbellIcon, TrophyIcon } from '../../components/icons'
import { FirstVisitTip } from '../../components/FirstVisitTip'
import { GlassTile } from '../../components/GlassTile'
import { SegmentedControl } from '../../components/SegmentedControl'
import { WorkoutCard } from '../workouts/WorkoutCard'
import { CalendarView } from './CalendarView'

export function HistoryPage() {
  const [tab, setTab] = useState<'workouts' | 'records' | 'calendar'>('workouts')

  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
        History
      </Typography>
      <FirstVisitTip tabKey="history" />

      <Box sx={{ mt: 2 }}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: 'workouts', label: 'Workouts' },
            { value: 'records', label: 'Records' },
            { value: 'calendar', label: 'Calendar' },
          ]}
        />
      </Box>

      {tab === 'workouts' ? <WorkoutList /> : tab === 'records' ? <RecordList /> : <CalendarView />}
    </Box>
  )
}

function WorkoutList() {
  // Paginated: loads 20 at a time instead of the entire (ever-growing) table.
  const { results: workouts, status, loadMore } = usePaginatedQuery(
    api.history.listCompleted,
    {},
    { initialNumItems: 20 },
  )

  if (status === 'LoadingFirstPage')
    return (
      <Typography sx={{ mt: 4, textAlign: 'center' }} color="text.secondary">
        Loading…
      </Typography>
    )
  if (workouts.length === 0)
    return (
      <Box sx={{ mt: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, textAlign: 'center' }}>
        <BarbellIcon size={32} />
        <Typography color="text.secondary">No workouts yet — go lift something!</Typography>
      </Box>
    )

  return (
    <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {workouts.map((w) => (
        <WorkoutCard key={w._id} workout={w} to={`/history/${w._id}`} />
      ))}

      {status !== 'Exhausted' && (
        <Button
          variant="outlined"
          color="inherit"
          disabled={status === 'LoadingMore'}
          onClick={() => loadMore(20)}
        >
          {status === 'LoadingMore' ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </Box>
  )
}

function RecordList() {
  const records = useQuery(api.prs.listMine)
  const { formatWeightWithUnit } = useWeightUnit()

  if (records === undefined)
    return (
      <Typography sx={{ mt: 4, textAlign: 'center' }} color="text.secondary">
        Loading…
      </Typography>
    )
  if (records.length === 0)
    return (
      <Typography sx={{ mt: 4, textAlign: 'center' }} color="text.secondary">
        <TrophyIcon color="var(--color-pr)" /> Finish a workout to set your first records.
      </Typography>
    )

  const sorted = [...records].sort((a, b) => b.achievedAt - a.achievedAt)

  return (
    <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
      {sorted.map((r) => (
        <GlassTile
          key={r._id}
          sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5 }}
        >
          <Box>
            <Typography sx={{ fontWeight: 500 }}>{r.exercise?.name ?? '?'}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              <TrophyIcon color="var(--color-pr)" /> {formatWeightWithUnit(r.bestWeightKg)} × {r.bestWeightReps} · est. 1RM{' '}
              {formatWeightWithUnit(r.bestEst1rm)}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary">
            {formatShortDate(r.achievedAt)}
          </Typography>
        </GlassTile>
      ))}
    </Box>
  )
}
