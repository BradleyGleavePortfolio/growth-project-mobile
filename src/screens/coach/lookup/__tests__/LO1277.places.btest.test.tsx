/** LO round 1, m#1277: the thumb. Reply, Done and Undo at widths and sizes the builder did not lay out, and the page around the last row. */
import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => { const { View } = jest.requireActual('react-native'); return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> }; });
jest.mock('../../../../ui', () => ({ useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn() } }));
import NeedsYouList from '../NeedsYouList';
import type { NeedsClientRow } from '../../../../utils/coach/needsYou';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const NOW = new Date(2026, 11, 25, 12, 0);
const row = (id: string, name: string, o: Partial<NeedsClientRow> = {}): NeedsClientRow => ({
  client: { id, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), email: 'a@example.com', status: 'active' } as never,
  reason: { text: 'Read, not answered', action: 'reply', ok: false, since: new Date(2026, 11, 22, 9, 0).toISOString() }, ...o,
});
const noop = () => undefined;
const list = (rows: NeedsClientRow[], more: object = {}) => {
  const n = rows.filter((r) => !r.done).length;
  return (
    <NeedsYouList areas={{ safety: [], alerts: [], quiet: [], fresh: [], routine: rows.filter((r) => !r.done), attention: 0, routineCount: n, total: n }} routine={rows} onDone={noop} rosterCount={45}
      loading={false} error={null} alertsFailed={false} refreshing={false} now={NOW} onBack={noop} onRefresh={noop} onRetry={noop} onOpenSafety={noop} onOpenAlert={noop} onOpenClient={noop} onAction={noop} {...more} />
  );
};
const window = Dimensions.get('window');
afterEach(() => Dimensions.set({ window }));
const lay = async (width: number, fontScale: number, rows: NeedsClientRow[]) => {
  Dimensions.set({ window: { width, height: 844, scale: 3, fontScale } });
  const v = await render(list(rows));
  const all = onPhone([v.toJSON() as unknown as Part].flat(), { width, height: 844, fontScale });
  await v.unmount();
  return (id: string) => all.find((p) => p.part.props.testID === id) as Placed;
};
const apartBy = (a: Placed, b: Placed) => Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));

const SIZES = [320, 336, 340, 343, 344, 345, 348, 360, 390, 412, 430, 768].flatMap((w) => [0.82, 1, 1.15, 1.3, 2].map((t) => [w, t] as const));
it.each(SIZES)('%i wide, text x %f: Reply and Done 44 high or more, 8 apart, on the card, and the rows under stay', async (width, text) => {
  const under = row('under', 'Sam Okafor');
  const before = await lay(width, text, [row('j', 'Jordan Lee'), row('k', 'Bo Li', { also: 'Also 1 check-in to review' }), under]);
  const after = await lay(width, text, [row('j', 'Jordan Lee', { done: true }), row('k', 'Bo Li', { done: true, also: 'Also 1 check-in to review' }), under]);
  const card = before('needs-group-routine');
  for (const id of ['j', 'k']) {
    const [reply, done, undo, words] = [before(`needs-act-${id}`), before(`needs-done-${id}`), after(`needs-done-${id}`), before(`needs-row-${id}`)];
    for (const p of [reply, done, undo]) expect([p.height >= 43.9, p.width >= 44, p.x >= card.x, p.x + p.width <= card.x + card.width + 0.1]).toEqual([true, true, true, true]);
    expect(apartBy(reply, done)).toBeGreaterThanOrEqual(7.9);
    expect(Math.min(apartBy(words, reply), apartBy(words, done))).toBeGreaterThanOrEqual(7.9);
  }
  expect(Math.abs(after('needs-row-under').y - before('needs-row-under').y)).toBeLessThan(0.6);
});

it('the alerts did not load: the last row marked Done keeps its Undo, and nothing says nobody needs you', async () => {
  const v = await render(list([row('j', 'Jordan Lee', { done: true })], { alertsFailed: true }));
  expect([v.getByTestId('needs-done-j').props.accessibilityLabel, !!v.queryByText('Nobody needs you right now.'), v.getByTestId('needs-title').props.children]).toEqual(['Undo, Jordan Lee', false, 'Needs you']);
});

it('the finger and the screen reader stay on one button: Done becomes Undo in the same place of the tree', async () => {
  const onDone = jest.fn();
  const v = await render(list([row('j', 'Jordan Lee')], { onDone }));
  const before = v.getByTestId('needs-done-j');
  await fireEvent.press(before);
  expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ id: 'j' }), true);
  await v.rerender(list([row('j', 'Jordan Lee', { done: true })], { onDone }));
  const after = v.getByTestId('needs-done-j');
  expect([after === before, after.props.accessibilityLabel, v.queryByTestId('needs-act-j')]).toEqual([true, 'Undo, Jordan Lee', null]);
});
