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
const mockRows = Array.from({ length: 7 }, (_, i) => mockRow('seed:legs-001', i + 1, null, { weight_lbs: 185, notes: i < 2 ? 'Pause one second at the bottom.' : null }));
const mockNames: Record<string, string> = { 'seed:legs-001': 'Back Squat', long: 'Single-arm Dumbbell Overhead Triceps Extension', 'seed:pull-001': 'Pull Up', 'seed:push-003': 'Push Up' };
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


it('where the dots stand at rest', async () => {
  const seen: unknown[] = [];
  for (const [width, height, up, down] of [[390, 844, 47, 34], [430, 932, 59, 34], [375, 667, 20, 0], [360, 640, 24, 0]]) {
    [top, bottom] = [up, down];
    const room = height - 60 - down; // the tab bar of a coach stands under the page
    const phone = { width, height: room, fontScale: 1 };
    const v = await open(phone);
    const { at } = laid(v, 'builder-screen', phone);
    const page = at('builder-page')[0];
    seen.push([width, Math.round(page.y), Math.round(page.height), at(/^dots-/).map((d) => Math.round(end(page) - d.y - 22)).join(' ')]);
    await v.unmount();
  }
  expect(seen).toEqual([]);
});
