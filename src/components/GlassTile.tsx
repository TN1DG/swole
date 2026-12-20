import { Paper, type PaperProps } from '@mui/material'
import { corner, tokens } from '../theme/tokens'

// Tier B: a repeated list row or nested tile. Tinted like glass but never
// blurred, so it stays cheap no matter how many stack on one screen.
// Replaces the old `glass-tile` Tailwind utility.
export function GlassTile({ sx, ...props }: PaperProps) {
  return (
    <Paper
      elevation={0}
      sx={{
        backgroundColor: tokens.surface2Glass,
        // Fainter than a card's, in the standard look.
        border: tokens.tileBorder,
        borderRadius: corner(12),
        ...sx,
      }}
      {...props}
    />
  )
}
