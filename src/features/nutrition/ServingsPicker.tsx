import { Box, Chip, IconButton, Typography } from '@mui/material'
import { LIMITS } from '../../../convex/validation'
import { formatServings } from './servings'

const STEP = 0.5
const QUICK_SERVINGS = [0.5, 1, 1.5, 2]

export function ServingsPicker({
  servings,
  onChange,
}: {
  servings: number
  onChange: (servings: number) => void
}) {
  return (
    <>
      <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <IconButton
          aria-label="Fewer servings"
          disabled={servings <= STEP}
          onClick={() => onChange(Math.max(STEP, servings - STEP))}
          sx={{ border: '1px solid', borderColor: 'divider', width: 44, height: 44 }}
        >
          −
        </IconButton>
        <Box sx={{ textAlign: 'center', minWidth: 80 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }} aria-label="Servings">
            {formatServings(servings)}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {servings === 1 ? 'serving' : 'servings'}
          </Typography>
        </Box>
        <IconButton
          aria-label="More servings"
          disabled={servings >= LIMITS.foodServingsMax}
          onClick={() => onChange(Math.min(LIMITS.foodServingsMax, servings + STEP))}
          sx={{ border: '1px solid', borderColor: 'divider', width: 44, height: 44 }}
        >
          +
        </IconButton>
      </Box>

      <Box sx={{ mt: 1.5, display: 'flex', justifyContent: 'center', gap: 1, flexWrap: 'wrap' }}>
        {QUICK_SERVINGS.map((n) => (
          <Chip
            key={n}
            label={formatServings(n)}
            color={servings === n ? 'primary' : 'default'}
            variant={servings === n ? 'filled' : 'outlined'}
            onClick={() => onChange(n)}
          />
        ))}
      </Box>
    </>
  )
}
