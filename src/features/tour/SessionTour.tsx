import { LiveTour, type TourStep } from './LiveTour'
import { useOneTimeTour } from './useOneTimeTour'

const STEPS: TourStep[] = [
  {
    target: 'set-number',
    title: 'Set number',
    body: 'Tap it to mark a warm-up (W), and again for a set taken to failure (F). Warm-ups don’t count toward records.',
  },
  { target: 'set-inputs', title: 'Weight and reps', body: 'Type them in, or use the plus and minus buttons below.' },
  { target: 'set-done', title: 'Tick it off', body: 'Do this after each set. It saves the set and starts your rest timer.' },
  {
    target: 'exercise-options',
    title: 'Extra detail',
    body: 'Count left and right reps separately, or leave yourself a private comment.',
  },
  { target: 'finish-workout', title: 'All done?', body: 'Finish saves the workout. Sets you haven’t ticked are dropped.' },
]

/** Shown once, when a new user's first exercise appears: the moment it's useful. */
export function SessionTour() {
  const { due, markSeen } = useOneTimeTour('session-tour')
  return due ? <LiveTour steps={STEPS} onDone={markSeen} /> : null
}
