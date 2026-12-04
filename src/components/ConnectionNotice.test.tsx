import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ isWebSocketConnected: false }))
vi.mock('convex/react', () => ({ useConvexConnectionState: () => ({ ...state }) }))
vi.mock('../lib/serviceWorker', () => ({ updateServiceWorker: () => Promise.resolve() }))

const { ConnectionNotice } = await import('./ConnectionNotice')

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('stays quiet through a short drop, then says so, then clears', () => {
  state.isWebSocketConnected = false
  const { rerender } = render(<ConnectionNotice />)
  act(() => void vi.advanceTimersByTime(5000))
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  act(() => void vi.advanceTimersByTime(4000))
  expect(screen.getByRole('status')).toHaveTextContent("Can't reach Swole")

  state.isWebSocketConnected = true
  rerender(<ConnectionNotice />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})
