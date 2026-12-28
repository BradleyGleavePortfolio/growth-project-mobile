# Leaderboard Screens — Phase 7C

Two new client-facing screens for the opt-in peer leaderboard, scoped
to the requesting user's coach roster.

---

## Screens

### `LeaderboardScreen.tsx` (LEADERBOARD-M)

The board of one coach's clients who share a score. Drawn in `CommunityPage` (the deep bar with Back,
"Leaderboard", "Sam's clients, last 30 days" and the sliders to Board settings); its parts are in
`src/components/community/leaderboard/BoardParts.tsx`.

**States:**

| State | What renders |
|-------|-------------|
| Loading | Three still rows. They stay until the list of blocked people has answered too. |
| Error | "Unable to load the leaderboard. Check your connection and try again." and Try again. |
| No coach | One calm card: the leaderboard opens once a coach adds the person. No board read, no settings. |
| Private (`viewer.is_opted_in` false) | A white card: why to share, how many share, the one row others would see (a name, no score), "Share my place", "How the score works" (settings, at "What counts"). Nobody else is named and the own score is not shown. Under it: body weight and money are never ranked. |
| Shared | The own place among those who share, "Score 78 of 100, up 4 since the last update", then Beside you: the one above, the person, the one below. "Show the full board" shows every row in place. |
| Shared, alone | "Nobody else shares yet." The own score stays. |

A refused or failed "Share my place" is said on the card, over the button: the word check's own reason
(422 `community.content.rejected`), or "Could not save your preference. Try again."
After any failure but a refused name the page reads the board once more by itself, because the server may have saved
it and only the answer was lost: "shared" shows the place, private or no answer leaves the card with its words. The
next read of the page takes an old "Could not save" away.

**Back from Board settings:** what stood there, the board or the private card, goes as soon as that page covers it, and
the three still rows wait for the new answer, so a person who has just stopped never sees the old board again, by Back or
by a swipe, and one who has just shared meets no "Share my place". An answer that comes while that page is open is as old,
and is dropped. It starts anew with the place and the two beside it. A change of tab reads in silence.

**Who is on it:** a person the viewer blocked leaves the rows, the count and the places at once, also when
the server's answer still holds them. Press and hold a row (or its "Block" action for a screen reader) to
block; the own row has none. A name alone is no kind of report the server takes, so a row offers no Report.

### `LeaderboardSettingsScreen.tsx`

"Board settings", behind the sliders of the board (LEADERBOARD-SETTINGS-M, Style B of the picked drawings), in `CommunityPage`.

**Sections:**

1. **What others see now**: the own row as the board draws it, or "Nothing. You are private.", and the switch "Share my
   place". The row is what the server has said yes to; the switch moves at once and goes back with the reason on a refusal.
   Turning it off asks nothing. While private the own score is not drawn, though the server sends it.
   Any other failure may be a lost answer to a save the server took, so the board is read once more, in silence, and says
   what stands there. Until it has, and when it does not answer after "Share my place", nothing on the page says "private":
   three still rows, then "Board settings did not load" with Try again. Back waits for the switch as it does for a name.
2. **Name on the board**: up to 40 characters. Blank sends no name and the server derives one. There is no save button: a name
   is saved when the field is left (a tick), when another page comes in front, and by Back, which waits for the answer; a
   second Back waits for nothing. A refused name stays in the field with the server's reason, and the old one stays on the
   board. The server keeps a name only for a person who shares, so one typed in private goes with the switch. A name that
   waits behind a stop that failed is not sent until it is typed again: the reason stays.
3. **What counts, last 30 days**: one line from `SCORE_PARTS`, the server's own shares. The param `{ at: 'what-counts' }`
   opens the page there, with the screen reader's focus.
4. **Never shown**: one line.

A read that fails says so, with Try again; it never draws the person as private.

---

## Navigation

Both screens are registered in `MoreStackParamList` in `ClientNavigator.tsx`, and in the community stack
(`communityNavTypes.ts`):

```typescript
Leaderboard:         undefined;
LeaderboardSettings: { at?: 'what-counts' } | undefined;
```

Navigate from `MoreScreen` (or any screen in the MoreStack):

```typescript
navigation.navigate('Leaderboard');
navigation.navigate('LeaderboardSettings');
```

---

## API Service

`src/services/leaderboardApi.ts` — two exported functions:

| Function | Endpoint | Description |
|----------|----------|-------------|
| `getLeaderboard()` | `GET /me/leaderboard`, header `x-client-challenge-view: 2` | Fetch ranked roster leaderboard, and `sharing_count` from a server that counts. Without it the page counts the rows. |
| `setLeaderboardOptIn(payload)` | `POST /me/leaderboard/opt-in` | Toggle opt-in, set display name. |

---

## Privacy

- `combinedScore` is an integer `[0, 100]`. Never contains weight, body fat, income, or finance data.
- Display names are coach-roster visible only. Never platform-wide.
- Default is opt-out. Explicit user action required to appear.
- Opt-out removes the row immediately; the backend clears the cached score.

---

## Design Doctrine

- White page (`#FFFDF8`), white cards (radius 20) with a sage line and no shadow; colours from `forestPop`.
- One forest button in the private state; the person's own row and the preview are sage.
- Cormorant for the place and the headings, Inter for everything else.
- No emoji, no podiums, no medals, no confetti, no red.
- Numbers over adjectives throughout.

---

## Tests

`src/__tests__/LeaderboardScreen.test.tsx`: each state above by what a person sees and does, who is never shown,
the names, the places, a blocked person, late answers, large text and tap targets; then source guards for the
settings page (toggle, metric labels, privacy copy, name length) and `leaderboardApi.ts`.
`leaderboardNameRejected.test.tsx`: a refused name. `leaderboardRedo.test.tsx`: the shared page.
`LeaderboardSettingsScreen.test.tsx`: Board settings. `leaderboardSettingsLostAnswer.test.tsx` and
`boardSettingsLostAnswer.test.tsx`: a save whose answer is lost, and the switch and the name together.
`leaderboardWayBack.test.tsx`: both real pages on the real stack, there and back.
