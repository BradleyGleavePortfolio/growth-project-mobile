/**
 * LS round 1, attacks on BUILDER-TOP-M: the green top of the workout builder (K3 C_day, C_offline): its program, its week and its day, the seven days
 * one tap apart, the three dots, and the black band without a connection. The real page in the real stack under React Native's
 * own Modal, as an iPhone has it (phoneWindows.tsx); a small server that keeps what it is sent. Names are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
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
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreenLsFix';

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
const mockWorld = { plans: {} as Record<string, Plan>, heads: {} as Record<string, number>, program: 'ok' as 'ok' | 'never' | 404, refuse: 0, after: undefined as Promise<void> | undefined, read: undefined as Promise<void> | undefined, undo: 200, sent: [] as [string, { op: string }[]][], patched: [] as [string, object][], asked: [] as string[], made: [] as object[], autosave: true, ai: 'on' as 'on' | null, down: false, make: undefined as Promise<void> | undefined, keys: [] as string[], states: {} as Record<string, string[]> };
const mockTok = (id: string) => (0xabc000 + (mockWorld.heads[id] ?? 0)).toString(16).padStart(16, '0');
jest.mock('../../../services/api', () => {
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  const idOf = (url: string) => /workout-plans\/([^/]+)/.exec(url)?.[1] ?? '';
  const saved = (id: string, at: object = { saved_at: '2026-12-25T00:00:00.000Z' }) => { mockWorld.heads[id] = (mockWorld.heads[id] ?? 0) + 1; return { data: { head_revision_index: mockWorld.heads[id], lock_token: mockTok(id), ...at } }; };
  return { __esModule: true, default: {
    get: async (url: string) => {
      mockWorld.asked.push(url);
      if (mockWorld.down) return fail(0);
      if (url.endsWith('/revisions')) return { data: { revisions: [] } };
      if (/coach\/programs/.test(url)) {
        if (mockWorld.program === 'never') return new Promise(() => undefined);
        if (mockWorld.program !== 'ok') return fail(mockWorld.program);
        const days = Object.values(mockWorld.plans).filter((p) => p.program_id).map((p) => ({ week_index: p.week_index, day_index: p.day_index, plan_id: p.id, name: p.name, exercise_count: 2 }));
        return { data: copy({ id: 'prog', name: 'Strength foundations', weeks: 6, can_edit: true, days }) };
      }
      await mockWorld.read;
      if (mockWorld.down) return fail(0);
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
      if (mockWorld.refuse === -1 || mockWorld.down) return fail(0);
      if (mockWorld.refuse) return fail(mockWorld.refuse, { code: 'x' });
      if (body.lock_token !== mockTok(plan.id)) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.heads[plan.id] ?? 0, lock_token: mockTok(plan.id) });
      mockWorld.sent.push([plan.id, copy(body.ops)]);
      (mockWorld.states[plan.id] = mockWorld.states[plan.id] ?? [])[mockWorld.heads[plan.id] ?? 0] = JSON.stringify(plan);
      for (const { op, meta, row_id, payload } of body.ops) {
        if (op === 'plan_meta') Object.assign(plan, meta);
        if (op === 'upsert_exercise' && payload) {
          const at = plan.exercises.findIndex((r) => r.id === row_id);
          if (at >= 0) Object.assign(plan.exercises[at], payload); else plan.exercises.push({ ...payload, id: `90000000-0000-4000-8000-00000000000${plan.exercises.length}` });
        }
      }
      return saved(plan.id);
    },
    post: async (url: string, body: object, how?: { headers?: Record<string, string> }) => {
      if (url.endsWith('/workout-plans')) mockWorld.keys.push(String(Object.values(how?.headers ?? {})[0]));
      if (url.endsWith('/undo')) {
        if (mockWorld.undo !== 200) return fail(mockWorld.undo);
        const id = idOf(url);
        const to = (body as { to_revision_index: number }).to_revision_index;
        const was = mockWorld.states[id]?.[to];
        (mockWorld.states[id] = mockWorld.states[id] ?? [])[mockWorld.heads[id] ?? 0] = JSON.stringify(mockWorld.plans[id]);
        if (was) mockWorld.plans[id] = JSON.parse(was);
        return saved(id, {});
      }
      mockWorld.made.push(copy(body));
      if (url.endsWith('/assignments')) {
        await mockWorld.after;
        return mockWorld.refuse ? fail(Math.max(0, mockWorld.refuse)) : { data: { id: 'a1' } };
      }
      await mockWorld.make;
      if (mockWorld.down) return fail(0);
      const plan = { day_note: null, program_id: null, week_index: null, day_index: null, duration_estimate_minutes: null, type: 'strength', exercises: [], ...body, id: 'made' } as unknown as Plan;
      mockWorld.plans.made = plan;
      return { data: copy(plan) };
    },
    put: async () => ({ data: [] }),
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => (mockWorld.ai ? { state: mockWorld.ai, create: true, edit: true, label: '', credits: { remaining_pct: 80, resets_at: null } } : null) } }));
/** As the real one: who asks to be told is told at once how it is now (netinfo, internal/state.ts, add). */
jest.mock('@react-native-community/netinfo', () => {
  const hear = new Set<(s: object) => void>();
  let now = { isConnected: true, isInternetReachable: true };
  const it = {
    __setState: (next: object) => { now = { ...now, ...next }; [...hear].forEach((fn) => fn(now)); },
    fetch: async () => now,
    addEventListener: (fn: (s: object) => void) => { hear.add(fn); fn(now); return () => { hear.delete(fn); }; },
  };
  return { __esModule: true, default: it, ...it };
});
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
  Object.assign(mockWorld, { plans: Object.fromEntries(plans.map((p) => [p.id, p])), heads: {}, program: 'ok', refuse: 0, after: undefined, read: undefined, undo: 200, sent: [], patched: [], asked: [], made: [], autosave: true, ai: 'on', down: false, make: undefined, states: {}, keys: [] });
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

/** The connection is really gone: a read fails too, and a save. */
const cut = async (gone: boolean) => { mockWorld.down = gone; await online(!gone); };
const gate = () => { let open: () => void = () => undefined; const wait = new Promise<void>((done) => { open = done; }); return { wait, open: () => act(async () => { open(); }) }; };
const nameBox = (v: Drawn) => v.getByLabelText('Plan name').props.value;
const OLD = 'You are offline. Reconnect to see the latest.';
const NEW = 'You\'re offline. Workout edits are saved on this phone and sent when you reconnect.';
const band = (v: Drawn) => [OLD, NEW].filter((words) => v.queryByText(words));
const sets = async (v: Drawn, n: string, i = 0) => { await typeOn(v, 'Sets', n, i); await press(v.getByTestId('builder-exercise-done')); };
const SAVED = (d: number) => `Week 3 · Day ${d} · Saved`;
const top = (v: Drawn) => { const pill = v.queryByTestId('mwb-autosave-pill'); return pill ? wordsOf(pill) : '(none) ' + wordsOf(v.getByTestId('builder-masthead')); };

describe('attack: a change is lost', () => {
  it('A1 three days, a change on each, saves that take a second: each change in its own day, no other', async () => {
    const v = await open();
    const slow = () => { mockWorld.after = new Promise((done) => { setTimeout(done, 1_000); }); };
    slow(); await sets(v, '7'); await press(dayOf(v, 4)); await wait(700);
    slow(); await sets(v, '8'); await press(dayOf(v, 6)); await wait(700);
    slow(); await sets(v, '9'); await press(dayOf(v, 2)); await wait(700);
    slow(); await sets(v, '10', 1); await press(dayOf(v, 4));
    await wait(8_000);
    expect([2, 3, 4].map((n) => mockWorld.plans[`p${n}`].exercises.map((r) => r.sets))).toEqual([[7, 10], [8, 4], [9, 4]]);
    expect([place(), top(v), rowsOf(v)[0].sets]).toEqual(['p3', SAVED(4), '8']);
  });
  it('A2 typed after the tap on a day, before it opens: it is in the day it was typed on', async () => {
    const v = await open();
    await press(dayOf(v, 4));
    await wait(100);
    await type(v, 'Plan name', 'Legs');
    await wait(4_000);
    expect([place(), nameBox(v), mockWorld.plans.p2.name, mockWorld.plans.p3.name]).toEqual(['p3', 'Full body B', 'Legs', 'Full body B']);
  });
  it('A3 the connection is gone for real (reads fail too): change, another day, back: the change is there, and is sent when it is back', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    await cut(true);
    await sets(v, '7');
    await press(dayOf(v, 4)); await wait(3_000);
    const there = [place(), top(v), band(v), rowsOf(v)[0]?.sets];
    await press(dayOf(v, 2)); await wait(3_000);
    const back = [place(), top(v), band(v), rowsOf(v)[0]?.sets];
    await wait(20_000);
    const later = [place(), top(v), band(v), rowsOf(v)[0]?.sets];
    await cut(false); await wait(30_000);
    const sent = [mockWorld.plans.p2.exercises.map((r) => r.sets), rowsOf(v)[0]?.sets, top(v)];
    console.log('A3', JSON.stringify({ there, back, later, sent }));
    expect(back[3]).toBe('7');
    expect(String(back[1])).not.toMatch(/Saved$/);
    expect(sent[0]).toEqual([7, 4]);
  });
  it('A4 the same, a day that was never read on this phone: what stands there, and is there a way back', async () => {
    const v = await open();
    await cut(true);
    await sets(v, '7');
    await press(dayOf(v, 4)); await wait(3_000);
    const there = [place(), top(v), band(v), days(v).length, !!v.queryByText(/could not be loaded/), !!v.queryByText('Edit workout plan'), !!v.queryByText('Strength foundations')];
    console.log('A4', JSON.stringify(there));
    await press(v.getByLabelText('Back')); await wait(600);
    expect(nav.getCurrentRoute()?.name).toBe('Program');
    await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: 'p2' }); });
    await wait(3_000);
    const back = [top(v), rowsOf(v)[0]?.sets];
    console.log('A4 back', JSON.stringify(back));
    expect(back[1]).toBe('7');
    await cut(false); await wait(30_000);
    expect(mockWorld.plans.p2.exercises.map((r) => r.sets)).toEqual([7, 4]);
  });
  it('A5 the app is killed without a connection and opened without one: the number typed is there, and "Saved" is not', async () => {
    const v = await open();
    await cut(true);
    await sets(v, '7'); await type(v, 'Plan name', 'Legs');
    await wait(1_500);
    const phone = await Promise.all((await AsyncStorage.getAllKeys()).map(async (key) => [key, (await AsyncStorage.getItem(key)) ?? ''] as const));
    const kept = client.getQueryData(['workout-plans', 'p2']);
    await v.unmount(); await wait(1_000);
    await AsyncStorage.clear();
    for (const [key, text] of phone) await AsyncStorage.setItem(key, text);
    client.clear();
    mockWorld.down = false;
    const again = await open(); // the plan is read, the save still fails
    void kept;
    const first = [top(again), rowsOf(again)[0]?.sets, nameBox(again)];
    await cut(true); await wait(500);
    await cut(false); await wait(30_000);
    console.log('A5', JSON.stringify({ first, then: [top(again), mockWorld.plans.p2.name, mockWorld.plans.p2.exercises.map((r) => r.sets)] }));
    expect([mockWorld.plans.p2.name, mockWorld.plans.p2.exercises.map((r) => r.sets)]).toEqual(['Legs', [7, 4]]);
  });
  it('A6 the day changed on a second phone while it was open: a change here, then another day at once: both are kept', async () => {
    const v = await open();
    await sets(v, '6', 1); await wait(3_000);
    mockWorld.plans.p2.exercises[0].sets = 9; mockWorld.plans.p2.name = 'From phone two'; mockWorld.heads.p2 += 1;
    await sets(v, '7', 1);
    await press(dayOf(v, 4)); await wait(5_000);
    console.log('A6', JSON.stringify([place(), top(v), chosen(v)]));
    if (place() === 'p2') { await press(dayOf(v, 4)); await wait(3_000); }
    expect([place(), mockWorld.plans.p2.name, mockWorld.plans.p2.exercises.map((r) => r.sets)]).toEqual(['p3', 'From phone two', [9, 7]]);
    await press(dayOf(v, 2)); await wait(3_000);
    expect([nameBox(v), rowsOf(v).map((r) => r.sets), top(v), letters(v)]).toEqual(['From phone two', ['9', '7'], SAVED(2), 'U|F||B||C|']);
  });
  it('A7 a save whose answer comes long after two other days were opened does not touch the page that is open', async () => {
    const v = await open();
    const g = gate(); mockWorld.after = g.wait;
    await sets(v, '7'); await wait(1_500);
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 6)); await wait(1_000);
    const before = [place(), nameBox(v), rowsOf(v).map((r) => r.sets), top(v)];
    await g.open(); await wait(5_000);
    expect([[place(), nameBox(v), rowsOf(v).map((r) => r.sets), top(v)], mockWorld.plans.p2.exercises.map((r) => r.sets)]).toEqual([before, [7, 4]]);
    expect(before[3]).toBe(SAVED(6));
  });
  it('A8 the answer of a save comes after the day was left and opened again, with a second change on it: both are saved', async () => {
    const v = await open();
    const g = gate(); mockWorld.after = g.wait;
    await sets(v, '7'); await wait(1_500);
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    const shown = [rowsOf(v)[0].sets, top(v)];
    await sets(v, '8', 1); await wait(1_000);
    await g.open(); await wait(8_000);
    console.log('A8', JSON.stringify(shown));
    expect([shown[0], mockWorld.plans.p2.exercises.map((r) => r.sets), rowsOf(v).map((r) => r.sets), top(v)]).toEqual(['7', [7, 8], ['7', '8'], SAVED(2)]);
    expect(shown[1]).not.toMatch(/Saved$/);
  });
  it('A9 Undo and a day in one moment, both ways: one of them happens, and what it says is so', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs'); await wait(3_000);
    await together(() => fireEvent.press(v.getByLabelText('Undo last change')), () => fireEvent.press(dayOf(v, 4)));
    await wait(3_000);
    expect([place(), mockWorld.plans.p2.name, nameBox(v)]).toEqual(['p2', 'Full body A', 'Full body A']);
    await openMenu(v); await line(v, 'redo'); await wait(2_000);
    expect(nameBox(v)).toBe('Legs');
    await together(() => fireEvent.press(dayOf(v, 4)), () => fireEvent.press(v.getByLabelText('Undo last change')));
    await wait(3_000);
    expect([place(), mockWorld.plans.p2.name]).toEqual(['p3', 'Legs']);
  });
  it('A10 the minutes: typed, saved, undone, and done again: the page and the server say the same each time', async () => {
    const v = await open();
    await openMenu(v); await line(v, 'minutes');
    await type(v, 'Estimated duration in minutes', '40');
    await press(v.getByTestId('menu-done')); await wait(3_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, !!v.getByText(/about 40 min/)]).toEqual([40, true]);
    await press(v.getByLabelText('Undo last change')); await wait(3_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, !!v.queryByText(/about 55 min/)]).toEqual([55, true]);
    await openMenu(v); await line(v, 'redo'); await wait(3_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, !!v.queryByText(/about 40 min/)]).toEqual([40, true]);
  });
  it('A11 the minutes are typed before the day has been read: they are not lost when it comes', async () => {
    const v0 = await open(); await v0.unmount();
    const g = gate(); mockWorld.read = g.wait;
    const v = await open({ planId: 'p2' });
    await openMenu(v);
    const dim = lines(v);
    console.log('A11', JSON.stringify(dim), top(v), days(v).length);
    await g.open(); await wait(1_000);
    expect(top(v)).toBe(SAVED(2));
  });
  it('A12 Save changes in the same moment as a day, both ways', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await together(() => fireEvent.press(dayOf(v, 4)), () => fireEvent.press(v.getByTestId('builder-save')));
    await wait(5_000);
    console.log('A12', JSON.stringify([place(), nav.getRootState().routes.map((r) => r.name)]));
    expect([mockWorld.plans.p2.name, mockWorld.plans.p3.name]).toEqual(['Legs', 'Full body B']);
  });
});

describe('attack: a new workout', () => {
  const fill = async (v: Drawn) => {
    await type(v, 'Plan name', 'Push day');
    await press(v.getByTestId('builder-add'));
    await tick(v, SQUAT); await press(v.getByTestId('picker-add')); await wait(600);
  };
  it('B1 a slow connection and two taps on "Create plan", then Ask AI behind the dots: it is made once', async () => {
    const v = await open({});
    await fill(v);
    const g = gate(); mockWorld.make = g.wait;
    await together(() => fireEvent.press(v.getByTestId('builder-save')), () => fireEvent.press(v.getByTestId('builder-save')));
    await wait(1_000);
    expect(top(v)).toBe('Saving');
    await press(v.getByTestId('builder-save'));
    await openMenu(v);
    const l = v.queryByTestId('menu-ai'); if (l) await press(l);
    await wait(500);
    await g.open(); await wait(3_000);
    expect(mockWorld.made.length).toBe(1);
  });
  it('B2 no signal: it says so, the picks stay, and the second try makes it', async () => {
    const v = await open({});
    await fill(v);
    mockWorld.down = true;
    await press(v.getByTestId('builder-save')); await wait(2_000);
    expect([top(v), rowsOf(v).length, nameBox(v), asked.mock.calls.length]).toEqual(['Not saved yet', 1, 'Push day', 1]);
    mockWorld.down = false;
    await press(v.getByTestId('builder-save')); await wait(3_000);
    expect([mockWorld.keys.length, new Set(mockWorld.keys).size]).toEqual([2, 1]);
  });
});

describe('attack: the top says what is not so', () => {
  it('C1 the name is wiped: what does the line say, what does the server have, and what stands there after a visit to another day', async () => {
    const v = await open();
    await type(v, 'Plan name', ''); await wait(4_000);
    const now = [top(v), letters(v), mockWorld.plans.p2.name];
    await press(dayOf(v, 4)); await wait(2_000);
    await press(dayOf(v, 2)); await wait(2_000);
    console.log('C1', JSON.stringify({ now, back: [nameBox(v), top(v), letters(v)] }));
    expect(now[0]).not.toMatch(/Saved$/);
  });
  it('C2 a box of sets that is wiped: what does the line say', async () => {
    const v = await open();
    await typeOn(v, 'Sets', '', 0); await press(v.getByTestId('builder-exercise-done')); await wait(4_000);
    console.log('C2', JSON.stringify([top(v), rowsOf(v)[0], mockWorld.plans.p2.exercises[0].sets, mockWorld.sent]));
  });
  it('C3 while the next day is read: the bar, the line and the strip', async () => {
    const v = await open();
    const g = gate(); mockWorld.read = g.wait;
    await press(dayOf(v, 4)); await wait(1_000);
    const reading = [place(), top(v), days(v).length, !!v.queryByText('Strength foundations'), !!v.queryByText('Edit workout plan'), nameBox(v)];
    await g.open(); await wait(1_000);
    console.log('C3', JSON.stringify({ reading, read: [top(v), days(v).length] }));
    expect(days(v).length).toBe(7);
  });
  it('C4 the wrong letter: renamed twice while the first is on its way, refused at the end', async () => {
    const v = await open();
    const g = gate(); mockWorld.after = g.wait;
    await type(v, 'Plan name', 'Legs'); await wait(1_500);
    await type(v, 'Plan name', 'Zebra');
    await press(dayOf(v, 4)); await wait(1_000);
    const now = letters(v);
    await g.open(); await wait(6_000);
    expect([now, letters(v), mockWorld.plans.p2.name]).toEqual(['U|Z||B||C|', 'U|Z||B||C|', 'Zebra']);
  });
  it('C5 renamed, then the day opened again in the same moment as the name is refused on the server: the strip says the name that is saved', async () => {
    const v = await open();
    const g = gate(); mockWorld.after = g.wait;
    await type(v, 'Plan name', 'Zebra'); await press(dayOf(v, 4)); await wait(1_000);
    mockWorld.refuse = 403;
    await g.open(); await wait(6_000);
    console.log('C5', JSON.stringify([place(), letters(v), top(v), mockWorld.plans.p2.name]));
  });
  it('C6 the clock says "Saved" while the plan on the page came from the phone and the edits it keeps are not sent', async () => {
    const v = await open();
    await cut(true);
    await sets(v, '7'); await wait(2_000);
    await press(v.getByLabelText('Back')); await wait(1_000);
    await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: 'p2' }); });
    const seen: string[] = [];
    for (let i = 0; i < 60; i += 1) { await wait(100); const t = `${top(v)} / ${rowsOf(v)[0]?.sets}`; if (seen[seen.length - 1] !== t) seen.push(t); }
    console.log('C6', JSON.stringify(seen));
    expect(seen.filter((t) => /Saved/.test(t))).toEqual([]);
  });
});

describe('attack: the black band', () => {
  type Tabs = { Programs: undefined; Clients: undefined };
  const Tab = createBottomTabNavigator<Tabs>();
  const tabs = createNavigationContainerRef<Tabs>();
  const Programs = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Program">{() => null}</Stack.Screen>
      <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
    </Stack.Navigator>
  );
  async function openTabs() {
    client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
    const v = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
        <QueryClientProvider client={client}>
          <OfflineBanner />
          <NavigationContainer ref={tabs} initialState={{ index: 0, routes: [{ name: 'Programs', state: { index: 1, routes: [{ name: 'Program' }, { name: 'CoachWorkoutBuilder', params: { planId: 'p2' } }] } }, { name: 'Clients' }] }}>
            <Tab.Navigator screenOptions={{ headerShown: false }}>
              <Tab.Screen name="Programs" component={Programs} />
              <Tab.Screen name="Clients">{() => <Text>All clients</Text>}</Tab.Screen>
            </Tab.Navigator>
          </NavigationContainer>
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    await wait(600);
    return v;
  }
  it('D1 a day, and another tab at once: the band over the other tab does not speak of the workout', async () => {
    const v = await openTabs();
    await press(dayOf(v, 4)); await wait(1_000); await press(dayOf(v, 2)); await wait(1_000);
    await press(dayOf(v, 4));
    await act(async () => { tabs.navigate('Clients'); });
    await wait(1_500);
    await online(false); await wait(200);
    expect([!!v.queryByText('All clients'), band(v)]).toEqual([true, [OLD]]);
  });
  it('D2 another tab and back, without a day: the line follows', async () => {
    const v = await openTabs();
    await online(false); await wait(200);
    expect(band(v)).toEqual([NEW]);
    await act(async () => { tabs.navigate('Clients'); }); await wait(500);
    expect(band(v)).toEqual([OLD]);
    await act(async () => { tabs.navigate('Programs'); }); await wait(500);
    expect(band(v)).toEqual([NEW]);
    await act(async () => { authEvents.emit('logout'); }); await wait(200);
    await v.unmount();
    const other = await render(<SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}><OfflineBanner /></SafeAreaProvider>);
    await wait(300);
    expect(band(other)).toEqual([OLD]);
  });
});

describe('attack: more', () => {
  const bothRead = async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    return v;
  };
  it('E1 no connection for real: 7 typed, another day, back, the page shows 4, the coach types 9: the server gets 9', async () => {
    const v = await bothRead();
    await cut(true);
    await sets(v, '7');
    await press(dayOf(v, 4)); await wait(3_000);
    await press(dayOf(v, 2)); await wait(3_000);
    await sets(v, '9'); await wait(3_000);
    await cut(false); await wait(30_000);
    expect([mockWorld.plans.p2.exercises.map((r) => r.sets), rowsOf(v).map((r) => r.sets), top(v)]).toEqual([[9, 4], ['9', '4'], SAVED(2)]);
  });
  it('E2 no connection for real: 7 typed, two other days, back: another box is changed: both arrive', async () => {
    const v = await bothRead();
    await cut(true);
    await sets(v, '7');
    await press(dayOf(v, 4)); await wait(2_000); await sets(v, '5', 1);
    await press(dayOf(v, 2)); await wait(2_000);
    await sets(v, '8', 1); await wait(2_000);
    await press(dayOf(v, 4)); await wait(2_000);
    await cut(false); await wait(40_000);
    expect([2, 3].map((n) => mockWorld.plans[`p${n}`].exercises.map((r) => r.sets))).toEqual([[7, 8], [4, 5]]);
  });
  it('E3 no connection for real: a new name, another day, back: the strip and the page call the day the same', async () => {
    const v = await bothRead();
    await cut(true);
    await type(v, 'Plan name', 'Legs');
    await press(dayOf(v, 4)); await wait(2_000);
    const there = letters(v);
    await press(dayOf(v, 2)); await wait(2_000);
    const back = [nameBox(v), letters(v), top(v)];
    await cut(false); await wait(30_000);
    console.log('E3', JSON.stringify({ there, back, end: [nameBox(v), letters(v), mockWorld.plans.p2.name] }));
    expect(back[0]).toBe('Legs');
  });
  it('E4 taken back in time: a day, then the open day again: nothing opens, and the page works on', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(50); await press(dayOf(v, 2)); await wait(1_500);
    expect([place(), chosen(v), nav.getRootState().routes.length]).toEqual(['p2', 2, 2]);
    await openRow(v, 0);
    expect(v.queryByTestId('builder-exercise-done')).toBeTruthy();
  });
  it('E5 a server that learns to save the minutes while the phone keeps an older copy: typed minutes arrive', async () => {
    delete mockWorld.plans.p2.day_note;
    const v = await open();
    await press(v.getByLabelText('Back')); await wait(600);
    mockWorld.plans.p2.day_note = null;
    const g = gate(); mockWorld.read = g.wait;
    await act(async () => { nav.navigate('CoachWorkoutBuilder', { planId: 'p2' }); }); await wait(600);
    await openMenu(v); await line(v, 'minutes');
    await type(v, 'Estimated duration in minutes', '40');
    await g.open(); await wait(300);
    await press(v.getByTestId('menu-done')); await wait(4_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, !!v.queryByText(/about 40 min/)]).toEqual([40, true]);
  });
  it('E6 switched off: no strip, a change stays until Save changes, no word of saving, the old band', async () => {
    mockWorld.autosave = false;
    const v = await open();
    await type(v, 'Plan name', 'Legs'); await wait(3_000);
    await online(false); await wait(100);
    expect([mockWorld.sent, days(v).length, v.queryByText(/Saved|Saving/), band(v)]).toEqual([[], 0, null, [OLD]]);
    await online(true);
    await press(v.getByTestId('builder-save')); await wait(2_000);
    expect(mockWorld.plans.p2.name).toBe('Legs');
  });
  it('E7 how high the green top is while a day is read for the first time, and after', async () => {
    const v = await open();
    const high = () => { const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
      let page = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, 'builder-screen')) as unknown as Part;
      while (page.props.testID !== 'builder-screen') page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-screen'))!;
      const at = onPhone([page], { ...IPHONE, fontScale: 1 }).find((p) => p.part.props.testID === 'builder-masthead')!; return Math.round(at.y + at.height); };
    const before = high();
    const g = gate(); mockWorld.read = g.wait;
    await press(dayOf(v, 4)); await wait(1_000);
    const reading = [high(), days(v).length, !!v.queryByText('Strength foundations'), !!v.queryByText('Edit workout plan')];
    await g.open(); await wait(1_000);
    console.log('E7', JSON.stringify({ before, reading, after: high() }));
    expect(reading).toEqual([before, 7, true, false]);
  });
  it('E8 the app goes to the background in the moment of the tap on a day', async () => {
    const { AppState } = jest.requireActual('react-native');
    void AppState;
    const v = await open();
    await sets(v, '7');
    await together(() => fireEvent.press(dayOf(v, 4)), () => undefined);
    await v.unmount(); await wait(4_000);
    expect(mockWorld.plans.p2.exercises.map((r) => r.sets)).toEqual([7, 4]);
  });
  it('E9 every save is answered with a 500 for a while, three days are visited: all is saved when it is well again', async () => {
    const v = await open();
    mockWorld.refuse = 500;
    await sets(v, '7'); await press(dayOf(v, 4)); await wait(1_500);
    await sets(v, '8'); await press(dayOf(v, 6)); await wait(1_500);
    await sets(v, '9'); await wait(5_000);
    const said = top(v);
    mockWorld.refuse = 0; await wait(70_000);
    console.log('E9', said, JSON.stringify([2, 3, 4].map((n) => mockWorld.plans[`p${n}`].exercises[0].sets)));
    expect(said).not.toMatch(/Saved$/);
    await press(dayOf(v, 2)); await wait(5_000); await press(dayOf(v, 4)); await wait(5_000);
    expect([2, 3, 4].map((n) => mockWorld.plans[`p${n}`].exercises[0].sets)).toEqual([7, 8, 9]);
  });
  it('E2b no connection for real: 7 typed, another day, the coach stays there: 7 is sent when the line is back', async () => {
    const v = await bothRead();
    await cut(true);
    await sets(v, '7'); await press(dayOf(v, 4)); await wait(3_000);
    await cut(false); await wait(40_000);
    expect([place(), mockWorld.plans.p2.exercises.map((r) => r.sets)]).toEqual(['p3', [7, 4]]);
  });
  it('E2c as E2, and then the day is opened again: both arrive', async () => {
    const v = await bothRead();
    await cut(true);
    await sets(v, '7');
    await press(dayOf(v, 4)); await wait(2_000);
    await press(dayOf(v, 2)); await wait(2_000);
    await sets(v, '8', 1); await wait(2_000);
    await press(dayOf(v, 4)); await wait(2_000);
    await cut(false); await wait(40_000);
    const before = mockWorld.plans.p2.exercises.map((r) => r.sets);
    await press(dayOf(v, 2)); await wait(8_000);
    console.log('E2c', JSON.stringify([before, mockWorld.plans.p2.exercises.map((r) => r.sets), rowsOf(v).map((r) => r.sets), top(v)]));
    expect(mockWorld.plans.p2.exercises.map((r) => r.sets)).toEqual([7, 8]);
  });
  it('E2d the day is opened while there is no line, looked at, and left: what was typed before is sent when it is back', async () => {
    const v = await bothRead();
    await cut(true);
    await sets(v, '7'); await press(dayOf(v, 4)); await wait(2_000);
    await press(dayOf(v, 2)); await wait(2_000);
    await press(dayOf(v, 4)); await wait(2_000);
    await cut(false); await wait(40_000);
    expect([place(), mockWorld.plans.p2.exercises.map((r) => r.sets)]).toEqual(['p3', [7, 4]]);
  });
  it('E10 minutes for an older server, the sheet closed beside it and not with "Done": sent once', async () => {
    delete mockWorld.plans.p2.day_note;
    const v = await open();
    await openMenu(v); await line(v, 'minutes');
    await type(v, 'Estimated duration in minutes', '45');
    await press(v.getAllByLabelText('Close')[0]); await wait(2_000);
    expect([mockWorld.patched, !!v.queryByText(/about 45 min/)]).toEqual([[['p2', { duration_estimate_minutes: 45 }]], true]);
  });
  it('E11 minutes for an older server, "Done" and another day at once: they are in their own day', async () => {
    delete mockWorld.plans.p2.day_note; delete mockWorld.plans.p3.day_note;
    const v = await open();
    await openMenu(v); await line(v, 'minutes');
    await type(v, 'Estimated duration in minutes', '45');
    await press(v.getByTestId('menu-done')); await wait(400);
    await press(dayOf(v, 4)); await wait(3_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, mockWorld.plans.p3.duration_estimate_minutes]).toEqual([45, 55]);
  });
  it('E12 Android: the Back key closes the sheet, not the workout', async () => {
    as('android');
    const v = await open();
    await openMenu(v);
    const up = mockPhone.up as unknown as { props: { onRequestClose?: () => void } } | null;
    await act(async () => { up?.props.onRequestClose?.(); }); await wait(600);
    expect([v.queryByTestId('builder-menu'), place()]).toEqual([null, 'p2']);
    await press(dayOf(v, 4)); await wait(1_000);
    expect(place()).toBe('p3');
  });
});
void [IPHONE, bar, mast, chosen, metaSent, size, onPhone, openRow, ScrollView, TextInput, View, AccessibilityInfo, DeviceEventEmitter, AutosaveStatusPill, as, lightTokens] as unknown as Placed;
