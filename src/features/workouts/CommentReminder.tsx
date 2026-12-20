import { Box, Typography } from '@mui/material'
import { ChatIcon } from '../../components/icons'
import { formatWorkoutDate } from '../../lib/dates'
import { corner } from '../../theme/tokens'

/** Your own comment from the last time you did this exercise, word for word. */
export function CommentReminder({ name, text, startedAt }: { name: string; text: string; startedAt: number }) {
  return (
    <Box
      role="note"
      aria-label={`Your last comment on ${name}`}
      sx={{
        mt: 1,
        px: 1.25,
        py: 1,
        borderRadius: corner(8),
        borderLeft: '3px solid',
        borderColor: 'primary.main',
        bgcolor: 'surface2.main',
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        <ChatIcon /> Last time you said · {formatWorkoutDate(startedAt)}
      </Typography>
      <Typography variant="body2" sx={{ mt: 0.25, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>
        “{text}”
      </Typography>
    </Box>
  )
}
