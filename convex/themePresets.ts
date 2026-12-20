// Which themes exist and what a custom one is made of. Shared by the server
// (validating what gets saved) and the client (src/theme/presets.ts, which has
// the actual colours). Plain data with no Convex functions, like constants.ts.
export const THEME_PRESET_IDS = [
  'rust',
  'ocean',
  'forest',
  'teal',
  'violet',
  'rose',
  'mono',
  'blackout',
  'arcade',
  'dusk',
  'midnight',
  'mocha',
  'frost',
  'chalk',
  'oat',
  'blossom',
  'fight-night',
  'plates',
  'logbook',
  'scoreboard',
] as const

export type ThemePresetId = (typeof THEME_PRESET_IDS)[number]

/** The user's own theme, kept in its own slot so trying a preset never loses it. */
export const CUSTOM_THEME_ID = 'custom'

/** Anything that can be picked: a preset, or the user's own. */
export type ThemeId = ThemePresetId | typeof CUSTOM_THEME_ID

export const DEFAULT_THEME_PRESET: ThemePresetId = 'rust'

export function isThemePresetId(value: string): value is ThemePresetId {
  return (THEME_PRESET_IDS as readonly string[]).includes(value)
}

export const THEME_COLOR_KEYS = [
  'bg',
  'surface',
  'surface2',
  'border',
  'text',
  'muted',
  'accent',
  'accentFg',
] as const

export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number]

// Everything about a look that isn't a colour. First value of each is today's.
export const THEME_STYLE_OPTIONS = {
  headingFont: ['system', 'clean', 'grotesk', 'rounded', 'athletic', 'poster', 'typewriter', 'terminal'],
  // No monospace: rows of sets and foods are too tight for it on a phone.
  bodyFont: ['system', 'clean', 'grotesk', 'rounded'],
  corners: ['round', 'extra', 'slight', 'sharp'],
  lines: ['thin', 'bold', 'double'],
  depth: ['glass', 'flat', 'hard'],
  bars: ['solid', 'striped', 'segmented'],
  backdrop: ['glow', 'plain', 'ruled', 'grid'],
} as const

export type ThemeStyleKey = keyof typeof THEME_STYLE_OPTIONS
export const THEME_STYLE_KEYS = Object.keys(THEME_STYLE_OPTIONS) as ThemeStyleKey[]

export type ThemePalette = Record<ThemeColorKey, string>
export type ThemeStyle = { [K in ThemeStyleKey]: (typeof THEME_STYLE_OPTIONS)[K][number] }
export type CustomTheme = ThemePalette & ThemeStyle

const HEX_COLOR = /^#[0-9a-f]{6}$/i

/**
 * What's wrong with a custom theme, or null. These values end up inside CSS, so
 * nothing but a plain hex colour or a listed option is ever stored or used.
 */
export function customThemeProblem(theme: Record<string, unknown>): string | null {
  for (const key of THEME_COLOR_KEYS) {
    const value = theme[key]
    if (typeof value !== 'string' || !HEX_COLOR.test(value)) return `Invalid colour: ${key}`
  }
  for (const key of THEME_STYLE_KEYS) {
    if (!(THEME_STYLE_OPTIONS[key] as readonly unknown[]).includes(theme[key])) {
      return `Invalid option: ${key}`
    }
  }
  return null
}

export function isCustomTheme(theme: unknown): theme is CustomTheme {
  return (
    typeof theme === 'object' &&
    theme !== null &&
    customThemeProblem(theme as Record<string, unknown>) === null
  )
}
