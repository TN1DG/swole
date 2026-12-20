import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import {
  Box,
  Button,
  ButtonBase,
  Collapse,
  IconButton,
  Link as MuiLink,
  Portal,
  Snackbar,
  Typography,
} from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import {
  goalCalories,
  mifflinStJeorBmr,
  resolveCalorieTarget,
  resolveMacroTargets,
  tdee,
} from '../../../convex/fitness'
import { LIMITS } from '../../../convex/validation'
import { GlassTile } from '../../components/GlassTile'
import { FirstVisitTip } from '../../components/FirstVisitTip'
import { LoadingPage, LoadingRows } from '../../components/LoadingRows'
import { CalorieTargetDialog } from './CalorieTargetDialog'
import { CopyDayDialog } from './CopyDayDialog'
import { addDays, dayLabel, onDay, startOfDay, useCurrentHour } from './days'
import { DayTotals } from './DayTotals'
import { EditEntryDialog, type FoodEntry } from './EditEntryDialog'
import { FoodSearch } from './FoodSearch'
import { FoodSources } from './FoodSources'
import { ManualEntryForm } from './ManualEntryForm'
import { entryName } from './servings'
import { WeekStrip } from './WeekStrip'
import { corner } from '../../theme/tokens'

const EMPTY_TOTALS = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }

// The Nutrition tab: the week, the chosen day against its targets, then ways to
// log, fastest first (search and your usuals, a previous day, a rough quick add).
// Falls back to `nutritionGoal ?? 'maintain'` when the user hasn't picked a goal
// on the Stats page yet (see StatsPage.tsx:handleSelectGoal).
//
// The photo-estimate path (convex/nutrition.ts) has no entry point here until
// it's connected: the backend is intact, only the button was removed.
export function CaloricConsistencyPage() {
  const hour = useCurrentHour()
  const todayStart = startOfDay(hour)
  const days = Array.from({ length: LIMITS.foodBackdateDays }, (_, i) =>
    addDays(todayStart, i - LIMITS.foodBackdateDays + 1),
  )
  // Null follows today, including past midnight.
  const [pickedDay, setPickedDay] = useState<number | null>(null)
  const day = pickedDay !== null && days.includes(pickedDay) ? pickedDay : todayStart
  const isToday = day === todayStart
  const previousDay = addDays(day, -1)

  const profile = useQuery(api.profiles.getMine)
  const current = useQuery(api.nutrition.getDay, { start: day, end: addDays(day, 1) })
  const previous = useQuery(api.nutrition.getDay, { start: previousDay, end: day })
  const week = useQuery(api.nutrition.getWeek, { boundaries: [...days, addDays(todayStart, 1)] })
  const usuals = useQuery(api.nutrition.usuals, { now: hour })
  const logFood = useMutation(api.nutrition.logFood)
  const logManualEntry = useMutation(api.nutrition.logManualEntry)
  const logAgain = useMutation(api.nutrition.logAgain)
  const deleteEntry = useMutation(api.nutrition.deleteEntry)

  const [manualOpen, setManualOpen] = useState(false)
  // Remounts the manual form, emptying it.
  const [manualKey, setManualKey] = useState(0)
  const [copying, setCopying] = useState(false)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [editingTarget, setEditingTarget] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [notice, setNotice] = useState<{ message: string; undo?: () => Promise<unknown> }>({ message: '' })

  // The week already has every day's totals, so switching days doesn't blank them.
  const totals = current?.totals ?? week?.find((d) => d.start === day)
  if (profile === undefined || (totals === undefined && week === undefined)) {
    return (
      <LoadingPage />
    )
  }

  if (
    profile === null ||
    profile.heightCm === null ||
    profile.weightKg === null ||
    profile.age === null ||
    profile.sex === null ||
    profile.activityLevel === null
  ) {
    return (
      <Box>
        <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
          Nutrition
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Finish your body stats first — that's what the calorie targets below are based on.
        </Typography>
        <Button component={Link} to="/stats" variant="contained" sx={{ mt: 2 }}>
          Go to My Stats
        </Button>
      </Box>
    )
  }

  const bmr = mifflinStJeorBmr(profile.weightKg, profile.heightCm, profile.age, profile.sex)
  const tdeeValue = tdee(bmr, profile.activityLevel)
  const goal = profile.nutritionGoal ?? 'maintain'
  const targetCalories = resolveCalorieTarget(tdeeValue, goal, profile.calorieTargetOverride)
  const hasCustomTarget = profile.calorieTargetOverride != null
  const targets = resolveMacroTargets(
    targetCalories,
    profile.weightKg,
    goal,
    profile.calorieTargetOverride != null ? profile.macroTargetOverride : null,
  )

  const label = dayLabel(day, todayStart)
  const copyFrom = `Copy from ${isToday ? 'yesterday' : dayLabel(previousDay, todayStart)}`
  const copyable = (previous?.entries ?? []).filter((e) => e.status === 'complete')
  const loggedAt = () => (isToday ? undefined : onDay(Date.now(), day))

  function notify(message: string, undo?: () => Promise<unknown>) {
    setNotice({ message, undo })
    setNoticeOpen(true)
  }

  function announceLogged(name: string, ids: Id<'foodLogs'>[]) {
    notify(`Added ${name}${isToday ? '' : ` to ${label}`}`, () =>
      Promise.all(ids.map((foodLogId) => deleteEntry({ foodLogId }))),
    )
  }

  async function remove(entry: FoodEntry) {
    try {
      await deleteEntry({ foodLogId: entry._id })
    } catch {
      notify("Couldn't remove that. Try again.")
      return
    }
    const restore = () =>
      entry.foodId && entry.servings !== null
        ? logFood({ foodId: entry.foodId, servings: entry.servings, loggedAt: entry.loggedAt })
        : logManualEntry({
            description: entry.description ?? undefined,
            calories: entry.calories ?? undefined,
            proteinG: entry.proteinG ?? undefined,
            carbsG: entry.carbsG ?? undefined,
            fatG: entry.fatG ?? undefined,
            fiberG: entry.fiberG ?? undefined,
            loggedAt: entry.loggedAt,
          })
    notify(`Removed ${entryName(entry)}`, entry.status === 'complete' ? restore : undefined)
  }

  return (
    <Box>
      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
        Nutrition
      </Typography>
      <FirstVisitTip tabKey="nutrition" />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {label}, against your {goal} goal ·{' '}
        <MuiLink component={Link} to="/stats" color="primary.main">
          Edit stats
        </MuiLink>
      </Typography>

      {/* Only accounts that predate the onboarding goal step can land here
          without one; they're still being measured against "maintain". */}
      {profile.nutritionGoal == null && (
        <GlassTile sx={{ mt: 2, p: 1.5 }}>
          <Typography variant="body2">
            You haven't chosen a goal yet, so these numbers assume you're maintaining.{' '}
            <MuiLink component={Link} to="/stats" color="primary.main">
              Choose your goal
            </MuiLink>
          </Typography>
        </GlassTile>
      )}

      <WeekStrip
        days={days}
        week={week}
        target={targetCalories}
        selected={day}
        onSelect={(start) => setPickedDay(start === todayStart ? null : start)}
      />

      <DayTotals
        isToday={isToday}
        totals={totals ?? EMPTY_TOTALS}
        targetCalories={targetCalories}
        targets={targets}
        isCustom={hasCustomTarget}
        onEdit={() => setEditingTarget(true)}
      />

      {editingTarget && (
        <CalorieTargetDialog
          current={targetCalories}
          currentMacros={profile.macroTargetOverride}
          goal={goal}
          goalCalories={goalCalories(tdeeValue, goal)}
          weightKg={profile.weightKg}
          isCustom={hasCustomTarget}
          onClose={() => setEditingTarget(false)}
        />
      )}

      <Typography variant="h6" sx={{ mt: 3, fontWeight: 'bold' }}>
        Log food{isToday ? '' : ` for ${label}`}
      </Typography>

      <FoodSearch key={day} usuals={usuals ?? []} loggedAt={loggedAt} onLogged={announceLogged} />

      <Box sx={{ mt: 1.5, display: 'flex', flexWrap: 'wrap', gap: 1, '& > *': { flex: '1 1 140px' } }}>
        {copyable.length > 0 && current !== undefined && (
          <Button variant="outlined" color="inherit" onClick={() => setCopying(true)}>
            {copyFrom}
          </Button>
        )}
        <Button
          variant="outlined"
          color="inherit"
          aria-expanded={manualOpen}
          onClick={() => setManualOpen((o) => !o)}
        >
          {manualOpen ? 'Hide quick add' : 'Quick add'}
        </Button>
      </Box>

      <Collapse in={manualOpen} unmountOnExit>
        <ManualEntryForm
          key={manualKey}
          submitLabel="Log"
          onSubmit={async (values) => {
            const id = await logManualEntry({ ...values, loggedAt: loggedAt() })
            setManualKey((k) => k + 1)
            announceLogged(values.description ?? 'entry', [id])
          }}
        />
      </Collapse>

      <Typography variant="h6" sx={{ mt: 4, fontWeight: 'bold' }}>
        {isToday ? "Today's entries" : `Entries for ${label}`}
      </Typography>
      {current === undefined ? (
        <LoadingRows height={60} />
      ) : current.entries.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {isToday
            ? 'Nothing logged yet today.'
            : "Nothing logged. Add what you remember, or leave it: blank days don't count in your average."}
        </Typography>
      ) : (
        <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
          {current.entries.map((entry) => (
            <GlassTile key={entry._id} sx={{ p: 0.5, display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <ButtonBase
                disabled={entry.status !== 'complete'}
                aria-label={entry.status === 'complete' ? `Edit ${entryName(entry)}` : undefined}
                onClick={() => setEditing(entry)}
                sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left', p: 1, borderRadius: corner(8) }}
              >
                <Typography sx={{ fontWeight: 600 }} noWrap>
                  {entry.status === 'pending'
                    ? 'Analyzing…'
                    : entry.status === 'failed'
                      ? 'Could not analyze'
                      : entryName(entry)}
                </Typography>
                {entry.status === 'complete' && (
                  <Typography variant="caption" color="text.secondary">
                    {entry.calories ?? 0} kcal · P {entry.proteinG ?? 0}g · C {entry.carbsG ?? 0}g · F{' '}
                    {entry.fatG ?? 0}g
                  </Typography>
                )}
              </ButtonBase>
              <IconButton
                aria-label={`Remove ${entryName(entry)}`}
                sx={{ width: 44, height: 44, flexShrink: 0 }}
                onClick={() => void remove(entry)}
              >
                <Typography sx={{ fontSize: 18, lineHeight: 1 }} color="text.secondary">
                  ×
                </Typography>
              </IconButton>
            </GlassTile>
          ))}
        </Box>
      )}

      <FoodSources />

      {editing && <EditEntryDialog entry={editing} onClose={() => setEditing(null)} />}
      {copying && current && (
        <CopyDayDialog
          title={copyFrom}
          entries={copyable}
          alreadyLogged={current.entries}
          onClose={() => setCopying(false)}
          onCopy={async (entries) => {
            const ids = await logAgain({
              // Each keeps its time of day, so breakfast stays breakfast.
              entries: entries.map((e) => ({ foodLogId: e._id, loggedAt: onDay(e.loggedAt, day) })),
            })
            announceLogged(entries.length === 1 ? entryName(entries[0]!) : `${entries.length} items`, ids)
          }}
        />
      )}

      <Portal>
        <Snackbar
          open={noticeOpen}
          autoHideDuration={6000}
          onClose={(_, reason) => {
            if (reason !== 'clickaway') setNoticeOpen(false)
          }}
          message={notice.message}
          // Clear of the tab bar.
          style={{ bottom: 'calc(6rem + env(safe-area-inset-bottom))' }}
          action={
            notice.undo && (
              <Button
                size="small"
                color="inherit"
                onClick={() => {
                  setNoticeOpen(false)
                  notice.undo?.().catch(() => notify("Couldn't undo that."))
                }}
              >
                Undo
              </Button>
            )
          }
        />
      </Portal>
    </Box>
  )
}
