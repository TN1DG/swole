import type { CSSProperties } from 'react'
import { Box } from '@mui/material'
import { CheckIcon } from '../../components/icons'
import { cssVarsFor } from '../../theme/cssVars'
import { FONTS } from '../../theme/fonts'
import type { AppTheme } from '../../theme/presets'
import { corner, tokens } from '../../theme/tokens'

const cardSx = {
  bgcolor: tokens.surfaceGlass,
  border: tokens.cardBorder,
  boxShadow: 'var(--card-shadow)',
} as const

const backdropSx = {
  bgcolor: tokens.bg,
  color: tokens.text,
  backgroundImage: 'var(--backdrop-image)',
  fontFamily: 'var(--font-body)',
  overflow: 'hidden',
} as const

function heading(theme: AppTheme, rem: number) {
  const font = FONTS[theme.headingFont]
  return {
    fontFamily: 'var(--font-heading)',
    fontSize: `${rem * font.scale}rem`,
    fontWeight: font.weight ?? 700,
    fontSynthesisWeight: 'none',
    lineHeight: 1.2,
  }
}

function SampleBar({ percent, height }: { percent: number; height: number }) {
  return (
    <Box sx={{ height, borderRadius: corner(4), bgcolor: tokens.surface2, overflow: 'hidden' }}>
      <Box sx={{ width: `${percent}%`, height: '100%', bgcolor: tokens.accent, backgroundImage: 'var(--bar-pattern)' }} />
    </Box>
  )
}

/** A thumbnail of a theme, for the gallery. */
export function ThemeThumbnail({ theme }: { theme: AppTheme }) {
  return (
    <Box
      aria-hidden
      style={cssVarsFor(theme) as CSSProperties}
      sx={{ ...backdropSx, width: '100%', height: 84, p: 1, textAlign: 'left' }}
    >
      <Box sx={heading(theme, 1)}>Aa</Box>
      <Box sx={{ ...cardSx, mt: 0.5, p: 0.75, borderRadius: corner(8), display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <Box sx={{ flex: 1 }}>
          <SampleBar percent={65} height={6} />
        </Box>
        <Box sx={{ width: 22, height: 14, borderRadius: corner(5), bgcolor: tokens.accent }} />
      </Box>
    </Box>
  )
}

/** A piece of the app drawn in a theme, big enough to judge it by. */
export function ThemePreview({ theme }: { theme: AppTheme }) {
  return (
    <Box
      role="img"
      aria-label="Preview of your theme"
      style={cssVarsFor(theme) as CSSProperties}
      sx={{ ...backdropSx, p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: '16px', fontSize: '0.875rem' }}
    >
      <Box sx={{ ...cardSx, p: 1.25, borderRadius: corner(16) }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1 }}>
          <Box sx={heading(theme, 1.25)}>Bench Press</Box>
          <Box sx={{ color: tokens.muted, fontSize: '0.8125rem' }}>Best 100 kg</Box>
        </Box>
        <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: '1fr 1fr 2.5rem', gap: 0.75, textAlign: 'center', fontWeight: 600 }}>
          {['95 kg', '8 reps'].map((label) => (
            <Box key={label} sx={{ bgcolor: tokens.surface2Glass, border: tokens.tileBorder, borderRadius: corner(8), py: 0.5 }}>
              {label}
            </Box>
          ))}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: tokens.success }}>
            <CheckIcon />
          </Box>
        </Box>
        <Box sx={{ mt: 1.25 }}>
          <SampleBar percent={62} height={8} />
        </Box>
      </Box>
      <Box sx={{ mt: 1.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ color: 'var(--color-accent-text)', fontWeight: 600 }}>See all</Box>
        <Box
          sx={{
            px: 2,
            py: 0.75,
            borderRadius: corner(12),
            bgcolor: tokens.accent,
            color: tokens.accentFg,
            border: 'var(--button-border)',
            boxShadow: 'var(--button-shadow)',
            fontWeight: 600,
          }}
        >
          Finish workout
        </Box>
      </Box>
    </Box>
  )
}
