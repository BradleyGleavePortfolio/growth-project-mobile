# Hooks

React hooks shared across screens. Two flavours: thin `useQuery` / `useMutation` wrappers around `services/api` (the React Query layer) and small platform / state hooks that screens lean on.

## Purpose

- Centralise data-fetching with consistent cache keys, stale times, and invalidation rules — the rules of engagement live in `useApi.ts`.
- Read the current authenticated user from AsyncStorage and keep Sentry user binding in sync.
- Surface platform state (network connectivity, haptic press feedback) as ergonomic hooks.
- Wrap one-off backend reads (founding rank, circle stats, identity, settings, preferences) with sensible "fail closed" semantics so a network blip never crashes a screen.

## Key files

### Auth and identity

| File | What it does |
| --- | --- |
| `usePhysicianOk.ts` | FIRST-WEEK-M (#CABO-E27): whether a client with a yes among the health questions still waits for the physician's OK, for Home's line beside the day's button. LAST-MENDS-1: the line, the outline and "I have the OK" are one piece, `components/workout/PhysicianStart.tsx`, at every button that starts a workout: Home, Train (the day, the missed day, the own workout), the page before a workout and "Do this again"; all pages share one answer. FAST-OK (#CABO-E86): the Fasting page, Home's Fasting tile and Shortcuts ask it too, and there no fast starts while the client waits. The answers come from GET /me/onboarding and stay in memory; that the client said the OK is there is kept in the secure store under the client's id (`storage/physicianOk.ts`) and leaves with the sign-out. OK-SEND: that word is told to the server too, once (`services/physicianOkSend.ts`); no page reads it back. PHYSICIAN-OFFLINE: the last answer, waits or does not wait, is kept there too, without any health answer, and stands from the start, so the line is there without a signal; the server is asked on until it answers, and its answer, the client's own "I have the OK" or the sign-out takes the kept one away. Nothing kept and not read yet or not readable is `known: false`, never "no need to wait": Home then keeps a button that starts a workout in outline, and the answers are asked for again by themselves after 5 seconds (from the fourth failure on every half a minute), with a pull (`ask`), with each new read of the workouts and when Home is opened again. Once known they are not asked for again. |
| `useCaloriesHeld.ts` | SMALL-TRUTHS-3-M: whether the server holds this client's calories at what keeps the weight (`caloriesHeld` of `lib/consultation/engine.ts`), for a goal of the profile. The safety answers come from GET /me/onboarding and stay in memory; undefined while they are not read. Used by the weekly report and Edit profile. |
| `useCurrentUser.ts` | The signed-in person as saved on this phone (`lib/userCache`). `authEvents` say who is signed in: logout / login re-runs the read. CLIENT-DAY-M: a page that stays mounted follows every change of the copy (`onUserCacheChange`), so it sees what Edit profile or a coach's code has just saved. It asks the server nothing, never takes another account's copy, and draws nothing when nothing changed. Tags Sentry with the user id (never the email). |
| `useIdentity.ts` | `useFoundingNumber` and `useCircleStats` — both degrade to `null` data on any failure. |
| `useSettings.ts` | Client settings on this phone (AsyncStorage `gp_client_settings`); every mounted hook sees a save. Fasting alerts default on. When the phone has no water goal or no meals per day saved, what the profile holds (`water_goal_oz`, `meals_per_day`, `GET /profile`) is taken instead of the 100 oz and the 4 meals of the start: one read per app session for both, retried on the next load after a failure or while signed out. A default of these two is never kept as an answer, also not when another setting changes (`answersOnly` marks such a file; in one without it, from version 12 or older, a 100 or a 4 is not taken as an answer); meals answered later on Home (`components/home/LaterQuestion`) go straight into these settings. `signOut()` (services/authActions) removes the key on every sign-out and starts that read again, so the next person on the phone starts from the defaults and their own profile's goal and meals (SETTINGS-SIGNOUT-M); a page opened before that sign-out writes nothing any more, and a change builds on the newest settings (LATE-ANSWERS-M). |
| `usePreferences.ts` | Reads / writes the `/users/me/preferences` surface (Psych #4 personalization toggles). |

### React Query layer

| File | What it does |
| --- | --- |
| `useApi.ts` | The big one — every backend-backed feature has a hook here. Convention: `['feature', 'sub', ...args]` query keys; mutations invalidate the broadest reasonable prefix. Migrated from local-SQLite-direct calls under Fix #2. |
| `useFoodDay.ts` | DAY-READ-REST-M: a page's day of food, the one way: the server's log (`useTodayLog`) with the foods it has saved or taken out since (`clientStore.answeredFoods`) and the ones that wait on this phone, as the Food page counts them. For the meal plan page, a plan meal's own page, the Kitchen and Macro targets; Food this week counts its seven days with `foodDayOf`. A page never reads `/log/daily` with a call of its own. |
| `useMealPlanInFront.ts` | PAIR-MENDS-M: a page with the coach's meal plan (the Food day, a plan meal's own page, the meal plan page) reads it again each time it comes to the front, quietly; a read that fails changes nothing. Holds `readPlanDay`, which the return from the background uses too. Test: `src/screens/client/__tests__/FoodDayPlanKeep.switchOn.test.tsx`. |
| `useClientData.ts` | Aggregated client-side reads used by Home / Progress screens. |
| `useCoachData.ts` | Aggregated coach-side reads used by ClientDetail / Dashboard. |

### Logging helpers

| File | What it does |
| --- | --- |
| `useFoodBrowse.ts` | "Recent" and "frequent" food rows for the Log search modal — derived from `logApi.getDaily`. Keeps state local to the hook. |
| `useMacroTargets.ts` | Resolves the current user's macro targets (profile + override) from `GET /me/macros/current`, with a per-user cache. Reads the target again when she returns to the app from the background (not on an inactive blip) and when her screen (the Food tab, Home) gains focus, so a target her coach changed shows without a restart (TARGETS-REFRESH-M); one read at a time per account, shared by every mounted reader; a failed read keeps the target on screen. Tests: [useMacroTargets.refresh.test.tsx](__tests__/useMacroTargets.refresh.test.tsx). |

### Platform

| File | What it does |
| --- | --- |
| `useNetworkStatus.ts` | NetInfo wrapper + `isEffectivelyOnline` helper. Source of truth for `OfflineBanner` and the food-log queue flush. |
| `useNextWindow.tsx` | One window of the phone (a Modal, or a component that draws one) after another. An iPhone refuses the second one while the first still leaves, and nobody asks again, so whatever opens as a window closes goes through here. `useNextWindow()`: a window that a tap opens; `close(next)` runs `next` when the phone has said that it is gone, at once on Android and in a browser. `AskAgain`: a window that opens by itself; one that an iPhone refused comes with the next touch on the page. No timer. Used by both "Remove this client" questions, `AdjustForClient`, `EntitlementProvider`, `JoinPackageHost`, `CoachCodeSheet` with its three pages, the page with a package's code and Edit package's client preview, and an event's "Reflect (close)". In a test: `testSupport/phoneWindows`. |
| `useMessageOutbox.ts` | Style B messages outbox (`featureFlags.c3StyleB`, C3B-THREAD-R1; also `shareSendV1` for share cards, `outboxOn`). `useMessageOutboxDrain` (ClientNavigator) sends waiting messages on open, on reconnect and on return to the foreground, thread open or not; `useMessageOutbox` is the thread's live view of it. `useOwnPhotos` (CHAT-PHOTO-M) shows the phone's own file of a sent photo until the server's picture has loaded, then lets it go. |
| `useRefreshOnOpen.ts` | Re-reads a screen each time it is opened again: on a refocus ('focus') and on a return to the foreground while focused ('foreground'), the focus and foreground pattern of Home's header. The first focus (the mount) is skipped. Used by the rings Home and its tiles, by the Learn course banner and by the client's workout page, which keep that skip, and by the coach's Money page (`screens/coach/money/MoneyScreen.tsx`), which opts in with `{ readFirstFocus: true }`: its first focus reads too, because a money link can draw Money beneath a charge page, where it reads without focus, and its first focus can be a payout alert tap much later (MONEY-FIRST-FOCUS-M, m#1088 round 4 B1). The client's two workout lists (`screens/client/workouts/workoutWeeks.tsx`) opt in too, so one opened again reads and joins a read that runs already (CLIENT-FRESH-READ-M). Money's read sends nothing while its sections are still reading, so a focused mount stays one read. Tests: [useRefreshOnOpen.firstFocus.test.tsx](__tests__/useRefreshOnOpen.firstFocus.test.tsx). |
| `useComeBack.ts` | Runs when a page comes to the front again (from under another page or tab, or for the first time when it opened behind one), and with `foreground` when the app does. It takes the page's navigation, so a part drawn without a navigator still draws; else the same as `useRefreshOnOpen`. Used by Codes, Invites, Who joined, Business profile, `useShareStop` (INVITE-STRIPE-STOP-M) and `useLast30Days`. |
| `useLast30Days.ts` | The 30 days the health pages ask the server for, to the end of this hour, so a weigh-in of five minutes ago is in the answer (WEIGH-IN-NOW-M). The same for the whole hour: the pages share one saved answer. A page that stays open moves on when it comes back into view, when the app comes to the front and on a pull to refresh (`renew`), and what the page shows stays until the new answer is there. Inside the hour a page that comes back asks again when its answer failed or is older than a minute, and Try again asks for the hour that is now (SMALL-TRUTHS-3-M). |
| `useDeviceHealthOnOpen.ts` | The rings Home's read of Apple Health or Health Connect on this phone into the server: once Home's connections are known, then on each return to the foreground, whichever tab is open (the Health screen reads on its own open). Quiet, one read at a time; new samples, and weights changed or deleted in Apple Health, refetch the wearable reads, except after a sign-out or account switch; a failure logs one fixed line. |
| `usePressFeedback.ts` | Animated press feedback (scale + opacity) for taps that don't otherwise haptic. |
| `useFirstWinCelebration.ts` | One-shot orchestrator for the first-win modal — locks behind AsyncStorage so it only ever shows once. |
| `useToday.ts` | The start of today. The page or sheet that asks is drawn again when the day turns and when the app comes back, so what is left open over midnight has the new day. Used by the client's daily check-in (`HabitsScreen.tsx`) and by the coach's sheets that pick a day (`payments/contents`). |

## Data flow

```
useCurrentUser()
   ├─ AsyncStorage('user_data')
   ├─ setSentryUser({ id })   (id only, no email)
   └─ authEvents.on('logout' | 'login') ─► re-read

useApi hooks
   ├─ services/api.<surface>.<method>()
   └─ services/queryClient (shared QueryClient)

useNetworkStatus()
   ├─ NetInfo.fetch() once
   └─ NetInfo.addEventListener
```

The query keys in `useApi.ts` are part of the public contract — invalidations from screens depend on them. If you change a key shape, update both the `useQuery` and the `invalidateQueries` callers in the same change.

`useRefreshOnOpen` also serves the client's booking page (`screens/client/calendar/CalendarBookScreen.tsx`): a return reads the session types and the coaches again, at most once in two seconds. It keeps the skip of the first focus.

## App-store / deep-link dependencies

None. Hooks are runtime-only.

## Security and tenancy

- `useCurrentUser` is the only place screens read identity from. The id is consumed by local storage keys (chat history, fasting history) and is **not** sent as a parameter to backend calls — the backend re-derives identity from the JWT.
- `useIdentity` swallows all errors and returns `null`. This is deliberate: the founding badge should never crash a screen because of a flaky network.
- React Query is configured with no focus refetch and a 30 s stale window (`services/queryClient`). A user who has just signed out and signed back in will see the fresh user's data on the next focus, not stale cached rows — `clientStore.reset` and `coachStore.reset` are paired with sign-out.

## Environment variables

None directly. Hooks call `services/api`, which is the env-aware layer.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| `useCurrentUser` returns `null` after sign-in | Sign-in path didn't write `user_data`, or `authEvents.emit('login')` did not fire | The Login / Google paths both write `user_data` before navigating. If the hook stays `null`, check that the writer is awaited. |
| `useNetworkStatus` flickers between online/offline | NetInfo emits a brief "no internet" during VPN handoff | Treat `isInternetReachable: null` as online (the helper does). |
| Founding badge missing after a successful fetch | `useFoundingNumber` returned `null` due to a 404/401 | Expected when the user is brand new and the rank hasn't been computed yet — the badge renders nothing. |
| First-win celebration repeats | `useFirstWinCelebration` failed to write the AsyncStorage flag | The flag key is `first_win_celebrated_<userId>`; clearing it re-triggers the modal on next qualifying log. |

## Tests

```bash
npm test
```

`hooks/__tests__/` contains unit tests for the pure-data hooks (week math, macro target derivation). React Query hooks are exercised through screen tests where present.

## Release notes

- `useApi.ts` is the migration boundary from the old local-SQLite-direct era to the API-first model. New features should add a hook here rather than calling `services/api` directly from a screen — that keeps cache invalidation consistent.
- The query key shape `['feature', 'sub', ...args]` is convention, not enforcement. Mutations use `queryClient.invalidateQueries({ queryKey: ['feature'] })` — a broader prefix than the list query, so both list and detail refetch.
- `useCurrentUser` writes to Sentry on every read. If a future change adds another consumer of `user_data`, do not duplicate the Sentry binding — share the hook.
| `useBiometricGate.ts` | Drives `BiometricUnlockGate`. Reads the SecureStore opt-in flag (`biometric_unlock_enabled`), prompts on cold start, and re-prompts when the app returns from background after >5 min. Exports `getBiometricOptIn` / `setBiometricOptIn` / `isBiometricSupportedOnDevice` for the Settings toggle. Never locks out a user without enrolled biometrics. |
