// Colour arithmetic, all on plain "#rrggbb". Contrast is WCAG's: 4.5:1 is the
// floor for body text.

export const MIN_TEXT_CONTRAST = 4.5

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// "#c1541f" -> "193 84 31", the form `rgb(var(--x) / 0.4)` needs.
export function hexToRgbChannels(hex: string): string {
  return channels(hex).join(' ')
}

function luminance(hex: string): number {
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = channels(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

export type Ink = '#ffffff' | '#000000'

/** Whichever of white and black reads better on `background`. One always clears 4.5:1. */
export function inkOn(background: string): Ink {
  return contrastRatio('#ffffff', background) >= contrastRatio('#000000', background)
    ? '#ffffff'
    : '#000000'
}

function mix(from: string, to: string, amount: number): string {
  const target = channels(to)
  return (
    '#' +
    channels(from)
      .map((c, i) => Math.round(c + (target[i]! - c) * amount).toString(16).padStart(2, '0'))
      .join('')
  )
}

/** `color`, moved toward `target` only as far as `ok` needs. Unchanged if already fine. */
export function nudgeUntil(color: string, target: string, ok: (hex: string) => boolean): string {
  for (let step = 0; step < 25; step++) {
    const hex = step === 0 ? color : mix(color, target, step * 0.04)
    if (ok(hex)) return hex
  }
  return target
}

/** `color`, moved toward `ink` just enough to read as text on every background. */
export function readableOn(color: string, ink: Ink, backgrounds: string[], min = MIN_TEXT_CONTRAST): string {
  return nudgeUntil(color, ink, (hex) => backgrounds.every((bg) => contrastRatio(hex, bg) >= min))
}
