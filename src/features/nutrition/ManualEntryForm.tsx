import { useState } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import { caloriesFromMacros } from '../../../convex/fitness'
import { LIMITS } from '../../../convex/validation'
import { errorMessage } from '../../lib/errors'

const MACROS = [
  ['proteinG', 'Protein (g)'],
  ['carbsG', 'Carbs (g)'],
  ['fatG', 'Fat (g)'],
  ['fiberG', 'Fiber (g)'],
] as const
type Field = 'calories' | (typeof MACROS)[number][0]
type ManualValues = { description?: string } & { [K in Field]?: number }

const toInput = (n: number | null | undefined) => (n == null ? '' : String(n))

/** Any one number is enough: a rough entry beats a missing one. */
export function ManualEntryForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Record<Field, number | null> & { description: string | null }
  submitLabel: string
  /** Rejecting shows the error and keeps what was typed. */
  onSubmit: (values: ManualValues) => Promise<void>
}) {
  const [description, setDescription] = useState(initial?.description ?? '')
  const [fields, setFields] = useState<Record<Field, string>>({
    calories: toInput(initial?.calories),
    proteinG: toInput(initial?.proteinG),
    carbsG: toInput(initial?.carbsG),
    fatG: toInput(initial?.fatG),
    fiberG: toInput(initial?.fiberG),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setField = (key: Field, value: string) => setFields((prev) => ({ ...prev, [key]: value }))

  // What the macros add up to, saved when calories are left blank. Null until a
  // macro is entered, so we don't flash "0".
  const protein = Number(fields.proteinG)
  const carbs = Number(fields.carbsG)
  const fat = Number(fields.fatG)
  const noMacros = !fields.proteinG.trim() && !fields.carbsG.trim() && !fields.fatG.trim()
  const macroCalories =
    noMacros || Number.isNaN(protein + carbs + fat) ? null : caloriesFromMacros(protein, carbs, fat)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    if (Object.values(fields).every((v) => v.trim() === '')) {
      setError('Enter at least one value')
      return
    }
    const number = (value: string) => (value.trim() ? Number(value) : undefined)
    setSaving(true)
    try {
      await onSubmit({
        description: description.trim() || undefined,
        calories: number(fields.calories),
        proteinG: number(fields.proteinG),
        carbsG: number(fields.carbsG),
        fatG: number(fields.fatG),
        fiberG: number(fields.fiberG),
      })
    } catch (err) {
      setError(errorMessage(err, 'Could not save that.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box
      component="form"
      onSubmit={(e) => void handleSubmit(e)}
      sx={{ mt: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}
    >
      <TextField
        label="Calories"
        value={fields.calories}
        onChange={(e) => setField('calories', e.target.value)}
        placeholder={macroCalories !== null ? String(macroCalories) : undefined}
        helperText={
          macroCalories !== null
            ? `≈ ${macroCalories} kcal from the macros. Leave blank to use this.`
            : 'A rough guess is fine. Or leave it blank and fill in the macros.'
        }
        slotProps={{ htmlInput: { inputMode: 'decimal' } }}
      />
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 1.5 }}>
        {MACROS.map(([key, label]) => (
          <TextField
            key={key}
            label={label}
            value={fields[key]}
            onChange={(e) => setField(key, e.target.value)}
            slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          />
        ))}
      </Box>
      <TextField
        label="Food name"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="e.g. Homemade stew"
        helperText="Optional. Name it and you can add it again in one tap."
        slotProps={{ htmlInput: { maxLength: LIMITS.foodDescriptionMaxLength } }}
      />
      {error && (
        <Typography role="alert" variant="body2" color="error">
          {error}
        </Typography>
      )}
      <Button type="submit" variant="contained" fullWidth disabled={saving}>
        {saving ? 'Saving…' : submitLabel}
      </Button>
    </Box>
  )
}
