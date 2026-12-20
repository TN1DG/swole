import {
  CUSTOM_THEME_ID,
  DEFAULT_THEME_PRESET,
  isCustomTheme,
  THEME_COLOR_KEYS,
  THEME_PRESET_IDS,
  type CustomTheme,
  type ThemeColorKey,
  type ThemeId,
  type ThemePalette,
  type ThemePresetId,
  type ThemeStyle,
} from '../../convex/themePresets'
import { contrastRatio, inkOn, MIN_TEXT_CONTRAST, nudgeUntil, readableOn } from './contrast'

export type ThemeMode = 'light' | 'dark'

/** A complete look: colours plus everything in THEME_STYLE_OPTIONS. */
export type AppTheme = CustomTheme & { id: ThemeId; label: string }
export type ThemePreset = AppTheme & { id: ThemePresetId; note: string }

// Swole's own style, and the base every preset only lists its differences from.
const STANDARD: ThemeStyle = {
  headingFont: 'system',
  bodyFont: 'system',
  corners: 'round',
  lines: 'thin',
  depth: 'glass',
  bars: 'solid',
  backdrop: 'glow',
}

function preset(
  id: ThemePresetId,
  label: string,
  note: string,
  // In THEME_COLOR_KEYS order: bg surface surface2 border text muted accent accentFg
  colors: string,
  style: Partial<ThemeStyle> = {},
): ThemePreset {
  const hex = colors.split(' ')
  const palette = Object.fromEntries(THEME_COLOR_KEYS.map((key, i) => [key, hex[i]])) as ThemePalette
  return { id, label, note, ...palette, ...STANDARD, ...style }
}

// Success, error and PR gold are deliberately absent: they mean something, so a
// theme doesn't choose them. They're only shaded to read on it (statusColors).
const PRESET_LIST: ThemePreset[] = [
  preset('rust', 'Rust', 'The original', '#0a0908 #1e1c19 #292522 #453d35 #f0ebe3 #a89a8c #c1541f #fff7f0'),
  preset('ocean', 'Ocean', 'Steel blue', '#07090d #171b22 #20252e #39424f #e8edf3 #94a2b3 #2274b5 #f4faff'),
  preset('forest', 'Forest', 'Deep green', '#070a07 #181d18 #212721 #3a453a #e9eee7 #97a596 #2f7f45 #f4fff6'),
  preset('teal', 'Teal', 'Sea green', '#060a0a #161d1c #1f2726 #384645 #e7efee #92a6a3 #0f7c74 #f1fffd'),
  preset('violet', 'Violet', 'Quiet purple', '#09080d #1c1a23 #25222e #413c50 #ece9f3 #a29bb3 #7f5ad6 #fbf9ff'),
  preset('rose', 'Rose', 'Warm pink', '#0c0809 #211a1c #2b2326 #4a3b40 #f2e9ec #ad9aa0 #c73a70 #fff8fa'),
  preset('mono', 'Mono', 'Black and white', '#0a0a0a #1c1c1c #262626 #424242 #ededed #a3a3a3 #e5e5e5 #111111'),
  preset('blackout', 'Blackout', 'True black, acid lime', '#000000 #0d0d0d #181818 #363636 #ffffff #a8a8a8 #c8f031 #121600', { backdrop: 'plain' }),
  preset('arcade', 'Arcade', 'Indigo, hot pink', '#12072a #1e0e46 #281555 #513196 #f6edff #bfa8e6 #ff5cc8 #2a0320'),
  preset('dusk', 'Dusk', 'Plum, soft lavender', '#1a1829 #23203a #29263f #4e486e #efecfa #b9b2d6 #cbb8ff #1f1838'),
  preset('midnight', 'Midnight', 'Navy, ice blue', '#080f2b #111b41 #182452 #33458a #eaf0ff #a9b8e0 #8ecbff #06152e'),
  preset('mocha', 'Mocha', 'Chocolate, cream', '#1c120e #2a1d17 #35261e #5c4537 #f7ebdf #c4ab98 #f2c6a0 #2b1a10'),
  preset('frost', 'Frost', 'Slate, mint', '#18202a #202934 #26303d #4a5a6e #f1f5f9 #b4c1cf #a0e8cb #0c2a1f'),
  preset('chalk', 'Chalk', 'White, cobalt', '#f3f5f8 #ffffff #e8ecf2 #c2cad6 #14181f #505a68 #1d4ed8 #ffffff'),
  preset('oat', 'Oat', 'Ink on warm paper', '#f1e8d8 #fbf6ea #e7dcc6 #c9b999 #2b2118 #615340 #1f4e6b #f7fbff'),
  preset('blossom', 'Blossom', 'Soft pink, plum', '#fdeef2 #fffafb #f8dde5 #dfb3c1 #33131f #75465a #8f2488 #ffffff'),
  preset('fight-night', 'Fight Night', 'Old boxing poster', '#160f0c #241813 #33221a #6b4a35 #f6e7cb #c4ad8d #c8321f #fff6e8', {
    headingFont: 'poster', bodyFont: 'clean', corners: 'sharp', lines: 'double', depth: 'flat',
  }),
  preset('plates', 'Plates', 'Loud and chunky', '#f4efe4 #ffffff #ffd43b #111111 #111111 #4a4a4a #1f4fd8 #ffffff', {
    headingFont: 'grotesk', bodyFont: 'grotesk', corners: 'slight', lines: 'bold', depth: 'hard', backdrop: 'plain',
  }),
  preset('logbook', 'Logbook', 'Paper training diary', '#efe6d2 #faf4e6 #f1e7d1 #b9a98c #241f1a #6a5b4b #b3261e #ffffff', {
    headingFont: 'typewriter', bodyFont: 'clean', corners: 'sharp', depth: 'flat', bars: 'striped', backdrop: 'ruled',
  }),
  preset('scoreboard', 'Scoreboard', 'Gym clock glow', '#050805 #0c120d #141d15 #2c4a31 #e8ffe9 #8fb394 #ffb000 #140d00', {
    headingFont: 'terminal', corners: 'slight', depth: 'flat', bars: 'segmented', backdrop: 'plain',
  }),
]

export const THEME_PRESETS = Object.fromEntries(
  PRESET_LIST.map((p) => [p.id, p]),
) as Record<ThemePresetId, ThemePreset>

export function presetFor(id: string | null | undefined): ThemePreset {
  return (id && THEME_PRESETS[id as ThemePresetId]) || THEME_PRESETS[DEFAULT_THEME_PRESET]
}

export function themeMode(theme: Pick<ThemePalette, 'bg'>): ThemeMode {
  return inkOn(theme.bg) === '#ffffff' ? 'dark' : 'light'
}

const LOOK_IDS: readonly ThemePresetId[] = ['fight-night', 'plates', 'logbook', 'scoreboard']

export const THEME_GROUPS: { title: string; ids: readonly ThemePresetId[] }[] = [
  { title: 'Dark', ids: THEME_PRESET_IDS.filter((id) => !LOOK_IDS.includes(id) && themeMode(THEME_PRESETS[id]) === 'dark') },
  { title: 'Light', ids: THEME_PRESET_IDS.filter((id) => !LOOK_IDS.includes(id) && themeMode(THEME_PRESETS[id]) === 'light') },
  { title: 'Whole new looks', ids: LOOK_IDS },
]

/**
 * The same colours, moved only as far as needed for every word to be readable.
 * Custom themes always go through this, so nobody can save themselves an app
 * they can't see well enough to fix.
 */
export function makeReadable(palette: ThemePalette): ThemePalette {
  const ink = inkOn(palette.bg)
  // A card far from the page colour could leave no text colour that works on both.
  const toward = (surface: string) =>
    nudgeUntil(surface, palette.bg, (hex) => contrastRatio(ink, hex) >= MIN_TEXT_CONTRAST)
  const surface = toward(palette.surface)
  const surface2 = toward(palette.surface2)
  const backgrounds = [palette.bg, surface, surface2]
  return {
    ...palette,
    surface,
    surface2,
    text: readableOn(palette.text, ink, backgrounds),
    muted: readableOn(palette.muted, ink, backgrounds),
    // Rust, the default, is 4.34. Not worth "correcting" for anyone starting from it.
    accentFg: readableOn(palette.accentFg, inkOn(palette.accent), [palette.accent], 4.3),
  }
}

/** Which colours makeReadable had to move. */
export function unreadableColors(palette: ThemePalette): ThemeColorKey[] {
  const fixed = makeReadable(palette)
  return THEME_COLOR_KEYS.filter((key) => fixed[key] !== palette[key])
}

export function customToTheme(custom: CustomTheme): AppTheme {
  return { ...custom, ...makeReadable(custom), id: CUSTOM_THEME_ID, label: 'Yours' }
}

/**
 * The theme for a saved id. Falls back to the default for one this build doesn't
 * know, or a custom theme it can't read.
 */
export function themeFor(id: string | null | undefined, custom: unknown): AppTheme {
  return id === CUSTOM_THEME_ID && isCustomTheme(custom) ? customToTheme(custom) : presetFor(id)
}

type Surfaces = Pick<ThemePalette, 'bg' | 'surface' | 'surface2'>

/** A colour shaded just enough to read as words or icons anywhere in the theme. */
export function readableInTheme(color: string, theme: Surfaces): string {
  return readableOn(color, inkOn(theme.bg), [theme.bg, theme.surface, theme.surface2])
}

/** The accent as text. Buttons and fills keep the real accent. */
export function readableAccent(theme: Surfaces & Pick<ThemePalette, 'accent'>): string {
  return readableInTheme(theme.accent, theme)
}
