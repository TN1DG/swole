import { MemoryRouter } from 'react-router-dom'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../convex/_generated/api'
import { GUIDE_RELEASED_AT } from '../releases/releaseNotes'
import { SLIDES } from './slides'

const state = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutation: vi.fn(() => Promise.resolve()),
}))

vi.mock('convex/react', async () => {
  const { getFunctionName: name } = await import('convex/server')
  return {
    useQuery: (ref: Parameters<typeof name>[0]) => state.queries.get(name(ref)),
    useMutation: () => state.mutation,
  }
})

const { AppTour } = await import('./AppTour')

function renderAt(path: string, { memberSince = GUIDE_RELEASED_AT, seen = [] as string[] } = {}) {
  state.queries.set(getFunctionName(api.profiles.getMine), { memberSince })
  state.queries.set(getFunctionName(api.profiles.getSeenTips), seen)
  return render(
    <MemoryRouter initialEntries={[path]}>
      <button data-tour="start-workout">Start</button>
      <button data-tour="profile">Me</button>
      <AppTour />
    </MemoryRouter>,
  )
}

const slides = () => screen.queryByText(`1 of ${SLIDES.length}`)

beforeEach(() => {
  state.queries.clear()
  vi.clearAllMocks()
  // jsdom lays nothing out, so every element would count as hidden.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  Element.prototype.scrollIntoView = vi.fn()
})

describe('who gets the guide', () => {
  it('a new account, once', () => {
    renderAt('/')
    expect(slides()).toBeInTheDocument()
  })
  it('not one that has seen it', () => {
    renderAt('/', { seen: ['app-tour'] })
    expect(slides()).not.toBeInTheDocument()
  })
  it('not one from before it shipped, unless they ask', () => {
    const { unmount } = renderAt('/', { memberSince: GUIDE_RELEASED_AT - 1 })
    expect(slides()).not.toBeInTheDocument()
    unmount()
    renderAt('/?tour=1', { memberSince: GUIDE_RELEASED_AT - 1, seen: ['app-tour'] })
    expect(slides()).toBeInTheDocument()
  })
  it('never over another page', () => {
    renderAt('/clans/join/abc')
    expect(slides()).not.toBeInTheDocument()
  })
})

describe('the guide', () => {
  it('can be skipped from the first slide, for good', async () => {
    renderAt('/')
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(slides()).not.toBeInTheDocument())
    expect(state.mutation).toHaveBeenCalledWith({ tip: 'app-tour' })
  })

  it('goes from slides to a tour of only what is on screen', async () => {
    renderAt('/')
    for (let i = 1; i < SLIDES.length; i++) await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(screen.getByRole('button', { name: 'Show me around' }))

    expect(await screen.findByText('Start here')).toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument()
  })

  it('has a screenshot for every slide', () => {
    for (const { image } of SLIDES) expect(existsSync(`public${image}`), image).toBe(true)
  })
})
