/**
 * BUILDER-ORDER-M: exercises are drawn to their place by six dots, "Reorder" does the same with arrows, and two or more are
 * linked as a superset (K3 C_day, C_superset). The real page in the real stack; the finger comes through the gesture library's own
 * event path; a small server that, as the real one, gives every row a new id with every save and keeps every state for the undo.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, BackHandler, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import OfflineBanner from '../../../components/OfflineBanner';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { freshPhone } from '../../../testSupport/phoneWindows';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.mock('../../../components/coach/workout-builder/useBlockDrag', () => jest.requireActual('../../../components/coach/workout-builder/useBlockDrag.lo2'));
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
const { addExercises, closeRow, openRow, rowsOf } = builderRows({ act, fireEvent, within });

type Row = Record<string, unknown> & { id: string; exercise_external_id: string; superset_group_id: string | null; sets: number };
type Op = { op: string; row_id?: string; row_ids?: string[]; payload?: Row };
const SEEDS = { 'Back Squat': 'seed:legs-001', 'Barbell Bench Press': 'seed:push-001', 'Romanian Deadlift': 'seed:legs-003', 'Pull Up': 'seed:pull-001', 'Push Up': 'seed:push-003', Plank: 'seed:core-001', 'Front Squat': 'seed:legs-002', 'Leg Press': 'seed:legs-004' };
type Name = keyof typeof SEEDS;
const [SQUAT, BENCH, RDL, PULL, PUSH] = Object.keys(SEEDS) as Name[];
/** `refuse`: what a save is answered with (-1: nothing comes back). `after`: what a save waits for. `changed`: what the saves changed of the rows that were there. */
const mockWorld = { rows: [] as Row[], states: [] as Row[][], ids: 0, refuse: 0, after: undefined as Promise<void> | undefined, undoAfter: undefined as Promise<void> | undefined, sent: [] as Op[][], changed: new Set<string>(), undone: [] as number[], reduce: false };
const mockCopy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const mockFreshId = () => { mockWorld.ids += 1; return `a0000000-0000-4000-8000-${String(mockWorld.ids).padStart(12, '0')}`; };
const mockTok = () => (0xabc000 + mockWorld.states.length).toString(16).padStart(16, '0');
/** The server's word after a save: every row has a new id and its place, and the state before stays for the undo. */
const mockKeep = (rows: Row[]) => {
  mockWorld.rows = rows.map((r, i) => ({ ...r, id: mockFreshId(), order: i + 1 }));
  mockWorld.states.push(mockCopy(mockWorld.rows));
  return { head_revision_index: mockWorld.states.length - 1, lock_token: mockTok(), saved_at: '2026-12-25T00:00:00.000Z' };
};
jest.mock('../../../services/api', () => {
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  return { __esModule: true, default: {
    get: async (url: string) => (url.endsWith('/revisions') ? { data: { revisions: [] } }
      : { data: mockCopy({ id: 'p1', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: null, week_index: null, day_index: null, exercises: mockWorld.rows }) }),
    patch: async (url: string, body: { lock_token: string; ops: Op[] }) => {
      await mockWorld.after;
      if (!url.endsWith('/autosave')) return { data: { id: 'p1' } };
      if (mockWorld.refuse) return fail(Math.max(0, mockWorld.refuse), { code: 'x' });
      if (body.lock_token !== mockTok()) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.states.length - 1, lock_token: mockTok() });
      const known = new Map(mockWorld.rows.map((r) => [r.id, { ...r }]));
      if (body.ops.some((o) => [o.row_id, ...(o.row_ids ?? [])].some((id) => id && !known.has(id)))) return fail(400, { code: 'unknown_row' });
      mockWorld.sent.push(mockCopy(body.ops));
      let rows = [...known.values()];
      for (const { op, row_id, row_ids, payload } of body.ops) {
        if (op === 'upsert_exercise' && row_id) {
          const row = known.get(row_id) as Row;
          for (const [part, now] of Object.entries(payload as Row)) if (now !== row[part]) mockWorld.changed.add(part);
          Object.assign(row, payload);
        }
        if (op === 'upsert_exercise' && !row_id) rows.push({ ...(payload as Row), id: mockFreshId() });
        if (op === 'remove_exercise') rows = rows.filter((r) => r.id !== row_id);
        if (op === 'reorder' && row_ids) rows = [...row_ids.map((id) => known.get(id) as Row), ...rows.filter((r) => !row_ids.includes(r.id))];
      }
      return { data: mockKeep(rows) };
    },
    post: async (_url: string, body: { to_revision_index: number }) => {
      await mockWorld.undoAfter;
      mockWorld.undone.push(body.to_revision_index);
      const { saved_at: _none, ...head } = mockKeep(mockWorld.states[body.to_revision_index]);
      return { data: head };
    },
    put: async () => ({ data: [] }),
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: async (id: string) => ({ data: { id, name: jest.requireActual('../../../utils/workout/exerciseSearch').exerciseById(id)?.name } }) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => null } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => mockWorld.reduce }));

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type Drawn = Awaited<ReturnType<typeof render>>;
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
const wordsOf = (part: unknown): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : ((part as Node).children ?? []).map(wordsOf).join(''));

type Pages = Record<'Program' | 'CoachWorkoutBuilder', object | undefined>;
const Stack = createNativeStackNavigator<Pages>();
const nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
let scrolled: jest.SpyInstance;
let told: jest.SpyInstance;
const WINDOW = { width: 390, height: 844, scale: 3, fontScale: 1 };

const rowOf = (name: Name, more: Partial<Row> = {}): Row => ({
  id: mockFreshId(), workout_plan_id: 'p1', exercise_external_id: SEEDS[name], sets: 3, reps_or_duration_seconds: 8, unit: 'reps', rest_seconds: 90, weight_lbs: null, superset_group_id: null, notes: null, ...more,
});
/** What the server holds: "+" joins the exercises of a superset. */
const holds = (...blocks: string[]) => {
  mockWorld.rows = blocks.flatMap((block, b) => block.split(' + ').map((name, _i, all) => rowOf(name as Name, { superset_group_id: all.length > 1 ? `g${b}` : null }))).map((r, i) => ({ ...r, order: i + 1 }));
  mockWorld.states = [mockCopy(mockWorld.rows)];
};
async function open(params: object = {}): Promise<Drawn> {
  client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <OfflineBanner />
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Program' }, { name: 'CoachWorkoutBuilder', params: { planId: 'p1', ...params } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Program">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(600);
  await layOut(v);
  return v;
}

const blocks = (v: Drawn) => v.queryAllByTestId(/^block-/);
const dots = (v: Drawn) => v.queryAllByTestId(/^dots-/);
/** The page as a coach reads it: "A Back Squat | B Pull Up + Push Up". */
const page = (v: Drawn) => blocks(v).map((block) => {
  const said = within(block).queryAllByTestId(/^row-\d+-header$/).map((r) => (r.props.accessibilityLabel as string).split(', '));
  return `${said[0][0]} ${said.map(([, name]) => name).join(' + ')}`;
}).join(' | ');
/** The same of what the server holds. */
const nameOf = (id: string) => Object.entries(SEEDS).find(([, seed]) => seed === id)?.[0];
const kept = () => mockWorld.rows.reduce((all, r, i) => all + (i === 0 ? '' : r.superset_group_id && r.superset_group_id === mockWorld.rows[i - 1].superset_group_id ? ' + ' : ' | ') + nameOf(r.exercise_external_id), '');
const slid = (part: unknown) => { const t = flat(part).transform as { translateY?: number }[] | undefined; return Math.round(t?.find((one) => one.translateY !== undefined)?.translateY ?? 0); };
const offsets = (v: Drawn) => blocks(v).map(slid);
/** The phone says how high the blocks are, and the page: 100 from the top of the page to the list. */
const heightsOf = new Map<string, number>();
async function layOut(v: Drawn, heights: number[] = blocks(v).map(() => 100), room = 2_000) {
  const all = heights.reduce((a, h) => a + h, 0);
  const at = (n: unknown, y: number, height: number) => fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 342, height } } });
  await act(async () => {
    await at(v.getByTestId('builder-page'), 0, room);
    await fireEvent(v.getByTestId('builder-page'), 'contentSizeChange', 390, 100 + all + 200);
    await at(v.getByTestId('builder-list'), 100, all);
    let y = 0;
    for (const [i, block] of blocks(v).entries()) { await at(block, y, heights[i]); heightsOf.set(block.props.testID, heights[i]); y += heights[i]; }
  });
}
/** A finger on the dots of a block: what the phone's own gesture tells, step by step. */
function finger(v: Drawn, name: string | number) {
  const handle = typeof name === 'number' ? dots(v)[name] : dots(v).find((d) => (d.props.accessibilityLabel as string) === `Reorder ${name}`)!;
  const { handlerTag } = getByGestureTestId(`drag-${handle.props.testID.slice(5)}`);
  let [state, y] = [State.UNDETERMINED as number, 500];
  const tell = (channel: string, more: object) => act(async () => {
    DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: 350, absoluteY: y, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more });
  });
  const go = async (next: number) => { const oldState = state; state = next; await tell('onGestureHandlerStateChange', { state: next, oldState }); };
  return {
    down: () => go(State.BEGAN),
    hold: async (from = 500) => { y = from; if (state !== State.BEGAN) await go(State.BEGAN); await go(State.ACTIVE); },
    by: async (dy: number) => { y += dy; await tell('onGestureHandlerEvent', { state }); },
    up: () => go(State.END), cancelled: () => go(State.CANCELLED), failed: () => go(State.FAILED),
  };
}
/** Hold, draw in two steps, let go; and the phone has laid the list out again. */
async function draw(v: Drawn, name: string, dy: number) {
  const f = finger(v, name);
  await f.hold();
  await f.by(dy / 2);
  await f.by(dy / 2);
  await f.up();
  await wait(300);
}
const saved = () => wait(3_000);
const undo = async (v: Drawn) => { await press(v.getByLabelText('Undo last change')); await wait(1_500); };
const online = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const word = (v: Drawn) => v.queryByTestId('builder-reorder');
const arrow = (v: Drawn, way: 'up' | 'down', name: string) => v.getByLabelText(`Move ${way} ${name}`);
const isOff = (n: unknown) => !!(n as Node).props.accessibilityState?.disabled;
const says = () => told.mock.calls.map(([words]) => words);

const window0 = Dimensions.get('window');
beforeEach(async () => {
  freshPhone();
  await AsyncStorage.clear();
  await setUserCache({ id: 'coach-1', role: 'coach' } as CurrentUser);
  for (const how of ['warn', 'error'] as const) jest.spyOn(console, how).mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  told = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  told.mockClear(); // the phone's stand-in is a spy already, and keeps what it heard
  scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
  for (const how of ['softImpact', 'mediumImpact'] as const) jest.spyOn(HapticService, how).mockResolvedValue(undefined);
  Dimensions.set({ window: WINDOW, screen: WINDOW });
  Object.assign(mockWorld, { ids: 0, refuse: 0, after: undefined, undoAfter: undefined, sent: [], changed: new Set(), undone: [], reduce: false });
  holds(SQUAT, BENCH, RDL, PULL, PUSH);
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

/** Held and let go, without a move of the finger. */
const heldStill = async (v: Drawn, i: number, ms: number) => {
  const f = finger(v, dots(v)[i].props.accessibilityLabel.slice(8));
  await f.hold();
  await wait(ms);
  await f.up();
  await saved();
};
const EIGHT = [SQUAT, BENCH, RDL, PULL, PUSH, 'Front Squat', 'Leg Press', 'Plank'];
/** The page as a phone shows it: eight exercises of 100 each, 560 of the page in sight. The dots of the fifth stand at 526, those of the third at 326. */
const long = async () => { holds(...EIGHT); const v = await open(); await layOut(v, undefined, 560); return v; };

jest.setTimeout(120_000);
const log = (...all: unknown[]) => process.stdout.write(`LOLOG ${JSON.stringify(all)}\n`);
const NAMES = Object.keys(SEEDS) as Name[];
const ids = (v: Drawn) => blocks(v).map((b) => b.props.testID as string);
const ys = () => scrolled.mock.calls.map(([to]) => to.y as number);
const scrollTo = (v: Drawn, y: number) => act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 1_900 }, layoutMeasurement: { width: 390, height: 620 } } }); });
/** Twenty exercises of 80 each, 620 of the page in sight: 1,900 in all, so it ends at 1,280. */
const twenty = async (y = 0) => {
  holds(...Array.from({ length: 20 }, (_, i) => NAMES[i % 8]));
  const v = await open(); await layOut(v, blocks(v).map(() => 80), 620);
  if (y) await scrollTo(v, y);
  scrolled.mockClear();
  return v;
};
const until = async (y: number, step?: (n: number) => Promise<void>) => { let ms = 0; while (ys().slice(-1)[0] !== y && ms < 15_000) { await step?.(ms / 50); await wait(50); ms += 50; } return ms; };

describe('the thumb keeps near the same spot', () => {
  it.each([['lower', 4, 0], ['upper', 3, 400]])('trembles within 7 points for two seconds near the %s edge', async (_what, i, y) => {
    const v = await long(); if (y) await scrollTo(v, y as number);
    const before = ids(v); scrolled.mockClear();
    const f = finger(v, i as number); await f.hold();
    for (let k = 0; k < 5; k += 1) for (const d of [4, -8, 11, -14, 7]) { await f.by(d); await wait(80); }
    await f.up(); await saved();
    expect([ys().length, ids(v), mockWorld.sent.length]).toEqual([0, before, 0]);
  });
  it('goes 12 points away from the edge, still inside its zone, and rests', async () => {
    const v = await long(); const before = ids(v);
    const f = finger(v, 4); await f.hold(); await f.by(-12); await wait(1_500); await f.up(); await saved();
    expect([ys().length, ids(v), mockWorld.sent.length]).toEqual([0, before, 0]);
  });
  it('goes away by 40, comes back to where it was and rests: nothing; 10 more: the list runs', async () => {
    const v = await long();
    const f = finger(v, 4); await f.hold(); await f.by(-40); await wait(200); await f.by(40); await wait(800);
    const rest = ys().length; await f.by(10); await wait(300);
    expect([rest, ys().length > 5]).toEqual([0, true]);
    await f.up();
  });
  it('rolls 9 over for a tenth of a second and back: the list stands again', async () => {
    const v = await long(); const before = ids(v);
    const f = finger(v, 4); await f.hold(); await f.by(9); await wait(100); await f.by(-9); await wait(50);
    const n = ys().length; await wait(1_500);
    expect(ys().length).toBe(n);
    await f.up(); await saved();
    log('rolled 9 and back', n, ys(), JSON.stringify(ids(v)) === JSON.stringify(before), mockWorld.sent.length);
  });
});
describe('twenty exercises in one go', () => {
  it.each([
    ['the first, from the middle of the page to the lower edge', 0, 0, [470], 1_280],
    ['the last in sight, lifted 14 from the lower edge, by 8', 6, 0, [8], 1_280],
    ['the same, back by 30 and again by 38', 6, 0, [-30, 38], 1_280],
    ['the last, from the middle to the upper edge', 19, 1_280, [-340], 0],
    ['the first in sight, lifted 46 from the upper edge, by 30', 15, 1_280, [-30], 0],
  ])('%s', async (what, i, y, steps, end) => {
    const v = await twenty(y); const one = ids(v)[i];
    const f = finger(v, i); await f.hold();
    for (const d of steps) { await f.by(d); await wait(50); }
    const ms = await until(end);
    log(what, ms, 'ms', ys().length, 'steps');
    expect(ms).toBeLessThan(5_000);
    await f.up(); await wait(300);
    const at = ids(v).indexOf(one); log(what, 'lands at', at);
    expect(end ? at >= 17 : at <= 2).toBe(true);
    await wait(3_000); expect(mockWorld.sent.length).toBe(1);
  });
  it('the thumb trembles by 3 while the list runs, just over the 8 points', async () => {
    const v = await twenty(); const f = finger(v, 6); await f.hold(); await f.by(10);
    const ms = await until(1_280, async (n) => { await f.by(n % 2 ? 3 : -3); });
    log('trembles over the line', ms, 'ms'); expect(ms).toBeLessThan(9_000); await f.up();
  });
});
describe('a new superset, a tap', () => {
  const openLink = async (v: Drawn) => { await press(v.getByLabelText('Workout actions')); await wait(100); await press(v.getByTestId('menu-link')); await wait(600); };
  const link = async (v: Drawn, ...at: number[]) => { await openLink(v); for (const i of at) await press(within(v.getByTestId('superset-page')).getAllByRole('checkbox')[i]); await press(v.getByTestId('superset-done')); await wait(600); };
  it('over what is in sight: brought there once, also after the save, a drag and a page opened and closed; taken apart: nothing moves', async () => {
    const v = await twenty(1_280);
    await link(v, 0, 1); await wait(3_000);
    expect(ys()).toEqual([52]);
    await layOut(v, [160, ...Array(18).fill(80)], 620); scrolled.mockClear();
    const f = finger(v, 3); await f.hold(); await f.by(-90); await f.up(); await saved();
    await openRow(v, 0); await wait(500); await closeRow(v); await wait(1_000);
    expect(ys()).toEqual([]);
    await scrollTo(v, 1_280);
    await openLink(v); const boxes = within(v.getByTestId('superset-page')).getAllByRole('checkbox');
    const two = boxes.filter((b) => /superset/i.test(b.props.accessibilityLabel) || (b.props.accessibilityLabel as string).startsWith('A, '));
    log('ticks of A', two.map((b) => b.props.accessibilityLabel));
    for (const b of two.slice(0, 2)) await press(b);
    log('button', wordsOf(v.getByTestId('superset-done')));
    await press(v.getByTestId('superset-done')); await wait(3_000);
    expect([ys(), blocks(v).length]).toEqual([[], 20]);
  });
  it('the page is left right after the link: nothing is thrown', async () => {
    const v = await twenty(1_280); await openLink(v);
    for (const i of [0, 1]) await press(within(v.getByTestId('superset-page')).getAllByRole('checkbox')[i]);
    await press(v.getByTestId('superset-done'));
    await act(async () => { nav.goBack(); }); await wait(1_000);
    expect([v.queryByTestId('builder-page'), ys()]).toEqual([null, []]);
  });
  it('a tap on the dots opens nothing, a tap on the row does', async () => {
    const v = await open();
    await press(dots(v)[0]); await wait(300);
    const none = v.queryByTestId('builder-exercise');
    await press(v.getByTestId('row-0-header')); await wait(300);
    expect([none, !!v.queryByTestId('builder-exercise')]).toEqual([null, true]);
  });
});
