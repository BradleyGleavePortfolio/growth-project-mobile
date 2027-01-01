/**
 * BUILDER-TOP-2-M: the foot of the workout builder (K3 C_day, C_offline): "Add exercise", always in sight, the one filled button.
 * A saved workout saves by itself, and a new one is made by its first exercise. The real page in the real stack under React
 * Native's own Modal, as an iPhone has it (phoneWindows.tsx); a small server that makes one workout for one key, as ours does.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import api from '../../../services/api';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { freshPhone, phone as mockPhone } from '../../../testSupport/phoneWindows';
import { lightTokens } from '../../../theme/tokens';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
const { openRow, rowsOf, tapDots, tick, typeOn } = builderRows({ act, fireEvent, within });
const [SQUAT, BENCH, PULL] = ['seed:legs-001', 'seed:push-001', 'seed:pull-001'];

type Row = Record<string, unknown> & { id: string; exercise_external_id: string; sets: number };
interface Plan { id: string; name: string; type: string; duration_estimate_minutes: number | null; day_note: null; program_id: string | null; week_index: number | null; day_index: number | null; exercises: Row[] }
/** `answers`, one for each write of a new workout: 'drop' never reaches the server, 'lost' does and its answer does not come back. `takes` and `reads`: how long a write and a read take. */
const mockWorld = { plans: {} as Record<string, Plan>, heads: {} as Record<string, number>, keys: {} as Record<string, string>, wire: [] as { what: string; key?: string; body?: unknown }[], answers: [] as (string | number)[], takes: 0, reads: 0, autosave: true, ids: 0, applied: undefined as undefined | ((ref: object, count: number) => Promise<void>) };
const mockTok = (id: string) => (0xabc000 + (mockWorld.heads[id] ?? 0)).toString(16).padStart(16, '0');
const mockRow = (row: object, i: number): Row => ({ unit: 'reps', weight_lbs: null, superset_group_id: null, notes: null, rest_seconds: null, ...row, order: i + 1, id: `${String((mockWorld.ids += 1)).padStart(8, '0')}-0000-4000-8000-000000000000` } as unknown as Row);
jest.mock('../../../services/api', () => {
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  const idOf = (url: string) => /workout-plans\/([^/]+)/.exec(url)?.[1] ?? '';
  const written = async <T,>(land: () => T): Promise<{ data: T }> => {
    const how = mockWorld.answers.shift();
    if (mockWorld.takes) await new Promise((done) => { setTimeout(done, mockWorld.takes); });
    if (how === 'drop') return fail(0);
    if (typeof how === 'number') return fail(how);
    const data = copy(land());
    return how === 'lost' ? fail(0) : { data };
  };
  return { __esModule: true, default: {
    get: async (url: string) => {
      if (/coach\/programs/.test(url)) return { data: { id: 'prog', name: 'Strength foundations', weeks: 6, can_edit: true, days: [{ week_index: 2, day_index: 1, plan_id: 'p2', name: 'Full body A', exercise_count: 2 }] } };
      mockWorld.wire.push({ what: `GET ${idOf(url)}` });
      if (mockWorld.reads) await new Promise((done) => { setTimeout(done, mockWorld.reads); });
      const plan = mockWorld.plans[idOf(url)];
      return plan ? { data: copy(plan) } : fail(404);
    },
    post: async (url: string, body: { name: string }, how?: { headers: Record<string, string> }) => {
      const key = how?.headers['Idempotency-Key'] ?? '';
      mockWorld.wire.push({ what: `POST ${url}`, key, body: copy(body) });
      return written(() => {
        const id = (mockWorld.keys[key] ??= `made${Object.keys(mockWorld.keys).length + 1}`);
        return (mockWorld.plans[id] ??= { day_note: null, program_id: null, week_index: null, day_index: null, duration_estimate_minutes: null, type: 'strength', exercises: [], ...body, id });
      });
    },
    put: async (url: string, body: { rows: object[] }) => {
      mockWorld.wire.push({ what: `PUT ${idOf(url)}`, body: copy(body) });
      return written(() => (mockWorld.plans[idOf(url)].exercises = body.rows.map(mockRow)));
    },
    patch: async (url: string, body: { lock_token: string; ops: { op: string; meta?: object; row_id?: string; payload?: Row }[] }) => {
      const plan = mockWorld.plans[idOf(url)];
      mockWorld.wire.push({ what: `PATCH ${plan.id}${url.endsWith('/autosave') ? ' by itself' : ''}`, body: copy(body.ops ?? body) });
      if (!url.endsWith('/autosave')) return written(() => Object.assign(plan, body));
      if (body.lock_token !== mockTok(plan.id)) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.heads[plan.id] ?? 0, lock_token: mockTok(plan.id) });
      for (const { op, meta, row_id, payload } of body.ops) {
        if (op === 'plan_meta') Object.assign(plan, meta);
        const at = plan.exercises.findIndex((r) => r.id === row_id);
        if (op === 'upsert_exercise' && payload) { if (at >= 0) Object.assign(plan.exercises[at], payload); else plan.exercises.push(mockRow(payload, plan.exercises.length)); }
      }
      mockWorld.heads[plan.id] = (mockWorld.heads[plan.id] ?? 0) + 1;
      return { data: { head_revision_index: mockWorld.heads[plan.id], lock_token: mockTok(plan.id), saved_at: '2026-12-26T00:00:00.000Z' } };
    },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, label: '', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../components/coach/ai-builder/useAiBuilder', () => {
  const real = jest.requireActual('../../../components/coach/ai-builder/useAiBuilder');
  return { ...real, useAiBuilder: (args: { onApplied: typeof mockWorld.applied }) => { mockWorld.applied = args.onApplied; return real.useAiBuilder(args); } };
});
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockWorld.autosave; } }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text: Sign } = jest.requireActual('react-native');
  return { Ionicons: ({ size, color }: { size: number; color: string }) => <Sign accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Sign> };
});

type Node = { type: string; props: Record<string, any>; children: (Node | string)[] };
type Drawn = Awaited<ReturnType<typeof render>>;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
const wordsOf = (part: unknown): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : ((part as Node).children ?? []).map(wordsOf).join(''));

type Pages = Record<'List' | 'CoachWorkoutBuilder' | 'Other', object | undefined>;
const Stack = createNativeStackNavigator<Pages>();
const nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
async function open(params: object = {}, phone: Phone = IPHONE): Promise<Drawn> {
  client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'List' }, { name: 'CoachWorkoutBuilder', params }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="List">{() => null}</Stack.Screen>
            <Stack.Screen name="Other">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(600);
  return v;
}
const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };
const online = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const type = (v: Drawn, label: string, text: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(label), text); });
const foot = (v: Drawn) => within(v.getByTestId('builder-foot'));
const page = (v: Drawn) => within(v.getByTestId('builder-page'));
const params = () => nav.getCurrentRoute()?.params as { planId?: string; y?: number } | undefined;
const pages = () => nav.getRootState().routes.map((r) => r.name);
const saveLine = (v: Drawn) => wordsOf(v.getByTestId('mwb-autosave-pill'));
const sent = (what: RegExp) => mockWorld.wire.filter((one) => what.test(one.what));
/** The page that adds: opened, each ticked, and the tap at its foot. */
const pick = async (v: Drawn, ...ids: string[]) => { await press(v.getByTestId('builder-add')); await wait(100); for (const id of ids) await tick(v, id); };
const add = async (v: Drawn, ...ids: string[]) => { await pick(v, ...ids); await press(v.getByTestId('picker-add')); };
const minutes = async (v: Drawn, text: string) => {
  await press(v.getByLabelText('Workout actions')); await wait(100);
  await press(v.getByTestId('menu-minutes')); await type(v, 'Estimated duration in minutes', text);
  await press(v.getByRole('radio', { name: 'Mobility' })); await press(v.getByTestId('menu-done')); await wait(800);
};
/** What is filled in the dark green of a main button, in the part with this name. */
/** The filled buttons in it. */
const filled = (v: Drawn, id: string) => {
  const found: string[] = [];
  const look = (n: Node | string) => { if (typeof n === 'string') return; if (n.props.accessibilityRole === 'button' && flat(n).backgroundColor === lightTokens.accent) found.push(String(n.props.testID)); (n.children ?? []).forEach(look); };
  look(v.getByTestId(id) as unknown as Node);
  return found;
};

const window0 = Dimensions.get('window');
let told: jest.SpyInstance;
beforeEach(async () => {
  await size(IPHONE, 1); // jest's own window is 750 wide, and there the head stands over two columns and does not scroll
  freshPhone();
  await AsyncStorage.clear();
  for (const how of ['warn', 'error'] as const) jest.spyOn(console, how).mockImplementation(() => undefined);
  told = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  Object.assign(mockWorld, { heads: {}, keys: {}, wire: [], answers: [], takes: 0, reads: 0, autosave: true, ids: 0 });
  const two = () => [SQUAT, BENCH].map((id, i) => mockRow({ exercise_external_id: id, sets: 4, reps_or_duration_seconds: 5 }, i));
  const plan = (id: string, name: string, more: object = {}): Plan => ({ id, name, type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: null, week_index: null, day_index: null, exercises: two(), ...more });
  mockWorld.plans = { p2: plan('p2', 'Full body A', { program_id: 'prog', week_index: 2, day_index: 1 }), p6: plan('p6', 'Travel day') };
});
afterEach(async () => { await online(true); authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks(); });

const OFFLINE = 'Adding exercises needs a connection. Changes to sets, reps and load still save.';
describe('the foot', () => {
  it.each([['a day of a program', 'p2'], ['a saved workout', 'p6']])('%s: "Add exercise" under the list and not in it, the one filled button; no "Save changes", and Back says nothing', async (_what, planId) => {
    const v = await open({ planId });
    const button = foot(v).getByTestId('builder-add');
    expect([wordsOf(button), button.props.accessibilityState.disabled, flat(button).backgroundColor, page(v).queryByTestId('builder-add')]).toEqual(['Add exercise', false, lightTokens.accent, null]);
    expect([filled(v, 'builder-screen'), v.queryByTestId('builder-save'), v.queryByText('Save changes')]).toEqual([['builder-add'], null, null]);
    await type(v, 'Plan name', 'Legs');
    await press(v.getByLabelText('Back'));
    await wait(3_000);
    expect([pages(), told.mock.calls, mockWorld.plans[planId].name]).toEqual([['List'], [], 'Legs']);
  });
  it('without a connection it is grey, with its line right over it, both in the foot, and it opens nothing', async () => {
    const v = await open({ planId: 'p2' });
    expect(v.queryByTestId('builder-add-line')).toBeNull();
    await online(false);
    const [button, words] = [foot(v).getByTestId('builder-add'), foot(v).getByTestId('builder-add-line')];
    expect([wordsOf(words), words.props.accessibilityLiveRegion, flat(button).backgroundColor, button.props.accessibilityState.disabled, filled(v, 'builder-screen')]).toEqual([OFFLINE, 'polite', lightTokens.disabledBg, true, []]);
    await press(button);
    await wait(300);
    expect(v.queryByTestId('exercise-picker-page')).toBeNull();
    await online(true);
    expect([v.queryByTestId('builder-add-line'), foot(v).getByTestId('builder-add').props.accessibilityState.disabled]).toEqual([null, false]);
  });
  it('what Roman has done is said in the strip under the head, never on the foot', async () => {
    const v = await open({ planId: 'p2' });
    await act(async () => { await mockWorld.applied?.({ plan_id: 'p2' }, 2); });
    await wait(300);
    expect(wordsOf(v.getByTestId('roman-words'))).toBe('Done. 2 changes are in your plan.');
    const has = (n: Node | string, id: string): boolean => typeof n !== 'string' && (n.props.testID === id || (n.children ?? []).some((c) => has(c, id)));
    const order = (v.getByTestId('builder-screen') as unknown as Node).children.flatMap((n) => ['builder-page', 'roman-strip', 'builder-foot'].filter((id) => has(n, id)));
    expect(order).toEqual(['builder-page', 'roman-strip', 'builder-foot']);
  });
  it('the page that adds says where the workout stands: the week and the day under its name, and nothing on any other workout', async () => {
    const seen: (string | null)[] = [];
    for (const [params_, title] of [[{ planId: 'p2' }, 'Add to Full body A'], [{ planId: 'p6' }, 'Add to Travel day'], [{}, 'Add to this workout'], [{ planId: 'p2', clientId: 'c1', clientName: 'Jordan Reyes' }, 'Add to Full body A']] as const) {
      const v = await open(params_);
      await press(v.getByTestId('builder-add')); await wait(100);
      const top = within(v.getByTestId('picker-mast'));
      expect(top.getByText(title)).toBeTruthy();
      seen.push(top.queryByText(/^Week/)?.props.children ?? null);
      await v.unmount(); freshPhone();
    }
    expect(seen).toEqual(['Week 3 \u00b7 Day 2', null, null, null]);
  });
  it('with autosave switched off all is as it was: the filled button that saves ends the list, "Add exercise" is outlined over it, no foot and no strip', async () => {
    mockWorld.autosave = false;
    const v = await open({ planId: 'p2' });
    expect([v.queryByTestId('builder-foot'), filled(v, 'builder-screen'), wordsOf(page(v).getByTestId('builder-save')), flat(page(v).getByTestId('builder-add')).borderWidth, v.queryAllByTestId(/^builder-day/)]).toEqual([null, ['builder-save'], 'Save changes', 1, []]);
    await v.unmount();
    const w = await open();
    expect([w.queryByTestId('builder-foot'), wordsOf(page(w).getByTestId('builder-save')), page(w).getByTestId('builder-save').props.accessibilityState.disabled]).toEqual([null, 'Create plan', true]);
    await add(w, SQUAT); await wait(1_000);
    expect(sent(/^POST/)).toEqual([]);
    await type(w, 'Plan name', 'Legs');
    await press(w.getByTestId('builder-save')); await wait(1_000);
    expect([told.mock.calls.map(([title]) => title), pages(), mockWorld.plans.made1.exercises.length]).toEqual([['Plan saved'], ['List'], 1]);
  });
});

describe('a new workout', () => {
  it('its first "Add exercise" makes it, once, with what stands on the page; it opens again as the saved one where it stood, and saves by itself from then on', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await minutes(v, '45');
    expect([mockWorld.wire, saveLine(v)]).toEqual([[], 'Not saved yet']);
    mockWorld.takes = 1_000;
    await add(v, SQUAT, BENCH);
    await wait(300);
    await act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y: 130 }, contentSize: { height: 2_000, width: 390 }, layoutMeasurement: { height: 600, width: 390 } } }); });
    expect([saveLine(v), rowsOf(v).length, foot(v).getByTestId('builder-add').props.accessibilityState.disabled, params()?.planId]).toEqual(['Saving', 2, true, undefined]);
    await wait(2_000);
    expect(sent(/^(POST|PUT|PATCH)/).map(({ what, body }) => [what, body])).toEqual([
      ['POST /workout-plans', { name: 'Legs', type: 'mobility', duration_estimate_minutes: 45 }],
      ['PUT made1', { rows: [expect.objectContaining({ exercise_external_id: SQUAT, order: 1, sets: 3 }), expect.objectContaining({ exercise_external_id: BENCH, order: 2 })] }],
    ]);
    expect([params(), pages(), saveLine(v), rowsOf(v).length, told.mock.calls]).toEqual([{ planId: 'made1', y: 130, roman: expect.objectContaining({ state: 'on' }) }, ['List', 'CoachWorkoutBuilder'], 'Saved', 2, []]);
    expect([v.getByTestId('builder-page').props.contentOffset, v.queryByTestId('exercise-picker-page')]).toEqual([{ x: 0, y: 130 }, null]);
    mockWorld.takes = 0;
    await typeOn(v, 'Sets', '6', 0);
    await wait(3_000);
    expect([mockWorld.plans.made1.exercises.map((r) => r.sets), sent(/^POST/).length, Object.keys(mockWorld.plans)]).toEqual([[6, 3], 1, ['p2', 'p6', 'made1']]);
    await press(v.getByTestId('builder-exercise-done'));
    await press(v.getByLabelText('Back')); await wait(600);
    expect([pages(), told.mock.calls]).toEqual([['List'], []]);
  });
  it('it opens with its exercises at once, however long the read of it takes', async () => {
    const v = await open();
    mockWorld.reads = 5_000;
    await add(v, SQUAT, BENCH); await wait(1_500);
    expect([params()?.planId, rowsOf(v).length, v.queryByText(/No exercises yet/)]).toEqual(['made1', 2, null]);
  });
  it('without a name it is called "New workout", on the page too', async () => {
    const v = await open();
    await add(v, SQUAT); await wait(1_000);
    expect([mockWorld.plans.made1.name, v.getByLabelText('Plan name').props.value, params()?.planId]).toEqual(['New workout', 'New workout', 'made1']);
  });
  it('the page is not opened again under the page that adds, nor with a slide', async () => {
    const v = await open();
    await add(v, SQUAT); // the server answers at once; the page that added it still slides away
    await wait(100);
    expect(params()?.planId).toBeUndefined();
    const key = nav.getCurrentRoute()?.key;
    await wait(900);
    expect([params()?.planId, nav.getCurrentRoute()?.key === key, v.queryByTestId('exercise-picker-page')]).toEqual(['made1', false, null]);
  });
  it('an iPhone that never says that the page that adds has gone does not hold it up', async () => {
    const v = await open();
    await pick(v, SQUAT);
    mockPhone.slide = null;
    await press(v.getByTestId('picker-add')); await wait(1_500);
    expect([params()?.planId, rowsOf(v).length]).toEqual(['made1', 1]);
  });
  it('quick second taps and a slow answer make no second one; the page holds still meanwhile', async () => {
    const v = await open();
    mockWorld.takes = 20_000;
    await pick(v, SQUAT);
    const twice = v.getByTestId('picker-add');
    await act(async () => { void fireEvent.press(twice); void fireEvent.press(twice); });
    await wait(400);
    for (const id of ['builder-add', 'row-0-header']) await press(v.getByTestId(id));
    await wait(15_000);
    expect([saveLine(v), sent(/^POST/).length, v.queryByTestId('exercise-picker-page'), v.queryByTestId('builder-exercise')]).toEqual(['Saving', 1, null, null]);
    await wait(30_000);
    expect([params()?.planId, sent(/^(POST|PUT)/).length, Object.keys(mockWorld.keys).length, saveLine(v)]).toEqual(['made1', 2, 1, 'Saved']);
  });

  const UNSAVED = 'This workout is not saved yet. Check your connection and try again.';
  it.each([
    ['the workout never reaches the server', ['drop']], ['its answer is lost', ['lost']], ['the server refuses it', [500]], ['its exercises never reach the server', ['ok', 'drop']], ['their answer is lost', ['ok', 'lost']],
  ])('the first save fails, %s: the exercises stay, the line and the sentence say so, and "Try again" sends the same, once', async (_what, answers) => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    const made = answers[0] === 'ok';
    mockWorld.answers = [...answers];
    await add(v, SQUAT, PULL); await wait(1_000);
    expect([params()?.planId, rowsOf(v).length, saveLine(v), page(v).queryByText(UNSAVED)?.props.accessibilityRole, told.mock.calls]).toEqual([undefined, 2, 'Not saved yet', 'alert', []]);
    expect(filled(v, 'builder-screen')).toEqual(['builder-add']);
    await wait(10_000);
    const first = sent(/^POST/);
    expect(first.length).toBe(1); // nothing goes by itself
    await press(v.getByLabelText('Try again')); await wait(1_000);
    expect(sent(/^POST/).length).toBe(made ? 1 : 2); // the workout is made already when only its exercises failed
    const again = sent(/^POST/)[1] ?? first[0];
    expect([again.key, again.body, new Set(sent(/^PUT/).map((one) => JSON.stringify(one.body))).size]).toEqual([first[0].key, first[0].body, 1]);
    expect([params()?.planId, Object.keys(mockWorld.keys).length, mockWorld.plans.made1.name, mockWorld.plans.made1.exercises.map((r) => r.exercise_external_id), v.queryByText(UNSAVED), saveLine(v)]).toEqual(['made1', 1, 'Legs', [SQUAT, PULL], null, 'Saved']);
  });
  it('after a first save that failed what is changed goes along, and one more exercise tries again too', async () => {
    const v = await open();
    mockWorld.answers = ['lost'];
    await add(v, SQUAT); await wait(1_000);
    await type(v, 'Plan name', 'Legs');
    await typeOn(v, 'Sets', '5', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await press(v.getByLabelText('Back')); await wait(100);
    expect(told.mock.calls.map(([title]) => title)).toEqual(['Leave without saving?']);
    await act(async () => { told.mock.calls[0][2][0].onPress(); });
    await add(v, BENCH); await wait(1_000);
    expect([params()?.planId, Object.keys(mockWorld.keys).length, mockWorld.plans.made1.name, mockWorld.plans.made1.exercises.map((r) => [r.exercise_external_id, r.sets])]).toEqual(['made1', 1, 'Legs', [[SQUAT, 5], [BENCH, 3]]]);
  });
  it('scrolled away from the top, the sentence and "Try again" stand in the bar', async () => {
    const v = await open();
    mockWorld.answers = ['drop'];
    await add(v, SQUAT); await wait(1_000);
    await act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y: 300 }, contentSize: { height: 2_000, width: 390 }, layoutMeasurement: { height: 600, width: 390 } } }); });
    const bar = within(v.getByTestId('builder-bar'));
    expect([!!bar.queryByText(UNSAVED), !!bar.queryByLabelText('Try again')]).toEqual([true, true]);
  });
  it('taken out again after a save that failed: nothing is left to try, and the page can be left', async () => {
    const v = await open();
    mockWorld.answers = ['drop'];
    await add(v, SQUAT); await wait(1_000);
    await openRow(v);
    await press(within(v.getByTestId('builder-exercise')).getByText('Remove from this workout')); await wait(400);
    expect([v.queryByText(UNSAVED), v.queryByLabelText('Try again')]).toEqual([null, null]);
    await press(v.getByLabelText('Back')); await wait(600);
    expect([pages(), told.mock.calls]).toEqual([['List'], []]);
  });
  it('with a name and no exercise "Create plan" stands under the empty card, outlined; it makes the workout and closes the page', async () => {
    const v = await open();
    expect(v.queryByText('Create plan')).toBeNull();
    await type(v, 'Plan name', '  ');
    expect(v.queryByText('Create plan')).toBeNull();
    await type(v, 'Plan name', 'Legs');
    const button = page(v).getByTestId('builder-save');
    expect([wordsOf(button), flat(button).borderWidth, flat(button).borderColor, flat(button).backgroundColor, flat(button).minHeight >= 44, filled(v, 'builder-screen')]).toEqual(['Create plan', 1, lightTokens.accent, undefined, true, ['builder-add']]);
    await press(button); await wait(1_000);
    expect([pages(), mockWorld.plans.made1.name, sent(/^POST/).length, told.mock.calls]).toEqual([['List'], 'Legs', 1, []]);
  });
  it('"Create plan" that fails says so and can be tapped again: one workout', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    mockWorld.answers = ['lost'];
    await press(v.getByTestId('builder-save')); await wait(1_000);
    expect([pages().length, !!v.getByText(UNSAVED), saveLine(v)]).toEqual([2, true, 'Not saved yet']);
    await press(v.getByLabelText('Try again')); await wait(1_000);
    expect([pages(), Object.keys(mockWorld.keys).length]).toEqual([['List'], 1]);
  });
  it.each(['its first exercise', 'Ask AI', '"Create plan"'])('C1 of LS on #1288: another page lies over it while %s saves it: that page stays on top, and what is changed on the saved workout is still there after one more exercise', async (how) => {
    const v = await open();
    if (how !== 'its first exercise') await type(v, 'Plan name', 'Legs');
    mockWorld.takes = 1_500;
    if (how === 'its first exercise') await add(v, SQUAT);
    else if (how === 'Ask AI') await tapDots(v, 'ai');
    else await press(v.getByTestId('builder-save'));
    await wait(800);
    await act(async () => { nav.navigate('Other'); });
    await wait(8_000);
    mockWorld.takes = 0;
    const [then, sheet] = [pages(), !!v.queryByTestId('ai-builder-input', { includeHiddenElements: true })];
    if (how === '"Create plan"') { expect([then, Object.keys(mockWorld.keys).length]).toEqual([['List', 'Other'], 1]); return; }
    const { made1 } = mockWorld.plans;
    // As the autosave of the saved workout's page stores it.
    if (how !== 'Ask AI') await act(async () => { await api.patch('/workout-plans/made1/autosave', { lock_token: mockTok('made1'), ops: [{ op: 'upsert_exercise', row_id: made1.exercises[0].id, payload: { sets: 7 } }] }); });
    await act(async () => { nav.goBack(); });
    await wait(1_000);
    if (how !== 'Ask AI') { await add(v, BENCH); await wait(10_000); }
    expect([then, sheet, params()?.planId, made1.exercises.map((r) => [r.exercise_external_id, r.sets])]).toEqual([['List', 'CoachWorkoutBuilder', 'Other'], false, 'made1', how === 'Ask AI' ? [] : [[SQUAT, 7], [BENCH, 3]]]);
  });
  it('empty and left: nothing is made and nothing asks', async () => {
    const v = await open();
    await press(v.getByLabelText('Back')); await wait(600);
    expect([pages(), mockWorld.wire, told.mock.calls]).toEqual([['List'], [], []]);
  });
  it.each([['works', []], ['fails', ['drop']]])('left with Back and "Leave" while its first save runs, and that %s: it is made, or the coach reads that it is not', async (_how, answers) => {
    const v = await open();
    Object.assign(mockWorld, { takes: 2_000, answers: [...answers] });
    await add(v, SQUAT); await wait(500);
    await press(v.getByLabelText('Back')); await wait(100);
    expect(told.mock.calls.map(([title]) => title)).toEqual(['Leave without saving?']);
    await act(async () => { told.mock.calls[0][2][1].onPress(); });
    told.mockClear(); await wait(600);
    expect(pages()).toEqual(['List']);
    await wait(6_000);
    expect(pages()).toEqual(['List']);
    if (!answers.length) expect([told.mock.calls, mockWorld.plans.made1.exercises.length]).toEqual([[], 1]);
    else expect(told.mock.calls).toEqual([['Could not save workout', 'The workout could not be saved. Try again in a moment.']]);
  });
  it.each([['before the workout is made', 500], ['before its exercises are', 2_500]])('the coach signs out while it is made, %s: nothing more is sent, and nothing is said over the sign-in page', async (_when, after) => {
    const v = await open();
    Object.assign(mockWorld, { takes: 2_000, answers: ['ok', 'drop'] });
    await add(v, SQUAT); await wait(after);
    const asked = mockWorld.wire.length;
    await act(async () => { await AsyncStorage.clear(); authEvents.emit('logout'); client.clear(); });
    await v.unmount();
    await wait(60_000);
    expect([told.mock.calls, mockWorld.wire.length - asked, client.getQueryCache().getAll().length]).toEqual([[], 0, 0]);
  });
});

// ─── On the phone ────────────────────────────────────────────────────────────

describe('on the phone', () => {
  const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
  const [end, wide] = [(p: Placed) => p.y + p.height, (p: Placed) => p.x + p.width];
  const has = (box: Part, one: Part): boolean => (box.children ?? []).some((c) => typeof c !== 'string' && (c === one || has(c, one)));
  /** The room of the page: the window without the tab bar (CoachNavigator: 60 and what the phone keeps free). */
  const roomOf = (phone: Phone) => phone.height - 60 - phone.bottom;
  const laid = (v: Drawn, phone: Phone, fontScale: number) => {
    let whole = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, 'builder-screen')) as unknown as Part;
    while (whole.props.testID !== 'builder-screen') whole = whole.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-screen'))!;
    const all = onPhone([whole], { width: phone.width, height: roomOf(phone), fontScale });
    return { all, at: (one: string) => all.find((p) => p.part.props.testID === one)!, inside: (one: string) => all.filter((p) => has(all.find((box) => box.part.props.testID === one)!.part, p.part)) };
  };
  const SIZES = [IPHONE, SMALL, { width: 360, height: 640, top: 24, bottom: 0 }, { width: 320, height: 568, top: 20, bottom: 0 }].flatMap((phone) => [1, 1.3, 2].map((fontScale) => [phone, fontScale] as const));
  it.each(SIZES)('%j, text times %d: the button stands over the tab bar, the list ends above the foot, and nothing in it is cut, with its line too', async (phone, fontScale) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p2' }, phone);
    for (const line of [true, false]) {
      await online(line);
      const { at, inside } = laid(v, phone, fontScale);
      const [box, button, list] = [at('builder-foot'), at('builder-add'), at('builder-page')];
      expect([Math.round(end(box)), end(button) <= end(box) - 7.5, button.height >= 53.5, button.x, Math.round(wide(button)), end(list) <= box.y + 0.5, list.height > 60]).toEqual([roomOf(phone), true, true, 24, phone.width - 24, true, true]);
      expect(inside('builder-foot').filter((p) => p.part.type === 'Text' && (p.x < 23.5 || wide(p) > phone.width - 23.5 || end(p) > end(box))).map((p) => wordsOf(p.part))).toEqual([]);
      if (!line) expect([end(at('builder-add-line')) <= button.y, at('builder-add-line').y >= box.y]).toEqual([true, true]);
    }
  });
  it('drawn as C_day and C_offline at 390 by 844: the button is 54 high with 24 beside it, 12 over it and 8 under it; its line ends 12 over it, in two lines', async () => {
    await size(IPHONE, 1);
    const v = await open({ planId: 'p2' });
    const place = () => { const { at } = laid(v, IPHONE, 1); const [box, button] = [at('builder-foot'), at('builder-add')]; return [box.height, button.y - box.y, button.height, end(box) - end(button)].map(Math.round); };
    expect(place()).toEqual([74, 12, 54, 8]);
    await online(false);
    const { at } = laid(v, IPHONE, 1);
    const [words, button, box] = [at('builder-add-line'), at('builder-add'), at('builder-foot')];
    expect([Math.round(button.y - end(words)), Math.round(words.y - box.y), Math.round(words.height / 22), flat({ props: words.part.props }).textAlign]).toEqual([12, 12, 2, 'center']);
  });
  it.each([[IPHONE, 336, 1], [IPHONE, 336, 1.3], [SMALL, 260, 1], [SMALL, 260, 1.3]])('%j with a keyboard of %d, text times %d: the name in use and the foot stand over it', async (phone, keyboard, fontScale) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p2' }, phone);
    await act(async () => { await fireEvent(v.getByTestId('builder-screen'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: roomOf(phone) } }, persist: () => undefined }); });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
    const { all, at } = laid(v, phone, fontScale);
    const [box, name] = [at('builder-foot'), all.find((p) => p.part.props.accessibilityLabel === 'Plan name')!];
    expect([Math.round(end(box)), end(name) <= box.y, name.y >= end(at('builder-bar')) - 1.5]).toEqual([phone.height - keyboard, true, true]);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
  });
  it.each([false, true].flatMap((ai) => [SMALL, { width: 360, height: 640, top: 24, bottom: 0 }].flatMap((phone) => [1, 1.3].map((fontScale) => [phone, fontScale, ai] as const))))('%j, text times %d, Ask AI failed too %j: the answer of a first save that failed, and "Try again", are in sight without a scroll', async (phone, fontScale, ai) => {
    await size(phone, fontScale);
    const v = await open({}, phone);
    mockWorld.answers = ['drop'];
    await add(v, SQUAT); await wait(1_000);
    mockWorld.answers = ['drop'];
    if (ai) { await tapDots(v, 'ai'); await wait(1_000); }
    const { all, at } = laid(v, phone, fontScale);
    const again = all.find((p) => p.part.props.accessibilityLabel === 'Try again')!;
    expect([again.height >= 43.5, end(again) <= at('builder-foot').y, again.x >= 23.5]).toEqual([true, true, true]);
  });
});
