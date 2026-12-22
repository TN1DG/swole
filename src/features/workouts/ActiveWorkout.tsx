import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Box, Button, ButtonBase, IconButton, TextField, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Doc, Id } from '../../../convex/_generated/dataModel'
import { beatsRecord, behindRecord, epley1rm, formatDuration, setVolumeKg } from '../../../convex/fitness'
import { LIMITS } from '../../../convex/validation'
import { useWeightUnit } from '../../lib/useWeightUnit'
import { ExerciseDetail } from '../exercises/ExerciseDetail'
import { BenchAngle } from './BenchAngle'
import { CommentReminder } from './CommentReminder'
import { ExerciseComment } from './ExerciseComment'
import { ExercisePhoto } from './ExercisePhoto'
import { isIncline } from './setDisplay'
import { ExercisePicker } from './ExercisePicker'
import { RestTimer } from './RestTimer'
import { SessionTour } from '../tour/SessionTour'
import { GlassTile } from '../../components/GlassTile'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { NowPlayingCard } from '../spotify/NowPlayingCard'
import { ChatIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, CloseIcon, TrophyIcon } from '../../components/icons'
import { corner } from '../../theme/tokens'

// The exact shape getActive returns, minus null — TypeScript derives it
// from the backend function, so the two can never drift apart.
export type ActiveWorkoutData = NonNullable<
  FunctionReturnType<typeof api.workouts.getActive>
>
export type FinishSummary = FunctionReturnType<typeof api.workouts.finish>

type Props = {
  workout: ActiveWorkoutData
  onFinished: (summary: FinishSummary) => void
}

// What (if anything) ConfirmDialog is currently asking about — replaces the
// three window.confirm() calls this component used to make.
type PendingConfirm =
  | { kind: 'discardEmpty' }
  | { kind: 'finishWithPending'; count: number }
  | { kind: 'discardWorkout' }
  | null

export function ActiveWorkout({ workout, onFinished }: Props) {
  const finish = useMutation(api.workouts.finish)
  const cancel = useMutation(api.workouts.cancel)
  const addExercise = useMutation(api.workouts.addExercise)

  const prs = useQuery(api.prs.listMine)
  const comments = useQuery(api.journal.forWorkout, { workoutId: workout._id })
  const reminders = useQuery(api.journal.remindersFor, { workoutId: workout._id })
  // exerciseId -> record, for O(1) lookups in set rows.
  const recordByExercise = useMemo(
    () => new Map((prs ?? []).map((r) => [r.exerciseId, r])),
    [prs],
  )

  const [pickerOpen, setPickerOpen] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null)
  // Set whenever any save fails (bad connection, etc.) so nothing is lost silently.
  const [saveError, setSaveError] = useState(false)
  const reportSaveError = () => setSaveError(true)

  // Bumped every time a set is checked off; RestTimer restarts on each bump.
  const [restSignal, setRestSignal] = useState(0)
  const startRest = () => setRestSignal((n) => n + 1)

  // Live stats shown at the top. Display only — the set INPUTS below stay in
  // kg (see issue #22); converting what you type is a separate, riskier job.
  const { formatWeightWithUnit } = useWeightUnit()
  const allSets = workout.exercises.flatMap((e) => e.sets)
  const doneSets = allSets.filter((s) => s.completed)
  const volume = doneSets
    .filter((s) => !s.isWarmup)
    .reduce((sum, s) => sum + setVolumeKg(s), 0)

  async function doFinish() {
    setFinishing(true)
    try {
      onFinished(await finish({ workoutId: workout._id }))
    } catch {
      reportSaveError()
    } finally {
      setFinishing(false)
    }
  }

  function handleFinish() {
    const pending = allSets.length - doneSets.length
    if (doneSets.length === 0) {
      setPendingConfirm({ kind: 'discardEmpty' })
    } else if (pending > 0) {
      setPendingConfirm({ kind: 'finishWithPending', count: pending })
    } else {
      void doFinish()
    }
  }

  async function doCancel() {
    await cancel({ workoutId: workout._id }).catch(reportSaveError)
  }

  return (
    <Box>
      {/* Connection problem banner */}
      {saveError && (
        <Box
          sx={{
            mb: 1.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderRadius: corner(12),
            border: '1px solid rgb(var(--color-error-rgb) / 0.4)',
            bgcolor: 'rgb(var(--color-error-rgb) / 0.1)',
            color: 'error.main',
            px: 1.5,
            py: 1,
            fontSize: '0.875rem',
          }}
        >
          <span>Couldn't save — check your connection and retry.</span>
          <IconButton size="small" onClick={() => setSaveError(false)} aria-label="Dismiss" sx={{ color: 'inherit' }}>
            <CloseIcon />
          </IconButton>
        </Box>
      )}

      {/* Header: name + live stats, finish/cancel */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <WorkoutName workoutId={workout._id} name={workout.name} onSaveError={reportSaveError} />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontVariantNumeric: 'tabular-nums' }}>
            <ElapsedTimer since={workout.startedAt} /> · {formatWeightWithUnit(volume)} ·{' '}
            {doneSets.length} sets
          </Typography>
        </Box>
        <Button
          variant="contained"
          disabled={finishing}
          data-tour="finish-workout"
          onClick={handleFinish}
          sx={{ flexShrink: 0, bgcolor: 'success.main', color: 'success.contrastText', '&:hover': { bgcolor: 'success.main' } }}
        >
          Finish
        </Button>
      </Box>

      <NowPlayingCard userId={workout.ownerId} isSelf />

      <RestTimer autoStartSignal={restSignal} />

      {/* Exercise cards */}
      <Box sx={{ mt: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {workout.exercises.map((entry, i) => (
          <ExerciseCard
            key={entry.workoutExerciseId}
            entry={entry}
            record={recordByExercise.get(entry.exercise._id)}
            // Undefined until loaded, so a saved comment can't be typed over.
            comment={
              comments && (comments.find((c) => c.workoutExerciseId === entry.workoutExerciseId)?.text ?? '')
            }
            reminder={reminders?.find((r) => r.exerciseId === entry.exercise._id)}
            onSaveError={reportSaveError}
            onSetCompleted={startRest}
            isFirst={i === 0}
            isLast={i === workout.exercises.length - 1}
          />
        ))}
      </Box>

      <Button variant="contained" fullWidth sx={{ mt: 2.5 }} onClick={() => setPickerOpen(true)}>
        + Add Exercise
      </Button>
      <Button
        variant="outlined"
        color="inherit"
        fullWidth
        sx={{ mt: 1.5, color: 'error.main' }}
        onClick={() => setPendingConfirm({ kind: 'discardWorkout' })}
      >
        Discard Workout
      </Button>

      {workout.exercises.length > 0 && <SessionTour />}

      {pickerOpen && (
        <ExercisePicker
          onClose={() => setPickerOpen(false)}
          onPick={async (exerciseId) => {
            setPickerOpen(false)
            await addExercise({ workoutId: workout._id, exerciseId }).catch(reportSaveError)
          }}
        />
      )}

      <ConfirmDialog
        open={pendingConfirm !== null}
        onClose={() => setPendingConfirm(null)}
        title={
          pendingConfirm?.kind === 'finishWithPending'
            ? 'Finish workout?'
            : 'Discard this workout?'
        }
        description={
          pendingConfirm?.kind === 'discardEmpty'
            ? `No sets are marked done — this workout${comments && comments.length > 0 ? ' and your comments on it' : ''} will be discarded.`
            : pendingConfirm?.kind === 'finishWithPending'
              ? `${pendingConfirm.count} unfinished set${pendingConfirm.count > 1 ? 's' : ''} will be discarded. Finish anyway?`
              : comments && comments.length > 0
                ? 'Your comments on it will be deleted too.'
                : undefined
        }
        confirmLabel={pendingConfirm?.kind === 'finishWithPending' ? 'Finish' : 'Discard'}
        destructive={pendingConfirm?.kind !== 'finishWithPending'}
        onConfirm={() => {
          if (pendingConfirm?.kind === 'discardWorkout') void doCancel()
          else void doFinish()
        }}
      />
    </Box>
  )
}

// The heading, until tapped.
function WorkoutName({
  workoutId,
  name,
  onSaveError,
}: {
  workoutId: Id<'workouts'>
  name: string
  onSaveError: () => void
}) {
  const rename = useMutation(api.workouts.rename)
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    const next = draft?.trim()
    setDraft(null)
    if (next && next !== name) rename({ workoutId, name: next }).catch(onSaveError)
  }

  if (draft !== null) {
    return (
      <TextField
        autoFocus
        fullWidth
        size="small"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setDraft(null)
        }}
        slotProps={{ htmlInput: { 'aria-label': 'Workout name', maxLength: 80, enterKeyHint: 'done' } }}
      />
    )
  }
  return (
    <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold' }}>
      <ButtonBase
        aria-label={`${name}: rename workout`}
        onClick={() => setDraft(name)}
        sx={{ font: 'inherit', textAlign: 'left', overflowWrap: 'anywhere' }}
      >
        {name}
      </ButtonBase>
    </Typography>
  )
}

function ElapsedTimer({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span>{formatDuration(now - since)}</span>
}

// ---------- one exercise with its set rows ----------

const SET_ROW_COLUMNS = '2.5rem 1fr 1fr 2.75rem 2.25rem'
// Left and right reps instead of one. Weight gets more: "102.5" against "12".
const UNILATERAL_ROW_COLUMNS = '2.5rem 1.35fr 1fr 1fr 2.75rem 2.25rem'
// 4px, not 8px. Everything except the two weight/reps columns is a fixed
// width, so every pixel of gap comes straight out of the number fields —
// which are the narrowest thing on the app's narrowest screen.
const SET_ROW_GAP = 0.5

// MUI's default 14px of horizontal input padding is sized for a full-width
// text field, not a ~70px numeric cell where it ate more room than the digits
// did. At 6px, "102.5" fits on a 360px-wide phone.
const NUMBER_FIELD_SX = {
  '& .MuiInputBase-input': { px: 0.75, fontVariantNumeric: 'tabular-nums' },
} as const

function ExerciseCard({
  entry,
  record,
  comment,
  reminder,
  onSaveError,
  onSetCompleted,
  isFirst,
  isLast,
}: {
  entry: ActiveWorkoutData['exercises'][number]
  record: { bestWeightKg: number; bestWeightReps: number; bestEst1rm: number } | undefined
  comment: string | undefined
  reminder: { text: string; startedAt: number } | undefined
  onSaveError: () => void
  onSetCompleted: () => void
  isFirst: boolean
  isLast: boolean
}) {
  const addSet = useMutation(api.workouts.addSet)
  const removeExercise = useMutation(api.workouts.removeExercise)
  const moveExercise = useMutation(api.workouts.moveExercise)
  const setUnilateral = useMutation(api.workouts.setUnilateral)
  const setBenchAngle = useMutation(api.workouts.setBenchAngle)
  const [commentOpen, setCommentOpen] = useState(false)
  const unilateral = entry.unilateral
  const [detailOpen, setDetailOpen] = useState(false)
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false)

  /**
   * Which single set this exercise would credit as its PR, mirroring
   * `workouts.finish`: one record per exercise, taken from the best working
   * set — not "every set that happens to beat the stored record".
   *
   * Asking `beatsRecord` per row was wrong in two ways that compound. On an
   * account with no stored record it answers true for *every* set, because a
   * missing record means "first PR" — so a brand-new lifter saw a trophy on
   * all of them, including sets lighter than ones they had already logged.
   * Even with a record, every set above it was marked, so three ascending
   * sets showed three trophies for what the backend counts as one PR.
   *
   * `prs.listMine` only carries finished workouts, so the live view has to do
   * this itself; it cannot wait for the record to appear.
   */
  const prSetId = useMemo(() => {
    const working = entry.sets.filter(
      (s) => s.completed && !s.isWarmup && s.weightKg > 0 && s.reps > 0,
    )
    if (working.length === 0) return null

    // Same reducers, and the same first-wins tiebreak, as workouts.finish.
    const bestByWeight = working.reduce((a, b) =>
      b.weightKg > a.weightKg || (b.weightKg === a.weightKg && b.reps > a.reps) ? b : a,
    )
    const bestBy1rm = working.reduce((a, b) =>
      epley1rm(b.weightKg, b.reps) > epley1rm(a.weightKg, a.reps) ? b : a,
    )

    if (!record) return bestByWeight._id
    if (beatsRecord(bestByWeight.weightKg, bestByWeight.reps, record)) return bestByWeight._id
    // The record can also fall on estimated 1RM alone — a lighter set for many
    // more reps. Credited to the set that actually did it.
    if (beatsRecord(bestBy1rm.weightKg, bestBy1rm.reps, record)) return bestBy1rm._id
    return null
  }, [entry.sets, record])

  // The set you're on: the only one that gets steppers, to keep cards short.
  const nextSetId = entry.sets.find((s) => !s.completed)?._id

  return (
    <GlassTile component="section" sx={{ p: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {/* reorder */}
        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
          <IconButton
            size="small"
            disabled={isFirst}
            aria-label="Move up"
            sx={{ color: 'text.secondary', py: 0.5 }}
            onClick={() =>
              moveExercise({ workoutExerciseId: entry.workoutExerciseId, direction: 'up' }).catch(onSaveError)
            }
          >
            <ChevronUpIcon />
          </IconButton>
          <IconButton
            size="small"
            disabled={isLast}
            aria-label="Move down"
            sx={{ color: 'text.secondary', py: 0.5 }}
            onClick={() =>
              moveExercise({ workoutExerciseId: entry.workoutExerciseId, direction: 'down' }).catch(onSaveError)
            }
          >
            <ChevronDownIcon />
          </IconButton>
        </Box>

        {/* minWidth: 0 is load-bearing — a flex item defaults to
            min-width: auto, so without it a long custom exercise name
            refuses to shrink and pushes the whole row past the screen edge.
            whiteSpace: normal lets it wrap to a second line instead, which
            beats truncating the one word that identifies the exercise. */}
        <ButtonBase
          onClick={() => setDetailOpen(true)}
          sx={{
            flex: 1,
            minWidth: 0,
            justifyContent: 'flex-start',
            textAlign: 'left',
            whiteSpace: 'normal',
            fontWeight: 600,
            color: 'primary.light',
          }}
        >
          {entry.exercise.name}
        </ButtonBase>
        <ExercisePhoto
          workoutExerciseId={entry.workoutExerciseId}
          photo={entry.photo}
          name={entry.exercise.name}
        />
        <IconButton
          size="small"
          aria-label="Remove exercise"
          sx={{ color: 'text.secondary' }}
          onClick={() => setConfirmRemoveOpen(true)}
        >
          <CloseIcon />
        </IconButton>
      </Box>

      {reminder && (
        <CommentReminder name={entry.exercise.name} text={reminder.text} startedAt={reminder.startedAt} />
      )}

      {/* Per-exercise extras */}
      <Box data-tour="exercise-options" sx={{ mt: 1, display: 'flex', gap: 0.5 }}>
        <OptionButton
          pressed={unilateral}
          label={`L/R Unilateral: log each side of ${entry.exercise.name} separately`}
          onClick={() =>
            setUnilateral({ workoutExerciseId: entry.workoutExerciseId, unilateral: !unilateral }).catch(onSaveError)
          }
        >
          L/R Unilateral
        </OptionButton>
        {!comment && !commentOpen && comment !== undefined && (
          <OptionButton label={`Comment on ${entry.exercise.name}`} onClick={() => setCommentOpen(true)}>
            <ChatIcon />&nbsp;Comment
          </OptionButton>
        )}
      </Box>
      {isIncline(entry.exercise.name) && (
        <BenchAngle
          name={entry.exercise.name}
          angle={entry.benchAngle}
          onChange={(angle) =>
            setBenchAngle({ workoutExerciseId: entry.workoutExerciseId, angle }).catch(onSaveError)
          }
        />
      )}
      {comment !== undefined && (comment || commentOpen) && (
        <ExerciseComment
          workoutExerciseId={entry.workoutExerciseId}
          name={entry.exercise.name}
          text={comment}
          autoFocus={commentOpen && !comment}
          onSaveError={onSaveError}
        />
      )}

      {/* Column headers */}
      <Box
        sx={{
          mt: 1,
          display: 'grid',
          gridTemplateColumns: unilateral ? UNILATERAL_ROW_COLUMNS : SET_ROW_COLUMNS,
          alignItems: 'center',
          gap: SET_ROW_GAP,
        }}
      >
        {['Set', 'kg', ...(unilateral ? ['Left', 'Right'] : ['Reps']), 'Done', ''].map((label, i) => (
          <Typography
            key={i}
            variant="caption"
            color="text.secondary"
            sx={{ textAlign: 'center', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.02em' }}
          >
            {label}
          </Typography>
        ))}
      </Box>

      <Box sx={{ mt: 0.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {entry.sets.map((set) => (
          <SetRow
            // Fresh fields when switched over: their count changes.
            key={`${set._id}-${unilateral}`}
            unilateral={unilateral}
            showSteppers={set._id === nextSetId}
            set={set}
            record={record}
            isPr={set._id === prSetId}
            onSaveError={onSaveError}
            onSetCompleted={onSetCompleted}
          />
        ))}
      </Box>

      <Button
        fullWidth
        sx={{ mt: 1, bgcolor: 'surface2.main', color: 'text.secondary', fontWeight: 500, fontSize: '0.875rem' }}
        onClick={() => addSet({ workoutExerciseId: entry.workoutExerciseId }).catch(onSaveError)}
      >
        + Add Set
      </Button>

      {detailOpen && (
        <ExerciseDetail exercise={entry.exercise} record={record} onClose={() => setDetailOpen(false)} />
      )}

      <ConfirmDialog
        open={confirmRemoveOpen}
        onClose={() => setConfirmRemoveOpen(false)}
        title={`Remove ${entry.exercise.name}?`}
        description={comment ? 'Your comment on it will be deleted too.' : undefined}
        confirmLabel="Remove"
        destructive
        onConfirm={() =>
          removeExercise({ workoutExerciseId: entry.workoutExerciseId }).catch(onSaveError)
        }
      />
    </GlassTile>
  )
}

function OptionButton({
  pressed,
  label,
  onClick,
  children,
}: {
  pressed?: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <ButtonBase
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      sx={{
        flex: '0 1 50%',
        minHeight: 36,
        borderRadius: corner(8),
        fontSize: '0.8125rem',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        bgcolor: pressed ? 'primary.main' : 'surface2.main',
        color: pressed ? 'primary.contrastText' : 'text.secondary',
      }}
    >
      {children}
    </ButtonBase>
  )
}

// ---------- one set row ----------

type SetKind = 'normal' | 'warmup' | 'failure'

function setKind(set: Pick<Doc<'sets'>, 'isWarmup' | 'toFailure'>): SetKind {
  return set.isWarmup ? 'warmup' : set.toFailure ? 'failure' : 'normal'
}

const BADGE_TITLE: Record<SetKind, string> = {
  normal: 'Tap to mark as warm-up',
  warmup: 'Warm-up — tap to mark as to failure',
  failure: 'To failure — tap to make a normal set',
}

// The badge cycles normal → warm-up → to failure → normal. The server keeps
// warm-up and to-failure mutually exclusive.
function nextKind(set: Pick<Doc<'sets'>, 'isWarmup' | 'toFailure'>) {
  switch (setKind(set)) {
    case 'normal':
      return { isWarmup: true }
    case 'warmup':
      return { toFailure: true }
    case 'failure':
      return { toFailure: false }
  }
}

function SetRow({
  set,
  unilateral,
  showSteppers,
  record,
  isPr,
  onSaveError,
  onSetCompleted,
}: {
  set: Doc<'sets'>
  unilateral: boolean
  showSteppers: boolean
  record: { bestWeightKg: number; bestEst1rm: number } | undefined
  /** Decided by the parent, which can see the other sets — see `prSetId`. */
  isPr: boolean
  onSaveError: () => void
  onSetCompleted: () => void
}) {
  const updateSet = useMutation(api.workouts.updateSet)
  const removeSet = useMutation(api.workouts.removeSet)

  // Inputs are local state while typing; committed to the server on blur /
  // when the set is checked off. Empty string instead of "0" placeholder.
  const [weight, setWeight] = useState(set.weightKg > 0 ? String(set.weightKg) : '')
  const repsRef = useRef<HTMLInputElement>(null)
  const rightRef = useRef<HTMLInputElement>(null)
  // [reps], or [left, right] on a unilateral exercise.
  const [reps, setReps] = useState<string[]>(() =>
    (unilateral ? [set.repsLeft ?? set.reps, set.repsRight ?? set.reps] : [set.reps]).map((n) =>
      n > 0 ? String(n) : '',
    ),
  )

  const parsedWeight = parseFloat(weight) || 0
  const parsedReps = reps.map((r) => parseInt(r, 10) || 0)
  const repsArgs = (counts: number[]) =>
    unilateral ? { repsLeft: counts[0] ?? 0, repsRight: counts[1] ?? 0 } : { reps: counts[0] ?? 0 }

  // The trophy is decided one level up, where the other sets are visible: only
  // the set that would actually become the record gets it, matching the single
  // PR per exercise that `workouts.finish` awards.
  //
  // The red slash stays here, because it genuinely is per-set — any set the
  // record has already left behind earns one. The active workout is always
  // eligible to be measured against the record (it's happening now), so
  // unlike the history view there's no achievedAt check here.
  const conquered =
    set.completed && !set.isWarmup && behindRecord(set.weightKg, set.reps, record)

  // Steppers save once you stop tapping, not on every tap. `pending` holds what to
  // save, so leaving the screen first can't lose it.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      pending.current?.()
    },
    [],
  )

  function nudge(field: 'weight' | 'reps', delta: number) {
    const nextWeight = field === 'weight' ? Math.min(LIMITS.weightKg, Math.max(0, parsedWeight + delta)) : parsedWeight
    const nextReps =
      field === 'reps' ? parsedReps.map((n) => Math.min(LIMITS.reps, Math.max(0, n + delta))) : parsedReps
    if (field === 'weight') setWeight(nextWeight > 0 ? String(nextWeight) : '')
    else setReps(nextReps.map((n) => (n > 0 ? String(n) : '')))

    if (timer.current) clearTimeout(timer.current)
    pending.current = () => {
      pending.current = null
      updateSet({ setId: set._id, weightKg: nextWeight, ...repsArgs(nextReps) }).catch(onSaveError)
    }
    timer.current = setTimeout(() => pending.current?.(), 600)
  }

  function commit(extra?: { completed?: boolean }) {
    // This carries the same numbers, so a waiting stepper save is redundant.
    if (timer.current) clearTimeout(timer.current)
    pending.current = null
    updateSet({
      setId: set._id,
      weightKg: parsedWeight,
      ...repsArgs(parsedReps),
      ...extra,
    }).catch(onSaveError)
  }

  const row = (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: unilateral ? UNILATERAL_ROW_COLUMNS : SET_ROW_COLUMNS,
        alignItems: 'center',
        gap: SET_ROW_GAP,
        borderRadius: corner(8),
        py: 0.25,
        bgcolor: set.completed ? 'rgb(var(--color-success-rgb) / 0.1)' : 'transparent',
      }}
    >
      {/* Set number badge; tap to cycle normal → warm-up → to failure. The
          "conquered" slash lands
          here rather than on the weight/reps fields — those are live text
          inputs, and striking through what you're mid-way through typing
          reads as an error state rather than an achievement. */}
      <ButtonBase
        data-tour="set-number"
        title={conquered ? 'Beaten by your PR' : BADGE_TITLE[setKind(set)]}
        aria-label={`Set ${set.setNumber}: ${BADGE_TITLE[setKind(set)]}`}
        sx={{
          justifySelf: 'center',
          borderRadius: corner(6),
          // 0.25 rather than 1 — with the trophy appended, "12 🏆" overflowed
          // this 2.5rem column and spilled over the weight field beside it.
          px: 0.25,
          py: 0.5,
          fontSize: '0.875rem',
          fontWeight: 600,
          color: set.isWarmup ? 'pr.main' : set.toFailure ? 'error.main' : 'text.secondary',
          ...(conquered && {
            textDecoration: 'line-through',
            textDecorationColor: 'var(--color-error)',
            opacity: 0.55,
          }),
        }}
        onClick={() => updateSet({ setId: set._id, ...nextKind(set) }).catch(onSaveError)}
      >
        {set.isWarmup ? 'W' : set.toFailure ? 'F' : set.setNumber}
        {isPr && <> <TrophyIcon color="var(--color-pr)" label="Record" /></>}
      </ButtonBase>

      <TextField
        data-tour="set-inputs"
        value={weight}
        onChange={(e) => setWeight(e.target.value)}
        onBlur={() => commit()}
        placeholder="0"
        size="small"
        slotProps={{
          htmlInput: {
            inputMode: 'decimal',
            enterKeyHint: 'next',
            'aria-label': `Set ${set.setNumber} weight`,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === 'Enter') repsRef.current?.focus()
            },
            style: { textAlign: 'center' },
            onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select(),
          },
        }}
        sx={NUMBER_FIELD_SX}
      />
      {reps.map((value, i) => {
        const last = i === reps.length - 1
        const side = unilateral ? (i === 0 ? ' left' : ' right') : ''
        return (
          <TextField
            key={i}
            inputRef={i === 0 ? repsRef : rightRef}
            value={value}
            onChange={(e) => setReps(reps.map((r, j) => (j === i ? e.target.value : r)))}
            onBlur={() => commit()}
            // A to-failure set can be ticked off without a count; finish
            // estimates one.
            placeholder={set.toFailure ? (unilateral ? '?' : 'reps?') : '0'}
            size="small"
            slotProps={{
              htmlInput: {
                inputMode: 'numeric',
                enterKeyHint: last ? 'done' : 'next',
                'aria-label': `Set ${set.setNumber}${side} reps`,
                onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
                  if (e.key !== 'Enter') return
                  if (last) e.currentTarget.blur()
                  else rightRef.current?.focus()
                },
                style: { textAlign: 'center' },
                onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select(),
              },
            }}
            sx={NUMBER_FIELD_SX}
          />
        )
      })}

      {/* Done toggle — also commits current weight/reps */}
      <ButtonBase
        data-tour="set-done"
        aria-label={set.completed ? 'Mark not done' : 'Mark done'}
        sx={{
          justifySelf: 'center',
          borderRadius: corner(8),
          px: 1.5,
          py: 0.75,
          fontWeight: 'bold',
          bgcolor: set.completed ? 'success.main' : 'transparent',
          color: set.completed ? 'success.contrastText' : 'text.secondary',
          border: set.completed ? 'none' : '1px solid',
          borderColor: 'divider',
        }}
        // Keeps the keyboard up until the tap lands: closing it on press would
        // move this button out from under the finger.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
          const nowCompleted = !set.completed
          commit({ completed: nowCompleted })
          // Only finishing a set starts a rest — un-checking one (a
          // correction) shouldn't.
          if (nowCompleted) onSetCompleted()
        }}
      >
        <CheckIcon />
      </ButtonBase>

      <IconButton
        size="small"
        aria-label="Remove set"
        sx={{ justifySelf: 'center', color: 'text.secondary' }}
        onClick={() => {
          if (timer.current) clearTimeout(timer.current)
          pending.current = null
          removeSet({ setId: set._id }).catch(onSaveError)
        }}
      >
        <CloseIcon />
      </IconButton>
    </Box>
  )

  // Always the same shape, so gaining or losing the steppers can't remount the
  // fields and drop the keyboard.
  return (
    <>
      {row}
      {showSteppers && (
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0.5, mb: 0.5 }}>
        {(
          [
            ['−2.5 kg', 'weight', -2.5],
            ['+2.5 kg', 'weight', 2.5],
            ['−1 rep', 'reps', -1],
            ['+1 rep', 'reps', 1],
          ] as const
        ).map(([label, field, delta]) => (
          <ButtonBase
            key={label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => nudge(field, delta)}
            sx={{
              minHeight: 40,
              borderRadius: corner(8),
              bgcolor: 'surface2.main',
              color: 'text.secondary',
              fontSize: '0.8125rem',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {label}
          </ButtonBase>
        ))}
      </Box>
      )}
    </>
  )
}
