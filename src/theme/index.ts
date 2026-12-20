import { createTheme, type Theme } from '@mui/material/styles'
import { inkOn } from './contrast'
import { CORNERS, statusColors } from './cssVars'
import { FONTS } from './fonts'
import { readableAccent, themeMode, type AppTheme } from './presets'

// Two palette slots the default MUI palette has no home for: the secondary
// "surface2" tile background, and the brass "PR gold" accent used for
// personal-record highlights.
declare module '@mui/material/styles' {
  interface Palette {
    surface2: Palette['primary']
    pr: Palette['primary']
  }
  interface PaletteOptions {
    surface2?: PaletteOptions['primary']
    pr?: PaletteOptions['primary']
  }
}

// "text.secondary" -> theme.palette.text.secondary. Nothing for plain names,
// which MUI handles itself.
function pathColor(theme: Theme, color: unknown): string | undefined {
  if (typeof color !== 'string') return undefined
  const [group, shade, ...rest] = color.split('.')
  if (!group || !shade || rest.length > 0) return undefined
  const palette = theme.palette as unknown as Record<string, Record<string, unknown> | undefined>
  // Accent-coloured words use the readable shade, not the fill colour.
  const value = palette[group]?.[group === 'primary' && shade === 'main' ? 'light' : shade]
  return typeof value === 'string' ? value : undefined
}

// Explicit, so words and ticks on a status colour always read on it.
const fill = (main: string) => ({ main, contrastText: inkOn(main) })

const HEADINGS = { h1: 6, h2: 3.75, h3: 3, h4: 2.125, h5: 1.5, h6: 1.25 } // MUI's own sizes, rem

function headingStyles(theme: AppTheme) {
  const font = FONTS[theme.headingFont]
  if (theme.headingFont === 'system') return {}
  return Object.fromEntries(
    Object.entries(HEADINGS).map(([variant, rem]) => [
      variant,
      {
        fontFamily: font.family,
        fontSize: `${rem * font.scale}rem`,
        ...(font.weight && { fontWeight: font.weight }),
        // Some of these come in one weight; a faked bold smears them.
        fontSynthesisWeight: 'none',
      },
    ]),
  )
}

export const buildTheme = (theme: AppTheme) => {
  const status = statusColors(theme)
  return createTheme({
    palette: {
      mode: themeMode(theme),
      background: { default: theme.bg, paper: theme.surface },
      text: { primary: theme.text, secondary: theme.muted },
      // `light` is the accent as text: see readableAccent.
      primary: { main: theme.accent, light: readableAccent(theme), contrastText: theme.accentFg },
      success: fill(status.success),
      error: fill(status.error),
      divider: theme.border,
      surface2: { main: theme.surface2 },
      pr: { main: status.pr },
    },
    typography: {
      fontFamily: FONTS[theme.bodyFont].family,
      ...headingStyles(theme),
      // Matches the old `label-micro` utility (uppercase section/stat-tile
      // captions) — callers use `variant="overline" color="text.secondary"`.
      overline: {
        fontSize: '0.6875rem',
        fontWeight: 600,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        lineHeight: 1.4,
      },
    },
    shape: {
      borderRadius: 12 * CORNERS[theme.corners].scale, // 12 matches Tailwind's rounded-xl (0.75rem), the app's most common radius
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          // Prevents iOS Safari from zooming on input focus in the installed
          // PWA — must stay >= 16px regardless of MUI's own field sizing.
          'input, select, textarea, button': { fontSize: '16px' },
        },
      },
      MuiButtonBase: {
        // Buttons don't inherit the page's font by themselves; WebKit shows serif.
        styleOverrides: { root: { fontFamily: 'inherit' } },
      },
      MuiTypography: {
        // h4 is how every page titles itself, so it's the page's one h1.
        defaultProps: { variantMapping: { h4: 'h1', h5: 'h2', h6: 'h3' } },
        styleOverrides: {
          // MUI 9 no longer understands palette paths as a `color` (only names
          // like "textSecondary") and silently ignores them, which left muted
          // text white and links browser-blue across the app.
          root: ({ ownerState, theme }) => {
            const color = pathColor(theme, ownerState.color)
            return color ? { color } : {}
          },
        },
      },
      MuiLink: {
        styleOverrides: {
          // Accent-coloured words get the readable shade here too.
          root: ({ ownerState, theme }) =>
            ownerState.color === 'primary' || ownerState.color === 'primary.main'
              ? { color: theme.palette.primary.light }
              : {},
        },
      },
      MuiChip: {
        styleOverrides: { root: { borderRadius: 'var(--corner-pill)' } },
      },
      MuiPaper: {
        styleOverrides: {
          // MUI's dark mode adds a lightening overlay by elevation by default
          // to fake depth; the app's own glass/tile system already handles
          // depth, so keep Paper flat and let GlassCard/GlassTile set their
          // own backgrounds explicitly.
          root: { backgroundImage: 'none' },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          // MUI v9 dropped the old combined classKeys (containedPrimary etc.)
          // in favor of composable slots — check ownerState instead.
          root: ({ ownerState, theme }) => ({
            textTransform: 'none',
            fontWeight: 600,
            // Accent-coloured words, not fills, get the readable shade.
            ...((ownerState.variant === 'text' || ownerState.variant === 'outlined') &&
              ownerState.color === 'primary' && { color: theme.palette.primary.light }),
            // A thumb's worth, whatever the label's size.
            ...(ownerState.size === 'small' && { minHeight: 40 }),
            // Replaces the old `btn-glow` utility — every contained/primary
            // button gets the theme's glow (or hard shadow) automatically instead of needing the
            // class added by hand at each call site.
            ...(ownerState.variant === 'contained' &&
              ownerState.color === 'primary' && {
                border: 'var(--button-border)',
                boxShadow: 'var(--button-shadow)',
                '&:hover': { boxShadow: 'var(--button-shadow-hover)' },
              }),
          }),
        },
      },
    },
  })
}
