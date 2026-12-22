import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { Box, Button, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import { formatDuration } from '../../../convex/fitness'
import { useWeightUnit } from '../../lib/useWeightUnit'
import { ChecklistIcon, PlateIcon, StopwatchIcon, TrophyIcon } from '../../components/icons'
import { StatTile } from '../../components/StatTile'
import { FirstVisitTip } from '../../components/FirstVisitTip'
import { GlassCard } from '../../components/GlassCard'
import { GlassTile } from '../../components/GlassTile'
import { ActiveWorkout, type FinishSummary } from './ActiveWorkout'
import { WorkoutFeedbackPrompt } from './WorkoutFeedbackPrompt'
import { LoadingPage } from '../../components/LoadingRows'

export function WorkoutsPage() {
  const active = useQuery(api.workouts.getActive)
  const start = useMutation(api.workouts.start)
  const routines = useQuery(api.routines.list)
  const startFromRoutine = useMutation(api.routines.startFromRoutine)
  const [startError, setStartError] = useState(false)
  const starting = useRef(false)
  const [summary, setSummary] = useState<FinishSummary | null>(null)
  const { formatWeightWithUnit } = useWeightUnit()

  // One at a time, so a double tap can't start two things.
  async function begin(action: () => Promise<unknown>) {
    if (starting.current) return
    starting.current = true
    setStartError(false)
    try {
      await action()
    } catch {
      setStartError(true)
    } finally {
      starting.current = false
    }
  }

  if (active === undefined) {
    return (
      <LoadingPage />
    )
  }

  // A workout is running -> show the logging screen.
  if (active !== null) {
    return <ActiveWorkout workout={active} onFinished={setSummary} />
  }

  // Otherwise: start screen (plus a celebration card right after finishing).
  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
        Workout
      </Typography>
      <FirstVisitTip tabKey="workout" />

      {summary && (
        <GlassCard sx={{ mt: 2, borderColor: 'rgb(var(--color-accent-rgb) / 0.4)' }}>
          {summary.discarded ? (
            <Typography color="text.secondary">Empty workout discarded.</Typography>
          ) : (
            <>
              <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                Workout saved!
              </Typography>
              <Box sx={{ mt: 1.5, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5 }}>
                <StatTile icon={<StopwatchIcon />} label="Duration" value={formatDuration(summary.durationMs)} />
                <StatTile icon={<PlateIcon />} label="Volume" value={formatWeightWithUnit(summary.totalVolumeKg)} />
                <StatTile icon={<ChecklistIcon />} label="Sets" value={String(summary.completedSetCount)} />
                <StatTile icon={<TrophyIcon />} label="New PRs" value={summary.prCount > 0 ? String(summary.prCount) : '—'} />
              </Box>
            </>
          )}
          {!summary.discarded && (
            <>
              <Button
                component={Link}
                to={`/feed/compose/${summary.workoutId}`}
                variant="contained"
                fullWidth
                sx={{ mt: 2 }}
              >
                Share to Feed
              </Button>
              <Button
                component={Link}
                to={`/share/${summary.workoutId}`}
                variant="outlined"
                color="inherit"
                fullWidth
                sx={{ mt: 1.5 }}
              >
                Share as Photo
              </Button>
              <WorkoutFeedbackPrompt workoutId={summary.workoutId} />
            </>
          )}
          <Button variant="outlined" color="inherit" fullWidth sx={{ mt: 1.5 }} onClick={() => setSummary(null)}>
            Close
          </Button>
        </GlassCard>
      )}

      <Typography color="text.secondary" sx={{ mt: 2 }}>
        Ready to lift?
      </Typography>
      <Button
        variant="contained"
        fullWidth
        sx={{ mt: 2 }}
        data-tour="start-workout"
        onClick={() => void begin(() => start({ localHour: new Date().getHours() }))}
      >
        Start Empty Workout
      </Button>
      {startError && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1.5 }}>
          Couldn't start your workout. Check your connection and try again.
        </Typography>
      )}

      {/* Quick start from a routine */}
      {routines && routines.length > 0 && (
        <>
          <Box sx={{ mt: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography variant="overline" color="text.secondary" component="h2">
              Routines
            </Typography>
            <Button component={Link} to="/library" size="small" sx={{ minHeight: 44, mr: -0.5 }}>
              Manage
            </Button>
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {routines.map((routine) => (
              <GlassTile
                key={routine._id}
                component="button"
                onClick={() => void begin(() => startFromRoutine({ routineId: routine._id }))}
                sx={{ px: 2, py: 1.5, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
              >
                <Typography sx={{ fontWeight: 600 }}>{routine.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {routine.exercises.map((ex) => `${ex.targetSets}×${ex.name}`).join(' · ')}
                </Typography>
              </GlassTile>
            ))}
          </Box>
        </>
      )}
    </Box>
  )
}
