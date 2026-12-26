/**
 * WEIGH-IN-FIX-M: the sheet "Change weigh-in", the rows and the dark line on a phone, laid out by the phone's own engine
 * (testSupport/phoneScreen.ts). A keyboard counts as less room.
 */
import React from 'react';
import { Dimensions, Platform, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';

jest.mock('../LogWeightSheetV2', () => jest.requireActual('../zz23'));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 343, height: 380 }] }) }));
const mockNet = { on: true };
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockNet.on }));

import { SpaceToast } from '../../../../components/community/space-chat/SpaceToast';
import WeighInRows from '../../../../components/progress/WeighInRows';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import LogWeightSheetV2 from '../LogWeightSheetV2';

jest.setTimeout(300_000);
const TOP = 20;
const LOG = { id: 'b', userId: 'u1', coachId: '', date: '2026-12-18', weight: 1186.4, unit: 'lbs' as const, notes: 'After the gym', createdAt: '' };
const os = Platform.OS;
beforeEach(() => { Platform.OS = 'ios'; mockNet.on = true; });
afterEach(async () => { await cleanup(); Platform.OS = os; });

const phone = (width: number, height: number, fontScale: number) => { const size = { width, height, scale: 2, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };
const inPhone = (ui: React.ReactElement) => render(<SafeAreaInsetsContext.Provider value={{ top: TOP, bottom: 0, left: 0, right: 0 }}>{ui}</SafeAreaInsetsContext.Provider>);
const sheet = () => inPhone(<LogWeightSheetV2 visible unit="lb" today="2026-12-23" lastLog={LOG} coachName="Kim" onClose={jest.fn()} onSaved={jest.fn()}
  change={LOG} onChange={async () => 'That did not save. Check your connection, then try again.'} onRemove={jest.fn()} />);
type Drawn = Awaited<ReturnType<typeof render>>;
const placed = (v: Drawn, size: ReturnType<typeof phone>) => {
  const all = onPhone([v.toJSON() as unknown as Part], size);
  const of = (is: (p: Part) => boolean) => all.filter(({ part }) => is(part)).map(({ x, y, width, height }) => ({ x, y, height, right: x + width, end: y + height }));
  return { id: (testID: string) => of((p) => p.props.testID === testID)[0], text: (words: string) => of((p) => p.type === 'Text' && (p.children ?? []).join('') === words)[0], icons: of((p) => p.type === 'Text' && /ionicons/i.test(JSON.stringify(p.props.style))) };
};
const SIZES = [320, 375, 390].flatMap((w) => [1, 1.3, 2].map((f) => [w, w === 320 ? 568 : w === 375 ? 667 : 844, f] as const));

it.each(SIZES)('7: at %i by %i and text of %f the answer, Save and Remove stand on the page, and the sheet is not higher than it', async (w, h, f) => {
  const size = phone(w, h, f);
  const v = await sheet();
  await act(async () => { fireEvent.changeText(v.getByTestId('log-weight-notes'), 'x'); });
  await act(async () => { fireEvent.press(v.getByTestId('log-weight-save')); });
  const at = placed(v, size);
  expect(at.id('log-weight-sheet').y).toBeGreaterThanOrEqual(TOP);
  const [answer, save, remove] = [at.text('That did not save. Check your connection, then try again.'), at.id('log-weight-save'), at.id('weigh-in-remove')];
  expect(answer.y).toBeGreaterThan(TOP);
  expect(answer.end).toBeLessThanOrEqual(save.y);
  expect(save.end).toBeLessThanOrEqual(remove.y);
  expect(remove.end).toBeLessThanOrEqual(h);
  for (const one of [save, remove, at.id('weigh-in-day-change'), at.id('log-weight-close')]) expect(one.height).toBeGreaterThanOrEqual(44);
  for (const one of [answer, save, remove, at.id('weigh-in-day-change'), at.id('log-weight-close')]) expect(one.right).toBeLessThanOrEqual(w);
});

it.each([[1], [1.3]])('7: at 375 by 667 with the keyboard up and text of %f the answer and Save are in sight', async (f) => {
  const size = phone(375, 667 - 260, f);
  mockNet.on = false;
  const at = placed(await sheet(), size);
  expect(at.text('No connection. A change needs one.').y).toBeGreaterThan(TOP);
  expect(at.id('weigh-in-remove').end).toBeLessThanOrEqual(size.height);
});

it('4: at 375 by 667 the calendar and Done stand on the page together', async () => {
  const size = phone(375, 667, 1);
  const v = await sheet();
  await act(async () => { fireEvent.press(v.getByTestId('weigh-in-day-change')); });
  const at = placed(v, size);
  expect(at.id('log-weight-sheet').y).toBeGreaterThanOrEqual(TOP);
  expect(at.id('weigh-in-day').end).toBeLessThanOrEqual(at.id('weigh-in-day-done').y);
  expect(at.id('weigh-in-day-done').end).toBeLessThan(667 - 39); // the hairline under the day is a third of a point
});

it.each(SIZES)('1: at %i by %i and text of %f a row is 56 or more, and its number and arrow stand on the page', async (w, h, f) => {
  const size = phone(w, h, f);
  const row = { id: 'b', day: 'Wed, Dec 23, 2025', weight: 1186.4, onPress: jest.fn(), spoken: 'x' };
  const at = placed(await render(<View style={{ paddingHorizontal: 24 }}><WeighInRows rows={[row, { ...row, id: 'c', day: 'Tue, Dec 22' }]} /></View>), size);
  const [one, arrow] = [at.id('weigh-in-b'), at.icons[0]];
  expect(one.height).toBeGreaterThanOrEqual(56);
  if (f === 1 && w > 320) expect(at.id('weigh-in-c').height).toBe(56);
  expect(arrow.right).toBeLessThanOrEqual(w - 24);
  expect(at.text('Wed, Dec 23, 2025').right).toBeLessThan(arrow.x);
});

it.each(SIZES)('7: at %i by %i and text of %f the dark line shows all its words and its action', async (w, h, f) => {
  const size = phone(w, h, f);
  const words = 'That did not work. The weigh-in is still there.';
  const at = placed(await render(<SpaceToast text={words} action="Try again" onAction={jest.fn()} stack={f > 1.3} testID="line" />), size);
  expect(at.id('line-action').height).toBeGreaterThanOrEqual(44);
  expect(Math.max(at.id('line-action').right, at.text(words).right)).toBeLessThanOrEqual(w - 12);
  expect(at.id('line').end).toBeGreaterThanOrEqual(at.text(words).end);
});
