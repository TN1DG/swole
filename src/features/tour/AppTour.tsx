import { useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useMutation } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import { LiveTour, type TourStep } from './LiveTour'
import { TourSlides } from './TourSlides'
import { useOneTimeTour } from './useOneTimeTour'

const STEPS: TourStep[] = [
  { target: 'start-workout', title: 'Start here', body: 'Tap this when you get to the gym. You add exercises as you go.' },
  { target: 'tab-history', title: 'History', body: 'Finished workouts, your records and a training calendar.' },
  { target: 'tab-nutrition', title: 'Nutrition', body: 'Log what you eat against your daily target.' },
  { target: 'tab-friends', title: 'Friends', body: 'The feed, the leaderboard, your chats and your clan.' },
  { target: 'tab-library', title: 'Library', body: 'Build routines, and look up or add exercises.' },
  { target: 'notifications', title: 'Notifications', body: 'Friend requests, likes and comments land here.' },
  {
    target: 'profile',
    title: 'You',
    body: 'Your streak, Workout Journal and settings. You can replay this guide from here too.',
  },
]

/**
 * The first-visit guide: slides, then a tour of the real screen. Opens by itself
 * once for new accounts, and from Profile via `/?tour=1`.
 *
 * Only ever on the Workout page. That's where the tour begins, and someone who
 * signed up from a clan invite should land on the invite, not on this.
 */
export function AppTour() {
  const { pathname } = useLocation()
  const [params, setParams] = useSearchParams()
  const { due, markSeen } = useOneTimeTour('app-tour')
  const markTipSeen = useMutation(api.profiles.markTipSeen)
  const [touring, setTouring] = useState(false)

  if (pathname !== '/') return null
  if (touring) return <LiveTour steps={STEPS} onDone={() => setTouring(false)} />
  if (!due && !params.has('tour')) return null

  function leaveSlides(tour: boolean) {
    markSeen()
    // The Workout page's one-line tip says the same thing the guide just did.
    void markTipSeen({ tip: 'workout' })
    if (params.has('tour')) setParams({}, { replace: true })
    setTouring(tour)
  }
  return <TourSlides onSkip={() => leaveSlides(false)} onStartTour={() => leaveSlides(true)} />
}
