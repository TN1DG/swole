import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../convex/_generated/api'

const state = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutation: vi.fn((_args: unknown) => Promise.resolve()),
}))
vi.mock('convex/react', async () => {
  const { getFunctionName: name } = await import('convex/server')
  return {
    useQuery: (ref: Parameters<typeof name>[0]) => state.queries.get(name(ref)),
    useMutation: () => state.mutation,
  }
})
const { EditWorkoutPage } = await import('./EditWorkoutPage')

const set = (id: string, weightKg: number, reps: number) => ({ _id: id, setNumber: 1, weightKg, reps, isWarmup: false, completed: true })
const entry = (id: string, name: string, sets: unknown[]) => ({
  workoutExerciseId: id, exercise: { _id: `ex-${id}`, name }, sets, unilateral: false,
})

function open() {
  render(
    <MemoryRouter initialEntries={['/history/w1/edit']}>
      <Routes>
        <Route path="/history/:workoutId/edit" element={<EditWorkoutPage />} />
        <Route path="/history/:workoutId" element={<div>Detail page</div>} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

beforeEach(() => {
  state.queries.clear()
  state.mutation.mockReset().mockResolvedValue(undefined)
  state.queries.set(getFunctionName(api.exercises.list), [])
  state.queries.set(getFunctionName(api.history.getDetail), {
    _id: 'w1', name: 'Legs', startedAt: 1, endedAt: 2,
    exercises: [entry('a', 'Squat', [set('s1', 600, 5), set('s2', 100, 5)]), entry('b', 'Lunge', [set('s3', 20, 10)])],
  })
})

describe('EditWorkoutPage', () => {
  it('saves only on Save, with everything that changed', async () => {
    const user = open()
    const weight = screen.getByLabelText('Squat set 1 weight in kg')
    await user.clear(weight)
    await user.type(weight, '62,5')
    await user.click(screen.getByRole('button', { name: 'Remove Squat set 2' }))
    await user.click(screen.getByRole('button', { name: 'Remove Lunge' }))
    await user.click(screen.getByRole('button', { name: /Set 1: normal/ }))
    expect(state.mutation).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(state.mutation).toHaveBeenCalledExactlyOnceWith({
      workoutId: 'w1',
      name: 'Legs',
      exercises: [
        { workoutExerciseId: 'a', exerciseId: 'ex-a', sets: [{ setId: 's1', weightKg: 62.5, reps: 5, isWarmup: true, toFailure: false }] },
      ],
    })
    expect(await screen.findByText('Detail page')).toBeInTheDocument()
  })

  it("can't remove the last set or the last exercise", async () => {
    const user = open()
    expect(screen.getByRole('button', { name: 'Remove Lunge set 1' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remove Squat' }))
    expect(screen.queryByRole('button', { name: 'Remove Lunge' })).toBeNull()
  })

  it('asks before throwing changes away, and not otherwise', async () => {
    const user = open()
    await user.type(screen.getByLabelText('Workout name'), '!')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(await screen.findByText('Detail page')).toBeInTheDocument()
    expect(state.mutation).not.toHaveBeenCalled()
  })

  it('keeps what you typed when saving fails', async () => {
    state.mutation.mockRejectedValue(new Error('offline'))
    const user = open()
    await user.type(screen.getByLabelText('Workout name'), ' day')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Workout name')).toHaveValue('Legs day')
  })
})
