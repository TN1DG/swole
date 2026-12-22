// What the "What's new" popup shows after an update.
//
// The notes live in the bundle, not the database, so they ship in the same
// deploy as the changes they describe — there's no way to release code and
// forget to publish its notes, or vice versa.
//
// To add a release: put a new entry at the TOP of RELEASES with a version
// nobody has seen before. That's all — every user whose account predates
// `releasedAt` gets the popup once, then never again.

export type Release = {
  /** Stored per-user once dismissed, so it must be unique per release. */
  version: string
  /** Month is 0-indexed: Date.UTC(2026, 6, 28) is 28 July 2026. */
  releasedAt: number
  /** One or two plain sentences — what this update is *for*. */
  summary: string
  /** The list. User-facing language, not commit subjects. */
  changes: string[]
}

/**
 * When the first-visit guide shipped (release 1.8.0). Accounts made after it get
 * the guide; older ones get the popup below instead. SET THIS TO THE REAL DATE
 * when promoting to main, or accounts made in between get neither.
 */
export const GUIDE_RELEASED_AT = Date.UTC(2026, 11, 20)

// Newest first.
//
// Typed as a non-empty tuple so `CURRENT_RELEASE` below is a `Release` rather
// than `Release | undefined`. There has always been at least one release and
// deleting the last one would be meaningless, so the invariant belongs in the
// type instead of being re-checked at every use.
export const RELEASES: [Release, ...Release[]] = [
  {
    version: '1.10.0',
    // Set to the real date when promoting to main.
    releasedAt: Date.UTC(2026, 11, 22),
    summary: 'Fix anything you’ve logged, and a tab bar that sits lower.',
    changes: [
      'Edit finished workouts: change the name, weights and reps, or add and remove sets and exercises. Your records and points update to match.',
      'The tab bar floats lower, with pages scrolling behind it. On iPhone, remove Swole from your home screen and add it again for the best fit.',
      'Routines: duplicate or delete one from its ⋮ menu.',
      'Rename a workout while you’re doing it: tap its name.',
      'Delete exercises you’ve added. Past workouts keep them.',
      'Edit the caption on a post, and comments in your Workout Journal.',
      'Unblock people from Profile.',
    ],
  },
  {
    version: '1.9.0',
    // Set to the real date when promoting to main.
    releasedAt: Date.UTC(2026, 11, 20),
    summary: 'Make Swole look the way you want: 13 new themes, light mode, and your own colours.',
    changes: [
      'New dark themes: Blackout, Arcade, Dusk, Midnight, Mocha and Frost.',
      'Light mode, with three light themes: Chalk, Oat and Blossom.',
      'Whole new looks that change the lettering, corners and outlines too: Fight Night, Plates, Logbook and Scoreboard.',
      'Match my phone: one light and one dark theme, switching when your phone does.',
      'Make your own: pick every colour, the lettering, corners, outlines, card style, progress bars and background. Swole keeps all text readable whatever you choose.',
      'Find it all under Profile → Appearance. Pictures you share still look like Swole.',
    ],
  },
  {
    version: '1.8.0',
    releasedAt: GUIDE_RELEASED_AT,
    summary: 'More detail for every exercise, a private journal, and saved pictures that include your photo.',
    changes: [
      'Comment on any exercise during or after a workout. Only you can see comments, and they all collect in your new Workout Journal, under Profile.',
      'Your comments come back when you need them: next time you do that exercise, what you wrote is at the top of it.',
      'Faster food logging: add your usual foods in one tap, copy a previous day, or quick add a rough number. Tap an entry to fix it, and undo if you slip.',
      'Thousands more foods, including grilled plantain (boli), fried plantain (dodo), tagines, callaloo, injera, pho and bibimbap. Search also shows the closest foods when there’s no exact match.',
      'Nutrition now shows what you have left today and your last 7 days. Tap a day to fill in what you missed.',
      'Fixed: your food diary now starts a new day at your own midnight.',
      'Training one side at a time? Tap L/R Unilateral on an exercise to log left and right reps. Both sides count toward your volume, and your weaker side sets your records.',
      'Incline exercises now have a bench angle.',
      'Fixed: pictures saved from Share as Photo were missing your workout photo.',
      'New here, or want a refresher? Profile → How to use Swole walks you through the app.',
    ],
  },
  {
    version: '1.7.0',
    releasedAt: Date.UTC(2026, 11, 4),
    summary: 'Photos for your workouts, automatic gym alerts, and a screen that stays put while you type.',
    changes: [
      'Add a photo to any exercise, during a workout or afterwards, portrait or landscape. The first one becomes the cover on your workout card.',
      'Workout cards are now compact, and Share as Photo has new Portrait and Landscape cards that fit long sessions.',
      'Friends are told you are in the gym when you complete your first set, so friend pings are gone. Both directions have a switch under Profile.',
      'The app no longer jumps around when the keyboard opens, and the tab bar gets out of the way while you type.',
      'Plus and minus buttons for weight and reps, a rest timer that stays in view, and new icons throughout.',
      'Finished workouts are named after what you trained, like Chest & Triceps, unless you named them yourself.',
    ],
  },
  {
    version: '1.6.0',
    releasedAt: Date.UTC(2026, 10, 4),
    summary: 'Chat now feels like texting, and the app is yours to personalise.',
    changes: [
      'Conversations are full screen, with photos, an emoji picker, reactions, typing indicators and read receipts. Friends is now your list of chats, latest first.',
      'Pick a colour theme under Profile → Appearance. It follows you to every device.',
      'Set your own daily calories and macros: tap Edit on the Calories tile in Nutrition. You get a suggested breakdown for your new number, and you can change any of it.',
      'You can now change your username as well as your display name from Profile.',
      'Notifications: turn them on under Profile to hear about messages, pings, challenges and more while the app is closed. On iPhone, add Swole to your Home Screen first.',
      'Photos upload faster and load faster, and ones you have already seen load instantly. Location data is now removed from every photo before it leaves your phone.',
    ],
  },
  {
    version: '1.5.0',
    releasedAt: Date.UTC(2026, 8, 4),
    summary: 'Track what you eat, and Routines and Exercises now share one Library tab.',
    changes: [
      'New Nutrition tab: log food by hand, or snap a photo and let AI estimate the calories and macros. Tracked against the goal you set on My Stats.',
      'Routines and Exercises are now one Library tab with a switch at the top — nothing you had is gone, it just freed up a nav slot for Nutrition.',
      'A bell in the header now shows a dot when you have unread notifications, so you can check without opening a page.',
    ],
  },
  {
    version: '1.4.0',
    releasedAt: Date.UTC(2026, 6, 28),
    summary: 'The feed is here — share a workout with a photo, and see what everyone else is lifting.',
    changes: [
      'Finish a workout, open it, and tap "Share to Feed". Add a photo and a caption if you want.',
      'You choose who sees each post: Friends only, or Everyone. Friends only is the default, and you pick per post — it is not an account-wide setting.',
      'Like, comment, and repost. Only public posts can be reposted, because your friends are not the original poster\'s friends.',
      'Find it under Friends, on the new Feed tab. "Friends" shows people you have added; "Discover" shows public posts from everyone.',
      'There is now a proper notifications page at the top of the banner stack, so likes and comments do not bury your friend requests.',
      'You can report a post or block someone from the "…" menu on any post.',
    ],
  },
  {
    version: '1.3.0',
    releasedAt: Date.UTC(2026, 6, 28),
    summary:
      'Points are rebuilt around how often you train, not how much you lift. Your number will look very different — that is the change, not a bug.',
    changes: [
      'You now earn points for each DAY you train, not each workout. Three sessions on a Tuesday counts once. The third day of the week is worth the most, so getting from two days to three is the big jump.',
      'Lifting heavy still helps, but it is capped. Volume and PRs together can add at most 50 points against a possible 80 from turning up — so nobody out-lifts a more consistent friend any more.',
      'Weeks now run Monday to Sunday, and the leaderboard has a This week / This month toggle. There is a real deadline instead of a window that slid around with you.',
      'Points and your coin balance are the same thing now. Spending on a challenge no longer changes your leaderboard place — the board ranks what you earned, not what you have left.',
      'Your scores will drop from the thousands to the tens. Old points were raw kilograms; these are actual points, and roughly 195 is a perfect week.',
      'Your existing coin balance is untouched.',
    ],
  },
  // 1.1.0 was folded into this entry a couple of hours after it shipped,
  // rather than left as its own release — almost nobody had seen the popup
  // yet, and two notices back to back reads worse than one combined list.
  {
    version: '1.2.0',
    releasedAt: Date.UTC(2026, 6, 28),
    summary:
      'Share your workout with no background, a proper Swole coin, and a batch of phone fixes.',
    changes: [
      'Share images can now be transparent. Pick "Transparent" on the share screen and you get just the stats with no card behind them — drop it straight onto any photo.',
      'The points coin is now an actual coin: a horse at full gallop with a gold mane and tail, and "Hustlers don\'t stop they keep goooooooing" around the rim. It replaces the emoji that looked different on every phone.',
      'Profile pictures work. If you uploaded one and only ever saw your initial, it should appear now — no need to upload it again.',
      'In chat, Ping and Challenge moved above the message box, and the message box no longer hides behind the tab bar when you scroll.',
      'Logging sets on a phone is less fiddly: the weight and reps boxes are wider, and long exercise names no longer push the screen sideways.',
      'Friends list shows more of everyone’s name, and removing a friend now asks you to confirm first.',
    ],
  },
]

export const CURRENT_RELEASE = RELEASES[0]

/**
 * Whether to show `release` to this user.
 *
 * The `memberSince` check is the non-obvious half: someone who signed up
 * after a release shipped never used the version before it, so "what's new"
 * would be their first-ever look at the app described as a change. New users
 * get the welcome carousel instead.
 */
export function shouldShowRelease({
  release,
  lastSeenRelease,
  memberSince,
}: {
  release: Release
  lastSeenRelease: string | null
  memberSince: number
}): boolean {
  if (lastSeenRelease === release.version) return false
  return memberSince < release.releasedAt
}
