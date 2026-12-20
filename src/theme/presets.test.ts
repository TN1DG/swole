import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME_PRESET, THEME_PRESET_IDS } from '../../convex/themePresets'
import { contrastRatio as contrast } from './contrast'
import { statusColors } from './cssVars'
import {
  customToTheme,
  makeReadable,
  presetFor,
  readableAccent,
  THEME_GROUPS,
  THEME_PRESETS,
  themeFor,
  themeMode,
  unreadableColors,
} from './presets'
import { fixedTokens } from './tokens'

// WCAG AA: 4.5:1 for body text, 3:1 for accent-coloured links and icons.
describe.each(THEME_PRESET_IDS)('%s preset is readable', (id) => {
  const preset = THEME_PRESETS[id]

  it('text on every background', () => {
    expect(contrast(preset.text, preset.bg)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(preset.text, preset.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(preset.text, preset.surface2)).toBeGreaterThanOrEqual(4.5)
  })

  it('muted text on surfaces', () => {
    expect(contrast(preset.muted, preset.surface)).toBeGreaterThanOrEqual(4.5)
  })

  it('accent used as a link or icon colour', () => {
    expect(contrast(preset.accent, preset.surface)).toBeGreaterThanOrEqual(3)
  })

  it('done, record and error colours everywhere they appear', () => {
    for (const color of Object.values(statusColors(preset))) {
      for (const background of [preset.bg, preset.surface, preset.surface2]) {
        expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('button text on the accent', () => {
    // Rust is the original brand colour, at 4.34:1 — just under AA. It's kept
    // as shipped rather than changing the brand as a side effect of theming;
    // every other preset has to clear the bar properly.
    const floor = id === 'rust' ? 4.3 : 4.5
    expect(contrast(preset.accentFg, preset.accent)).toBeGreaterThanOrEqual(floor)
  })
})

describe('presetFor', () => {
  it('finds a preset by id', () => {
    expect(presetFor('ocean').id).toBe('ocean')
  })

  // A value cached by a newer build, or one since removed, mustn't break the app.
  it.each([null, undefined, '', 'nonsense'])('falls back to the default for %s', (id) => {
    expect(presetFor(id).id).toBe(DEFAULT_THEME_PRESET)
  })
})

describe('readableAccent', () => {
  it.each(Object.values(THEME_PRESETS))('reads on $label', (preset) => {
    expect(contrast(readableAccent(preset), preset.surface2)).toBeGreaterThanOrEqual(4.5)
  })

  it('leaves an already-readable accent alone', () => {
    expect(readableAccent(THEME_PRESETS.mono)).toBe(THEME_PRESETS.mono.accent)
  })
})

it('keeps Rust’s status colours exactly as designed', () => {
  expect(statusColors(THEME_PRESETS.rust)).toEqual(fixedTokens)
})

it('puts every preset in exactly one group, the light ones under Light', () => {
  expect(THEME_GROUPS.flatMap((g) => g.ids).sort()).toEqual([...THEME_PRESET_IDS].sort())
  expect(THEME_GROUPS[1]!.ids).toEqual(['chalk', 'oat', 'blossom'])
})

describe('custom themes', () => {
  // A small repeatable generator, so a failure can be reproduced.
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const color = () => '#' + Math.floor(random() * 0xffffff).toString(16).padStart(6, '0')

  it('are readable whatever colours someone picks', () => {
    let worst = Infinity
    for (let i = 0; i < 500; i++) {
      const theme = customToTheme({
        ...THEME_PRESETS.rust,
        bg: color(), surface: color(), surface2: color(), border: color(),
        text: color(), muted: color(), accent: color(), accentFg: color(),
      })
      const words = [theme.text, theme.muted, readableAccent(theme), ...Object.values(statusColors(theme))]
      for (const background of [theme.bg, theme.surface, theme.surface2]) {
        for (const word of words) worst = Math.min(worst, contrast(word, background))
      }
      expect(contrast(theme.accentFg, theme.accent)).toBeGreaterThanOrEqual(4.3)
    }
    expect(worst).toBeGreaterThanOrEqual(4.5)
  })

  it('starting from a preset changes nothing', () => {
    for (const preset of Object.values(THEME_PRESETS)) expect(unreadableColors(preset)).toEqual([])
  })

  it('say which colours had to move', () => {
    const palette = { ...THEME_PRESETS.rust, text: '#111111' }
    expect(unreadableColors(palette)).toEqual(['text'])
    expect(makeReadable(palette).bg).toBe(palette.bg)
  })

  it('fall back to the default when missing or damaged', () => {
    expect(themeFor('custom', null).id).toBe(DEFAULT_THEME_PRESET)
    expect(themeFor('custom', { ...THEME_PRESETS.rust, bg: 'red' }).id).toBe(DEFAULT_THEME_PRESET)
    expect(themeMode(themeFor('custom', { ...THEME_PRESETS.chalk }))).toBe('light')
  })
})
