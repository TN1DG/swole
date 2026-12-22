# Backlog

**As of 2026-08-13, the work queue lives in [GitHub Issues](https://github.com/TN1DG/swole/issues), not in this file.**

A prose list is good for a human picking up context and useless as a queue —
there is nothing to claim, assign, block, or close. Every actionable item that
was numbered here is now an issue. This file keeps what is *not* issue-shaped:
the current state, the behaviours that are deliberate, and the gotchas worth
re-reading before you start.

Companion to `docs/new-features-progress.md` (the wave-by-wave *why* behind
shipped features), `docs/domain-and-environments-plan.md` (deploy pipeline,
domain, preview environments), `docs/security-audit.md` (the `convex/` audit and
the Turnstile runbook), and `docs/project-review-2026-08-13.md` (repo, CI, and
architecture review).

---

## On `dev`, not promoted: tab bar and editing (1.10.0)

- **Tab bar floats lower, with pages scrolling behind it.** It floated ~96px up on installed iPhones: iOS 26
  leaves a ~62px strip under a `black-translucent` app
  ([WebKit 313800](https://bugs.webkit.org/show_bug.cgi?id=313800)) and we added the
  home indicator inset on top. `bottomStrip` in `src/lib/appViewport.ts` detects it.
  Use `--app-safe-bottom`, never `env(safe-area-inset-bottom)`, and
  `--app-nav-space` for anything pinned to the bottom of a page.
- **Status bar style is now `default`**: iOS paints the status bar with `theme-color`,
  which follows the header, and starts the page below it, which should avoid the strip.
  iOS reads the style only when the icon is added, so existing installs must re-add it;
  until then light themes show their accent behind the clock.
  **Not yet checked on a real iPhone.**
- **Finished workouts can be edited** (`history.updateWorkout`): one mutation that
  recomputes records and points. Feed posts keep the snapshot they were shared with.
- **Deleting a custom exercise that's in use archives it** (`exercises.archivedAt`).
- Still can't be edited or deleted, on purpose for now: sent chat messages. Feed
  comments can be deleted but not edited.

---

## Release 1.8.0, live since 2026-12-20 (PRs #69 → staging, #70 → production)

`dev` is ahead only by the Spotify feature, so promote by cherry-picking.

- **Saved pictures lost the workout photo** (#68). The exporter had to `fetch()`
  a `blob:` URL, which the production CSP's `connect-src` refuses; dev serves no
  CSP, so it only broke once deployed. Cards now use `data:` URLs
  (`useCoverBlob`). Still needs a check on a real iPhone and Android phone.
- **Workout Journal** (`convex/journal.ts`): private comments per exercise, in
  their own table so no friend or feed query can return one. The last one comes
  back on the exercise's card next time (`journal.remindersFor`), word for word;
  training it again without commenting retires it.
- **Bench angle** on exercises with "incline" in the name, and **unilateral**
  sets (`repsLeft`/`repsRight`). `reps` holds the weaker side, which is what
  records use. Volume adds both, so always sum it with `fitness.ts:setVolumeKg`.
- **Nutrition page rebuilt around repeat logging** (`src/features/nutrition/`):
  usuals, copy a day, 7-day strip, edit and undo. Days are the viewer's local
  ones: the client sends the boundaries to `nutrition.getDay`/`getWeek`.
  On purpose: going over is never red, blank days never count as 0 kcal, and
  there's no streak to lose.
  `nutrition.getToday` is only kept for installed copies that haven't updated.
- **Food database grown for the diaspora**: sources, licences and known gaps are in
  `my_data_sets/regional/SOURCES.md`. Search runs on the server (`foods.search`).
  Production and staging are both seeded. After adding foods, seed each by hand
  (`npx convex run seed:seedAll --prod`, or `--preview-name staging`): the staging
  build's `--preview-run` did not add the new ones.
- **First-visit guide** (`src/features/tour/`): slides, then a live tour that
  points at `data-tour` attributes, then a second one on the first exercise.

`GUIDE_RELEASED_AT` in `releaseNotes.ts` is the real release date. It decides who
counts as a new user, so leave it alone.

### First-visit guide: retaking the screenshots

`public/tour/*.webp` are 780×720 crops (390×360 at 2×) of the real app. Retake
one when its screen changes noticeably. Use a local backend
(`CONVEX_AGENT_MODE=anonymous npx convex dev`) and a made-up account, never real
users' data.

---

## Where we left off (2026-12-04)

**Production (`main`) and `staging` are identical** as of PR #67, merged
2026-12-04. `dev` is ahead of both only by the Spotify feature (see below).

Shipped in this round (PRs #64, #65, #66 → staging, #67 → production):

- **Keyboard:** one `AppShell` sized to the visual viewport
  (`src/lib/appViewport.ts`), so the keyboard shortens the app instead of panning
  it. The tab bar hides while typing; sheets and dialogs sit above the keyboard.
  The exercise picker is a full-height panel pinned to the *top*
  (`SearchPickerSheet`) and doesn't raise the keyboard by itself on touch.
- **Training alerts replace friend pings** (`convex/trainingAlerts.ts`): friends
  are told on your first completed set, at most once per 3 hours. There's a switch
  on each side, both default on, and alerts retire when the workout ends. A
  friend's page shows "In the gym now". Clan pings were kept.
- **Exercise photos** (`convex/workoutPhotos.ts`): one per exercise, added during
  or after a workout. The first is the workout's cover on the compact,
  fixed-height `WorkoutCard`. Share gained Portrait (4:5) and Landscape (16:9)
  cards (`RectCard`).
- **Workout names:** finishing renames an automatically named workout from the
  muscles trained ("Chest & Triceps", "Full Body"). See `nameFromMuscles` in
  `convex/fitness.ts`.
- **Polish:**
  - Phosphor duotone icons, generated into `src/components/icons.tsx` by
    `scripts/generate-icons.mjs`.
  - One slim notice line, and none mid-workout.
  - A pinned rest timer and ±2.5 kg / ±1 rep steppers on the current set.
  - Loading placeholders, and lazy pages that load inside the shell.
  - Readable accent text (`readableAccent`), and an accessible name on every
    field.
  - Profile and Share reordered.
- **Reliability:**
  - Preview builds don't precache the app shell.
  - An unreachable backend shows a notice after 8 s (`ConnectionNotice`).
  - Password reset says when a deployment can't send email.
- **Staging is permanent:** its Convex deployment (`enchanted-whale-680`) had a
  5-day expiry, which is why staging lost its data. The expiry was removed in the
  dashboard on 2026-12-04, and a later deploy confirmed it stays off.

### Next session, in order

1. **Set `TURNSTILE_SECRET_KEY` on production.** On 2026-12-04, `npx convex env
   list --prod` had no such key, so the server half of the sign-up check is off
   (it fails open). The "Turnstile is on in production" note further down was
   wrong. Follow the runbook in `docs/security-audit.md`, then sign up once in a
   fresh browser and confirm the account appears.
2. **Check this release on a real iPhone, on swole.day.** Everything above was
   tested at phone width with a simulated keyboard, never on a real phone. In
   particular, check that the page doesn't pan when the keyboard opens
   (`revealField` and `window.scrollTo(0, 0)` in `appViewport.ts`), and Add
   Exercise with the keyboard up.
3. **Decide on Spotify.** It's on `dev` only (commit 55f9db1, now-playing during
   a workout). It needs `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` and
   `SPOTIFY_ALLOWED_USERS` (Spotify Development Mode allows 5 users). Until it's
   decided, promote by cherry-picking onto a branch cut from `staging`, as
   #60–#66 did, because merging `dev` would ship it.
4. **Delete the retired ping data after about 2026-12-18**, once cached shells
   have updated. See "Retired pings" below. This deletion is permanent, so get
   sign-off first.
5. Open issues: [#20](https://github.com/TN1DG/swole/issues/20) (its ping half no
   longer applies; the notification tap-throughs still need two real accounts),
   [#22](https://github.com/TN1DG/swole/issues/22) (lb entry; the new steppers
   step in kg), [#27](https://github.com/TN1DG/swole/issues/27),
   [#28](https://github.com/TN1DG/swole/issues/28).

---

## Current state

- **Live at <https://swole.day>.** `www` redirects to the apex;
  `staging.swole.day` is bound to the `staging` branch behind Vercel SSO. Its
  Convex deployment no longer expires (see "Where we left off"), so staging
  accounts persist.
- **Public repo, MIT licensed** since 2026-08-13.
- **Branch workflow: `dev` → `staging` → `main`**, each hop via a PR.
  **Commit new work to `dev`.** `main` is now *mechanically* protected — merging
  requires a PR and a green `verify` check.
- **CI runs on every push and PR** (`.github/workflows/ci.yml`): typecheck, lint,
  tests, build.
- **Preview deployments are self-sufficient.** Every non-production branch gets
  its own Convex deployment; `scripts/vercel-build.js` seeds the exercise library
  and sets the auth keys automatically. Deployments are *reused* across pushes
  (`--preview-name`), so test accounts survive.
- **870 tests in 66 files on `dev`**, or 853 on `main`, which doesn't have
  Spotify's tests. Both TS projects are `strict`.

```
npm run typecheck    # tsc -b && tsc --noEmit -p convex  (both matter)
npx vitest run
npm run lint         # currently zero warnings
npm run build
```

`npm run deploy:emergency` bypasses all of the above and ships straight to
production. It is named for what it is. Use the PR flow.

---

## Open work

Full list, with labels and blocking state:
**<https://github.com/TN1DG/swole/issues>**

| # | Item | State |
| --- | --- | --- |
| [#19](https://github.com/TN1DG/swole/issues/19) | Stale cached shell hits a dead end when Turnstile is enabled | closed 2026-08-14 |
| [#20](https://github.com/TN1DG/swole/issues/20) | Verify notification tap-through actions end to end | `ready-for-human` |
| [#21](https://github.com/TN1DG/swole/issues/21) | Wire `unitPreference` into the ~20 remaining kg display sites | closed 2026-08-14 |
| [#22](https://github.com/TN1DG/swole/issues/22) | Enter set weights in lb without precision drift | `ready-for-human`, unblocked by #21 |
| [#23](https://github.com/TN1DG/swole/issues/23) | PR "conquered" slash missing on a friend's workout detail | closed 2026-08-14 |
| [#24](https://github.com/TN1DG/swole/issues/24) | Throttle `resolveUsername` to stop username enumeration | closed 2026-08-14 |
| [#25](https://github.com/TN1DG/swole/issues/25) | Re-triage `npm audit` — now 5 high, up from 4 | closed 2026-08-14, now 0 |
| [#26](https://github.com/TN1DG/swole/issues/26) | Real push notifications | closed 2026-11-09; production keys are set |
| [#27](https://github.com/TN1DG/swole/issues/27) | Deep-link association files for Universal Links / App Links | `ready-for-human` |
| [#28](https://github.com/TN1DG/swole/issues/28) | Animated exercise demos with muscle highlighting | `needs-info` |
| [#29](https://github.com/TN1DG/swole/issues/29) | Update Convex from 1.42.1 to the latest patch | closed 2026-08-14, now 1.44.0 |
| [#30](https://github.com/TN1DG/swole/issues/30) | Frontend component tests for the highest-risk flows | closed 2026-08-14 (a start, not full coverage) |
| [#31](https://github.com/TN1DG/swole/issues/31) | Enable `noUncheckedIndexedAccess` (23 errors) | closed 2026-08-14 |

**On `npm audit`** (closed 2026-08-14, kept here because the count will grow
again): four of those five highs were `devDependencies` — `vite` and
`vite-plugin-pwa` build tooling, nothing served to a browser. Only
`react-router-dom` ships, and its advisory is RSC-mode-only, which this SPA
does not use. A raw high count is not a count of live risks; check the
dependency path with `npm ls <pkg> --all` before reacting. Per-advisory
reasoning is in `docs/project-review-2026-08-13.md` §3.3.

**Push notifications need production keys before reaching `main`.** Previews get
their own automatically (`scripts/vercel-build.js`). Production's are set once, by
hand: `node scripts/setup-push-env.mjs --prod`. Without them the feature hides
itself rather than failing. Never regenerate a working pair: every subscribed
device would silently stop receiving notifications.

**Testing logged-in screens locally.** `npx convex deployment create local --select`
gives a backend on `127.0.0.1:3210`, so test accounts stay on the machine. It runs
`"use node"` actions only under Node 22 or 24. Restore `.env.local` afterwards. Use
`localhost` and `127.0.0.1` as two separate users. The service worker only exists
in a production build, and that build's CSP blocks the local backend, so strip the
meta tag from `dist/index.html` before `vite preview`.

**Retired pings, still to clean up.** Friend pings became training alerts
(`convex/trainingAlerts.ts`). `convex/pings.ts` is stubs for old cached shells, and
the `gymPings` rows and the `ping_received` / `workout_finished_after_ping` kinds
are still in the schema. Once no old shells are around: delete those rows with a
migration (permanent, so ask first), then drop the stubs, table and literals.

**Turnstile is only half on in production.** The site key
(`VITE_TURNSTILE_SITE_KEY` in Vercel) is set, so the widget renders. But on
2026-12-04 the Convex production deployment had **no `TURNSTILE_SECRET_KEY`**,
so the server doesn't verify anything. The 2026-08-14 note saying both keys were
set was wrong, or the secret was removed since. The design fails open, so a
missing secret looks exactly like a working one. Fix: item 1 of "Next session".

**Not yet done from the 2026-12-04 UI audit:** nothing that was suggested
remains. Suggestions 1–9 all shipped in #65 and #66.

---

## Known behaviours — decide, don't "fix" blindly

**Deliberately not issues.** Each of these looks like a bug and isn't, or is a
trade that was made on purpose. Filing them as work invites someone to "fix"
something that would be worse afterwards. Read the reasoning before changing any
of them.

1. **Imperial height rounds to whole inches.** 176cm → 5'9" → back to 175cm; up
   to ~1.3cm drift, and saving while in imperial stores the rounded value
   (~5 kcal of TDEE). Avoiding it means tracking whether the ft/in fields were
   actually edited and preserving the original cm if not — the same shape as
   [#22](https://github.com/TN1DG/swole/issues/22).
2. **Daily lifting goal stays kg** even in imperial — it's a lifted *volume*,
   not a bodyweight, and its 1–50000 validation range is defined in kg.
3. **A challenge is one thread entry, not an event log.** Shows current status,
   positioned at `resolvedAt ?? startedAt ?? createdAt`. Per-transition history
   would need a new append-only table.
4. **Account deletion leaves the friend's `threadReads` row** pointing at the
   departed user. Harmless timestamp; finding them would need an index that
   exists for nothing else.
5. **Avatar `contentType` check tolerates a missing type.** Client-asserted and
   therefore not a security boundary; `size` is the real guard. See
   `convex/profiles.ts:setAvatar` before "tightening" it.
6. **Comment authors on a public post are visible to strangers** (the composer
   says so), and reports have no moderator UI — they're read from the Convex
   dashboard, like `featureRequests`.
7. **Outgoing friend requests deliberately show no avatar.** Incoming ones do.
   Usernames are resolvable by anyone via `resolveUsername`, so returning an
   avatar on outgoing requests would let anyone harvest any user's photo by
   looking them up and sending a request the target never accepts. See the
   comment on `myOutgoingRequests` in `convex/friends.ts`. Still the right call
   after [#24](https://github.com/TN1DG/swole/issues/24) closed: lookup is now
   rate limited, not prevented, so the harvest is slower rather than blocked.
8. **Changing a Convex function's *kind* breaks already-loaded clients**, and
   that was accepted knowingly for
   [#24](https://github.com/TN1DG/swole/issues/24). `resolveUsername` went from
   `query` to `mutation`, so a client running a cached bundle calls it the old
   way and gets `Trying to execute friends.js:resolveUsername as Query, but it
   is defined as Mutation` — which the ErrorBoundary turns into a **full-app
   crash screen**, not a broken search box. Observed on staging 2026-08-14,
   with the page on `index-CYB9Q-vW.js` while the network served
   `index-OvW8ypDw.js`.

   `registerType: 'autoUpdate'` (`vite.config.ts`) activates the new worker on
   the *next* visit, so the exposure is one session per user: they must reload
   before the new code runs. "Reload App" on the crash screen fixes it. Accepted
   because this is a personal project with no user base to protect.

   **The general lesson, for next time:** renaming or retyping a public Convex
   function is a breaking API change, and a precaching PWA guarantees old
   clients exist for a window after every deploy. The non-breaking shape is
   additive — leave the old export answering harmlessly, add the new one beside
   it, delete the old one a release later. Same family as
   [#19](https://github.com/TN1DG/swole/issues/19), which closed by *detecting*
   the disagreement and telling the user to refresh. The same trick is not
   available here: a stale bundle calling a now-mutation gets a transport-level
   error inside `useQuery`, which the ErrorBoundary catches before any code of
   ours can interpret it.

   **The unfixed root cause is still open**: `registerType: 'autoUpdate'`
   activates a new worker on the *next* navigation, so a stale shell always
   exists for one session after a deploy. `clientsClaim` + `skipWaiting` in
   `vite.config.ts` would close the whole class, at the cost of swapping assets
   under a running app. #19 called that out as deserving its own decision, and
   it still does — it is the single change that would have prevented both of
   these.
9. ~~Bundle is ~229KB gzipped, with a >500KB chunk warning. Code splitting was
   deliberately skipped...~~ **Superseded 2026-09-13.** The main chunk grew to
   946.84KB (284.47KB gzip) and tripped the build's own 500KB warning — the
   "measured problem" this item said to wait for. `App.tsx` now lazy-loads
   every routed page via `React.lazy()` behind one `Suspense` boundary
   (`AppLayout`/`OnboardingGate`/`SignInPage` stay eager for first paint).
   Main chunk is back down to 488.52KB (151.26KB gzip); each route is its own
   chunk fetched on first visit. The PWA still precaches everything
   (`generateSW` lists every chunk), so this doesn't change what an installed
   app has offline — it only changes what a fresh visit has to download
   before the first paint.
10. **Preview `--preview-run` logs no output on reuse builds**, where a fresh
    deployment logs `"Seeded 70 exercises."`. Seeded state is correct either way;
    the first-deploy path is the one that matters for a new branch. Look here if a
    new branch ever comes up with an empty exercise library.
11. **The signup throttle is global, not per-IP.** `rateLimiter.signUp` is 20 per
    10 minutes app-wide, because a Convex action cannot see the caller's IP. That
    stops scripted floods but not a slow distributed trickle. The real fix —
    Cloudflare Turnstile — went live on 2026-08-14; this limit stays as the
    layer behind it, and as the only one on deployments where Turnstile is off
    (every preview).

12. **The service-worker note in item 8 is out of date.** `src/sw.ts` now calls
    `skipWaiting()` and `clients.claim()`, so a new worker takes over at once.
    A stale shell still lasts until the page reloads.
13. **Preview builds never cache the app shell** (`vite.config.ts`:
    `injectManifest.globPatterns: []` when `VERCEL_ENV=preview`). Staging sits
    behind Vercel's login, which answers a service-worker update check with a
    redirect. A cached shell then can't update and keeps calling whatever
    backend it was built for. That stranded Brave on a deleted staging backend
    on 2026-12-04. Production still precaches. Push still works on previews,
    because the worker is still registered.
14. **Training alerts are hidden from old clients.** `notifications.listUnread`
    and `listRecent` return `friend_training` only when called with
    `includeTraining: true`. An older bundle's banner has no wording for an
    unknown kind and would crash. Keep this pattern when adding a notification
    kind: an opt-in argument, plus a `default:` case in the client's switch.
15. **Ping stubs stay for now.** `convex/pings.ts` answers old cached shells, and
    `getAckPrompt` is queried on every screen of the old bundle, so deleting it
    crashes them.
16. **A workout is renamed only if it still has a time-of-day name**
    (`AUTO_WORKOUT_NAME`). A routine's name, or one typed with `workouts.rename`,
    is never replaced. Past workouts were not renamed.
17. **Weight steppers step in kg** even for lb users, because set entry is kg-only
    until [#22](https://github.com/TN1DG/swole/issues/22). They save 600 ms
    after the last tap, or with the tick, whichever comes first.

---

## Shipping a release

Users see a "What's new" popup once per release. To publish one, add an entry
at the **top** of `RELEASES` in `src/features/releases/releaseNotes.ts` with a
version string nobody has seen before, then deploy. Everyone whose account
predates `releasedAt` gets it once; newer accounts never do (they get the
welcome carousel). Dismissal is stored per-account in
`profiles.lastSeenRelease`, so it doesn't reappear on their other devices. It
stays re-readable from Profile → "What's new".

## Gotchas worth re-reading before you start

- **Convex mutations are all-or-nothing.** A `ctx.storage.delete()` or
  rate-limiter consumption followed by a `throw` in the same mutation is rolled
  back with everything else. This bit twice — see `convex/profiles.ts:setAvatar`
  (returns a result instead of throwing) and the comment at the top of
  `convex/rateLimiter.ts`.
- **`tsc -b` alone does not typecheck `convex/*.test.ts`.** Root typecheck,
  vitest and lint were once all green while `npx convex dev` failed with five
  type errors. `npm run typecheck` runs both projects for this reason; CI runs
  the same script.
- **A migration can only run where it's deployed.** `--prod` once failed with
  "Could not find function" until the promotion reached `main`, because
  production runs `main`'s code. `npm run deploy:emergency` would have "worked",
  by pushing all of `dev` to production and bypassing both gates. Don't.
- **Removing a table from `convex/schema.ts` does not remove its rows.** They
  stop being validated and stop being visible to typed queries, but they persist.
  Reaching them again needs a cast, because the generated `DataModel` no longer
  declares the table.
- **Don't name a cause you haven't checked in a user-facing error.** Sign-up
  spent a session blaming "password must be at least 8 characters" for a
  deployment with no auth keys — a cause the input's own `minLength: 8` made
  nearly impossible. `errorMessage(err, fallback)` returns the fallback for
  *anything* that isn't a `ConvexError`.
- **The IDE's TypeScript diagnostics go stale on this repo**, reporting phantom
  "no exported member" errors for exports that exist. Trust `npm run typecheck`.
- **Prefer explicit per-file edits over regex sweeps.** A lazy `[\s\S]*?`
  intended to match one import block spanned six files' entire import headers
  and broke 60 tests.
- **`vercel.json`'s security headers only exist in production.** The Vite dev
  server serves no CSP at all, so a policy that blocks something is invisible
  locally and 100% reproducible once deployed. This shipped a broken feature
  once: `img-src` was missing `https://*.convex.cloud`, so every avatar in
  production silently rendered as the fallback initial. CSP failures are
  console-only — nothing in the UI says "blocked".
- **A header-only change cannot reach an installed PWA**, and neither can a new
  bundle, immediately. The service worker precaches `index.html`, so a navigation
  served from the Cache API carries the headers *and the asset references* it was
  cached with. `vite.config.ts` mirrors the CSP into a build-only
  `<meta http-equiv>` tag (`cspMetaTag`) so the policy travels with the shell it
  applies to; `vercel.json` stays the source of truth and `vercel-headers.test.ts`
  pins both copies. Observed 2026-08-13: after a production deploy, the **first**
  navigation still served the previous bundle and the second picked up the new
  one. That one-visit lag is what [#19](https://github.com/TN1DG/swole/issues/19)
  is about.
- Anything loaded from a new origin — fonts, analytics, remote images — needs a
  CSP entry, a rebuilt `index.html`, *and* a check that the live `curl -sI`
  response actually carries it.
- **Preview Convex deployments expire by default.** Check the deployment's
  General settings in the Convex dashboard. A new preview deployment gets an
  expiry date, and when it passes, the next deploy creates a fresh, empty
  deployment under the same name. `npx convex deployment create --type preview`
  deployments can't be reached with a preview deploy key by `--preview-name`, so
  turning off the expiry on the existing deployment is the simpler fix.
- **`convex dev` outlives a stopped terminal on Windows.** After a local test
  session, check for leftover `convex-local-backend.exe`, `esbuild.exe` and
  `node ... convex/bin/main.js` processes. One held `esbuild.exe` open and made
  `npm ci` fail half-way with EPERM, which left `node_modules` broken until the
  process was stopped and `npm ci` was run again.
- **To test logged-in screens with two accounts**, sign up through
  `api.auth.signIn` with `ConvexHttpClient` against the local backend. Then put
  the returned tokens in `localStorage` under `__convexAuthJWT_<url without
  punctuation>` and `__convexAuthRefreshToken_...`. Phone-width iframes on a
  same-origin page let several screens be compared side by side.
- **Chasing a flaky test? Check durations before hunting for a race.** The one
  flake this project has had was a *timeout*, not a logic bug — 21 real password
  hashes against vitest's 5000ms default, measured at 3993–4848ms. Brute
  repetition never reproduced it across 26 runs, including shuffled. What found
  it in a single run was `npx vitest run --reporter=verbose` sorted by duration.
  It now carries an explicit `{ timeout: 30_000 }`; the global default stays 5s
  deliberately, because that is what catches a genuinely hung test.

---

*Items completed before 2026-08-13 lived in this file as struck-through entries.
They are in git history — `git log --follow docs/backlog.md` — and the reusable
lessons from them have been folded into the gotchas above.*
