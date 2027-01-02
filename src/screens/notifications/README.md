# Notifications — Phase 9

URL-bearing inbox rows retain `deepLink` / `deep_link` during normalization and use the same trusted, role-aware receiver as native and foreground push taps. Meal-plan links open the existing client daily meal plan, specific booking/alert actions retain their params, and untrusted origins never fall through to direct navigation. Rows without a URL retain their existing routing.

The global system-notification center for The Growth Project mobile app. This is distinct from the Phase 8 coach command-center inbox (`/coach/command-center/inbox`) — that surface covers direct coach–client messages. This center covers every other notification kind the platform can emit: coach notes, milestones, build-week gate approvals, system alerts, reminders, and coaching tips, for both client and coach roles.

---

## Purpose

Give every user a single, reliable place to see what has happened in their programme — with read/unread state, deep-link routing to the relevant screen, and per-kind channel control so they can tune the volume of each category. The bell icon in the app header shows the unread count at a glance.

---

## Screens

### NotificationCenterScreen

| Property | Value |
| --- | --- |
| Route name | `NotificationCenter` |
| Path label (analytics) | `/notifications` |
| Role | Client and Coach |
| Entry points | Header bell icon (both navigators), deep link |

#### State machine

```
idle
  ↓ mount
loadingFirst
  ↓ fetchNotifications(cursor=null) + fetchUnreadCount() resolve
loaded
  ─ pull-to-refresh → refreshing → loaded (new data)
  ─ scroll past 70% → loadingMore → loaded (appended)
  ─ tap row → markNotificationRead (optimistic) → navigate to actionScreen
  ─ tap "Mark all read" → markAllNotificationsRead (optimistic) → unreadCount=0
  ─ a block or unblock (blocked-users store changes) → rows cleared → loadingFirst
  ↓ fetchNotifications rejects
error (message shown in empty state)
```

#### Behaviour

- Infinite scroll, cursor-based, 25 items per page.
- Pull-to-refresh resets cursor and replaces the list.
- The screen stays mounted under Messages and ContactView, so a block or unblock clears the loaded rows at once and reads the list again; the server decides which rows a block hides (B-LSNOTIFY4-B1171-1).
- Empty state: "No notifications."; failed loads show the notification-specific error instead.
- Look (Style C, BELL-C-M): the shared `StyleCMastheadView` (Back, mark-all, title, unread line, preferences link) over the paper page. Its green is named once for both screens in `ground.ts`.
- Rows sit under italic day headings (Today, Yesterday, Earlier this week, then the month), drawn with the first row of each day so paging is untouched. No filter chips: rows arrive a page at a time and the phone keeps only a short kind for each, so a filter would hide rows that are not loaded yet.
- Rows use theme hairlines without fills, with a round tan tile holding the in-app banner's icon for that kind (`KIND_MARKS`, one table for both); unread is a small gold-brown dot and a semibold Inter title. Titles/body remain fully visible; relative times are 12 pt, and take their own line at the largest text sizes.
- Back, mark-all, and the notification-preferences text link have 44 pt minimum targets. Existing refresh, pagination and role-aware destinations are unchanged.
- Tapping an unread row marks it read (optimistic, then API), then routes to `actionScreen`.
- Tapping a read row routes without any API call.
- "Mark all read" fires `markAllNotificationsRead` and zeroes the badge immediately.

---

### NotificationPreferencesScreen

| Property | Value |
| --- | --- |
| Route name | `NotificationPreferences` |
| Role | Client and Coach |
| Entry point | `NotificationCenterScreen` notification-preferences text link, or `MoreStack → Settings` |

#### State machine

```
loading (fetchNotificationPreferences)
  ↓ resolves
idle
  ─ any toggle → saving (saveNotificationPreferences) → idle
  ─ save failure → revert to previous prefs
  ─ load failure → notification-specific notice + Try again or back
```

#### Controls

The list's masthead stays in every state (loading and failed too); below it, white grouped cards under small-caps overlines, one line per channel with its switch, and 44 pt controls preserve mute-all and every mapped category/channel switch. Check-in descriptions do not invent a coach-set goal or a midday schedule.

| Control | What it does |
| --- | --- |
| Mute all | Turns off all push, in-app and email notifications, session reminders included (the backend `muted` gate blocks every channel). The channel switches wait while it is on. |
| Quiet hours | QUIET-PICK (owner #DYN-E121, the look #DYN-E128): off for everybody until a client or a coach turns them on. The row says "Off" or the two times and opens `QuietHoursPage.tsx`, a full page over Settings: the sign on a door. Off, it says Come in and the button turns them on; on, it says Do not disturb with From and To, each a button that brings nine ready hours and, under Another time, the phone's own picker (`ui/pickers/PhonePicker.tsx`). Under the sign stands "Every night.", or "Every day." for hours that do not touch the night (not over midnight, from before 6:00 PM, to after 9:00 AM), and, while they are on, that the reminder an hour before a session still rings (`booking_reminder_1h`, for a client and a coach). The line under the sign counts down on this phone's clock (`untilWords`), only while the page is open. Messages and the in-app list are not touched; only the phone's alert waits until they end (the server decides what still rings: a session within the hour, a critical safety alert). On and every new time send `quiet_hours_enabled`, `quiet_hours_start` and `quiet_hours_end` together, off sends the first alone. A tap is saved at once, the wheels when they rest, and both when the page is left; what is tapped while a save is on its way is saved after it; the same time twice is not sent and the page says so. A failed save is said where the person is: on the page, or under the row. The row waits while everything is muted. What they do is `useQuietHours.ts`. A server whose row has no `quiet_hours_enabled` still keeps 9:00 PM to 8:00 AM for everybody: a card then states that, read-only, and sends nothing. Test: `__tests__/quietHours.test.tsx`. |
| Per-kind × per-channel | The kinds with a backend switch (`KIND_PREFS_PREFIX`: messages, check-in reminders) × 3 channels. Check-in reminders are `nudge_missed_checkin_*`, the same as the switch on Settings (no sender reads `missed_checkin_*`). Build week and milestones have columns too and no row: the app has no Build week yet and the server sends no milestone notice (SMALL-TRUTHS-M). Each has a 1-sentence description. One save at a time: the switches wait while a save is in flight (B-341-1). A failed save puts the switch back and says what happened by status, with a reference and the support address for a server failure, and shows the server's row when the change may have reached it (B-341-2, `notificationPreferenceErrors.ts`). |
| Plan renewal offers | STORE-B2 (App Store 4.5.4), FR-B2 B1: the yes to the Day 1 and Day 7 plan renewal offers, last under Notification types. Every client route here (You > Notifications, Settings > Notification settings, Preferences, the notification center's settings) reaches it. Clients only, while the entitlement read carries `renewal`, and only when `GET /notifications/preferences` returns `plan_renewal_offers_opt_in_at` (an older server keeps it hidden). It starts at the server's answer and is never on before the server says so; if that read fails, the whole screen shows the failed-load state and Try again reads both again. If the entitlement read itself failed (an offline launch), the screen reads it again when it opens and on every Try again (`screens/settings/usePlanRenewalGate.ts`, LO-908R2 B1); while it still fails, "Your plan renewal offers setting could not load. Check your connection, then try again." and a Try again sit where the row would be (owner 185-W1, 908-W1B-M). On writes `plan_renewal_offers: true`, off `false`, nothing else. Same one-save fence and failure words as the other switches, said under the row. Mute all does not lock it, so the yes can always be taken back. Words and parsing: `screens/settings/planRenewalOffers.ts`. Test: `__tests__/NotificationPreferencesScreen.planRenewalOffers.test.tsx`. |

---

## API endpoints

| Endpoint | Status | Description |
| --- | --- | --- |
| `GET /notifications?cursor=&limit=` | MOCKED | Paginated notification list, newest first |
| `PATCH /notifications/:id/read` | MOCKED | Mark a single notification read |
| `PATCH /notifications/read-all` | MOCKED | Mark all notifications read |
| `GET /notifications/preferences` | LIVE | Flat columns (`muted`, `<prefix>_push/_inapp/_email`), mapped by `preferencesFromBackend` |
| `PATCH /notifications/preferences` | LIVE | Only the changed columns (`preferencesToBackend`) |
| `PUT /notifications/timezone` | LIVE | Device zone (`source: 'device'`) on sign-in and foreground (`timezoneSync.ts`); falls back to the preferences PATCH on a backend without the route |
| `GET /notifications/unread-count` | MOCKED | Lightweight badge count polling |

All calls go through `src/services/notificationsApi.ts`. The mock flag is `NOTIFICATIONS_MOCK_ENABLED` in `src/config/featureFlags.ts`. Flip to `false` and add the real axios calls once the backend Phase 9 PR merges.

---

## Deep-link routing table

| `notification.actionScreen` | Navigator screen | Notes |
| --- | --- | --- |
| `Timeline` | `MoreStack → Timeline` | Milestone notifications |
| `Messages` | `HomeStack → Messages` (client) or `CoachNavigator → Messages` (coach) | Direct messages |
| `NotificationCenter` | `HomeStack → NotificationCenter` | Informational — stays on this screen |
| `MoreIndex` | `MoreStack → MoreIndex` | Build-week gate approvals |
| `Deliverables` | `MoreStack → Deliverables` | "New content" rows (`drip_released`), with `purchaseId` from `payload.client_purchase_id` so the screen lists that purchase |
| `UpdateCard` | `MoreStack → UpdateCard` (More index kept beneath) | The Day 3, Day 7 and dispute payment blocker (`dunning_blocker` with `payload.headline`); the full-refund notice of the same kind has no destination |
| `ClientConsultation` | `ClientsStack → ClientConsultation` (coach; Clients list kept beneath) | Both flag alerts (`coach_alert`, `payload.type` `onboarding_screening_review`: the join alert and, from backend FLAG-2, the coached completion alert) open that client's consultation answers (`{ clientId }`), headed by the name the read returns. A client account lands on its notification center |
| `CoachSafetyAlert` | `ClientsStack → CoachSafetyAlert` (coach; Clients list kept beneath) | A Roman safety alert (`coach_alert`, owner 57d; urgent, eating-disorder or crisis) opens that alert by id (`{ alertId }`). If the coach can't read it, the screen goes to Command Center > Actions. Rows sent before 57d carry `CoachActionQueue`, which opens Actions |
| `UnpaidChoices` | `ClientsStack → UnpaidChoices` (coach; Clients list or the bell kept beneath) | The daily alert about a plan that stayed unpaid opens the coach's choice (UNPAID-CHOICE-M). No params: the page reads who still waits, and says so when nobody does. |
| `undefined` | No navigation | Informational only |

Rows without `payload.title` use their kind's push title: "New content" (`drip_released`), "Your free trial" (`trial_ending`), "Payment" (`dunning_blocker`; the blocker shows its `payload.headline`), "New purchase" (`coach_new_purchase`). A free package is no purchase (FREE-PACKAGE): with `payload.is_free` the same kind reads "New client" (`payload.is_new_client`) or "Free package" (somebody who already is a client); its link opens that client. Other kinds fall back to "Update".

---

## Components

| Component | Location | Purpose |
| --- | --- | --- |
| `NotificationBadge` | `src/components/NotificationBadge.tsx` | Bell icon badge; count capped at "99+"; theme accent background; `onForest` (Home's masthead): cream with ink words |
| Center row | `NotificationCenterScreen.tsx` | Scoped hairline row; read/unread dot, outline kind icon, full title/body, relative time |
| `ForegroundNotificationBanner` | `src/components/ForegroundNotificationBanner.tsx` | In-app banner for foreground pushes, mounted once by `RootNavigator` over the signed-in client and coach apps; the Masthead slip (#203-E44): shows the notification's own title and body with the kind's mark (by the data's kind or type); its tap is the device tap; auto-dismisses after 4 s; swipe-up to dismiss; a safety alert (`CoachSafetyAlert`) takes the safety look and stays until closed or opened; a push whose tap would land on the screen already open shows nothing; pushes arriving while a card shows become one card with a count (REFINE-966) |

---

## Push notification handler

`src/services/pushNotifications.ts` (extended in Phase 9):

- `installForegroundHandler()` — call once from `App.tsx` after the navigation tree mounts. Suppresses the native system alert and writes the notification's title and body, with its tap from `pushTapOf` and its data's kind (else type) beside it, to `foregroundBannerStore` instead (a notification with no title and no body writes nothing). The store's `showBanner` holds the open-screen, safety and count rules. `ForegroundNotificationBanner` renders from that store.
- `installNotificationResponseHandler()` — handles taps on background/killed-state notifications; routes via `onResponse` callback.
- `pushTapOf(data)` — the one content-to-tap mapping (FOREGROUND-BANNER-M): the screen (`actionScreen`, a `plan_renewal` push's renewal pop-up, else the kind's fallback screen), the decoded params and the link. A device tap, a cold-start tap and the banner's tap all hand its three outputs to `routePushTap`, so the banner lands exactly where the device tap of the same push lands.

Where the banner shows: `RootNavigator` mounts it inside the `NavigationContainer` and inside `PersistedQueryCacheGate`'s children, only while `pushSessionFor(authState, sessionUserId)` is `app` (student, package_prompt, coach). It is not drawn while signed out, in onboarding, the age check, the coach wizard or the Day-1 win, on the startup pending or error views, while a user's cache restores, or behind the biometric lock. Sign-out clears it (`resetUserScopedStores`).

The Zustand store is `src/store/foregroundBannerStore.ts`.

---

## Env vars / feature flags

| Name | File | Default | Purpose |
| --- | --- | --- | --- |
| `NOTIFICATIONS_MOCK_ENABLED` | `src/config/featureFlags.ts` | `true` | `true` = in-memory mock; `false` = live backend |

No additional env vars are required while mocked. When live, the standard `EXPO_PUBLIC_API_URL` used by `src/services/api.ts` is sufficient.

---

## Tests

| File | Asserts |
| --- | --- |
| `src/__tests__/notificationCenter.test.tsx` | Renders list after load |
| | Shows unread banner when count > 0 |
| | Calls `markNotificationRead` on unread row tap |
| | Badge count decreases after mark-read interaction |
| | Calls `markAllNotificationsRead` on "Mark all read" tap |
| | Shows neutral empty state, hairline layout, each kind's destination, back, preferences, refresh and pagination |
| | Preferences screen renders all 8 kind sections |
| | Preferences screen calls `saveNotificationPreferences` on mute-all toggle |
| | Badge renders "99+" for count > 99 |
| | Badge renders nothing for count = 0 |
| `__tests__/notificationsStyleC.test.tsx` | The Style C look: masthead ground, day headings, tiles, unread dot, small text colour, the settings cards and rows, and the settings masthead in every state |
| `src/__tests__/moneyInboxRows.test.tsx` | Backend money rows (content unlocked, trial ending, payment blocker, full refund, new purchase) get real titles; "New content" opens Deliverables for its purchase and lists it; the blocker row and an `UpdateCard` push open the card screen; a coach never does |

---

## Future work

- Replace mock with live backend calls once the backend Phase 9 PR merges. Flip `NOTIFICATIONS_MOCK_ENABLED = false` in `featureFlags.ts` and implement the axios calls in `notificationsApi.ts`.
- Add swipe-to-delete on individual rows (backend needs a `DELETE /notifications/:id` endpoint).
- Notification grouping by kind (collapsible sections) once the list grows beyond 50 items.
- Rich push payloads (image, action buttons) — requires Expo Notifications v3 + backend change.
- Quiet hours by day of the week.

## Push tap routing (launch)

- `installNotificationResponseHandler(routePushTap)` is installed once in `App.tsx` (skipped in screenshot mode). It handles live taps and the cold-start tap from `getLastNotificationResponseAsync`, de-duplicated by notification id.
- `src/services/pushTapRouter.ts` delivers a tap only when RootNavigator reports an explicit app session (`setPushSession(pushSessionFor(authState, userId))`): `student`/`package_prompt` mount the client navigator, `coach` the coach navigator. Bootstrap and every onboarding root (lean questions, Day-1, Day-1 win, coach wizard) hold the tap. Sign-out drops it, a tap that arrives while signed out is dropped, and a session for a different user id drops it.
- Destinations are a role-aware allow-list of real nested routes. Client: `Messages`, `NotificationCenter`, `Habits` -> `Home`; `PlanRenewal` (a `plan_renewal` push, RENEWAL-M) -> `Home/HomeMain`, then Home re-reads the plan and opens the renewal pop-up when the server has it due; `Timeline`, `MoreIndex`, `Membership`, `Deliverables` -> `MoreTab`; `WorkoutMain` -> `WorkoutTab`; `CommunityEventDetail` -> `CommunityTab` (community + events flags). Coach: `Messages` (root tab); `NotificationCenter`, `NotificationPreferences` -> `ClientsStack`; `ClientConsultation`, `CoachSafetyAlert` -> `ClientsStack` (Clients list kept beneath); `CoachActionQueue` -> `CommandCenter` (Actions tab); `CreditPackCheckout` -> `SettingsStack` (gated wrapper, neutral copy on hidden iOS); `CommunityEventDetail` -> `CommunityStack/CoachCommunityEvents` (coach community + events flags). Unknown or unavailable names land on the role's notification center.
- Client `UpdateCard` -> `MoreTab` opens the card screen with the More index kept beneath (`initial: false`): the payment blocker row, and the dunning "Payment" push once the backend sends `actionScreen: 'UpdateCard'`. A coach naming it lands on the notification center.
- Push params are decoded to at most 8 string values (200 chars each); the delivered-id dedupe set keeps the last 200 ids.
- The OS permission prompt is no longer shown at sign-in. `registerForPushNotifications({ requestPermission: false })` only registers the token when permission is already granted. The prompt comes from `components/home/PushPermissionCard.tsx` on client Home and on the coach landing screen (`audience="coach"`, C-S-PUSH-3): Clients, or Overview with `coachTabsV2` on (COACHLAND; `navigation/coachLanding.ts` picks the landing and places the ask there only, so it is asked once), and only when the user taps "Turn on".
