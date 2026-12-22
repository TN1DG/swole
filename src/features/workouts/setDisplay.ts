import type { Doc } from '../../../convex/_generated/dataModel'

export type SetLike = Pick<Doc<'sets'>, 'setNumber' | 'reps' | 'repsLeft' | 'repsRight' | 'isWarmup' | 'toFailure' | 'repsEstimated'>

/** "8", or "10 L / 8 R" when the sides were counted separately. */
export function repsText(set: { reps: number; repsLeft?: number; repsRight?: number }): string {
  if (set.repsLeft === undefined && set.repsRight === undefined) return String(set.reps)
  return `${set.repsLeft ?? 0} L / ${set.repsRight ?? 0} R`
}

// The label in a finished set's "Set" column: W for warm-ups, F for sets taken
// to failure, otherwise the set number.
export function setBadge(set: SetLike): string | number {
  return set.isWarmup ? 'W' : set.toFailure ? 'F' : set.setNumber
}

export function setBadgeColor(set: Pick<SetLike, 'isWarmup' | 'toFailure'>): string {
  return set.isWarmup ? 'pr.main' : set.toFailure ? 'error.main' : 'text.secondary'
}

/** Incline exercises, including ones people add themselves. */
export const isIncline = (name: string) => /\bincline\b/i.test(name)
