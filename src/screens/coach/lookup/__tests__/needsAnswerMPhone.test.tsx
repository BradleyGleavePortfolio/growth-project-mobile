/**
 * NEEDS-ANSWER-M, point 12: Reply, Done and Undo where an iPhone puts them (testSupport/phoneScreen.ts), at the widths and
 * the text sizes of the order, with a long name and with a tag under the words.
 */
import React from 'react';
import { Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
jest.mock('../../../../ui', () => ({ useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: {} }));

import NeedsYouList from '../NeedsYouList';
import type { NeedsClientRow } from '../../../../utils/coach/needsYou';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const NOW = new Date(2026, 11, 25, 12, 0);
const SINCE = new Date(2026, 11, 22, 9, 0).toISOString();
const row = (id: string, name: string, o: Partial<NeedsClientRow> = {}): NeedsClientRow => ({
  client: { id, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), email: 'a@example.com', status: 'active' } as never,
  reason: { text: 'Read, not answered', action: 'reply', ok: false, since: SINCE }, ...o,
});
const ROWS = [
  row('new', 'Ana Ruiz', { reason: { text: '3 new messages', action: 'reply', ok: false } }),
  row('jordan', 'Jordan Lee'),
  row('long', 'Maximiliana Featherstonehaugh Montgomery', { also: 'Also 12 check-ins to review' }),
  row('done', 'Jordan Lee', { done: true }),
  row('donelong', 'Maximiliana Featherstonehaugh Montgomery', { done: true, also: 'Also 12 check-ins to review' }),
];
const noop = () => undefined;
const list = (rows = ROWS) => (
  <NeedsYouList
    areas={{ safety: [], alerts: [], quiet: [], fresh: [], routine: rows, attention: 0, routineCount: rows.length, total: rows.length }}
    routine={rows} onDone={noop} rosterCount={45} loading={false} error={null} alertsFailed={false} refreshing={false} now={NOW}
    onBack={noop} onRefresh={noop} onRetry={noop} onOpenSafety={noop} onOpenAlert={noop} onOpenClient={noop} onAction={noop}
  />
);
const window = Dimensions.get('window');
afterEach(() => Dimensions.set({ window }));
const lay = async (width: number, fontScale: number, rows = ROWS) => {
  Dimensions.set({ window: { width, height: 844, scale: 3, fontScale } });
  const v = await render(list(rows));
  const all = onPhone([v.toJSON() as unknown as Part].flat(), { width, height: 844, fontScale });
  return Object.assign((id: string) => all.find((p) => p.part.props.testID === id) as Placed, { says: (words: string) => all.filter((p) => p.part.type === 'Text' && String(p.part.children) === words) });
};
const right = (p: Placed) => p.x + p.width;
const foot = (p: Placed) => p.y + p.height;
const apart = (a: Placed, b: Placed) => right(a) <= b.x + 0.4 || right(b) <= a.x + 0.4 || foot(a) <= b.y + 0.4 || foot(b) <= a.y + 0.4;

const PHONES = [320, 375, 390].flatMap((width) => [1, 1.3, 2, 3.1].map((text) => [width, Math.round(text * 100)] as const));
it.each(PHONES)('12: %i wide, text at %i percent: 44 high, 8 apart, side by side where they wrap, all in the card', async (width, percent) => {
  const at = await lay(width, percent / 100);
  const card = at('needs-group-routine');
  for (const id of ['jordan', 'long']) {
    const [words, reply, done] = ['row', 'act', 'done'].map((k) => at(`needs-${k}-${id}`));
    expect(done.height).toBeCloseTo(44, 1);
    expect(done.width).toBeGreaterThanOrEqual(44);
    if (width === 320) expect([reply.y >= foot(words) - 0.4, Math.abs(reply.y + reply.height / 2 - done.y - done.height / 2) < 0.6]).toEqual([true, true]);
    else expect([done.y - foot(reply) >= 7.9, Math.abs(reply.x - done.x) < 0.6]).toEqual([true, true]);
    expect([apart(words, reply), apart(words, done), apart(reply, done)]).toEqual([true, true, true]);
    for (const p of [words, reply, done]) expect([p.x >= card.x, right(p) <= right(card), p.y >= card.y, foot(p) <= foot(card)]).toEqual([true, true, true, true]);
    expect(Math.abs(right(reply) - right(at('needs-act-new')))).toBeLessThan(0.6); // Reply stands in the column of every other row
  }
  for (const id of ['done', 'donelong']) {
    const [words, undo] = ['row', 'done'].map((k) => at(`needs-${k}-${id}`));
    expect([at(`needs-act-${id}`), undo.height > 43.9 && undo.height < 44.1, apart(words, undo), right(undo) <= right(card), foot(undo) <= foot(card)]).toEqual([undefined, true, true, true, true]);
  }
});

it.each([320, 375, 390])('6: %i wide: a tap on Done moves no row under the finger', async (width) => {
  const under = row('under', 'Sam Okafor');
  const before = await lay(width, 1, [row('jordan', 'Jordan Lee'), under]);
  const after = await lay(width, 1, [row('jordan', 'Jordan Lee', { done: true }), under]);
  expect(after('needs-row-under').y).toBeCloseTo(before('needs-row-under').y, 1);
});

it('12: 320 wide, text at 310 percent: the new words take more than three lines and are not cut', async () => {
  const at = await lay(320, 3.1);
  for (const p of [...at.says('Read, not answered'), ...at.says('No answer needed.')]) {
    const lines = Math.round(p.height / (Number(StyleSheet.flatten(p.part.props.style as TextStyle).lineHeight) * 3.1));
    expect([lines < Number(p.part.props.numberOfLines), right(p) <= right(at('needs-group-routine'))]).toEqual([true, true]);
  }
  expect([at.says('Read, not answered').length, at.says('No answer needed.').length]).toEqual([2, 2]);
});

it('12: spoken: Done says what it does, Undo whose it is, and the row its time', async () => {
  const v = await render(list());
  const says = (id: string) => v.getByTestId(id).props.accessibilityLabel;
  expect(['needs-done-jordan', 'needs-done-done', 'needs-row-jordan', 'needs-row-done'].map(says)).toEqual([
    'Done, Jordan Lee. No answer needed.', 'Undo, Jordan Lee', 'Jordan Lee, Tue, Dec 22, Read, not answered', 'Jordan Lee, Tue, Dec 22, No answer needed.',
  ]);
});
