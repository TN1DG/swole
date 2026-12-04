export type PhotoShape = 'portrait' | 'square' | 'landscape'

/** Near-square counts as square: cropping a sliver beats a frame that looks off. */
export function photoShape({ width, height }: { width: number; height: number }): PhotoShape {
  const ratio = width / height
  if (ratio > 1.15) return 'landscape'
  return ratio < 0.87 ? 'portrait' : 'square'
}
