/**
 * BUILDER-TOP-M: the green top of the workout builder (K3 C_day, C_offline): its program, its week and its day, the seven days
 * one tap apart, the three dots, and the black band without a connection. The real page in the real stack under React Native's
 * own Modal, as an iPhone has it (phoneWindows.tsx); a small server that keeps what it is sent. Names are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import OfflineBanner from '../../../components/OfflineBanner';
import AutosaveStatusPill from '../../../components/workout/AutosaveStatusPill';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { as, freshPhone, phone as mockPhone } from '../../../testSupport/phoneWindows';
import { lightTokens } from '../../../theme/tokens';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
const { openRow, rowsOf, tick, typeOn } = builderRows({ act, fireEvent, within });

type Row = Record<string, unknown> & { id: string; order: number };
interface Plan { id: string; name: string; type: string; duration_estimate_minutes: number | null; day_note?: string | null; program_id: string | null; week_index: number | null; day_index: number | null; exercises: Row[] }
const [SQUAT, BENCH] = ['seed:legs-001', 'seed:push-001'];
const rowOf = (plan: number, ex: string, i: number): Row => ({
  id: `${plan}0000000-0000-4000-8000-00000000000${i}`, workout_plan_id: `p${plan}`, exercise_external_id: ex, order: i + 1, sets: 4, reps_or_duration_seconds: 5, unit: 'reps', rest_seconds: 150, weight_lbs: 185, superset_group_id: null, notes: null,
});
const planOf = (n: number, name: string, day: number | null, more: Partial<Plan> = {}): Plan => ({
  id: `p${n}`, name, type: 'strength', duration_estimate_minutes: 55, day_note: null, program_id: day === null ? null : 'prog', week_index: day === null ? null : 2, day_index: day, exercises: [rowOf(n, SQUAT, 0), rowOf(n, BENCH, 1)], ...more,
});
/** `refuse`: what a save is answered with (-1: nothing comes back). `after` and `read`: what a save and a read of a workout wait for. */
const mockWorld = { plans: {} as Record<string, Plan>, heads: {} as Record<string, number>, program: 'ok' as 'ok' | 'never' | 404, refuse: 0, after: undefined as Promise<void> | undefined, read: undefined as Promise<void> | undefined, undo: 200, sent: [] as [string, { op: string }[]][], patched: [] as [string, object][], asked: [] as string[], made: [] as object[], autosave: true, ai: 'on' as 'on' | null };
const mockTok = (id: string) => (0xabc000 + (mockWorld.heads[id] ?? 0)).toString(16).padStart(16, '0');
jest.mock('../../../services/api', () => {
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  const idOf = (url: string) => /workout-plans\/([^/]+)/.exec(url)?.[1] ?? '';
  const saved = (id: string, at: object = { saved_at: '2026-12-25T00:00:00.000Z' }) => { mockWorld.heads[id] = (mockWorld.heads[id] ?? 0) + 1; return { data: { head_revision_index: mockWorld.heads[id], lock_token: mockTok(id), ...at } }; };
  return { __esModule: true, default: {
    get: async (url: string) => {
      mockWorld.asked.push(url);
      if (url.endsWith('/revisions')) return { data: { revisions: [] } };
      if (/coach\/programs/.test(url)) {
        if (mockWorld.program === 'never') return new Promise(() => undefined);
        if (mockWorld.program !== 'ok') return fail(mockWorld.program);
        const days = Object.values(mockWorld.plans).filter((p) => p.program_id).map((p) => ({ week_index: p.week_index, day_index: p.day_index, plan_id: p.id, name: p.name, exercise_count: 2 }));
        return { data: copy({ id: 'prog', name: 'Strength foundations', weeks: 6, can_edit: true, days }) };
      }
      await mockWorld.read;
      const plan = mockWorld.plans[idOf(url)];
      return plan ? { data: copy(plan) } : fail(404);
    },
    patch: async (url: string, body: { lock_token: string; ops: { op: string; meta?: object; row_id?: string; payload?: Row }[] }) => {
      const plan = mockWorld.plans[idOf(url)];
      if (!url.endsWith('/autosave')) {
        mockWorld.patched.push([plan.id, copy(body)]);
        if (mockWorld.refuse) return fail(mockWorld.refuse);
        return { data: copy(Object.assign(plan, body)) };
      }
      await mockWorld.after;
      if (mockWorld.refuse === -1) return fail(0);
      if (mockWorld.refuse) return fail(mockWorld.refuse, { code: 'x' });
      if (body.lock_token !== mockTok(plan.id)) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.heads[plan.id] ?? 0, lock_token: mockTok(plan.id) });
      mockWorld.sent.push([plan.id, copy(body.ops)]);
      for (const { op, meta, row_id, payload } of body.ops) {
        if (op === 'plan_meta') Object.assign(plan, meta);
        if (op === 'upsert_exercise' && payload) {
          const at = plan.exercises.findIndex((r) => r.id === row_id);
          if (at >= 0) Object.assign(plan.exercises[at], payload); else plan.exercises.push({ ...payload, id: `90000000-0000-4000-8000-00000000000${plan.exercises.length}` });
        }
      }
      return saved(plan.id);
    },
    post: async (url: string, body: object) => {
      if (url.endsWith('/undo')) return mockWorld.undo === 200 ? saved(idOf(url), {}) : fail(mockWorld.undo);
      mockWorld.made.push(copy(body));
      if (url.endsWith('/assignments')) {
        await mockWorld.after;
        return mockWorld.refuse ? fail(Math.max(0, mockWorld.refuse)) : { data: { id: 'a1' } };
      }
      const plan = { day_note: null, program_id: null, week_index: null, day_index: null, duration_estimate_minutes: null, type: 'strength', exercises: [], ...body, id: 'made' } as unknown as Plan;
      mockWorld.plans.made = plan;
      return { data: copy(plan) };
    },
    put: async () => ({ data: [] }),
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => (mockWorld.ai ? { state: mockWorld.ai, create: true, edit: true, label: '', credits: { remaining_pct: 80, resets_at: null } } : null) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockWorld.autosave; } }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text: Sign } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) => <Sign testID={`sign-${name}`} accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Sign> };
});

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type Drawn = Awaited<ReturnType<typeof render>>;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
/** Taps of one moment: nothing is drawn between them. */
const together = (...taps: (() => unknown)[]) => act(async () => { for (const tap of taps) void tap(); });

type Pages = Record<'Program' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>;
const Stack = createNativeStackNavigator<Pages>();
const nav = createNavigationContainerRef<Pages>();
let client: QueryClient;
async function open(params: object = { planId: 'p2' }, phone: Phone = IPHONE): Promise<Drawn> {
  client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <OfflineBanner />
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Program' }, { name: 'CoachWorkoutBuilder', params }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Program">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
            <Stack.Screen name="SupportInbox">{() => <Text>The support inbox</Text>}</Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(600);
  return v;
}
const HIDDEN = { includeHiddenElements: true }; // drawn, and not read out
const wordsOf = (part: unknown): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : ((part as Node).children ?? []).map(wordsOf).join(''));
const bar = (v: Drawn) => within(v.getByTestId('builder-top-bar'));
const mast = (v: Drawn) => within(v.getByTestId('builder-masthead'));
const state = (v: Drawn) => v.getByTestId('mwb-autosave-pill');
const days = (v: Drawn) => v.queryAllByTestId(/^builder-day-\d$/);
const letters = (v: Drawn) => days(v).map((d) => wordsOf(d).slice(1)).join('|');
const dayOf = (v: Drawn, n: number) => v.getByTestId(`builder-day-${n}`);
const chosen = (v: Drawn) => days(v).findIndex((d) => d.props.accessibilityState?.selected) + 1;
const openMenu = async (v: Drawn) => { await press(v.getByLabelText('Workout actions')); await wait(100); };
const lines = (v: Drawn) => within(v.getByTestId('builder-menu')).queryAllByTestId(/^menu-/).map((l) => `${wordsOf(l)}${l.props.accessibilityState?.disabled ? ' (dim)' : ''}`);
const line = async (v: Drawn, key: string) => { await press(v.getByTestId(`menu-${key}`)); await wait(400); };
const place = () => (nav.getCurrentRoute()?.params as { planId?: string } | undefined)?.planId;
const type = (v: Drawn, label: string, text: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(label), text); });
const online = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const metaSent = () => mockWorld.sent.flatMap(([id, ops]) => ops.filter((o) => o.op === 'plan_meta').map((o) => [id, (o as unknown as { meta: object }).meta]));
const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };

const window0 = Dimensions.get('window');
let asked: jest.SpyInstance;
beforeEach(async () => {
  freshPhone();
  await AsyncStorage.clear();
  await setUserCache({ id: 'coach-1', role: 'coach' } as CurrentUser);
  for (const how of ['warn', 'error'] as const) jest.spyOn(console, how).mockImplementation(() => undefined);
  asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const plans = [planOf(1, 'Upper', 0), planOf(2, 'Full body A', 1), planOf(3, 'Full body B', 3), planOf(4, 'Full body C', 5), planOf(5, 'Lower', 6, { week_index: 1 }), planOf(6, 'Travel day', null)];
  Object.assign(mockWorld, { plans: Object.fromEntries(plans.map((p) => [p.id, p])), heads: {}, program: 'ok', refuse: 0, after: undefined, read: undefined, undo: 200, sent: [], patched: [], asked: [], made: [], autosave: true, ai: 'on' });
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

/** LO lens: a coach who goes through a whole week. Each line logs what stands on the page, so a red case shows it. */
const top = (v: Drawn) => ({ bar: wordsOf(v.getByTestId('builder-top-bar')), name: v.getByLabelText('Plan name').props.value, line: v.queryByTestId('mwb-autosave-pill') ? wordsOf(state(v)) : null, strip: letters(v), open: chosen(v) });

describe('LO: from day to day', () => {
  it('LO1 while the next day is read, the program, the name and the days still stand', async () => {
    const v = await open();
    let read: () => void = () => undefined;
    mockWorld.read = new Promise((done) => { read = done; });
    await press(dayOf(v, 4));
    await wait(1_000);
    const seen = top(v);
    await act(async () => { read(); });
    await wait(500);
    expect([seen, top(v)]).toEqual([
      { bar: 'Strength foundations', name: 'Full body B', line: 'Week 3 \u00b7 Day 4', strip: 'U|A||B||C|', open: 4 },
      { bar: 'Strength foundations', name: 'Full body B', line: 'Week 3 \u00b7 Day 4 \u00b7 Saved', strip: 'U|A||B||C|', open: 4 },
    ]);
  });
  it('LO2 A, B, A while the save of A is on its way: the number is there, and is saved once it lands', async () => {
    let answer: () => void = () => undefined;
    mockWorld.after = new Promise((done) => { answer = done; });
    const v = await open();
    await typeOn(v, 'Sets', '6', 1);
    await press(v.getByTestId('builder-exercise-done'));
    await press(dayOf(v, 4)); await wait(700);
    await press(dayOf(v, 2)); await wait(1_500);
    const early = [place(), rowsOf(v)[1].sets, wordsOf(state(v))];
    await act(async () => { answer(); });
    mockWorld.after = undefined;
    await wait(8_000);
    expect([early, [place(), rowsOf(v)[1].sets, wordsOf(state(v)), mockWorld.plans.p2.exercises.map((r) => r.sets)]]).toEqual([
      ['p2', '6', 'Week 3 \u00b7 Day 2 \u00b7 Saving'], ['p2', '6', 'Week 3 \u00b7 Day 2 \u00b7 Saved', [4, 6]],
    ]);
  });
  it('LO3 a whole week, one number each, at a coach\'s pace, on a slow line', async () => {
    const v = await open({ planId: 'p1' });
    const slow = () => { mockWorld.after = new Promise((done) => { setTimeout(done, 1_800); }); };
    const plans: [number, string, string][] = [[1, 'p1', '5'], [2, 'p2', '6'], [4, 'p3', '7'], [6, 'p4', '8']];
    for (const [n, id, sets] of plans) {
      if (place() !== id) { await press(dayOf(v, n)); await wait(700); }
      slow();
      await typeOn(v, 'Sets', sets, 0);
      await press(v.getByTestId('builder-exercise-done'));
      await wait(150);
    }
    await wait(12_000);
    expect(plans.map(([, id]) => mockWorld.plans[id].exercises.map((r) => r.sets))).toEqual([[5, 4], [6, 4], [7, 4], [8, 4]]);
    expect(wordsOf(state(v))).toBe('Week 3 \u00b7 Day 6 \u00b7 Saved');
    for (const [n, id, sets] of [...plans].reverse()) {
      if (place() !== id) { await press(dayOf(v, n)); await wait(1_000); }
      expect([place(), rowsOf(v)[0].sets]).toEqual([id, sets]);
    }
  });
  it('LO4 a week without a connection, each day read before: all is sent when the line is back, though only one day is open', async () => {
    const v = await open({ planId: 'p1' });
    for (const n of [2, 4, 1]) { await press(dayOf(v, n)); await wait(1_000); }
    await online(false); mockWorld.refuse = -1;
    for (const [n, sets] of [[1, '5'], [2, '6'], [4, '7']] as const) {
      if (chosen(v) !== n) { await press(dayOf(v, n)); await wait(1_000); }
      await typeOn(v, 'Sets', sets, 0);
      await press(v.getByTestId('builder-exercise-done'));
      await wait(400);
    }
    expect(place()).toBe('p3');
    mockWorld.refuse = 0; await online(true);
    await wait(40_000);
    expect(['p1', 'p2', 'p3'].map((id) => mockWorld.plans[id].exercises[0].sets)).toEqual([5, 6, 7]);
  });
  it('LO5 no room on the phone and no line: a tap on a day does not lose the change', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000); await press(dayOf(v, 2)); await wait(1_000);
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('no room'));
    await online(false); mockWorld.refuse = -1;
    await typeOn(v, 'Sets', '7', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await wait(2_000);
    await press(dayOf(v, 4)); await wait(1_500);
    const after = place();
    if (after !== 'p2') { await press(dayOf(v, 2)); await wait(1_500); }
    const back = rowsOf(v)[0].sets;
    mockWorld.refuse = 0; await online(true); await wait(20_000);
    expect([back, mockWorld.plans.p2.exercises[0].sets]).toEqual(['7', 7]);
  });
  it('LO6 a blank name is not called "Saved"', async () => {
    const v = await open();
    await type(v, 'Plan name', '');
    await wait(3_000);
    expect([mockWorld.plans.p2.name, wordsOf(state(v))]).not.toEqual(['Full body A', 'Week 3 \u00b7 Day 2 \u00b7 Saved']);
  });
  it('LO7 the next day cannot be read (no line): what the coach sees, and the way back to the day before', async () => {
    const v = await open();
    await online(false);
    const reject = Promise.reject(new Error('Network Error')); reject.catch(() => undefined);
    mockWorld.read = reject as Promise<void>;
    await press(dayOf(v, 4)); await wait(1_500);
    expect([place(), top(v)]).toEqual(['p3', { bar: 'Strength foundations', name: 'Full body B', line: 'Week 3 \u00b7 Day 4', strip: 'U|A||B||C|', open: 4 }]);
  });
  it('LO8 a tap on a day in the moment after "Done" of the minutes, and after an Undo, keeps both in their own day', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs'); await wait(3_000);
    await press(v.getByLabelText('Undo last change')); await wait(1_000);
    await typeOn(v, 'Sets', '9', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await press(dayOf(v, 6)); await wait(4_000);
    expect([place(), mockWorld.plans.p2.exercises[0].sets, mockWorld.plans.p4.exercises[0].sets]).toEqual(['p4', 9, 4]);
    expect(wordsOf(state(v))).toBe('Week 3 \u00b7 Day 6 \u00b7 Saved');
  });
  it('LO9 Android\'s Back closes the sheet of the dots, its minutes too, and not the page', async () => {
    as('android');
    const v = await open();
    await openMenu(v); await line(v, 'minutes');
    await type(v, 'Estimated duration in minutes', '35');
    await fireEvent(v.getByTestId('builder-menu'), 'requestClose');
    await wait(3_000);
    expect([v.queryByTestId('builder-menu'), place(), mockWorld.plans.p2.duration_estimate_minutes]).toEqual([null, 'p2', 35]);
  });
  it('LO10 a row tapped while the sheet slides away after "History" on an iPhone: what stands', async () => {
    const v = await open();
    await openMenu(v);
    await together(() => fireEvent.press(v.getByTestId('menu-history')));
    await wait(100);
    await press(v.getByTestId('row-0-header'));
    await wait(1_000);
    expect([!!v.queryByTestId('builder-exercise'), !!v.queryByTestId('revision-history-sheet')].filter(Boolean)).toHaveLength(1);
  });
  it('LO11 a tap on the open day again before the next one opens: this one stays, and works on', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(50); await press(dayOf(v, 2)); await wait(1_000);
    expect([place(), chosen(v)]).toEqual(['p2', 2]);
    await typeOn(v, 'Sets', '3', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await wait(3_000);
    expect([mockWorld.plans.p2.exercises[0].sets, wordsOf(state(v))]).toEqual([3, 'Week 3 \u00b7 Day 2 \u00b7 Saved']);
  });
  it('LO12 signed out in the moment of the tap: no page opens, nobody is asked anything', async () => {
    const v = await open();
    await press(dayOf(v, 4));
    await act(async () => { authEvents.emit('logout'); });
    await v.unmount();
    await wait(2_000);
    expect(asked.mock.calls).toEqual([]);
  });
});
