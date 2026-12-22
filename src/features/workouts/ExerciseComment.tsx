import { useEffect, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { TextField } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { LIMITS } from '../../../convex/validation'

/** An exercise's private comment, saved when you leave the field. */
export function ExerciseComment({
  workoutExerciseId,
  ...props
}: Omit<FieldProps, 'onSave'> & { workoutExerciseId: Id<'workoutExercises'> }) {
  const save = useMutation(api.journal.save)
  return <CommentField {...props} onSave={(text) => save({ workoutExerciseId, text })} />
}

type FieldProps = {
  name: string
  text: string
  autoFocus?: boolean
  onSave: (text: string) => Promise<unknown>
  onSaveError: () => void
  /** Called once you leave the field. */
  onDone?: () => void
}

export function CommentField({ name, text, autoFocus = false, onSave, onSaveError, onDone }: FieldProps) {
  const [draft, setDraft] = useState(text)
  // What the server has or is being sent, so nothing is saved twice.
  const saved = useRef(text)
  const latest = useRef(() => {})

  function commit() {
    const next = draft.trim()
    if (next === saved.current) return
    const previous = saved.current
    saved.current = next
    onSave(next).catch(() => {
      saved.current = previous
      onSaveError()
    })
  }
  useEffect(() => {
    latest.current = commit
  })
  // Leaving the screen unmounts the field without a blur.
  useEffect(() => () => latest.current(), [])

  return (
    <TextField
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        commit()
        onDone?.()
      }}
      autoFocus={autoFocus}
      multiline
      maxRows={5}
      fullWidth
      size="small"
      placeholder="How did it feel? Anything to try next time?"
      helperText="Only you can see this. You'll be reminded next time you do this exercise."
      sx={{ mt: 1 }}
      slotProps={{ htmlInput: { 'aria-label': `Comment on ${name}`, maxLength: LIMITS.noteLength } }}
    />
  )
}
