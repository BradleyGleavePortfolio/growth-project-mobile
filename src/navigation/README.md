# Navigation

| Slice | Behavior |
|---|---|
| C8-WEEK | No new route: `Report` renders Week in review only with `clientProgressV2` on. Progress keeps its existing View progress report door; Back stays in the stack it was opened in (Home or More). The flag stays off by default. |

C8V2-2B adds no route. With clientProgressV2 on, More > Progress keeps its back-only
header in the masthead forest with light text and status bar (`backOnlyHeader(title,
onMasthead)`), so the bar and the page read as one surface.

STYLE-MEALPLAN-M adds no route. `backOnlyHeader(title, onMasthead)` also takes a colour:
a string paints the bar in that ground with light text. The three C2 Style C plan routes
in More (`Fast`, `ClientMacros`, `ClientDailyMealPlan`) pass `PLAN_BAND`
(`surface.forestBand`, the plan masthead's forest), so the back chevron sits on the same
forest as the page. `true` keeps Progress's masthead forest, and `false` (Habits,
CoachSharing, Timeline) keeps the bone bar with ink text.

Day One cards enter the existing Food / Home > Habits / You > Progress loggers without marking completion. `ClientNavigator.onDay1Saved` forwards only focused, successful saves; `RootNavigator` matches and consumes the selected type for the committed user, then shows `Day1WinScreen(savedWin)` for the server note while retaining the mounted navigator. `day1NoteVisible` temporarily hides the open food sheet, without clearing its meal, search or success feedback. Continue reveals that same logger without re-arming completion. See `screens/client/first-win/README.md`.

Coach tab labels use the same one-line Inter tokens and fitting props as client tabs. Labels come from each route's existing title so no string override bypasses the shared renderer. The label reclaims the bottom-tab button's 5 pt side inset. Every button keeps the native tab role; Messages announces the visible unread badge, and iOS labels retain the tab position. Tab order, destinations, feature gates and selection haptics are unchanged.

COACHTABS (`featureFlags.coachTabsV2`, `EXPO_PUBLIC_FF_COACH_TABS_V2`, default off; off, the bar is today's): the coach bar is Overview, Programs, Money, Calendar, Messages, Clients (owner 10-15). Money (`MoneyStack`) is the Settings routes opening on `CoachMoney`, with no Back on its root. Calendar (`CalendarStack`) is `CoachBookingInbox`, with Hours and rules (`CoachHours`: availability, booking options, appointment types, time off) under its 44 pt gear; it opens on the coach's week and, while its tab Week stands, sets the two week arrows at the left of the bar itself (`navigation.setOptions`; not where the page is pushed and the bar has Back; COACH-WEEK-M). Settings, Community and Team stay registered tab routes with their bar items hidden, so every `navigate()` and push target still lands. They open from Overview's 44 pt gear, a Community button in the Messages header (only with `coachCommunity`) and one Team row at the top of Clients (`coachTeamEntry.ts`, Team Mode head coaches only). While one is open, the tab that holds its entry stays selected and a tap on it goes back there (Messages goes to Community's first page instead while `chatOpensSpaces()`, CHAT-COMMUNITY-M below); `backBehavior: 'history'` sends Back to the tab the coach came from. Labels grow to at most 110% (K4). Clients mounts with the app (`lazy: false`, COACHTABS-CLIENTS-ROOT), so a jump into a Clients screen from another tab or a push opens on top of the client list, and Back and the Clients tab land on the list. COACHTABS-NAV: Messages is a stack (`MessagesInbox`, a chat and its contact page, Broadcasts, Community reports), so what opens from Messages (`coachInbox.ts`) opens there and Back returns to Messages (owner COACH-CHAT-BACK op 1); with the six tabs, a chat opened from a client's file (its Message {first} buttons, Summary's Messages and Logs' Send feedback; SAFETY-CARD, #CARD-MESSAGE-DEST, #CARD-MESSAGE-ALL op 1) opens in Messages through `openInboxChat`. A jump to a tab's root carries `pop: true` (back to the open one, never a second copy), and every jump into a Settings screen carries `initial: false`, so Settings home stays beneath it. Tests: `__tests__/coachTabsV2.test.tsx`, `screens/coach/__tests__/coachTabsV2Entries.test.tsx`.

COACH-SESSION-C-M: `CoachSession: { sessionId }` stands in the Calendar stack (six tabs) and in the Clients stack (without them), with no bar of its own and `getId` by the session, so a push about another session opens its own page over the open one. A push, a notice or a link with a session's id opens it over the list (`initial: false`), without one the list. Test: `__tests__/coachLanding.test.tsx`.

COACH-BOOK-M: `CoachBook` (`{ clientId?, startAt? }`, in the Clients and the Calendar stack) books a session with a client. Its plus stands in the Calendar's bar only while the coach's week does: the week's page says so through `weekStands.ts`, so an older server draws no plus. At 320 to 359 wide or above 130 percent text "This week" and "Today" in that bar are a sign, so that its six things fit.

COACH-HOURS-CHART-M: the page under the Calendar gear (`CoachHours`) is Your hours: the week as a chart with this week's time off as an outline, each booking rule with its value, and the ways into availability, booking options, appointment types and time off. The gear is still called Hours and rules. `CoachBookingOptions` takes an optional `rule` and opens at it.

CHAT-COMMUNITY-M (owner #ALM-E132): with `coachTabsV2`, `coachCommunity` and `communityHomeV2` or `communitySpaceChat` on (`chatOpensSpaces()` in `coachInbox.ts`), a tap on the Messages tab always lands on Community's first page, the spaces home (`CommunityStack` > `CoachCommunityHome`), from another tab and on a second tap too, whatever page was left open there, and on its Home half (the spaces) when Activity was left open (`onMessagesTap`, called by that tap only) (#ALM-E146). The tab dispatches `StackActions.popToTop()` to Community's own stack, so a page that holds its Back (New space) is asked first; typed chat messages stay as drafts, and an unsent broadcast stays open under its own tab. The tab keeps its name, icon and badge, and a client's chat still opens in Messages from a push, Overview or the client's file (`openInboxChat`, `pushTapRouter.ts`). Broadcasts, whose button is in the Messages list's header, has the same button on the Clients tab for as long as the tab opens Community (`BroadcastsEntry` on both client lists; a first read that failed is asked again on the list's pull and when the phone is back online); it opens in Clients and Back returns there. With `coachTabsV2`, `coachCommunity` or both spaces switches off the tab opens the Messages list, as above, and that header is the button's only place. Test: `__tests__/chatCommunityM.test.tsx`.

CLIENT-MESSAGES-ROW-M (owner #203-E227): while `chatOpensSpaces()`, the first row of the spaces home, "Client messages", opens the list of client chats in the Messages stack (`openClientMessages` in `coachInbox.ts`; what was left open over the list is popped, and an unsent broadcast is asked about first). Back from the list is the spaces home, the tab the coach came from. The row shows the number of the tab's badge: `CoachNavigator` hands it on through `CoachUnread`, and it is undefined until a first read has answered. That one reader reads again when the spaces home comes to the front and on its pull (`readUnreadAgain`; two within a second are one read), and an older answer never takes a newer one's place. Test: `__tests__/chatCommunityM.test.tsx`, t11 and t12.

LAST-MENDS-5: a client's file and "Give a program" opened from the Home's New clients list carry `from: 'home'` (`FROM_HOME` in `backToHome.ts`); one step back from them shows the Home, where the list still stands (`useBackToHome`). Chats keep COACH-CHAT-BACK.

COACH-CHAT-BOX-M (goal pictures #ALM-E202): the chat between a client and the coach is the whole screen on both sides. `chatHidesTabBar` (`chatTabBar.ts`) takes the bottom bar away while `Messages` or `ClientMessages` lies over another page of its tab, so Back always leads out; as the first page of a tab the bar stays. The page keeps the room of the home line itself (`useChatFoot`).

SAFETY-CHAT-ROUTE (agent 159; COACH-CHAT-BACK and #CARD-MESSAGE-DEST op 1): with the six tabs, Message {first} on a safety alert (`CoachSafetyAlertScreen`, from its card, push or inbox row) and Send check-in on a weekly insight (`ClientInsightScreen`, its drafted check-in still prefilled through `initialDraft`) open that client's chat in Messages through `openInboxChat`, like every other chat button: Back lands on the inbox, then on the alert or insight, still open in Clients. Off, the chat opens over the screen, as before. Tests: `src/__tests__/coachChatRoute159.test.tsx`, `__tests__/coachTabsV2.test.tsx`.

COACHTABS gaps (agent 153; `src/screens/coach/__tests__/coachTabsGaps153.test.ts`): the Calendar tab root is named by its own page (`<Masthead underBar title="Calendar" />`, in every state) right under the forest bar below, which holds the gear alone (`headerTitle: ''`; the coach's week has its own title and arrows, COACH-WEEK-M); the coach Community terms agreement draws a 44 pt Back (`CommunityTermsGate` `onBack`, flag on only) that leaves without agreeing; the Brief Money action, Team profile Open Money and Package edit Open Money switch to the Money tab root with the flag on. The store build sets both `EXPO_PUBLIC_FF_COACH_TABS_V2` and `EXPO_PUBLIC_FF_COACH_COMMUNITY`: coaches have the six tabs and Community there.

COACH-BARS-C-M (owner #DYN-E31), the forest bar: the coach pages that keep the phone's own bar take `forestBar` (`forestBar.tsx`: the masthead's forest, light words, no line under it) as options and `forestBarLayout` as `layout`, which paints the strip behind the clock (`StatusBarBand`) the same green while the page is in front. Both are needed: the bar's options never reach that strip. They are the whole Calendar stack; Macros, Consultation, Featured coach, Community reports and Reported post in the Clients stack, and the last two in Messages (Broadcasts and New message draw their own green top); Inbox, Post, Moderation and Events in Community (`FOREST_BAR_ROUTES` in `coachCommunityScreenLayout`, since a Screen's own `layout` would replace the stack's and its light theme). The page under such a bar draws its top with `<Masthead underBar title=... />` (`screens/coach/meals/mealUi.tsx`), as Hours and rules does. No page paints the bar itself, or the clock: the strip asks for the light clock while it is green. In Community a page's `title` is the back word an iPhone shows on the page opened over it, so the Home is "Community", and a page without one hands over none ("Back"), never its route name. Test: `__tests__/coachForestBars.test.tsx`.

COACH-REPORTS-M (owner #DYN-E88 point 6, #ALM-E202): `CoachCommunityModeration`, "Community reports", no longer shows that forest bar on any of its three doors, though the navigators still hand it one. The page hides the phone's bar (`setOptions({ headerShown: false })`), draws its own white one with Back and paints the strip behind the clock in the page colour (`useStatusBarBand(fp.surface)`), on which the clock is dark. Its `title` stays set for the back word on the page opened over it. Test: `__tests__/coachReportsBar.test.tsx`.

The coach's bar steps aside inside Community in a chat, in a thread and on the forms (COACH-EDIT-LAYOUT-M, #ALM-E202): ten route names in `CoachNavigator`'s CommunityStack options. Every other page keeps it (Home, Direct messages, Inbox, Events, a post, a voice note). A list page among the ten that does not clear the phone's own bar by itself stands in `LIST_TO_THE_EDGE` (`CoachCommunityNavigator.tsx`). Test: `communityFullScreen.test.tsx`.

COACHLAND (owner 10-15 "coaches land on overview/home page"): with `coachTabsV2` on, every coach opens on Overview (`CommandCenter`) on cold start, sign-in, reopening after the app was killed and account switch; flag off, real coaches still open on Clients. `coachLanding.ts` (`coachLandingTab()`, CoachNavigator's `initialTab`) is the only place the coach's first screen is picked, and the coach's deferred push ask (C-S-PUSH-3) renders on that screen only (Overview's `CoachHomeCards` or `ClientsListScreen`): nothing saves navigation state or the last tab, the linking config has no coach route, and `RootNavigator` mounts `CoachNavigator` afresh for each signed-in coach. Push taps still open their own target after it mounts. Test: `__tests__/coachLanding.test.tsx`.

React Navigation v7 is the routing layer. `RootNavigator` decides which sub-navigator is mounted based on auth + onboarding state, and owns the deep-link configuration that all `tgp://` and `https://app.trygrowthproject.com` URLs flow through.

MOBILE-DEEPLINK: `incomingLinks.ts` validates the complete URL before any routing or auth-link side effect. It restores the authority segment for both registered custom schemes (`tgp`, `com.growthproject.app`) and accepts HTTPS only on `app.trygrowthproject.com`. Public auth links remain with the native linking receiver; authenticated links share the role-aware `pushTapRouter` queue across cold start, foreground opens and push `deepLink`/`deep_link` payloads. URL opens while signed out wait for sign-in; account-bound links and pushes never cross a sign-out/account switch. `meal-plan/:assignmentId` requires a UUID and opens only the client's existing `MoreTab/ClientDailyMealPlan`, preserving More underneath; the screen selects only from the signed-in client's own assignments and keeps its existing unavailable state. Coach links resolve only to coach routes; a client-file link gets its display name from the existing scoped summary when the URL supplies only an ID. Unknown origins, paths and invalid IDs are ignored, never opened externally.

## Purpose

- Centralise the auth gate. There is exactly one place where "is this user signed in, and which experience do they get?" is decided: `RootNavigator.bootstrapAuth`.
- Map deep links to a single screen (`CreateAccount`) so an invite-code URL always lands in the right place, regardless of which navigator is currently active.
- Keep the per-role navigators (auth, onboarding, client, coach) self-contained. Adding a screen to one role does not require touching the others.
- Handle the offline → online transition by flushing the food-log queue when the network returns.

## Key files

| File | What it does |
| --- | --- |
| `RootNavigator.tsx` | Decides between `unauthenticated`, `onboarding`, `coach`, `student`. Owns the `LinkingOptions`, the `NavigationContainer` theme, and the offline banner. Every navigator draws inside `ScreenArea` (`src/ui/layout/ScreenArea.tsx`, OFFLINE-BAND-ROOT-M), whose own safe-area provider gives the screens the area's insets, so while the offline band shows each screen starts right under it (C2_offline) and keyboard views count the band (`useScreenAreaKeyboardOffset`); the band, the cache gate's restoring view, the push slip, the startup screens and the Day 1 note stay outside on the window's inset, and Modal content reads the window's top through `useWindowInsets`. There is no global floating chat widget — it was deleted in #63 along with the `hideWidget` predicate; the dedicated AI surface is `AIGuideScreen` under the client `MoreStack`. |
| `AuthNavigator.tsx` | Stack: `Welcome`, `Login`, `CreateAccount`, `ForgotPassword`, `RoleSelection`, `AcceptInvite`, `AuthCallback`, `SupportInbox` (the in-app support screen, so a signup notice that says "contact support" can open it before Settings is reachable; registered as `PreSignInSupportInbox`, which resets a previous user's chat session before opening it, #306 fix round 3). The only navigator that's reachable from a deep link. `RoleSelection` params: `{ inviteAttachError?: string; inviteCode?: string; signupNotice?: SignupRoleNoticeKind } \| undefined`. `inviteAttachError` puts the screen in retry mode after signup reported `invite_attached:false`, and `inviteCode` prefills the field. `signupNotice` (C13) names a role-request fact to show once; the persisted copy in `lib/signupRoleNotice` is the fallback, so a remount cannot lose it. |
| `CoachWizardNavigator.tsx` | The coach gate (`RootNavigator` shows it while `GET /coach/onboarding` reads incomplete, and also when that read fails or stalls past the 8 s startup limit while this coach's own phone draft `coach_consult_v1:<id>` holds an unfinished consultation; that draft read is bounded to 2 s, and with no draft the start still fails open to the dashboard. ONB-SWEEP-SOL-135 B2, `src/__tests__/rootNavigatorCoachResumeOffline135.test.tsx`). Default export: the coach consultation (`src/screens/coach/consultation/CoachConsultationFlow`, K0-K8, see `src/screens/coach/README.md`), the only onboarding for every new coach; no money step comes before it (B02). Completion (`POST /coach/consultation/complete`, or the wizard step 6 + complete on a backend without it) writes the local complete flag and emits `authEvents`, so the coach app opens on Clients; Get paid, first package and invite stay as optional next steps on the Overview checklist. Paused screen offers Sign out (confirmed). COACH-CONSULT-M-134, agent 134. The earlier five-step setup is the named export `CoachSetupWizard`, not routed, kept for its tests (safe-area insets, 44 pt Back, cold-resume Back by replace, COACH-EDGES-132). |
| `ConsultationOnboardingNavigator.tsx` | Every new client (B14). Completed consultation clients enter the app without Day-1 onboarding or the first-win prompt; lean clients retain the separate first-win action. A native stack (Consultation, DeleteAccount, DataExport): the under-16 stop and paused screens open Download my data and Delete my account (AGEDELETE, App Store 5.1.1(v)). See `src/screens/consultation/README.md`. |
| `Day1OnboardingNavigator.tsx` | Retained legacy stack, not mounted after completed onboarding. Notifications advance directly to Ready; the ineffective check-in-time step is not registered, and an old CheckInTime checkpoint maps to Ready. |
| `OnboardingNavigator.tsx` | The legacy 10-step flow. Nothing imports or mounts it, so it is in no build (HIDDEN-OUT-M). |
| `ClientNavigator.tsx` | 4-tab bottom bar, icons-only. Route names: `Home`, `WorkoutTab`, `Log`, `MoreTab`. Accessibility labels: `Home`, `Train`, `Log food`, `Profile and more` (`You` with `featureFlags.youTabV2`, which also makes `MoreIndex` the You home, `YouScreen`, instead of `MoreScreen`). `Home`, `WorkoutTab`, `Log` and `MoreTab` are nested native stacks. `Log` is Food (RECIPES-FOOD-M): `FoodDay` (`LogScreen`) first, over it `Kitchen`, `Recipes`, `RecipeDetail`, `GroceryList`, `PrepGuide` and what they and the day open (`PlanMeal`, `FoodWeek`, `ClientDailyMealPlan`), so Food stays lit and Back leads to the day. What opens Food from outside calls `openFood` (`openFood.ts`), which leads to the day itself; never a bare navigate to `Log`. The five pages that moved keep their names in `MoreStack`, which leads each to its page in Food (`MovedToFood`). The Profile tab (`MoreTab`) houses every secondary screen, including `AIGuide` and `Membership`. `RecipeDetail` accepts a single serialisable `{ recipeId: string }` param — never the whole recipe object. Paid screens are wrapped with `withProtectedScreen`; `Messages` is deliberately not (basic DM with the coach is free server-side, and it is the action the iOS coach-managed gate offers). |
| `CoachNavigator.tsx` | 5-tab bottom bar (Clients / Dashboard / Templates / Messages / Settings). The Clients tab is a nested stack (`ClientsList`, `ClientDetail`, `ClientMessages`, `InviteCodes`). The Settings tab is a nested stack (`SettingsHome → Billing → TrustCenter`) so child screens are reachable from a single tab. `CreditPackCheckout` is registered through `withNonP2PPurchaseGate(…, creditPacksHidden)`, so on iOS the route (including direct and notification navigation) renders the neutral hidden state, except on a US-link build (`EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK`, clinic profile), where it opens and hands checkout to the system browser. Tab bar look (REDO-COACH-133): bone bar with a hairline top, outline icons (Team uses `briefcase-outline` so it no longer matches Community), 11 pt Inter labels (500 focused, 400 at rest), a forest unread badge and a selection haptic on every tab press. Tabs, order, routes and badge counts are unchanged; the Coach row of `__tests__/tabBarPolish125.test.ts` reads `bgPrimary`. |
| `CommunityNavigator.tsx` | The client Community tab stack (`featureFlags.communityTab`), behind the one-time `CommunityTermsGate`. A client with no coach sees `CoachOnlyGate` ("Community comes with a coach", one forest "Join a coach" that opens the coach-code path) in front of the terms and the stack (owner 10-09 00:0x, B-ROMANLOCK-135). With `featureFlags.communityHomeV2` (default off) the stack's root is `CommunityHomeScreen` instead of `CommunityTabScreen` (C6-M1S). |

## Data flow

`CoachMealTemplates` stays unregistered (MEAL-TEMPLATES-ROUTE-132). With `EXPO_PUBLIC_FF_MEAL_PLANS_V2` on (MEALBUILD), the Programs stack registers `MealEditor` (`CoachMealTemplatesScreen`, now the meal editor), `MealFoods` (its food search), `DayPlanBuilder`, `MealPicker` and `MealPlanAssign` and Programs shows Workouts, Meal plans and Meals; off, Programs is unchanged.

`ClientsStack.ClientDetail` accepts optional `initialTab: 'workouts' | 'logs' | 'timeline' | 'progress'` (each row of the UI-4 peek sheet opens its own). Omission opens Summary, and route updates also select the tab on an already-mounted screen.

```
App.tsx mounts RootNavigator
   │
   ├─► bootstrapAuth()
   │     │
   │     ├─ secureStorage.getItem('supabase_token')      // migrates legacy AsyncStorage on first read
   │     ├─ AsyncStorage.getItem('user_data')
   │     ├─ AsyncStorage.getItem('needs_role_selection') // gate after Google / codeless signup
   │     ├─ AsyncStorage.getItem('onboarding_complete')  // student-only
   │     │
   │     └─► setAuthState('unauthenticated' | 'name_ask' | 'onboarding' | 'age_check' | 'coach' | 'student')
   │
   ├─► onAgeConfirmationRequired ─► 'age_check'        // a 403 AGE_CONFIRMATION_REQUIRED in the client app
   │
   ├─► authEvents.onAuthChange ─► bootstrapAuth        // re-runs on logout / login emit
   │     // after a sign-in: the person is committed, the first page not known yet = StartupPending, never AuthNavigator
   │
   └─► useNetworkStatus ─► flushFoodLogQueue() on offline → online
```

Age gate (AGEGATE16, owner #C8-UNDER18-B): every client confirms 16 or older before the client app. A client past setup whose cached profile has no 16+ `date_of_birth` is checked once against `GET /auth/me` (`lib/ageGate.clientAgeConfirmed`); a server date is cached, no date opens `'age_check'` (`screens/consultation/AgeCheckScreen`, the consultation's own B2 question and under-16 stop screen), and saving it re-runs `bootstrapAuth`. No answer from the server (failed, timed out or unusable) opens `'age_check'` too, never the app (FIXAGE R2); the backend refuses client routes with 403 `AGE_CONFIRMATION_REQUIRED`, which `services/api` reports and which moves `'student'`, `'package_prompt'` or `'day1win'` to `'age_check'`. Setup (`'onboarding'`, which asks B2 itself), coaches and owners are never interrupted. FIXAGE2 R7: the cache lets a client in only if every cached date (`date_of_birth`, legacy `dob`) is 16+; `patchUserCache` writes one date under both names; a refusal clears the cached date and, during a start past the age check, a cold one or the wait after a sign-in, wins over that run (`bootGuard.begin()`). FIXAGE2 R5: `signOut()` first calls `releaseAgeHolds()`, so no Sign out waits on the age step. `AgeCheckNavigator` (AgeCheck, DeleteAccount, DataExport) keeps every way out: on the question one "Account and support" link opens the shared `ActionMenu` sheet (Download my data, Delete my account, Contact support, Sign out); the stop screen shows those four rows (FIXAGE3 R9). The consultation's own under-16 stop and paused screens show the same four (`ConsultationOnboardingNavigator`, AGEDELETE). AGE-RECORD-M: a start that waited for an answer writes (birth date, `onboarding_complete`, support identity, the coach's setup row) only while the phone still holds its account (`held()`); a `GET /auth/me` naming another account counts as no answer.

Store age (AGE-PART-1, #CABO-E78; `featureFlags.storeAge`, `EXPO_PUBLIC_FF_STORE_AGE`, off): with the switch on, `lib/storeAge` asks the phone's store beside the start for the age range of its account, through the native part `modules/store-age`. Google is asked with `getApplicableAgeFeatures`, Apple with `isEligibleForAgeFeatures`, and the range itself only where the store says that a law applies. Nobody waits for the answer. Under 16 shows `screens/consultation/StoreAgeStop` in place of every page: client, coach and signed out. No answer, an error, a phone or file without the native part, and 16 or older change nothing; the typed date counts. Kept for the phone under `store_age`, through a sign-out too: `done` after an adult answer (the store is asked once) or `stop` for under 16 (it holds without signal, until the store names 16 or older). 16 or 17 is never kept and is asked at each start. Nothing leaves the phone; the server does not learn of it. With the switch off no store is asked and nothing is read. It is turned on by its default in `featureFlags.ts`, never in `eas.json`, which counts into the native number. Every file in `modules/store-age` counts into it too, so its documentation and tests stand here and not there. Tests: `src/lib/__tests__/storeAge.test.ts`, `src/__tests__/rootNavigatorStoreAge.test.tsx`.

Name question (NAME-ASK-M, owner ALM-D145): a client or coach whose saved name is no real name (`utils/userName`) gets `'name_ask'` (`screens/auth/NameAskScreen`) at most once per open of the app, after sign-in and the role and before setup and the age step. `lib/nameAsk.lacksName` decides from the cached user alone, so a person with a name sees and requests nothing new; owners, a known payment lock and a deletion on its way are never asked. A coach still in setup gives the name on K1 (`CoachWizardNavigator` then keeps it on the phone); a coach past setup is asked only when `GET /auth/me`, read beside the setup read for a coach with no name on the phone and for at most 2 s, says the server has none either. Saved, 409 and 403 go on; any other failure offers Try again and Not now, and the next open asks again. NAME-ASK-2-M: Not now is there from the start while the phone has no connection, and stays usable while a try runs; a 200 counts only with this account's own record; a refusal for age behind the page opens the age step; and `NameAskNavigator` gives the page the age step's way out ("Account and support": data, deletion, support, sign out). NAME-ASK-3-M: once the page goes on (a save, Not now, a deletion scheduled from it) it is busy until the start has its answer, and an account page still open when the age step comes keeps Go back, which finds that step. A push tap or link waits behind the page.

Deep links are parsed by `linking` in `RootNavigator`:

```
prefixes: ['tgp://', 'https://app.trygrowthproject.com']
config:
  Welcome:        'welcome'
  Login:          'login'
  CreateAccount:  'join/:invite_code?'   // both /join and /join/<code> map here
```

This means:

- `tgp://join` and `tgp://join/AB12CD` both resolve to `CreateAccount`. The optional param is parsed straight through.
- `https://app.trygrowthproject.com/join/AB12CD` resolves the same way **after** Android App Links / iOS Universal Links verify silently. Until the domain is verified, the URL opens the invite page in the browser (Android 12 and later, iPhone) or a chooser (Android 11 and older). The page shows the code to paste into the app and a button that opens the app.
- Public signup links do not replace a signed-in navigator: a client's invite code is saved for the existing attach flow, and a coach gets their own invite codes with nothing saved. Authenticated app links use the role-aware queue described above; there a coach's `s/<token>` link opens Community, or Home without that tab.

## App-store / deep-link dependencies

- Android intent filters are declared in `app.json → expo.android.intentFilters` and must match the linking prefixes here. There are two filters: one for the `tgp://` links, and one for the web links the app has a screen for (`/join`, `/invite/accept`, `/billing/update-card`, `/s/`). Never mix the two kinds in one filter: Android then verifies neither. `/p` and `/reset-password` stay on the web.
- `autoVerify: true` on the web filter requires `https://app.trygrowthproject.com/.well-known/assetlinks.json` to be hosted with the SHA-256 of every key that signs an installed build: the test APK's and, once Google Play signs the app, the Play App Signing key.
- iOS `expo.ios.associatedDomains: ['applinks:app.trygrowthproject.com']` requires `https://app.trygrowthproject.com/.well-known/apple-app-site-association` with the bundle id `com.growthproject.app` and the matching team id.
- The custom scheme `tgp://` is also used for Supabase OAuth return (`tgp://auth/callback`). It is not registered as a screen here because the OAuth WebBrowser closes the auth session itself; control returns to whichever screen kicked off the sign-in. Don't repurpose this path without checking `utils/googleAuth.ts`.

See `docs/well-known/README.md` for hosting and verification commands.

## Security and tenancy

- The auth gate is the only path to a signed-in navigator. There is no escape hatch from `AuthNavigator` to a tab.
- `RoleSelectionScreen` is reachable from the email-signup verify step and from Apple/Google signup completion. It only ever selects the client role, so there is no client-side path to a coach role. A client who has a coach, or whose own paid join waits for its payment, goes through it without seeing its form (PAID-CODE-ONCE-M).
  - C13 (backend #597): a user whose **server-returned** `user.role` is `'coach'` never reaches RoleSelection. CreateAccount clears `needs_role_selection` and emits `authEvents`; `bootstrapAuth` reads `role === 'coach'` from the user cache and mounts `CoachNavigator` (or the coach wizard). `intended_role` is a request the app sends only when the live signup policy has `role_choice: true` and no invite code is involved; it is never a grant.
  - With a code, `POST /auth/attach-invite-code` is the single redemption. It resolves permanent CoachProfile `GP-` codes and InviteCode rows. The screen then calls `selectRole('student', undefined)`; it never calls `selectRole(code)` (audit #303 A2).
  - In retry mode (`inviteAttachError`), a code is required. The screen offers "Keep my current coach" when the user already has one, or "Continue without a coach for now" when the policy is codeless. It never skips automatically (B4).
  - Signup policy comes from the shared `lib/signupPolicy.loadSignupPolicy`: live, then last-known this session, then unknown. On unknown, the code is optional and Google is hidden, so a policy outage never blocks codeless signup (A1).
- `secureStorage` migrates any legacy AsyncStorage token into Keychain / Keystore on first read. After migration the AsyncStorage copy is deleted.
- The role read from `user_data` is treated as advisory only. The backend re-derives role from the JWT on every request, so a tampered local copy cannot grant access.

## Environment variables

`RootNavigator` does not read env directly. The navigators it mounts do, transitively, through `services/api`, `services/realtime`, and `lib/analytics`.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Splash never resolves | `src/config/env.ts` threw because Supabase env is missing | Fix the env in `.env` (dev) or EAS build config (prod) — this is a deliberate loud-fail. |
| `tgp://join/<code>` opens app but lands on Home instead of CreateAccount | User is already signed in, so the matching screen isn't mounted | Sign out first, or have the client tap the invite URL on a fresh install. |
| Universal link opens a browser instead of the app | `assetlinks.json` / `apple-app-site-association` not hosted, or fingerprint mismatch | Verify with `adb shell pm get-app-links com.growthproject.app` (Android) and Apple's AASA validator (iOS). |
| User stuck in `onboarding` forever | The onboarding finish never wrote `onboarding_complete=true` (e.g. AsyncStorage full) | Clear app data; `RootNavigator` re-bootstraps fresh. |
| Logout from a deeply-nested screen leaves the screen visible briefly | `signOut` clears storage before the listener fires | Acceptable — `authEvents.emit('logout')` triggers the re-bootstrap; the unauthenticated navigator replaces the tree synchronously. |

## Tests

```bash
npm run typecheck
npm test
```

There are no navigation-level jest tests; the structure is exercised end-to-end by the smoke matrix and by every screen test that imports a navigator type.

## Release notes

- The client's six tabs are not equally wide (ROMAN-CHAT): Calendar has 1.15 and Community 1.6 parts, You 0.85, the others 1 (`TAB_SHARE` in `ClientNavigator.tsx`), so "Community" stands clear of the edge at the size of the other words. `clientTabLabels.test.tsx`.
- The 4-tab bar (Home / Train / Log / Profile) was consolidated from an earlier 9-tab layout. The old screen names are preserved inside the `MoreStack` so any external `navigate()` calls (analytics, push payloads) keep working.
- The `MoreStack` registers `AIGuide` and `Membership` (sale-readiness, #67). Both are static targets of `MoreScreen` rows; neither is a deep-link target and neither requires backend changes (`Membership` reads only `usersApi.getFoundingNumber` and `aiApi.getStructuredContext`).
- LEARN-A (flag `learnHub`): the `MoreStack` adds `Learn` (`LearnScreen`), `LearnLesson` (`{ id: string }`, the lesson view; Next replaces it so Back returns to Learn) and `CoachGuidelines` (Read all on Learn). With the flag off none of the three exists there: a push or a link that names one opens Notifications or nothing, and a saved route opens You (`learnOffDoors.test.tsx`). With it on, `CoachGuidelines` in both the `WorkoutStack` (Train header) and the `MoreStack` renders `LearnGuidelinesScreen`.
- LEARN-M5 (flag `learnCourses`, off): the `WorkoutStack` adds `Course` (`{ id }`, the course home opened from Train's banner), `CourseWeek` (`{ id, week }`) and `CourseLesson` (`{ id, lesson }`). With the flag off none of them exists.
- LEARN-M7 (flag `learnCourses`, off): the `WorkoutStack` adds `CourseComplete` (`{ id }`, the record of a finished course, opened from the course home). With the flag off it does not exist.
- `RecipeDetail` is a serialisable-only route. The list passes `{ recipeId }`, the detail screen reads from the React Query cache for synchronous paint and falls back to `recipesApi.getById`. The shape is asserted in `src/navigation/__tests__/clientNavigator.test.ts`. Do not add screens that pass full domain objects through navigation params.
- There is no global floating chat widget. The `FloatingChatWidget` and the `RootNavigator.hideWidget` predicate it lived behind were deleted in #63. If a future feature wants a shared AI surface, it must be a real screen registered under the relevant navigator — the doctrine (`docs/QUIET_LUXURY_DOCTRINE.md` §6) forbids reintroducing a global FAB.
- `ShareCard` (MoreStack) is registered only while `featureFlags.shareSheetV2` is off (SHARE-A). On, Share on Progress and on the Session summary opens `components/share/ShareSheet` over the screen instead, so no route or param shape is needed; see `docs/share-card.md`.
- The `TrophyShare` route was removed from `ClientNavigator` in #63 alongside the `TrophyShareScreen` and `FirstWinCelebration`. Do not reintroduce it; the doctrine test (`src/__tests__/quietLuxuryDoctrine.test.ts`) will fail the build.
- A6 (AUTHB-05): `tgp://wearables/connected?status&provider&ticket` maps to `MoreTab/Connections` (params `{ ticket?, provider?, status? }`). Since HIDDEN-OUT-M the page lists Apple Health, Health Connect and Samsung Health only, so an old return link opens Connected devices and nothing over it. It uses the existing `tgp` scheme; no intent filter change.
- Public auth links use `linking`; authenticated app links resolve through `incomingLinks.resolveAppLink` for the signed-in role. New app-link destinations must name an existing mounted screen and respect its feature gate. HTTPS links also require the matching platform association path.
- PAYOUT-ALERT-LINK-M (b#1304 LO C2): `tgp://coach/billing/transfers` (a coach's failed or canceled payout or transfer alert) maps, for a coach only, to `MoneyStack/CoachMoney` (`pop`) with `coachTabsV2` on and `SettingsStack/CoachMoney` (`initial: false`) off.
- PAYOUT-ALERT-LINK-M: `tgp://coach/money` (a payout notice) maps, for a coach only, to the same Money page: `MoneyStack/CoachMoney` (`pop`) on, `SettingsStack/CoachMoney` off. Both links can land on a Money page opened earlier in the session (`pop` returns to the Money tab's root; off, the open `CoachMoney` is reused) with no new params, so Money reads its sections on every focus, its first focus included (FIX-1088-3, LO B1; MONEY-FIRST-FOCUS-M, m#1088 round 4 B1; `useRefreshOnOpen` with `readFirstFocus`, which only Money passes): on a refocus (an alert's tap, the Money tab, Back from a charge page or another page over Money), on the first focus of a Money page first drawn beneath a charge page or the charges list by a purchases, refunds or disputes link (`coachTabsV2` on; that first focus can be a later payout alert tap, the Money tab, or Back), and on a return to the foreground while Money is in front (a push tapped with the app in the background). A focused mount stays one read: its sections are still reading at that first focus, so it sends nothing. At most one read per focus; a section whose read is still running is not sent again, and only the newest read's answer shows; none on the head coach notice. While it reads, the last numbers stay under the pull-to-refresh spinner, as on a pull; a failed read keeps them (offline, the page's offline card says so; after a failed payouts read the payouts card shows the page's "These are the numbers from <time>. They could not be refreshed." line, as the summary and Business do). The charges list and the charge page have no such read: reached again through their tab, they keep their read (LS N8, a follow-up).
- PAYOUT-ALERT-LINK-M: `tgp://coach/billing/refunds` (a refund on the coach's charge) maps, for a coach only, to `CoachMoneyCharges` (params `{ filter: 'refunded' }`, `initial: false`) in `MoneyStack` on, `SettingsStack` off. When the list is already the open screen of that stack, the link swaps its params in place: the list follows the filter the link names (FIX-1088-1, LS C2) and reads again on every link, also when it already shows that filter (FIX-1088-2, LO B2); a chip the coach picks holds until the next link (a tab press or Back keeps the params).
- PAYOUT-ALERT-LINK-M: `tgp://coach/billing/disputes` (a dispute on the coach's charge) maps, for a coach only, to `CoachMoneyCharges` (params `{ filter: 'disputed' }`, `initial: false`) in `MoneyStack` on, `SettingsStack` off. When the list is already the open screen of that stack, the link swaps its params in place: the list follows the filter the link names (FIX-1088-1, LS C2) and reads again on every link, also when it already shows that filter (FIX-1088-2, LO B2); a chip the coach picks holds until the next link (a tab press or Back keeps the params).
- PAYOUT-ALERT-LINK-M: `tgp://coach/purchases/<uuid>` (a new purchase) maps, for a coach only, to `CoachMoneyCharge` (params `{ chargeId: <uuid> }`, `initial: false`; the charge id is the purchase id) in `MoneyStack` on, `SettingsStack` off. An id that is not a uuid, or extra segments, open nothing. The screen has `getId` by `chargeId` (FIX-1088-1, LS B1): another charge opens its own page over the open one (Back returns to it), and a charge whose page is already in the stack moves that page to the top. Every tap that opens the page (this link, the charges list, Money's recent charges) brings new params, and new params give the page a fresh body that reads the charge again and draws nothing from an earlier read: its loading or error state shows until the new read answers (FIX-1088-2, LO B1). The page draws only data whose charge id is the route's `chargeId` (FIX-1088-2, LS N2).
- COACH-REQUEST-PUSH-M: `tgp://coach/roman-drafts` (a client sent a request) maps, for a coach only, to `ClientsStack/PendingAiDrafts` (`initial: false`), with the six tabs and without. The tap marks both lists of the page stale (`services/draftsRefresh.ts`), so the request that rang is in them. For a client, or with extra segments, it opens nothing.

## Phase 9 — Bell icon entry point (Notification Center)

Both `ClientNavigator` and `CoachNavigator` now inject a bell icon into the header of their respective primary stack navigators.

### ClientNavigator
- Roman's tips (featureFlags.clientTutorial): the tab navigator stands inside `TourHost` (`src/components/tour/`), which draws nothing. Each of the six tabs' first pages has its own `<TourTip>`. With the flag OFF the host is a pass-through. See `src/tour/README.md`.

Home renders the bell in `HomeHeaderActions` (not `headerRight`), alongside the coach-message entry with its unread count (clients with a coach only; a coachless client sees "Ask Roman" or nothing there, B25). The bell's `NotificationBadge` shows the live unread count (polled every 30 s, refreshed on foreground); tapping opens `HomeStack → NotificationCenter`. When `featureFlags.romanChat` is on, a 32 pt neutral Roman avatar in a 44 pt target opens `HomeStack → RomanChat`, so Back leads to Home. Roman chat has its own labelled 44 pt Back control in every load state for both client and coach stacks. The More entry, Messages and tab list remain unchanged. One tap opens either chat (CHAT-OPEN); the list with both that stood in between is gone.

New screen names added to `HomeStackParamList`:

| Name | Screen | Purpose |
| --- | --- | --- |
| `NotificationCenter` | `NotificationCenterScreen` | Global notification list |
| `NotificationPreferences` | `NotificationPreferencesScreen` | Per-kind channel toggles + the fixed quiet hours (read-only) |
| `Health`, `WearableMetricDetail`, `Connections` | `WearablesShell`, `MetricDetailScreen`, `ConnectionsScreen` | #HEALTH-PAGES: the same Health page and its two inner routes as You's, opened from the rings Home Sleep and Steps tiles, so Back lands on Home and reads "Back" (over the You menu it reads "Back to You") |
| `HouseCoachConfirm`, `HouseCoach`, `HousePackage` | `HouseCoachConfirmScreen`, `HouseCoachScreen`, `HousePackageScreen` | RENEWAL-M and SWITCH-CONFIRM-M (owner #166-5): "Join TGP's Top Rated Coach" on the renewal pop-up or banner opens the one-coach confirm page (`{ coach, from }`), then the house coach's packages (`{ coach }`), then one package (`{ coach, pkg }`), whose button opens `PackageSelectionSheet`; the server moves the client only after payment |

The legacy `Notifications` screen name (pointing to the old `NotificationsScreen`) is preserved for backward-compat.

### A page opens in the tab the client is in (BACK-TO-ORIGIN-M)

The bottom bar does not move, and Back (the button and the iPhone's swipe, which cannot be sent to another tab) leads to the page the client left. So some pages stand in more than one client stack, with the same component, bar and props; `__tests__/backToOrigin.test.tsx` walks each tap and compares them.

| Stack | Also holds |
| --- | --- |
| Home | `WorkoutAssignmentDetail`, `Progress`, `Timeline`, `Report`, `Fast`, `RomanChat` (its switch), `RomanConversations`, `RomanConversation`, `ShareCard` (without the share sheet) |
| Train | `WorkoutAssignmentDetail`, `ClientWorkoutViewer`, `YourWeeks`, `Messages`, `ContactView`, `Habits` |
| Calendar | `WorkoutAssignmentDetail`, `Messages`, `ContactView`, `Habits` with its bar (the others each say `headerShown: false`: this stack draws a bar by default) |
| You, Community | `Messages`, `ContactView`, `Habits` |

- A plain `navigate('<page>')` finds the page in the stack the client is in. Links, pushes, the renewal pages and the tour name the tab and land as before (You for Progress and a workout, Home for the chat).
- `PageInTwoTabs` frames the pages Home and You both hold: these read when they open, so one left open in the other tab begins anew once its twin was in front.
- The coach's chat can be open in several tabs. Only the one on screen reads, polls and marks messages read; the half-typed text is the same in all of them (`src/lib/chatDrafts.ts`).
- Start on a workout's page opens the logger in Train. The page stays under it only in Train; Finish leads to Train's first page.
- BACK-TO-ORIGIN-M-2: You also holds `Habits` (as Home does), `ExerciseLibrary` and `ExerciseDetail` (as Train does), so every row of You and of More opens in You. Train, Calendar and Community hold `Habits` for the button Check in of a coach's message, so Back leads to that chat (CHECKIN-BUTTON-M). `Habits` is not in the frame above: it reads through the query cache, and beginning anew would drop answers that are not saved yet. Its open side stands in its params (`initialTab`), and two things alone begin the page anew: a check-in of another message (`ask`), and a way in that names none ("Open today's check-in") while nothing on the page waits to be saved. A new `route.params` object says that something led there; the page's own two tabs do not count.
- What a page is asked once is spent: `Progress` clears `logWeightAt` when it is left (`logWeightOnce`), so the Log weight sheet does not open again by itself.
- `openTrain.ts`: "Open Train" and the Movements ring of Home lead to Train's first page. With a live workout, a routine being built or an earlier workout being edited open there, they lead to that page.
- After a refused workout, or when the page under the logger is another workout's, Leave leads to Train's first page.
- Every client stack gives its first page the tab's name as title and any other page an empty one, because an iPhone writes the title of the page below beside its Back arrow, and a route's name when there is none.

### CoachNavigator

The bell is rendered as `headerRight` on every screen inside `ClientsStackNavigator` that shows the header (the six with the forest bar above), so it is light and its count is ink on a cream round (`NotificationBadge` `onForest`). Same badge, same 30-second polling via a separate `useCoachNotificationUnreadCount` hook (so it does not interfere with the existing `useCoachUnreadPolling` that powers the message tab badge).

COACH-REQUESTS-M: the Calendar tab's first page has the same bell (`HeaderBell`) left of its gear; both read one count, taken once above the tabs (`UnreadNoticesProvider`), and Calendar's opens `NotificationCenter` in the Clients tab with the client list under it. Tests: `__tests__/calendarBell.test.tsx`.

New screen names added to `ClientsStackParamList`:

| Name | Screen | Purpose |
| --- | --- | --- |
| `NotificationCenter` | `NotificationCenterScreen` | Global notification list |
| `NotificationPreferences` | `NotificationPreferencesScreen` | Per-kind channel toggles + the fixed quiet hours (read-only) |
| `ClientPayments` | `ClientPaymentsScreen` | `{ clientId, clientName? }`. A client's payments with refund, pause, resume and cancel (COACH-PAY-M-130). Registered unflagged; its only entry, Summary > Payments on `ClientDetail`, shows while the server flag `coach_payment_actions` is on. Draws its own Back. |
| `ClientPlan` | `ClientPlanScreen` | `{ clientId, clientName, day?, workoutId?, programId? }`. One client's own days, week by week, to look at and change (PLAN-DAY-DOORS-M). Pushed from `ClientDetail` only: a day of the week strip, or Edit in "On {first}'s plan now". Not in `incomingLinks.ts`. |
| `CallPage` | `CallPageScreen` | `{ clientId, clientName }`. One page before the weekly call: the coach's private notes and the numbers of the seven days before today (CALL-PAGE). Opened from `ClientDetail` (This week) and from `CoachSession` when the session is today or tomorrow, in either stack; only where `GET /coach/clients/:id/week` answers `call_page: true`. Not in `incomingLinks.ts`. |

### Unread count polling

Both navigators use `fetchUnreadCount()` from `src/services/notificationsApi.ts`. While `NOTIFICATIONS_MOCK_ENABLED=true` the count is served from the in-memory mock store. When the backend ships, flip the flag to false — the polling hook needs no other change.

### Deep-link routing from notification taps

`NotificationCenterScreen` calls `routeNotification()` which calls `navigation.navigate(actionScreen, actionParams)` using the value from `notification.actionScreen`. The routing table is documented in `src/screens/notifications/README.md`.
## Phase 8 — Coach Command Center (new coach landing)

As of Phase 8, `CoachNavigator` mounts `CommandCenterScreen` as the first tab (`CommandCenter`), replacing the old `Dashboard` (`CoachHomeScreen`) as the coach home tab.

**Before Phase 8:**
```
CoachNavigator tabs: ClientsStack | Dashboard | Templates | Messages | Settings
```

**After Phase 8:**
```
CoachNavigator tabs: CommandCenter | ClientsStack | Templates | Messages | Settings
```

The old `Dashboard` route is gone (HIDDEN-OUT-M): nothing opened it, and a notice that names it opens the notification center.

`CommandCenterScreen` lives at `src/screens/coach/command-center/CommandCenterScreen.tsx` and hosts an internal top-tab bar with 5 views:

| Tab key | View | Navigates to |
| --- | --- | --- |
| `overview` | KPI tile grid | Internal (switches tabs) |
| `at-risk` | At-risk client list | `ClientDetail` via `onSelectClient` |
| `win-streaks` | Active streak list | `ClientDetail` via `onSelectClient` |
| `inbox` | Message thread list | `ClientMessages` via `onOpenThread` |
| `action-queue` | Pending alerts | `ClientDetail` via `onSelectClient`; a community safety alert by `openCommunityAlert`: the file, the space or the Community page |

See `src/screens/coach/command-center/README.md` for full documentation.

## Day-1 onboarding navigator (final first-run experience)

`Day1OnboardingNavigator` (`src/navigation/Day1OnboardingNavigator.tsx`) is the
new authenticated-but-not-yet-onboarded surface for fresh accounts. It runs in
front of `ClientNavigator` until `profile.day_one_completed === true` is
returned from the backend.

Stack order:

```
Welcome → CoachPairing → Goals → Notifications → CheckInTime → Ready
```

| Screen | Purpose | Persistence | Skip allowed |
| --- | --- | --- | --- |
| `Welcome` | 300 ms reduced-motion-aware brand reveal, greet by first name; shared StepHeader shows “Step n of 6” above a progress hairline | none (cover) | n/a |
| `CoachPairing` | Pair via invite code (manual or deep-link prefill); sharing notice stays above the forest action; spinner while submitting, no premature pairing claim | `POST /auth/attach-invite-code` | Yes — unless arrived via deep link |
| `Goals` | Multi-select coaching goals as Inter hairline rows, with all six choices retained | on device only (Day-1 draft); the backend has no goals field | Yes |
| `Notifications` | Permission ask with value-prop context | `PATCH /users/me/preferences { notif_permission_state }` | Yes — denial does NOT block |
| `CheckInTime` | Pick daily check-in (default 9:00 AM local), 44 pt time controls and tabular values; content scrolls on smaller screens | time on device only; device zone via `PUT /notifications/timezone` (fallback `PATCH /notifications/preferences { timezone }`) | Yes |
| `Ready` | Neutral welcome without premature completion claims, calls `completeDayOne()` + `authEvents.emit()`; offline finish retained | `PUT /profile { onboarding_completed: true }` | n/a |

All step persistence runs through `src/screens/day-one/api.ts`, which applies
exponential-backoff retry with jitter for transient failures and classifies
4xx errors into a `DayOneError` discriminated union so the UI surfaces
structured copy instead of axios strings (Rule 9 — no raw error codes).

This navigator is wired into `RootNavigator` as the `day1onboarding` auth
state. The gate checks `profile.day_one_completed`, the legacy
`profile.onboarding_completed` flag (so existing users aren't re-prompted),
and an AsyncStorage `day_one_completed` fallback so a user who finished the
flow once is never asked again — even if the backend hasn't propagated the
flag yet.

In-flight resume + offline save: the flow writes a checkpoint per advance to
AsyncStorage (`day_one_onboarding_state_v1`). Force-close or "Continue
offline" both serialise the current step + draft + pending sync queue; the
navigator picks the saved step as `initialRouteName` on the next launch, and
ReadyScreen's `flushPendingSync()` drains the queue before flipping the
terminal flag. See `src/screens/day-one/resume.ts`.

Backend follow-ups: `profile.day_one_completed` (boolean) and
`profile.day_one_completed_at` (ISO timestamp) need to be returned by
`GET /profile` and persisted by `PUT /profile`. Until the API returns them,
the client falls back to the local AsyncStorage flag (fail-open).
  - After a successful attach, the server-confirmed `{role, coach_id}` is kept in screen state. If saving on the device then fails (user cache or `needs_role_selection`), the screen shows "Connected, finishing sign-up" and a "Finish sign-up" button. That button retries only the local save and role completion and never redeems the code again (re-audit R3).

### Roman chat history routes (backend #635)

`RomanConversations` (no params) and `RomanConversation` (`{ id, ownerId, startedAt, surface, messageCount }`) are registered in the client Home and More stacks (`ClientNavigator.tsx`) and the coach Settings stack (`CoachNavigator.tsx`), next to `RomanChat`, but NOT behind `featureFlags.romanChat`: finding and deleting Roman chats must never depend on the chat flag. See `src/screens/settings/README.md`. Pinned by `src/navigation/__tests__/romanConversationsReachable.test.ts`.

## Payment lockout (S-DUNNING)

Both client branches of `RootNavigator` wrap `ClientNavigator` in `DunningLockoutProvider` (see `src/entitlements/dunning/README.md`). The provider uses the module-level `navigationRef` to read the focused route and to open `MoreTab > DataExport`, `MoreTab > DeleteAccount` and `Home > Messages` from the lockout screen. It also reads the container from `NavigationContainerRefContext` to open the Food and Train tabs from the lockout and to go back to an open screen; every screen wrapped OWN in `ClientNavigator.tsx` stays open while locked (owner ruling 2026-10-08 23:5x), so a new OWN screen joins `OPEN_FOR_OWN_LOGGING` or `dunningOwnLogging135.test.tsx` fails.

## Client tab labels (B26)

The six labelled tabs keep their names; the label uses `typography.tabLabel` / `tabLabelActive` (Inter 11 pt, -0.2 tracking), one line with shrink-to-fit, and `tabBarItemStyle` drops the item's side padding, so "Community" (58.5 pt) fits the 60 pt each tab gets on a 360 pt wide Android phone.
# C4-S1

The existing Calendar tab flag still controls tab registration. Its root uses the existing protected home when `clientCalendarV2` is off; when on, the week screen's default export opens a coachless client's own week (no scheduling reads; Book a session meets `CalendarBook`'s unchanged coach lock) and gives every coached client the same `withProtectedScreen` gate, so an unpaid coached client sees the existing access state without mounting scheduling reads. Booking and session detail retain their existing gates. All three cross-tab week actions use `initial: false`, keeping You's menu or Home below the destination. The Home Habits route accepts optional `initialTab: 'checkin'` so the week's today action lands directly on the real check-in form; existing callers keep the Habits default.
