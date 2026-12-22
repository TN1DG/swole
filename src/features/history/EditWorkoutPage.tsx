import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Box, Button, ButtonBase, IconButton, TextField, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { LIMITS } from '../../../convex/validation'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { GlassCard } from '../../components/GlassCard'
import { GlassTile } from '../../components/GlassTile'
import { CloseIcon } from '../../components/icons'
import { LoadingPage } from '../../components/LoadingRows'
import { errorMessage } from '../../lib/errors'
import { corner, tokens } from '../../theme/tokens'
import { ExercisePicker } from '../workouts/ExercisePicker'
import { setBadgeColor } from '../workouts/setDisplay'

type Detail = NonNullable<FunctionReturnType<typeof api.history.getDetail>>

type DraftSet = {
  key: string
  setId?: Id<'sets'>
  weight: string
  /** [reps], or [left, right] on a unilateral exercise. */
  reps: string[]
  isWarmup: boolean
  toFailure: boolean
}

type DraftExercise = {
  key: string
  workoutExerciseId?: Id<'workoutExercises'>
  exerciseId: Id<'exercises'>
  name: string
  unilateral: boolean
  sets: DraftSet[]
}

const text = (n: number) => (n > 0 ? String(n) : '')

function draftOf(detail: Detail): DraftExercise[] {
  return detail.exercises.map((entry) => ({
    key: entry.workoutExerciseId,
    workoutExerciseId: entry.workoutExerciseId,
    exerciseId: entry.exercise._id,
    name: entry.exercise.name,
    unilateral: entry.unilateral,
    sets: entry.sets.map((s) => ({
      key: s._id,
      setId: s._id,
      weight: text(s.weightKg),
      reps: entry.unilateral ? [text(s.repsLeft ?? s.reps), text(s.repsRight ?? s.reps)] : [text(s.reps)],
      isWarmup: s.isWarmup,
      toFailure: s.toFailure ?? false,
    })),
  }))
}

/**
 * Changing a workout after it's finished. Nothing is saved until Save, unlike the
 * live screen, because each save recalculates records and points.
 */
export function EditWorkoutPage() {
  const { workoutId } = useParams()
  const detail = useQuery(api.history.getDetail, { workoutId: workoutId as Id<'workouts'> })

  if (detail === undefined) return <LoadingPage />
  if (detail === null || detail.endedAt === undefined) {
    return (
      <Box sx={{ mt: 4, textAlign: 'center' }}>
        <Typography color="text.secondary">Workout not found.</Typography>
        <Typography component={Link} to="/history" color="primary.main" sx={{ textDecoration: 'underline' }}>
          Back to history
        </Typography>
      </Box>
    )
  }
  return <Editor key={detail._id} detail={detail} />
}

function Editor({ detail }: { detail: Detail }) {
  const navigate = useNavigate()
  const update = useMutation(api.history.updateWorkout)
  const library = useQuery(api.exercises.list)

  const [name, setName] = useState(detail.name)
  const [exercises, setExercises] = useState(() => draftOf(detail))
  const [changed, setChanged] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // For things added here, which have no id until saved.
  const nextKey = useRef(0)
  const newKey = () => `new-${nextKey.current++}`

  const back = () => navigate(`/history/${detail._id}`, { replace: true })

  function change(next: DraftExercise[]) {
    setExercises(next)
    setChanged(true)
  }
  const changeExercise = (key: string, edit: (e: DraftExercise) => DraftExercise) =>
    change(exercises.map((e) => (e.key === key ? edit(e) : e)))
  const changeSet = (key: string, setKey: string, patch: Partial<DraftSet>) =>
    changeExercise(key, (e) => ({
      ...e,
      sets: e.sets.map((s) => (s.key === setKey ? { ...s, ...patch } : s)),
    }))

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await update({
        workoutId: detail._id,
        name,
        exercises: exercises.map((e) => ({
          workoutExerciseId: e.workoutExerciseId,
          exerciseId: e.exerciseId,
          sets: e.sets.map((s) => {
            const reps = s.reps.map((r) => parseInt(r, 10) || 0)
            return {
              setId: s.setId,
              // Some phones' decimal keypads only have a comma.
              weightKg: parseFloat(s.weight.replace(',', '.')) || 0,
              reps: reps[0] ?? 0,
              ...(e.unilateral && { repsLeft: reps[0] ?? 0, repsRight: reps[1] ?? 0 }),
              isWarmup: s.isWarmup,
              toFailure: s.toFailure,
            }
          }),
        })),
      })
      back()
    } catch (err) {
      setError(errorMessage(err, "Couldn't save. Check your connection and try again."))
      setSaving(false)
    }
  }

  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
        Edit Workout
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Records and points are updated when you save.
      </Typography>
      <TextField
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setChanged(true)
        }}
        label="Workout name"
        fullWidth
        sx={{ mt: 2 }}
        slotProps={{ htmlInput: { maxLength: 80 } }}
      />

      <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {exercises.map((entry) => (
          <GlassTile key={entry.key} component="section" aria-label={entry.name} sx={{ p: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 600, overflowWrap: 'anywhere' }}>{entry.name}</Typography>
              {/* The last one can't go: that would be deleting the workout. */}
              {exercises.length > 1 && (
                <IconButton
                  aria-label={`Remove ${entry.name}`}
                  sx={{ flexShrink: 0, width: 44, height: 44, m: -0.75, color: 'text.secondary' }}
                  onClick={() => change(exercises.filter((e) => e.key !== entry.key))}
                >
                  <CloseIcon size={16} />
                </IconButton>
              )}
            </Box>

            <SetGrid unilateral={entry.unilateral} sx={{ mt: 1 }}>
              {['Set', 'kg', ...(entry.unilateral ? ['Left', 'Right'] : ['Reps']), ''].map((label, i) => (
                <Typography key={i} variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontWeight: 600, textTransform: 'uppercase' }}>
                  {label}
                </Typography>
              ))}
            </SetGrid>
            {entry.sets.map((set, i) => {
              const kind = set.isWarmup ? 'warm-up' : set.toFailure ? 'to failure' : 'normal'
              return (
                <SetGrid key={set.key} unilateral={entry.unilateral} sx={{ mt: 0.5 }}>
                  <ButtonBase
                    aria-label={`Set ${i + 1}: ${kind}. Tap to change`}
                    onClick={() =>
                      changeSet(entry.key, set.key, {
                        isWarmup: !set.isWarmup && !set.toFailure,
                        toFailure: set.isWarmup,
                      })
                    }
                    sx={{
                      height: 40,
                      borderRadius: corner(6),
                      fontWeight: 600,
                      color: setBadgeColor(set),
                    }}
                  >
                    {set.isWarmup ? 'W' : set.toFailure ? 'F' : i + 1}
                  </ButtonBase>
                  <NumberField
                    label={`${entry.name} set ${i + 1} weight in kg`}
                    inputMode="decimal"
                    value={set.weight}
                    onChange={(weight) => changeSet(entry.key, set.key, { weight })}
                  />
                  {set.reps.map((value, side) => (
                    <NumberField
                      key={side}
                      label={`${entry.name} set ${i + 1}${entry.unilateral ? (side === 0 ? ' left' : ' right') : ''} reps`}
                      inputMode="numeric"
                      value={value}
                      onChange={(next) =>
                        changeSet(entry.key, set.key, { reps: set.reps.map((r, j) => (j === side ? next : r)) })
                      }
                    />
                  ))}
                  <IconButton
                    aria-label={`Remove ${entry.name} set ${i + 1}`}
                    // An exercise with no sets is removed as a whole, above.
                    disabled={entry.sets.length === 1}
                    sx={{ width: 40, height: 40, color: 'text.secondary' }}
                    onClick={() =>
                      changeExercise(entry.key, (e) => ({ ...e, sets: e.sets.filter((s) => s.key !== set.key) }))
                    }
                  >
                    <CloseIcon size={16} />
                  </IconButton>
                </SetGrid>
              )
            })}
            <Button
              fullWidth
              disabled={entry.sets.length >= LIMITS.setsPerExercise}
              sx={{ mt: 1, bgcolor: 'surface2.main', color: 'text.secondary', fontWeight: 500 }}
              onClick={() =>
                changeExercise(entry.key, (e) => {
                  const last = e.sets[e.sets.length - 1]
                  return {
                    ...e,
                    sets: [
                      ...e.sets,
                      {
                        key: newKey(),
                        weight: last?.weight ?? '',
                        reps: last?.reps ?? [''],
                        isWarmup: false,
                        toFailure: false,
                      },
                    ],
                  }
                })
              }
            >
              + Add Set
            </Button>
          </GlassTile>
        ))}
      </Box>

      <Button
        variant="outlined"
        color="inherit"
        fullWidth
        disabled={exercises.length >= LIMITS.exercisesPerWorkout}
        sx={{ mt: 1.5, borderStyle: 'dashed', color: 'text.secondary' }}
        onClick={() => setPickerOpen(true)}
      >
        + Add Exercise
      </Button>

      {/* Stays in reach however long the workout is, floating just above the tab bar. */}
      <GlassCard
        sx={{ position: 'sticky', bottom: -8, zIndex: 2, mt: 2, p: 1, backgroundColor: tokens.surface }}
      >
        {error && (
          <Typography role="alert" variant="body2" color="error" sx={{ mb: 1 }}>
            {error}
          </Typography>
        )}
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button
            variant="outlined"
            color="inherit"
            fullWidth
            disabled={saving}
            onClick={() => (changed ? setConfirmDiscard(true) : back())}
          >
            Cancel
          </Button>
          <Button variant="contained" fullWidth disabled={saving || !changed || !name.trim()} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </Box>
      </GlassCard>

      {pickerOpen && (
        <ExercisePicker
          onClose={() => setPickerOpen(false)}
          onPick={(exerciseId) => {
            setPickerOpen(false)
            const picked = library?.find((e) => e._id === exerciseId)
            change([
              ...exercises,
              {
                key: newKey(),
                exerciseId,
                name: picked?.name ?? 'Exercise',
                unilateral: false,
                sets: [{ key: newKey(), weight: '', reps: [''], isWarmup: false, toFailure: false }],
              },
            ])
          }}
        />
      )}
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard your changes?"
        description="The workout stays as it was."
        confirmLabel="Discard"
        destructive
        onConfirm={back}
      />
    </Box>
  )
}

function SetGrid({ unilateral, sx, children }: { unilateral: boolean; sx: object; children: React.ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: unilateral ? '2.5rem 1.35fr 1fr 1fr 2.5rem' : '2.5rem 1fr 1fr 2.5rem',
        alignItems: 'center',
        gap: 0.5,
        ...sx,
      }}
    >
      {children}
    </Box>
  )
}

function NumberField({
  label,
  inputMode,
  value,
  onChange,
}: {
  label: string
  inputMode: 'decimal' | 'numeric'
  value: string
  onChange: (value: string) => void
}) {
  return (
    <TextField
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="0"
      size="small"
      sx={{ '& .MuiInputBase-input': { px: 0.75, textAlign: 'center', fontVariantNumeric: 'tabular-nums' } }}
      slotProps={{
        htmlInput: {
          inputMode,
          'aria-label': label,
          onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select(),
        },
      }}
    />
  )
}
