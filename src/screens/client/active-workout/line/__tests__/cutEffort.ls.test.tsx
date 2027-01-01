/** Seat LS, mobile#1381 round 2: how hard to go, on a page that has no room for the whole note. */
import { foot, steps, type LinePiece } from '../lineRules';
import { LAST, PHONES, clip, lead, set } from '../../../../../testSupport/linePages';
import { READY_NOTES, careful } from '../../../../../testSupport/readyNotes';
import { noteForClient } from '../../../../../utils/coach/exerciseNote';

const page = (text: string, film: boolean): LinePiece[][] => [...(film ? [[clip(false)]] : []), set('Back Squat', lead('3\u00a0times'), ...(film ? [LAST] : [])), [{ kind: 'coach', text }]];
const NOTES = [...new Set([...READY_NOTES, ...READY_NOTES.map(careful)].map((note) => noteForClient(note)!))];
/** The level begun and not ended: "Effort 2\u2026", "Effort 5 to\u2026"; not "easy steady effort\u2026" or "effort 2 of 10\u2026". */
const CUT = /effort\u00a0\d+(?:\u00a0to\u00a0\d+)?(?:\u00a0to|\u00a0of)?\u2026/i;
const SIZES = { ...PHONES, '360x780, three buttons': [360, 780, 24, 48] } as const;
it('"effort 2 to 3 of 10" is never cut in two', () => {
  const two: string[] = [];
  for (const [phone, [W, H, top, bottom]] of Object.entries(SIZES)) for (const film of [true, false]) for (const scale of [1, 1.15, 1.3, 1.5, 2]) for (const text of NOTES) {
    const { rows } = steps({ page: 'now', groups: page(text, film), W, H, room: H - top - 48 - 60 - foot(bottom), scale });
    const shown = rows.find((row) => row.piece?.kind === 'coach')!.text!;
    if (CUT.test(shown)) two.push(`${phone} ${film ? 'clip' : 'no clip'} ${scale}: ${shown}`);
  }
  expect(two).toEqual([]);
});
