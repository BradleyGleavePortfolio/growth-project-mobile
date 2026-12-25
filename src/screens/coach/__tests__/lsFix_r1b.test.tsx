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
jest.mock('../../../components/coach/workout-builder/useBlockDrag', () => jest.requireActual('../../../components/coach/workout-builder/useBlockDrag.lsfix'));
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


  const still = async (v: Drawn, i: number, ms: number) => {
    const { handlerTag } = getByGestureTestId(`drag-${dots(v)[i].props.testID.slice(5)}`);
    const tell = (channel: string, more: object) => act(async () => { DeviceEventEmitter.emit(channel, { handlerTag, x: 22, y: 22, absoluteX: 350, absoluteY: 500, translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, numberOfPointers: 1, ...more }); });
    await tell('onGestureHandlerStateChange', { state: State.BEGAN, oldState: State.UNDETERMINED });
    await tell('onGestureHandlerStateChange', { state: State.ACTIVE, oldState: State.BEGAN });
    await wait(ms);
    await tell('onGestureHandlerStateChange', { state: State.END, oldState: State.ACTIVE });
    await saved();
  };
  it.each([50, 100, 150, 200, 300, 500, 800])('E1 held still near the lower edge for %i ms after the lift: nothing changes', async (ms) => {
    holds(...Array.from({ length: 12 }, (_, k) => (Object.keys(SEEDS) as string[])[k % 8]));
    const v = await open(); await layOut(v, undefined, 560);
    const before = names(v);
    await still(v, 4, ms);
    expect([names(v) === before, mockWorld.sent.length]).toEqual([true, 0]);
  });
  it('E2 the same in the middle of the page: nothing changes', async () => {
    holds(...Array.from({ length: 12 }, (_, k) => (Object.keys(SEEDS) as string[])[k % 8]));
    const v = await open(); await layOut(v, undefined, 560);
    const before = names(v);
    await still(v, 2, 800);
    expect([names(v) === before, mockWorld.sent.length]).toEqual([true, 0]);
  });
  it('E3 one Undo brings back what E1 moved', async () => {
    const v = await open(); await layOut(v, undefined, 460);
    await still(v, 3, 800);
    expect(names(v)).not.toBe(FIVE);
    await undo(v); await saved();
    expect([names(v), kept()]).toEqual([FIVE, FIVE]);
  });
  it('G1 while the list scrolls the held block goes with it, and lands where it is seen', async () => {
    holds(...Array.from({ length: 12 }, (_, k) => (Object.keys(SEEDS) as string[])[k % 8]));
    const v = await open(); await layOut(v, undefined, 600);
    const f = finger(v, dots(v)[0].props.accessibilityLabel.slice(8));
    await f.hold(); await f.by(460); await wait(300);
    await f.by(-250); // away from the edge: it stands still
    const y = scrolled.mock.calls.slice(-1)[0][0].y as number;
    expect(y).toBeGreaterThan(100);
    const at = Math.round((210 + y) / 100);
    expect(offsets(v)).toContain(210 + y);
    await f.up(); await wait(300);
    expect(names(v).split(' | ')[at]).toBe(SQUAT);
  });
  it('G2 one of two supersets taken apart: the other stays', async () => {
    holds(`${SQUAT} + ${BENCH}`, RDL, `${PULL} + ${PUSH}`);
    const v = await open();
    await openLink(v); await tick(v, PULL, PUSH); expect(wordsOf(button(v))).toBe('Take apart'); await go(v); await saved();
    expect([names(v), kept()]).toEqual(Array(2).fill(`${SQUAT} + ${BENCH} | ${RDL} | ${PULL} | ${PUSH}`));
  });
  it('G3 a tap on one of a superset ticks that one alone', async () => {
    holds(`${SQUAT} + ${BENCH}`, RDL);
    const v = await open();
    await openLink(v); await tick(v, BENCH);
    expect([ticks(v).map((t) => t.props.accessibilityState.checked), head(v)]).toEqual([[false, true, false], '1 selected']);
  });
  it('G4 let go: it starts to settle from where it is seen', async () => {
    const v = await open(); await layOut(v);
    const f = finger(v, SQUAT); await f.hold(); await f.by(230); await wait(300); await f.up();
    expect([names(v).split(' | ')[2], offsets(v)[2]]).toEqual([SQUAT, 30]);
    await wait(400);
    expect(offsets(v)).toEqual([0, 0, 0, 0, 0]);
  });
  it('G5 the page that links, in the moment after the button', async () => {
    const v = await open();
    await openLink(v); await tick(v, SQUAT, PUSH);
    const before = ticks(v).map((t) => t.props.accessibilityLabel);
    await press(button(v));
    expect(v.queryByTestId('superset-page') ? ticks(v).map((t) => t.props.accessibilityLabel) : 'gone').toEqual(before);
  });
  const WAITS = /Your last change is still saving\. Undo again once the status shows Saved\./;
  it('S5 Undo within the moment after a drag: it says to wait, loses nothing, and the next Undo takes back the drag alone', async () => {
    const v = await open();
    await draw(v, SQUAT, 110); await saved(); await layOut(v);
    const one = names(v);
    await draw(v, PUSH, -400);
    const two = names(v);
    await undo(v);
    expect([!!v.queryByText(WAITS), names(v)]).toEqual([true, two]);
    await saved(); await undo(v); await saved();
    expect([names(v), kept(), mockWorld.bad]).toEqual([one, one, 0]);
    await undo(v); await saved();
    expect([names(v), kept()]).toEqual([FIVE, FIVE]);
  });
  it('S5b the same after an ordinary change, sets of an exercise', async () => {
    const v = await open();
    await draw(v, SQUAT, 110); await saved(); await layOut(v);
    await openRow(v, 0); await press(v.getByLabelText('Increase sets')); await closeRow(v);
    await undo(v);
    expect(!!v.queryByText(WAITS)).toBe(true);
  });
  it('S8 a new exercise linked before the server has it', async () => {
    const v = await open();
    await addExercises(v, 'seed:legs-002'); await wait(600);
    await openLink(v); await tick(v, SQUAT, 'Front Squat'); await go(v);
    await wait(8_000);
    const now = 'Back Squat + Front Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up';
    expect([names(v), kept(), mockWorld.bad]).toEqual([now, now, 0]);
    const saves = mockWorld.sent.length;
    expect(saves).toBeLessThanOrEqual(2);
    for (let i = 0; i < saves; i += 1) await undo(v);
    await saved();
    expect([names(v), kept()]).toEqual([FIVE, FIVE]);
  });
  it('S12 two phones: another exercise stands between the two that are linked here', async () => {
    const v = await open();
    const [a, b, c, d, e] = mockWorld.rows;
    mockKeep([a, b, d, c, e]);
    await openLink(v); await tick(v, PULL, PUSH); await go(v); await saved(); await saved();
    const group = mockWorld.rows.map((r) => (r.superset_group_id ? 'g' : '-')).join('');
    expect([names(v), kept(), group]).toEqual(['Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up + Push Up', 'Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up + Push Up', '---gg']);
  });
});
