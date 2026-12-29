# Several clients at once

A coach picks clients on the list and does one thing for all of them. Nothing here costs money, ends or deletes something.

| Page | Route | What it does |
|---|---|---|
| `SelectClientsScreen` | `SelectClients { from?, ids?, change? }` | The picking: the list's search, chips, counts and order (`utils/coach/clientLookup`, never a copy). `from` brings the list's filter and words along, `ids` starts with these picked, `change` is the picking opened again from a message. |
| `SeveralActionsScreen` | `SeveralActions { ids }` | One row for each thing that can be done. A row that does not work is not drawn. |
| `AskCheckInScreen` | `AskCheckIn { ids }` | A message with the card `check_in`, now: the client's chat shows the button "Check in" under it. |
| `SeveralChooseScreen` | `SeveralChoose { kind, ids }` | Which program, saved workout or day plan, newest first as the server lists them, with a search from eight on. One with nothing in it cannot be tapped. |
| `../programs/ProgramAssignScreen` | `ProgramAssign { programId, clientIds }` | The Programs tab's own page with the picked ticked and only them shown; without `clientIds` it is that page as it was. |
| `../meals/MealPlanAssignScreen` | `MealPlanAssign { planId, clientIds }` | The same for a day plan. The food limits of the picked stand over the list (`meals/FoodLimitsNote`); while they cannot be read, the button waits. Who has the plan on these days already is not asked for again; where it ends before the last day asked for, the row says until when. |
| `GiveWorkoutScreen` | `GiveWorkout { planId, name, clientIds }` | One saved workout, on one day. |
| `SeveralGivenScreen` | `SeveralGiven { run }` | What became of each, for everything that is given. It takes the place of the page with the button. |
| `../broadcasts/BroadcastComposerScreen` | `CoachBroadcastComposer { ids }` | The message; without `ids` it is the composer of Broadcasts. |

- The way in is "Select" on the client list, from two active clients on, where the server has broadcasts or a plan can be given, and a long press on a row.
- After sending, `ClientsList { said }` shows one quiet line for six seconds.
- "Change" lays the picking over the message, so the typed words stay; `takePicked` hands the new ids to every page under it.
- `giving.ts` gives: blocks of 50, one after the other, a result for each client, and every word about it. The run stands in `store/givingStore.ts`, so Back does not stop it; it is never stored on the phone and signing out ends it. "Try again" sends the failed alone, under the same key where the route has one: the server gives nothing twice.
- A fault of the server (code `assign_failed`) reads "Something went wrong. Not given."; its long reference is in the log of the server. Every other reason is shown as it comes.
- The words for a whole refusal stand in `utils/coach/notGiven.ts`; the bar of one client's copy in the workout builder (`components/coach/ai-entry/ClientCopyBar`) reads them there too.
- Who left the list since the picking is named, not counted and not asked for, on all three pages. Two clients with one whole name show their email behind it (`usePickedNames(ids, true)`).
- A run that ends after the coach left its page is one line on the client list (`GivenLine`). With someone left out it stays until "What happened" is opened.
- To add a kind: a list in `SeveralChooseScreen`, a page that calls `startGiving`, a row in `SeveralActionsScreen`.
- `PickedTo` is the row "To" with who does not get it, from `POST /coach/broadcasts/preview`.
