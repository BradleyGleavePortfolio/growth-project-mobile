/**
 * BUILDER-ORDER-M: the six dots, the arrows, the word "Reorder" and the page that links, as a phone lays them out
 * (testSupport/phoneScreen.ts), with the app's real icons: a browser turns a row that a phone squeezes.
 */
import React from 'react';
import * as RN from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';
import { authEvents } from '../../../utils/authEvents';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockRow = (id: string, order: number, superset: string | null, more: object = {}) => ({ id: `r${order}`, workout_plan_id: 'w1', exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', rest_seconds: 90, weight_lbs: null, superset_group_id: superset, notes: null, ...more });
const mockRows = [mockRow('seed:legs-001', 1, null, { weight_lbs: 185, notes: 'Pause one second at the bottom.' }), mockRow('long', 2, null, { weight_lbs: 155 }), mockRow('seed:pull-001', 3, 'g'), mockRow('seed:push-003', 4, 'g')];
const mockNames: Record<string, string> = { 'seed:legs-001': 'Back Squat', long: 'Single-arm Dumbbell Overhead Triceps Extension', 'seed:pull-001': 'Pull Up', 'seed:push-003': 'Push Up' };
jest.mock('../../../components/coach/workout-builder/BuilderRows', () => jest.requireActual('../../../components/coach/workout-builder/BuilderRows.mut28'));
jest.mock('../../../services/api', () => {
  const onItsWay = () => new Promise(() => undefined);
  return { __esModule: true, default: { get: async () => ({ data: { id: 'w1', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, exercises: mockRows } }), patch: onItsWay, put: onItsWay, post: onItsWay } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: async (id: string) => ({ data: { id, name: mockNames[id] } }) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => null } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined, fetch: async () => ({ isConnected: true }) } }));
jest.mock('@react-navigation/native', () => ({
  usePreventRemove: jest.fn(),
  useRoute: () => ({ name: 'B', params: { planId: 'w1' } }),
  useNavigation: () => ({ goBack: () => undefined, addListener: () => () => undefined }),
}));
jest.setTimeout(120_000); // the engine is built once, by the first case

type Phone = { width: number; height: number; fontScale: number };
let client: QueryClient;
let top = 47;
let bottom = 34;
/** The window as the app's own parts read it. A spy on a hook of `RN` stays in this file: `import *` is a copy of the library here. */
const turnTo = (window: Phone & { scale?: number }) => RN.Dimensions.set({ window: { scale: 3, ...window }, screen: { scale: 3, ...window } });
const window0 = RN.Dimensions.get('window');
const open = async (phone: Phone) => {
  turnTo(phone);
  const page = await render(
    <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
      <QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return page;
};
type Drawn = Awaited<ReturnType<typeof open>>;
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
const flat = (part: Part) => (RN.StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
/** What the helper does not know, as what it is on a phone: the start is the left, an edge is room, the italic is no wider than the upright. */
const known = (part: Part): Part => {
  const { marginStart, borderLeftWidth = 0, ...style } = flat(part);
  if (/_Italic$/.test(style.fontFamily ?? '')) style.fontFamily = style.fontFamily.replace('_Italic', '');
  if (marginStart !== undefined) style.marginLeft = marginStart;
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
};
const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const [end, wide] = [(p: Placed) => p.y + p.height, (p: Placed) => p.x + p.width];
/** The part with this name, placed in a window of this size. */
const laid = (v: Drawn, id: string, phone: Phone) => {
  let page = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, id)) as unknown as Part;
  while (page.props.testID !== id) page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, id))!;
  const all = onPhone([known(page)], phone);
  return { all, at: (one: string | RegExp) => all.filter((p) => (typeof one === 'string' ? p.part.props.testID === one : one.test(String(p.part.props.testID)))), said: (text: string) => all.find((p) => p.part.type === 'Text' && words(p.part) === text)! };
};
/** Two parts that share some of the page. */
const over = (a: Placed, b: Placed) => Math.min(wide(a), wide(b)) - Math.max(a.x, b.x) > 0.5 && Math.min(end(a), end(b)) - Math.max(a.y, b.y) > 0.5;
/** The words that leave the page or its margin; a sign has no words, its button is looked at by itself. */
const cut = (all: Placed[], width: number) => all.filter((p) => p.part.type === 'Text' && p.width > 0 && /[^\ue000-\uf8ff]/.test(words(p.part)) && (p.x < 0 || wide(p) > width - 23.5)).map((p) => words(p.part));
/** No word of this text is broken by its letters: each word, set by the phone on its own, has room in the box. A hyphen may end a line. */
const whole = (p: Placed, phone: Phone) => {
  const alone = words(p.part).split(/ |(?<=-)/).map((word): Part => ({ ...p.part, children: [word] }));
  const line: Part = { type: 'View', props: { style: { flexDirection: 'row', width: 9_000 } }, children: alone };
  return onPhone([line], phone).filter((one) => alone.includes(one.part)).every((one) => one.width <= p.width + 0.5);
};

beforeEach(() => { [top, bottom] = [47, 34]; client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }); });
afterEach(async () => { await act(async () => { authEvents.emit('logout'); }); client.clear(); turnTo(window0); jest.restoreAllMocks(); });

const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale] as const));
describe.each(SIZES)('%d wide, text times %d', (width, fontScale) => {
  const phone = { width, height: 844, fontScale };
  it('the six dots and the arrows stand beside the names, take a thumb each, and nothing is cut', async () => {
    const v = await open(phone);
    const look = (parts: RegExp, many: number, arrows = false) => {
      const { all, at, said } = laid(v, 'builder-page', phone);
      const signs = at(parts);
      expect([signs.length, signs.filter((p) => p.width < 43.5 || p.height < 43.5 || p.x < 0 || wide(p) > width)]).toEqual([many, []]);
      // The row runs on under the dots, its words end before them.
      const written = all.filter((p) => p.part.type === 'Text' && /[^\ue000-\uf8ff]/.test(words(p.part)));
      expect(signs.flatMap((a, i) => [...signs.slice(i + 1), ...written, ...(arrows ? at(/^row-\d-header$/) : [])].filter((b) => over(a, b)))).toEqual([]);
      expect(cut(all.filter((p) => p.x > 16), width)).toEqual([]);
      const names = [...[0, 1].map((i) => at(`row-${i}-name`)[0]), said('Pull Up + Push Up')];
      expect(names.filter((n) => !whole(n, phone)).map((n) => words(n.part))).toEqual([]);
      return { names, signs, at };
    };
    const dots = look(/^dots-/, 3);
    // Beside the first line of the name, as drawn.
    dots.signs.forEach((d, i) => expect(Math.abs(d.y + d.height / 2 - (dots.names[i].y + 12 * fontScale))).toBeLessThan(12 * fontScale));
    // A tap anywhere from margin to margin opens the exercise, also beside its last line, under the dots.
    const open_ = dots.at(/^row-\d-header$/);
    expect(open_.map((r) => [r.x, wide(r)].map(Math.round))).toEqual(Array(4).fill([24, width - 24]));
    for (const i of [0, 1]) expect(Math.abs(end(open_[i]) - end(dots.at(/^block-/)[i]))).toBeLessThan(1);
    const [count, reorder] = [laid(v, 'builder-page', phone).all.find((p) => /^4 exercises/i.test(words(p.part)) && p.part.type === 'Text')!, dots.at('builder-reorder')[0]];
    // The count turns beside the word, and never inside its longest one, "exercises" in capitals.
    expect([over(count, reorder), reorder.height >= 43.5, reorder.width >= 43.5, count.width >= 80 * fontScale]).toEqual([false, true, true, true]);
    await press(v.getByTestId('builder-reorder'));
    look(/^move-(up|down)-/, 10, true);
  });
  it('the page that links: the check, the letter and the name beside each other, the panel under the rows, nothing cut', async () => {
    const v = await open(phone);
    await press(v.getByLabelText('Workout actions'));
    await press(v.getByTestId('menu-link'));
    for (const i of [2, 3]) await press(within(v.getByTestId('superset-page')).getAllByRole('checkbox')[i]);
    const { all, at, said } = laid(v, 'superset-page', phone);
    const rows = at(/^link-\d$/);
    expect([rows.length, rows.filter((r) => r.height < 44 || r.x < 23.5 || wide(r) > width - 23.5), cut(all, width)]).toEqual([4, [], []]);
    expect(rows.map((_, i) => [at(`link-${i}-check`)[0], at(`link-${i}-name`)[0]]).filter(([check, name]) => wide(check) > name.x || over(check, name) || !whole(name, phone))).toEqual([]);
    expect([at('superset-sees')[0].y >= end(rows[3]), whole(said('Pull Up + Push Up'), phone)]).toEqual([true, true]);
  });
});

it('as drawn at 390 by 844: the dots stand over the place of the chevron, the checks and the letters on their lines', async () => {
  const phone = { width: 390, height: 844, fontScale: 1 };
  const v = await open(phone);
  const { at, all } = laid(v, 'builder-page', phone);
  // The middle of the six dots, each two points wide; the room for the thumb ends with the text.
  const ink = (dots: Placed) => { const six = new Set((dots.part.children as Part[]).flatMap((three) => three.children as Part[])); const them = all.filter((p) => six.has(p.part)); return [them.length, Math.round((Math.min(...them.map((p) => p.x)) + Math.max(...them.map(wide))) / 2), Math.round(wide(dots))]; };
  expect(at(/^dots-/).map(ink)).toEqual([[6, 354, 366], [6, 354, 366], [6, 354, 366]]);
  const [count, reorder] = [all.find((p) => p.part.type === 'Text' && /^4 exercises/i.test(words(p.part)))!, at('builder-reorder')[0]];
  expect([Math.round(wide(reorder)), Math.abs(count.y + count.height / 2 - reorder.y - reorder.height / 2) < 1]).toEqual([366, true]);
  await press(v.getByLabelText('Workout actions'));
  await press(v.getByTestId('menu-link'));
  const link = laid(v, 'superset-page', phone);
  const [check, name] = [link.at('link-0-check')[0], link.at('link-0-name')[0]];
  expect([Math.round(check.x), Math.round(check.width), Math.round(name.x)]).toEqual([24, 26, 106]);
});

it.each([[390, 844, 47, 34], [375, 667, 20, 0], [360, 640, 24, 0]].flatMap((size) => [1, 1.3].map((scale) => [...size, scale])))('%d by %d (%d, %d), text times %d: the button of the page that links and how many are ticked are in sight without a scroll', async (width, height, up, down, fontScale) => {
  [top, bottom] = [up, down];
  const phone = { width, height, fontScale };
  const v = await open(phone);
  await press(v.getByLabelText('Workout actions'));
  await press(v.getByTestId('menu-link'));
  for (const i of [0, 1, 2, 3]) await press(within(v.getByTestId('superset-page')).getAllByRole('checkbox')[i]);
  const { at, said } = laid(v, 'superset-page', phone);
  const [button, head] = [at('superset-done')[0], said('4 selected')];
  expect([button.height >= 44, end(button) <= height - down, head.y >= up, end(head) < height / 3]).toEqual([true, true, true, true]);
});
