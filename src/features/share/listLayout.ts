import type { RectFormat } from './cardFormat'

// `font` is in cqw; see RectCard.
type ListLayout = { columns: 1 | 2; font: number; max: number }

// Largest type first; the first that fits every exercise is used. A workout can
// hold 30 exercises (LIMITS.exercisesPerWorkout): the portrait card fits them all,
// and the shorter landscape one ends in "+N more".
const LIST_LAYOUTS: Record<RectFormat, [ListLayout, ...ListLayout[]]> = {
  portrait: [
    { columns: 1, font: 4.2, max: 10 },
    { columns: 1, font: 3.6, max: 13 },
    { columns: 2, font: 3.3, max: 24 },
    { columns: 2, font: 2.9, max: 30 },
  ],
  landscape: [
    { columns: 1, font: 3, max: 7 },
    { columns: 1, font: 2.5, max: 9 },
    { columns: 2, font: 2.2, max: 20 },
  ],
}

export function listLayout(format: RectFormat, count: number): ListLayout {
  const layouts = LIST_LAYOUTS[format]
  return layouts.find((l) => count <= l.max) ?? layouts[layouts.length - 1]!
}
