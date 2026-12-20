import { Box, ButtonBase, Typography } from '@mui/material'
import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../../convex/_generated/api'
import { dayLabel } from './days'
import { corner } from '../../theme/tokens'

type Week = FunctionReturnType<typeof api.nutrition.getWeek>

/**
 * The last seven days against the target, and the way to open one. A blank day
 * is an empty bar, never "0 kcal", and is left out of the average. Going over
 * looks no different from reaching the target.
 */
export function WeekStrip({
  days,
  week,
  target,
  selected,
  onSelect,
}: {
  days: number[]
  week: Week | undefined
  target: number
  selected: number
  onSelect: (dayStart: number) => void
}) {
  const today = days[days.length - 1]!
  const logged = (week ?? []).filter((d) => d.logged)
  // Today isn't over yet, so it would drag the average down.
  const finished = logged.filter((d) => d.start !== today)
  const average = finished.reduce((sum, d) => sum + d.calories, 0) / finished.length

  return (
    <Box sx={{ mt: 2 }}>
      <Box
        role="group"
        aria-label="Last 7 days"
        sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }}
      >
        {days.map((start) => {
          const day = week?.find((d) => d.start === start)
          const isSelected = start === selected
          const pct =
            day?.logged && target > 0 ? Math.min(100, Math.max(6, (day.calories / target) * 100)) : 0
          const eaten = day?.logged ? `${Math.round(day.calories)} kcal` : 'nothing logged'
          return (
            <ButtonBase
              key={start}
              aria-pressed={isSelected}
              aria-label={`${dayLabel(start, today)}, ${eaten}`}
              onClick={() => onSelect(start)}
              sx={{
                flexDirection: 'column',
                gap: 0.5,
                py: 0.75,
                borderRadius: corner(10),
                bgcolor: isSelected ? 'surface2.main' : 'transparent',
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  fontWeight: isSelected ? 700 : 500,
                  color: isSelected ? 'text.primary' : 'text.secondary',
                }}
              >
                {new Date(start).toLocaleDateString([], { weekday: 'short' })}
              </Typography>
              <Box
                sx={{
                  width: 10,
                  height: 32,
                  borderRadius: corner(5),
                  bgcolor: isSelected ? 'divider' : 'surface2.main',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'flex-end',
                }}
              >
                <Box sx={{ width: '100%', height: `${pct}%`, bgcolor: 'primary.main', backgroundImage: 'var(--bar-pattern-up)', borderRadius: corner(5) }} />
              </Box>
            </ButtonBase>
          )
        })}
      </Box>
      {logged.length > 0 && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 0.5, textAlign: 'center' }}
        >
          Logged {logged.length} of the last 7 days
          {finished.length > 0 && ` · average ${Math.round(average)} kcal`}
        </Typography>
      )}
    </Box>
  )
}
