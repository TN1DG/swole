import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, usePaginatedQuery } from 'convex/react'
import { Box, Button, ButtonBase, IconButton, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { GlassTile } from '../../components/GlassTile'
import { LoadingRows } from '../../components/LoadingRows'
import { BackIcon, ClipboardIcon, CloseIcon } from '../../components/icons'
import { formatWorkoutDate } from '../../lib/dates'
import { CommentField } from '../workouts/ExerciseComment'

/** Every comment you've left on an exercise, newest first. Only ever your own. */
export function JournalPage() {
  const { results, status, loadMore } = usePaginatedQuery(api.journal.listMine, {}, { initialNumItems: 30 })
  const remove = useMutation(api.journal.remove)
  const update = useMutation(api.journal.update)
  const [deleting, setDeleting] = useState<Id<'journalEntries'> | null>(null)
  const [editing, setEditing] = useState<Id<'journalEntries'> | null>(null)
  const [failed, setFailed] = useState<'save' | 'delete' | null>(null)

  // Comments arrive in the order written, so a workout's sit together.
  const groups: (typeof results)[] = []
  for (const entry of results) {
    const current = groups[groups.length - 1]
    if (current?.[0]?.workoutId === entry.workoutId) current.push(entry)
    else groups.push([entry])
  }

  return (
    <Box>
      <Typography component={Link} to="/profile" variant="body2" color="text.secondary" sx={{ textDecoration: 'none' }}>
        <BackIcon /> Profile
      </Typography>
      <Typography variant="h4" sx={{ mt: 1, fontWeight: 'bold' }}>
        Workout Journal
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        What you wrote about each exercise. Only you can see this.
      </Typography>
      {failed && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          Couldn't {failed} that. Check your connection and try again.
        </Typography>
      )}

      {status === 'LoadingFirstPage' ? (
        <LoadingRows height={96} />
      ) : results.length === 0 ? (
        <Box sx={{ mt: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, textAlign: 'center' }}>
          <ClipboardIcon size={32} />
          <Typography color="text.secondary">
            Nothing here yet. Tap Comment on an exercise during a workout to start your journal.
          </Typography>
        </Box>
      ) : (
        <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {groups.map((entries) => {
            const first = entries[0]!
            return (
              <GlassTile key={first._id} component="section" sx={{ p: 1.5 }}>
                <Typography
                  component={Link}
                  to={first.inProgress ? '/' : `/history/${first.workoutId}`}
                  sx={{ display: 'block', fontWeight: 600, color: 'primary.light', textDecoration: 'none' }}
                >
                  {first.workoutName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatWorkoutDate(first.startedAt)}
                </Typography>
                {entries.map((entry) => (
                  <Box key={entry._id} sx={{ mt: 1, display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {entry.exerciseName}
                      </Typography>
                      {editing === entry._id ? (
                        <CommentField
                          name={entry.exerciseName}
                          text={entry.text}
                          autoFocus
                          onSave={(text) => update({ entryId: entry._id, text })}
                          onSaveError={() => setFailed('save')}
                          onDone={() => setEditing(null)}
                        />
                      ) : (
                        <ButtonBase
                          aria-label={`Edit your comment on ${entry.exerciseName}`}
                          onClick={() => {
                            setFailed(null)
                            setEditing(entry._id)
                          }}
                          sx={{ width: '100%', minHeight: 36, justifyContent: 'flex-start', textAlign: 'left' }}
                        >
                          <Typography
                            component="span"
                            variant="body2"
                            color="text.secondary"
                            sx={{ minWidth: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}
                          >
                            {entry.text}
                          </Typography>
                        </ButtonBase>
                      )}
                    </Box>
                    <IconButton
                      size="small"
                      aria-label={`Delete comment on ${entry.exerciseName}`}
                      sx={{ color: 'text.secondary', width: 40, height: 40 }}
                      onClick={() => setDeleting(entry._id)}
                    >
                      <CloseIcon />
                    </IconButton>
                  </Box>
                ))}
              </GlassTile>
            )
          })}
          {status !== 'Exhausted' && (
            <Button variant="outlined" color="inherit" disabled={status === 'LoadingMore'} onClick={() => loadMore(30)}>
              {status === 'LoadingMore' ? 'Loading…' : 'Load more'}
            </Button>
          )}
        </Box>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this comment?"
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (!deleting) return
          setFailed(null)
          remove({ entryId: deleting }).catch(() => setFailed('delete'))
        }}
      />
    </Box>
  )
}
