# src/tour - what the account remembers of the app tour

A skipped tour stays skipped, on every phone of the person (owner #203-E165). `tourStore.ts` is the one place that knows; no screen and no other file talks to the server about it.

- Read: `useTourStore` with `known`, `answered`, `skipped`, `seen`. While `known` is false (a new phone without an answer) nothing of the tour may show; while `answered` is false (the account has not answered since the app was opened) none may start by itself. Before the store is up: `readTourCopy(userId)`.
- Say: `markSeen(id)`, `skipTour()`, `restartTour()`. The id is 2 to 32 letters, digits or underscores, first a small letter; `story` is the tour seen to its end.
- Kept in the account's settings (`GET` and `PATCH /users/me/preferences`, field `tour`, growth-project-backend#1396) with a copy on the phone under `tgp.tour.v1:<userId>`. The account wins, with what is not sent yet on top. Only what an answer holds counts as sent, so an older server loses nothing.
- `hydrateTour(userId, ask)` (TutorialHost, at the start and when the app comes back to the front, there with `ask` while a tour stands open) asks or sends once. A failure says nothing and is never tried in a loop.
- Sign-out empties the store and keeps the copy; a deleted account takes its copy along (`services/authActions.ts`). An answer that comes after either is dropped.
