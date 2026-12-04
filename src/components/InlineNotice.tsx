import type { ReactNode } from 'react'
import { Box, IconButton } from '@mui/material'
import { GlassCard } from './GlassCard'
import { CloseIcon } from './icons'

// Shared shell for a dismissible, single-line notice banner — replaces the
// identical markup previously duplicated between an earlier banner and
// FirstVisitTip. `action` is an optional call-to-action button rendered
// before the dismiss (✕) button.
export function InlineNotice({
  children,
  onDismiss,
  action,
}: {
  children: ReactNode
  onDismiss: () => void
  action?: ReactNode
}) {
  return (
    <GlassCard
      sx={{
        mt: 1,
        mb: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        p: 1.5,
        fontSize: '0.875rem',
        borderColor: 'rgb(var(--color-accent-rgb) / 0.3)',
      }}
    >
      <Box sx={{ flex: 1, color: 'text.secondary' }}>{children}</Box>
      {action}
      <IconButton
        size="small"
        onClick={onDismiss}
        aria-label="Dismiss"
        sx={{ color: 'text.secondary', flexShrink: 0, width: 40, height: 40, my: -0.5, mr: -0.5 }}
      >
        <CloseIcon />
      </IconButton>
    </GlassCard>
  )
}
