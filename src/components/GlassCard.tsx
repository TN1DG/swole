import { Paper, type PaperProps } from '@mui/material'
import { corner, tokens } from '../theme/tokens'

// Tier A: a floating panel — modals, once-per-screen cards. Blurred, so
// reserve this for elements that never repeat many times on one screen
// (backdrop-filter is real compositing cost, stacking it across a dozen
// list rows is the kind of thing that janks on an older phone mid-workout).
// Replaces the old `glass-card` Tailwind utility.
export function GlassCard({ sx, ...props }: PaperProps) {
  return (
    <Paper
      elevation={0}
      sx={{
        backgroundColor: tokens.surfaceGlass,
        backdropFilter: 'var(--card-filter)',
        WebkitBackdropFilter: 'var(--card-filter)',
        border: tokens.cardBorder,
        boxShadow: 'var(--card-shadow)',
        borderRadius: corner(16),
        p: 2,
        ...sx,
      }}
      {...props}
    />
  )
}
