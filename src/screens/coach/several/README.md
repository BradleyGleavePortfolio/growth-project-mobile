# Several clients at once

A coach picks clients on the list and does one thing for all of them. Nothing here costs money, ends or deletes something.

| Page | Route | What it does |
|---|---|---|
| `SelectClientsScreen` | `SelectClients { from?, ids?, change? }` | The picking: the list's search, chips, counts and order (`utils/coach/clientLookup`, never a copy). `from` brings the list's filter and words along, `ids` starts with these picked, `change` is the picking opened again from a message. |
| `SeveralActionsScreen` | `SeveralActions { ids }` | One row for each thing that can be done. A row that does not work is not drawn. |
| `AskCheckInScreen` | `AskCheckIn { ids }` | A message with the card `check_in`, now: the client's chat shows the button "Check in" under it. |
| `../broadcasts/BroadcastComposerScreen` | `CoachBroadcastComposer { ids }` | The message; without `ids` it is the composer of Broadcasts. |

- The way in is "Select" on the client list, from two active clients on, and a long press on a row.
- After sending, `ClientsList { said }` shows one quiet line for six seconds.
- "Change" lays the picking over the message, so the typed words stay; `takePicked` hands the new ids to every page under it.
- `PickedTo` is the row "To" with who does not get it, from `POST /coach/broadcasts/preview`.
