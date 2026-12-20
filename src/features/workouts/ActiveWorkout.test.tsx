import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../convex/_generated/api'
import { epley1rm } from '../../../convex/fitness'

// Convex's hooks are the only thing standing between this component and a real
// websocket. `useQuery` dispatches on the function's name so each query can be
// answered independently — ActiveWorkout reads `prs.listMine` directly and
// `profiles.getMine` through useWeightUnit, and the unit tests below depend on
// telling those two apart.
const state = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutation: vi.fn(() => Promise.resolve()),
}))

vi.mock('convex/react', async () => {
  const { getFunctionName: name } = await import('convex/server')
  return {
    useQuery: (ref: Parameters<typeof name>[0]) => state.queries.get(name(ref)),
    useMutation: () => state.mutation,
    useAction: () => state.mutation,
  }
})

const { ActiveWorkout } = await import('./ActiveWorkout')

const EXERCISE_ID = 'ex1' as never
const RECORD = { exerciseId: EXERCISE_ID, bestWeightKg: 100, bestEst1rm: epley1rm(100, 5) }

/** One exercise, one completed working set at the given weight/reps. */
function workoutWith(
  sets: { weightKg: number; reps: number; completed?: boolean; isWarmup?: boolean; toFailure?: boolean }[],
) {
  return {
    _id: 'w1',
    _creationTime: 0,
    name: 'Night Workout',
    startedAt: Date.now() - 60_000,
    ownerId: 'u1',
    exercises: [
      {
        workoutExerciseId: 'we1',
        exercise: { _id: EXERCISE_ID, _creationTime: 0, name: 'Bench Press', muscleGroup: 'Chest', equipment: 'Barbell' },
        sets: sets.map((s, i) => ({
          _id: `s${i}`,
          _creationTime: 0,
          workoutExerciseId: 'we1',
          setNumber: i + 1,
          weightKg: s.weightKg,
          reps: s.reps,
          completed: s.completed ?? true,
          isWarmup: s.isWarmup ?? false,
          ...(s.toFailure ? { toFailure: true } : {}),
        })),
      },
    ],
  } as never
}

function renderWorkout(
  sets: Parameters<typeof workoutWith>[0],
  unitPreference: 'kg' | 'lb' = 'kg',
  records: unknown[] = [RECORD],
) {
  state.queries.set(getFunctionName(api.prs.listMine), records)
  state.queries.set(getFunctionName(api.profiles.getMine), { unitPreference })
  return render(<ActiveWorkout workout={workoutWith(sets)} onFinished={vi.fn()} />)
}

const trophies = () => screen.queryAllByLabelText('Record').map((icon) => icon.parentElement!)

beforeEach(() => {
  state.queries.clear()
  vi.clearAllMocks()
})

describe('ActiveWorkout header', () => {
  it('totals working-set volume in the viewer’s units', () => {
    renderWorkout([{ weightKg: 100, reps: 5 }])
    expect(screen.getByText(/500 kg · 1 sets/)).toBeInTheDocument()
  })

  it('follows unitPreference', () => {
    renderWorkout([{ weightKg: 100, reps: 5 }], 'lb')
    expect(screen.getByText(/1,102.3 lb · 1 sets/)).toBeInTheDocument()
  })

  // Warm-ups are excluded from volume everywhere else in the app; the header
  // must agree or the number people watch during a session is wrong.
  it('leaves warm-ups out of the volume', () => {
    renderWorkout([
      { weightKg: 100, reps: 5 },
      { weightKg: 60, reps: 10, isWarmup: true },
    ])
    expect(screen.getByText(/500 kg/)).toBeInTheDocument()
  })
})

// The trophy and the red slash are the two ways a set is marked against the
// record, and they must never both apply — a tie earns neither.
describe('ActiveWorkout set marks', () => {
  it('slashes a set the record has left behind', () => {
    renderWorkout([{ weightKg: 80, reps: 5 }])
    expect(screen.getByTitle('Beaten by your PR')).toBeInTheDocument()
  })

  it('does not slash the set that ties the record', () => {
    renderWorkout([{ weightKg: 100, reps: 5 }])
    expect(screen.queryByTitle('Beaten by your PR')).not.toBeInTheDocument()
  })

  it('does not slash an incomplete set', () => {
    renderWorkout([{ weightKg: 80, reps: 5, completed: false }])
    expect(screen.queryByTitle('Beaten by your PR')).not.toBeInTheDocument()
  })

  // A warm-up is deliberately light. Marking it "conquered" would slash almost
  // every warm-up in the app.
  it('does not slash a warm-up', () => {
    renderWorkout([{ weightKg: 80, reps: 5, isWarmup: true }])
    expect(screen.queryByTitle('Beaten by your PR')).not.toBeInTheDocument()
  })
})

// `workouts.finish` awards at most one record per exercise, from the best
// working set. The live view has to reach the same answer itself, because
// prs.listMine only carries finished workouts.
describe('ActiveWorkout PR trophy', () => {
  // The reported bug: a brand-new account has no stored record, and "no record
  // yet" means "first PR" — so asking per set marked every single one.
  it('marks only the best set when the account has no records at all', () => {
    renderWorkout(
      [
        { weightKg: 60, reps: 5 },
        { weightKg: 100, reps: 5 },
        { weightKg: 80, reps: 5 },
      ],
      'kg',
      [],
    )
    expect(trophies()).toHaveLength(1)
    // Set 2 — the heaviest — not the first or the last.
    expect(trophies()[0]!.textContent).toContain('2')
  })

  // Same shape with a record present: three ascending sets all beat a 50kg
  // record, but they are still one PR between them.
  it('marks one set, not every set that beats the stored record', () => {
    renderWorkout(
      [
        { weightKg: 60, reps: 5 },
        { weightKg: 70, reps: 5 },
        { weightKg: 80, reps: 5 },
      ],
      'kg',
      [{ exerciseId: EXERCISE_ID, bestWeightKg: 50, bestEst1rm: epley1rm(50, 5) }],
    )
    expect(trophies()).toHaveLength(1)
  })

  it('marks nothing when no set reaches the record', () => {
    renderWorkout([{ weightKg: 80, reps: 5 }])
    expect(trophies()).toHaveLength(0)
  })

  it('ignores warm-ups and incomplete sets when picking the best', () => {
    renderWorkout(
      [
        { weightKg: 200, reps: 5, isWarmup: true },
        { weightKg: 150, reps: 5, completed: false },
        { weightKg: 90, reps: 5 },
      ],
      'kg',
      [],
    )
    expect(trophies()).toHaveLength(1)
    // Set 3, the 90kg working set — not the heavier warm-up above it, nor the
    // 150kg row that was never checked off.
    expect(trophies()[0]!.textContent).toContain('3')
    expect(screen.getByDisplayValue('90')).toBeInTheDocument()
  })
})

describe('ActiveWorkout weight entry', () => {
  // Pinned ahead of #22, which will make these inputs unit-aware. Right now
  // they are kg regardless of preference, and the column header says so —
  // if one of those changes without the other, this fails.
  it('keeps the entry column in kg even when display units are pounds', () => {
    renderWorkout([{ weightKg: 100, reps: 5 }], 'lb')

    expect(screen.getByText('kg')).toBeInTheDocument()
    expect(screen.getByDisplayValue('100')).toBeInTheDocument()
  })

  it('commits an edited weight on blur', async () => {
    renderWorkout([{ weightKg: 100, reps: 5 }])
    const user = userEvent.setup()

    const input = screen.getByDisplayValue('100')
    await user.clear(input)
    await user.type(input, '105')
    await user.tab()

    expect(state.mutation).toHaveBeenCalledWith(expect.objectContaining({ weightKg: 105 }))
  })
})

// The set badge cycles normal → warm-up → to failure → normal.
describe('ActiveWorkout to-failure sets', () => {
  it('turns a normal set into a warm-up', async () => {
    renderWorkout([{ weightKg: 100, reps: 5, completed: false }])
    await userEvent.click(screen.getByRole('button', { name: /Set 1: Tap to mark as warm-up/ }))
    expect(state.mutation).toHaveBeenCalledWith({ setId: 's0', isWarmup: true })
  })

  it('turns a warm-up into a to-failure set', async () => {
    renderWorkout([{ weightKg: 60, reps: 5, completed: false, isWarmup: true }])
    await userEvent.click(screen.getByRole('button', { name: /Warm-up — tap to mark as to failure/ }))
    expect(state.mutation).toHaveBeenCalledWith({ setId: 's0', toFailure: true })
  })

  it('turns a to-failure set back into a normal one', async () => {
    renderWorkout([{ weightKg: 100, reps: 0, completed: false, toFailure: true }])
    expect(screen.getByText('F')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /To failure — tap to make a normal set/ }))
    expect(state.mutation).toHaveBeenCalledWith({ setId: 's0', toFailure: false })
  })

  it('can be ticked off with the reps left empty', async () => {
    renderWorkout([{ weightKg: 100, reps: 0, completed: false, toFailure: true }])
    expect(screen.getByPlaceholderText('reps?')).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: 'Mark done' }))
    expect(state.mutation).toHaveBeenCalledWith({
      setId: 's0',
      weightKg: 100,
      reps: 0,
      completed: true,
    })
  })
})

describe('ActiveWorkout steppers', () => {
  it('belong to the set you are on, and save once you stop tapping', async () => {
    renderWorkout([
      { weightKg: 100, reps: 5 },
      { weightKg: 60, reps: 5, completed: false },
      { weightKg: 60, reps: 5, completed: false },
    ])
    const plus = screen.getAllByRole('button', { name: '+2.5 kg' })
    expect(plus).toHaveLength(1)
    await userEvent.click(plus[0]!)
    await userEvent.click(plus[0]!)
    expect(screen.getByDisplayValue('65')).toBeInTheDocument()
    expect(state.mutation).not.toHaveBeenCalled()
    await vi.waitFor(() =>
      expect(state.mutation).toHaveBeenCalledWith({ setId: 's1', weightKg: 65, reps: 5 }),
    )
    expect(state.mutation).toHaveBeenCalledTimes(1)
  })

  it('never goes below zero, and is not lost by leaving', async () => {
    const { unmount } = renderWorkout([{ weightKg: 1, reps: 0, completed: false }])
    await userEvent.click(screen.getByRole('button', { name: '−2.5 kg' }))
    await userEvent.click(screen.getByRole('button', { name: '−1 rep' }))
    unmount()
    expect(state.mutation).toHaveBeenLastCalledWith({ setId: 's0', weightKg: 0, reps: 0 })
  })

  it('saves stepped numbers with the tick, once', async () => {
    renderWorkout([{ weightKg: 60, reps: 5, completed: false }])
    await userEvent.click(screen.getByRole('button', { name: '+1 rep' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mark done' }))
    expect(state.mutation).toHaveBeenCalledWith({ setId: 's0', weightKg: 60, reps: 6, completed: true })
    await new Promise((r) => setTimeout(r, 700))
    expect(state.mutation).toHaveBeenCalledTimes(1)
  })
})

describe('ActiveWorkout exercise options', () => {
  function renderEntry(name: string, extra: object, comments: unknown = []) {
    state.queries.set(getFunctionName(api.prs.listMine), [])
    state.queries.set(getFunctionName(api.profiles.getMine), { unitPreference: 'kg' })
    state.queries.set(getFunctionName(api.journal.forWorkout), comments ?? undefined)
    const workout = workoutWith([{ weightKg: 20, reps: 8 }]) as {
      exercises: { exercise: { name: string }; sets: object[] }[]
    }
    const entry = workout.exercises[0]!
    entry.exercise.name = name
    Object.assign(entry, extra)
    if ('unilateral' in extra) Object.assign(entry.sets[0]!, { repsLeft: 10, repsRight: 8 })
    return render(<ActiveWorkout workout={workout as never} onFinished={vi.fn()} />)
  }

  it('gives a unilateral exercise a left and a right box, and both count', async () => {
    renderEntry('Split Squat', { unilateral: true })
    expect(screen.getByText(/360 kg/)).toBeInTheDocument()
    const right = screen.getByLabelText('Set 1 right reps')
    expect(screen.getByLabelText('Set 1 left reps')).toHaveValue('10')
    await userEvent.clear(right)
    await userEvent.type(right, '9')
    await userEvent.tab()
    expect(state.mutation).toHaveBeenCalledWith(expect.objectContaining({ repsLeft: 10, repsRight: 9 }))
  })

  it('offers a bench angle on incline exercises only', async () => {
    const { unmount } = renderEntry('Incline Bench Press', {})
    await userEvent.click(screen.getByRole('button', { name: '30°' }))
    expect(state.mutation).toHaveBeenCalledWith({ workoutExerciseId: 'we1', angle: 30 })
    unmount()
    renderEntry('Bench Press', {})
    expect(screen.queryByRole('button', { name: '30°' })).not.toBeInTheDocument()
  })

  it('saves a comment when you leave the field', async () => {
    renderEntry('Bench Press', {})
    await userEvent.click(screen.getByRole('button', { name: 'Comment on Bench Press' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Comment on Bench Press' }), 'Elbows in')
    await userEvent.tab()
    expect(state.mutation).toHaveBeenCalledWith({ workoutExerciseId: 'we1', text: 'Elbows in' })
  })

  it('shows what you said last time, and still lets you comment', () => {
    state.queries.set(getFunctionName(api.journal.remindersFor), [
      { exerciseId: EXERCISE_ID, text: 'Go 10 kg heavier', startedAt: Date.now() - 86_400_000 },
    ])
    renderEntry('Bench Press', {})
    expect(screen.getByRole('note', { name: 'Your last comment on Bench Press' })).toHaveTextContent(
      'Go 10 kg heavier',
    )
    expect(screen.getByRole('button', { name: 'Comment on Bench Press' })).toBeInTheDocument()
  })

  // Offering an empty box before the saved one arrives would overwrite it.
  it('offers no comment box until comments have loaded', () => {
    renderEntry('Bench Press', {}, null)
    expect(screen.queryByRole('button', { name: /comment on/i })).not.toBeInTheDocument()
  })
})
