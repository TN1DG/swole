import { THEME_PRESETS } from './presets'

// Colours that mean something, so no theme chooses them. Each theme does shade
// them as far as it needs to keep them readable: see statusColors in cssVars.ts.
export const fixedTokens = {
  success: '#7a9a52',
  pr: '#d9a441',
  // No design token existed for this before — error states used Tailwind's
  // ad hoc `red-400`. Same hex, now a real named token.
  error: '#f87171',
} as const

// Swole's own colours, whatever theme the viewer picked. For things that carry
// the brand rather than the user's preference: exported share cards, which
// other people see, and the coin.
export const brandTokens = { ...THEME_PRESETS.rust, ...fixedTokens } as const

// The app's colours for everything else. These are references to the CSS
// variables src/theme/globalStyles.ts publishes for the active preset, so a
// component using them follows the user's theme without knowing it has one, and
// hand-rolled SVG and the PNG-export pipeline can read them with no React
// context. The MUI palette needs real hex values to derive its shades, so it's
// built from the preset itself (src/theme/index.ts).
//
// For a translucent one-off, use the channel variables directly:
// `rgb(var(--color-accent-rgb) / 0.4)`.
export const tokens = {
  bg: 'var(--color-bg)',
  surface: 'var(--color-surface)',
  surface2: 'var(--color-surface-2)',
  border: 'var(--color-border)',
  text: 'var(--color-text)',
  muted: 'var(--color-muted)',
  accent: 'var(--color-accent)',
  accentFg: 'var(--color-accent-fg)',
  success: 'var(--color-success)',
  pr: 'var(--color-pr)',
  error: 'var(--color-error)',

  // GlassCard/GlassTile and anything else that should look like them. Translucent
  // or solid, depending on the theme's depth.
  surfaceGlass: 'var(--card-bg)',
  surface2Glass: 'var(--tile-bg)',
  borderGlass: 'var(--card-line)',
  cardBorder: 'var(--card-border)',
  tileBorder: 'var(--tile-border)',
  /** Fully rounded ends, or not, if the theme's corners are square. */
  pill: 'var(--corner-pill)',
} as const

/**
 * A corner radius that follows the theme: `corner(12)` is 12px in the standard
 * look. Use it instead of a literal for anything that isn't a circle.
 */
export const corner = (px: number) => `calc(${px}px * var(--corner-scale))`
