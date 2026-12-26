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
import { savesOnTheirWay } from '../../../hooks/useAutosave';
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

describe('the six dots', () => {
  it('stand at the end of each block, 44 by 44, in the place of the chevron; the rest of the row opens the exercise', async () => {
    holds(SQUAT, `${PULL} + ${PUSH}`);
    const v = await open();
    expect(dots(v).map((d) => [d.props.accessibilityLabel, flat(d).width, flat(d).height, d.children.length, (d.children as Node[]).map((c) => c.children.length)])).toEqual([
      ['Reorder Back Squat', 44, 44, 2, [3, 3]], ['Reorder Pull Up + Push Up', 44, 44, 2, [3, 3]],
    ]);
    for (const d of dots(v)) for (let up = (d as unknown as Node).parent; up; up = up.parent) expect(up.props.testID ?? '').not.toMatch(/-header$/); // a finger on them is not on the row
    await openRow(v, 2);
    expect(within(v.getByTestId('builder-exercise')).getAllByText('Push Up').length).toBeGreaterThan(0);
  });
  it('the last one is held and drawn to the top: it is A now, all else moved one down; one save, one step for the undo', async () => {
    const v = await open();
    await draw(v, PUSH, -400);
    expect(page(v)).toBe('A Push Up | B Back Squat | C Barbell Bench Press | D Romanian Deadlift | E Pull Up');
    await saved();
    // The save sends the place of each row with it, as with the arrows before; nothing else of a row changes.
    expect([kept(), mockWorld.sent.map((ops) => ops.filter((o) => o.op === 'reorder').length), [...mockWorld.changed]]).toEqual(['Push Up | Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up', [1], ['order']]);
    expect(v.getByTestId('mwb-autosave-pill').props.accessibilityLabel).toMatch(/Saved$/);
    await undo(v);
    expect([page(v), mockWorld.undone]).toEqual(['A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up', [0]]);
  });
  it('while it is held it follows the finger, the others step aside and nothing is sent; a soft tap as it lifts and as it settles', async () => {
    const v = await open();
    const f = finger(v, RDL);
    await f.hold();
    expect([(HapticService.softImpact as jest.Mock).mock.calls.length, offsets(v)]).toEqual([1, [0, 0, 0, 0, 0]]);
    expect(flat(blocks(v)[2])).toMatchObject({ zIndex: 1, shadowOpacity: expect.any(Number) });
    await f.by(-60);
    await wait(300);
    expect([offsets(v), v.getByTestId('builder-page').props.scrollEnabled]).toEqual([[0, 100, -60, 0, 0], false]);
    expect(page(v)).toBe('A Back Squat | C Barbell Bench Press | B Romanian Deadlift | D Pull Up | E Push Up'); // the letters do not wait for the drop
    await f.by(200);
    await wait(300);
    expect(offsets(v)).toEqual([0, 0, 140, -100, 0]);
    await saved();
    expect(mockWorld.sent).toEqual([]);
    await f.up();
    expect((HapticService.softImpact as jest.Mock).mock.calls.length).toBe(2);
    await wait(400);
    expect([page(v), offsets(v), v.getByTestId('builder-page').props.scrollEnabled !== false]).toEqual(['A Back Squat | B Barbell Bench Press | C Pull Up | D Romanian Deadlift | E Push Up', [0, 0, 0, 0, 0], true]);
    await saved();
    expect(mockWorld.sent.length).toBe(1);
  });
  it('let go: it keeps its ground and its shadow until it has arrived', async () => {
    const v = await open();
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(145); await f.up();
    await wait(50);
    const it_ = () => blocks(v).find((b) => within(b).queryByLabelText('Reorder Back Squat'))!;
    expect(Math.abs(slid(it_()))).toBeGreaterThan(5); // on its way
    expect(flat(it_())).toMatchObject({ zIndex: 1, backgroundColor: expect.any(String), shadowOpacity: expect.any(Number) });
    await wait(400);
    expect([slid(it_()), flat(it_()).backgroundColor, flat(it_()).shadowOpacity]).toEqual([0, undefined, undefined]);
  });
  it.each([['the read after it comes at once', 1], ['the read after it for as long', 300]])('a second drag and Undo in the same second, the save on its way for 300 ms, %s: Undo brings back the second, and once more the first', async (_what, read) => {
    const v = await open();
    await draw(v, PUSH, -400);
    await saved();
    await layOut(v);
    mockWorld.late = (what) => new Promise((done) => { setTimeout(done, what === 'save' ? 300 : read); });
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(110); await f.up();
    await press(v.getByLabelText('Undo last change'));
    await wait(3_000);
    expect([page(v), !!v.queryByText(/still saving/)]).toEqual(['A Push Up | B Back Squat | C Barbell Bench Press | D Romanian Deadlift | E Pull Up', false]);
    await undo(v);
    await wait(1_000);
    expect([page(v), kept()]).toEqual(['A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up', 'Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up']);
  });
  it('Undo while the save of a second drag is under way: it says so and undoes nothing; pressed again it brings back that drag alone', async () => {
    const v = await open();
    await draw(v, PUSH, -400);
    await saved();
    await layOut(v);
    mockWorld.late = () => new Promise((done) => { setTimeout(done, 300); });
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(110); await f.up();
    await wait(900); // sent after 800, answered after 1100
    await press(v.getByLabelText('Undo last change'));
    await wait(1_500);
    expect([page(v), !!v.queryByText(/still saving/)]).toEqual(['A Push Up | B Barbell Bench Press | C Back Squat | D Romanian Deadlift | E Pull Up', true]);
    await undo(v);
    await wait(1_000);
    expect([page(v), kept()]).toEqual(['A Push Up | B Back Squat | C Barbell Bench Press | D Romanian Deadlift | E Pull Up', 'Push Up | Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up']);
  });
  it('let go where it was: no change, and nothing is saved', async () => {
    const v = await open();
    const f = finger(v, BENCH);
    await f.hold();
    await f.by(180); await f.by(-170);
    await f.up();
    await saved();
    expect([page(v), offsets(v), mockWorld.sent]).toEqual(['A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up', [0, 0, 0, 0, 0], []]);
  });
  it('only a short hold lifts, with one finger: a quick swipe over the dots is the page\'s own', async () => {
    const v = await open();
    const { config } = getByGestureTestId(`drag-${dots(v)[0].props.testID.slice(5)}`) as unknown as { config: Record<string, number> };
    expect([config.activateAfterLongPress >= 150 && config.activateAfterLongPress <= 350, config.maxPointers]).toEqual([true, 1]);
    const f = finger(v, SQUAT);
    await f.down();
    await f.failed(); // what the phone says of a finger that moved before the hold was over
    await wait(300);
    expect([offsets(v), v.getByTestId('builder-page').props.scrollEnabled !== false]).toEqual([[0, 0, 0, 0, 0], true]);
    expect(HapticService.softImpact).not.toHaveBeenCalled();
    // The library's own player: the whole of a drag at once.
    await act(async () => { fireGestureHandler(getByGestureTestId(`drag-${dots(v)[0].props.testID.slice(5)}`), [{ state: State.BEGAN, absoluteY: 500 }, { state: State.ACTIVE, absoluteY: 500 }, { absoluteY: 610 }, { state: State.END, absoluteY: 610 }]); });
    await wait(400);
    expect(page(v)).toMatch(/^A Barbell Bench Press \| B Back Squat \|/);
  });
  it('the finger that lets go over a row does not open it', async () => {
    const v = await open();
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(210);
    await press(v.getByTestId('row-2-header')); // another finger, while it is held
    await f.up();
    await press(v.getByTestId('row-2-header')); // the same touch, as it ends
    await wait(100);
    expect(v.queryByTestId('builder-exercise')).toBeNull();
    await wait(600);
    await press(v.getByTestId('row-0-header'));
    expect(v.getByTestId('builder-exercise')).toBeTruthy();
  });
  it('a superset is one block: it moves whole, and nothing drawn over it lands inside it', async () => {
    holds(SQUAT, `${PULL} + ${PUSH}`, RDL, BENCH);
    const v = await open();
    await layOut(v, [100, 300, 100, 100]);
    await draw(v, 'Pull Up + Push Up', 110);
    expect(page(v)).toBe('A Back Squat | B Romanian Deadlift | C Pull Up + Push Up | D Barbell Bench Press');
    await layOut(v, [100, 100, 300, 100]);
    await draw(v, BENCH, -140); // over its lower half
    expect(page(v)).toBe('A Back Squat | B Romanian Deadlift | C Pull Up + Push Up | D Barbell Bench Press');
    await draw(v, BENCH, -160); // over its upper half
    expect(page(v)).toBe('A Back Squat | B Romanian Deadlift | C Barbell Bench Press | D Pull Up + Push Up');
    await saved();
    expect([kept(), [...mockWorld.changed]]).toEqual(['Back Squat | Romanian Deadlift | Barbell Bench Press | Pull Up + Push Up', ['order']]);
  });
  it('near the upper and the lower edge the list scrolls along, and stops at its end', async () => {
    holds(...Array.from({ length: 12 }, (_, i) => [SQUAT, BENCH, RDL, PULL, PUSH, 'Plank'][i % 6]));
    const v = await open();
    await layOut(v, undefined, 600); // 1,500 high, 600 of it in sight
    const f = finger(v, dots(v)[0].props.accessibilityLabel.slice(8));
    await f.hold(); // its dots stand at about 127 of the page
    await f.by(200);
    await wait(500);
    expect(scrolled).not.toHaveBeenCalled(); // the middle of the page
    await f.by(260);
    await wait(500);
    const there = scrolled.mock.calls.map(([to]) => to.y);
    expect(there.length).toBeGreaterThan(5);
    expect([...there].sort((a, b) => a - b)).toEqual(there);
    await wait(10_000);
    expect(scrolled.mock.calls.pop()?.[0]).toEqual({ y: 900, animated: false });
    const n = scrolled.mock.calls.length;
    await wait(500);
    expect(scrolled.mock.calls.length).toBe(n);
    await f.by(-540);
    await wait(10_000);
    expect(scrolled.mock.calls.pop()?.[0]).toEqual({ y: 0, animated: false });
    await f.by(480);
    await f.up();
    await wait(300);
    expect(page(v).split(' | ')[4]).toBe('E Back Squat'); // 400 lower than it was, with the page back at its start
  });
  it('places come from the heights the phone measured', async () => {
    const v = await open();
    await layOut(v, [60, 320, 60, 60, 60]);
    await draw(v, SQUAT, 150); // less than half of the high one
    expect(page(v)).toMatch(/^A Back Squat/);
    await draw(v, SQUAT, 170);
    expect(page(v)).toMatch(/^A Barbell Bench Press \| B Back Squat \| C Romanian/);
    await layOut(v, [320, 60, 60, 60, 60]);
    await draw(v, PUSH, -50);
    expect(page(v)).toMatch(/\| C Romanian Deadlift \| D Push Up \| E Pull Up$/);
  });
  it.each([['cancelled', 'cancelled'], ['given up by the phone', 'failed']] as const)('a drag that is %s (the app put away, a call) changes nothing', async (_what, how) => {
    const v = await open();
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(300);
    await f[how]();
    await wait(300);
    expect([page(v), offsets(v)]).toEqual(['A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up', [0, 0, 0, 0, 0]]);
    await saved();
    expect(mockWorld.sent).toEqual([]);
  });
  it('the app goes to the back, or the phone is turned, in the middle of a drag: it ends without a change', async () => {
    let away: (state: string) => void = () => undefined;
    const listen = jest.spyOn(AppState, 'addEventListener');
    for (const how of ['away', 'turned'] as const) {
      const v = await open();
      const f = finger(v, SQUAT);
      listen.mockImplementation((_type, told_) => { away = told_ as (state: string) => void; return { remove: () => undefined } as never; });
      await f.hold(); await f.by(300);
      if (how === 'away') await act(async () => away('background'));
      else await act(async () => { Dimensions.set({ window: { ...WINDOW, width: 844, height: 390 }, screen: WINDOW }); });
      await wait(300);
      expect([offsets(v), v.getByTestId('builder-page').props.scrollEnabled !== false]).toEqual([[0, 0, 0, 0, 0], true]);
      await f.up();
      await wait(300);
      expect(page(v)).toMatch(/^A Back Squat/);
      await v.unmount();
      await act(async () => { Dimensions.set({ window: WINDOW, screen: WINDOW }); });
    }
  });
  it('one block at a time: a second finger lifts nothing; one that comes before the first has settled does', async () => {
    const v = await open();
    const [one, two] = [finger(v, SQUAT), finger(v, PUSH)];
    await one.hold();
    await two.hold(); await two.by(-300);
    expect(offsets(v)).toEqual([0, 0, 0, 0, 0]);
    await two.up();
    await one.by(110);
    await one.up();
    const next = finger(v, SQUAT); // at once
    await next.hold(); await next.by(100);
    await next.up();
    await wait(400);
    expect([page(v), offsets(v)]).toEqual(['A Barbell Bench Press | B Romanian Deadlift | C Back Squat | D Pull Up | E Push Up', [0, 0, 0, 0, 0]]);
  });
  it('with less motion wanted the rows change place at once', async () => {
    mockWorld.reduce = true;
    const v = await open();
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(110);
    expect(offsets(v)).toEqual([110, -100, 0, 0, 0]);
    await f.up();
    expect([page(v).slice(0, 36), offsets(v)]).toEqual(['A Barbell Bench Press | B Back Squat', [0, 0, 0, 0, 0]]);
  });
  it('for a screen reader: "Reorder Back Squat" with "Move up" and "Move down", and after each the place', async () => {
    holds(SQUAT, `${PULL} + ${PUSH}`, BENCH);
    const v = await open();
    const [first] = dots(v);
    expect([first.props.accessible, first.props.accessibilityActions]).toEqual([true, [{ name: 'up', label: 'Move up' }, { name: 'down', label: 'Move down' }]]);
    const run = async (name: string, actionName: string) => { await act(async () => { await fireEvent(dots(v).find((d) => d.props.accessibilityLabel === `Reorder ${name}`)!, 'accessibilityAction', { nativeEvent: { actionName } }); }); };
    await run(SQUAT, 'down');
    expect(page(v)).toBe('A Pull Up + Push Up | B Back Squat | C Barbell Bench Press');
    await run(SQUAT, 'down'); await run(SQUAT, 'down'); await run('Pull Up + Push Up', 'down');
    expect(page(v)).toBe('A Barbell Bench Press | B Pull Up + Push Up | C Back Squat');
    expect(says()).toEqual(['Back Squat, 2 of 3', 'Back Squat, 3 of 3', 'Back Squat, 3 of 3', 'Pull Up + Push Up, 2 of 3']);
  });
  it('off while the list is locked: during a save, and while an undo runs; one that is held then is let go without a change', async () => {
    const v = await open();
    await draw(v, SQUAT, 110);
    await saved();
    const f = finger(v, RDL);
    await f.hold(); await f.by(-210);
    let answer: () => void = () => undefined;
    mockWorld.undoAfter = new Promise((done) => { answer = done; });
    await press(v.getByLabelText('Undo last change')); // another finger
    await wait(300);
    expect(offsets(v)).toEqual([0, 0, 0, 0, 0]);
    await f.up();
    const g = finger(v, PUSH);
    await g.hold(); await g.by(-300);
    expect(offsets(v)).toEqual([0, 0, 0, 0, 0]);
    await g.up();
    await act(async () => { answer(); });
    await wait(1_500);
    expect(page(v)).toBe('A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up');
    // BUILDER-TOP-2-M: the one save that locks the list of a workout that exists is its first, still on its way as it is opened.
    let answerSave: () => void = () => undefined;
    savesOnTheirWay.set('p1', new Promise((done) => { answerSave = done; }));
    const again = await open();
    await draw(again, PUSH, -400);
    expect(page(again)).toMatch(/E Push Up$/);
    await act(async () => { savesOnTheirWay.delete('p1'); answerSave(); });
    await wait(1_000);
  });
  it('a list that changes under the finger, as from another phone or the AI: the drag ends without a change', async () => {
    const v = await open();
    const f = finger(v, SQUAT);
    await f.hold(); await f.by(210);
    mockKeep([...mockWorld.rows.slice(1), rowOf('Plank')]);
    await act(async () => { void client.invalidateQueries({ queryKey: ['workout-plans', 'p1'] }); });
    await wait(500);
    const now = 'A Barbell Bench Press | B Romanian Deadlift | C Pull Up | D Push Up | E Plank';
    expect([page(v), offsets(v)]).toEqual([now, [0, 0, 0, 0, 0]]);
    await f.up();
    await saved();
    expect([page(v), mockWorld.sent]).toEqual([now, []]);
  });
  it.each([['drawn before the server has answered', false], ['held while the answer comes', true]])('a new exercise, %s: it is where it was drawn, once', async (_what, held) => {
    const v = await open();
    let answer: () => void = () => undefined;
    mockWorld.after = new Promise((done) => { answer = done; });
    await addExercises(v, 'seed:legs-002');
    await wait(400);
    await layOut(v);
    await wait(1_000); // its first save is on its way
    const f = finger(v, 'Front Squat');
    await f.hold(); await f.by(-300);
    if (held) { await act(async () => { answer(); }); await wait(1_000); }
    await f.by(-200);
    await f.up();
    if (!held) { await wait(500); await act(async () => { answer(); }); }
    mockWorld.after = undefined;
    await wait(8_000);
    const now = 'Front Squat | Back Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up';
    expect([page(v).replace(/(^|\| )[A-F] /g, '$1'), kept()]).toEqual([now, now]);
  });
  it('without a connection the order is kept on the phone, and sent when it is back', async () => {
    const v = await open();
    await online(false);
    mockWorld.refuse = -1;
    await draw(v, PUSH, -400);
    await saved();
    expect([page(v).slice(0, 9), v.getByTestId('mwb-autosave-pill').props.accessibilityLabel]).toEqual(['A Push Up', expect.stringContaining('saved on device')]);
    mockWorld.refuse = 0;
    await online(true);
    await press(v.getByTestId('mwb-autosave-pill'));
    await saved();
    expect(kept()).toMatch(/^Push Up \| Back Squat/);
  });
  it('forty blocks: the first is drawn to the end', async () => {
    holds(...Array.from({ length: 40 }, (_, i) => (i === 0 ? 'Leg Press' : [SQUAT, BENCH][i % 2])));
    const v = await open();
    await draw(v, 'Leg Press', 4_000);
    expect(rowsOf(v).map((r) => r.name).indexOf('Leg Press')).toBe(39);
  });
});

describe('"Reorder"', () => {
  it('turns the dots into two arrows and the word into "Done"; an arrow moves the block, and what cannot move further is dim', async () => {
    const v = await open();
    expect([wordsOf(word(v)), word(v)!.props.accessibilityRole, flat(word(v)).minHeight]).toEqual(['Reorder', 'button', 44]);
    await press(word(v));
    expect([wordsOf(word(v)), dots(v).length, v.getAllByLabelText(/^Move (up|down) /).length]).toEqual(['Done', 0, 10]);
    expect([isOff(arrow(v, 'up', SQUAT)), isOff(arrow(v, 'down', SQUAT)), isOff(arrow(v, 'up', PUSH)), isOff(arrow(v, 'down', PUSH))]).toEqual([true, false, false, true]);
    expect([flat(arrow(v, 'up', SQUAT)).width, flat(arrow(v, 'up', SQUAT)).height, flat(arrow(v, 'up', SQUAT)).opacity]).toEqual([44, 44, 0.4]);
    await press(arrow(v, 'down', SQUAT)); await press(arrow(v, 'down', SQUAT));
    expect(says()).toEqual(['Back Squat, 2 of 5', 'Back Squat, 3 of 5']);
    await press(v.getByTestId('row-0-header')); // a tap on a row does nothing in this state
    expect(v.queryByTestId('builder-exercise')).toBeNull();
    await press(word(v));
    expect([wordsOf(word(v)), dots(v).length]).toEqual(['Reorder', 5]);
    await saved();
    expect([page(v), kept()]).toEqual(['A Barbell Bench Press | B Romanian Deadlift | C Back Squat | D Pull Up | E Push Up', 'Barbell Bench Press | Romanian Deadlift | Back Squat | Pull Up | Push Up']);
    await undo(v);
    expect(page(v)).toMatch(/^A Back Squat/);
  });
  it('a superset has arrows of its own, and each exercise in it moves inside it', async () => {
    holds(SQUAT, `${PULL} + ${PUSH} + Plank`);
    const v = await open();
    await press(word(v));
    expect([isOff(arrow(v, 'up', PULL)), isOff(arrow(v, 'down', PULL)), isOff(arrow(v, 'up', 'Plank')), isOff(arrow(v, 'down', 'Plank'))]).toEqual([true, false, false, true]);
    await press(arrow(v, 'down', PULL));
    expect([page(v), says()]).toEqual(['A Back Squat | B Push Up + Pull Up + Plank', ['Pull Up, 2 of 3']]);
    await press(arrow(v, 'up', 'Push Up + Pull Up + Plank'));
    expect([page(v), says()[1]]).toEqual(['A Push Up + Pull Up + Plank | B Back Squat', 'Push Up + Pull Up + Plank, 1 of 2']);
    await saved();
    expect(kept()).toBe('Push Up + Pull Up + Plank | Back Squat');
  });
  it('ends with Back too, which stays on the page once, with the phone\'s own Back, and when the page is left', async () => {
    const pressed: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_name, back) => { pressed.push(back); return { remove: () => { pressed.splice(pressed.indexOf(back), 1); } }; });
    const v = await open();
    const before = pressed.length;
    await press(word(v));
    await press(v.getByLabelText('Back'));
    await wait(300);
    expect([nav.getCurrentRoute()?.name, wordsOf(word(v))]).toEqual(['CoachWorkoutBuilder', 'Reorder']);
    await press(word(v));
    expect(pressed.length).toBe(before + 1);
    let taken: unknown;
    await act(async () => { taken = pressed[pressed.length - 1](); });
    expect([taken, wordsOf(word(v)), pressed.length]).toEqual([true, 'Reorder', before]);
    await press(word(v));
    await act(async () => { nav.navigate('Program'); });
    await wait(600);
    await act(async () => { nav.goBack(); });
    await wait(600);
    expect(wordsOf(word(v))).toBe('Reorder');
    await press(v.getByLabelText('Back'));
    await wait(600);
    expect(nav.getCurrentRoute()?.name).toBe('Program');
  });
  it('with one exercise the word is not there; when only one is left it ends', async () => {
    holds(SQUAT);
    const v = await open();
    expect([word(v), dots(v).length]).toEqual([null, 1]);
    await v.unmount();
    holds(SQUAT, BENCH);
    const w = await open();
    await press(word(w));
    mockKeep(mockWorld.rows.slice(0, 1));
    await act(async () => { void client.invalidateQueries({ queryKey: ['workout-plans', 'p1'] }); });
    await wait(500);
    expect([word(w), dots(w).length]).toEqual([null, 1]);
    mockKeep([...mockWorld.rows, rowOf(BENCH)]);
    await act(async () => { void client.invalidateQueries({ queryKey: ['workout-plans', 'p1'] }); });
    await wait(500);
    expect(wordsOf(word(w))).toBe('Reorder');
  });
  it('off while an undo runs', async () => {
    const v = await open();
    await draw(v, SQUAT, 110);
    await saved();
    await press(word(v));
    let answer: () => void = () => undefined;
    mockWorld.undoAfter = new Promise((done) => { answer = done; });
    await press(v.getByLabelText('Undo last change'));
    expect([isOff(arrow(v, 'down', RDL)), isOff(word(v))]).toEqual([true, true]);
    await press(arrow(v, 'down', RDL));
    expect(page(v)).toMatch(/C Romanian Deadlift/);
    await act(async () => { answer(); });
    await wait(1_500);
    expect(page(v)).toMatch(/^A Back Squat/);
  });
  it('the page of one exercise has no arrows any more', async () => {
    holds(SQUAT, `${PULL} + ${PUSH}`);
    const v = await open();
    for (const i of [0, 1]) {
      await openRow(v, i);
      const one = within(v.getByTestId('builder-exercise'));
      expect([one.queryByText('Reorder'), one.queryByLabelText('Move up'), one.queryByLabelText('Move down'), one.queryByText(/^Exercise \d of \d$/), !!one.getByText('Remove from this workout')]).toEqual([null, null, null, null, true]);
    }
  });
});

describe('"Link as superset"', () => {
  const openLink = async (v: Drawn) => { await press(v.getByLabelText('Workout actions')); await wait(100); await press(v.getByTestId('menu-link')); await wait(600); };
  const linkPage = (v: Drawn) => within(v.getByTestId('superset-page'));
  const ticks = (v: Drawn) => linkPage(v).getAllByRole('checkbox');
  const rowIn = (v: Drawn, name: string, i = 0) => ticks(v).filter((t) => (t.props.accessibilityLabel as string).split(', ').includes(name))[i];
  const tick = async (v: Drawn, ...names: string[]) => { for (const name of names) await press(rowIn(v, name)); };
  const button = (v: Drawn) => v.getByTestId('superset-done');
  const head = (v: Drawn) => wordsOf(linkPage(v).getByRole('header'));
  const panel = (v: Drawn) => { const p = v.queryByTestId('superset-sees'); return p && [wordsOf(p), p.props.accessibilityLabel]; };
  const go = async (v: Drawn) => { await press(button(v)); await wait(600); };

  it('stands behind the three dots, and is dim with fewer than two exercises', async () => {
    holds(SQUAT);
    const v = await open();
    await press(v.getByLabelText('Workout actions'));
    expect([wordsOf(v.getByTestId('menu-link')), isOff(v.getByTestId('menu-link'))]).toEqual(['Link as superset', true]);
    await v.unmount();
    holds(SQUAT, BENCH);
    const w = await open();
    await press(w.getByLabelText('Workout actions'));
    expect(isOff(w.getByTestId('menu-link'))).toBe(false);
  });
  it('the page: its words, the rows with letter, name and numbers, and what the client sees from two ticks on', async () => {
    mockWorld.rows[0] = { ...mockWorld.rows[0], sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185 };
    const v = await open({ clientId: 'c1', clientName: 'Jordan Reyes' });
    await openLink(v);
    expect([head(v), !!linkPage(v).getByText('Pick the exercises to do back to back'), !!linkPage(v).getByLabelText('Close'), wordsOf(button(v)), isOff(button(v)), panel(v)]).toEqual(['Link exercises', true, true, 'Link as superset', true, null]);
    expect(ticks(v).map((t) => [wordsOf(t), t.props.accessibilityLabel, t.props.accessibilityState.checked])).toEqual([
      ['ABack Squat4 \u00d7 5 \u00b7 185 lb', 'A, Back Squat, 4 by 5, 185 pounds', false], ['BBarbell Bench Press3 \u00d7 8', 'B, Barbell Bench Press, 3 by 8', false], ['CRomanian Deadlift3 \u00d7 8', 'C, Romanian Deadlift, 3 by 8', false],
      ['DPull Up3 \u00d7 8 \u00b7 body weight', 'D, Pull Up, 3 by 8, body weight', false], ['EPush Up3 \u00d7 8 \u00b7 body weight', 'E, Push Up, 3 by 8, body weight', false],
    ]);
    await tick(v, PULL);
    expect([head(v), isOff(button(v)), panel(v)]).toEqual(['1 selected', true, null]);
    await tick(v, PUSH);
    expect([head(v), isOff(button(v)), panel(v)]).toEqual(['2 selected', false, ['Jordan seesDPull Up + Push UpSuperset \u00b7 3 rounds \u00b7 body weight', 'Jordan sees, D, Pull Up + Push Up, Superset, 3 rounds, body weight']]);
    await tick(v, SQUAT);
    expect([head(v), panel(v)?.[0]]).toEqual(['3 selected', 'Jordan seesABack Squat + Pull Up + Push UpSuperset \u00b7 4 rounds']);
    await tick(v, PUSH, PULL);
    expect([head(v), panel(v)]).toEqual(['1 selected', null]);
    await press(linkPage(v).getByLabelText('Close'));
    await wait(600);
    expect([v.queryByTestId('superset-page'), page(v)]).toEqual([null, 'A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up']);
    await saved();
    expect(mockWorld.sent).toEqual([]);
  });
  it('they stand together at the place of the first, in the order of the list, with no number changed; one save, one step for the undo', async () => {
    mockWorld.rows[4].sets = 4; // the last of the two has the most sets: the client sees the highest
    const numbers = () => mockWorld.rows.map((r) => [r.exercise_external_id, r.sets, r.reps_or_duration_seconds, r.weight_lbs, r.rest_seconds]).sort();
    const before = numbers();
    const v = await open();
    await openLink(v);
    await tick(v, PUSH, BENCH); // not in the order of the list
    expect(panel(v)?.[0]).toBe('Your client seesBBarbell Bench Press + Push UpSuperset \u00b7 4 rounds');
    await go(v);
    expect([v.queryByTestId('superset-page'), page(v), (HapticService.mediumImpact as jest.Mock).mock.calls.length]).toEqual([null, 'A Back Squat | B Barbell Bench Press + Push Up | C Romanian Deadlift | D Pull Up', 1]);
    await saved();
    expect([kept(), mockWorld.sent.map((ops) => ops.filter((o) => o.op === 'reorder').length), [...mockWorld.changed].sort(), numbers()]).toEqual(['Back Squat | Barbell Bench Press + Push Up | Romanian Deadlift | Pull Up', [1], ['order', 'superset_group_id'], before]);
    expect(page(v)).toBe('A Back Squat | B Barbell Bench Press + Push Up | C Romanian Deadlift | D Pull Up'); // read back, it is the same
    await undo(v);
    expect([page(v), mockWorld.undone]).toEqual(['A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up', [0]]);
  });
  it('a new superset that is out of sight is brought into sight, once; one that is in sight moves nothing', async () => {
    const v = await open();
    await layOut(v, undefined, 400); // the last two begin at 400 and 500 of the page
    await openLink(v);
    await tick(v, PULL, PUSH);
    scrolled.mockClear();
    await go(v);
    await wait(1_000);
    expect([page(v), scrolled.mock.calls]).toEqual(['A Back Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up + Push Up', [[{ y: 346, animated: false }]]]); // with the end of the one before it over it
    await openLink(v);
    await tick(v, SQUAT, BENCH);
    await act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y: 0 }, contentSize: { width: 390, height: 800 }, layoutMeasurement: { width: 390, height: 400 } } }); });
    scrolled.mockClear();
    await go(v);
    await wait(1_000);
    expect([page(v), scrolled.mock.calls]).toEqual(['A Back Squat + Barbell Bench Press | B Romanian Deadlift | C Pull Up + Push Up', []]);
  });
  it('a new superset whose end is out of sight is brought whole into sight, by the heights it has now', async () => {
    const v = await open();
    await layOut(v, undefined, 500); // the third and the fourth stand at 300 to 500
    await openLink(v);
    await tick(v, RDL, PULL);
    scrolled.mockClear();
    await press(button(v));
    await layOut(v, [100, 100, 260, 100], 500); // as one they are higher
    await wait(1_500);
    expect(scrolled.mock.calls).toEqual([[{ y: 246, animated: false }]]);
  });
  it('the page that links stays as it was while it slides away', async () => {
    const v = await open();
    await openLink(v);
    await tick(v, SQUAT, RDL);
    const seen = () => [head(v), ticks(v).map((t) => [wordsOf(t), t.props.accessibilityState.checked]), wordsOf(button(v))];
    const before = seen();
    await press(button(v));
    expect([page(v), seen()]).toEqual(['A Back Squat + Romanian Deadlift | B Barbell Bench Press | C Pull Up | D Push Up', before]);
    await wait(600);
    expect(v.queryByTestId('superset-page')).toBeNull();
  });
  it('across two supersets: each one leaves its own, and one that is left alone is a normal exercise again', async () => {
    holds(`${SQUAT} + ${BENCH}`, `${PULL} + ${PUSH} + Plank`);
    const v = await open();
    await openLink(v);
    expect(ticks(v).map((t) => t.props.accessibilityLabel.slice(0, 1)).join('')).toBe('AABBB');
    await tick(v, BENCH, PUSH); // each tick is one exercise, not its superset
    expect(head(v)).toBe('2 selected');
    await go(v);
    expect(page(v)).toBe('A Back Squat | B Barbell Bench Press + Push Up | C Pull Up + Plank');
    await saved();
    expect([kept(), mockWorld.rows[0].superset_group_id]).toEqual(['Back Squat | Barbell Bench Press + Push Up | Pull Up + Plank', null]);
  });
  it('the ticks are exactly one whole superset: "Take apart", with the order and the numbers they had', async () => {
    holds(SQUAT, `${PULL} + ${PUSH}`, BENCH);
    mockWorld.rows[2].sets = 5;
    const v = await open();
    await openLink(v);
    await tick(v, PULL, PUSH);
    expect(wordsOf(button(v))).toBe('Take apart');
    await tick(v, BENCH);
    expect(wordsOf(button(v))).toBe('Link as superset');
    await tick(v, BENCH);
    await go(v);
    expect(page(v)).toBe('A Back Squat | B Pull Up | C Push Up | D Barbell Bench Press');
    await saved();
    expect([kept(), mockWorld.rows.map((r) => r.sets), mockWorld.sent.length]).toEqual(['Back Squat | Pull Up | Push Up | Barbell Bench Press', [3, 3, 5, 3], 1]);
    await undo(v);
    expect(page(v)).toBe('A Back Squat | B Pull Up + Push Up | C Barbell Bench Press');
  });
  it('all of them, eight in one, the same exercise twice among them', async () => {
    holds(...(Object.keys(SEEDS).slice(0, 7) as string[]), PULL);
    const v = await open();
    await openLink(v);
    for (const t of ticks(v).keys()) await press(ticks(v)[t]);
    expect(head(v)).toBe('8 selected');
    await go(v);
    await saved();
    expect([blocks(v).length, dots(v).length, new Set(mockWorld.rows.map((r) => r.superset_group_id)).size, mockWorld.rows.length]).toEqual([1, 1, 1, 8]);
  });
  it('a row that goes while the page is open takes its tick with it, also when it comes back', async () => {
    const v = await open();
    await openLink(v);
    await tick(v, SQUAT, PUSH);
    const before = mockCopy(mockWorld.rows);
    mockKeep(mockWorld.rows.slice(0, 4));
    const read = async () => { await act(async () => { void client.invalidateQueries({ queryKey: ['workout-plans', 'p1'] }); }); await wait(500); };
    await read();
    expect([head(v), panel(v), isOff(button(v)), ticks(v).length]).toEqual(['1 selected', null, true, 4]);
    mockKeep(before);
    await read();
    expect([head(v), ticks(v).length]).toEqual(['1 selected', 5]);
  });
  it('a new exercise that the server has not answered yet is linked, and is there once', async () => {
    const v = await open();
    let answer: () => void = () => undefined;
    mockWorld.after = new Promise((done) => { answer = done; });
    await addExercises(v, 'seed:legs-002');
    await wait(1_500); // its first save is on its way
    await openLink(v);
    await tick(v, SQUAT, 'Front Squat');
    await go(v);
    expect(page(v)).toBe('A Back Squat + Front Squat | B Barbell Bench Press | C Romanian Deadlift | D Pull Up | E Push Up');
    await act(async () => { answer(); });
    mockWorld.after = undefined;
    await wait(8_000);
    expect(kept()).toBe('Back Squat + Front Squat | Barbell Bench Press | Romanian Deadlift | Pull Up | Push Up');
  });
  it('the line that holds them together draws itself in 200 ms, once the page has slid away; with less motion it is there', async () => {
    const line = (v: Drawn) => (flat(v.getByTestId(/^line-/)).transform as { scaleY: number }[] | undefined)?.[0].scaleY ?? 1;
    const v = await open();
    await openLink(v);
    await tick(v, PULL, PUSH);
    await press(button(v));
    expect(line(v)).toBe(0);
    await wait(1_000);
    expect(line(v)).toBe(1);
    await v.unmount();
    mockWorld.reduce = true;
    holds(SQUAT, PULL, PUSH);
    const w = await open();
    await openLink(w);
    await tick(w, PULL, PUSH);
    await press(button(w));
    expect(line(w)).toBe(1);
  });
  it('two taps at once link once; without a connection it is kept on the phone, and sent when it is back', async () => {
    const v = await open();
    await online(false);
    mockWorld.refuse = -1;
    await openLink(v);
    await tick(v, SQUAT, PUSH);
    const link = button(v);
    await press(link); await press(link);
    await saved();
    expect([(HapticService.mediumImpact as jest.Mock).mock.calls.length, page(v).slice(0, 22), v.getByTestId('mwb-autosave-pill').props.accessibilityLabel]).toEqual([1, 'A Back Squat + Push Up', expect.stringContaining('saved on device')]);
    mockWorld.refuse = 0;
    await online(true);
    await press(v.getByTestId('mwb-autosave-pill'));
    await saved();
    expect([kept(), mockWorld.sent.length]).toEqual(['Back Squat + Push Up | Barbell Bench Press | Romanian Deadlift | Pull Up', 1]);
  });
  it('off while a save runs: nothing is ticked and nothing linked', async () => {
    // BUILDER-TOP-2-M: a new workout whose first save does not arrive; "Try again" saves the whole page.
    let answer: () => void = () => undefined;
    const lost = () => new Promise<void>((_done, no) => { answer = () => no(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })); });
    mockWorld.undoAfter = lost();
    const v = await open({ planId: undefined });
    await addExercises(v, SEEDS[SQUAT], SEEDS[PULL], SEEDS[PUSH]);
    await act(async () => { answer(); });
    await wait(500);
    mockWorld.undoAfter = lost();
    await openLink(v);
    await tick(v, PULL, PUSH);
    // Of the very moment of the save, before the button is dim.
    await act(async () => { void fireEvent.press(v.getByLabelText('Try again')); void fireEvent.press(button(v)); });
    await wait(50);
    expect([!!v.queryByTestId('superset-page'), page(v)]).toEqual([true, 'A Back Squat | B Pull Up | C Push Up']);
    expect([isOff(button(v)), isOff(ticks(v)[0])]).toEqual([true, true]);
    await press(button(v));
    expect(page(v)).toBe('A Back Squat | B Pull Up | C Push Up');
    await act(async () => { answer(); });
    await wait(1_000);
  });
});
