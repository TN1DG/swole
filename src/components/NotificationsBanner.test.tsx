import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ notices: [] as unknown[], active: null as unknown, markRead: vi.fn(() => Promise.resolve()) }))

vi.mock('convex/react', async () => {
  const { getFunctionName: name } = await import('convex/server')
  return {
    useQuery: (ref: Parameters<typeof name>[0]) => (name(ref) === 'workouts:getActive' ? state.active : state.notices),
    useMutation: () => state.markRead,
  }
})

const { NotificationsBanner } = await import('./NotificationsBanner')

const notice = (id: string, kind: string, fromName: string) => ({
  _id: id,
  kind,
  fromUserId: fromName,
  fromName,
  createdAt: 0,
  workoutId: null,
  postId: null,
  othersCount: 0,
})

const show = (...notices: unknown[]) => {
  state.notices = notices
  return render(
    <MemoryRouter>
      <NotificationsBanner />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  state.active = null
})

describe('NotificationsBanner', () => {
  it('says who is training', () => {
    show(notice('1', 'friend_training', 'Ada'))
    expect(screen.getByText('Ada is in the gym')).toBeInTheDocument()
  })

  it('gives everyone training one line, leaving room for the rest', () => {
    show(
      notice('1', 'friend_training', 'Ada'),
      notice('2', 'friend_training', 'Bo'),
      notice('3', 'friend_training', 'Cy'),
      notice('4', 'friend_request_received', 'Di'),
    )
    expect(screen.getByText('Ada and 2 others are in the gym')).toBeInTheDocument()
    // One line at a time; the rest are a tap away.
    expect(screen.getByRole('link', { name: 'See all 2 notifications' })).toBeInTheDocument()
  })

  it('clears all of them together', async () => {
    show(notice('1', 'friend_training', 'Ada'), notice('2', 'friend_training', 'Bo'))
    await userEvent.click(screen.getByRole('button', { name: /in the gym/ }))
    expect(state.markRead).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/in the gym/)).not.toBeInTheDocument()
  })

  it('keeps out of the way during a workout', () => {
    state.active = { _id: 'w1' }
    show(notice('1', 'friend_training', 'Ada'))
    expect(screen.queryByText(/in the gym/)).not.toBeInTheDocument()
  })

  it('survives a kind it has never heard of', () => {
    show(notice('1', 'from_the_future', 'Ada'))
    expect(screen.getByText('New activity from Ada')).toBeInTheDocument()
  })
})
