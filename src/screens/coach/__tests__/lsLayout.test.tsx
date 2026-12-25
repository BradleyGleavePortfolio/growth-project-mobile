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
  const hear = new Set<Function>();
  let now = { isConnected: true, isInternetReachable: true };
  const it = {
    __setState: (next: object) => { now = { ...now, ...next }; [...hear].forEach((fn) => fn(now)); },
    fetch: async () => now,
    addEventListener: (fn: Function) => { hear.add(fn); fn(now); return () => { hear.delete(fn); }; },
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


describe('on the phone, answers', () => {
  const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
  const [end, wide] = [(p: Placed) => p.y + p.height, (p: Placed) => p.x + p.width];
  const laid = (v: Drawn, phone: Phone, fontScale: number) => {
    let page = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, 'builder-screen')) as unknown as Part;
    while (page.props.testID !== 'builder-screen') page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-screen'))!;
    return onPhone([page], { ...phone, fontScale });
  };
  const sizes: [number, number, number][] = [[390, 844, 1], [390, 844, 2], [375, 667, 1], [375, 667, 1.3], [375, 667, 2], [360, 640, 1], [360, 640, 1.3], [320, 568, 1], [320, 568, 1.3], [320, 568, 2]];
  it.each(sizes)('L1 %d by %d, text times %d: Undo without an answer, far down and at the top: "Check again" is in sight over the tab bar', async (width, height, fontScale) => {
    const phone = { width, height, top: 20, bottom: 0 };
    await size(phone, fontScale);
    const v = await open(undefined, phone);
    await type(v, 'Plan name', 'Legs'); await wait(3_000);
    mockWorld.undo = 500;
    await press(v.getByLabelText('Undo last change')); await wait(1_000);
    const seen = async (y: number) => {
      await act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { height: 2_000, width }, layoutMeasurement: { height: 600, width } } }); });
      const all = laid(v, phone, fontScale);
      const again = all.find((p) => p.part.props.accessibilityLabel === 'Check again')!;
      const barAt = all.find((p) => p.part.props.testID === 'builder-bar')!;
      const page = all.find((p) => p.part.props.testID === 'builder-page')!;
      return { again: [Math.round(again.y), Math.round(end(again)), Math.round(again.height)], bar: Math.round(end(barAt)), page: Math.round(page.height), out: all.filter((p) => p.part.type === 'Text' && p.width > 0 && (p.x < 0 || wide(p) > width)).map((p) => wordsOf(p.part)) };
    };
    const [far, atTop] = [await seen(400), await seen(0)];
    console.log('L1', width, height, fontScale, JSON.stringify({ far, atTop }));
    expect([far.again[1] <= height - 60, far.again[2] >= 44, far.out, atTop.out]).toEqual([true, true, [], []]);
    if (fontScale < 2) expect(atTop.again[1]).toBeLessThanOrEqual(height - 60);
  });
  it.each(sizes)('L2 %d by %d, text times %d: without a connection and without room on the phone: the days stand whole and a row or the way to it is there', async (width, height, fontScale) => {
    const phone = { width, height, top: 20, bottom: 0 };
    await size(phone, fontScale);
    const v = await open(undefined, phone);
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('no room'));
    await cut(true); await type(v, 'Plan name', 'Legs'); await wait(3_000);
    const all = laid(v, phone, fontScale);
    const seven = all.filter((p) => /^builder-day-\d$/.test(String(p.part.props.testID)));
    const mastAt = all.find((p) => p.part.props.testID === 'builder-masthead')!;
    console.log('L2', width, height, fontScale, top(v), Math.round(end(mastAt)));
    expect([seven.length, new Set(seven.map((d) => Math.round(d.y))).size, seven.filter((d) => d.x < 0 || wide(d) > width || d.width < 43.5)]).toEqual([7, 1, []]);
    expect(all.filter((p) => p.part.type === 'Text' && p.width > 0 && (p.x < 0 || wide(p) > width)).map((p) => wordsOf(p.part))).toEqual([]);
  });
  it('L3 Ask AI on a new workout that cannot be saved: it says so in sight, the picks stay, no second workout', async () => {
    const v = await open({});
    await type(v, 'Plan name', 'Push day');
    await press(v.getByTestId('builder-add')); await tick(v, SQUAT); await press(v.getByTestId('picker-add')); await wait(600);
    mockWorld.down = true;
    await openMenu(v); await line(v, 'ai'); await wait(2_000);
    const said = v.queryByTestId('ai-save-error');
    expect([!!said, rowsOf(v).length, nameBox(v), top(v)]).toEqual([true, 1, 'Push day', 'Not saved yet']);
    mockWorld.down = false;
    await openMenu(v); await line(v, 'ai'); await wait(3_000);
    expect([new Set(mockWorld.keys).size, mockWorld.plans.made?.name, !!v.queryByTestId('ai-builder-sheet'), top(v)]).toEqual([1, 'Push day', true, 'Saved']);
  });
  it('L4 Ask AI on a new workout over a slow line, another tab of the app meanwhile, and a second tap: made once', async () => {
    const v = await open({});
    await type(v, 'Plan name', 'Push day');
    await press(v.getByTestId('builder-add')); await tick(v, SQUAT); await press(v.getByTestId('picker-add')); await wait(600);
    const g = gate(); mockWorld.make = g.wait;
    await openMenu(v); await line(v, 'ai'); await wait(500);
    await press(v.getByTestId('builder-save'));
    await openMenu(v); const l = v.queryByTestId('menu-ai'); if (l) await press(l); await wait(500);
    await g.open(); await wait(3_000);
    expect([mockWorld.keys.length, top(v)]).toEqual([1, 'Saved']);
  });
});
void [IPHONE, bar, mast, chosen, metaSent, size, onPhone, openRow, ScrollView, TextInput, View, AccessibilityInfo, DeviceEventEmitter, AutosaveStatusPill, as, lightTokens] as unknown as Placed;
