import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('convex/react', () => ({ useQuery: () => ({ unitPreference: 'kg' }) }))

const { WorkoutCard } = await import('./WorkoutCard')

function show(exerciseCount: number, cover: { width: number; height: number } | null = null) {
  const workout = {
    _id: 'w1',
    name: 'Push Day',
    startedAt: 0,
    durationMs: 3_600_000,
    totalVolumeKg: 4200,
    setCount: 18,
    exercises: Array.from({ length: exerciseCount }, (_, i) => ({ name: `Lift ${i + 1}`, setCount: 3 })),
    cover: cover && { url: 'https://x/photo', ...cover },
  } as never
  const { container } = render(
    <MemoryRouter>
      <WorkoutCard workout={workout} to="/history/w1" />
    </MemoryRouter>,
  )
  return { img: container.querySelector('img'), card: container.querySelector('.MuiPaper-root')! }
}

describe('WorkoutCard', () => {
  it('has no photo frame without a photo', () => {
    expect(show(2).img).toBeNull()
  })

  it.each([
    ['portrait', { width: 600, height: 800 }, '72px'],
    ['square', { width: 800, height: 800 }, '88px'],
    ['landscape', { width: 800, height: 600 }, '116px'],
  ])('frames a %s photo to suit', (_shape, cover, width) => {
    expect(show(2, cover).img).toHaveStyle({ width, height: '96px' })
  })

  it('stays the same height however long the session', () => {
    expect(show(1).card).toHaveStyle({ height: '120px' })
    expect(show(12, { width: 600, height: 800 }).card).toHaveStyle({ height: '120px' })
    expect(screen.getByText('+8 more')).toBeInTheDocument()
  })
})
