import { useEffect, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { Box, Button, MenuItem, Select, TextField, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import {
  ACTIVITY_LEVELS,
  goalCalories,
  mifflinStJeorBmr,
  tdee,
  type ActivityLevel,
  type Goal,
  type Sex,
} from '../../../convex/fitness'
import { CalorieBreakdown } from '../stats/CalorieBreakdown'
import { FlameIcon, PeopleIcon } from '../../components/icons'
import { errorMessage } from '../../lib/errors'
import {
  calorieInputError,
  EMPTY_MACRO_INPUTS,
  isLowCalorieTarget,
  LOW_CALORIE_CAUTION,
  macroInputError,
  macroInputsToOverride,
} from '../../lib/calorieTarget'
import { MacroTargetFields } from '../nutrition/MacroTargetFields'
import {
  canonicalBody,
  convertBodyFields,
  EMPTY_BODY_FIELDS,
  type BodyFields,
} from '../../lib/bodyUnits'
import type { WeightUnit } from '../../lib/weightFormat'
import { SegmentedControl } from '../../components/SegmentedControl'

const WELCOME_STEP = 0
const IDENTITY_STEP = 1
const STATS_STEP = 2
const GOAL_STEP = 3

export function WelcomeCarousel() {
  const [step, setStep] = useState(0)
  const [bodyStats, setBodyStats] = useState<{
    heightCm: number
    weightKg: number
    age: number
    sex: Sex
    activityLevel: ActivityLevel
  } | null>(null)

  return (
    <Box sx={{ mx: 'auto', display: 'flex', minHeight: '100svh', maxWidth: '32rem', flexDirection: 'column', justifyContent: 'center', px: 3, py: 4 }}>
      {step === WELCOME_STEP && <WelcomeSlide onNext={() => setStep(IDENTITY_STEP)} />}
      {step === IDENTITY_STEP && <IdentitySlide onNext={() => setStep(step + 1)} />}
      {step === STATS_STEP && (
        <StatsSlide
          onNext={(stats) => {
            setBodyStats(stats)
            setStep(step + 1)
          }}
        />
      )}
      {step === GOAL_STEP && bodyStats && <GoalSlide stats={bodyStats} />}
    </Box>
  )
}

// One screen, then setup. What the app does is shown afterwards, with pictures
// (features/tour), once there's an app behind it to try.
function WelcomeSlide({ onNext }: { onNext: () => void }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.02em' }}>
        Built in the gym, not a boardroom.
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 2 }}>
        Log your sets, chase PRs and stay consistent with friends. Set up takes about a minute, then we&rsquo;ll show
        you around.
      </Typography>
      <Button variant="contained" fullWidth sx={{ mt: 4 }} onClick={onNext}>
        Let&rsquo;s set you up
      </Button>
    </Box>
  )
}

function IdentitySlide({ onNext }: { onNext: () => void }) {
  const profile = useQuery(api.profiles.getMine)
  const saveIdentity = useMutation(api.profiles.saveOnboardingIdentity)
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Pre-fill once profile data arrives — handles the retroactive-onboarding
  // gap gracefully (an already-active tester who somehow lands here still
  // just confirms and taps through instead of starting from blank fields).
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => {
    if (hydrated || profile === undefined) return
    if (profile?.displayName) setDisplayName(profile.displayName)
    if (profile?.username) setUsername(profile.username)
    setHydrated(true)
  }, [profile, hydrated])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await saveIdentity({ username, displayName })
      onNext()
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <PeopleIcon size={32} color="var(--color-muted)" />
        <Typography variant="h5" sx={{ mt: 1, fontWeight: 900, letterSpacing: '-0.02em' }}>
          How should friends find you?
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          Your name and a username — both changeable later.
        </Typography>
      </Box>
      <Box component="form" onSubmit={handleSubmit} sx={{ mt: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box>
          <TextField
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Display name"
            required
            fullWidth slotProps={{ htmlInput: { 'aria-label': 'Display name' } }}
/>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, px: 0.5 }}>
            Up to 40 characters.
          </Typography>
        </Box>
        <Box>
          <TextField
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="username"
            required
            fullWidth slotProps={{ htmlInput: { 'aria-label': 'Username' } }}
/>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, px: 0.5 }}>
            3-20 characters — lowercase letters, numbers, and underscores only. Must be unique.
          </Typography>
        </Box>
        {error && (
          <Typography variant="body2" color="error">
            {error}
          </Typography>
        )}
        <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ mt: 0.5 }}>
          {submitting ? 'One sec…' : 'Continue'}
        </Button>
      </Box>
    </Box>
  )
}

function StatsSlide({
  onNext,
}: {
  onNext: (stats: {
    heightCm: number
    weightKg: number
    age: number
    sex: Sex
    activityLevel: ActivityLevel
  }) => void
}) {
  const updateBodyStats = useMutation(api.profiles.updateBodyStats)
  const setUnitPreference = useMutation(api.profiles.setUnitPreference)
  // Display units only — cm/kg is what actually gets stored, whichever of
  // these is selected. Defaults to metric, matching the schema default.
  const [units, setUnits] = useState<WeightUnit>('kg')
  const [fields, setFields] = useState<BodyFields>(EMPTY_BODY_FIELDS)
  const [age, setAge] = useState('')
  const [sex, setSex] = useState<Sex>('male')
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const setField = (key: keyof BodyFields, value: string) =>
    setFields((prev) => ({ ...prev, [key]: value }))

  // Carry whatever is already typed across to the new unit, then remember the
  // choice: someone who says "pounds" here should not have to say it a second
  // time on the Stats page before the rest of the app believes them.
  function handleUnitsChange(next: WeightUnit) {
    if (next === units) return
    setFields((prev) => convertBodyFields(next, prev))
    setUnits(next)
    void setUnitPreference({ unitPreference: next })
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const { heightCm, weightKg } = canonicalBody(units, fields)
    const ageYears = parseInt(age, 10)
    setSubmitting(true)
    try {
      await updateBodyStats({ heightCm, weightKg, age: ageYears, sex, activityLevel })
      onNext({ heightCm, weightKg, age: ageYears, sex, activityLevel })
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <FlameIcon size={32} color="var(--color-muted)" />
        <Typography variant="h5" sx={{ mt: 1, fontWeight: 900, letterSpacing: '-0.02em' }}>
          What's your body working with?
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          So we can show you your calorie and macro numbers.
        </Typography>
      </Box>
      <Box component="form" onSubmit={handleSubmit} sx={{ mt: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <SegmentedControl
          value={units}
          onChange={handleUnitsChange}
          options={[
            { value: 'kg', label: 'Metric' },
            { value: 'lb', label: 'Imperial' },
          ]}
        />
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5 }}>
          {units === 'lb' ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 }}>
              <TextField
                value={fields.heightFt}
                onChange={(e) => setField('heightFt', e.target.value)}
                required
                placeholder="Height (ft)"
                fullWidth
                slotProps={{ htmlInput: { 'aria-label': 'Height, feet', inputMode: 'numeric' } }}
              />
              <TextField
                value={fields.heightIn}
                onChange={(e) => setField('heightIn', e.target.value)}
                placeholder="in"
                fullWidth
                slotProps={{ htmlInput: { 'aria-label': 'Height, inches', inputMode: 'numeric' } }}
              />
            </Box>
          ) : (
            <TextField
              value={fields.height}
              onChange={(e) => setField('height', e.target.value)}
              required
              placeholder="Height (cm)"
              fullWidth
              slotProps={{ htmlInput: { 'aria-label': 'Height in centimetres', inputMode: 'decimal' } }}
            />
          )}
          <TextField
            value={fields.weight}
            onChange={(e) => setField('weight', e.target.value)}
            required
            placeholder={units === 'lb' ? 'Weight (lb)' : 'Weight (kg)'}
            fullWidth
            slotProps={{ htmlInput: { 'aria-label': 'Weight', inputMode: 'decimal' } }}
          />
        </Box>
        <TextField
          value={age}
          onChange={(e) => setAge(e.target.value)}
          required
          placeholder="Age"
          fullWidth
          slotProps={{ htmlInput: { 'aria-label': 'Age', inputMode: 'numeric' } }}
        />
        <SegmentedControl
          value={sex}
          onChange={setSex}
          options={[
            { value: 'male', label: 'Male' },
            { value: 'female', label: 'Female' },
          ]}
        />
        <Select
          value={activityLevel}
          onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
          fullWidth
          inputProps={{ 'aria-label': 'Activity level' }}
        >
          {ACTIVITY_LEVELS.map((level) => (
            <MenuItem key={level.value} value={level.value}>
              {level.label} — {level.hint}
            </MenuItem>
          ))}
        </Select>

        {error && (
          <Typography variant="body2" color="error">
            {error}
          </Typography>
        )}

        <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ mt: 0.5 }}>
          {submitting ? 'One sec…' : 'See my numbers'}
        </Button>
      </Box>
    </Box>
  )
}

// The last step, and the one thing setup won't let you skip: everything on the
// Nutrition tab is measured against this choice. Exported for its test.
export function GoalSlide({
  stats,
}: {
  stats: { heightCm: number; weightKg: number; age: number; sex: Sex; activityLevel: ActivityLevel }
}) {
  const setNutritionGoal = useMutation(api.profiles.setNutritionGoal)
  const setCalorieTarget = useMutation(api.profiles.setCalorieTarget)
  const finishOnboarding = useMutation(api.profiles.finishOnboarding)
  const [goal, setGoal] = useState<Goal | null>(null)
  const [customOpen, setCustomOpen] = useState(false)
  const [customCalories, setCustomCalories] = useState('')
  const [macros, setMacros] = useState(EMPTY_MACRO_INPUTS)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const bmr = mifflinStJeorBmr(stats.weightKg, stats.heightCm, stats.age, stats.sex)
  const tdeeValue = tdee(bmr, stats.activityLevel)
  const custom = customCalories.trim()

  async function handleFinish() {
    if (goal === null) return
    // Checked before any write, so a typo can't leave the goal saved and the
    // user still stuck on this screen wondering what happened.
    const inputError = custom ? (calorieInputError(custom) ?? macroInputError(macros)) : null
    if (inputError) {
      setError(inputError)
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      // In this order: choosing a goal clears any custom target.
      await setNutritionGoal({ goal })
      if (custom) {
        const override = macroInputsToOverride(macros)
        await setCalorieTarget({ calories: Number(custom), ...(override && { macros: override }) })
      }
      await finishOnboarding({})
      // Success flips profile.onboarded -> OnboardingGate swaps to the app.
    } catch (err) {
      setError(errorMessage(err, 'Could not save.'))
      setSubmitting(false)
    }
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.02em' }}>
          What are you training for?
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          Pick a goal to set your daily numbers. You can change it anytime.
        </Typography>
      </Box>
      <Box sx={{ mt: 3 }}>
        <CalorieBreakdown
          bmr={bmr}
          tdeeValue={tdeeValue}
          weightKg={stats.weightKg}
          selectedGoal={goal ?? undefined}
          selectedLabel="Selected"
          onSelectGoal={setGoal}
        />
      </Box>

      {customOpen ? (
        <>
          <TextField
            label="My daily calories"
            value={customCalories}
            onChange={(e) => setCustomCalories(e.target.value)}
            fullWidth
            autoFocus
            sx={{ mt: 2 }}
            helperText={
              isLowCalorieTarget(custom)
                ? LOW_CALORIE_CAUTION
                : 'Replaces the number on your goal card.'
            }
            slotProps={{ htmlInput: { inputMode: 'numeric' } }}
          />
          {custom && (
            <MacroTargetFields
              // Half-typed or out-of-range calories suggest from the goal's number.
              calories={
                calorieInputError(custom)
                  ? goalCalories(tdeeValue, goal ?? 'maintain')
                  : Number(custom)
              }
              weightKg={stats.weightKg}
              goal={goal ?? 'maintain'}
              values={macros}
              onChange={setMacros}
            />
          )}
        </>
      ) : (
        <Button variant="text" color="inherit" sx={{ mt: 1.5, color: 'text.secondary' }} onClick={() => setCustomOpen(true)}>
          Set my own calories
        </Button>
      )}

      {error && (
        <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>
          {error}
        </Typography>
      )}

      <Button
        variant="contained"
        fullWidth
        disabled={submitting || goal === null}
        sx={{ mt: 2 }}
        onClick={() => void handleFinish()}
      >
        {submitting ? 'One sec…' : goal === null ? 'Choose a goal to continue' : "Let's Lift"}
      </Button>
    </Box>
  )
}
