import { useEffect, useState } from 'react'
import { useConvexConnectionState } from 'convex/react'
import { Box, Button, Typography } from '@mui/material'
import { updateServiceWorker } from '../lib/serviceWorker'
import { corner } from '../theme/tokens'

// Long enough that a normal reconnect (unlocking the phone, a lift) says nothing.
const PATIENCE_MS = 8000

/**
 * Says so when the backend can't be reached, instead of leaving "Loading…" or
 * "One sec…" on screen forever. Over every screen, sign-in included.
 */
export function ConnectionNotice() {
  const { isWebSocketConnected } = useConvexConnectionState()
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (isWebSocketConnected) {
      setLate(false)
      return
    }
    const id = setTimeout(() => setLate(true), PATIENCE_MS)
    return () => clearTimeout(id)
  }, [isWebSocketConnected])

  if (!late) return null
  return (
    <Box
      role="status"
      sx={{
        position: 'fixed',
        top: 'calc(var(--app-offset-top, 0px) + max(0.5rem, env(safe-area-inset-top)))',
        left: 12,
        right: 12,
        mx: 'auto',
        maxWidth: '30rem',
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        p: 1.5,
        borderRadius: corner(12),
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        boxShadow: 6,
      }}
    >
      <Typography variant="body2" sx={{ flex: 1 }}>
        Can't reach Swole. Check your connection. We'll keep trying.
      </Typography>
      <Button
        size="small"
        variant="contained"
        sx={{ flexShrink: 0 }}
        // A newer version first, in case this one is calling a server that's gone.
        onClick={() => void updateServiceWorker().then(() => window.location.reload())}
      >
        Reload
      </Button>
    </Box>
  )
}
