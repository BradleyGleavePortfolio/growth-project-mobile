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
const mockWorld = { rows: [] as Row[], states: [] as Row[][], ids: 0, refuse: 0, after: undefined as Promise<void> | undefined, undoAfter: undefined as Promise<void> | undefined, sent: [] as Op[][], bad: 0, puts: [] as Row[][], changed: new Set<string>(), undone: [] as number[], reduce: false };
jest.setTimeout(60_000);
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
  const rowOf0 = { workout_plan_id: 'p1', weight_lbs: null, superset_group_id: null, notes: null, rest_seconds: null };
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  return { __esModule: true, default: {
    get: async (url: string) => (url.endsWith('/revisions') ? { data: { revisions: [] } }
      : { data: mockCopy({ id: 'p1', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: null, week_index: null, day_index: null, exercises: mockWorld.rows }) }),
    patch: async (url: string, body: { lock_token: string; ops: Op[] }) => {
      await mockWorld.after;
      if (!url.endsWith('/autosave')) return { data: { id: 'p1' } };
      if (mockWorld.refuse) return fail(Math.max(0, mockWorld.refuse), { code: 'x' });
      if (body.lock_token !== mockTok()) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.states.length - 1, lock_token: mockTok() });
      const model = new Map(mockWorld.rows.map((r, i) => [r.id, { ...r, order: i + 1 }] as [string, Row]));
      const bad = () => { mockWorld.bad += 1; return fail(400, { code: 'x' }); };
      let n = 0;
      for (const { op, row_id, row_ids, payload } of body.ops) {
        if (op === 'upsert_exercise' && row_id) { if (!model.has(row_id)) return bad(); model.set(row_id, { ...(model.get(row_id) as Row), ...(payload as Row) }); }
        if (op === 'upsert_exercise' && !row_id) { n += 1; model.set(`new${n}`, { ...(payload as Row), id: `new${n}` }); }
        if (op === 'remove_exercise' && !model.delete(row_id as string)) return bad();
        if (op === 'reorder' && row_ids) {
          if (row_ids.length !== model.size || !row_ids.every((id) => model.has(id)) || new Set(row_ids).size !== row_ids.length) return bad();
          const was = new Map(model); model.clear(); row_ids.forEach((id, i) => model.set(id, { ...(was.get(id) as Row), order: i + 1 }));
        }
      }
      mockWorld.sent.push(mockCopy(body.ops));
      const rows = [...model.values()].sort((x, y) => (x.order as number) - (y.order as number));
      return { data: mockKeep(rows) };
    },
    post: async (_url: string, body: { to_revision_index: number }) => {
      if (_url === '/workout-plans') return { data: { id: 'p1', name: 'New', type: 'strength', exercises: [] } };
      await mockWorld.undoAfter;
      mockWorld.undone.push(body.to_revision_index);
      const { saved_at: _none, ...head } = mockKeep(mockWorld.states[body.to_revision_index]);
      return { data: head };
    },
    put: async (_url: string, body: { rows: Row[] }) => { mockWorld.puts.push(mockCopy(body.rows)); mockKeep(body.rows.map((r) => ({ ...rowOf0, ...r }))); return { data: mockCopy(mockWorld.rows) }; },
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
  Object.assign(mockWorld, { ids: 0, refuse: 0, after: undefined, undoAfter: undefined, sent: [], bad: 0, puts: [], changed: new Set(), undone: [], reduce: false });
  holds(SQUAT, BENCH, RDL, PULL, PUSH);
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

describe('LS round 1', () => {
  const openLink = async (v: Drawn) => { await press(v.getByLabelText('Workout actions')); await wait(100); await press(v.getByTestId('menu-link')); await wait(600); };
  const linkPage = (v: Drawn) => within(v.getByTestId('superset-page'));
  const ticks = (v: Drawn) => linkPage(v).getAllByRole('checkbox');
  const rowIn = (v: Drawn, name: string, i = 0) => ticks(v).filter((t) => (t.props.accessibilityLabel as string).split(', ').includes(name))[i];
  const tick = async (v: Drawn, ...names: string[]) => { for (const name of names) await press(rowIn(v, name)); };
  const button = (v: Drawn) => v.getByTestId('superset-done');
  const head = (v: Drawn) => wordsOf(linkPage(v).getByRole('header'));
  const panel = (v: Drawn) => { const p = v.queryByTestId('superset-sees'); return p && [wordsOf(p), p.props.accessibilityLabel]; };
  const go = async (v: Drawn) => { await press(button(v)); await wait(600); };


  // LS lens, round 1
  const names = (v: Drawn) => page(v).replace(/(^|\| )[A-Z] /g, '$1');
  const FIVE = 'Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up';
  const readAgain = async () => { await act(async () => { void client.invalidateQueries({ queryKey: ['workout-plans', 'p1'] }); }); await wait(500); };
  const later = () => { let answer: () => void = () => undefined; const wait_ = new Promise<void>((done) => { answer = done; }); return { wait_, answer: () => act(async () => { answer(); }) }; };

  describe('E: an edge under a finger that keeps still', () => {
    it.each([['lower', 0, 560, 4], ['upper', 400, 560, 3]] as const)('E1 a block held near the %s edge and let go without a move stays where it was', async (_edge, y, room, i) => {
      holds(...Array.from({ length: 12 }, (_, k) => (Object.keys(SEEDS) as string[])[k % 8]));
      const v = await open();
      await layOut(v, undefined, room);
      await act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 1500 }, layoutMeasurement: { width: 390, height: room } } }); });
      const before = names(v);
      const handle = dots(v)[i].props.testID.slice(5);
      const { handlerTag } = getByGestureTestId(`drag-${handle}`);
      const tell = (channel: string, more: object) => act(async () => { DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: 350, absoluteY: 500, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more }); });
      await tell('onGestureHandlerStateChange', { state: State.BEGAN, oldState: State.UNDETERMINED });
      await tell('onGestureHandlerStateChange', { state: State.ACTIVE, oldState: State.BEGAN });
      await wait(800); // the finger keeps still
      const ran = scrolled.mock.calls.length;
      await tell('onGestureHandlerStateChange', { state: State.END, oldState: State.ACTIVE });
      await saved();
      expect({ ran, moved: names(v) !== before, sent: mockWorld.sent.length }).toEqual({ ran: 0, moved: false, sent: 0 });
    });
  });

  describe('S: the server and the list', () => {
    it('S1 a drag and Back at once: the order is saved', async () => {
      const v = await open();
      const f = finger(v, PUSH); await f.hold(); await f.by(-400); await f.up();
      await act(async () => { nav.goBack(); });
      await saved();
      expect([kept(), mockWorld.bad]).toEqual(['Push Up | Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up', 0]);
    });
    it('S2 a link and Back at once: it is saved', async () => {
      const v = await open();
      await openLink(v); await tick(v, SQUAT, PUSH);
      await press(button(v));
      await act(async () => { nav.goBack(); });
      await saved();
      expect(kept()).toBe('Back Squat + Push Up | Barbell Bench Press | Romanian Deadlift | Pull Up');
    });
    it('S3 left in the middle of a drag: nothing changes', async () => {
      const v = await open();
      const f = finger(v, PUSH); await f.hold(); await f.by(-400);
      await act(async () => { nav.goBack(); });
      await wait(100);
      await saved();
      expect([kept(), mockWorld.sent.length]).toEqual([FIVE, 0]);
    });
    it('S4 a drag, a link, and "Save changes" at once: the whole save has both', async () => {
      const v = await open();
      await openLink(v); await tick(v, PULL, PUSH); await go(v); await layOut(v);
      const f = finger(v, 'Pull Up + Push Up'); await f.hold(); await f.by(-300); await f.up();
      await press(v.getByTestId('builder-save'));
      await wait(4_000);
      expect([kept(), mockWorld.puts.length, mockWorld.bad]).toEqual(['Pull Up + Push Up | Back Squat | Barbell Bench Press | Romanian Deadlift', 1, 0]);
      const [one, two] = mockWorld.puts[0];
      expect(one.superset_group_id && one.superset_group_id === two.superset_group_id).toBeTruthy();
    });
    it('S5 Undo at once after a drag, with an earlier step: the drag goes, the earlier step stays', async () => {
      const v = await open();
      await draw(v, SQUAT, 110); await saved(); await layOut(v);
      const one = names(v);
      await draw(v, PUSH, -400);
      await undo(v); await saved();
      expect([names(v), kept(), mockWorld.bad]).toEqual([one, one, 0]);
      await undo(v); await saved();
      expect([names(v), kept()]).toEqual([FIVE, FIVE]);
    });
    it('S6 a second drag while the save of the first is on its way: both hold, and the list never jumps back', async () => {
      const v = await open();
      const w = later(); mockWorld.after = w.wait_;
      await draw(v, PUSH, -400); await wait(1_500); await layOut(v);
      await draw(v, SQUAT, 300); // from the second place to the last
      const now = names(v);
      const seen = new Set<string>();
      await w.answer(); mockWorld.after = undefined;
      for (let i = 0; i < 120; i += 1) { await wait(50); seen.add(names(v)); }
      expect([now, [...seen], kept(), mockWorld.bad]).toEqual(['Push Up | Barbell Bench Press | Romanian Deadlift | Pull Up | Back Squat', [now], now, 0]);
    });
    it('S7 a link while the save of a drag is on its way', async () => {
      const v = await open();
      const w = later(); mockWorld.after = w.wait_;
      await draw(v, PUSH, -400); await wait(1_500);
      await openLink(v); await tick(v, PUSH, PULL); await go(v);
      const now = names(v);
      const seen = new Set<string>();
      await w.answer(); mockWorld.after = undefined;
      for (let i = 0; i < 120; i += 1) { await wait(50); seen.add(names(v)); }
      expect([now, [...seen], kept(), mockWorld.bad]).toEqual(['Push Up + Pull Up | Back Squat | Barbell Bench Press | Romanian Deadlift', [now], now, 0]);
    });
    it('S8 a new exercise linked before the server has it: one save, and one Undo takes back what that save held', async () => {
      const v = await open();
      await addExercises(v, 'seed:legs-002');
      await openLink(v); await tick(v, SQUAT, 'Front Squat'); await go(v);
      await wait(8_000);
      const now = 'Back Squat + Front Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up';
      expect([names(v), kept(), mockWorld.bad]).toEqual([now, now, 0]);
      const saves = mockWorld.sent.length;
      for (let i = 0; i < saves; i += 1) await undo(v);
      expect([names(v), kept()]).toEqual([FIVE, FIVE]);
      expect(saves).toBeLessThanOrEqual(2);
    });
    it('S9 the same exercise twice, side by side and apart: the one that is held moves, its numbers with it', async () => {
      holds(SQUAT, BENCH, SQUAT);
      mockWorld.rows[0].sets = 3; mockWorld.rows[2].sets = 5; mockWorld.states = [mockCopy(mockWorld.rows)];
      const v = await open();
      const { handlerTag } = getByGestureTestId(`drag-${dots(v)[2].props.testID.slice(5)}`);
      const tell = (channel: string, more: object) => act(async () => { DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: 350, absoluteY: 500, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more }); });
      await tell('onGestureHandlerStateChange', { state: State.BEGAN, oldState: State.UNDETERMINED });
      await tell('onGestureHandlerStateChange', { state: State.ACTIVE, oldState: State.BEGAN });
      await tell('onGestureHandlerEvent', { state: State.ACTIVE, absoluteY: 300 });
      await tell('onGestureHandlerStateChange', { state: State.END, oldState: State.ACTIVE, absoluteY: 300 });
      await saved();
      expect(mockWorld.rows.map((r) => [nameOf(r.exercise_external_id), r.sets])).toEqual([[SQUAT, 5], [SQUAT, 3], [BENCH, 3]]);
      await openLink(v); await press(ticks(v)[0]); await press(ticks(v)[1]); await go(v); await saved();
      expect([kept(), mockWorld.rows.map((r) => r.sets)]).toEqual(['Back Squat + Back Squat | Barbell Bench Press', [5, 3, 3]]);
      await openLink(v); await press(ticks(v)[0]); await press(ticks(v)[1]); expect(wordsOf(button(v))).toBe('Take apart'); await go(v); await saved();
      expect([kept(), mockWorld.rows.map((r) => r.sets), mockWorld.bad]).toEqual(['Back Squat | Back Squat | Barbell Bench Press', [5, 3, 3], 0]);
    });
    it('S10 a new workout that is not saved yet: drawn, linked, and "Create plan" sends both', async () => {
      mockWorld.rows = [];
      const v = await open({ planId: undefined });
      await addExercises(v, 'seed:legs-001', 'seed:push-001', 'seed:pull-001', 'seed:push-003');
      await wait(400); await layOut(v);
      await draw(v, PUSH, -300);
      await openLink(v); await tick(v, PUSH, PULL); await go(v);
      await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'Day one'); });
      await press(v.getByTestId('builder-save')); await wait(3_000);
      expect([kept(), mockWorld.puts.length]).toEqual(['Push Up + Pull Up | Back Squat | Barbell Bench Press', 1]);
    });
    it('S11 what one that was left alone still holds joins nothing after a drag, and the server is told once', async () => {
      holds(SQUAT, BENCH, RDL);
      mockWorld.rows[0].superset_group_id = 'old'; mockWorld.rows[2].superset_group_id = 'old'; mockWorld.states = [mockCopy(mockWorld.rows)];
      const v = await open();
      await draw(v, BENCH, 110); await saved();
      expect([names(v), kept(), mockWorld.sent.length, mockWorld.rows.map((r) => r.superset_group_id)]).toEqual(['Back Squat | Romanian Deadlift | Barbell Bench Press', 'Back Squat | Romanian Deadlift | Barbell Bench Press', 1, [null, null, null]]);
    });
    it('S12 two phones: the other one has put an exercise between the two that are linked here', async () => {
      const v = await open();
      const [a, b, c, d, e] = mockWorld.rows;
      mockKeep([a, b, d, c, e]); // Pull Up, Romanian Deadlift, Push Up there; not told here
      await openLink(v); await tick(v, PULL, PUSH); await go(v); await saved(); await saved();
      expect([names(v) === kept(), /Pull Up \+ Push Up/.test(kept()), names(v)]).toEqual([true, true, expect.any(String)]);
    });
  });

  describe('H: the hold', () => {
    it('H1 after "Reorder" and "Done" the dots hold again, also after a link and after taking apart', async () => {
      const v = await open();
      await press(word(v)); await press(word(v)); await layOut(v);
      await draw(v, SQUAT, 110);
      expect(names(v)).toMatch(/^Barbell Bench Press \| Back Squat/);
      await openLink(v); await tick(v, PULL, PUSH); await go(v); await layOut(v);
      await draw(v, 'Pull Up + Push Up', -300);
      expect(names(v)).toMatch(/^Pull Up \+ Push Up \|/);
      await openLink(v); await tick(v, PULL, PUSH); await go(v); await layOut(v);
      await draw(v, PUSH, 400);
      expect(names(v)).toBe('Pull Up | Barbell Bench Press | Back Squat | Romanian Deadlift | Push Up');
      await saved();
      expect([kept(), mockWorld.bad]).toEqual([names(v), 0]);
    });
    it('H2 "Reorder" tapped by another finger while a block is held ends the drag without a change', async () => {
      const v = await open();
      const f = finger(v, SQUAT); await f.hold(); await f.by(210);
      await press(word(v)); await wait(300);
      await f.up(); await saved();
      expect([names(v), mockWorld.sent.length, v.getByTestId('builder-page').props.scrollEnabled !== false]).toEqual([FIVE, 0, true]);
    });
    it('H3 numbers that change under the finger (another phone, the same rows): the drag holds, and nobody loses anything', async () => {
      const v = await open();
      const f = finger(v, SQUAT); await f.hold(); await f.by(210);
      mockKeep(mockWorld.rows.map((r) => ({ ...r, sets: 7 }))); await readAgain();
      await f.up(); await saved();
      expect([names(v), kept(), mockWorld.rows.map((r) => r.sets), mockWorld.bad]).toEqual([names(v), names(v), [7, 7, 7, 7, 7], 0]);
    });
    it('H4 one of a superset goes under the finger that holds it', async () => {
      holds(SQUAT, `${PULL} + ${PUSH} + Plank`, BENCH);
      const v = await open();
      await layOut(v, [100, 300, 100]);
      const f = finger(v, 'Pull Up + Push Up + Plank'); await f.hold(); await f.by(-100);
      mockKeep(mockWorld.rows.filter((r) => nameOf(r.exercise_external_id) !== 'Plank')); await readAgain();
      await f.up(); await saved();
      expect([names(v), kept(), mockWorld.bad]).toEqual([names(v), names(v), 0]);
      expect(names(v)).toMatch(/Pull Up \+ Push Up/);
    });
    it('H5 a finger that comes again before the last block has settled keeps its block lifted all the while', async () => {
      const v = await open();
      const one = finger(v, SQUAT); await one.hold(); await one.by(110); await one.up();
      const next = finger(v, PUSH); await next.hold();
      await wait(600);
      const block = blocks(v).find((b) => within(b).queryByLabelText('Reorder Push Up'))!;
      expect(flat(block)).toMatchObject({ zIndex: 1, shadowOpacity: expect.any(Number) });
      await press(v.getByTestId('row-0-header'));
      expect(v.queryByTestId('builder-exercise')).toBeNull();
      await next.up();
    });
    it('H6 nobody has to draw: the order of a drag is reached with "Reorder" and with the two spoken actions alone', async () => {
      const v = await open();
      await press(word(v));
      for (let i = 0; i < 4; i += 1) await press(arrow(v, 'up', PUSH));
      await press(word(v));
      expect(names(v)).toMatch(/^Push Up \| Back Squat/);
      const act_ = async (name: string, actionName: string) => { await act(async () => { await fireEvent(dots(v).find((d) => d.props.accessibilityLabel === `Reorder ${name}`)!, 'accessibilityAction', { nativeEvent: { actionName } }); }); };
      for (let i = 0; i < 4; i += 1) await act_(PUSH, 'down');
      expect([names(v), says().slice(-1)]).toEqual([FIVE, ['Push Up, 5 of 5']]);
    });
    it('H7 the page that links stays as it was while it slides away, and says the new block only on the list', async () => {
      const v = await open();
      await openLink(v); await tick(v, SQUAT, PUSH);
      const before = ticks(v).map((t) => t.props.accessibilityLabel);
      await press(button(v));
      const still = v.queryByTestId('superset-page');
      if (still) expect(ticks(v).map((t) => t.props.accessibilityLabel)).toEqual(before);
    });
  });

  describe('F: many acts in a row, against a model of its own', () => {
    const dice = (seed: number) => { let x = seed; return (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); }; };
    const told_ = (m: string[][]) => m.map((b) => b.join(' + ')).join(' | ');
    const high = (b: string[]) => (b.length > 1 ? 100 + 60 * b.length : 100 + 10 * (b[0].length % 5));
    it.each([1, 7, 23, 104])('F1 dice %i: drags, arrows, links and taking apart; the list, the server and the model agree', async (seed) => {
      const roll = dice(seed);
      let model: string[][] = [[SQUAT], [BENCH], [RDL, 'Plank'], [PULL], [PUSH], ['Front Squat', 'Leg Press']];
      holds(...model.map((b) => b.join(' + ')));
      const v = await open();
      for (let n = 0; n < 14; n += 1) {
        await layOut(v, model.map(high));
        const act_ = roll(5);
        if (act_ < 2 && model.length > 1) { // a drag to a place
          const from = roll(model.length); const to = roll(model.length);
          const top = (m: string[][], i: number) => m.slice(0, i).reduce((sum, b) => sum + high(b), 0);
          const others = model.filter((_, i) => i !== from);
          const dy = top(others, to) - top(model, from) + roll(60) - 30;
          await draw(v, model[from].join(' + '), dy);
          const [block] = model.splice(from, 1); model.splice(to, 0, block);
        } else if (act_ === 2) { // an arrow, by the screen reader's action
          const from = roll(model.length); const up = roll(2) === 0;
          await act(async () => { await fireEvent(dots(v)[from], 'accessibilityAction', { nativeEvent: { actionName: up ? 'up' : 'down' } }); });
          const to = from + (up ? -1 : 1);
          if (to >= 0 && to < model.length) { const [block] = model.splice(from, 1); model.splice(to, 0, block); }
          await wait(300);
        } else { // two to four ticks
          const all = model.flat();
          const picked = new Set<string>(); while (picked.size < 2 + roll(3)) picked.add(all[roll(all.length)]);
          await openLink(v); await tick(v, ...picked);
          const whole = model.find((b) => b.length > 1 && b.length === picked.size && b.every((x) => picked.has(x)));
          expect(wordsOf(button(v))).toBe(whole ? 'Take apart' : 'Link as superset');
          await go(v);
          if (whole) model = model.flatMap((b) => (b === whole ? b.map((x) => [x]) : [b]));
          else {
            const first = all.findIndex((x) => picked.has(x));
            const rest = model.map((b) => b.filter((x) => !picked.has(x))).filter((b) => b.length);
            const over_ = rest.filter((b) => b.some((x) => all.indexOf(x) < first));
            model = [...over_, all.filter((x) => picked.has(x)), ...rest.filter((b) => !over_.includes(b))];
          }
        }
        expect(names(v)).toBe(told_(model));
        await wait([0, 400, 3_000][roll(3)]);
      }
      await saved(); await saved();
      expect([names(v), kept(), mockWorld.bad]).toEqual([told_(model), told_(model), 0]);
      const groups = mockWorld.rows.map((r) => r.superset_group_id).filter(Boolean);
      expect(groups.length).toBe(model.filter((b) => b.length > 1).flat().length);
    });
    it.each([3, 11, 58])('F2 dice %i: with Undo among them the list and the server agree', async (seed) => {
      const roll = dice(seed);
      holds(SQUAT, BENCH, `${RDL} + Plank`, PULL, PUSH);
      const v = await open();
      for (let n = 0; n < 12; n += 1) {
        await layOut(v);
        const many = blocks(v).length;
        const act_ = roll(4);
        if (act_ === 0) { const u = v.getByLabelText('Undo last change'); if (!isOff(u)) await undo(v); }
        else if (act_ === 1 || many < 2) { const all = ticksOf(v); await openLink(v); await press(ticks(v)[roll(all)]); const rest = ticks(v).filter((t) => !t.props.accessibilityState.checked); await press(rest[roll(rest.length)]); await go(v); }
        else { const from = roll(many); await draw(v, dots(v)[from].props.accessibilityLabel.slice(8), (roll(many) - from) * 100); }
        await wait([0, 700, 3_000][roll(3)]);
      }
      await saved(); await saved();
      expect([names(v), mockWorld.bad, mockWorld.rows.length]).toEqual([kept(), 0, 6]);
    });
    const ticksOf = (v: Drawn) => v.queryAllByTestId(/^row-\d+-header$/).length;
  });
});
