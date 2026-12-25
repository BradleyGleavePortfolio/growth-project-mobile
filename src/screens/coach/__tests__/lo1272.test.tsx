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
/** `refuse`: what a save is answered with (-1: nothing comes back). `after`: what a save waits for. `changed`: what the saves changed of the rows that were there. */
const mockWorld = { rows: [] as Row[], states: [] as Row[][], ids: 0, refuse: 0, after: undefined as Promise<void> | undefined, undoAfter: undefined as Promise<void> | undefined, sent: [] as Op[][], changed: new Set<string>(), undone: [] as number[], reduce: false };
const mockPosts: unknown[] = [];
const mockPuts: [string, any][] = [];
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
        if (op === 'reorder' && row_ids) { rows = [...row_ids.map((id) => known.get(id) as Row), ...rows.filter((r) => !row_ids.includes(r.id))]; rows.forEach((r, i) => { r.order = i + 1; }); }
      }
      rows = [...rows].sort((a, b) => Number(a.order) - Number(b.order));
      return { data: mockKeep(rows) };
    },
    post: async (url: string, body: { to_revision_index: number }) => {
      if (!/undo/.test(url)) { mockPosts.push([url, body]); return { data: { id: 'p2', ...body, exercises: [] } }; }
      await mockWorld.undoAfter;
      mockWorld.undone.push(body.to_revision_index);
      const { saved_at: _none, ...head } = mockKeep(mockWorld.states[body.to_revision_index]);
      return { data: head };
    },
    put: async (url: string, body: unknown) => { mockPuts.push([url, body]); return { data: [] }; },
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
  Object.assign(mockWorld, { ids: 0, refuse: 0, after: undefined, undoAfter: undefined, sent: [], changed: new Set(), undone: [], reduce: false });
  holds(SQUAT, BENCH, RDL, PULL, PUSH);
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});


const linkIn = async (v: Drawn, ...names: string[]) => {
  await press(v.getByLabelText('Workout actions')); await wait(100); await press(v.getByTestId('menu-link')); await wait(600);
  for (const name of names) await press(within(v.getByTestId('superset-page')).getAllByRole('checkbox').find((t) => (t.props.accessibilityLabel as string).split(', ').includes(name))!);
};
const FIVE_ = 'A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up';

describe('findings', () => {
  it.each([150, 500])('F1: held near the lower edge for %d ms and let go, the finger never moved: nothing changes place', async (ms) => {
    const v = await open();
    await layOut(v, undefined, 460); // the dots of the fourth stand 34 over the lower edge
    const f = finger(v, PULL);
    await f.hold(500);
    // The fourth begins at 400, its dots are at 426 of 460.
    await wait(ms);
    await f.up();
    await wait(400);
    const after = page(v);
    await saved();
    expect([after, mockWorld.sent.length]).toEqual([FIVE_, 0]);
  });
  it('F2: the two that were linked are brought into sight, as exercises that were added are', async () => {
    const v = await open();
    await layOut(v, undefined, 400); // the last two begin at 400 and 500 of the page
    await linkIn(v, PULL, PUSH);
    scrolled.mockClear();
    await press(v.getByTestId('superset-done'));
    await wait(1_500);
    expect(page(v)).toMatch(/D Pull Up \+ Push Up$/);
    expect(scrolled.mock.calls.length).toBeGreaterThan(0);
  });
  it('F3: a block that settles keeps its ground until it stands: its words are not drawn over those of another', async () => {
    const v = await open();
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(145);
    expect(flat(blocks(v)[0]).backgroundColor).toBeTruthy();
    await f.up();
    await wait(50);
    const it_ = blocks(v).find((b) => within(b).queryByText('Back Squat'))!;
    expect([Math.abs(slid(it_)) > 5, !!flat(it_).backgroundColor]).toEqual([true, true]);
  });
});

describe('attacks that must hold', () => {
  it('Reorder on and off, then a drag', async () => {
    const v = await open();
    for (let i = 0; i < 2; i += 1) { await press(word(v)); await press(word(v)); }
    await layOut(v);
    await draw(v, PUSH, -400);
    expect(page(v)).toMatch(/^A Push Up \| B Back Squat/);
    await saved();
    expect(mockWorld.sent.length).toBe(1);
  });
  it('a second drag, and Undo in the same moment: only the second comes back; Undo again brings back the first', async () => {
    const v = await open();
    await draw(v, PUSH, -400);
    await saved();
    const f = finger(v, SQUAT);
    await layOut(v);
    await f.hold(); await f.by(110); await f.up();
    await press(v.getByLabelText('Undo last change'));
    await wait(3_000);
    expect(page(v)).toBe('A Push Up | B Back Squat | C Barbell Bench Press | D Romanian Deadlift | E Pull Up');
    await undo(v);
    expect([page(v), kept()]).toEqual([FIVE_, FIVE_.replace(/(^|\| )[A-E] /g, '$1')]);
  });
  it('a second drag is held while the save of the first is answered: both stand', async () => {
    const v = await open();
    let answer: () => void = () => undefined;
    mockWorld.after = new Promise((done) => { answer = done; });
    await draw(v, PUSH, -400);
    await wait(1_000); // on its way
    await layOut(v);
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(60);
    await act(async () => { answer(); });
    await wait(1_000);
    expect(slid(blocks(v)[1])).toBe(60); // still under the finger
    await f.by(60);
    await f.up();
    mockWorld.after = undefined;
    await wait(6_000);
    const now = 'Push Up | Barbell Bench Press | Back Squat | Romanian Deadlift | Pull Up';
    expect([page(v).replace(/(^|\| )[A-E] /g, '$1'), kept()]).toEqual([now, now]);
  });
  it('a drag and Back at once: the order is saved all the same', async () => {
    const v = await open();
    const f = finger(v, PUSH);
    await f.hold(); await f.by(-400); await f.up();
    await act(async () => { nav.goBack(); });
    await wait(3_000);
    expect([nav.getCurrentRoute()?.name, kept()]).toEqual(['Program', 'Push Up | Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up']);
  });
  it('the page goes in the middle of a drag: no timer goes on, nothing is saved', async () => {
    const v = await open();
    await layOut(v, undefined, 460);
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(320);
    await act(async () => { nav.goBack(); });
    await wait(800);
    scrolled.mockClear();
    await wait(3_000);
    expect([scrolled.mock.calls.length, mockWorld.sent.length]).toEqual([0, 0]);
  });
  it('a new exercise linked before its first save: one save, one step for the undo', async () => {
    const v = await open();
    await addExercises(v, 'seed:legs-002');
    await linkIn(v, SQUAT, 'Front Squat');
    const before = mockWorld.sent.length;
    await press(v.getByTestId('superset-done'));
    await wait(6_000);
    expect(kept()).toBe('Back Squat + Front Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up');
    const steps = mockWorld.sent.length - before;
    await undo(v);
    expect([steps, kept(), page(v)]).toEqual([1, before ? 'Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up | Front Squat' : FIVE_.replace(/(^|\| )[A-E] /g, '$1'), expect.any(String)]);
  });
  it('a link and "Save changes" at once: the whole of it is in what is sent', async () => {
    const v = await open();
    await linkIn(v, BENCH, PUSH);
    await press(v.getByTestId('superset-done'));
    await wait(600);
    mockPuts.length = 0;
    await press(v.getByTestId('builder-save'));
    await wait(4_000);
    const rows = mockPuts[0]?.[1]?.rows;
    expect(rows.map((r: Row) => [nameOf(r.exercise_external_id), !!r.superset_group_id])).toEqual([[SQUAT, false], [BENCH, true], [PUSH, true], [RDL, false], [PULL, false]]);
  });
  it('a new workout: drawn and linked before it is made, and "Create plan" sends both', async () => {
    const v = await open({ planId: undefined });
    await addExercises(v, SEEDS[SQUAT], SEEDS[BENCH], SEEDS[RDL]);
    await wait(300);
    await layOut(v);
    await draw(v, RDL, -200);
    expect(page(v)).toBe('A Romanian Deadlift | B Back Squat | C Barbell Bench Press');
    await linkIn(v, BENCH, RDL);
    await press(v.getByTestId('superset-done'));
    await wait(800);
    expect(page(v)).toBe('A Romanian Deadlift + Barbell Bench Press | B Back Squat');
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Day'); });
    mockPuts.length = 0;
    await press(v.getByTestId('builder-save'));
    await wait(4_000);
    const rows = mockPuts[0]?.[1]?.rows;
    expect(rows.map((r: Row) => [nameOf(r.exercise_external_id), !!r.superset_group_id])).toEqual([[RDL, true], [BENCH, true], [SQUAT, false]]);
  });
  it('a superset drawn over another exercise and back: whole, and nothing is saved', async () => {
    holds(SQUAT, `${PULL} + ${PUSH}`, BENCH);
    const v = await open();
    await layOut(v, [100, 300, 100]);
    const f = finger(v, 'Pull Up + Push Up');
    await f.hold(); await f.by(120); await wait(300); await f.by(-240); await wait(300); await f.by(125); await f.up();
    await saved();
    expect([page(v), mockWorld.sent.length]).toEqual(['A Back Squat | B Pull Up + Push Up | C Barbell Bench Press', 0]);
  });
  it('F5: two supersets that hold the same id, with another exercise between them, stay two when that one is drawn away', async () => {
    holds(`${SQUAT} + ${BENCH}`, RDL, `${PULL} + ${PUSH}`);
    mockWorld.rows.forEach((r) => { if (r.superset_group_id) r.superset_group_id = 'A'; });
    const v = await open();
    await draw(v, RDL, 100);
    expect(page(v)).toBe('A Back Squat + Barbell Bench Press | B Pull Up + Push Up | C Romanian Deadlift');
  });
});
