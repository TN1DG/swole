import { useEffect, useState } from 'react'
import { Typography } from '@mui/material'
import { formatDuration } from '../../../convex/fitness'
import { GlassTile } from '../../components/GlassTile'
import { GymIcon } from '../../components/icons'

// Past this, they almost certainly forgot to tap Finish.
const STALE_MS = 4 * 60 * 60 * 1000

/** Where a "so-and-so is in the gym" notification lands. */
export function TrainingNow({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  if (now - since > STALE_MS) return null
  return (
    <GlassTile sx={{ mt: 2, px: 1.5, py: 1.25 }}>
      <Typography sx={{ fontWeight: 600 }}><GymIcon color="var(--color-accent)" /> In the gym now</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        Training for {formatDuration(Math.max(0, now - since))}
      </Typography>
    </GlassTile>
  )
}
