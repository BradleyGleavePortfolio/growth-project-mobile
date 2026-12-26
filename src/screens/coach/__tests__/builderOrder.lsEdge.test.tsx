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

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
const { addExercises, closeRow, openRow, rowsOf } = builderRows({ act, fireEvent, within });

type Row = Record<string, unknown> & { id: string; exercise_external_id: string; superset_group_id: string | null; sets: number };
type Op = { op: string; row_id?: string; row_ids?: string[]; payload?: Row };
const SEEDS = { 'Back Squat': 'seed:legs-001', 'Barbell Bench Press': 'seed:push-001', 'Romanian Deadlift': 'seed:legs-003', 'Pull Up': 'seed:pull-001', 'Push Up': 'seed:push-003', Plank: 'seed:core-001', 'Front Squat': 'seed:legs-002', 'Leg Press': 'seed:legs-004' };
type Name = keyof typeof SEEDS;
const [SQUAT, BENCH, RDL, PULL, PUSH] = Object.keys(SEEDS) as Name[];
/** `refuse`: what a save is answered with (-1: nothing comes back). `after`: what a save waits for. `changed`: what the saves changed of the rows that were there. `late`: how long an answer is on its way. */
const mockWorld = { rows: [] as Row[], states: [] as Row[][], ids: 0, refuse: 0, after: undefined as Promise<void> | undefined, undoAfter: undefined as Promise<void> | undefined, late: undefined as ((what: 'save' | 'read') => Promise<void>) | undefined, sent: [] as Op[][], changed: new Set<string>(), undone: [] as number[], reduce: false };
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
    get: async (url: string) => {
      if (url.endsWith('/revisions')) return { data: { revisions: [] } };
      await mockWorld.late?.('read');
      return { data: mockCopy({ id: 'p1', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: null, week_index: null, day_index: null, exercises: mockWorld.rows }) };
    },
    patch: async (url: string, body: { lock_token: string; ops: Op[] }) => {
      await mockWorld.after;
      await mockWorld.late?.('save');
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
function finger(v: Drawn, name: string) {
  const handle = dots(v).find((d) => (d.props.accessibilityLabel as string) === `Reorder ${name}`)!;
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
  Object.assign(mockWorld, { ids: 0, refuse: 0, after: undefined, undoAfter: undefined, late: undefined, sent: [], changed: new Set(), undone: [], reduce: false });
  holds(SQUAT, BENCH, RDL, PULL, PUSH);
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});


/** Twenty exercises, uneven rows, 560 of the page in sight. */
const HIGH = Array.from({ length: 20 }, (_, i) => [76, 100, 164, 88, 212][i % 5]);
const ALL = 300 + HIGH.reduce((a, h) => a + h, 0);
const ROOM = 560;
const twenty = async () => {
  const names = Object.keys(SEEDS);
  holds(...HIGH.map((_, i) => names[i % 8]));
  const v = await open();
  await layOut(v, HIGH, ROOM);
  scrolled.mockClear();
  return v;
};
const scrollTo_ = (v: Drawn, y: number) => act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: ALL }, layoutMeasurement: { width: 390, height: ROOM } } }); });
/** The page is scrolled until the finger on the dots of this row stands `from` points under the top of what is in sight. */
const bringTo = (v: Drawn, i: number, from: number) => scrollTo_(v, 126 + HIGH.slice(0, i).reduce((a, h) => a + h, 0) - from);
const ids = (v: Drawn) => blocks(v).map((b) => b.props.testID as string);
function fingerAt(v: Drawn, i: number) {
  const { handlerTag } = getByGestureTestId(`drag-${dots(v)[i].props.testID.slice(5)}`);
  let [state, y] = [State.UNDETERMINED as number, 700];
  const tell = (channel: string, more: object) => act(async () => { DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: 350, absoluteY: y, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more }); });
  const go = async (next: number) => { const oldState = state; state = next; await tell('onGestureHandlerStateChange', { state: next, oldState }); };
  return { hold: async () => { await go(State.BEGAN); await go(State.ACTIVE); }, by: async (dy: number) => { y += dy; await tell('onGestureHandlerEvent', { state }); }, up: () => go(State.END) };
}
const steps = () => scrolled.mock.calls.length;
const lastY = () => (steps() ? (scrolled.mock.calls.slice(-1)[0][0] as { y: number }).y : null);

describe('LS round 2: the edge', () => {
  it.each([['lower', 6, 555], ['lower', 6, 505], ['upper', 9, 4], ['upper', 9, 55]])('%s edge, row %i, the finger at %i: still for 1.2 s, then trembling by up to 7: the list is as it was', async (_w, i, from) => {
    const v = await twenty(); await bringTo(v, i, from);
    const before = ids(v);
    const f = fingerAt(v, i);
    await f.hold(); await wait(1_200);
    for (const dy of [5, -9, 11, -14, 7, 6, -6]) { await f.by(dy); await wait(150); }
    await f.up(); await saved();
    expect([ids(v), steps(), mockWorld.sent.length]).toEqual([before, 0, 0]);
  });
  it.each([['down', 0, 126, 430, 19], ['up', 19, 520, -515, 0]])('a list of twenty is crossed in one go, %s', async (_w, i, from, dy, at) => {
    const v = await twenty(); await bringTo(v, i, from);
    const it_ = ids(v)[i];
    const f = fingerAt(v, i);
    await f.hold(); await f.by(dy);
    let ms = 0;
    while (ms < 10_000 && lastY() !== (at ? ALL - ROOM : 0)) { await wait(50); ms += 50; }
    process.stdout.write(`##[error]LS2 crossed ${_w} ${ALL - ROOM} points in ${ms} ms\n`);
    expect(ms).toBeLessThan(5_000);
    await f.up(); await wait(400);
    expect(ids(v).indexOf(it_)).toBe(at);
    await saved();
    expect(mockWorld.sent.length).toBe(1);
  });
  it.each([['lower', 6, 556, 1], ['upper', 9, 4, -1]])('lifted right at the %s edge: eight points toward it and it runs at once; back a little and it stands; again and it runs on', async (_w, i, from, way) => {
    const v = await twenty(); await bringTo(v, i, from);
    const f = fingerAt(v, i);
    await f.hold(); await wait(300);
    expect(steps()).toBe(0);
    await f.by(8 * way); await wait(50);
    expect(steps()).toBeGreaterThanOrEqual(2);
    await f.by(12 * way); await wait(100);
    await f.by(-14 * way);
    const stood = steps(); await wait(300);
    expect(steps()).toBe(stood);
    await f.by(6 * way); await wait(100);
    expect(steps()).toBeGreaterThan(stood + 3);
    await f.up(); await wait(400);
  });
  it.each([['lower', 6, 520, -1], ['upper', 9, 40, 1]])('lifted near the %s edge and drawn away from it, still inside the zone: nothing scrolls', async (_w, i, from, way) => {
    const v = await twenty(); await bringTo(v, i, from);
    const f = fingerAt(v, i);
    await f.hold(); await f.by(12 * way); await wait(400);
    expect(steps()).toBe(0);
    await f.up(); await wait(400);
  });
  it('lifted 40 deep in the zone, drawn far away and back to 3 short of the lift: what the list does; then 11 more', async () => {
    const v = await twenty(); await bringTo(v, 6, 540);
    const f = fingerAt(v, 6);
    await f.hold(); await f.by(-300); await wait(300); await f.by(297); await wait(400);
    const short = steps();
    await f.by(11); await wait(200);
    process.stdout.write(`##[error]LS2 back to 3 short of the lift: ${short} steps; 8 past it: ${steps()} steps\n`);
    expect(steps()).toBeGreaterThan(short + 5);
    await f.up(); await wait(400);
  });
  it('lifted at the edge, it scrolls, and the finger goes back to where it was lifted: the block lands where it is seen, once', async () => {
    const v = await twenty(); await bringTo(v, 6, 540);
    const it_ = ids(v)[6];
    const f = fingerAt(v, 6);
    await f.hold(); await f.by(15); await wait(300); await f.by(-15); await wait(300);
    const seen = offsets(v)[6];
    await f.up(); await wait(400);
    const at = ids(v).indexOf(it_);
    const others = HIGH.filter((_, k) => k !== 6);
    const top = others.slice(0, at).reduce((a, h) => a + h, 0) - HIGH.slice(0, 6).reduce((a, h) => a + h, 0);
    process.stdout.write(`##[error]LS2 seen at ${seen}, landed at ${top}, place ${at}\n`);
    expect(Math.abs(top - seen)).toBeLessThanOrEqual(106);
    await saved(); expect(mockWorld.sent.length).toBe(1);
  });
});

describe('LS round 2: the new superset, the dots, Undo', () => {
  const openLink = async (v: Drawn) => { await press(v.getByLabelText('Workout actions')); await wait(100); await press(v.getByTestId('menu-link')); await wait(600); };
  const ticks = (v: Drawn) => within(v.getByTestId('superset-page')).getAllByRole('checkbox');
  it('the first and the last of twenty are linked from the end of the page: brought to the top, once, and not again with the save', async () => {
    const v = await twenty(); await scrollTo_(v, ALL - ROOM);
    await openLink(v); await press(ticks(v)[0]); await press(ticks(v)[19]);
    scrolled.mockClear();
    await press(v.getByTestId('superset-done')); await wait(4_000);
    process.stdout.write(`##[error]LS2 linked 1 and 20: ${JSON.stringify(scrolled.mock.calls)}\n`);
    expect(scrolled.mock.calls.length).toBe(1);
    expect((scrolled.mock.calls[0][0] as { y: number }).y).toBeLessThanOrEqual(100);
  });
  it('taking apart scrolls nothing; the page left before the list is laid scrolls nothing', async () => {
    const v = await twenty();
    await openLink(v); await press(ticks(v)[0]); await press(ticks(v)[1]); await press(v.getByTestId('superset-done')); await wait(4_000);
    await scrollTo_(v, ALL - ROOM); scrolled.mockClear();
    await openLink(v); await press(ticks(v)[0]); await press(ticks(v)[1]); await press(v.getByTestId('superset-done')); await wait(4_000);
    expect(scrolled.mock.calls).toEqual([]);
    await openLink(v); await press(ticks(v)[0]); await press(ticks(v)[1]); await press(v.getByTestId('superset-done'));
    await v.unmount(); await wait(500);
    expect(scrolled.mock.calls).toEqual([]);
  });
  it('a tap on the six dots opens nothing, a tap on the row beside and under them does', async () => {
    const v = await twenty();
    await press(dots(v)[2]); await wait(400);
    expect(v.queryByTestId('builder-exercise')).toBeNull();
    await press(v.getByTestId('row-2-header')); await wait(400);
    expect(v.queryByTestId('builder-exercise')).not.toBeNull();
  });
  it('Undo during the save: no step is made twice by it, and the save under way is one state', async () => {
    const v = await open();
    await draw(v, PUSH, -400); await saved(); await layOut(v);
    mockWorld.late = () => new Promise((done) => { setTimeout(done, 300); });
    await draw(v, SQUAT, 110); await wait(600);
    await press(v.getByLabelText('Undo last change')); await wait(3_000);
    expect([mockWorld.states.length, mockWorld.undone, !!v.queryByText(/still saving/)]).toEqual([3, [], true]);
  });
  it('the save answers in the middle of a step and the read 1 ms after it, drawn every millisecond as a phone does: Undo works', async () => {
    const v = await open();
    await draw(v, PUSH, -400); await saved(); await layOut(v);
    mockWorld.late = (what) => new Promise((done) => { setTimeout(done, what === 'save' ? 287 : 1); });
    await draw(v, SQUAT, 110);
    await press(v.getByLabelText('Undo last change'));
    for (let i = 0; i < 700; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(1); });
    await wait(2_000);
    expect([page(v), !!v.queryByText(/still saving/)]).toEqual(['A Push Up | B Back Squat | C Barbell Bench Press | D Romanian Deadlift | E Pull Up', false]);
  });
});
