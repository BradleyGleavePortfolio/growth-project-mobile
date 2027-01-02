# Services

Network, auth, observability, and offline-queue glue. The screens never call `axios` or `@supabase/supabase-js` directly — they go through the typed wrappers in this directory.

## Purpose

- One axios instance, one auth interceptor, one refresh path. Token refresh under concurrent 401s is a coordination problem; this directory owns the solution.
- Token storage in the secure enclave (Keychain / Keystore) instead of plain AsyncStorage.
- A single React Query client with sensible mobile defaults (no focus refetch, persisted cache).
- A Realtime broadcast channel that pings clients to refetch — no PII over the WebSocket.
- A small offline queue for food logs so a user logging breakfast on the subway doesn't lose their entry.
- Sentry init, scoped to fail closed when the DSN is missing.

## Key files

| File | What it does |
| --- | --- |
| `pushNotifications.ts`, `pushTapRouter.ts`, `notificationsApi.ts` | Native push taps, foreground banners and inbox rows forward either URL field (`deepLink`, `deep_link`) to the shared incoming-link parser and existing role-aware queue. A meal-plan link replaces the generic inbox fallback, while specific safety-alert/booking actions keep their params. Complete URL trust is checked even for specific actions. Cold/warm URL opens wait for sign-in; push taps retain their existing signed-out drop and account binding. Untrusted origins are ignored; a trusted push URL without a mobile target retains its existing inbox fallback. No URL is blindly navigated or opened externally. |
| `api.ts` | Axios instance, auth interceptor, single-flight refresh, all typed API surfaces (`authApi`, `profileApi`, `foodApi`, `logApi`, `aiApi`, `workoutApi`, `coachApi`, `messagesApi`, `nudgesApi`, `recipesApi`, `listsApi`, …). |
| `api.ts` coach daily summary | `coachApi.getClientSummary(clientId, date?)` sends the existing `date` query, defaulting to the device calendar day from `getTodayString()`. Client detail passes that same day when mapping the returned food entries. This is a read-only query change; auth and consent handling are unchanged. |
| `api.ts` water/fast removal | `waterApi.deleteEntry(id)` calls `DELETE /nutrition/water/:id`; `fastingApi.deleteFast(id)` calls `DELETE /fasting/:id`. Both use the existing authenticated instance and the deployed [backend #858](https://github.com/BradleyGleavePortfolio/growth-project-backend/pull/858) caller-owned deletion contract. `WaterEntry` describes the saved id, ml amount and logged date returned by water reads/adds. No new auth, flag or dependency. |
| `accountBinding.ts` | Binds a request to one account and sign-in (`AccountBinding`: token subject + auth epoch). The request interceptor sends a bound request only with that account's credential and sign-in, every `authEvents` emit bumps the epoch and aborts bound reads in flight. Used by the Roman chat history and delete calls (mobile #331). |
| `sessionFence.ts` | One ordering rule for every write of the session credential pair (`supabase_token` / `supabase_refresh_token`): sign-in and sign-out writes, the token refresh commit, the refresh-failure sign-out and the one-time legacy AsyncStorage copy each hold the fence for their whole native write; a session generation moves on every sign-in / sign-out write, so a refresh or copy started under an older session publishes nothing (mobile #331). |
| `authActions.ts` | `signOut()` — the only caller that touches `SIGN_OUT_KEYS` directly. Emits `authEvents`. An ordinary sign-out keeps the signing-out account's own marks (first payment shown, Roman join offer, PROFILE-CACHE-M's setup done mark `onboarding_done:<user id>`, the saved app tour `tgp.clientTutorial.v1:<user id>`, what the account remembers of it `tgp.tour.v1:<user id>`, and the few others that `__tests__/whatSignOutLeaves.test.ts` names with the reason); a confirmed or scheduled account deletion removes them (`deletedAccountKeys`). That test reads every write to the phone in `src`: a new key needs its line there. The files a coach picked (`DocumentPicker/`), the money file made for taxes (`money-exports/`), the voice notes that were recorded and not sent (`ExpoAudio/`, on Android `Audio/`) and the pictures an Android phone kept (`image_cache/`) go at every sign-out too (`pickedPhotos.ts`). |
| `secureStorage.ts` | `getItem` / `setItem` / `removeItem` shim that uses `expo-secure-store` on native and `AsyncStorage` on web. Migrates legacy AsyncStorage tokens on first read. |
| `realtime.ts` | Subscribes to Supabase Realtime broadcast channels. Used only for "ping → go fetch" — never for row delivery. |
| `queryClient.ts` | The shared `QueryClient` plus an AsyncStorage-backed cache persister. Defaults: 30 s stale, 10 min gc (a client's weights a day, `lib/weightKeys.ts`; the coach's workouts seven days, also in the saved file, NO-SIGNAL-WORKOUT), no focus refetch, 2 retries on read, 0 on mutate; a save answered after its person signed out never answers its page (LATE-ANSWERS-M). |
| `queryCacheCrypto.ts` | Seals every persisted query-cache blob with AES-256-GCM (`expo-crypto`) before it reaches AsyncStorage. The key is made on the phone and kept only in `expo-secure-store` (after first unlock, this device only). A blob that will not open is dropped and refetched; a plain blob from an older build is used once, removed, and rewritten sealed. If the key store is unavailable nothing is written. Android backup is off (`android.allowBackup: false` in `app.json`). |
| `PersistedQueryCacheGate.tsx` | Opens the app for one person at a time: retires the last person's cache, clears the memory, brings back the own file (4 s at most), then shows the pages. A step that throws never leaves it shut (APP-OPENS-M). The drain and the restore may be passed over: the person goes in with an empty cache. The clear may not: a plain `clear()` is tried in its place, and if that throws too nobody goes in over the last person's data: the page then says that this phone could not open the account, and Try again starts the gate anew (`round`). The removal of a file is waited for one second (APP-OPENS-M-2). |
| `foodLogQueue.ts` | Offline queue for `POST /log/food`. Stored as a JSON array under `pending_food_logs`. Flushed by `RootNavigator` on offline → online. |
| `foodLogQueue.withoutFlush` (WEIGH-IN-FIX-M) | Runs a change once no flush runs, and lets none begin before it ends: a flush sends the copy it read at its start. |
| photo after an online food save (MEAL-PHOTO-M) | `submitSearchLogOnline` and `submitManualLogOnlineWithId` (`src/utils/log/logSubmit.ts`) and Repeat's `repeatPastMeal` (`src/utils/log/quickLog.ts`, its first saved food) hand the entry id `POST /log/food` answered to `mealPhotoAfterSave` (`src/utils/log/mealPhoto.ts`) once the save has resolved, never awaited and never throwing: a photo the open Add sheet keeps for the meal it shows (it follows the meal choice) and that day (uploaded at the pick, `src/api/mealPhotoApi.ts`) is attached with `PUT /log/food/:id/photo`; queued saves and the queue's flush never attach. Memory only; let go when the sheet closes, or the restaurant builder it was handed on to (with one line when no food took it), at sign-out or sign-in, and after its attach. |
| `messageOutbox.ts` | Style B messages outbox (`featureFlags.c3StyleB`, C3B-THREAD-R1; also `shareSendV1` for SHARE-B's share cards, `outboxOn`): the one ordered, keyed dispatcher for every client thread send. One at a time in the order written, each with its own `client_message_id` (the server dedupes on it); the first that fails holds the rest until tapped, or until a read of the chat finds it on the server (`settleOutbox`); a send that got no answer because the app went to the back is no failure and goes again by itself on return, under the same key; a refusal that can never be accepted holds nothing (`refusal`: a deleted quote goes without it, anything else goes back to the composer on a tap). Saved per user in AsyncStorage as `messages_thread_outbox_<id>`; sign-out handles it like the food and workout queues (one bounded try, named in the confirm, photos as photos, then removed), so nothing waits across accounts. |
| `messageOutbox.ts` and another coach (UNSENT-STAYS) | Each message keeps the coach it was written for (`to`: id and name; the page hands it over, else the coach this phone last heard of, saved as `messages_thread_coach_<id>`, or joined since). Before each send, and before photos go up, `readMyCoach` asks `GET /v1/clients/me/coach`; no answer sends nothing. For another coach the message turns `away`: it is never sent, holds nothing, survives a new start and leaves only when the client deletes it. `coachIs(uid, coach)` is how the chat and the line tell it who the coach is; it also puts the new coach into the saved account. A card from an open share sheet leaves the line instead, and the sheet says "Not sent". |
| `messageOutbox.ts` with photos (CHAT-PHOTO-LINE-M) | `sendPhotosViaOutbox(uid, { body, photos, replyToId })` puts one message with one to three photos at the end of the same line; the client's chat calls it (CHAT-PHOTO-M). Each photo is uploaded, then the message goes once under its one `client_message_id`. `sendingKey(uid)` is the message on its way; `removeFromOutbox(uid, key)` takes out one that failed, waits or has only its photos on their way; once the message itself is out it says false. A photo the server can never take, or whose file is gone, is refused like a text; the message never goes without it. |
| `chatPhotos.ts` | The files of those photos, for the coach's page too: `keep` (a JPEG under `documentDirectory/chat-photos/<account id>/`; only its name is saved), `uri`, `hold` / `letGo` (a tray or a page that shows it), `drop`, `sweep` (what a closed app left behind, at the first read of the line), `wipe` (sign-out: the whole folder), and `upload` (link, then one PUT, 60 s; stopped while the link is asked for, no PUT starts; reused for eight minutes, in memory only). No link, key or path is ever saved or logged. |
| `chatPhotos.ts`, picking (CHAT-PHOTO-M) | `pickFromLibrary(free)` opens the photo library for as many as are still free, no permission asked, and hands on no more than that whatever comes back (the line itself does not count); `makeSmall(account, file)` writes one anew from its pixels with `expo-image-manipulator` (JPEG, longest side at most 1600, never larger than it was, 0.75), so place, time and camera data stay on the phone, keeps it and deletes the picker's file. `null`: it cannot be read; it throws when it cannot be written. No camera: that waits for the owner (#203-D145). `package.json` has `expo-image-manipulator` built from its source on iOS: its finished form brings SDWebImage without the privacy file Apple asks for. `scripts/patch-expo-image-manipulator-priority.js` (after each install) runs its steps as work somebody waits for: iOS held them back on a busy phone, for minutes. What is not written after 30 s ends with `TOO_SLOW` (IPHONE-PHOTO). |
| `profilePictures.ts` (PROFILE-PICTURE-M) | The pictures of people, for `MonogramBadge` only: `usePicture(personId, link)`. The ids of a page go out in one `GET /me/people-pictures`; a picture is kept in the cache folder under its link without the query, so a new link to the same picture loads nothing. Who is not in the answer loses theirs here. Sign-out clears all. A server from before (404) is asked once. |
| `ownPicture.ts` (PROFILE-PICTURE-M) | This account's own: pick and crop, write anew, upload, save, remove, the community switch. `components/profile/OwnPicture.tsx` draws it and has the words. |
| `physicianOkSend.ts` | OK-SEND: tells the server once (`POST /me/onboarding/physician-ok`) that the client said "I have the OK" (`hooks/usePhysicianOk.ts`), an OK that is on the phone already too. The mark that it was sent (`physician_ok_sent`, secure store) leaves with the sign-out. No page reads it. Without a signal it goes at a next opening; a server that answers no, or has no route for it, is left alone for an hour. Bound to the sign-in of who said it. |
| `pickedPhotos.ts` | What the photo library left in the app's cache (`ImagePicker/`, `ImageManipulator/`). `clearPicked` erases it at the start of the app (`App.tsx`), after each pick for the coach chat and at every sign-out; nobody waits for it. A door that opens the library or the camera says with `readsPicked` whether a pick is open and which copies it still reads, and those stay: the tray of the coach chat, the space chat's photos, the meal photo. |
| `saveKeys.ts` | The one-time key (`client_uuid`) of a weight save (`weightApi.log`; backend #1206). Made when the save is sent; a send with no answer or a 5xx keeps its key for the resend of the same save (same fields, same session), so the server keeps one row; a 2xx or 4xx ends it, and so does a sign-out or sign-in. Memory only: an app restart ends every waiting key. A glass of water has one key too, the client store's (`withSaveKey` in `src/utils/log/saveKey.ts`, FR-921R2): `waterApi.log` sends it in the body as `client_uuid` and the same key in the `Idempotency-Key` header; a lost answer or 5xx keeps it for the same glass, a 2xx or 4xx or sign-out ends it, and so does the client store showing a water read of that day (`waterDayShown`; a read it drops ends no key). |
| `refreshQueue.ts` | Single-flight refresh coordinator (currently unwired; `api.ts` has its own equivalent). Kept as a tested helper for a follow-up consolidation. |
| `sentry.ts` | `initSentry`, `wrap`, `captureError`, `captureErrorWithoutPii` (same, but the event drops the signed-in user, request data and breadcrumbs via `stripPersonalData`), `setSentryUser`. No-ops when `EXPO_PUBLIC_SENTRY_DSN` is missing. |

## Data flow

```
Screen ──► api.<surface>.<method>(...)
        ▲
        │ request interceptor:
        │   secureStorage.getItem('supabase_token') ─► Authorization: Bearer
        │
        └─ response interceptor:
            ├─ no response  ─► reject with friendly "Cannot reach server"
            ├─ 401 + !_retry ─► coalesce into refreshPromise
            │                  │
            │                  ├─ success ─► retry original with new token
            │                  ├─ no answer ─► reject as "Cannot reach server", session kept
            │                  └─ refused ─► sign out (once)
            └─ otherwise ─► reject

Realtime:
  subscribeToMessages(userId, refetch) ─► private channel `messages:user:<userId>` (signed-in token)
                                       └─► ping (debounced 1 s) ─► caller refetches via REST
  subscribeToCommunityUser(userId, onPing) ─► private channel `community:user:<userId>` on the same client (api/communityRealtime.ts; one ping per event name)

Food log offline:
  enqueueSearchLog / enqueueManualLog ─► AsyncStorage('pending_food_logs')
                                       │
                                       └─► flush() ─► logApi.logFood with the item's food id as is
                                                      (usda_, off_ or a stored id; the server
                                                      resolves it); foodApi.create first only
                                                      for an item holding a food block (manual,
                                                      a no-id pick, or one an older build queued)

Sentry:
  initSentry() ─► reads EXPO_PUBLIC_SENTRY_DSN
              ─► strips Authorization / Cookie before send
  setSentryUser({id}) ─► tags subsequent events with the account id only (never the email)
```

### Token-refresh contract

The header comment in `api.ts` is the canonical write-up. Short version:

- One `refreshPromise` is in flight at a time. Concurrent 401s queue on it.
- A refresh the sign-in service refuses (invalid, expired or revoked refresh token) signs out exactly once (`signOut()`, which emits `authEvents.emit('logout')`).
- A refresh that gets no answer (no signal, a timeout, a gateway error, the sign-in service answering 429 or 5xx) never signs out (SESSION-KEEP-130): the waiting requests reject like a request with no answer ("Cannot reach server", no `response`), the stored session is kept and the next 401 tries the refresh again. Sign-out removes the workouts and foods still waiting on the phone, so it is never triggered by a weak signal.
- A voluntary sign-out first makes one bounded try (4 s) to send the foods saved offline, the finished workouts and the Style B coach messages waiting on the phone, their photos too (`sendUnsyncedLogs`). The age step and the name question only count what waits (`prepareSignOutConfirmOnPhone`, 1 s at most, no request is waited for; counting starts the space texts' outbox, so a space text that waits can go out then). The client Settings and Profile confirms come from `prepareSignOutConfirm`, which names anything still unsent, for example "2 workouts and 1 food have not synced yet and will be removed from this phone."; a second tap while it sends opens no second confirm (one guard for both, AGE-RECORD-M). When the workout database cannot be opened or gives no answer (2 s for each count, 0.5 s in the age step and the name question; SIGNOUT-LIMIT-M), everything else is still named and sent, and the box adds "Finished workouts could not be checked. Any that have not synced will be removed from this phone." Their removal is waited for 3 s; then the sign-out goes on, and the removal ends when the database answers. If the app is closed before that, or the database cannot be opened or needs more than 8 s to open, the rows stay on the phone: no other person sees, counts or sends them, and one that still waits goes out when its own person signs in again. The sign-out after a refused refresh skips the send: that session can no longer send anything.
- The `_retry` flag prevents an infinite loop if the retried request also returns 401.

## App-store / deep-link dependencies

None directly, but several side-effects matter for review:

- `sentry.ts` applies the content policy in `sentryPrivacy.ts` through `beforeBreadcrumb`, `beforeSend` and `beforeSendTransaction`: console breadcrumbs are dropped; request URLs keep only their route (no query, fragment or credentials, ID-like path segments become `:id`); a call whose route alone is health data (`HEALTH_ROUTE`) leaves no breadcrumb and no span; other breadcrumbs lose free text; events keep `user.id` only; `Authorization` and `Cookie` headers, request bodies, cookies and query strings are removed. The native SDKs get `enableNetworkBreadcrumbs: false` / `enableNetworkTracking: false` (iOS) and the `io.sentry.breadcrumbs.network-events=false` manifest flag (Android) so native capture stays quiet after JS re-initializes it. Auditors checking the Data Safety form rely on this.
- `services/realtime.ts` is the reason the Data Safety form lists *App activity → analytics* but **not** *Personal communications* over a WebSocket — Realtime here carries no PII.
- `secureStorage.ts` is the implementation behind the security claim that auth tokens are stored encrypted at rest on device.

## Security and tenancy

- All secrets are read from `EXPO_PUBLIC_*` env vars via `src/config/env.ts`. The Supabase anon key is public by design (anon role); the service-role key never touches the mobile app.
- JWT tokens move from Supabase → SecureStore → axios `Authorization` header. Refresh tokens follow the same path. Plain AsyncStorage is **only** used for non-sensitive flags (`user_data`, `onboarding_complete`, `pending_email`).
- `signOut` clears the access token, refresh token, role flag, onboarding flag, macros, pending email, and resets PostHog identity. It keeps the account's setup done mark (`onboarding_done:<user id>`, PROFILE-CACHE-M), so that client is not asked the setup questions again after signing back in; account deletion removes it. It does not clear `user_data` immediately — that's intentional so the subsequent welcome screen can show the last-used email.
- The Realtime client is constructed with `persistSession: false`, `autoRefreshToken: false`, `detectSessionInUrl: false`. It does not hold the user's session and cannot read RLS-protected rows. Channel name (`messages:<userId>`) is the only addressing primitive.

## Environment variables

| Variable | Required | Read by |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | yes (non-dev) | `api.ts` (via `config/env.ts`). Dev fallback exists for local boots. |
| `EXPO_PUBLIC_SUPABASE_URL` | yes | `api.ts`, `realtime.ts`, `utils/googleAuth.ts`, `utils/supabaseAuth.ts`. |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | yes | same as above. |
| `EXPO_PUBLIC_SENTRY_DSN` | no | `sentry.ts`. Missing DSN → no-op. |
| `EXPO_PUBLIC_ENVIRONMENT` | no | `sentry.ts` `environment` tag (defaults to `'production'`). |

Missing required env throws at module load — see `src/config/env.ts`.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Every request fails with "Cannot reach server" | Backend cold start (Fly.io free tier) or no network | The 30 s axios timeout covers cold starts. The interceptor surfaces the message but does not log the user out — `error.response` is undefined for network errors. |
| One 401 logs the user out | `_retry` was already set on a request that came back 401 the second time | Expected: the server rejected the refreshed token. User must sign in again. |
| "Cannot reach server" right after a 401, still signed in | The session refresh got no answer (signal dropped, sign-in service down) | Expected (SESSION-KEEP-130): the session is kept; the next request renews it once the signal is back. |
| Burst of 401s logs the user out | Should not happen — `loggedOutOnce` guards the emit. If you see it, check `refreshPromise` is being cleared correctly in `.finally`. | File a bug; the contract is documented in the `api.ts` header. |
| Every start ends at "I cannot reach the server. Your answers are safe.", Try again does nothing, and it stops after 24 hours | The saved query cache could not be brought back. Known trap: the library lays a running promise beside a read that has no answer yet, JSON makes `{}` of it, and `hydrate()` throws on that | Closed (APP-OPENS-M): a read without an answer is not written and not brought back, and a file that still breaks is removed, with one fixed sentence in the crash report and none of its content. A new way of writing the cache keeps both rules: `persistedQueryCache.opens.test.tsx`. |
| Realtime ping never arrives | WebSocket dropped (background → foreground), or the backend never broadcast | The screens that use Realtime keep a 60 s safety poll; foreground transition refetches. |
| Food log queue grows but never flushes | `flushFoodLogQueue` only runs on offline → online transition or on explicit caller invocation | Trigger a network change; a future round will add a periodic flush. |
| Sentry sees no events | `EXPO_PUBLIC_SENTRY_DSN` missing or invalid | Expected when running locally without secrets. `initSentry` is a no-op in that path. |

## Tests

```bash
npm test                # jest
npm run typecheck       # tsc --noEmit
npm run lint            # eslint --max-warnings 99999
```

Unit tests of interest:

- `services/__tests__/foodLogQueue.test.ts` — enqueue/flush round-trip.
- `services/__tests__/refreshQueue.test.ts` — single-flight semantics.
- `services/__tests__/secureStorage.test.ts` — migration from legacy AsyncStorage.

## Release notes

- The auth interceptor is allergic to changes. The header comment in `api.ts` lists the five concurrency scenarios it handles; do not edit the refresh path without re-running through that list.
- `EXPO_PUBLIC_API_URL` is required for production builds. The dev fallback is gated on `__DEV__` and will throw in a release build that is missing the var. This is intentional; `npm run validate:config` catches it before `eas build`.
- `secureStorage.ts` is the single security-critical file in this directory. The migration step exists so existing logged-in users don't get logged out on the upgrade that introduced SecureStore — leave it alone unless you intend to force re-login.
- Realtime is best-effort. The 60 s polling fallback is the contract; do not rely on the WebSocket for correctness.
- SecureStore keys owned by the app: `supabase_token`, `supabase_refresh_token`, and `biometric_unlock_enabled` (the opt-in flag for `BiometricUnlockGate`, owned by `src/hooks/useBiometricGate.ts`).
- `403 { code: 'LOCKED_DUNNING' }` (Smart Dunning v2 Day-10 lockout) is caught in the response interceptor. It reports to `dunningLockoutStore` with the backend request id and sets a specific `error.message`. The app shows one lockout screen (`src/entitlements/dunning`) and individual screens do not render their own error for it.
