import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('convex/react', () => ({ useQuery: () => ({ unitPreference: 'kg' }) }))

const { RectCard } = await import('./RectCard')
const { listLayout } = await import('./listLayout')

function show(format: 'portrait' | 'landscape', count: number, photoUrl: string | null = null) {
  const { container } = render(
    <RectCard
      format={format}
      variant="card"
      photoUrl={photoUrl}
      title="Push Day"
      date="9 Nov"
      durationMs={3_600_000}
      volumeKg={4200}
      setCount={18}
      prCount={0}
      lines={Array.from({ length: count }, (_, i) => ({
        id: `l${i}` as never,
        name: `Lift ${i + 1}`,
        setCount: 3,
        top: { weightKg: 60, reps: 8, isWarmup: false },
        isPr: false,
      }))}
    />,
  )
  return container
}

describe('RectCard', () => {
  it.each([
    ['portrait', '4/5'],
    ['landscape', '16/9'],
  ] as const)('%s is %s', (format, ratio) => {
    const frame = show(format, 3).querySelector('[data-format]')!
    expect(getComputedStyle(frame).aspectRatio.replace(/\s/g, '')).toBe(ratio)
  })

  it('includes the photo when there is one', () => {
    expect(show('portrait', 3).querySelector('img')).toBeNull()
    expect(show('portrait', 3, 'blob:p').querySelector('img')).toHaveAttribute('src', 'blob:p')
  })

  // 30 is LIMITS.exercisesPerWorkout.
  it('fits every exercise a workout can hold on the portrait card', () => {
    show('portrait', 30)
    expect(screen.getByText(/Lift 30/)).toBeInTheDocument()
    expect(screen.queryByText(/more/)).not.toBeInTheDocument()
  })

  it('ends a very long landscape card in "+N more"', () => {
    show('landscape', 30)
    expect(screen.getByText('+10 more')).toBeInTheDocument()
  })

  it('uses the largest type that fits', () => {
    expect(listLayout('portrait', 4).columns).toBe(1)
    expect(listLayout('portrait', 12).columns).toBe(2)
    expect(listLayout('portrait', 12).font).toBeGreaterThan(listLayout('portrait', 28).font)
  })
})
