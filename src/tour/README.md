# src/tour - what the account remembers of the app tour

A skipped tour stays skipped, on every phone of the person (owner #203-E165). `tourStore.ts` is the one place that knows; no screen and no other file talks to the server about it.

- Read: `useTourStore` with `known`, `answered`, `skipped`, `seen`. While `known` is false (a new phone without an answer) nothing of the tour may show; while `answered` is false (the account has not answered since the app was opened) none of its cards may come up.
- Say: `markSeen(id)`, `skipTour()`, `restartTour()`. The id is 2 to 32 letters, digits or underscores, first a small letter; `story` is the three pages at the first opening, or the tour of version 0.5 seen to its end.
- Kept in the account's settings (`GET` and `PATCH /users/me/preferences`, field `tour`, growth-project-backend#1396) with a copy on the phone under `tgp.tour.v1:<userId>`. The account wins, with what is not sent yet on top. Only what an answer holds counts as sent, so an older server loses nothing.
- `hydrateTour(userId, ask)` (`components/tour/TourHost.tsx`, at the start, when a coach comes and when the app comes back to the front, with `ask` while this client may still meet a tip: `canMeet`) asks or sends once. A failure says nothing and is never tried in a loop.
- Sign-out empties the store and keeps the copy; a deleted account takes its copy along (`services/authActions.ts`). An answer that comes after either is dropped.

## Roman's three pages

The first time a client is in the app, three forest pages stand over the tabs (sheet 49 panels 1 to 4): `storyPages` in `tourTips.ts` has the words, `components/tour/TourStory.tsx` draws whatever pages it is given, `TourHost` puts them there. They come with the account's own answer within 3 seconds of the opening, else at the next one, and at once after "Show the tips again". Everything that waits for them reads `storyDue`: the tips, the question for notifications (`PushPermissionCard`) and, through `storyDueAtStart`, the start sheet with the packages (`lib/packagePromptGate.ts`).

## Roman's tips

The first time a client opens Train, Food, Calendar, You, Community and Home, one card "From Roman" stands at the top of the page (sheet 49 panels 5 to 12, owner #203-E208). It covers nothing and scrolls with the page.

- `tourTips.ts` holds every sentence, each under its id: for a coach whose first name is known, for one whose name is not ("your coach"), and for a client without a coach. A new tip is one entry here and one `<TourTip id="..." page={...} style={...} />` as the first thing under the page's green top. `page` is the ref of what the page scrolls in, given in its loading state too.
- `components/tour/TourTip.tsx` is the card. Its first frame is the first frame of the page's content, or it does not come on this visit: an answer of the account that arrives later waits for the next one. It asks for the account's own answer (`answered`), or for "Show the tips again" tapped on this phone.
- The page goes to its top, without an animation, in the moment its tip opens, and for no other reason: a page left scrolled down would have it above the screen and count it as seen.
- `showTip`, `closeTip` and `leaveTip` keep `open` (the tip on the screen), `line` (its sentence, which no later name changes) and `visit` (whose page is in front) in memory alone. A tip is `seen` the moment it is shown.
- Home's tip needs a coach, Roman's chat and another tip before it.
- `components/tour/TourHost.tsx` stands around the tabs: it asks the account, says who reads, hands `GET /me/macros/current` to `reportMacroDisplay`, and tells the account once how a tour of version 0.5 ended on this phone (`fresh`).
