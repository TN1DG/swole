import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { authTables } from '@convex-dev/auth/server'
import { customThemeValidator } from './themeValidators'

// The whole database is described here. Convex generates TypeScript types
// from this file, so queries/mutations and even the React components know
// the exact shape of every document.
export default defineSchema({
  // Tables Convex Auth needs (users, sessions, accounts, ...).
  ...authTables,

  // One per user; app-level settings + body stats for the TDEE calculator.
  profiles: defineTable({
    userId: v.id('users'),
    displayName: v.optional(v.string()),
    unitPreference: v.union(v.literal('kg'), v.literal('lb')),
    heightCm: v.optional(v.number()),
    weightKg: v.optional(v.number()),
    age: v.optional(v.number()),
    sex: v.optional(v.union(v.literal('male'), v.literal('female'))),
    activityLevel: v.optional(
      v.union(
        v.literal('sedentary'),
        v.literal('light'),
        v.literal('moderate'),
        v.literal('active'),
        v.literal('very_active'),
      ),
    ),
    // Lowercase, unique — how friends find you.
    username: v.optional(v.string()),
    // Opt-in: anyone (not just accepted friends) can view your workout history.
    workoutsPublic: v.optional(v.boolean()),

    // Lifetime count of workouts this account has STARTED, checked against
    // LIMITS.workoutsPerUser in workouts.ts:start. A counter rather than a
    // COUNT(*): the check runs on every start, and counting rows would mean
    // reading up to the cap each time — more expensive than the abuse it
    // guards against.
    //
    // Deliberately never decremented. It measures rows this account has caused
    // to exist, which is what's being rationed; refunding on delete would hand
    // back an unlimited create/delete cycle. Optional, so accounts predating it
    // start at 0 and get the full allowance.
    workoutsStarted: v.optional(v.number()),

    // Count of *completed* workouts, maintained by workouts.finish and
    // history.deleteWorkout. Distinct from workoutsStarted above, which is an
    // abuse ration and never decrements — this one is a user-facing stat and
    // has to track deletions.
    //
    // It exists so profiles.getMine can show a lifetime total without reading
    // every workout row to count them, which is what it used to do and what
    // made that query grow without bound. Backfilled by
    // migrations:backfillWorkoutCounts.
    workoutsCompleted: v.optional(v.number()),
    // Set once the welcome carousel is completed (or backfilled for pre-existing
    // accounts) — gates whether OnboardingGate shows the carousel or the app.
    onboardedAt: v.optional(v.number()),
    // Which first-visit tab tips have been dismissed, so they show at most once.
    seenTips: v.optional(v.array(v.string())),
    // Version of the newest "What's new" popup this user has dismissed (see
    // src/features/releases/releaseNotes.ts). Absent means they've never
    // dismissed one — which is not the same as "show them nothing", since
    // whether to show also depends on whether the account predates the
    // release. Stored per-account rather than in localStorage so it doesn't
    // reappear on every device, matching seenTips above.
    lastSeenRelease: v.optional(v.string()),
    // Single global target for the History calendar's daily rings.
    dailyVolumeGoalKg: v.optional(v.number()),
    // Swole Points: earned per distinct training day (see convex/fitness.ts
    // and convex/points.ts), spent and won via challenges.
    //
    // Invariant, holding from the scoring rework forward:
    //   pointsBalance == sum(workouts.pointsAwarded) - challenge spend
    // Balances predating that rework are grandfathered rather than
    // re-derived — they may already be escrowed in a live challenge, and
    // recalculating could take points off someone mid-wager.
    pointsBalance: v.optional(v.number()),
    // Uploaded + cropped on the client (see src/features/profile/
    // AvatarUploadDialog.tsx). Visible to the owner and their friends only.
    avatarStorageId: v.optional(v.id('_storage')),
    // Chosen cut/bulk/maintain/recomp target — selected from the Stats
    // page's goal cards (convex/fitness.ts GOALS), which is what routes into
    // the Caloric Consistency page. Absent means the user has never picked
    // one; callers fall back to 'maintain'.
    nutritionGoal: v.optional(
      v.union(v.literal('maintain'), v.literal('cut'), v.literal('bulk'), v.literal('recomp')),
    ),
    // A daily calorie target the user typed themselves, replacing what their
    // goal would suggest (fitness.ts:resolveCalorieTarget). Absent means follow
    // the goal; choosing a goal clears it.
    calorieTargetOverride: v.optional(v.number()),
    // Any of the breakdown the user typed by hand. A missing field follows the
    // suggestion for their target (fitness.ts:resolveMacroTargets). Only ever set
    // alongside calorieTargetOverride, and cleared with it.
    macroTargetOverride: v.optional(
      v.object({
        proteinG: v.optional(v.number()),
        carbsG: v.optional(v.number()),
        fatG: v.optional(v.number()),
        fiberG: v.optional(v.number()),
      }),
    ),
    // One of convex/themePresets.ts. A plain string rather than a union so that
    // adding a preset never needs a schema change; setThemePreset validates it,
    // and the client falls back to the default for anything it doesn't know.
    // 'custom' means customTheme below.
    themePreset: v.optional(v.string()),
    // Set while the app follows the phone's light/dark setting: the theme for
    // whichever of the two themePreset isn't. Absent means always themePreset.
    themeOther: v.optional(v.string()),
    // The user's own theme. Kept when they pick a preset, so they can go back to it.
    customTheme: v.optional(customThemeValidator),
    // Chat notifications say who but not what, for a more private lock screen.
    pushHideMessageText: v.optional(v.boolean()),
    // Training alerts (convex/trainingAlerts.ts). Absent means on.
    shareTrainingAlerts: v.optional(v.boolean()),
    receiveTrainingAlerts: v.optional(v.boolean()),
    // When friends were last told this user is training; the cooldown's clock.
    lastTrainingAlertAt: v.optional(v.number()),
    // When this user last joined (or founded) a clan. A clan's CP counts what
    // its CURRENT members earned this month, so your month's points move with
    // you — this caps that at one clan per calendar month (see convex/clans.ts).
    lastClanJoinAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_username', ['username']),

  // ---------- social feed ----------

  // A shared workout — the unit of the feed. Denormalized hard, on purpose:
  // a page renders 20 of these, and history.summarizeWorkout costs ~1+2N
  // reads per workout, so re-deriving each one would be 200+ reads before a
  // single pixel. Everything under "snapshot" is copied at post time and
  // deliberately NOT kept in sync afterwards — a post is something you
  // published, not a live view of a workout you may since have edited.
  posts: defineTable({
    authorId: v.id('users'),
    createdAt: v.number(),
    // Chosen per post by the author; the composer preselects 'friends'.
    // Immutable after creation — see feed.ts:repost for why flipping this
    // later would turn every existing repost into a leak.
    visibility: v.union(v.literal('public'), v.literal('friends')),
    caption: v.optional(v.string()),
    photoStorageId: v.optional(v.id('_storage')),
    // Measured on the client after optimizing (src/lib/optimizeImage.ts), so a
    // photo's space is reserved before it loads. Absent on older posts.
    photoWidth: v.optional(v.number()),
    photoHeight: v.optional(v.number()),
    // The 1200×630 workout card a link to this post previews with when it
    // has no photo, rendered by the composer (public posts only; see
    // api/post-page.ts). Absent on older posts, which preview generically.
    cardStorageId: v.optional(v.id('_storage')),

    // Optional because a repost has no workout of its own, and because
    // history.deleteWorkout unlinks rather than destroying the post.
    workoutId: v.optional(v.id('workouts')),

    // ---- snapshot, copied from the workout at post time ----
    workoutName: v.optional(v.string()),
    workoutStartedAt: v.optional(v.number()),
    durationMs: v.optional(v.number()),
    volumeKg: v.optional(v.number()),
    setCount: v.optional(v.number()),
    prCount: v.optional(v.number()),
    // Bounded by LIMITS.exercisesPerWorkout (30), so this can't run away.
    exerciseNames: v.optional(v.array(v.string())),

    // Points at the ORIGINAL, never at another repost — repost() collapses
    // the chain, so the embed is at most one level deep and never nests.
    repostOfId: v.optional(v.id('posts')),

    // Denormalized counters, patched in the same mutation as the child row.
    // Never counted from rows: Convex has no count operator and
    // .collect().length is the anti-pattern its guidelines call out. Kept on
    // the post rather than a sibling table because the feed reads the post
    // anyway — splitting them adds a read per post without avoiding the
    // reactive invalidation that would motivate the split.
    //
    // If a post ever gets hot enough to see OCC retries, the escape hatch is
    // @convex-dev/aggregate or a sharded counter table.
    likeCount: v.number(),
    commentCount: v.number(),
    repostCount: v.number(),
  })
    // The Friends-feed merge stream. Prefix-usable: authorId alone also
    // serves "all my posts" and the account-deletion sweep.
    .index('by_author_createdAt', ['authorId', 'createdAt'])
    // The Discover stream, and the only index that reads visibility.
    .index('by_visibility_createdAt', ['visibility', 'createdAt'])
    // "have I already shared this workout?" + the unlink on workout deletion.
    .index('by_workout', ['workoutId'])
    // Deleting an original has to clean up everyone's reposts of it.
    .index('by_repostOf', ['repostOfId']),

  // One like. A row rather than a counter-only design because "did I like
  // this" has to be answerable per viewer.
  postLikes: defineTable({
    postId: v.id('posts'),
    userId: v.id('users'),
    createdAt: v.number(),
  })
    // "who liked this", and the cascade when a post is deleted.
    .index('by_post', ['postId'])
    // Serves both the per-post "did I like it" point lookup and, on the
    // userId prefix alone, "every like I ever left" for account deletion —
    // the same two-for-one shape as notifications' by_user_readAt.
    .index('by_user_post', ['userId', 'postId']),

  postComments: defineTable({
    postId: v.id('posts'),
    authorId: v.id('users'),
    text: v.string(),
    createdAt: v.number(),
  })
    // The thread, oldest-first; the postId prefix alone serves post deletion.
    .index('by_post_createdAt', ['postId', 'createdAt'])
    // Account deletion, the other direction: my comments on other's posts.
    .index('by_author', ['authorId']),

  // A user-filed report. There is deliberately no moderator UI and no query
  // over this table — reports are read from the Convex dashboard and emailed
  // to the owner, exactly like featureRequests.
  postReports: defineTable({
    postId: v.id('posts'),
    reporterId: v.id('users'),
    reason: v.string(),
    createdAt: v.number(),
  })
    .index('by_post', ['postId'])
    .index('by_reporter', ['reporterId']),

  // One-directional: blocking hides them from me, and does not tell them.
  // Deliberately not stored as a pair the way friendships are — the two
  // directions mean different things and are set independently.
  blockedUsers: defineTable({
    userId: v.id('users'), // the blocker
    blockedUserId: v.id('users'),
    createdAt: v.number(),
  })
    // Point lookup, and on the userId prefix "everyone I've blocked".
    .index('by_user_blocked', ['userId', 'blockedUserId'])
    // Account deletion, the other direction.
    .index('by_blocked', ['blockedUserId']),

  // A pending "add friend by username" request, until accepted or declined.
  friendRequests: defineTable({
    fromUserId: v.id('users'),
    toUserId: v.id('users'),
  })
    .index('by_to', ['toUserId'])
    .index('by_from', ['fromUserId'])
    .index('by_from_to', ['fromUserId', 'toUserId']),

  // One row per direction, so "my friends" is a single index read. Created
  // in a pair (both directions) when a friendRequest is accepted.
  friendships: defineTable({
    userId: v.id('users'),
    friendId: v.id('users'),
  })
    .index('by_user', ['userId'])
    .index('by_user_friend', ['userId', 'friendId']),

  // ---------- clans ----------
  // A group of up to LIMITS.clanMaxMembers players competing on CP: the Swole
  // Points its members EARNED this calendar month (UTC). Joined by invite code
  // only — there is no public directory, so no member identity reaches anyone
  // who wasn't handed the code. See convex/clans.ts.
  clans: defineTable({
    name: v.string(),
    // Lowercased name, for case-insensitive uniqueness.
    nameLower: v.string(),
    leaderId: v.id('users'),
    inviteCode: v.string(),
    // Denormalized so the cap check and the rankings never count rows.
    memberCount: v.number(),
    createdAt: v.number(),
  })
    .index('by_nameLower', ['nameLower'])
    .index('by_inviteCode', ['inviteCode']),

  // One row per member. At most one row per user — one clan each.
  clanMembers: defineTable({
    clanId: v.id('clans'),
    userId: v.id('users'),
    joinedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_clan_and_joinedAt', ['clanId', 'joinedAt']),

  // A clan's CP for one calendar month. Only points.ts:refreshClanSeason
  // writes `cp`, recomputing it from the members' stamped pointsAwarded, so it
  // can't drift from the balances it's derived from. Past months stay as
  // history.
  clanSeasons: defineTable({
    clanId: v.id('clans'),
    monthStart: v.number(),
    cp: v.number(),
  })
    .index('by_clan_and_monthStart', ['clanId', 'monthStart'])
    .index('by_monthStart_and_cp', ['monthStart', 'cp']),

  // ---------- clan chat (convex/clanChat.ts) ----------
  // Gated on CURRENT membership of the clan, never on friendship: clanmates
  // joined by invite code and needn't be friends.

  // A group-chat message. Reactions live on the row, as in `messages`: a clan
  // has at most LIMITS.clanMaxMembers people, each holding one reaction.
  clanMessages: defineTable({
    clanId: v.id('clans'),
    fromUserId: v.id('users'),
    // May be empty only when a photo is attached.
    text: v.string(),
    sentAt: v.number(),
    imageStorageId: v.optional(v.id('_storage')),
    imageWidth: v.optional(v.number()),
    imageHeight: v.optional(v.number()),
    reactions: v.optional(v.array(v.object({ userId: v.id('users'), emoji: v.string() }))),
  })
    .index('by_clanId_and_sentAt', ['clanId', 'sentAt'])
    .index('by_fromUserId', ['fromUserId']),

  // "Who's training?" — to the whole clan (no targetUserIds) or to picked
  // members. Both arrays are bounded by the clan's size.
  clanPings: defineTable({
    clanId: v.id('clans'),
    fromUserId: v.id('users'),
    sentAt: v.number(),
    targetUserIds: v.optional(v.array(v.id('users'))),
    goingUserIds: v.array(v.id('users')),
  })
    .index('by_clanId_and_sentAt', ['clanId', 'sentAt'])
    .index('by_fromUserId', ['fromUserId']),

  // The weekly race's result: whoever earned the most points in a calendar
  // week (UTC). Written once per (clan, week) by clanChat.awardWeeklyMvps.
  clanWeeklyMvps: defineTable({
    clanId: v.id('clans'),
    weekStart: v.number(),
    userId: v.id('users'),
    points: v.number(),
    daysTrained: v.number(),
  }).index('by_clanId_and_weekStart', ['clanId', 'weekStart']),

  // How far through their clan's chat a member has read.
  clanReads: defineTable({
    userId: v.id('users'),
    clanId: v.id('clans'),
    lastReadAt: v.number(),
  })
    .index('by_userId_and_clanId', ['userId', 'clanId'])
    .index('by_clanId', ['clanId']),

  // Retired: friend pings became training alerts. Nothing reads or writes these
  // rows any more except account deletion. See convex/pings.ts.
  gymPings: defineTable({
    fromUserId: v.id('users'),
    toUserId: v.id('users'),
    sentAt: v.number(),
    acknowledgedAt: v.optional(v.number()),
    linkedWorkoutId: v.optional(v.id('workouts')),
    // Sender dismissed the "start your workout?" banner for this ack.
    senderPromptDismissedAt: v.optional(v.number()),
  })
    .index('by_from_to', ['fromUserId', 'toUserId'])
    .index('by_to', ['toUserId'])
    .index('by_from', ['fromUserId']),

  // Built-in exercises have no ownerId; custom ones belong to a user.
  exercises: defineTable({
    ownerId: v.optional(v.id('users')),
    name: v.string(),
    muscleGroup: v.string(),
    equipment: v.optional(v.string()),
    isCustom: v.boolean(),
    // Deleted by its owner while workouts or routines still used it: hidden from
    // the library, kept so those keep their names. See exercises.ts:remove.
    archivedAt: v.optional(v.number()),
  }).index('by_owner', ['ownerId']),

  // A reusable workout template.
  routines: defineTable({
    ownerId: v.id('users'),
    name: v.string(),
    notes: v.optional(v.string()),
  }).index('by_owner', ['ownerId']),

  // Which exercises a routine contains, in order, with a target set count.
  routineExercises: defineTable({
    routineId: v.id('routines'),
    exerciseId: v.id('exercises'),
    position: v.number(),
    targetSets: v.number(),
  }).index('by_routine', ['routineId']),

  // One logged gym session.
  workouts: defineTable({
    ownerId: v.id('users'),
    name: v.string(),
    startedAt: v.number(), // ms since epoch (Date.now())
    endedAt: v.optional(v.number()), // undefined = still in progress
    notes: v.optional(v.string()),

    // Stamped by workouts.finish, which already walks every set to compute
    // them. Denormalized so the scoring and leaderboard reads never have to
    // re-walk workoutExercises -> sets: history.summarizeWorkout costs ~1+2N
    // reads per workout, and the leaderboard was paying that for every
    // workout of every friend on every render.
    //
    // Optional because rows finished before this shipped don't have them.
    // convex/migrations.ts backfills recent ones; older rows read as 0 and
    // nothing the UI shows ever sums them.
    volumeKg: v.optional(v.number()),
    setCount: v.optional(v.number()),
    prCount: v.optional(v.number()),

    // What this workout credited to profiles.pointsBalance. The unit of
    // account for the whole points system: a week's leaderboard score is a
    // SUM of this field over a date range, so a rank can never disagree with
    // the balance it came from. Only points.ts:reconcileWeek may write it.
    pointsAwarded: v.optional(v.number()),
    // Set once it's been decided whether to tell friends about this session.
    friendsAlertedAt: v.optional(v.number()),
  })
    .index('by_owner', ['ownerId'])
    // Every scoring read is "this owner, this date range". Prefix-usable, so
    // it also covers everything by_owner does.
    .index('by_owner_startedAt', ['ownerId', 'startedAt']),

  // A solved Cloudflare Turnstile challenge, waiting to be spent on one
  // sign-up. See convex/turnstile.ts for why this table has to exist at all:
  // verifying a token needs `fetch`, which only a Convex *action* has, but the
  // sign-up hook that must reject unverified accounts runs in a *mutation*.
  // This row is the handoff between the two.
  //
  // Keyed by email rather than by token so the mutation can find it knowing
  // only what sign-up knows. Single-use (deleted when spent) and short-lived,
  // so a solved challenge can't be banked or shared.
  signupChallenges: defineTable({
    email: v.string(), // normalized: trimmed + lowercased
    expiresAt: v.number(),
  }).index('by_email', ['email']),

  // An exercise inside a workout, in order.
  workoutExercises: defineTable({
    workoutId: v.id('workouts'),
    exerciseId: v.id('exercises'),
    position: v.number(),
    // See convex/workoutPhotos.ts. Set together or not at all.
    photoStorageId: v.optional(v.id('_storage')),
    photoWidth: v.optional(v.number()),
    photoHeight: v.optional(v.number()),
    // Bench incline in degrees, for this exercise in this session.
    benchAngle: v.optional(v.number()),
    // Each side counted separately: its sets carry repsLeft/repsRight.
    unilateral: v.optional(v.boolean()),
  })
    .index('by_workout', ['workoutId'])
    .index('by_exercise', ['exerciseId']),

  // Private comments on an exercise in a workout. See convex/journal.ts.
  journalEntries: defineTable({
    ownerId: v.id('users'),
    workoutId: v.id('workouts'),
    // May point at a deleted row: finishing drops exercises with no completed
    // sets but keeps what was written about them.
    workoutExerciseId: v.id('workoutExercises'),
    exerciseId: v.id('exercises'),
    exerciseName: v.string(), // survives a custom exercise being deleted
    text: v.string(),
    updatedAt: v.number(),
  })
    .index('by_ownerId', ['ownerId'])
    .index('by_workoutId', ['workoutId'])
    .index('by_workoutExerciseId', ['workoutExerciseId']),

  // A single set: "100 kg x 5 reps".
  sets: defineTable({
    workoutExerciseId: v.id('workoutExercises'),
    setNumber: v.number(),
    weightKg: v.number(),
    reps: v.number(),
    // Set together, on unilateral exercises only. `reps` is then the weaker side
    // (fitness.ts:weakerSide), so records never credit more than both sides can
    // do; volume adds the two (fitness.ts:setVolumeKg).
    repsLeft: v.optional(v.number()),
    repsRight: v.optional(v.number()),
    isWarmup: v.boolean(),
    completed: v.boolean(),
    // Taken to failure. Reps may be left at 0 ("forgot to count"), in which
    // case `finish` writes an estimate into `reps` and sets `repsEstimated`.
    // Mutually exclusive with isWarmup.
    toFailure: v.optional(v.boolean()),
    // `reps` is Swole's guess, not what was logged. Counts toward volume,
    // never toward personal records.
    repsEstimated: v.optional(v.boolean()),
  }).index('by_workoutExercise', ['workoutExerciseId']),

  // Exercises a user has starred, for the Favorites page.
  favorites: defineTable({
    ownerId: v.id('users'),
    exerciseId: v.id('exercises'),
  })
    .index('by_owner', ['ownerId'])
    .index('by_owner_exercise', ['ownerId', 'exerciseId']),

  // A user-submitted feature suggestion, emailed to the app owner on submit.
  featureRequests: defineTable({
    userId: v.id('users'),
    text: v.string(),
  }).index('by_user', ['userId']),

  // One reflection per finished workout: what would have helped.
  workoutFeedback: defineTable({
    workoutId: v.id('workouts'),
    userId: v.id('users'),
    reasons: v.array(v.string()), // subset of REASON_OPTIONS, validated server-side
    note: v.optional(v.string()),
  })
    .index('by_workout', ['workoutId'])
    .index('by_user', ['userId']),

  // Free-text chat between friends. Same shape/index style as gymPings —
  // both are one-directional events between a friend pair, and the chat
  // thread reads them the same way (both directions, merged).
  messages: defineTable({
    fromUserId: v.id('users'),
    toUserId: v.id('users'),
    // May be empty only when a photo is attached (messages.ts:send).
    text: v.string(),
    sentAt: v.number(),
    imageStorageId: v.optional(v.id('_storage')),
    imageWidth: v.optional(v.number()),
    imageHeight: v.optional(v.number()),
    // On the message rather than in its own table because chat is 1:1, so each
    // person holds at most one reaction and this can never exceed two entries.
    // It also means a thread needs no extra read per message to show them.
    reactions: v.optional(v.array(v.object({ userId: v.id('users'), emoji: v.string() }))),
  })
    .index('by_from_to', ['fromUserId', 'toUserId'])
    .index('by_to', ['toUserId'])
    .index('by_from', ['fromUserId']),

  // How far through a friend's thread I've read. One row per (viewer,
  // friend) — deliberately NOT per-message read receipts, which would cost a
  // row per message to answer the one question the UI actually asks ("is
  // there anything new from this friend?").
  threadReads: defineTable({
    userId: v.id('users'), // the reader
    friendId: v.id('users'),
    lastReadAt: v.number(),
  }).index('by_user_friend', ['userId', 'friendId']),

  // One device that has agreed to receive push notifications (see convex/push.ts).
  pushSubscriptions: defineTable({
    userId: v.id('users'),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    createdAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_endpoint', ['endpoint']),

  // ---------- Spotify (convex/spotify.ts) ----------

  // A user's linked Spotify account. The tokens never leave the server: no
  // public function returns this row. `pollToken` identifies the one poll
  // loop allowed to run for this user (see convex/spotifyApi.ts), so starting
  // a new loop retires any older one.
  spotifyConnections: defineTable({
    userId: v.id('users'),
    spotifyUserId: v.string(),
    displayName: v.string(),
    accessToken: v.string(),
    refreshToken: v.string(),
    expiresAt: v.number(),
    pollToken: v.optional(v.string()),
  }).index('by_userId', ['userId']),

  // An OAuth `state` handed to Spotify, waiting for the callback. Single use,
  // and only honoured for 10 minutes.
  spotifyOAuthStates: defineTable({
    userId: v.id('users'),
    state: v.string(),
    createdAt: v.number(),
  })
    .index('by_state', ['state'])
    .index('by_userId', ['userId']),

  // What a connected user is playing during their active workout, written by
  // the poll loop. Exists only while they're working out with Spotify on, so
  // it's high-churn and kept apart from the connection row.
  spotifyNowPlaying: defineTable({
    userId: v.id('users'),
    trackId: v.string(),
    trackName: v.string(),
    artists: v.string(),
    albumArtUrl: v.optional(v.string()),
    trackUrl: v.string(),
    contextUrl: v.optional(v.string()),
    contextType: v.optional(v.string()),
    isPlaying: v.boolean(),
    updatedAt: v.number(),
  }).index('by_userId', ['userId']),

  // In-app notifications. convex/push.ts also sends most of these to devices.
  // One generalized table rather than a bespoke reactive query per feature,
  // which is the pattern friends.ts grew organically and which
  // doesn't scale to a cross-cutting concern like this.
  notifications: defineTable({
    userId: v.id('users'), // recipient
    kind: v.union(
      v.literal('friend_request_received'),
      v.literal('friend_request_accepted'),
      v.literal('friend_training'),
      // Retired with pings; old rows only, hidden from every query.
      v.literal('ping_received'),
      v.literal('workout_finished_after_ping'),
      v.literal('post_liked'),
      v.literal('post_commented'),
      v.literal('post_reposted'),
    ),
    fromUserId: v.id('users'), // who caused it
    createdAt: v.number(),
    readAt: v.optional(v.number()), // unset = unread
    // Only set for the kinds that need them, so the banner can deep-link.
    pingId: v.optional(v.id('gymPings')),
    workoutId: v.optional(v.id('workouts')),
    postId: v.optional(v.id('posts')),
    // How many people this notice stands for after coalescing, so a busy
    // post says "X and 4 others" instead of burying everything else in the
    // 3-slot banner stack. Unset means 1.
    count: v.optional(v.number()),
  })
    // Serves both "my unread" (eq userId + eq readAt undefined) and
    // "all mine" (userId prefix only, for account deletion).
    .index('by_user_readAt', ['userId', 'readAt'])
    // The inbox, in the order things happened.
    .index('by_userId', ['userId'])
    // Retiring a session's training alerts when it ends.
    .index('by_workoutId', ['workoutId'])
    // Only used by account deletion, to clear the notices a departing user
    // left in other people's banners (which would otherwise render as
    // "Someone" once their user document is gone).
    .index('by_fromUser', ['fromUserId']),

  // A friend-vs-friend consistency-streak wager, started from the ping
  // thread. Points are escrowed off both balances as soon as each side
  // commits (propose/accept), not just at resolution — see convex/challenges.ts.
  challenges: defineTable({
    challengerId: v.id('users'),
    opponentId: v.id('users'),
    status: v.union(
      v.literal('pending'),
      v.literal('active'),
      v.literal('resolved'),
      v.literal('declined'),
      v.literal('cancelled'),
    ),
    weeks: v.number(),
    wagerPoints: v.number(),
    createdAt: v.number(),
    startedAt: v.optional(v.number()), // set on accept
    endsAt: v.optional(v.number()), // startedAt + weeks * WEEK_MS
    resolvedAt: v.optional(v.number()),
    winnerId: v.optional(v.id('users')), // absent + resolved = tie
    challengerStreakWeeks: v.optional(v.number()),
    opponentStreakWeeks: v.optional(v.number()),
  })
    .index('by_challenger', ['challengerId'])
    .index('by_opponent', ['opponentId'])
    .index('by_status_endsAt', ['status', 'endsAt']),

  // One logged food item for a day, from a manual entry or an AI-analyzed
  // photo — the Caloric Consistency page's "today's information". Fields
  // below `status` are optional because a freshly-created `pending` photo
  // row has none of them yet; they're filled in by nutrition.ts:saveAnalysis
  // once the AI call returns.
  foodLogs: defineTable({
    ownerId: v.id('users'),
    loggedAt: v.number(), // ms since epoch; shown by the viewer's local day (nutrition.ts:getDay)
    source: v.union(v.literal('manual'), v.literal('photo')),
    status: v.union(v.literal('pending'), v.literal('complete'), v.literal('failed')),
    // Only while `pending`. Nothing ever displays a food photo, so the blob is
    // freed as soon as analysis finishes either way (see nutrition.ts).
    photoStorageId: v.optional(v.id('_storage')),
    description: v.optional(v.string()), // AI's guess at the food
    calories: v.optional(v.number()),
    proteinG: v.optional(v.number()),
    carbsG: v.optional(v.number()),
    fatG: v.optional(v.number()),
    fiberG: v.optional(v.number()),
    // Set when the entry came from the food database (nutrition.ts:logFood):
    // which food, and how many of its servings. The macros above are already
    // scaled by `servings`. Absent on hand-typed and photo entries.
    foodId: v.optional(v.id('foodDatabase')),
    servings: v.optional(v.number()),
  })
    // "today's entries" (owner + a loggedAt range) and, on the owner prefix
    // alone, "every entry this account ever created" for account deletion.
    .index('by_owner_loggedAt', ['ownerId', 'loggedAt']),

  // A reference food with known macros, seeded from convex/foodSeedData.ts
  // plus the regional lists (see foodSeed.ts:ALL_SEED_FOODS and its seed,
  // which only ever adds missing names) so manual logging can search
  // for a food by name instead of typing its macros from scratch — a free
  // alternative to the AI photo-estimate path for common items.
  foodDatabase: defineTable({
    name: v.string(),
    category: v.string(),
    calories: v.number(),
    proteinG: v.number(),
    carbsG: v.number(),
    fatG: v.number(),
    fiberG: v.number(),
  }).searchIndex('search_name', { searchField: 'name' }),

  // Cached best-ever numbers per user+exercise so PR checks are one read.
  personalRecords: defineTable({
    ownerId: v.id('users'),
    exerciseId: v.id('exercises'),
    bestWeightKg: v.number(),
    bestWeightReps: v.number(), // reps on the heaviest set (for "100kg x 5" display)
    bestEst1rm: v.number(), // Epley: weight * (1 + reps/30)
    achievedAt: v.number(),
    workoutId: v.id('workouts'),
  })
    .index('by_owner', ['ownerId'])
    .index('by_owner_exercise', ['ownerId', 'exerciseId']),
})
