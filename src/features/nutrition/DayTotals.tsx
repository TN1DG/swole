import { Box, Link, Typography } from '@mui/material'
import { GlassTile } from '../../components/GlassTile'
import { corner } from '../../theme/tokens'

type Macros = { proteinG: number; carbsG: number; fatG: number; fiberG: number }

const MACROS = [
  ['Protein', 'proteinG'],
  ['Carbs', 'carbsG'],
  ['Fat', 'fatG'],
  ['Fiber', 'fiberG'],
] as const

/**
 * A day against its targets. Leads with what's left, the number you decide your
 * next meal by. Going over is stated plainly, in the same colour as everything
 * else: warnings here make people feel bad and stop logging.
 */
export function DayTotals({
  isToday,
  totals,
  targetCalories,
  targets,
  isCustom,
  onEdit,
}: {
  isToday: boolean
  totals: Macros & { calories: number }
  targetCalories: number
  targets: Macros
  isCustom: boolean
  onEdit: () => void
}) {
  const eaten = Math.round(totals.calories)
  const left = Math.round(targetCalories) - eaten
  return (
    <GlassTile sx={{ mt: 1.5, p: 1.5 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          columnGap: 1,
          whiteSpace: 'nowrap',
        }}
      >
        <Typography variant="h5" component="p" sx={{ fontWeight: 'bold', fontVariantNumeric: 'tabular-nums' }}>
          {isToday ? Math.abs(left) : eaten}{' '}
          <Typography component="span" variant="body2" color="text.secondary">
            kcal {!isToday ? 'eaten' : left >= 0 ? 'left' : 'over'}
          </Typography>
        </Typography>
        <Typography
          component="div"
          variant="body2"
          color="text.secondary"
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          <span>{`${eaten} / ${Math.round(targetCalories)} kcal`}</span>
          {' · '}
          <Link component="button" type="button" variant="body2" onClick={onEdit}>
            Edit
          </Link>
        </Typography>
      </Box>
      <Bar consumed={totals.calories} target={targetCalories} height={8} />
      {isCustom && (
        <Typography variant="caption" color="text.secondary">
          Custom target
        </Typography>
      )}
      <Box sx={{ mt: 1.5, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 2, rowGap: 1.25 }}>
        {MACROS.map(([label, key]) => (
          <Box key={key}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 0.5 }}>
              <Typography variant="caption" color="text.secondary">
                {label}
              </Typography>
              <Typography
                variant="caption"
                sx={{ fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
              >
                {`${Math.round(totals[key])} / ${Math.round(targets[key])} g`}
              </Typography>
            </Box>
            <Bar consumed={totals[key]} target={targets[key]} height={5} />
          </Box>
        ))}
      </Box>
    </GlassTile>
  )
}

function Bar({ consumed, target, height }: { consumed: number; target: number; height: number }) {
  const pct = target > 0 ? Math.min(100, (consumed / target) * 100) : 0
  return (
    <Box sx={{ mt: 0.5, height, borderRadius: corner(4), bgcolor: 'surface2.main', overflow: 'hidden' }}>
      <Box sx={{ height: '100%', width: `${pct}%`, bgcolor: 'primary.main', backgroundImage: 'var(--bar-pattern)', borderRadius: corner(4) }} />
    </Box>
  )
}
