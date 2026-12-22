import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { Box, Button, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import { Avatar } from '../../components/Avatar'
import { GlassCard } from '../../components/GlassCard'

/** Everyone you've blocked, and the way back. Shows nothing if that's nobody. */
export function BlockedPeopleCard() {
  const blocked = useQuery(api.feed.myBlockedUsers)
  const unblock = useMutation(api.feed.unblockUser)
  const [failed, setFailed] = useState(false)

  if (!blocked || blocked.length === 0) return null
  return (
    <GlassCard component="section" aria-label="Blocked people" sx={{ mt: 2 }}>
      <Typography sx={{ fontWeight: 600 }}>Blocked people</Typography>
      <Typography variant="body2" color="text.secondary">
        You can't message each other, and their posts are hidden from you.
      </Typography>
      {blocked.map((person) => (
        <Box key={person.userId} sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Avatar src={person.avatarUrl} name={person.displayName} size={36} />
          <Typography noWrap sx={{ flex: 1, minWidth: 0, fontWeight: 500 }}>
            {person.displayName}
          </Typography>
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            aria-label={`Unblock ${person.displayName}`}
            sx={{ flexShrink: 0 }}
            onClick={() => {
              setFailed(false)
              unblock({ userId: person.userId }).catch(() => setFailed(true))
            }}
          >
            Unblock
          </Button>
        </Box>
      ))}
      {failed && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          Couldn't unblock them. Check your connection and try again.
        </Typography>
      )}
    </GlassCard>
  )
}
