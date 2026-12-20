import { v } from 'convex/values'

// The shape of a saved custom theme. Plain strings, so adding an option never
// needs a schema change; customThemeProblem (themePresets.ts) checks the values.
export const customThemeValidator = v.object({
  bg: v.string(),
  surface: v.string(),
  surface2: v.string(),
  border: v.string(),
  text: v.string(),
  muted: v.string(),
  accent: v.string(),
  accentFg: v.string(),
  headingFont: v.string(),
  bodyFont: v.string(),
  corners: v.string(),
  lines: v.string(),
  depth: v.string(),
  bars: v.string(),
  backdrop: v.string(),
})
