// The first-visit slideshow. Screenshots are the real app with made-up data; see
// "First-visit guide" in docs/backlog.md for retaking them when a screen changes.
export type Slide = { image: string; alt: string; title: string; body: string; steps: string[] }

export const SLIDES: Slide[] = [
  {
    image: '/tour/log.webp',
    alt: 'A workout in progress, with weight and reps filled in for each set',
    title: 'Log a workout',
    body: 'Keep Swole open while you train and record each set as you finish it.',
    steps: [
      'On Workout, tap Start Empty Workout, then Add Exercise',
      'Type the weight and reps, or use the plus and minus buttons',
      'Tap the tick when a set is done. Your rest timer starts by itself',
      'Tap Finish at the end. Only ticked sets are saved',
    ],
  },
  {
    image: '/tour/details.webp',
    alt: 'An incline exercise with a bench angle, left and right reps and a comment',
    title: 'Make every set count',
    body: 'Record how you did it, not just how much.',
    steps: [
      'Tap a set’s number to mark it W for warm-up, again for F, to failure',
      'L/R Unilateral counts each arm or leg separately',
      'Incline exercises have a bench angle',
      'Comment leaves a private note, shown next time you do that exercise',
    ],
  },
  {
    image: '/tour/library.webp',
    alt: 'A saved routine in the Library',
    title: 'Build routines once',
    body: 'Save the workouts you repeat, and start each one with last time’s numbers already filled in.',
    steps: [
      'Library → Routines: choose your exercises and sets',
      'Your routines then appear on Workout, ready to start',
      'Library → Exercises: browse them all, or add your own',
    ],
  },
  {
    image: '/tour/history.webp',
    alt: 'Finished workouts listed in History',
    title: 'See yourself improve',
    body: 'Every finished workout is kept, and Swole spots your personal records for you.',
    steps: [
      'History → Workouts: tap one for every set you did',
      'History → Records: your best lifts',
      'History → Calendar: the days you trained',
      'Profile → Workout Journal: everything you wrote',
    ],
  },
  {
    image: '/tour/nutrition.webp',
    alt: 'The last seven days, and what’s left of today’s calories and macros',
    title: 'Eat for your goal',
    body: 'The goal you just picked sets your daily calories, protein, carbs and fat.',
    steps: [
      'Nutrition: search for a food, then add it again in one tap',
      'Watch the day fill up against your target',
      'Change your goal or your numbers whenever you like',
    ],
  },
  {
    image: '/tour/friends.webp',
    alt: 'The friends leaderboard for this week',
    title: 'Train with your people',
    body: 'You earn points for the days you train, so showing up beats lifting heaviest.',
    steps: [
      'Friends: tap + to add someone by username',
      'Board: this week’s ranking, for friends and clans',
      'Chats: message friends and challenge them',
      'Train two weeks in a row for your first streak badge',
    ],
  },
  {
    image: '/tour/share.webp',
    alt: 'A workout photo card ready to save',
    title: 'Show it off',
    body: 'Turn any workout into a post or a picture.',
    steps: [
      'Add a photo to an exercise and it becomes your cover',
      'Share to Feed: you choose friends only, or everyone',
      'Share as Photo: save a card for Stories or chats',
    ],
  },
]
