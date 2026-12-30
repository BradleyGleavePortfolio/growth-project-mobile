# Components

`ForegroundNotificationBanner` keeps either push URL field on its existing store payload. Tapping a URL-bearing banner uses the same trusted, role-aware receiver as a native push tap; no external URL or untrusted host is opened. Its layout, copy, timing and non-URL action handling are unchanged.

C8V2-2A adds opt-in `variant="dark"` on `progress/WeightTrendChart` and
`progress/PeriodTabs`, requiring `clientProgressV2` (off by default).
`weightTrend.ts` smooths full history in pounds before 7D/30D/All filtering.
Visible tabs read Week/Month/All (`periods` keeps only the ones a page has the days for: Weight on Health, Week/Month). `WeightTrendChartDark` composes TgpLineChart:
trend, readings, decorative usual-range ribbon, labelled optional goal except
Week, dashed gaps, latest/pending rings, hold/drag and adjustable day-by-day
inspection. Detail includes legend, textual range and smoothing explanation
on the page colour. The dark part owns 24 pt gutters; use it full width below
the masthead title/number. Overview omits band/legend. Caller supplies authorized full
history, optional goal and coach name, pending state and through date. No reads,
writes, coach lock or screen wiring. Full state frames remain C8 PR 13.
C8V2-2B: `unit="kg"` scales every drawn value and label after smoothing in pounds;
the masthead's 24 pt bottom corners close on the chart. `WeighInRows` takes the
same `unit`; a weight handed over as text stands as it is ("150.0"). Progress v2 and Body weight on Health
(`screens/client/progress/WeightLine.tsx`) are the callers.

CAC-POLISH: `roman/RomanLoadingSkeleton.tsx` is the existing Roman loading state shared by the first coach-consent read and the room read, with the same spoken label and Reduce Motion support. The initial consent read keeps a working Back action; it never mounts the room early. `ai/AiRefusalNotice.tsx` uses `radius.card` (16) for every refusal card, compact or full, and `radius.button` (12) for every primary and secondary action; refusal handling and wording are unchanged.

ROMAN-RADIUS: Roman's cards (`RomanWorkoutCompleteCard`, `RomanStreakCard`, `RomanBriefCard`, the `RomanErrorBanner` toast, `adjust/RomanAdjustmentCard`) use `radius.card` (16), the adjustment card's actions `radius.button` (12) and its chips `radius.chip`; no file under `roman/` sets a literal radius (guard in `adjust/__tests__/RomanAdjustmentCard.test.tsx`).

Shared, screen-agnostic UI. Anything that more than one screen renders, or anything that owns its own animation / lifecycle, lives here. Tokenised — no hardcoded hex, no inline radius / shadow values.

## Purpose

- Provide the visual primitives the screens compose with: cards, rings, bars, sheets, banners, splash, error boundary, skeleton loaders.
- Encapsulate the per-feature mini-systems that don't fit a single screen: trust-cue rails, anticipation tiles, community win cards, log modals.
- Bake the quiet-luxury motion contract in (entrance fades, hairline dividers, weight-400/500 serifs, no celebration overlays).

There is no global floating chat widget here, and no celebration / trophy chrome. The `FloatingChatWidget`, `FirstWinCelebration`, `IdentityBadge`, `TrophyArtifact`, `ComingSoonBanner`, and the duplicate `SplashScreen.tsx` were deleted in the wave-5b cleanup (#63). The doctrine forbids reintroducing them — see `docs/QUIET_LUXURY_DOCTRINE.md`. The dedicated AI surface is `src/screens/client/AIGuideScreen.tsx`.

## Key files

Client screens build from the shared primitives in `src/ui` (DS-PRIMITIVES-133): `Screen` / `ScreenTopBar` (safe-area insets plus 12 pt under the status bar, pinned keyboard-aware footer), `PrimaryButton` (the one filled forest button, 54 pt, `radius.button`), `TextLink` / `QuietTextButton`, `Headline` / `Lede` / `AccentRule`, `FitText` (`src/ui/text/FitText.tsx`: a number, an amount or a name on one line, at its designed size or the largest one that fits its `room`; never `adjustsFontSizeToFit`, which an iPhone can draw at 4 pt), `Overline`, `QuietSection` (optional `title`), `QuietRow` (56 pt hairline row) and `WheelBand` (two hairlines behind the selected wheel value, never a fill; render it before the ScrollView). Do not write a new button, page wrapper or headline here.

### Atoms / general

| File | What it does |
| --- | --- |
| `HapticPressable.tsx` | Pressable that fires a haptic on press through `HapticService`, so the Settings Haptics switch is honoured; press-in scales to 0.97, release is a 120 ms timing (no spring). |
| `FadeInView.tsx` | Mount-time fade-in wrapper. Used for hero copy and milestone tiles. |
| `EmptyState.tsx` | Bone empty state: Cormorant title (`typography.h3`), one muted Inter line, theme colours; the optional CTA matches `ui/empty-states` (forest, `radius.button`, 44 pt, Inter 16, HapticPressable). |
| `ErrorBoundary.tsx` | Top-level error boundary. Reports to Sentry, renders `ForestEdgePage`; around one part of a page it is a forest card of its own height. |
| `ForestEdgePage.tsx` | EDGES-C-M: the calm full-forest page of the app's edges (startup error, `ErrorBoundary`, the app lock): a mark in a gold ring (`EdgeSeal`), a serif title, one line, one cream button. Reads the plain tokens, never the theme, so it draws when the theme failed. Holds the status band while it is there (in a navigator: while its page is in front). |
| `EdgeMasthead.tsx` | EDGES-C-M: the green top (`surface.masthead`, named once) of plan needed, join a coach, What you unlocked and What your plan includes, on the built plan `PlanMasthead`. Under a stack's own Back bar (the stack says so with `screenLayout={backBarLayout}`) it colours that bar and gives it back. On Join a coach (`coachless/JoinCoachState.tsx`, its own row below) it holds the title and the optional Back; a mark in a gold ring (Roman's face on the Roman surfaces) and the centred line stand under it, and the one button is pinned (on a short phone or at large text the mark makes way, so the crisis line or the former coach's card stands over the button; where the crisis line would still not fit whole, Roman's button rolls right under it, and with very large text the line and the button come before the words; under the card on Community it rolls too). The page looks at its own room for this (`../ui/layout/useInSight.ts`), so it holds under the offline band and on a narrow phone. `edgeInk` is the graphite of small words on light. |
| `SkeletonLoader.tsx` | Shimmering placeholder for list / card load. |
| `../ui/layout/StyleCYouPage.tsx` | The pages behind You in Style C (SETTINGS-C-M, `#ALM-E182`; drawings MOCKUP3/C9/style-c). `StyleCYouBar` in Screen's `header` (Back and one control on `surface.masthead`, green to the very top edge, light status bar while focused; Back stays put while the page scrolls), `StyleCYouMasthead` (serif 32 title, one small line, round foot, no gold rule), `StyleCYouBody`, `StyleCSection` (small-caps title), `StyleCGroup` (white card, a hairline between rows), `StyleCRow` (label, detail, value, icon, chevron, or a radio with `checked`), `StyleCRing` (that radio's ring, for a row of another kind), `StyleCSwitchRow`, `StyleCProblem` (warm line, gold edge) and `styleCField`. Screen takes `contentStyle={styleCYouContent}` and keeps its page colour. The family's green is one line (`ground`). It draws through `StyleCMastheadView` and `StyleCBackRow` of `StyleCPage.tsx`; `StyleCMasthead` (Food) is the same drawing with its own band. Row words grow to 200 percent; from 150 percent a value goes under its label. |
| `../ui/layout/StyleCYouParts.tsx` | What the privacy, data, delete and support pages (PRIVACY-C-M, `#ALM-E182`) share on top of `StyleCYouPage.tsx`: `StyleCYouScreen` (Screen, Back bar, masthead and body in one; under the tab bar the bar clears the phone's own bar, without one the page does; `scroll={false}` for a page that is one list), `StyleCEdgeCard` (the scheme's cream card, forest edge, or gold for what went wrong), `StyleCBullet`, `StyleCList` (a white card of dotted lines), `StyleCButton` (forest, ink, outline, inkOutline, link; one filled button at most in view; `tap={false}` for one without a haptic), `StyleCAnswer` (what a press answers: the page moves just enough to show it, over the keyboard, without a slide under reduce motion; a page that opens stays at its top), `StyleCSecondTap` (for 400 ms a second tap presses nothing that came up under the finger) and `styleCWords`. A field on `StyleCYouScreen` stays over the keyboard: its scroll area ends there, or the page rises with its footer. |
| `../ui/states/QuietStates.tsx` | `QuietError` (calm sentence, forest "Try again" text action, muted extra steps, no red) and `QuietLoading` (shared skeleton rows, spoken label), plus `loadFailureMessage` ("Check your connection" only for no-answer failures). Used by the coach booking inbox, invites, pending AI drafts, risk board and Programs. |
| `OfflineBanner.tsx` | Hairline banner shown when `useNetworkStatus` reports offline. Mounted by `RootNavigator`. |
| `OptionCard.tsx`, `MultiSelectChip.tsx` | Onboarding selection primitives. |
| `OnboardingLayout.tsx` | Header + progress + continue button frame for the legacy 10-step flow. |
| `AppSplash.tsx` | Branded splash, keyed to bone (`#FFFDF8`). Single mark + serif title fade — the duplicate `SplashScreen.tsx` was removed in #63. |

### Anticipation, community, trust

| File | What it does |
| --- | --- |
| `MilestoneList.tsx`, `HeroAction.tsx` | Home-tab hero composition + milestone list (date · note rows; single fade, no celebration). |
| `anticipation/CountdownTile.tsx`, `MilestoneProgress.tsx` | "Healthy anticipation" surfaces — the next-milestone preview. |
| `community/VoiceNotesSection.tsx`, `community/SafetyMenu.tsx` | Hall voice notes (Record, player) and the Report / Block / Delete menu every piece of community content carries (App Review 1.2); "Report sent" after "Self-harm or suicide" leads with 911 and the 988 Lifeline. Member wins render in `screens/client/CommunityScreen.tsx`. |
| `community/coach/SpaceFormParts.tsx`, `community/coach/AddClientSheet.tsx`, `community/coach/PublicInviteSheet.tsx` | What a coach's space pages (Space settings, Posting, Who has access) share: the 52 pt top bar (chevron on iPhone, arrow on Android), the 52 pt Save changes button and the drawn signs; the sheet that adds one of the coach's own clients by `user_id`; the public space's invite link sheet. Tests: `screens/community/__tests__/CSSMSpaceSettings.test.tsx`, `CSAMAccess.test.tsx`, `CoachPublicSpace.test.tsx`. |
| `community/space-chat/SpaceInfoSheet.tsx`, `community/space-chat/spaceMembers.ts` | A member's Space info in space chat (`communitySpaceChat`, off): a bottom sheet with `# name`, the member count, the purpose the coach wrote (the space's `description`, only when it has text) and the people, grouped Coach / Team / Members with the viewer first as "You". `useSpaceMembers` reads GET /community/cohorts/:cohortId/members 50 at a time (Show more), memory only (`persist: false`), and only once the server has let this person in on this visit. Shared QuietLoading / QuietError (Try again); a 403 or 404 lists no one; when the chat's own read failed, the could-not-load line with Try again reloads the chat (`people: 'failed'`, FR-897). A visible Close (the X, "Close") leads the header, level with the name's first line as the phone draws it at every text size (onTextLayout; Android 14+ grows text non-linearly, FR-912R2); the scrim behind closes on a tap but is hidden from screen readers (W897-CLOSE, FR-912). Tests: `screens/community/__tests__/CommunitySpaceChatScreen.test.tsx`, `community/space-chat/__tests__/SpaceInfoSheet.close.test.tsx`. |
| `share/ShareSheet.tsx`, `share/shareCards.tsx`, `share/sharePicture.ts` | SHARE-A (`featureFlags.shareSheetV2`, off): one share sheet over the screen it came from for any `ShareCardContent` (the health pages can pass their own). `runCard` / `bestCard` draw the forest cards (number, words, dates, app name; nothing else) and say what is in each and what is not. Coached with `shareSendV1`: Send to {coach} (filled; a refusal, such as a 400 from a server without share cards, hides it) and Share outside the app (outline); else one filled Share outside the app. `sharePicture` makes the PNG and opens the phone's share options; failures are calm words in place. `ShareLink` is the Session summary's Share action. SHARE-B (`shareSendV1`): Send goes through the client's thread outbox in either thread style (`services/messageOutbox` `sendCardViaOutbox`: offline the sheet says "You're offline. It sends when you reconnect." and the card waits in the thread); `SharedCard` draws a sent card back under "Shared progress" in `messaging/MessageBubble` and `messaging/StyleBThread`, on white with a sage line on both sides. See `docs/share-card.md`. |
| `trust/TrustCueRow.tsx`, `TrustExplainerSheet.tsx` | Three-chip trust rail (encrypted, data ownership, no ads). Tap opens explainer; fires `trust_cue_tapped`. |

### Roman (AI butler) identity

`messaging/RomanDraftMark.tsx` owns the Roman draft mark for every thread bubble: `romanMarked` is the one
eligibility rule and `RomanDraftFrame` wraps the bubble in `MessageBubble.tsx` (both threads) and in the client's
C3 Style B `StyleBThread.tsx`. The shared row adapter reads existing `ai_draft_id`; typed, voice, client-authored
and deleted messages have no mark. `EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK` defaults off in every build. Tap the 24 pt
mark (44 pt target) to show the italic underlined “Drafted by Roman”, tap it again to fold the line away; tap the
line for `RomanDraftSheet` (c06/k06). Times stay where each thread puts them for every row. Long press still opens
message actions. The sheet uses radius.sheet, a 250 ms slide or 150 ms cross-fade under Reduce Motion, and closes
with OK, backdrop, downward swipe or Back.
No new read, write, draft lookup or permission change; the existing thread scope is unchanged.

| File | What it does |
| --- | --- |
| `roman/RomanAvatar.tsx` | Roman's circular face avatar (neutral / smile / monogram fallback). |
| `roman/RomanFace.tsx` | ASK-ROMAN-WORDS-M (owner #DYN-E88): Roman's neutral face in a button or line whose words name Roman already, 20 to 28 points, 40 in the head of the Ask Roman sheet and of Roman's part of a client's Summary page. A screen reader passes over it. It took the place of the star sign on every coach page that asks Roman. |
| `roman/romanAvatarAssets.ts` | Resolves bundled Roman art: `romanFaceAsset(crop)` for avatars, `romanArtAsset('portrait' \| 'hero' \| 'welcome')` for onboarding, reveal and tutorial surfaces. |
| `roman/__tests__/romanCanonicalAssets.test.ts` | Pins every file in `assets/roman/` by sha256. |
| `roman/RomanMessageBubble.tsx`, `RomanTypingIndicator.tsx`, `useRomanReveal.ts` | Roman chat turns (B30): Roman's replies as serif reading text with no bubble (`romanBlocks` splits paragraphs and bullets, emphasis markers dropped), the client's turns as quiet right-aligned `radius.card` bubbles, and the reading fade for the reply that arrives after a send (240 ms per paragraph, Reduce Motion shows it at once). A reply that was cut off speaks its interrupted note as part of its accessible label. Room rules: `src/screens/roman/README.md`. |
| `roman/RomanComposer.tsx`, `RomanQuickStarts.tsx` | ROMAN-CHAT-CLEAR-M: Roman's box, for the client and the coach. It is empty the moment Send is tapped and stays open while Roman thinks; the button alone waits. The screen keeps the words that left and puts them back into an empty box when they did not go through (`src/screens/roman/README.md`). The four suggestions stand over the client's box only while the chat has no message of the client. |
| `roman/RomanCrisisActions.tsx` | CRISIS-BTN (flag `crisisActions`): the actions under Roman's fixed crisis reply, drawn only from the server marker (`safetyActions`) in its order, the first as `PrimaryButton` and the rest as forest outlines: "Call 911", "Call 988", "Text 988" (addresses and labels in `src/lib/crisisDial.tsx`) and "Message <coach first name>" (Home > `Messages`; only for a client with a coach, name from `GET /v1/clients/me/coach`, else "Message your coach"). Stacked, `radius.button`, 48 pt or taller, soft tap haptic. Used by `RomanMessageBubble` and the Roman transcript. |
| `../lib/crisisDial.tsx` | CRISIS-LINE-CALL-M: the one home of `tel:911`, `tel:988` and `sms:988`. A Text that draws a 911 / 988 line takes `{...crisisWords(line)}`: the same words, with "call 911" and "call or text 988" as links (988 asks Call or Text in a system alert), and a label that says "9 1 1". That Text has no padding or border of its own (a phone looks up the touched letter without them, so a finger on 911 would open 988): they go on a View around it. What stands under the line keeps off it: a `TextLink` can be pressed 8 points above its own box, so it gets 8 points of space. An alert whose message holds a line is raised with `crisisAlert(title, message)`: the numbers as buttons, OK last. `__tests__/crisisLineCall.test.tsx` lists every place and turns red for a new one without them. |
| `roman/RomanConversationsButton.tsx` | Roman chat header entry to "Your conversations with Roman" (`RomanConversations` route). Renders nothing outside a navigator. |

Roman is an older Black man in his 60s in a black three-piece butler suit, white shirt and straight black tie. The only approved art is `tgp-agent-context/design/roman/` (see `tgp-agent-context/strategy/AI_BUTLER_ROMAN_IDENTITY_SPEC.md` section 3). Until 2026-09-30 the bundled avatar files showed a different, younger man; that art is removed and must never return. Replacing any Roman asset requires an owner decision recorded in tgp-agent-context, after which the pinned hashes are updated in the same PR. B27 (owner screenshot S8, 2026-10-08; tgp-agent-context handoffs/op-132/rescue/BRIEF.md): the neutral and smile crops are re-derived from `portrait.jpg` (the 330 px square at x 80, y 10, circle-masked at 64/128/192 px) so the whole crown shows; same art, new pins.

### Logging primitives

| File | What it does |
| --- | --- |
| `log/DailySummaryBar.tsx` | Food log hero: the overline (Calories left / over target / eaten), one serif display number with lining tabular figures, then the quiet macro bars. `part` draws only the hero (on the forest masthead) or only the bars (on the page). |
| `log/MealSectionCard.tsx` | Hairline meal section: serif meal title, tabular kcal, entry rows (tap = edit, long-press = delete) and a forest "Add food" text action. No meal icons, no fills. |
| `log/FoodSearchModal.tsx`, `FoodSearchView.tsx` | Search-and-pick modal backed by `foodApi.search`. Style C (STYLEC-916): grip, serif "Add to {meal}" left with Close (X) right, the tools (`log/day/DayTools.tsx`: Photo of a meal on an iPhone, Quick add) while the search is empty, an underlined search line, Recent and Frequent tabs with a gold underline, rows with a 48 pt tile (photo or letter, radius 12), serif name, "{amount}, {protein} g protein" and the kcal number. |
| `log/MealChoiceRow.tsx` | The one meal choice (owner #UI-3d, the add-food board): a cream track with four equal 44 pt segments, Breakfast, Lunch, Dinner, Snacks, the chosen one on the surface with a hairline; two rows of two at 130% text or when the longest name does not fit, never three and one. Used by the search sheet (Extras "Add") and the food edit sheet. |
| `log/FoodDayView.tsx` | UI-3 plan checklist (`featureFlags.foodPlanChecklist`, default off): day switch and bell, the coach's plan card with the segment bar, meals in day order (`utils/log/foodDay`), the up-next card ("Ate it as planned", "Something else"), extras, water and "If you eat the rest as planned". A client with no coach gets "Your usual day" (`buildUsualDay`: a meal with the same foods on two or more of the seven earlier days, "Repeat {day}'s {meal}") and the "Join a coach" card. A plan or usual meal's foods are the entries logged for it ("Ate it as planned", "Repeat", "Something else" and the plan screen's "Log this meal" store it on the entry: `plan_slot_id` or `fills_usual_meal`, FOODLINK, sent only with the flag on), so it survives a relaunch, an offline save, a sign-in and a cleared cache; every other food, including Extras "Add" (filed to the meal up next) and a food with the meal's own name, is an extra and never ticks a meal off. FOOD-DAY-ONE-M: `FoodDayGate` renders the classic Food log with the flag off only. With it on every day is on this page: no plan or usual meal for the day, any date, a day or a plan that did not load are `log/day/FirstDay.tsx`; a day already read keeps its page while a refresh fails, and a food the server has answered since counts in it until a read lands (`utils/log/answeredFood`, `clientStore.holdAnsweredFoods`), so no meal is offered twice; left open on today, the page moves on at midnight; before the account is read the day's skeleton stands. UI-3c (board W-UI3C): every plan the server returns for the day is in the one checklist in meal order, newest plan first on a tie (a plan sent twice shows once); with two or more, the card is "{coach}'s plans" with one line per plan, each with its own dot and its note under it, each meal and the up-next card carry a cream tag with the plan's dot and name, and a meal row reads aloud "From {plan}."; a meal logs to its own plan's slot. One plan looks as before. Tests: `log/__tests__/FoodDayView.test.tsx`, `utils/log/__tests__/foodDay.test.ts`. |
| `log/day/FirstDay.tsx` | FOOD-DAY-ONE-M (C_first): a day of Food with nothing to build it from, for any date. Today: "Log what you eat today", the now line and the sentence about the usual day to come. Another day: "Food log", neither of the two, a food goes to that date. `notice`: the coach's plan did not load, its message over the buttons and the day's meals under them. `failed`: the day itself was not read, so the page says it, keeps the buttons and the search, and claims nothing about the meals; only foods still on this phone, or saved from it since, show for that day, with no total; today the clock chooses the meal of the search and the buttons (breakfast until 11 am, lunch until 4 pm, then dinner). Tests: `log/__tests__/FoodDayView.otherDay.test.tsx`. |
| `log/day/DayTotalsLine.tsx` | FOOD-DAY-ONE-M: one quiet line under the last meal of every day, "Carbs 40 of 230 g. Fat 10 of 70 g.", in line with the meals' names (no targets: "Carbs 40 g. Fat 10 g."; none in the lighter start). On another day the "Add" stands at the end of its row, as the now line carries it today; at large text, where an amount has no room beside it, under the line. |
| `log/day/DayNotice.tsx` | FOOD-DAY-ONE-M: the warm notice with "Try again" for a day (`log-day-data-error`, from `LogScreen`) or a plan (`food-day-plan-error`) that did not load. |
| `log/day/dayRows.tsx` | FOOD-DAY-ONE-M: the timeline's rows that `FoodDayView` and `FirstDay` share: the mark, a meal's head, an opened meal's foods, the now line, the workout, a food in no meal. A food written down on another day than its own shows no time (`logMinutes`). |
| `log/day/DayTools.tsx` | FOOD-C2-MATCH-M (C_first, C_add): the row of drawn tools on a first day of `FoodDayView` and in the Add sheet. It takes a list and shares the width between what it is given: one tool is as wide as the page, two are halves; no place is empty. "Photo of a meal" stands only where `mealPhotoOffered()` (`utils/log/mealPhoto`) says so: the iPhone; on a first day it opens the Add sheet at its photo choice. |
| `log/day/MealTile.tsx` | FOOD-C2-MATCH-M (C_first, C_usual, C_day): the 52 pt tile beside a logged meal of the Food day, with the drawing of its food (`drawingFor`; several foods: the one with the most calories). Hidden from a screen reader. `tileFits` leaves it out where large text would leave the meal's name too little room. |
| `log/day/MealPhoto.tsx` | FOOD-PHOTO-M: the client's own photo of a meal over that drawing: a button of its own beside the row's, spoken "Photo of {meal}. Opens large", which opens `messaging/ChatPhotos`' `FullSize`. While the photo loads, when its link ran out and when it does not load the drawing shows; the newer link comes from `utils/log/mealPhotoLinks`. The large photo shows the viewer's loading sign while its link is asked for, and the sign of a missing photo only when none came. Several foods with a photo: the newest. At large text, where no drawing stands, it has its own line under the words. Tests: `log/__tests__/FoodDayView.photo.test.tsx`. |
| `log/day/KeptPhotoRow.tsx` | FOOD-PHOTO-M: the photo the Add sheet keeps for the next food (`useKeptMealPhoto` in `utils/log/mealPhoto`), over the search line, with Remove. Shown by `FoodSearchView` only where it offers a photo. Tests: `log/day/__tests__/KeptPhotoRow.test.tsx`. |
| `log/day/WaterRow.tsx` | FOOD-C2-MATCH-M: water on the Food day as one row: the total, "+ 8 oz" and "+ 16 oz" (250 and 500 ml), or the line of a glass that waits offline, was refused, or was not saved (a refused one until the next glass is saved while the page stands; on a page opened later the day's saved glasses speak; the card keeps its mark). No time of a saved glass is read: the server gives it its date, not an hour. At the largest text the two amounts stand one under the other. A tap on the words opens a sheet with the whole `WaterTracker`. The older food log keeps the card itself. Tests: `log/day/__tests__/WaterRow.test.tsx`, `log/__tests__/FoodDayView.match.test.tsx` and `FoodDayView.line.test.tsx` (the line runs through the middle of the marks). |
| `log/QuantityPickerModal.tsx` | Quantity multiplier picker after a food is chosen (the coach meal picker passes its own confirm label, hint and limit notice). Style C (STYLEC-916): "For {meal}" overline, serif name, g, oz, serving (then cup, tbsp, tsp) tabs with a gold underline, the big serif amount, `PortionRuler`, one summary line "{kcal} kcal, {p} g protein, {c} g carbs, {f} g fat.", filled Log food and a Cancel text action. |
| `log/PortionRuler.tsx` | Drag or tap ruler under the portion amount: ticks hold a 55% opacity plateau between 18% and 82% of the width and fade to zero at the ends around the forest needle, one step per tick (g 10, oz 0.5, serving 0.5, cup 0.25, tbsp and tsp 0.5), `selection()` haptic per step, `adjustable` for screen readers (increment and decrement one step). A touch that goes up or down before it goes sideways is a scroll of the sheet, and a tap in the first 400 ms is the second of a double tap: neither moves the amount. Tests: `log/__tests__/PortionSheet.stylec916.test.tsx`, `PortionSheet.rulerTouch.test.tsx`. |
| `log/SheetGrip.tsx` | The 40 x 5 grip drawn at the top of the food sheets; decorative and hidden from screen readers. |
| `log/ManualFoodEntryForm.tsx` | Free-form entry (name, macros, serving) for foods not in the catalogue, in the add sheet's Style C: the food name on an ink line, each number in a forest-lined tile, one forest button. |
| `mealplan/LogPlannedMealButton.tsx` | "Log this meal" on every planned meal (`ClientDailyMealPlanScreen`). One tap adds the meal to today's food log when the plan gives calories, protein, carbs and fat and its slot is breakfast, lunch, dinner or a snack; otherwise a sheet asks only for what the plan does not say (the meal, a missing value), so a missing value is never logged as zero. The sheet is the food area's: grip, serif name, `MealChoiceRow`, Quick add's tiles, one forest button. Same write as the Food log's manual entry (`utils/log/logSubmit`): online it creates the food and the entry and offers Undo; offline it queues them like the Food log. Tests: `mealplan/__tests__/LogPlannedMealButton.test.tsx`, `screens/client/__tests__/MealPlanLogThisMeal.test.tsx`. With `own` (RECIPE-PAGE-M, a recipe's page) it has words and a source of its own, a link to the sheet and a servings row there (1/2 to 10): the numbers sent are the sum, `original_quantity` only says how many servings; without `own` nothing changes. Test: `mealplan/__tests__/LogPlannedMealButton.recipe.test.tsx`. |
| `mealplan/PlanFoods.tsx` | MEAL-FOODS-EAT-M: the foods of a coach's meal where it is eaten (the Food tab's next meal, the plan's day page), one a row with its amount at the right. More than six in the Food tab: five and "Show all 12". A food picked as a meal, under the same name, says its amount alone. |
| `mealplan/PartOfMealSheet.tsx` | MEAL-FOODS-EAT-M: "Only part of it", for a meal with two foods or more that each have their four numbers. All foods ticked at first; the sum and "Log 3 of 4 foods" follow the ticks. It writes nothing itself: `LogScreen` and `LogPlannedMealButton` (prop `foods`) log what `utils/log/mealFoods.ts` `eatenOf` makes of the ticks, one entry with the slot's id. All ticked is the meal itself; a part is named after its foods, or "Part of {meal}" when that is the meal's own name or over 120 letters, so the Food day never calls a part "Logged as planned". Tests: `screens/client/__tests__/mealFoods.test.tsx`, `screens/client/mealplan/__tests__/mealFoods.phone.test.tsx`. |

### Domain-specific

| File | What it does |
| --- | --- |
| `CalorieRing.tsx`, `MacroBar.tsx` | Hand-rolled charts with no third-party chart lib. |
| `WaterTracker.tsx` | Theme-coloured hairline progress and three quick-add actions. The unchanged 100 oz reference is labelled “Starter goal”; changed Settings goals and explicit targets retain their values. Metric (`kg`) settings show approximate ml totals, the equivalent glass size, and 250/350/500 ml buttons. Imperial 8/12/16 oz buttons and the ounce callback contract stay unchanged; metric callbacks convert back to ounces so the store writes the selected ml. Optional saved `entries` show their exact ml or approximate ounce amount and a 44 pt `onRemove(entry)` control. `removingId` labels only that entry as removing and disables water actions until it settles; the screen owns confirmation and API errors. Covered by `__tests__/WaterTracker.goal.test.tsx` and the Food log day-loading integration test. |
| `MealCard.tsx`, `FoodImage.tsx` | Per-domain primitives. |
| `DaySelector.tsx` | Food log headline: the selected day in serif h1 ("Today" plus the forest dot), previous and next as two quiet chevrons on the right; the day itself jumps back to today. |
| `progress/PeriodTabs.tsx`, `progress/WeightTrendChart.tsx`, `progress/TodayFood.tsx`, `progress/WeighInRows.tsx`, `progress/BodyNumbers.tsx`, `progress/progressFormat.ts` | More > Progress, "The full picture" (REDO-PROGRESS-133): the Body block's four serif numbers (Weight, Start, Goal, Change with a true minus) between vertical hairlines, "—" while the first read runs or after it fails; `formatChange` / `formatSince` ("Since 12 February", the year only when it is not this year); underlined 7D / 30D / 90D / All text tabs; the static ink weight line with dashed guides and tabular labels; today's food as four hairline `QuietRow`s against real targets only ("—" until the read lands, one failed-read line, no invented 2,000 kcal); recent weigh-ins as hairline rows with the weight in serif tabular figures and a muted "lb". |
| `purchase/PlanActiveMoment.tsx` | C5 slice 2, Style C (`clientBillingV2` on; rendered by `PurchaseFeedback` on success, inline, never a full-screen overlay): the coach's initial in a camel ring drawn once in 300 ms (`CoachMark`; static under Reduce Motion), the existing success title and sentence, a receipt card with Paid (server `first_charge_cents`; none in a trial or when unknown) and Next charge (the purchase's period end), See what unlocks (More stack, `deliverables` on, purchase found) and Done. One `HapticService.success()`. Tests: `purchase/__tests__/PlanActiveMoment.test.tsx`. |
| `purchases/NonP2PPurchaseHidden.tsx`, `purchases/withNonP2PPurchaseGate.tsx` | Neutral "Not available in this app" state (packs are not sold in this version of the app; no link, URL or steering) and a route wrapper for non-P2P purchase screens on iOS (see `src/config/purchaseSurfaces.ts`). The wrapper takes an optional hide decision; `CreditPackCheckout` passes `creditPacksHidden`. |
| `coach/ai-budget/*` | AI usage meter, 95% banner, 80% tutorial and hard-pause modal. When `creditPacksHidden()` is true (`src/config/purchaseSurfaces.ts`), the meter is a non-interactive readout with neutral accessibility copy, the banner has no CTA, the tutorial shows three usage-only cards ending in "Done", and the hard pause says when AI resumes. None of them mentions packs, buying or top-ups. On a link build (`creditPackCheckoutMode() === 'external'`: iOS switch `EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK`, or Android switch `EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK`, preview and clinic-apk profiles only) they show the packs, `PackOptionsRow` prints "Credit packs are non-refundable." under the prices, and the tutorial's last card and the hard pause add that the coach pays TGP the pack price through Stripe checkout in the browser. The tutorial's close action reads "Not now"; its last card names no meter, because Coach Home shows none at 80-94% use, when the guide appears. After the coach closes the hard pause, the tappable meter chip stays on Coach Home so the packs are one tap away. |
| `coach/ai-builder/AiBuilderSheet.tsx`, `coach/ai-entry/{WeekAiSheet,AdjustForClient,RevisionHistorySheet,ClientCopyBar}.tsx` | Coach AI sheets (REDO-COACH-133, owner 17:07 rounded corners): 24 pt top corners (`radius.sheet`), a hairline edge, a grab handle, a serif `h2` title, 24 pt gutters and a bottom of `footerBottomPadding(insets.bottom)` so the last action clears the gesture bar on Android and the home indicator on iOS. Inputs, buttons, change cards, chips and badges take `radius.input / button / card / chip / control`; no cream card fills. Buttons whose handler already fires an AI haptic (send, apply, discard, close with pending changes) keep `Pressable` with a pressed veil so a press gives one haptic; the others are `HapticPressable`. The client-copy Assign is an outlined forest button so the builder keeps one filled action (Save). Tests: `coach/ai-entry/__tests__/coachSheets133.test.tsx`. COACH-AI-CONSENT: the coach's typed refusal `coach_ai_consent_required` on Ask AI (`AiBuilderSheet`, `WeekAiSheet`) shows CAC-5 in `AiRefusalNotice` ("Turn on Roman") instead of the error line; the instruction stays and Allow asks again (`ai/__tests__/coachAiConsent152.test.tsx`). |
| `coach/LoadFailedNotice.tsx` | Calm failed-read block for coach screens (QA-COACH-HOME-131): one `textPrimary` sentence naming what did not load and a forest `accentText` "Try again" text button on `HapticPressable` (44 pt target, testID `<testID>-retry`). No red, icon or fill. Used by the Command Center tabs, Team and the workout builder's exercise search. |
| `coach/setup/GetPaidPanel.tsx`, `coach/setup/SetupNotice.tsx` | Connect-not-configured renders one unfilled, neutral explanation, no reference/support wall or failing Stripe action. Existing verified account requirements remain visible. The wizard uses a secondary Stripe text action so Continue is its only filled button; configured Stripe open/return/refresh logic is unchanged. Other setup notices use a neutral hairline, short action-specific copy and a separate selectable Reference only for support-worthy failures. The owner-chosen SUPPORT_EMAIL stays unchanged. COACH-EDGES-132, agent 132. |
| `coach/setup/FinishGetPaid.tsx` | What stands in place of sharing until Get paid is finished: one sentence and the button "Get paid", drawn as on the page of a package, which opens Get paid over the page; a member of a team, whom Get paid refuses, is sent to Codes instead (INVITE-STRIPE-STOP-M; who draws it and when: `screens/coach/README.md`). |
| `coach/ExtensionPairingPanel.tsx` | Import pairing lifecycle. Unavailable state says import is not enabled on the account without promising later enablement. Copy code, cancel, review-import navigation and retry/new-code handlers are retained. |
| `invite/PasteInviteCodeButton.tsx` | "Paste code" quiet text button (44 pt, `QuietTextButton`) used by CreateAccount and RoleSelection. It reads the clipboard only on tap and parses with `lib/inviteCodeInput.extractInviteCode`, which accepts a bare code, `/join/<code>`, `tgp://join/<code>` or `?code=`, and never truncates a token. It fills the field and never auto-attaches. |
| `tour/` | Roman's tips (featureFlags.clientTutorial): `TourStory` (full pages from Roman, one at a time: three at a client's first opening), `TourTip` (the card at the top of a page, the first time it is opened) and `TourHost` (stands around the client's tabs and decides when). Words, memory and rules: `src/tour/README.md`. |
| `tutorial/` | Not mounted any more (TOUR-CARDS-C-M); the files go with TOUR-OLD-OUT-M. Roman's seven-beat client tour (prototype 46-66): `TutorialHost` (hydration, signals, live macros, overlay mount), `TutorialOverlay` ("Step n of 7" card, rounded SVG spotlight, Skip confirm sheet, Later, done line, pending notice, completion, push priming, landing on Home; buttons from `src/ui`, corners from the radius tokens), `TutorialTarget` (spotlight measurement wrapper; no `id` renders children unchanged), the `MacroExplanationCard` (Home) and `PlanExplanationCard` (Train, with the plan's next day), `TutorialHomeSlot` (macro card, Message your coach row; the older Home only), `useTourLeavesClosedChat` (the coach-chat step leaves while that chat is closed), `TutorialSettingsRow` (not mounted). Logic and flags: `src/tutorial/README.md`. |
| `home/FullMacrosIntroCard.tsx` | One quiet Roman card on Home. It introduces carbohydrate and fat once, on the day a never-tracker's simple macro view ends. Dismissible and persisted per user. See `src/macros/README.md`. Home's child cards (this one, `PushPermissionCard`, `CoachIntroductionBanner`, `HolisticInsightsTile`, `PendingInviteBanner`, the coachless banner and Roman card, `MacroExplanationCard`, `DunningBanner`) render as hairline sections through `src/ui/sections/QuietSection` (overline, Inter body, forest text action for the card's primary); `PushPermissionCard` and `DunningBanner` take `presentation="section"` on Home and keep their card elsewhere. |
| `coachless/JoinCoachBanner.tsx` | Owner 10-09 00:0x: a client with no coach (`useCoachlessClient`) sees "Join a coach" right after Home's hero every app session: serif title, one muted line, the owner's offer and featured coach only while the server sends them, one forest outlined "Join a coach" button (outlined because the hero keeps the one filled forest action) (`CoachlessHomeSlot part="join"`): with the featured offer live it opens the coach-code sheet prefilled with that code; with no offer it calls `useEntitlement().messageCoach()`, the Messages no-coach view with the code sheet and Contact support, and a muted "Not now" that hides it in memory until the next session (cold start, sign-in or sign-out, or back after more than five minutes in the background). It replaced the server-titled coachless banner on Home; the Roman card stays lower (`part="roman"`) without its own "Enter the code" while the banner can show. Hidden while the server flag is off, the server says not eligible or the kill switch answers 404. |
| `home/HomeHeaderActions.tsx` | Unboxed coach-message entry (clients with a coach only) and notification bell keep their unread badges. When `featureFlags.romanChat` is on, a 32 pt neutral Roman avatar within a 44 pt target opens `RomanChat` in Home's own stack, so Back leads to Home (BACK-TO-ORIGIN-M). A coachless client is never offered a coach action (B25): the leading slot reads "Ask Roman" (avatar and label, the same RomanChat destination, no second avatar) when Roman chat is on, and stays empty otherwise. With `featureFlags.c3StyleB` and Roman chat on (C3B-S2), the coach entry, the Roman avatar and "Ask Roman" all open the Messages list (HomeStack `MessagesInbox`, `screens/client/MessagesInboxScreen`); labels and badges are unchanged. With `layout="rings"` (UI-1 rings Home) a coachless client sees Roman locked (`LockedRomanAvatar`, "Roman" / "Opens with a coach"; 139-15) while Roman chat is on: a button to Roman's existing lock screen (`RomanChatScreen` shows `JoinCoachState`, never a chat), so the tap lands somewhere real (owner 10-17). On the rings Home a coached client has no header Roman avatar (Ask Roman sits under Roman's line). The rings row stands on Home's forest masthead (HOME-C-M): words and icons `textOnAccent`, the counts cream (`NotificationBadge onForest`), the message count beside the name, and `ground` is the green the lock badge's edge matches. |
| `home/rings/HomeDial.tsx`, `homeRings.ts`, `movements.ts`, `useWorkoutsToday.ts` | UI-1 rings Home: a 92 pt dial on Home's forest masthead (radius 40, stroke 7, quiet cream track, cream fill from 12 o'clock, cream words; HOME-C-M: words 4.5:1 and rings 3:1 on either forest) that is one button with a selection haptic, its figures all of one height (`lining-nums`); the pure numbers of the three dials, Calories, Protein (`homeRings.ts`) and Movements (`movements.ts`: today's planned exercises done of planned, by the logger's own rule and with none of the coach's sets taken out, one that was swapped in only for the row it stands for, first from the workout open on this phone, then from one not sent yet, then from the server; RINGS-TODAY-M), each dial its own number and a dash while a read is pending or failed; `useWorkoutsToday`, the reads behind Movements and the day's button (the phone's first, so a set counts at once and with no signal; a failed read keeps the good one of the same person and day; opened again with no signal the ring counts from the coach's list the phone keeps, which Home writes and holds, if it was read today and nothing sent since is missing from it); and `noHealthSource`, the one rule for Home's Connect: the client's connections answered with none connected, never one bucket's data (#RINGS-CONNECT). |
| `home/rings/HomeTile.tsx`, `HomeTiles.tsx`, `homeTiles.ts`, `useLatestFast.ts` | UI-1 rings Home tiles, two columns: a radius 16 tile with a 1 pt green (`accent`) border (OR-1211-1) that is one button with a selection haptic (label, serif value with muted unit, optional 4 pt bar or sparkline, muted foot lines) and an optional sibling accessory. Carbs with fat under its bar (opens Log; not in the simple first week), Water against the Food log goal with an 8 oz / 250 ml chip that logs one glass (success or error haptic), Sleep (last night from Health, then the check-in's hours; "Connect" by the `noHealthSource` rule; Health and sleep on Recovery), Weight over 30 days (Progress), Fasting (FASTING-TILE-M, #ALM-E94: the running fast's time against its target by the Fasting screen's rule, a bar and the time left or "Target reached", redrawn each minute; else the last fast's length, "Last fast." and when its eating window closes only while that fast's own protocol ("16:8") holds one, as the server keeps no window end; with no fast no value (spoken "Fasting") and a filled green "Start fast" pill, built like the water chip, as its accessory (spoken "Start a fast", a selection haptic, opens Fast; no write; OR-1211-1), and the same pill under the last fast once no eating window is open (its window closed, or its protocol holds none; #ALM-E107); the tile and the pill open `Fast` in Home's own stack, so Back leads to Home, as Weight opens `Progress` there (BACK-TO-ORIGIN-M); read by `useLatestFast`, GET /fasting/history with useState as the Fasting screen reads it, so Home needs no QueryClient, and a failed refresh keeps the rows), Habits done of the habits planned today (#HABITS-CONCEPT ring: the client's own and coach-set habits from GET /habits, from their start day, on their chosen days, times-a-week until the week's count is met; Habits), Steps today against the Starter goal (Health and fitness; "Connect" only when the client's connections list none connected and Health answered with no steps today, the Sleep tile's `noHealthSource` rule; Connections only with no connected source and no steps today; both in the Home stack, so Back lands on Home; #RINGS-CONNECT), Check-in mood, energy and sleep (Habits, on the Daily check-in tab). A dash while a read is pending, failed or empty. Every tile read refetches on pull (once per pull) and on each open of Home (`useRefreshOnOpen`: focus and a return to the foreground). |
| `home/HomeNoticeSlot.tsx` | The rings Home's one notice place (UI-1 spec item 9). Of today's Home notices that are due, only the most urgent shows, one at a time, in `NOTICE_RANK` order: pending invite, Finish joining (a paid coach-code join waiting on its payment; ahead of push, #RINGS-JOIN-FIRST), push permission, coach introduction, the full macros card, and Finish your profile last, so it never holds the slot while another is due (#RINGS-NOTICE-ORDER). The failed payment (`DunningBanner`) is not in the slot: it shows alone under the dials (#RINGS-PAY-SLOT, its `style` prop places it). When one is dismissed or resolved the next shows; an empty slot leaves no gap. Each notice keeps its own rule, words, destination and haptics and asks `useNoticeSlot(id, due)` before it renders; outside the slot (today's Home) the hook returns `due`, so every notice shows as before. |
| `coachless/NoCoachCard.tsx` | MOCK-C3 Style B (B_coachless): the green card of a client with no coach, "No coach connected" with Join a coach in cream and Contact support outlined (alone it is the cream one). Drawn by both doors of Messages, `MessagesInboxScreen` and the no-coach page of `MessagesScreen`; the page gives the buttons their words and where they lead. Each text stops growing where its longest word still fits a line 320 pt wide. Tests: `screens/client/__tests__/messagesNoCoachStyleC.test.tsx`. |
| `home/ProfileNudge.tsx` | Home's "Finish your profile" section, moved out of `HomeScreen` unchanged: the B29 sentence naming what the missing answers change, "n% complete", a tap to Edit profile (`MoreTab → EditProfile`) with the same analytics. Today's Home and the rings Home's notice slot render this one copy. In the slot (`useInNoticeSlot`) it adds a muted "Not now" (44 pt, beside the tap, not inside it) that hides it for 3 days for that account (#RINGS-HIDE-DAYS) (`home.profile_nudge_hidden_until:<user>`, `PROFILE_NUDGE_HIDE_MS`; it waits hidden while that is read, so it never flashes), then it is back; today's Home is unchanged. |
| `home/rings/HomeRomanLine.tsx` | Roman's line over a hairline on the rings Home (above it, the page's top edge or a notice). Coached: the existing holistic insight sentence (no new AI call) and Ask Roman (`RomanChat` in Home's own stack, only while `featureFlags.romanChat`); nothing when neither applies. Coachless: Roman locked with two lines, a button to Roman's existing lock screen (`JoinCoachState`, never a chat) while Roman chat is on and hidden otherwise; no insights read (139-15, owner 10-17). |
| `coachless/JoinCoachState.tsx` | Owner 10-09 00:0x: the calm locked state a client with no coach sees on Roman chat, the AI guide and the Community tab (B-ROMANLOCK-135). `src/ui` `Screen` with an optional Back top bar, Roman's avatar, the app's crisis line (`COMMUNITY_REPORT_CRISIS_LINE`, unchanged) and Contact support on the Roman surfaces, a serif title, one muted line and one forest "Join a coach" `PrimaryButton` that opens the existing coach-code path (`EntitlementProvider.messageCoach`: Home > Messages with `openCoachCode`, which opens `CoachCodeSheet`). `useClientNeedsCoach()` is `useCoachlessClient()` for a `student` account and re-reads on screen focus, so a client who just joined a coach gets the screen back. `CoachOnlyGate` wraps a tab root (Community). Home's "Ask Roman" and the You-menu Roman and Guidance rows keep their routes and open this state. `action` (coach Roman off state, CAC-5) puts that button under the line instead of Join a coach and the help. A former coach's message notification or `tgp://community/dm` link opens that coach's thread on the locked Community page too, through the card's own step, once GET /community/me lists him (DM-FORMER-PUSH-M). |
| `log/DailySummaryBar.tsx`, `log/MealSectionCard.tsx` | Accept a `mode` / `macroMode` prop (`simple` or `full`, default `full`). `simple` shows calories and protein only. |
| `AllergySafetyPrompt.tsx` | Recipes sheet, opened by itself once and after that from the line over the list (the food area's sheet: grip, then the serif title, the words and the 44 pt choices in one scroll, one forest Save and the later link under it) asking about allergies and restrictions; the answer is saved to `profile.diet_restrictions` (Save, Set this up later, or close). What it says about hiding follows the `rule` prop, which RecipesScreen reads from GET /recipes/allergens (`src/lib/recipeAllergens.ts`, ALLERGY-M-130): `on` says recipes listing a chosen allergen are hidden, that Vegetarian, Vegan and Pescatarian narrow the TGP recipes (RECIPES-M) and that undeclared recipes still show; `off` (a backend without the rule, and the default) says recipes are not filtered (ALLERGY-128); `unknown` claims neither. Every state asks the client to check each recipe's ingredients, and RecipesScreen opens the sheet only after that read settles so the copy never changes while it is read. Chips are saved as shown, None as the word "None" (as Edit profile does, so it still counts as answered after a new sign-in); Soy, Sesame and Fish are the allergen names the backend maps (ALLERGY-CHOICES-131). RecipesScreen reads the saved list first and puts the choices on top of it; without that read nothing is sent and the page says "Couldn't save". |
| `recipes/RecipeRow.tsx` | One recipe in a list (RECIPES-M): tile with a sign for its meal or a coach's photo, serif title, "45 min · 36 g protein" (`second="servings"` on the Prep guide: "45 min · 5 servings"), the declared allergens, the kcal at the right or, at large text, in the line. One button that says all of it and hands over the id; a missing number leaves its words out. |
| `messaging/MessageBubble.tsx`, `messaging/ThreadV2Parts.tsx` | Semantic colours through `thread/useThreadColors`: Inter message text on bone, a hairline for outgoing rows, readable metadata, quiet pins and 44 pt controls. Client timestamps are grouped; the coach keeps its existing rendering contract. Message menus and moderation handlers are unchanged. |
| `messaging/StyleBThread.tsx` | The parts of the chat between a client and the coach (MOCK-C3 Style B), drawn by `screens/client/MessagesScreen` behind `featureFlags.c3StyleB` and by `screens/coach/ClientMessagesScreen`: the client's deep green bar up behind the clock with the square tile, day mark ("Today", "Yesterday", else the date), bubble (own forest, the other person's white with a sage line, the time inside the last of a group and under a photo, a card or a check-in button; sent, failed with a 44 pt "Not sent. Tap to send again", waiting with "Waiting to send", and "{n} messages send when you reconnect." for two or more; read line; 250 ms slide-in, 150 ms fade under Reduce Motion), first-message hero card, the still shapes while it loads, and `boxB`, the box to write in on both sides (five lines, at most a quarter of the phone; it gives way before Send goes under the keyboard; over it, while an answer is written, `messaging/ReplyComposer`, white too). Every bubble is at least 44 x 44 pt, so a one-letter message is a full tap and long-press target. Warm gold for failed, never red. `MessageBubble` is only what the client's page draws with that switch off. |
| `PendingInviteBanner.tsx` | Home consent banner for a pending invite code. The optional, read-only `/invite/:code/preview` names a confirmed coach; a missing name or failed preview does not block Attach. The sharing sentence and its advertised version remain on the explicit Attach flow. A successful attach keeps the existing coach cache patch, refreshes the shared entitlement and invalidates `['coachless', 'home']` so Home re-reads eligibility without reopening the app; no plan access is inferred. Attach and Dismiss remain 44 pt text actions in a `QuietSection`, with readable, unclamped copy. It refreshes on auth events and on `subscribePendingInviteCode` (a foreground invite link). Legacy scoped `pending_invite_code:*` keys are never read; they are only deleted at sign-out. Tests: `__tests__/PendingInviteBanner.test.tsx`. |

## Data flow

Components are mostly presentational. The one component that owns data is `OfflineBanner` — it reads `useNetworkStatus` and renders nothing when online. Everything else takes props.

## App-store / deep-link dependencies

- `AppSplash` is painted in `bone` from the theme (`#FFFDF8`). The phone's own splash and the Android icon fill are declared in `app.json` (the `expo-splash-screen` plugin and `expo.android.adaptiveIcon.backgroundColor`) and keep the page colour before this one until the next app build; `boneSwapGuard.test.ts` pins them there.
- `TrustCueRow` and `TrustExplainerSheet` provide the in-app surface that mirrors the privacy policy. Whatever copy lives in the explainer must match what the policy says — they are a sync pair.

## Security and tenancy

- Components do not read storage directly. They consume props or call `services/api` through a screen.
- The AI surface lives in `src/screens/client/AIGuideScreen.tsx` — there is no global widget. The screen sends only the user's message and short history; the backend attaches structured context. PII is never read into a prompt by the client.
- Analytics events fire from `TrustCueRow` (`trust_cue_tapped`). Payloads are PII-safe — only the cue id / event name go through `track()`.

## Environment variables

None.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Skeleton loader keeps shimmering forever | Parent never flips `loading={false}` because the underlying query is stuck | Add a 30 s timeout in the parent screen. |
| OfflineBanner never appears | `useNetworkStatus` reports `isInternetReachable: undefined` on iOS simulator | The hook treats `undefined` as online; the banner only shows on a confirmed offline state. |
| Component looks "flat" or "too quiet" | The wave-5b cleanup deliberately removed gradients, glows, shimmer, confetti, and trophy chrome | This is by design — see `docs/QUIET_LUXURY_DOCTRINE.md`. The doctrine test (`src/__tests__/quietLuxuryDoctrine.test.ts`) will reject reintroductions. |

## Tests

```bash
npm test
```

Tests for the log primitives live alongside the screen-level helpers (`utils/__tests__/log/*`). Visual components are exercised by the smoke matrix.

## Release notes

- The dedicated AI surface is `src/screens/client/AIGuideScreen.tsx`. Reach it from the **Guidance** row on `MoreScreen`. There is no global FAB / floating widget — `docs/QUIET_LUXURY_DOCTRINE.md` §6 forbids reintroducing one.
- The log primitives in `components/log` are the first thing to rev when the food-search flow changes; the offline queue contract in `services/foodLogQueue` depends on the shape of the payload they construct.
- `TrustCueRow` copy is part of the privacy review. Editing the explainer text is a release-blocking sync with the marketing privacy page.

### Auth & security

| File | What it does |
| --- | --- |
| `AppleSignInButton.tsx` | Thin wrapper around `<AppleAuthentication.AppleAuthenticationButton/>` (mandatory by Apple HIG). Renders nothing on Android or unsupported iOS configurations so call sites can drop it in unconditionally. |
| `BiometricUnlockGate.tsx` | Wraps the app shell. When the user has opted in, blocks render until `useBiometricGate` reports `unlocked`; "Locked" is `ForestEdgePage`, the first check stays on the opening screen's page colour, and a check asked for on that page keeps the page. Pass-through otherwise. |
| `BiometricUnlockSetting.tsx` | Settings row that toggles the SecureStore opt-in flag (`biometric_unlock_enabled`). Hides itself when the device has no biometrics. |
| `ai/AiConsentSheet.tsx` | The AI help consent sheet. Presentation (ROMAN-ROOM-133): `radius.sheet` top corners, the shared `PrimaryButton` / `TextLink`, a serif `Headline` title and a bottom padding from real insets. Copy and consent logic are unchanged. `variant="beforeAnswer"` (B32, prototype 68) titles it "Before Roman answers" with "Allow and continue" and Not now stacked at the same full width (never truncated) and a Privacy Policy link; the server wording and ledger are the same. The "Your coach still sees" note shows only when the signed-in user has a coach (cache `coach_id`). STORE-E4 (owner #184-E5 / #184-E6 op 1): "Before Roman answers" opens with PERM-W3 (`AI_CONSENT_SHEET_COPY.beforeAnswerLead`, a phone-only line above the server paragraph, so the recorded `copy.sha256` and client-ai version are unchanged); it is now the one place a client is asked about Roman's AI. The `afterJoin` variant and `RomanJoinOfferHost` are retired. |
| `roman/RomanConsentGate.tsx` | B32: the client Roman room reads the consent status once; without a live Roman grant the `beforeAnswer` sheet opens before anything can be sent. Allow records consent and keeps the room; Not now closes Roman. Unreadable statuses never see it (the server's 403 stays the safety net). Coaches (COACH-AI-CONSENT): it wraps the coach room, reads `GET /me/ai-consent/coach` once and, unless granted, shows CAC-5 (`JoinCoachState` with its `action`), whose button opens `CoachAiConsentSheet`. An open room is never taken away: the typed 403 `coach_ai_consent_required` on a send shows CAC-5 in the room's `AiRefusalNotice`, with the draft. |
| `ai/CoachAiConsentSheet.tsx` | COACH-AI-CONSENT (owner op 2): the coach's one request, in `AiConsentSheet`'s exported styles: Roman's face, CAC-1 title, CAC-2, Allow (grant, `HapticService.success()`) and Not now / back (decline). Opened by the coach Roman gate (the first time a coach opens Roman; STORE-E4 retired `CoachAiConsentHost` and the Create account Roman box), `AiRefusalNotice` (refusal `coach_consent_required`) and the coach Settings switch. Words: `lib/ai/coachAiConsentCopy.ts`; routes: `api/coachAiConsentApi.ts`. |

### Anticipation, community, trust

| File | What it does |
| --- | --- |
| `MilestoneList.tsx`, `HeroAction.tsx` | Home-tab hero composition + milestone list (date · note rows; single fade, no celebration). |
| `anticipation/CountdownTile.tsx`, `MilestoneProgress.tsx` | "Healthy anticipation" surfaces — the next-milestone preview. |
| `community/VoiceNotesSection.tsx`, `community/SafetyMenu.tsx` | Hall voice notes (Record, player) and the Report / Block / Delete menu every piece of community content carries (App Review 1.2); "Report sent" after "Self-harm or suicide" leads with 911 and the 988 Lifeline. Member wins render in `screens/client/CommunityScreen.tsx`. |
| `trust/TrustCueRow.tsx`, `TrustExplainerSheet.tsx` | Three-chip trust rail (encrypted, data ownership, no ads). Tap opens explainer; fires `trust_cue_tapped`. |

### Logging primitives

| File | What it does |
| --- | --- |
| `log/DailySummaryBar.tsx` | Macro / calorie summary header for the Log screen. |
| `log/MealSectionCard.tsx` | Per-meal card with add-food and entry list. |
| `log/FoodSearchModal.tsx`, `FoodSearchView.tsx` | Search-and-pick modal backed by `foodApi.search`. Style C (STYLEC-916): grip, serif "Add to {meal}" left with Close (X) right, the tools (`log/day/DayTools.tsx`: Photo of a meal on an iPhone, Quick add) while the search is empty, an underlined search line, Recent and Frequent tabs with a gold underline, rows with a 48 pt tile (photo or letter, radius 12), serif name, "{amount}, {protein} g protein" and the kcal number. |
| `log/QuantityPickerModal.tsx` | Quantity multiplier picker after a food is chosen (the coach meal picker passes its own confirm label, hint and limit notice). Style C (STYLEC-916): "For {meal}" overline, serif name, g, oz, serving (then cup, tbsp, tsp) tabs with a gold underline, the big serif amount, `PortionRuler`, one summary line "{kcal} kcal, {p} g protein, {c} g carbs, {f} g fat.", filled Log food and a Cancel text action. |
| `log/PortionRuler.tsx` | Drag or tap ruler under the portion amount: ticks hold a 55% opacity plateau between 18% and 82% of the width and fade to zero at the ends around the forest needle, one step per tick (g 10, oz 0.5, serving 0.5, cup 0.25, tbsp and tsp 0.5), `selection()` haptic per step, `adjustable` for screen readers (increment and decrement one step). Tests: `log/__tests__/PortionSheet.stylec916.test.tsx`. |
| `log/SheetGrip.tsx` | The 40 x 5 grip drawn at the top of the food sheets; decorative and hidden from screen readers. |
| `log/ManualFoodEntryForm.tsx` | Free-form entry (name, macros, serving) for foods not in the catalogue, in the add sheet's Style C: the food name on an ink line, each number in a forest-lined tile, one forest button. |

### Domain-specific

| File | What it does |
| --- | --- |
| `CalorieRing.tsx`, `MacroBar.tsx` | Hand-rolled charts with no third-party chart lib. |
| `WaterTracker.tsx` | See the WaterTracker contract above: starter-reference label, unit-aware totals/progress and three working quick-add actions, with the existing ounce callback preserved. |
| `MealCard.tsx`, `FoodImage.tsx` | Per-domain primitives. |
| `DaySelector.tsx` | Horizontal day picker with `getTodayString` ergonomics. |

## Data flow

Components are mostly presentational. The one component that owns data is `OfflineBanner` — it reads `useNetworkStatus` and renders nothing when online. Everything else takes props.

## App-store / deep-link dependencies

- `AppSplash` is painted in `bone` from the theme (`#FFFDF8`). The phone's own splash and the Android icon fill are declared in `app.json` (the `expo-splash-screen` plugin and `expo.android.adaptiveIcon.backgroundColor`) and keep the page colour before this one until the next app build; `boneSwapGuard.test.ts` pins them there.
- `TrustCueRow` and `TrustExplainerSheet` provide the in-app surface that mirrors the privacy policy. Whatever copy lives in the explainer must match what the policy says — they are a sync pair.

## Security and tenancy

- Components do not read storage directly. They consume props or call `services/api` through a screen.
- The AI surface lives in `src/screens/client/AIGuideScreen.tsx` — there is no global widget. The screen sends only the user's message and short history; the backend attaches structured context. PII is never read into a prompt by the client.
- Analytics events fire from `TrustCueRow` (`trust_cue_tapped`). Payloads are PII-safe — only the cue id / event name go through `track()`.

## Environment variables

None.

## Failure modes

| Symptom | Cause | Recovery |
| --- | --- | --- |
| Skeleton loader keeps shimmering forever | Parent never flips `loading={false}` because the underlying query is stuck | Add a 30 s timeout in the parent screen. |
| OfflineBanner never appears | `useNetworkStatus` reports `isInternetReachable: undefined` on iOS simulator | The hook treats `undefined` as online; the banner only shows on a confirmed offline state. |
| Component looks "flat" or "too quiet" | The wave-5b cleanup deliberately removed gradients, glows, shimmer, confetti, and trophy chrome | This is by design — see `docs/QUIET_LUXURY_DOCTRINE.md`. The doctrine test (`src/__tests__/quietLuxuryDoctrine.test.ts`) will reject reintroductions. |

## Tests

```bash
npm test
```

Tests for the log primitives live alongside the screen-level helpers (`utils/__tests__/log/*`). Visual components are exercised by the smoke matrix.

## Release notes

- The dedicated AI surface is `src/screens/client/AIGuideScreen.tsx`. Reach it from the **Guidance** row on `MoreScreen`. There is no global FAB / floating widget — `docs/QUIET_LUXURY_DOCTRINE.md` §6 forbids reintroducing one.
- The log primitives in `components/log` are the first thing to rev when the food-search flow changes; the offline queue contract in `services/foodLogQueue` depends on the shape of the payload they construct.
- `TrustCueRow` copy is part of the privacy review. Editing the explainer text is a release-blocking sync with the marketing privacy page.

---

## src/ui/skeletons — Phase 11 Skeleton Loader Library

Added in Phase 11 / Track 2. A hand-rolled animated skeleton library built on
`react-native-reanimated` (already bundled with Expo SDK 51). No additional
npm dependency is required.

### Design contract

- Pulse animation: opacity oscillates between **0.4** and **1.0** over **1 500 ms**
  using `withRepeat` / `withTiming` / `Easing.inOut(Easing.sine)`.
- Colors: `tokens.colors.cream` (`#F1E8D5`) as the skeleton fill — no hardcoded hex.
- All skeletons set `accessibilityElementsHidden` so VoiceOver / TalkBack
  skips them entirely.

### Components

| File | Shape it represents |
| --- | --- |
| `Skeleton.tsx` | Primitive block — `{ width, height, borderRadius? }` |
| `SkeletonClientCard.tsx` | Coach client list card (avatar + name + email + status + chevron) |
| `SkeletonWorkoutRow.tsx` | Workout assignment row (icon + name + sets/reps + badge) |
| `SkeletonStatTile.tsx` | Dashboard stat card (icon + value + label) |
| `SkeletonProgressChart.tsx` | Bar chart placeholder (6 bars, varying heights) |
| `SkeletonProfileHeader.tsx` | Client/coach profile header (avatar + name + role + 2 stat chips) |
| `index.ts` | Barrel re-exports all six components |

### Wired screens

| Screen | Skeleton used | Condition |
| --- | --- | --- |
| `coach/CoachHomeScreen.tsx` | `SkeletonStatTile` | `isLoading && !refreshing`; also inline `dashboardLoading` metric tiles |
| `coach/ClientsListScreen.tsx` | `SkeletonClientCard` | `isLoading` — replaces `ActivityIndicator` in list area |
| `coach/ClientDetailScreen.tsx` | `SkeletonProfileHeader`, `SkeletonStatTile`, `SkeletonWorkoutRow` | `isLoading && !refreshing` |

### Tests

`src/__tests__/skeleton.test.tsx` covers:
- Source-level contract guards (no hardcoded hex, reanimated usage, a11y)
- Barrel export completeness
- RTL render of the Skeleton primitive
- Wiring assertions for all three screens


## Community terms agreement (Apple 1.2, 2026-10-05)

`community/CommunityTermsGate.tsx` wraps the client Community stack (`CommunityNavigator`), the coach Community stack
(`CoachCommunityNavigator`) and More > Community (`withCommunityTerms(CommunityScreen)` in `ClientNavigator`). Before first
use it shows `COMMUNITY_GUIDELINES`, the zero-tolerance sentence, "Agree and continue" (stored per user in `prefsStorage`
under `community_terms_agreed:v1:<userId>`) and "Read the Terms of Service" (`TERMS_URL`). Legal links open through
`src/lib/legalLinks.ts`, which names the page and gives its web address when the phone cannot open it. The Create account
screen states the Terms of Service and Privacy Policy agreement with both links. Tests:
`community/__tests__/CommunityTermsGate.test.tsx`, `screens/auth/__tests__/CreateAccountScreen.test.tsx`.
COACHTABS (agent 153): an optional `onBack` draws a 44 pt Back above the agreement; only the coach Community stack
passes it, and only with `featureFlags.coachTabsV2` on (Community opens from Messages there). Back leaves without storing an
agreement.
