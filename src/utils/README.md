# Utils

Helpers used across the app. The rule of thumb: if a piece of logic is reused by two or more screens, or talks to a platform API (auth, notifications, haptics), it lives here.

## Purpose

- Carry the auth shape that screens lean on without coupling them to Supabase: `googleAuth`, `supabaseAuth`, `authEvents`.
- Own the platform integrations: `notifications`, `haptics`, `googleAuth`'s WebBrowser dance.
- Hold pure helpers that are easy to test: `date`, `nutrition`, `weekUtils`, `log/*`.
- Keep the AI Guide's mobile-side glue isolated in `aiGuide.ts`. The mobile app never assembles a prompt — this helper just calls `aiApi.chat` and packages the response back as a `ChatMessage`.
- Provide the auth-event bus that lets sign-in / sign-out re-bootstrap `RootNavigator` from anywhere in the tree.

## Key files

### Auth and identity

| File | What it does |
| --- | --- |
| `googleAuth.ts` | Supabase OAuth via `expo-auth-session` + `expo-web-browser`. Builds the redirect URI (`tgp://auth/callback`), opens the consent screen, parses tokens out of the redirect URL (handles both error and success fragments), persists tokens through `secureStorage`, then calls `/auth/google` (with optional invite code, or with `intended_role` when codeless and the signup policy has `role_choice`) to upsert the backend user. Returns `invite_attached` + `invite_code` when a code was passed so the caller can carry an unattached code to the RoleSelection retry step; returns `error_code: 'coach_signup_unavailable'` (and drops the provider session) when a coach signup was refused before any account existed. For a coach request, any other backend failure returns `error_code: 'coach_signup_unconfirmed'` (session and `user_data` dropped, no claim either way); every result from a real server answer carries `server_confirmed: true`, the legacy non-coach fallback `server_confirmed: false`. `services/api` is imported statically so these branches run in Jest (`utils/__tests__/googleAuth.test.ts`). Login's account check (GOOGLE-SIGNIN-DIRECT-M) keeps the Google session in memory for the role step; GOOGLE-FOLLOWUP-M notes that sign-up in AsyncStorage (`google_signup_unfinished`, the Google user's id) until it ends, and `dropUnfinishedGoogleSignup`, run when the module loads at app start, drops the tokens an app closed on the role step left (only while the stored token is still that user's and no user is cached). |
| `supabaseAuth.ts` | Thin Supabase wrapper for password change. Only loaded when actually needed so `supabase-js` stays out of the cold-start path. A refused or failed change returns plain copy from `passwordChangeFailureCopy` (same password, weak password, sign in again, rate limit, offline), never the provider's text (`utils/__tests__/supabaseAuth.test.ts`). It ends by itself after 15 seconds; a change that was sent without an answer comes back as `unsure`, and until the server has settled it no try says "was not changed"; a yes after the limit comes through `onLate`; a page that was left (`left`) or a new change gives up one that was not sent yet, and a different password waits for the end of one that was (`supabaseAuth.limit.test.ts`). |
| `authEvents.ts` | Tiny event bus: `onAuthChange`, `on('logout' | 'login', …)`, `emit(event?)`. The single mechanism `RootNavigator` listens on. |
| `authErrorMessage.ts` | `toFriendlyAuthError(err)` — single mapping from raw Supabase / Google OAuth / network / backend error strings (and `Error` instances, and `null` / `undefined`) into the quiet copy the auth screens render. Cancellations resolve to a sentinel that callers ignore so the UI stays silent. Wired into `LoginScreen` and `CreateAccountScreen`. Contract — including `access_denied`, `redirect_uri_mismatch`, invalid credentials, unconfirmed email, rate limiting, and unknown-error fallback — is asserted in `src/utils/__tests__/authErrorMessage.test.ts`. |
| `rbac.ts` | `canAccessResource(currentUser, resourceUserId, resourceCoachId)` — client sees own data, coach sees their clients' data. Defensive client-side check; the backend enforces the same rule by JWT. |

### Platform

| File | What it does |
| --- | --- |
| `notifications.ts` | Configures Expo notification handler, creates Android channels (`default`, `water`, `fasting`), requests runtime permission, schedules and cancels local notifications. `scheduleFastingAlert` schedules nothing while Settings > Fasting alerts is off (`gp_client_settings`). |
| `fastingAlert.ts` | The fast's end alert for both start paths (Fasting screen, Shortcuts). `scheduleFastEndAlert(userId, targetHours)` schedules it through `scheduleFastingAlert` (nothing while Fasting alerts is off) and keeps its id under the user-scoped `fastingNotifIdKey(userId)`; `cancelFastEndAlert(userId)` cancels it when the fast is ended or removed, and when Settings switches Fasting alerts off (`utils/__tests__/fastingAlert.test.ts`). |
| `haptics.ts` | Named haptic helpers (`mediumTap`, `successTap`, `warningTap`, `errorTap`). |
| `foodImages.ts` | Resolves remote food image URLs with a stable fallback. |

### AI Guide

| File | What it does |
| --- | --- |
| `aiGuide.ts` | `getAIResponse(message, history)` calls `aiApi.chat` and shapes the result into a `ChatMessage`. The mobile app does not pass any structured context here — the backend attaches it server-side. |

### Onboarding

| File | What it does |
| --- | --- |
| `onboardingStore.ts` | AsyncStorage helpers around the `onboarding_data` key. Used by both lean and legacy flows. |

### Pure helpers

| File | What it does |
| --- | --- |
| `date.ts` | `getTodayString`, `formatRelative`, `generateId`, week math, `bucketDateLocal` (timezone-aware day key). |
| `nutrition.ts` | TDEE / macro target math. Pure functions, fully unit-tested. |
| `weekUtils.ts` | Week-bucket helpers shared by Progress and Report. |
| `log/*` | Small helpers used by the Log screen — `mapFoodItem`, `macros`, `types`. |
| `workout/assignmentPrescription.ts` | The one rule for a coach assignment's name, type and rows (K3FIX-SNAPSHOT): the server's top-level `exercises` (frozen snapshot rows, even an empty list) and `snapshot` name/type; only a reply without `exercises` falls back to the live plan. Coach-approved Roman sets are laid over it. Duration stays the live plan's estimate (no snapshot field). Used by the assignment list, detail/Start, Home, Train and the plan card. |
| `workout/startedWorkout.ts` | What a workout started on this phone, and saved there, means beside the coach's newest one (CLIENT-FRESH-READ-M). With something entered it is under way and keeps the exercises it began with; with nothing entered it counts only as long as its exercises (rows, order, sets, count, unit, rest, weight) are still the coach's. Home, the "Workout in progress" card, Train and the workout's page all ask here. Tests: [clientFreshRead.test.tsx](../screens/client/__tests__/clientFreshRead.test.tsx). |

## Data flow

```
Login screen ──► googleAuth.signInWithGoogle({ inviteCode? })
                     │
                     ├─► WebBrowser.openAuthSessionAsync(supabaseAuthUrl, redirectUri,
                     │       { preferEphemeralSession: true })   (iPhone: private window, no Apple box)
                     ├─► parse hash / query for tokens or error
                     ├─► supabase.auth.setSession(...)
                     ├─► secureStorage.setItem('supabase_token' | 'supabase_refresh_token', ...)
                     ├─► authApi.googleAuth(token, inviteCode?)
                     │     └─ fallback: authApi.attachInviteCode(code) if user.coach_id missing
                     └─► resolves with { success, access_token, user, is_new_user }

Sign-out path ──► services/authActions.signOut()
                  │
                  ├─► AsyncStorage.multiRemove(SIGN_OUT_KEYS)
                  ├─► setSentryUser(null)
                  ├─► analytics.reset()
                  └─► authEvents.emit('logout')
                          │
                          └─► RootNavigator.bootstrapAuth re-runs ─► AuthNavigator

App.tsx boot ──► notifications.requestNotificationPermissions()
              ├─ Android: setNotificationChannelAsync('default' | 'water' | 'fasting')
              └─ ask runtime permission (idempotent — Android only fires once)
```

## Web sign-in windows on iPhone (GOOGLE-FOLLOWUP-M, #ALM-E135)

Every `WebBrowser.openAuthSessionAsync` call passes `{ preferEphemeralSession: true }`: Google sign-in (`googleAuth.ts`), the Google re-check before Delete account (`googleReauth.ts`), Get paid's Stripe window (`components/coach/setup/GetPaidPanel.tsx`), the Stripe billing window (`screens/coach/CoachBillingScreen.tsx`) and the wearables connect window (`screens/client/wearables/ConnectProviderSheet.tsx`).

- Why: on iPhone this call opens Apple's secure sign-in window. When that window shares Safari's sign-ins, Apple first shows its own box, "TGP Fitness Wants to Use ... to Sign In". A private window shares nothing, so Apple shows no box and the page opens at once.
- The cost: the window remembers no one. Google opens its own sign-in page (email first) instead of the list of accounts signed in to Safari, and the iPhone offers saved passwords. Stripe and the wearable makers may also ask the person to sign in again each time.
- Nothing relies on Safari's cookies: Google's tokens come back in the redirect URL and the app sets the session itself; Stripe and the wearables return by their redirect URL, and the server is asked for the result.
- Android ignores the option (Custom Tabs, no box), so Android is unchanged.
- `src/__tests__/authSessionEphemeral.census.test.ts` fails if a call in src/ leaves the option out.

## App-store / deep-link dependencies

- The Google sign-in redirect URI `tgp://auth/callback` must be allowlisted in Supabase auth → URL configuration. The native Google SDK is **not** used; there is no per-platform Google client id in this codebase.
- `notifications.ts` is the source of the runtime permission request the Play Console expects to see in `App.tsx`. The use case for the listing is "personal communications → in-app messages" (coach DMs, milestone reminders, log nudges) — not marketing.
- Three Android notification channels are pre-created (`default`, `water`, `fasting`). Adding a new channel is a Play-policy event because each channel shows up in the user's per-app notification settings.

## Security and tenancy

- `googleAuth.ts` reads the Supabase URL + anon key from `config/env.ts`. The OAuth secret lives in the Supabase dashboard, not in this codebase.
- The redirect URL parser checks **both** the hash fragment and the query string for `error` / `error_description`. Some OAuth return paths put errors in the query, and a missed parse used to surface as a generic "no access token received" message.
- `rbac.ts` is defensive only. Authoritative authorisation is server-side via JWT-scoped guards. A tampered local user object cannot grant access.
- `authEvents.ts` is in-process only. There is no IPC, no broadcast, no notification side-effect.

## Environment variables

| Variable | Read by | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | `googleAuth.ts`, `supabaseAuth.ts` | Build the OAuth authorize URL and the supabase client instance for password updates. |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | same | Anon JWT for the Supabase client. |

Both are required; missing values throw at module load via `config/env.ts`.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Google sign-in returns "Sign-in was cancelled" | User dismissed the WebBrowser sheet | Expected — return value `{ success: false }`. |
| Google sign-in returns an `access_denied: …` error | Supabase OAuth rejected the consent (e.g. consent screen still in `Testing`) | Add the user as a tester in Google Cloud Console, or move the OAuth client to `Production`. |
| Sign-in succeeds but `user.coach_id` is missing despite an invite code | Backend `/auth/google` doesn't yet support the invite arg | Defensive second pass calls `attachInviteCode`; if both miss, the user lands on `RoleSelection` and can paste the code there. |
| Notification permission prompt fires every launch | Some other code is calling `requestNotificationPermissions` outside the boot sequence | The helper is idempotent on Android — the OS shows the prompt once. If it re-prompts, find the rogue caller. |
| `authEvents.emit('logout')` does nothing | No listener registered (e.g. `RootNavigator` not yet mounted) | The bus is fire-and-forget by design. The first `bootstrapAuth` call runs on `App.tsx` mount and reads storage directly. |

## Tests

```bash
npm test
```

Unit tests live in `utils/__tests__/` for the pure helpers (`date`, `nutrition`, `weekUtils`). The platform helpers (`googleAuth`, `notifications`) are exercised by the smoke matrix; `googleAuth`'s backend-failure branches also have a unit suite (`googleAuth.test.ts`).

## Release notes

- Stale env vars `EXPO_PUBLIC_GOOGLE_CLIENT_ID_IOS/ANDROID` from a previous round are not read anywhere. They were removed from `.env.example` deliberately — do not reintroduce them. The mobile build does **not** ship a native Google SDK.
- `aiGuide.ts` is the only place that talks to the AI surface from outside `services/api.ts`. If any future feature wants to send a prompt directly, route it through here so the structured-context contract stays intact.
- Notification channel ids are stable contracts. Renaming `water` → `hydration` (for example) would orphan any user who has already toggled the channel in OS settings; new channels should be added alongside, not replacing the old ones.
| `appleAuth.ts` | Apple Sign-In via `expo-apple-authentication` (iOS only). `signInAsync` returns an Apple-signed identity token; the helper POSTs it to `/auth/apple`, persists the returned session through `secureStorage`, and surfaces the same shape as `signInWithGoogle`. Accepts `intendedRole` (C13; sent only when codeless, dropped when an invite code is present) and returns `error_code: 'coach_signup_unavailable'` when a coach signup was refused before any account existed (never retried as a client). App Store policy mandates this whenever any other third-party sign-in is offered. |
