/**
 * LO-LINE-FRAME-1-1: a page without a clip (none is bought yet). The rule of the plan: "on Rest, Start and the pair the words close
 * up and the pause stays above the button"; SPEC, Gaps: "a page has one deliberate pause at most, never several holes".
 */
import { foot, gap, steps, type LinePageName, type LinePiece } from '../lineRules';
import { PAGES, PHONES, set, LAST, type LinePhone } from '../../../../../testSupport/linePages';

const line = (text: string): LinePiece => ({ kind: 'line', text });
const BARE: Array<[string, LinePageName, LinePiece[][]]> = [
  ['Now', 'now', [set('Goblet Squat', { kind: 'figure', text: '35 lb' }, { kind: 'figure', text: '10 times' }, LAST), [{ kind: 'coach', text: 'Slow on the way down.' }]]],
  ['Pair', 'pair', PAGES.pair.groups.slice(1)],
  ['Rest', 'rest', [...PAGES.rest.groups.slice(0, 2), [line('Goblet Squat, 35\u00a0lb, 10\u00a0times')]]],
  ['Start', 'start', [...PAGES.start.groups.slice(0, 2), [line('Wall Slide, 6\u00a0times')]]],
  ['Start, no note', 'start', [PAGES.start.groups[0], [line('Wall Slide, 6\u00a0times')]]],
];
describe.each(Object.keys(PHONES) as LinePhone[])('%s', (phone) => {
  const [W, H, top, bottom] = PHONES[phone];
  it.each(BARE)('%s without a clip has one pause, above the button', (_name, page, groups) => {
    const { rows } = steps({ page, groups, W, H, room: H - top - 48 - 60 - foot(bottom) });
    const wide = rows.filter((row) => !row.piece && row.height > gap(W) + 1);
    expect(wide.map((row) => Math.round(row.height))).toHaveLength(1);
    expect(wide[0]).toBe(rows[rows.length - 1]);
  });
});
