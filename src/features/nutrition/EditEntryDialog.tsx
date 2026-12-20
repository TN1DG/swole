import { useState } from 'react'
import { useMutation } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Button, Dialog, DialogContent, DialogTitle, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import { errorMessage } from '../../lib/errors'
import { ManualEntryForm } from './ManualEntryForm'
import { ServingsPicker } from './ServingsPicker'

export type FoodEntry = FunctionReturnType<typeof api.nutrition.getDay>['entries'][number]

/** A database food changes its servings; anything else, its own numbers. */
export function EditEntryDialog({ entry, onClose }: { entry: FoodEntry; onClose: () => void }) {
  const updateServings = useMutation(api.nutrition.updateServings)
  const updateManualEntry = useMutation(api.nutrition.updateManualEntry)
  const [servings, setServings] = useState(entry.servings ?? 1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function saveServings() {
    setSaving(true)
    setError(null)
    try {
      await updateServings({ foodLogId: entry._id, servings })
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Could not save that.'))
      setSaving(false)
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 700 }}>{entry.foodId ? entry.description : 'Edit entry'}</DialogTitle>
      <DialogContent>
        {entry.foodId ? (
          <>
            <ServingsPicker servings={servings} onChange={setServings} />
            {error && (
              <Typography role="alert" variant="body2" color="error" sx={{ mt: 1, textAlign: 'center' }}>
                {error}
              </Typography>
            )}
            <Button
              variant="contained"
              fullWidth
              sx={{ mt: 2 }}
              disabled={saving}
              onClick={() => void saveServings()}
            >
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </>
        ) : (
          <ManualEntryForm
            initial={entry}
            submitLabel="Save"
            onSubmit={async (values) => {
              await updateManualEntry({ foodLogId: entry._id, ...values })
              onClose()
            }}
          />
        )}
        <Button color="inherit" fullWidth sx={{ mt: 1 }} onClick={onClose}>
          Cancel
        </Button>
      </DialogContent>
    </Dialog>
  )
}
