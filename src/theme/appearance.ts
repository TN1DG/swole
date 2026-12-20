import {
  CUSTOM_THEME_ID,
  DEFAULT_THEME_PRESET,
  isCustomTheme,
  isThemePresetId,
  type CustomTheme,
  type ThemeId,
} from '../../convex/themePresets'
import { themeFor, themeMode, type AppTheme, type ThemeMode } from './presets'

/** What a user has chosen, as opposed to the one theme showing right now. */
export type Appearance = {
  theme: ThemeId
  /** Non-null while following the phone: the theme for its other setting. */
  other: ThemeId | null
  /** Their own theme, kept even while a preset is in use. */
  custom: CustomTheme | null
}

export const DEFAULT_APPEARANCE: Appearance = { theme: DEFAULT_THEME_PRESET, other: null, custom: null }

const DEFAULT_FOR_MODE = { dark: DEFAULT_THEME_PRESET, light: 'chalk' } as const

/** Anything saved, from any version of the app, made safe to use. */
export function readAppearance(saved: {
  theme?: unknown
  other?: unknown
  custom?: unknown
}): Appearance {
  const custom = isCustomTheme(saved.custom) ? saved.custom : null
  const known = (id: unknown): ThemeId | null =>
    typeof id === 'string' && (isThemePresetId(id) || (id === CUSTOM_THEME_ID && custom !== null))
      ? (id as ThemeId)
      : null
  const theme = known(saved.theme) ?? DEFAULT_THEME_PRESET
  const other = known(saved.other)
  return { theme, other: other === theme ? null : other, custom }
}

const modeOf = (id: ThemeId, custom: CustomTheme | null) => themeMode(themeFor(id, custom))

/** The theme to show, given the phone's own setting. */
export function activeTheme(appearance: Appearance, phone: ThemeMode): AppTheme {
  const { theme, other, custom } = appearance
  const useOther =
    other !== null && modeOf(theme, custom) !== phone && modeOf(other, custom) === phone
  return themeFor(useOther ? other : theme, custom)
}

/**
 * Picking a theme. While following the phone, a light theme replaces the light one
 * and a dark theme the dark one, so there's always one of each.
 */
export function pickTheme(appearance: Appearance, id: ThemeId): Appearance {
  if (appearance.other === null) return { ...appearance, theme: id }
  const { theme, other, custom } = appearance
  const mode = modeOf(id, custom)
  const partner = [theme, other].find((t) => t !== id && modeOf(t, custom) !== mode)
  return { ...appearance, theme: id, other: partner ?? DEFAULT_FOR_MODE[mode === 'dark' ? 'light' : 'dark'] }
}

/** Turning "match my phone" on or off, without changing the look on screen if it needn't. */
export function setFollowPhone(appearance: Appearance, on: boolean, phone: ThemeMode): Appearance {
  if (!on) return { ...appearance, theme: activeTheme(appearance, phone).id, other: null }
  const mode = modeOf(appearance.theme, appearance.custom)
  return { ...appearance, other: DEFAULT_FOR_MODE[mode === 'dark' ? 'light' : 'dark'] }
}
