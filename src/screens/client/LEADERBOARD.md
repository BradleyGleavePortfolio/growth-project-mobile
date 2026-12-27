# Leaderboard Screens — Phase 7C

Two new client-facing screens for the opt-in peer leaderboard, scoped
to the requesting user's coach roster.

---

## Screens

### `LeaderboardScreen.tsx`

Entry point for viewing the leaderboard.

**States:**

| State | What renders |
|-------|-------------|
| Loading | Centered activity indicator. |
| Error | Error message + "Try again" button. A display name the community content filter refuses (422 `community.content.rejected`) shows the server's reason instead of the generic copy. |
| Not opted in | Opt-in card (empty-state copy + toggle + display name input). |
| Opted in, no peers | "No peers have opted in yet" copy. |
| Populated | Ranked list of rows. |

**Row anatomy:**

- Rank number.
- Display name (user-configured or derived `"{firstName} {lastInitial}."`).
- Score bar (0–100 mapped to full width).
- Combined score (integer, 18px Inter SemiBold).
- Week delta (`+4` / `-2`) in forest/oxblood; hidden when zero or null.

**Requesting user's row:** always rendered. Highlighted with a 2px oxblood
bottom border (`testID="leaderboard-self-row"`). Position in list matches
their actual rank.

### `LeaderboardSettingsScreen.tsx`

"Board settings", behind the sliders of the board (LEADERBOARD-SETTINGS-M, Style B of the picked drawings), in `CommunityPage`.

**Sections:**

1. **What others see now**: the own row as the board draws it, or "Nothing. You are private.", and the switch "Share my
   place". The row is what the server has said yes to; the switch moves at once and goes back with the reason on a refusal.
   Turning it off asks nothing. While private the own score is not drawn, though the server sends it.
2. **Name on the board**: up to 40 characters. Blank sends no name and the server derives one. There is no save button: a name
   is saved when the field is left (a tick), when another page comes in front, and by Back, which waits for the answer; a
   second Back waits for nothing. A refused name stays in the field with the server's reason, and the old one stays on the
   board. The server keeps a name only for a person who shares, so one typed in private goes with the switch.
3. **What counts, last 30 days**: one line from `SCORE_PARTS`, the server's own shares. The param `{ at: 'what-counts' }`
   opens the page there, with the screen reader's focus.
4. **Never shown**: one line.

A read that fails says so, with Try again; it never draws the person as private.

---

## Navigation

Both screens are registered in `MoreStackParamList` in `ClientNavigator.tsx`:

```typescript
Leaderboard:         undefined;
LeaderboardSettings: undefined;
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
| `getLeaderboard()` | `GET /me/leaderboard` | Fetch ranked roster leaderboard. |
| `setLeaderboardOptIn(payload)` | `POST /me/leaderboard/opt-in` | Toggle opt-in, set display name. |

---

## Privacy

- `combinedScore` is an integer `[0, 100]`. Never contains weight, body fat, income, or finance data.
- Display names are coach-roster visible only. Never platform-wide.
- Default is opt-out. Explicit user action required to appear.
- Opt-out removes the row immediately; the backend clears the cached score.

---

## Design Doctrine

- Bone (`#FFFDF8`) background, ink (`#1A1A18`) text.
- Oxblood (`#4A0404`) for the self-row underline accent.
- Cormorant SemiBold for headings, Inter for body and scores.
- No emoji, no podiums, no medals, no confetti.
- Numbers over adjectives throughout.

---

## Tests

`src/__tests__/LeaderboardScreen.test.tsx` — source-level guards:

- Self-row testID and oxblood highlight.
- `combinedScore` field used; no raw health/finance fields.
- Canonical empty-state copy present.
- Display name `maxLength={40}`.
- Cormorant + Inter font references.
- No emoji or podium language.
- LeaderboardSettingsScreen: toggle testID, metric labels, privacy copy.
- `leaderboardApi.ts`: exports, endpoint path, score range comment.
