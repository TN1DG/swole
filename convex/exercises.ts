import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { requireWriter } from './rateLimiter'
import { EQUIPMENT_TYPES, MUSCLE_GROUPS } from './constants'
import { BUILT_IN_EXERCISES } from './seedData'
import { cleanName, LIMITS } from './validation'

// Both create and update take the same user-supplied fields.
function validateExerciseFields(args: {
  name: string
  muscleGroup: string
  equipment?: string
}) {
  const name = cleanName(args.name, 80, 'Exercise name')
  if (!(MUSCLE_GROUPS as readonly string[]).includes(args.muscleGroup)) {
    throw new Error('Unknown muscle group')
  }
  if (
    args.equipment !== undefined &&
    !(EQUIPMENT_TYPES as readonly string[]).includes(args.equipment)
  ) {
    throw new Error('Unknown equipment type')
  }
  return { name, muscleGroup: args.muscleGroup, equipment: args.equipment }
}

// All exercises visible to the signed-in user: built-ins + their customs.
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) return []

    const builtIns = await ctx.db
      .query('exercises')
      .withIndex('by_owner', (q) => q.eq('ownerId', undefined))
      .collect()
    const custom = await ctx.db
      .query('exercises')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .collect()

    return [...builtIns, ...custom.filter((e) => e.archivedAt === undefined)].sort((a, b) =>
      a.name.localeCompare(b.name),
    )
  },
})

// Add a custom exercise owned by the signed-in user.
export const create = mutation({
  args: {
    name: v.string(),
    muscleGroup: v.string(),
    equipment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)

    const fields = validateExerciseFields(args)

    const existing = await ctx.db
      .query('exercises')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .collect()
    if (existing.length >= LIMITS.customExercisesPerUser) {
      throw new Error(`Max ${LIMITS.customExercisesPerUser} custom exercises`)
    }

    return await ctx.db.insert('exercises', {
      ownerId: userId,
      ...fields,
      isCustom: true,
    })
  },
})

// Edit a custom exercise. Built-ins and other users' exercises are off-limits.
export const update = mutation({
  args: {
    id: v.id('exercises'),
    name: v.string(),
    muscleGroup: v.string(),
    equipment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)

    const exercise = await ctx.db.get(args.id)
    if (!exercise || exercise.ownerId !== userId) {
      throw new Error('Exercise not found')
    }

    await ctx.db.patch(args.id, validateExerciseFields(args))
  },
})

// Delete a custom exercise. One that a workout or routine still uses is only
// archived: it leaves the library and the picker, while past workouts, records
// and routines keep its name and numbers.
export const remove = mutation({
  args: { id: v.id('exercises') },
  handler: async (ctx, args) => {
    const userId = await requireWriter(ctx)

    const exercise = await ctx.db.get(args.id)
    if (!exercise || exercise.ownerId !== userId) throw new Error('Exercise not found')

    const favorite = await ctx.db
      .query('favorites')
      .withIndex('by_owner_exercise', (q) => q.eq('ownerId', userId).eq('exerciseId', args.id))
      .unique()
    if (favorite) await ctx.db.delete(favorite._id)

    if (await isInUse(ctx, userId, args.id)) {
      await ctx.db.patch(args.id, { archivedAt: Date.now() })
      return { archived: true }
    }
    await ctx.db.delete(args.id)
    return { archived: false }
  },
})

// Only its owner can use a custom exercise, so looking at their routines is enough.
async function isInUse(ctx: MutationCtx, userId: Id<'users'>, exerciseId: Id<'exercises'>) {
  const logged = await ctx.db
    .query('workoutExercises')
    .withIndex('by_exercise', (q) => q.eq('exerciseId', exerciseId))
    .first()
  if (logged) return true

  const routines = await ctx.db
    .query('routines')
    .withIndex('by_owner', (q) => q.eq('ownerId', userId))
    .take(LIMITS.routinesPerUser)
  for (const routine of routines) {
    const entries = await ctx.db
      .query('routineExercises')
      .withIndex('by_routine', (q) => q.eq('routineId', routine._id))
      .take(LIMITS.exercisesPerRoutine)
    if (entries.some((e) => e.exerciseId === exerciseId)) return true
  }
  return false
}

// One-time seeding of the built-in library (run: npx convex run exercises:seed).
// internalMutation = not callable from the app, only by us/other server code.
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query('exercises')
      .withIndex('by_owner', (q) => q.eq('ownerId', undefined))
      .first()
    if (existing) return 'Already seeded — skipped.'

    for (const exercise of BUILT_IN_EXERCISES) {
      await ctx.db.insert('exercises', { ...exercise, isCustom: false })
    }
    return `Seeded ${BUILT_IN_EXERCISES.length} exercises.`
  },
})
