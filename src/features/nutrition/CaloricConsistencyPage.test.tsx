import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../convex/_generated/api'

// Same "answer by function name" shape as ActiveWorkout.test.tsx, extended to
// mutations too: the assertions below need to tell which one a given call
// landed on (logManualEntry, deleteEntry, setCalorieTarget).
const state = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutations: new Map<string, ReturnType<typeof import('vitest').vi.fn>>(),
}))

vi.mock('convex/react', async () => {
  const { getFunctionName: name } = await import('convex/server')
  const { vi: vitest } = await import('vitest')
  function mutationFor(ref: Parameters<typeof name>[0]) {
    const key = name(ref)
    if (!state.mutations.has(key)) state.mutations.set(key, vitest.fn(() => Promise.resolve()))
    return state.mutations.get(key)
  }
  return {
    useQuery: (ref: Parameters<typeof name>[0]) => state.queries.get(name(ref)),
    useMutation: mutationFor,
    useAction: mutationFor,
  }
})

const { CaloricConsistencyPage } = await import('./CaloricConsistencyPage')

const COMPLETE_PROFILE = {
  heightCm: 178,
  weightKg: 80,
  age: 30,
  sex: 'male' as const,
  activityLevel: 'moderate' as const,
  nutritionGoal: 'cut' as const,
}

const EMPTY_TODAY = {
  entries: [],
  totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
}

function setToday(today: typeof EMPTY_TODAY) {
  state.queries.set(getFunctionName(api.nutrition.getDay), today)
}

function renderPage() {
  return render(
    <MemoryRouter>
      <CaloricConsistencyPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  state.queries.clear()
  state.mutations.clear()
  vi.clearAllMocks()
  setToday(EMPTY_TODAY)
})

describe('CaloricConsistencyPage — incomplete profile', () => {
  it('gates on body stats before showing any targets', () => {
    state.queries.set(getFunctionName(api.profiles.getMine), {
      ...COMPLETE_PROFILE,
      heightCm: null,
    })
    renderPage()

    expect(screen.getByText(/Finish your body stats first/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to My Stats' })).toBeInTheDocument()
  })
})

describe('CaloricConsistencyPage — targets', () => {
  it("shows today's totals against the saved goal", () => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
    renderPage()

    expect(screen.getByText(/Today, against your cut goal/)).toBeInTheDocument()
  })

  // profiles.nutritionGoal is only set once a goal card on Stats is tapped,
  // so a profile with complete body stats but no goal yet must still render
  // usable targets rather than crashing on a null goal.
  it('falls back to "maintain" when no goal has been picked yet', () => {
    state.queries.set(getFunctionName(api.profiles.getMine), {
      ...COMPLETE_PROFILE,
      nutritionGoal: null,
    })
    renderPage()

    expect(screen.getByText(/Today, against your maintain goal/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Choose your goal' })).toBeInTheDocument()
  })

  it('measures against a self-set target and says so', () => {
    state.queries.set(getFunctionName(api.profiles.getMine), {
      ...COMPLETE_PROFILE,
      calorieTargetOverride: 2400,
    })
    renderPage()

    expect(screen.getByText('0 / 2400 kcal')).toBeInTheDocument()
    expect(screen.getByText(/Custom target/)).toBeInTheDocument()
  })

  it('edits the target from the Calories tile', async () => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const field = screen.getByLabelText('Calories per day')
    await user.clear(field)
    await user.type(field, '2500')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(state.mutations.get(getFunctionName(api.profiles.setCalorieTarget))).toHaveBeenCalledWith({
      calories: 2500,
    })
  })

  it('suggests a breakdown for the calories being typed, as placeholders', async () => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const calories = screen.getByLabelText('Calories per day')
    await user.clear(calories)
    await user.type(calories, '3000')

    // From fitness.ts for an 80kg cut: protein 2.2g/kg, fat 25% of calories,
    // carbs the remainder, fiber 14g per 1000 kcal.
    expect(screen.getByLabelText('Protein target (g)')).toHaveAttribute('placeholder', '176')
    expect(screen.getByLabelText('Fat target (g)')).toHaveAttribute('placeholder', '83')
    expect(screen.getByLabelText('Carbs target (g)')).toHaveAttribute('placeholder', '387')
    expect(screen.getByLabelText('Fiber target (g)')).toHaveAttribute('placeholder', '42')

    await user.clear(calories)
    await user.type(calories, '2000')
    expect(screen.getByLabelText('Carbs target (g)')).toHaveAttribute('placeholder', '198')
  })

  it('rebalances suggested carbs around a typed macro, and saves only what was typed', async () => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const calories = screen.getByLabelText('Calories per day')
    await user.clear(calories)
    await user.type(calories, '3000')
    await user.type(screen.getByLabelText('Protein target (g)'), '220')

    expect(screen.getByLabelText('Carbs target (g)')).toHaveAttribute('placeholder', '343')

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(state.mutations.get(getFunctionName(api.profiles.setCalorieTarget))).toHaveBeenCalledWith({
      calories: 3000,
      macros: { proteinG: 220 },
    })
  })

  it('points out macros that no longer add up to the calories', async () => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.type(screen.getByLabelText('Carbs target (g)'), '50')

    expect(screen.getByText(/under your target/)).toBeInTheDocument()
  })

  it('catches a bad macro before saving', async () => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.type(screen.getByLabelText('Fat target (g)'), 'lots')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByText(/grams between 0 and 2000/)).toBeInTheDocument()
    expect(state.mutations.get(getFunctionName(api.profiles.setCalorieTarget))).not.toHaveBeenCalled()
  })

  it('tracks today against a hand-set breakdown', () => {
    state.queries.set(getFunctionName(api.profiles.getMine), {
      ...COMPLETE_PROFILE,
      calorieTargetOverride: 2400,
      macroTargetOverride: { proteinG: 199 },
    })
    renderPage()

    expect(screen.getByText('0 / 199 g')).toBeInTheDocument()
  })

  it('offers a way back to the goal number only when a target is custom', async () => {
    state.queries.set(getFunctionName(api.profiles.getMine), {
      ...COMPLETE_PROFILE,
      calorieTargetOverride: 2400,
    })
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: "Use goal's numbers" }))

    expect(state.mutations.get(getFunctionName(api.profiles.setCalorieTarget))).toHaveBeenCalledWith({
      calories: null,
    })
  })
})

describe('CaloricConsistencyPage — log food', () => {
  beforeEach(() => {
    state.queries.set(getFunctionName(api.profiles.getMine), COMPLETE_PROFILE)
  })

  // Photo estimates aren't connected yet, so nothing should offer them.
  it('offers no photo option', () => {
    renderPage()

    expect(screen.queryByRole('button', { name: /photo/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/photo/i)).not.toBeInTheDocument()
  })

  const ALMONDS = {
    _id: 'food1',
    name: 'Almonds (1 oz)',
    category: 'Nut',
    calories: 164,
    proteinG: 6,
    carbsG: 6,
    fatG: 14,
    fiberG: 3.5,
  }

  it('leads with food search and keeps manual entry tucked away', () => {
    renderPage()

    expect(screen.getByLabelText('Search foods')).toBeInTheDocument()
    expect(screen.queryByLabelText('Protein (g)')).not.toBeInTheDocument()
  })

  it('adds a searched food with a chosen number of servings', async () => {
    state.queries.set(getFunctionName(api.foods.search), { exact: true, foods: [ALMONDS] })
    renderPage()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Search foods'), 'alm')
    // The portion sits with the numbers, where a long name can't push it out.
    expect(await screen.findByText(/^1 oz · 164 kcal/)).toBeInTheDocument()
    await user.click(screen.getByText('Almonds'))

    await user.click(screen.getByRole('button', { name: 'More servings' }))
    expect(screen.getByLabelText('Servings')).toHaveTextContent('1½')
    // 164 × 1.5 = 246 kcal, 14 × 1.5 = 21g fat — the same numbers logFood stores.
    expect(screen.getByTestId('servings-preview')).toHaveTextContent('246 kcal · P 9g · C 9g · F 21g')

    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(state.mutations.get(getFunctionName(api.nutrition.logFood))).toHaveBeenCalledWith({
      foodId: 'food1',
      servings: 1.5,
    })
  })

  it('says so when no food matches', async () => {
    state.queries.set(getFunctionName(api.foods.search), { exact: false, foods: [] })
    renderPage()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Search foods'), 'zzz')
    expect(await screen.findByText(/No match/)).toBeInTheDocument()
  })

  it('says when the results are only close', async () => {
    state.queries.set(getFunctionName(api.foods.search), { exact: false, foods: [ALMONDS] })
    renderPage()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Search foods'), 'smoked almonds')
    expect(await screen.findByText(/No exact match/)).toBeInTheDocument()
    expect(screen.getByText('Almonds')).toBeInTheDocument()
  })

  it('previews the calorie total from macros as the Calories placeholder', async () => {
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Quick add' }))
    await user.type(screen.getByLabelText('Protein (g)'), '40')
    await user.type(screen.getByLabelText('Carbs (g)'), '50')
    await user.type(screen.getByLabelText('Fat (g)'), '20')

    // 40*4 + 50*4 + 20*9 = 540 — same 4/4/9 split as caloriesFromMacros.
    expect(screen.getByText(/≈ 540 kcal from the macros/)).toBeInTheDocument()
  })

  it('logs a named manual entry, leaving calories blank so the backend derives it', async () => {
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Quick add' }))
    await user.type(screen.getByLabelText('Food name'), 'Homemade stew')
    await user.type(screen.getByLabelText('Protein (g)'), '40')
    await user.click(screen.getByRole('button', { name: 'Log' }))

    expect(state.mutations.get(getFunctionName(api.nutrition.logManualEntry))).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Homemade stew', proteinG: 40, calories: undefined }),
    )
  })

  it('labels a multi-serving entry with its servings', () => {
    setToday({
      entries: [
        {
          _id: 'log1',
          loggedAt: Date.now(),
          source: 'manual',
          status: 'complete',
          description: 'Apple',
          calories: 190,
          proteinG: 1,
          carbsG: 50,
          fatG: 0.6,
          fiberG: 8.8,
          servings: 2,
        },
      ],
      totals: { calories: 190, proteinG: 1, carbsG: 50, fatG: 0.6, fiberG: 8.8 },
    } as never)
    renderPage()

    expect(screen.getByText('Apple × 2')).toBeInTheDocument()
  })

  it('deletes an entry', async () => {
    setToday({
      entries: [
        {
          _id: 'log1',
          loggedAt: Date.now(),
          source: 'manual',
          status: 'complete',
          description: null,
          calories: 200,
          proteinG: 10,
          carbsG: 20,
          fatG: 5,
          fiberG: null,
        },
      ],
      totals: { calories: 200, proteinG: 10, carbsG: 20, fatG: 5, fiberG: 0 },
    } as never)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Remove Quick add' }))

    expect(state.mutations.get(getFunctionName(api.nutrition.deleteEntry))).toHaveBeenCalledWith({
      foodLogId: 'log1',
    })
  })

  const USUAL = {
    foodLogId: 'log9',
    foodId: 'food1',
    description: 'Almonds (1 oz)',
    servings: 2,
    calories: 328,
    proteinG: 12,
    carbsG: 12,
    fatG: 28,
  }

  it('logs a usual in one tap, and can undo it', async () => {
    state.queries.set(getFunctionName(api.nutrition.usuals), [USUAL])
    const logAgain = vi.fn(() => Promise.resolve(['new1']))
    state.mutations.set(getFunctionName(api.nutrition.logAgain), logAgain)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Add Almonds (1 oz) × 2' }))
    expect(logAgain).toHaveBeenCalledWith({ entries: [{ foodLogId: 'log9' }] })
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(state.mutations.get(getFunctionName(api.nutrition.deleteEntry))).toHaveBeenCalledWith({
      foodLogId: 'new1',
    })
  })

  it('starts a searched food at the amount you had last time', async () => {
    state.queries.set(getFunctionName(api.nutrition.usuals), [USUAL])
    state.queries.set(getFunctionName(api.foods.search), { exact: true, foods: [ALMONDS] })
    renderPage()
    const user = userEvent.setup()
    // Words in any order.
    await user.type(screen.getByLabelText('Search foods'), 'oz almonds')
    await user.click(await screen.findByText('Almonds'))
    expect(screen.getByLabelText('Servings')).toHaveTextContent('2')
  })

  it('logs to the day you opened', async () => {
    renderPage()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^Yesterday/ }))
    await user.click(screen.getByRole('button', { name: 'Quick add' }))
    await user.type(screen.getByLabelText('Calories'), '300')
    await user.click(screen.getByRole('button', { name: 'Log' }))

    const call = state.mutations.get(getFunctionName(api.nutrition.logManualEntry))!.mock.calls[0]![0]
    const expected = new Date()
    expected.setDate(expected.getDate() - 1)
    expect(new Date(call.loggedAt).toDateString()).toBe(expected.toDateString())
  })

  it('copies only the ticked items from the day before', async () => {
    const entry = (id: string, description: string) => ({
      _id: id,
      loggedAt: Date.now(),
      source: 'manual',
      status: 'complete',
      description,
      calories: 100,
      proteinG: null,
      carbsG: null,
      fatG: null,
      fiberG: null,
      foodId: null,
      servings: null,
    })
    // The mock answers both days alike, so everything counts as already logged.
    setToday({ ...EMPTY_TODAY, entries: [entry('a', 'Oats'), entry('b', 'Eggs')] } as never)
    const logAgain = vi.fn((_: { entries: { foodLogId: string }[] }) => Promise.resolve(['n']))
    state.mutations.set(getFunctionName(api.nutrition.logAgain), logAgain)
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Copy from yesterday' }))
    expect(screen.getByRole('button', { name: 'Add 0' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /Eggs/ }))
    await user.click(screen.getByRole('button', { name: 'Add 1' }))
    expect(logAgain.mock.calls[0]![0].entries.map((e) => e.foodLogId)).toEqual(['b'])
  })

  it('says what is left, and states going over plainly', () => {
    state.queries.set(getFunctionName(api.profiles.getMine), {
      ...COMPLETE_PROFILE,
      calorieTargetOverride: 2400,
    })
    setToday({ ...EMPTY_TODAY, totals: { ...EMPTY_TODAY.totals, calories: 1400 } })
    const { unmount } = renderPage()
    expect(screen.getByText('kcal left').parentElement).toHaveTextContent('1000 kcal left')
    unmount()
    setToday({ ...EMPTY_TODAY, totals: { ...EMPTY_TODAY.totals, calories: 2500 } })
    renderPage()
    expect(screen.getByText('kcal over').parentElement).toHaveTextContent('100 kcal over')
  })

  it('leaves blank days, and today so far, out of the average', () => {
    const day = (ago: number, calories: number) => {
      const start = new Date()
      start.setHours(0, 0, 0, 0)
      start.setDate(start.getDate() - ago)
      return { ...EMPTY_TODAY.totals, start: start.getTime(), logged: calories > 0, calories }
    }
    state.queries.set(getFunctionName(api.nutrition.getWeek), [day(3, 2000), day(2, 0), day(1, 2200), day(0, 100)])
    renderPage()
    expect(screen.getByText(/Logged 3 of the last 7 days · average 2100 kcal/)).toBeInTheDocument()
  })
})
