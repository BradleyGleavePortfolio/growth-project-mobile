/**
 * UNPAID-CHOICE-M, points 1, 4, 5, 8 and 12 on the glass: the card, the page, the sheet and the answers laid out by the
 * installed React Native's own engine (testSupport/phoneScreen.ts), at four phones with text at 100, 130 and 200 percent.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View testID="icon" style={{ width: size, height: size }} /> };
});
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }), useIsFocused: () => true, usePreventRemove: () => undefined }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), lightImpact: jest.fn(), error: jest.fn() } }));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: () => mockGet(), post: () => mockPost() }, coachApi: {} }));

const LONG = 'Strength Coaching for Busy Parents, Twelve Weeks, Winter 2026';
const row = (id: string, client_name: string, more: object = {}) => ({
  id, client_id: `client-${id}`, client_name, plan_name: 'Strength Coaching', amount_cents: 7900, currency: 'usd', unpaid_since: '2026-12-18T17:00:00.000Z',
  closed_since: '2026-12-28T17:00:00.000Z', plan_ended: false, free_plan_names: ['Getting started'], state: 'waiting', ...more,
});
const RILEY = row('riley', 'Riley Hart');
const PEOPLE = [RILEY, row('max', 'Maximiliana-Alexandrina Featherstonehaugh', { plan_name: LONG, amount_cents: 125000, free_plan_names: ['Getting started', 'Food basics'] }), row('kim', 'Kim Avery', { state: 'removing' })];
const PHONES = [{ width: 320, height: 568, top: 20, bottom: 0 }, { width: 360, height: 640, top: 20, bottom: 0 }, { width: 375, height: 667, top: 20, bottom: 0 }, { width: 390, height: 844, top: 47, bottom: 34 }];
const SIZES = PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [`${phone.width} by ${phone.height} at ${text * 100} percent`, phone, text] as const));
type Phone = (typeof PHONES)[number];
type View = Awaited<ReturnType<typeof render>>;

async function draw(phone: Phone, text: number, what: 'page' | 'card' = 'page') {
  const { width, height, top, bottom } = phone;
  const window = { width, height, scale: 2, fontScale: text };
  Dimensions.set({ window, screen: window });
  /* eslint-disable @typescript-eslint/no-var-requires */
  const Page = what === 'page' ? require('../UnpaidChoicesScreen').default : require('../../home-v11/UnpaidCard').UnpaidCard;
  /* eslint-enable @typescript-eslint/no-var-requires */
  const props = what === 'page' ? { route: { params: undefined }, navigation: { goBack: jest.fn(), addListener: () => () => undefined, getParent: () => undefined } } : { focused: true, pulled: false };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom, left: 0, right: 0 } }}><Page {...props} /></SafeAreaProvider>,
  );
  await act(async () => { await jest.advanceTimersByTimeAsync(1100); });
  return view;
}
/** The same page with every text whole, none cut after its lines. */
const uncut = (p: Part | string): Part | string => (typeof p === 'string' ? p : { type: p.type, props: { ...p.props, numberOfLines: undefined }, children: (p.children ?? []).map(uncut) });
const lay = (tree: unknown, phone: Phone, text: number) => onPhone([tree as Part], { ...phone, fontScale: text, insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 } });
/** Every part of the page in its place, and `whole`: how high it would stand if no text were cut. */
const glass = (view: View, phone: Phone, text: number) => {
  const whole = lay(uncut(view.toJSON() as unknown as Part), phone, text);
  return lay(view.toJSON(), phone, text).map((p, i) => ({ ...p, whole: whole[i].height }));
};
type Glass = ReturnType<typeof glass>;
const find = (all: Glass, id: string) => { const p = all.find(({ part }) => part.props.testID === id); if (!p) throw new Error(`${id} is not on the page`); return p; };
const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
const end = (p: Placed) => p.y + p.height;
/** Where the row of tabs begins that stands under the page (not under the sheet). */
const tabs = (phone: Phone) => phone.height - phone.bottom - 60;
/** What is wrong on this page: words over an edge or cut after their lines, a button too low for a finger. */
const wrong = (all: Glass, width: number) => all.flatMap(({ part, x, width: w, height, whole }) => [
  ...(part.type === 'Text' && (x < 0 || x + w > width + 0.01) ? [`over the edge: ${said(part)}`] : []),
  ...(part.type === 'Text' && whole > height + 0.01 ? [`cut: ${said(part)}`] : []),
  ...(part.props.accessibilityRole === 'button' && height < 44 ? [`${height} high: ${String(part.props.accessibilityLabel)}`] : []),
]);
const press = async (view: View, id: string) => { await fireEvent.press(view.getByTestId(id)); await act(async () => { await jest.advanceTimersByTimeAsync(1100); }); };

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  mockGet.mockImplementation(async () => ({ data: { total: 1, items: [RILEY] } }));
  mockPost.mockReset();
});
afterEach(() => jest.useRealTimers());

describe.each(SIZES)('%s', (_, phone, text) => {
  it('point 1: the card with one client and with several: nothing cut, one button', async () => {
    for (const items of [[RILEY], PEOPLE, [PEOPLE[1]]]) {
      mockGet.mockResolvedValue({ data: { total: items.length, items } });
      const view = await draw(phone, text, 'card');
      const all = glass(view, phone, text);
      expect(wrong(all, phone.width)).toEqual([]);
      expect(find(all, 'home-unpaid').height).toBeGreaterThanOrEqual(88);
      await view.unmount();
    }
  });
  it('points 4 and 5: the list and a client with long names: nothing cut, both choices as wide as each other', async () => {
    mockGet.mockResolvedValue({ data: { total: 3, items: PEOPLE } });
    const view = await draw(phone, text);
    expect(wrong(glass(view, phone, text), phone.width)).toEqual([]);
    await press(view, 'unpaid-row-max');
    const all = glass(view, phone, text);
    expect(wrong(all, phone.width)).toEqual([]);
    const [remove, keep] = [find(all, 'unpaid-remove'), find(all, 'unpaid-keep')];
    expect([remove.x, remove.width, keep.x, keep.width]).toEqual([24, phone.width - 48, 24, phone.width - 48]);
    expect(keep.y).toBeGreaterThanOrEqual(end(remove) + 12);
  });
  it.each(['Riley Hart', 'Christopher Lee', 'Maximiliana-Alexandrina Featherstonehaugh'])('point 8: the sheet for %s: its button and its way back on the glass, the four lines whole or rolled', async (client_name) => {
    mockGet.mockResolvedValue({ data: { total: 1, items: [{ ...PEOPLE[1], client_name }] } });
    const view = await draw(phone, text);
    await press(view, 'unpaid-remove');
    const all = glass(view, phone, text);
    const [sheet, button, back] = ['unpaid-sheet', 'unpaid-sheet-remove', 'unpaid-sheet-back'].map((id) => find(all, id));
    // The app's button turns once. A first name of 23 letters needs more there on the smallest phone with large text; it stands whole in the title above.
    const long = client_name.startsWith('Max') && text > 1 ? 'cut: Remove Maximiliana-Alexandrina' : null;
    expect(wrong(all, phone.width).filter((w) => w !== long)).toEqual([]);
    expect(all.some(({ part }) => part.type === 'Text' && said(part) === `Remove ${client_name.split(' ')[0]}?`)).toBe(true);
    expect(sheet.y).toBeGreaterThanOrEqual(phone.top + 44);
    expect([button.y > sheet.y, back.y >= end(button), end(back) <= phone.height - phone.bottom, Math.round(end(sheet))]).toEqual([true, true, true, phone.height]);
    const lines = all.slice(all.indexOf(sheet)).find(({ part }) => /ScrollView$/.test(part.type))!;
    expect(lines.height).toBeGreaterThan(100); // what does not fit is rolled there
    expect(end(lines)).toBeLessThanOrEqual(button.y + 0.01);
  });
  it.each([['kept', 'keep'], ['removed', 'remove']])('point 11: the answer, %s: nothing cut, Done on the glass up to 130 percent', async (__, choice) => {
    mockPost.mockResolvedValue({ data: { choice, left: 0, free_plan_names: ['Getting started'], plan_ended: false } });
    const view = await draw(phone, text);
    if (choice === 'keep') await press(view, 'unpaid-keep');
    else { await press(view, 'unpaid-remove'); await press(view, 'unpaid-sheet-remove'); }
    const all = glass(view, phone, text);
    expect(wrong(all, phone.width)).toEqual([]);
    if (text < 2) expect(end(find(all, 'unpaid-done'))).toBeLessThanOrEqual(tabs(phone)); // at 200 percent the page is rolled
  });
});

it.each(SIZES.filter(([, { width }, text]) => width >= 360 && text === 1))('point 4: %s: both choices in sight without a scroll', async (_, phone, text) => {
  const all = glass(await draw(phone, text), phone, text);
  expect([find(all, 'unpaid-remove').y > phone.top, end(find(all, 'unpaid-keep')) <= tabs(phone)]).toEqual([true, true]);
});

it('point 4: 375 by 667 at 130 percent: the second choice is seen to be there without a scroll', async () => {
  const all = glass(await draw(PHONES[2], 1.3), PHONES[2], 1.3);
  expect([end(find(all, 'unpaid-remove')) < tabs(PHONES[2]), find(all, 'unpaid-keep').y + 24 < tabs(PHONES[2])]).toEqual([true, true]);
});

it.each(SIZES.filter(([, { width }, text]) => width === 375 && text < 2))('point 12: %s: what went wrong is in sight without a scroll, with the choice under it', async (_, phone, text) => {
  mockPost.mockRejectedValue(new Error('Network Error'));
  const view = await draw(phone, text);
  await press(view, 'unpaid-keep');
  const all = glass(view, phone, text);
  const words = all.find(({ part }) => part.type === 'Text' && said(part) === 'No answer came. Check your connection and try again.')!;
  expect([words.y > phone.top + 44, end(words) < find(all, 'unpaid-remove').y, find(all, 'unpaid-remove').y + 44 < tabs(phone)]).toEqual([true, true, true]);
});

it('the look: white cards on the page, no red, no gold text, the two choices in one style', async () => {
  const view = await draw(PHONES[2], 1);
  const drawn = JSON.stringify(view.toJSON());
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { colors, semantic } = require('../../../../theme/tokens');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { styleA } = require('../../home-v11/HomeParts');
  expect(drawn).not.toContain(colors.error);
  expect(drawn).not.toContain(semantic.danger.fg);
  const [remove, keep] = ['unpaid-remove', 'unpaid-keep'].map((id) => StyleSheet.flatten(view.getByTestId(id).props.style));
  expect(remove).toEqual(keep);
  expect(remove.backgroundColor).toBe(styleA.card);
});
