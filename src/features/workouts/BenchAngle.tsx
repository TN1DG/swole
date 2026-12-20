import { useState } from 'react'
import { Box, ButtonBase, TextField, Typography } from '@mui/material'
import { LIMITS } from '../../../convex/validation'
import { corner } from '../../theme/tokens'

const PRESETS = [15, 30, 45, 60]

/** Common bench angles, or type your own. Tapping the chosen one clears it. */
export function BenchAngle({
  name,
  angle,
  onChange,
}: {
  name: string
  angle: number | undefined
  onChange: (angle: number | null) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft === null) return
    setDraft(null)
    if (!draft.trim()) return onChange(null)
    const typed = Number(draft)
    if (Number.isFinite(typed)) onChange(Math.min(LIMITS.benchAngle, Math.max(0, Math.round(typed))))
  }

  return (
    <Box role="group" aria-label={`Bench angle for ${name}`} sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0, mr: 0.5, fontWeight: 600 }}>
        Bench
      </Typography>
      {PRESETS.map((preset) => (
        <ButtonBase
          key={preset}
          aria-pressed={angle === preset}
          onClick={() => onChange(angle === preset ? null : preset)}
          sx={{
            flex: 1,
            minWidth: 0,
            minHeight: 36,
            borderRadius: corner(8),
            fontSize: '0.8125rem',
            fontWeight: 600,
            bgcolor: angle === preset ? 'primary.main' : 'surface2.main',
            color: angle === preset ? 'primary.contrastText' : 'text.secondary',
          }}
        >
          {preset}°
        </ButtonBase>
      ))}
      <TextField
        size="small"
        value={draft ?? (angle === undefined || PRESETS.includes(angle) ? '' : String(angle))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        placeholder="Other"
        sx={{ width: 68, flexShrink: 0, '& .MuiInputBase-input': { px: 0.75, py: 1, textAlign: 'center', fontSize: '0.8125rem' } }}
        slotProps={{
          htmlInput: {
            inputMode: 'numeric',
            enterKeyHint: 'done',
            'aria-label': 'Bench angle in degrees',
            onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            },
          },
        }}
      />
    </Box>
  )
}
