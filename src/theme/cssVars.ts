import type { ThemeStyle } from '../../convex/themePresets'
import { hexToRgbChannels } from './contrast'
import { FONTS } from './fonts'
import { readableAccent, readableInTheme, themeMode, type AppTheme } from './presets'
import { fixedTokens } from './tokens'

/** The meaning-bearing colours, shaded only as far as this theme needs. */
export function statusColors(theme: AppTheme) {
  return {
    success: readableInTheme(fixedTokens.success, theme),
    pr: readableInTheme(fixedTokens.pr, theme),
    error: readableInTheme(fixedTokens.error, theme),
  }
}

// `scale` multiplies every corner in the app (see `corner` in tokens.ts), so a
// card stays rounder than the button inside it whatever the setting.
export const CORNERS: Record<ThemeStyle['corners'], { scale: number; pill: string }> = {
  round: { scale: 1, pill: '9999px' },
  extra: { scale: 1.6, pill: '9999px' },
  slight: { scale: 0.4, pill: '6px' },
  sharp: { scale: 0.17, pill: '2px' },
}

function lineVars(theme: AppTheme, light: boolean): Record<string, string> {
  const border = hexToRgbChannels(theme.border)
  switch (theme.lines) {
    case 'bold':
      return { '--card-border': `2px solid ${theme.border}`, '--tile-border': `2px solid ${theme.border}`, '--card-line': theme.border }
    case 'double':
      return { '--card-border': `3px double ${theme.border}`, '--tile-border': `1px solid ${theme.border}`, '--card-line': theme.border }
    default: {
      // Faint lines that show on black vanish on white.
      const card = `rgb(${border} / ${light ? 0.9 : 0.55})`
      return { '--card-border': `1px solid ${card}`, '--tile-border': `1px solid rgb(${border} / ${light ? 0.7 : 0.3})`, '--card-line': card }
    }
  }
}

function depthVars(theme: AppTheme, light: boolean): Record<string, string> {
  if (theme.depth !== 'glass') {
    const hard = theme.depth === 'hard'
    return {
      '--card-bg': theme.surface,
      '--tile-bg': theme.surface2,
      '--card-filter': 'none',
      '--card-shadow': hard ? `4px 4px 0 ${theme.border}` : 'none',
      '--button-shadow': hard ? `3px 3px 0 ${theme.border}` : 'none',
      '--button-shadow-hover': hard ? `4px 4px 0 ${theme.border}` : 'none',
    }
  }
  const accent = hexToRgbChannels(theme.accent)
  return {
    '--card-bg': `rgb(${hexToRgbChannels(theme.surface)} / ${light ? 0.86 : 0.72})`,
    '--tile-bg': `rgb(${hexToRgbChannels(theme.surface2)} / 0.55)`,
    '--card-filter': 'blur(20px) saturate(140%)',
    '--card-shadow': light
      ? '0 8px 24px -14px rgb(0 0 0 / 0.22)'
      : '0 8px 24px -12px rgb(0 0 0 / 0.55), inset 0 1px 0 0 rgb(255 247 240 / 0.05)',
    '--button-shadow': `0 0 0 1px rgb(${accent} / 0.4), 0 4px 20px -4px rgb(${accent} / 0.45)`,
    '--button-shadow-hover': `0 0 0 1px rgb(${accent} / 0.5), 0 4px 24px -4px rgb(${accent} / 0.55)`,
  }
}

// Gaps cut into a bar's fill, in the colour of the track behind it.
function barPattern(bars: ThemeStyle['bars'], track: string, angle: string): string {
  if (bars === 'striped') return `repeating-linear-gradient(45deg, transparent 0 4px, ${track} 4px 6px)`
  if (bars === 'segmented') return `repeating-linear-gradient(${angle}, transparent 0 8px, ${track} 8px 10px)`
  return 'none'
}

function backdropImage(theme: AppTheme, light: boolean): string {
  const accent = hexToRgbChannels(theme.accent)
  const line = `rgb(${hexToRgbChannels(theme.border)} / 0.35)`
  switch (theme.backdrop) {
    case 'plain':
      return 'none'
    case 'ruled':
      return `repeating-linear-gradient(transparent 0 27px, ${line} 27px 28px)`
    case 'grid':
      return `repeating-linear-gradient(transparent 0 27px, ${line} 27px 28px), repeating-linear-gradient(90deg, transparent 0 27px, ${line} 27px 28px)`
    default:
      // Soft accent glow behind everything. Gradients with transparent stops are
      // cheap (no blur filter), and they're what GlassCard's blur has to pick up.
      return [
        `radial-gradient(ellipse 60% 40% at 20% -10%, rgb(${accent} / ${light ? 0.1 : 0.16}), transparent 60%)`,
        `radial-gradient(ellipse 50% 35% at 100% 110%, rgb(${accent} / ${light ? 0.07 : 0.1}), transparent 60%)`,
        'radial-gradient(ellipse 40% 30% at 90% 20%, rgb(217 164 65 / 0.06), transparent 65%)',
      ].join(', ')
  }
}

/**
 * A theme as CSS custom properties. Set on :root for the app (globalStyles.ts),
 * and on a plain box to draw a small sample of some other theme inside it
 * (ThemePreview). Every value is literal, so a nested box never mixes the two.
 */
export function cssVarsFor(theme: AppTheme): Record<string, string> {
  const light = themeMode(theme) === 'light'
  const status = statusColors(theme)
  const corners = CORNERS[theme.corners]
  return {
    '--color-bg': theme.bg,
    '--color-surface': theme.surface,
    '--color-surface-2': theme.surface2,
    '--color-border': theme.border,
    '--color-text': theme.text,
    '--color-muted': theme.muted,
    '--color-accent': theme.accent,
    '--color-accent-text': readableAccent(theme),
    '--color-accent-fg': theme.accentFg,
    '--color-success': status.success,
    '--color-pr': status.pr,
    '--color-error': status.error,
    // The palest streak ring is invisible on white.
    '--color-tier-consistent': light ? '#e06666' : '#FCA5A5',
    // Bare channels, for translucent uses: rgb(var(--color-accent-rgb) / 0.4).
    '--color-surface-rgb': hexToRgbChannels(theme.surface),
    '--color-surface-2-rgb': hexToRgbChannels(theme.surface2),
    '--color-border-rgb': hexToRgbChannels(theme.border),
    '--color-accent-rgb': hexToRgbChannels(theme.accent),
    '--color-success-rgb': hexToRgbChannels(status.success),
    '--color-pr-rgb': hexToRgbChannels(status.pr),
    '--color-error-rgb': hexToRgbChannels(status.error),

    '--font-heading': FONTS[theme.headingFont].family,
    '--font-body': FONTS[theme.bodyFont].family,
    '--corner-scale': String(corners.scale),
    '--corner-pill': corners.pill,
    ...lineVars(theme, light),
    ...depthVars(theme, light),
    '--button-border': theme.lines === 'bold' ? `2px solid ${theme.border}` : '0',
    '--bar-pattern': barPattern(theme.bars, theme.surface2, '90deg'),
    '--bar-pattern-up': barPattern(theme.bars, theme.surface2, '0deg'),
    '--backdrop-image': backdropImage(theme, light),
    '--grain-opacity': theme.backdrop === 'glow' ? '0.05' : '0',
  }
}
