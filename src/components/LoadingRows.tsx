import { Box, Skeleton } from '@mui/material'
import { corner } from '../theme/tokens'

/** Placeholder shaped like the list it stands in for, so nothing jumps. */
export function LoadingRows({ rows = 4, height = 72 }: { rows?: number; height?: number }) {
  return (
    <Box role="status" aria-label="Loading" sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton
          key={i}
          variant="rounded"
          height={height}
          sx={{
            borderRadius: corner(12),
            bgcolor: 'surface2.main',
            opacity: 1 - i * 0.18,
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        />
      ))}
    </Box>
  )
}

/** A whole page that isn't here yet: its title, then rows. */
export function LoadingPage() {
  return (
    <Box>
      <Skeleton variant="rounded" width={160} height={36} sx={{ borderRadius: corner(8), bgcolor: 'surface2.main' }} />
      <LoadingRows height={88} />
    </Box>
  )
}
