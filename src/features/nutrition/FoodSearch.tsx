import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Box, Button, ButtonBase, IconButton, TextField, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { GlassTile } from '../../components/GlassTile'
import { PlusIcon } from '../../components/icons'
import { errorMessage } from '../../lib/errors'
import { ServingsPicker } from './ServingsPicker'
import { entryName, splitPortion } from './servings'
import { corner } from '../../theme/tokens'

type Food = FunctionReturnType<typeof api.foods.search>['foods'][number]
type Usual = FunctionReturnType<typeof api.nutrition.usuals>[number]

const SEARCH_DELAY_MS = 200
const USUALS_SHOWN = 5

// Same rounding the backend applies (nutrition.ts:servingFields), so the preview
// is exactly what gets logged.
const scale = (n: number, servings: number) => Math.round(n * servings * 10) / 10

function macroLine(food: Pick<Food, 'calories' | 'proteinG' | 'carbsG' | 'fatG'>, servings = 1) {
  return `${Math.round(food.calories * servings)} kcal · P ${scale(food.proteinG, servings)}g · C ${scale(food.carbsG, servings)}g · F ${scale(food.fatG, servings)}g`
}

/**
 * The Nutrition page's main way to log. Before you type, it offers what you
 * usually eat, one tap each. Typing searches those and the food database
 * (convex/foods.ts:search).
 */
export function FoodSearch({
  usuals,
  loggedAt,
  onLogged,
}: {
  usuals: Usual[]
  /** When to log to, read at the moment of logging. Undefined means now. */
  loggedAt: () => number | undefined
  onLogged: (name: string, ids: Id<'foodLogs'>[]) => void
}) {
  const logFood = useMutation(api.nutrition.logFood)
  const logAgain = useMutation(api.nutrition.logAgain)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Food | null>(null)
  const [servings, setServings] = useState(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const words = useMemo(() => search.toLowerCase().split(/\s+/).filter(Boolean), [search])
  const typed = search.trim()
  // Asked for once you pause, not on every key. The last answer stays up while
  // the next one loads, so the list doesn't flicker.
  const [asked, setAsked] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setAsked(typed), SEARCH_DELAY_MS)
    return () => clearTimeout(id)
  }, [typed])
  const found = useQuery(api.foods.search, asked ? { text: asked } : 'skip')
  const [lastFound, setLastFound] = useState(found)
  if (!typed) {
    // A new search starts clean rather than flashing the previous one's foods.
    if (lastFound !== undefined) setLastFound(undefined)
  } else if (found !== undefined && found !== lastFound) setLastFound(found)
  const results = typed && asked ? (found ?? lastFound) : undefined

  const shownUsuals = usuals
    .filter((u) => words.every((w) => u.description.toLowerCase().includes(w)))
    .slice(0, USUALS_SHOWN)

  function choose(food: Food) {
    setSelected(food)
    // However much you had last time is the likeliest amount now.
    setServings(usuals.find((u) => u.foodId === food._id)?.servings ?? 1)
    setError(null)
  }

  async function run(name: string, log: () => Promise<Id<'foodLogs'>[]>) {
    setSaving(true)
    setError(null)
    try {
      onLogged(name, await log())
      setSelected(null)
      setSearch('')
    } catch (err) {
      setError(errorMessage(err, 'Could not add that food.'))
    } finally {
      setSaving(false)
    }
  }

  const errorLine = error && (
    <Typography role="alert" variant="body2" color="error" sx={{ mt: 1, textAlign: 'center' }}>
      {error}
    </Typography>
  )

  if (selected) {
    return (
      <GlassTile sx={{ mt: 1.5, p: 2, borderColor: 'rgb(var(--color-accent-rgb) / 0.4)' }}>
        <Typography sx={{ fontWeight: 600 }}>{selected.name}</Typography>
        <Typography variant="caption" color="text.secondary">
          Per serving: {macroLine(selected)}
        </Typography>
        <ServingsPicker servings={servings} onChange={setServings} />
        <Typography sx={{ mt: 2, textAlign: 'center', fontWeight: 600 }} data-testid="servings-preview">
          {macroLine(selected, servings)}
        </Typography>
        {errorLine}
        <Box sx={{ mt: 2, display: 'flex', gap: 1 }}>
          <Button variant="outlined" color="inherit" onClick={() => setSelected(null)} sx={{ flexShrink: 0 }}>
            Back
          </Button>
          <Button
            variant="contained"
            fullWidth
            disabled={saving}
            onClick={() =>
              void run(entryName({ description: selected.name, servings }), async () => [
                await logFood({ foodId: selected._id, servings, loggedAt: loggedAt() }),
              ])
            }
          >
            {saving ? 'Adding…' : 'Add'}
          </Button>
        </Box>
      </GlassTile>
    )
  }

  return (
    <Box sx={{ mt: 1.5 }}>
      <TextField
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search foods, e.g. banana, rice, chicken"
        fullWidth
        slotProps={{ htmlInput: { 'aria-label': 'Search foods' } }}
      />
      {errorLine}
      {shownUsuals.length > 0 && (
        <Box component="section" aria-label="Your usuals" sx={{ mt: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            Your usuals
          </Typography>
          <Box sx={{ mt: 0.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {shownUsuals.map((usual) => {
              const name = entryName(usual)
              return (
                <GlassTile
                  key={usual.foodLogId}
                  sx={{ p: 1, pl: 1.25, display: 'flex', alignItems: 'center', gap: 1 }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 500 }}>
                      {name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {macroLine(usual)}
                    </Typography>
                  </Box>
                  <IconButton
                    aria-label={`Add ${name}`}
                    disabled={saving}
                    sx={{ width: 44, height: 44, flexShrink: 0, color: 'primary.light', bgcolor: 'surface2.main' }}
                    onClick={() =>
                      void run(name, () =>
                        logAgain({ entries: [{ foodLogId: usual.foodLogId, loggedAt: loggedAt() }] }),
                      )
                    }
                  >
                    <PlusIcon />
                  </IconButton>
                </GlassTile>
              )
            })}
          </Box>
        </Box>
      )}
      {results && (
        <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          {(results.foods.length > 0 ? !results.exact : shownUsuals.length === 0) && (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 1 }}>
              {results.foods.length > 0
                ? 'No exact match. These are the closest, or use “Quick add” below.'
                : 'No match. Use “Quick add” below.'}
            </Typography>
          )}
          {results.foods.map((food) => {
            const { name, portion } = splitPortion(food.name)
            return (
              <ButtonBase
                key={food._id}
                onClick={() => choose(food)}
                sx={{ display: 'block', width: '100%', textAlign: 'left', borderRadius: corner(12) }}
              >
                <GlassTile sx={{ p: 1.25 }}>
                  <Typography sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {portion && `${portion} · `}
                    {macroLine(food)}
                  </Typography>
                </GlassTile>
              </ButtonBase>
            )
          })}
        </Box>
      )}
    </Box>
  )
}
