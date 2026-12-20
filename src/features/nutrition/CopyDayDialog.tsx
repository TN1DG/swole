import { useState } from 'react'
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Typography,
} from '@mui/material'
import type { Id } from '../../../convex/_generated/dataModel'
import { errorMessage } from '../../lib/errors'
import type { FoodEntry } from './EditEntryDialog'
import { entryName } from './servings'

const foodKey = (e: FoodEntry) => e.foodId ?? e.description?.toLowerCase()

/** Picks which of an earlier day's entries to log again. */
export function CopyDayDialog({
  title,
  entries,
  alreadyLogged,
  onCopy,
  onClose,
}: {
  title: string
  entries: FoodEntry[]
  /** The day being copied to. Anything it already has starts unticked. */
  alreadyLogged: FoodEntry[]
  onCopy: (entries: FoodEntry[]) => Promise<void>
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<Set<Id<'foodLogs'>>>(() => {
    const have = new Set(alreadyLogged.map(foodKey))
    return new Set(
      entries.filter((e) => foodKey(e) === undefined || !have.has(foodKey(e))).map((e) => e._id),
    )
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const picked = entries.filter((e) => chosen.has(e._id))

  function toggle(id: Id<'foodLogs'>) {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }

  async function copy() {
    setSaving(true)
    setError(null)
    try {
      await onCopy(picked)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Could not copy those.'))
      setSaving(false)
    }
  }

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 700 }}>{title}</DialogTitle>
      <DialogContent>
        {entries.map((entry) => (
          <FormControlLabel
            key={entry._id}
            sx={{ display: 'flex', mr: 0, py: 0.25, '& .MuiFormControlLabel-label': { minWidth: 0 } }}
            control={<Checkbox checked={chosen.has(entry._id)} onChange={() => toggle(entry._id)} />}
            label={
              <>
                <Typography variant="body2" noWrap>
                  {entryName(entry)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {Math.round(entry.calories ?? 0)} kcal
                </Typography>
              </>
            }
          />
        ))}
        {error && (
          <Typography role="alert" variant="body2" color="error">
            {error}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="contained" disabled={saving || picked.length === 0} onClick={() => void copy()}>
          {saving ? 'Adding…' : `Add ${picked.length}`}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
