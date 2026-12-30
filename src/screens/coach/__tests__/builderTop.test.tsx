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
import { noAnswer } from '../../../testSupport/romanAnswers';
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
/** `refuse`: what a save is answered with (-1: nothing comes back), `why`: its message. `after` and `read`: what a save and a read of a workout wait for.
 * `dark`: no line, so a read is not answered either. `wire`: every request about a workout, in its order. */
const mockWorld = { why: '', plans: {} as Record<string, Plan>, heads: {} as Record<string, number>, program: 'ok' as 'ok' | 'never' | 404, refuse: 0, after: undefined as Promise<void> | undefined, read: undefined as Promise<void> | undefined, undo: 200, dark: false, wire: [] as string[], sent: [] as [string, { op: string }[]][], patched: [] as [string, object][], asked: [] as string[], made: [] as object[], autosave: true, ai: 'on' as 'on' | null };
const mockTok = (id: string) => (0xabc000 + (mockWorld.heads[id] ?? 0)).toString(16).padStart(16, '0');
jest.mock('../../../services/api', () => {
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const fail = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, ...(status ? { response: { status, data, headers: {} } } : { code: 'ERR_NETWORK' }) }));
  const idOf = (url: string) => /workout-plans\/([^/]+)/.exec(url)?.[1] ?? '';
  const saved = (id: string, at: object = { saved_at: '2026-12-25T00:00:00.000Z' }) => { mockWorld.heads[id] = (mockWorld.heads[id] ?? 0) + 1; return { data: { head_revision_index: mockWorld.heads[id], lock_token: mockTok(id), ...at } }; };
  return { __esModule: true, default: {
    get: async (url: string) => {
      mockWorld.asked.push(url);
      if (idOf(url)) mockWorld.wire.push(`GET ${idOf(url)}`);
      if (mockWorld.dark) return fail(0);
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
      if (body.ops) mockWorld.wire.push(`PATCH ${plan.id} ${body.lock_token === mockTok(plan.id) ? 'fresh' : 'old'} ${body.ops.map((o) => `${o.op} ${JSON.stringify(o.meta ?? [o.row_id, o.payload?.sets])}`).join(', ')}`);
      if (!url.endsWith('/autosave')) {
        mockWorld.patched.push([plan.id, copy(body)]);
        if (mockWorld.refuse) return fail(mockWorld.refuse);
        return { data: copy(Object.assign(plan, body)) };
      }
      await mockWorld.after;
      if (mockWorld.refuse === -1 || mockWorld.dark) return fail(0);
      if (mockWorld.refuse) return fail(mockWorld.refuse, { code: 'x', message: mockWorld.why });
      if (body.lock_token !== mockTok(plan.id)) return fail(409, { code: 'autosave_lock_stale', head_revision_index: mockWorld.heads[plan.id] ?? 0, lock_token: mockTok(plan.id) });
      mockWorld.sent.push([plan.id, copy(body.ops)]);
      for (const { op, meta, row_id, payload } of body.ops) {
        if (op === 'plan_meta') Object.assign(plan, meta);
        if (op === 'remove_exercise') plan.exercises = plan.exercises.filter((r) => r.id !== row_id);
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
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => (mockWorld.ai ? { state: mockWorld.ai, create: true, edit: true, label: '', credits: { remaining_pct: 80, resets_at: null } } : null),
  propose: (ask: object) => mockRoman.propose(ask), apply: (id: string, ids: string[]) => mockRoman.apply(id, ids), discard: (id: string) => mockRoman.discard(id) } }));
/** ASK-ROMAN-BESIDE-M: what Roman answers. */
const mockRoman = { propose: jest.fn(), apply: jest.fn(), discard: jest.fn() };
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
async function open(params: object = { planId: 'p2' }, phone: Phone = IPHONE, over: 'SupportInbox'[] = []): Promise<Drawn> {
  client = new QueryClient({ defaultOptions: { queries: { ...appClient.getDefaultOptions().queries, retry: false } } });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <OfflineBanner />
        <NavigationContainer ref={nav} initialState={{ index: 1 + over.length, routes: [{ name: 'Program' }, { name: 'CoachWorkoutBuilder', params }, ...over.map((name) => ({ name }))] }}>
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
  Object.assign(mockWorld, { plans: Object.fromEntries(plans.map((p) => [p.id, p])), heads: {}, program: 'ok', refuse: 0, after: undefined, read: undefined, undo: 200, dark: false, wire: [], sent: [], patched: [], asked: [], made: [], autosave: true, ai: 'on' });
});
afterEach(async () => {
  await online(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});

/** The phone's own page of the route on top. */
const nativePage = (v: Drawn): Record<string, any> => {
  const key = nav.getCurrentRoute()?.key;
  const root = v.root as unknown as { props: Record<string, any>; queryAll: (match: (n: { props: Record<string, any> }) => boolean) => { props: Record<string, any> }[] };
  return root.queryAll((n) => n.props?.screenId === key && n.props?.stackAnimation !== undefined)[0]?.props ?? {};
};

describe('the green top', () => {
  it('a day of a program: its program in the bar, its name in the serif with no label in sight, "Week 3, Day 2, Saved" and the seven days', async () => {
    const v = await open();
    const program = bar(v).getByText('Strength foundations');
    expect([program.props.accessibilityRole, flat(program).fontFamily, flat(program).fontSize]).toEqual(['header', 'Inter_600SemiBold', 16]);
    expect(bar(v).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Back', 'Undo last change', 'Workout actions']);
    const name = mast(v).getByLabelText('Plan name');
    expect(flat(name)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 32, color: lightTokens.textOnAccent });
    expect([flat(name).borderBottomWidth ?? 0, mast(v).queryByText('Plan name'), name.props.value]).toEqual([0, null, 'Full body A']);
    expect([wordsOf(state(v)), state(v).props.accessibilityLabel]).toEqual(['Week 3 \u00b7 Day 2 \u00b7 Saved', 'Week 3, Day 2, Saved']);
    expect([letters(v), chosen(v), v.getByText('Days', HIDDEN).props.accessibilityElementsHidden]).toEqual(['U|A||B||C|', 2, true]);
    expect(days(v).map((d) => [d.props.accessibilityLabel, d.props.accessibilityRole])).toEqual([
      ['Day 1, Upper', 'button'], ['Day 2, Full body A', 'button'], ['Day 3, rest day', undefined], ['Day 4, Full body B', 'button'], ['Day 5, rest day', undefined], ['Day 6, Full body C', 'button'], ['Day 7, rest day', undefined],
    ]);
    expect(['Edit workout plan', 'Ask Roman', 'Undo', 'Redo', 'History', 'Type'].map((w) => v.queryByText(w))).toEqual(Array(6).fill(null));
  });
  it.each([
    ['a saved workout', { planId: 'p6' }, 'Edit workout plan', 'Saved'], ['a new one', {}, 'New workout plan', 'Not saved yet'],
    ['a client\'s copy, also one that names a program', { planId: 'p2', clientId: 'c1', clientName: 'Jordan Reyes' }, 'Edit workout plan', 'Saved'],
  ])('%s: no program, no week and no strip, and nobody is asked for one', async (_what, params, title, words) => {
    const v = await open(params);
    expect([!!bar(v).getByText(title), state(v).props.accessibilityLabel, days(v).length, v.queryByText('Days', HIDDEN)]).toEqual([true, words, 0, null]);
    expect(mockWorld.asked.filter((url) => /coach\/programs/.test(url))).toEqual([]);
  });
  it('while the program is read its room is kept and says nothing; one that cannot be read leaves no strip and no gap', async () => {
    mockWorld.program = 'never';
    const v = await open();
    const room = v.getByTestId('builder-days', HIDDEN);
    expect([!!bar(v).getByText('Edit workout plan'), wordsOf(state(v)), room.props.accessibilityElementsHidden, flat(room).opacity]).toEqual([true, 'Week 3 \u00b7 Day 2 \u00b7 Saved', true, 0]);
    await v.unmount();
    mockWorld.program = 404;
    const w = await open();
    expect([!!bar(w).getByText('Edit workout plan'), wordsOf(state(w)), w.queryByTestId('builder-days', HIDDEN)]).toEqual([true, 'Week 3 \u00b7 Day 2 \u00b7 Saved', null]);
  });
  it('"Saving" from the first letter to the server\'s answer, then "Saved" for good; a refused save never says "Saved"', async () => {
    let answer: () => void = () => undefined;
    mockWorld.after = new Promise((done) => { answer = done; });
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    expect([wordsOf(state(v)), letters(v)]).toEqual(['Week 3 \u00b7 Day 2 \u00b7 Saving', 'U|L||B||C|']);
    await wait(2_000);
    expect(wordsOf(state(v))).toBe('Week 3 \u00b7 Day 2 \u00b7 Saving');
    await act(async () => { answer(); });
    await wait(10_000);
    expect(wordsOf(state(v))).toBe('Week 3 \u00b7 Day 2 \u00b7 Saved');
    mockWorld.refuse = 403;
    await type(v, 'Plan name', 'Legs and back');
    await wait(3_000);
    expect(state(v).props.accessibilityLabel).toBe('Not saved \u2014 no edit access');
    expect([!!mast(v).getByText('Week 3 \u00b7 Day 2'), !!mast(v).getByTestId('mwb-autosave-refusal'), mast(v).queryByText(/Saved$/)]).toEqual([true, true, null]);
  });
  it('without a connection the line says it in the pill\'s own words, on a second line when it must, and a tap there tries again', async () => {
    const v = await open();
    await online(false);
    mockWorld.refuse = -1;
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect(wordsOf(state(v))).toBe('Week 3 \u00b7 Day 2 \u00b7 Offline \u2014 saved on device, will sync');
    expect(state(v).props).toMatchObject({ accessibilityRole: 'button', accessibilityHint: 'Tap to retry syncing now' });
    expect([flat(state(v)).minHeight, flat(mast(v).getByText(/Offline/)).color]).toEqual([44, lightTokens.textOnMastheadMuted]);
    mockWorld.refuse = 0;
    await online(true);
    await press(state(v));
    await wait(3_000);
    expect([mockWorld.plans.p2.name, wordsOf(state(v))]).toEqual(['Legs', 'Week 3 \u00b7 Day 2 \u00b7 Saved']);
  });
  it('while the name is empty nothing says "Saved": on a day the place alone, on a saved workout nothing; the empty name is not sent', async () => {
    const v = await open();
    await type(v, 'Plan name', ' ');
    expect(mast(v).getByText(/^Week/).props.children).toBe('Week 3 \u00b7 Day 2');
    // Another change is saved as ever: the line beside the empty name says nothing of it, and the old name does not come back into the box.
    let land: () => void = () => undefined;
    mockWorld.after = new Promise<void>((done) => { land = done; });
    await typeOn(v, 'Sets', '6', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await wait(1_500);
    expect(!!v.queryByTestId('mwb-autosave-pill')).toBe(false);
    await act(async () => { land(); });
    await wait(3_000);
    expect([mockWorld.plans.p2.exercises[0].sets, v.getByLabelText('Plan name').props.value]).toEqual([6, ' ']);
    await online(false); // nor that a change waits for the line; the black band says that
    mockWorld.dark = true;
    await typeOn(v, 'Sets', '7', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await wait(3_000);
    expect([!!v.queryByTestId('mwb-autosave-pill'), mast(v).getByText(/^Week/).props.children]).toEqual([false, 'Week 3 \u00b7 Day 2']);
    mockWorld.dark = false;
    await online(true);
    await wait(6_000);
    expect([v.queryByTestId('mwb-autosave-pill'), mast(v).getByText(/^Week/).props.children, metaSent()]).toEqual([null, 'Week 3 \u00b7 Day 2', []]);
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect([wordsOf(state(v)), metaSent()]).toEqual(['Week 3 \u00b7 Day 2 \u00b7 Saved', [['p2', { name: 'Legs' }]]]);
    await v.unmount();
    const w = await open({ planId: 'p6' });
    await type(w, 'Plan name', '');
    await wait(1_500);
    expect([w.queryByTestId('mwb-autosave-pill'), mast(w).queryByText(/Sav/)]).toEqual([null, null]);
  });
  it('with autosave switched off nothing is said to be saved, and "Save changes" saves', async () => {
    mockWorld.autosave = false;
    const v = await open();
    expect([!!mast(v).getByText('Week 3 \u00b7 Day 2'), v.queryByTestId('mwb-autosave-pill'), days(v).length, bar(v).queryByLabelText('Undo last change'), v.getByTestId('builder-save').props.accessibilityLabel]).toEqual([true, null, 0, null, 'Save changes']);
  });
  it('Undo from far down the list: its answer stands in the bar, where the arrow is; at the top it stands under the line', async () => {
    await size(IPHONE, 1); // beside Roman, on a wide page, the head does not scroll away
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    const scroll = (y: number) => act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { height: 2_000, width: 390 }, layoutMeasurement: { height: 600, width: 390 } } }); });
    await scroll(400);
    mockWorld.undo = 500;
    await press(v.getByLabelText('Undo last change'));
    await wait(1_000);
    const fixed = within(v.getByTestId('builder-bar'));
    expect([!!fixed.getByLabelText('Check again'), mast(v).queryByLabelText('Check again')]).toEqual([true, null]);
    await scroll(0);
    expect([!!mast(v).getByLabelText('Check again'), fixed.queryByLabelText('Check again')]).toEqual([true, null]);
  });
});

describe('the days', () => {
  it('a tap opens that day in the place of this one; Back is still the program; a rest day and the open day open nothing', async () => {
    const v = await open();
    const replace = jest.fn();
    nav.addListener('state', replace);
    await press(dayOf(v, 3));
    await press(dayOf(v, 2));
    await wait(1_000);
    expect(replace).not.toHaveBeenCalled();
    await press(dayOf(v, 4));
    expect(chosen(v)).toBe(4); // at once
    await wait(1_000);
    expect([place(), v.getByLabelText('Plan name').props.value, wordsOf(state(v)), chosen(v), nav.getRootState().routes.map((r) => r.name)]).toEqual(['p3', 'Full body B', 'Week 3 \u00b7 Day 4 \u00b7 Saved', 4, ['Program', 'CoachWorkoutBuilder']]);
    await press(v.getByLabelText('Back'));
    await wait(600);
    expect(nav.getCurrentRoute()?.name).toBe('Program');
  });
  it('a number typed right before the tap is on the server, in its own day and in no other', async () => {
    const v = await open();
    await typeOn(v, 'Sets', '6', 1);
    await press(v.getByTestId('builder-exercise-done'));
    await press(dayOf(v, 4));
    await wait(4_000);
    expect([place(), mockWorld.plans.p2.exercises[1].sets, mockWorld.plans.p3.exercises[1].sets, new Set(mockWorld.sent.map(([id]) => id))]).toEqual(['p3', 6, 4, new Set(['p2'])]);
    await press(dayOf(v, 2));
    await wait(1_000);
    expect([place(), rowsOf(v)[1].sets]).toEqual(['p2', '6']);
  });
  it('the save of this day starts before the next one opens', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await press(dayOf(v, 4));
    await wait(100);
    expect([place(), metaSent()]).toEqual(['p2', [['p2', { name: 'Legs' }]]]);
  });
  /** Sets and a new name typed without a connection, then the next day; the line is still gone. */
  const typedInTheDark = async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000); // both days have been read
    await press(dayOf(v, 2)); await wait(1_000);
    await online(false);
    mockWorld.dark = true;
    await typeOn(v, 'Sets', '7', 0);
    await press(v.getByTestId('builder-exercise-done'));
    await type(v, 'Plan name', 'Legs');
    await press(dayOf(v, 4));
    await wait(6_000);
    expect(place()).toBe('p3');
    return v;
  };
  it('without a connection it is kept on the phone, and stands there when the day is opened again, in the words of the line too', async () => {
    const v = await typedInTheDark();
    await press(dayOf(v, 2));
    await wait(1_000);
    expect([rowsOf(v)[0].sets, rowsOf(v)[1].sets, v.getByLabelText('Plan name').props.value, letters(v), wordsOf(state(v))]).toEqual(['7', '4', 'Legs', 'U|L||B||C|', 'Week 3 \u00b7 Day 2 \u00b7 Offline \u2014 saved on device, will sync']);
    // Typed on top of it, and opened once more: both are there.
    await typeOn(v, 'Sets', '9', 1);
    await press(v.getByTestId('builder-exercise-done'));
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    expect([rowsOf(v)[0].sets, rowsOf(v)[1].sets, v.getByLabelText('Plan name').props.value]).toEqual(['7', '9', 'Legs']);
    mockWorld.dark = false;
    await online(true);
    await wait(8_000);
    expect([mockWorld.plans.p2.name, mockWorld.plans.p2.exercises.map((r) => r.sets), mockWorld.plans.p3.exercises.map((r) => r.sets), wordsOf(state(v))]).toEqual(['Legs', [7, 9], [4, 4], 'Week 3 \u00b7 Day 2 \u00b7 Saved']);
  });
  it('what is typed before the phone has found what it kept stays on top of it', async () => {
    const v = await typedInTheDark();
    const kept = new Map(await Promise.all((await AsyncStorage.getAllKeys()).map(async (key) => [key, await AsyncStorage.getItem(key)] as const)));
    const read = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => { await new Promise((done) => { setTimeout(done, 600); }); return kept.get(key) ?? null; });
    await press(dayOf(v, 2)); await wait(400);
    expect(rowsOf(v).map((r) => r.sets)).toEqual(['4', '4']);
    await typeOn(v, 'Sets', '9', 1);
    await wait(1_000);
    read.mockRestore();
    expect([rowsOf(v).map((r) => r.sets), v.getByLabelText('Plan name').props.value, !!v.queryByTestId('builder-exercise')]).toEqual([['7', '9'], 'Legs', true]);
  });
  it('an exercise that was added is there again too, once, on the page and on the server', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    await press(v.getByTestId('builder-add')); await wait(100);
    await tick(v, 'seed:pull-001');
    mockWorld.dark = true; // the line goes between the tick and the tap
    await press(v.getByTestId('picker-add')); await wait(400);
    await online(false);
    await press(dayOf(v, 4)); await wait(3_000);
    for (const again of [1, 2]) {
      await press(dayOf(v, 2)); await wait(1_000);
      expect([again, rowsOf(v).length]).toEqual([again, 3]);
      await press(dayOf(v, 4)); await wait(1_000);
    }
    await press(dayOf(v, 2)); await wait(1_000);
    mockWorld.dark = false;
    await online(true);
    await wait(8_000); // the wait of a save that goes again has chance in it: 4.75 seconds at most of 100
    expect([rowsOf(v).length, mockWorld.plans.p2.exercises.map((r) => r.exercise_external_id)]).toEqual([3, [SQUAT, BENCH, 'seed:pull-001']]);
  });
  it('an exercise that was added is no new change when its day is opened again: nothing is written on the phone, and nothing is sent', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    await press(v.getByTestId('builder-add')); await wait(100);
    await tick(v, 'seed:pull-001');
    mockWorld.dark = true;
    await press(v.getByTestId('picker-add')); await wait(400);
    await online(false);
    await press(dayOf(v, 2)); await wait(3_000);
    await typeOn(v, 'Sets', '7', 0); // the other day keeps a number
    await press(v.getByTestId('builder-exercise-done')); await wait(3_000);
    const kept = async () => (await AsyncStorage.getAllKeys()).filter((key) => /mirror/.test(key)).sort().map(async (key) => AsyncStorage.getItem(key));
    const again = async (day: number) => { mockWorld.wire = []; await press(dayOf(v, day)); await wait(6_000); return mockWorld.wire.filter((one) => !one.startsWith('GET')); };
    await again(4);
    const before = await Promise.all(await kept());
    expect(before).toHaveLength(2);
    expect([await again(2), await again(4), rowsOf(v).length, await again(2)]).toEqual([[], [], 3, []]);
    expect(await Promise.all(await kept())).toEqual(before);
  });
  it('an exercise that was added and saved, then changed without a connection: once, with what was typed last', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    await press(v.getByTestId('builder-add')); await wait(100);
    await tick(v, 'seed:pull-001');
    await press(v.getByTestId('picker-add')); await wait(4_000);
    expect(mockWorld.plans.p2.exercises).toHaveLength(3);
    await online(false);
    mockWorld.dark = true;
    await typeOn(v, 'Sets', '7', 2);
    await press(v.getByTestId('builder-exercise-done'));
    await press(dayOf(v, 4)); await wait(3_000);
    await press(dayOf(v, 2)); await wait(1_000);
    expect(rowsOf(v).map((r) => r.sets)).toEqual(['4', '4', '7']);
    await typeOn(v, 'Sets', '9', 0);
    await press(v.getByTestId('builder-exercise-done'));
    mockWorld.dark = false;
    await online(true);
    await wait(8_000);
    expect([rowsOf(v).map((r) => r.sets), mockWorld.plans.p2.exercises.map((r) => [r.exercise_external_id, r.sets])]).toEqual([['9', '4', '7'], [[SQUAT, 9], [BENCH, 4], ['seed:pull-001', 7]]]);
  });
  it('what a tablet changed meanwhile on another exercise stays: only what was typed here is the coach\'s', async () => {
    const v = await typedInTheDark();
    Object.assign(mockWorld.plans.p2.exercises[1], { sets: 8 });
    mockWorld.heads.p2 = (mockWorld.heads.p2 ?? 0) + 1;
    await press(dayOf(v, 2)); await wait(1_000);
    expect(rowsOf(v).map((r) => r.sets)).toEqual(['7', '4']);
    mockWorld.dark = false;
    await online(true);
    await wait(8_000);
    expect([rowsOf(v).map((r) => r.sets), mockWorld.plans.p2.exercises.map((r) => r.sets)]).toEqual([['7', '8'], [7, 8]]);
  });
  it('an exercise that was taken out stays out, on the page and on the server', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    await online(false);
    mockWorld.dark = true;
    await openRow(v, 1);
    await press(v.getByText('Remove from this day')); await wait(600);
    expect(rowsOf(v)).toHaveLength(1);
    for (const again of [1, 2]) {
      await press(dayOf(v, 4)); await wait(1_000);
      await press(dayOf(v, 2)); await wait(1_000);
      expect([again, rowsOf(v).length]).toEqual([again, 1]);
    }
    mockWorld.dark = false;
    await online(true);
    await wait(8_000);
    expect([rowsOf(v).length, mockWorld.plans.p2.exercises.map((r) => r.exercise_external_id)]).toEqual([1, [SQUAT]]);
  });
  it('with a line again the same requests go, in the same order, as before the page showed what the phone has kept', async () => {
    const v = await typedInTheDark();
    mockWorld.wire = [];
    await press(dayOf(v, 2));
    await wait(1_000);
    expect(mockWorld.wire.filter((one) => !one.startsWith('GET'))).toEqual([]); // read again now and then, and nothing is sent
    mockWorld.wire = [];
    mockWorld.dark = false;
    await online(true);
    await wait(8_000);
    // As they went at a5ae3589, one by one: a read, a save that learns the newest state, a read of it, the same save on top of it, a read.
    const steps = `plan_meta {"name":"Legs"}, upsert_exercise ["${mockWorld.plans.p2.exercises[0].id}",7]`;
    expect(mockWorld.wire).toEqual(['GET p2', `PATCH p2 old ${steps}`, 'GET p2', `PATCH p2 fresh ${steps}`, 'GET p2']);
  });
  it('quick taps on three days open the last one, once', async () => {
    const v = await open();
    const opened: unknown[] = [];
    nav.addListener('state', () => { opened.push(place()); });
    for (const n of [1, 4, 6]) { await press(dayOf(v, n)); await wait(50); }
    await wait(1_500);
    expect([opened, place(), chosen(v)]).toEqual([['p4'], 'p4', 6]);
  });
  it('a new name is in the strip of the next day at once, and the page of the program has it too', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await press(dayOf(v, 4));
    await wait(300);
    expect([place(), letters(v), dayOf(v, 2).props.accessibilityLabel]).toEqual(['p3', 'U|L||B||C|', 'Day 2, Legs']);
    await wait(4_000);
    expect([letters(v), mockWorld.plans.p2.name]).toEqual(['U|L||B||C|', 'Legs']);
    expect((client.getQueryData(['coach', 'programs', 'detail', 'prog']) as { days: { name: string }[] }).days[1].name).toBe('Legs');
  });
  it.each([['refused', 403, 'Not saved \u2014 no edit access'], ['read only until Undo has its answer', 0, null]])('a day that is %s stays, and says so', async (what, refuse, pill) => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    mockWorld.refuse = refuse;
    await wait(3_000);
    if (!pill) { mockWorld.undo = 500; await press(v.getByLabelText('Undo last change')); await wait(1_000); }
    await press(dayOf(v, 4));
    await wait(1_000);
    expect([place(), chosen(v)]).toEqual(['p2', 2]);
    if (pill) expect(state(v).props.accessibilityLabel).toBe(pill); else expect(v.getByLabelText('Check again')).toBeTruthy();
    expect(what).toBeTruthy();
  });
  it('refused while the tap waits: the day stays open and says so', async () => {
    let answer: () => void = () => undefined;
    mockWorld.after = new Promise((done) => { answer = done; });
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await wait(1_000);
    mockWorld.refuse = 403;
    await press(dayOf(v, 4));
    await act(async () => { answer(); });
    await wait(1_000);
    expect([place(), chosen(v), state(v).props.accessibilityLabel]).toEqual(['p2', 2, 'Not saved \u2014 no edit access']);
  });
  it("COPY-WEEK-M (C1 of LO, C5 of LS): a 404 that is not the server's own word on this workout keeps today's words", async () => {
    const v = await open();
    Object.assign(mockWorld, { refuse: 404, why: 'Cannot PATCH /workout-plans/p2/autosave' });
    await type(v, 'Plan name', 'Legs and back');
    await wait(3_000);
    expect([wordsOf(state(v)), mast(v).queryByTestId('mwb-autosave-refusal')]).toEqual(['Week 3 \u00b7 Day 2 \u00b7 Offline \u2014 saved on device, will sync', null]);
  });
  it('COPY-WEEK-M: a workout that was removed on another phone says so, and the other days still open', async () => {
    const v = await open();
    Object.assign(mockWorld, { refuse: 404, why: 'Workout plan not found' });
    await type(v, 'Plan name', 'Legs and back');
    await wait(3_000);
    expect([state(v).props.accessibilityLabel, !!mast(v).getByTestId('mwb-autosave-refusal')]).toEqual(['Not saved \u2014 workout removed', true]);
    await press(dayOf(v, 4));
    await wait(1_000);
    expect(place()).not.toBe('p2');
  });
  it('COPY-WEEK-M beside BUILDER-TOP-2-M: a removed workout says so with an empty name too, and keeps nobody from the other days when the phone has no room for what was typed', async () => {
    const v = await open();
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('no room'));
    Object.assign(mockWorld, { refuse: 404, why: 'Workout plan not found' });
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    await type(v, 'Plan name', ' ');
    await wait(1_500);
    expect([v.queryByTestId('mwb-autosave-pill')?.props.accessibilityLabel, !!mast(v).queryByTestId('mwb-autosave-refusal')]).toEqual(['Not saved \u2014 workout removed', true]);
    await press(dayOf(v, 4));
    await wait(1_000);
    expect(place()).toBe('p3');
  });
  it('a tap that lands on a day while the history is open does nothing', async () => {
    const v = await open();
    await openMenu(v);
    await line(v, 'history');
    expect(v.getByTestId('revision-history-sheet')).toBeTruthy();
    await press(dayOf(v, 4));
    await wait(1_000);
    expect([place(), chosen(v)]).toEqual(['p2', 2]);
  });
  const look = (v: Drawn) => ({
    top: JSON.stringify([!!bar(v).queryByText('Strength foundations'), letters(v), chosen(v), flat(v.getByTestId('builder-days', HIDDEN)).opacity ?? 1]),
    words: `${v.getByLabelText('Plan name').props.value}: ${(mast(v).queryAllByText(/Day \d/).map(wordsOf))[0]}`,
  });
  it.each([['still being read', false], ['not to be had without a connection', true]])('a day the phone has never read, %s: its program, the strip, its place and its name stand there from the tap on, and nothing slides', async (_what, dark) => {
    const v = await open();
    let read: () => void = () => undefined;
    mockWorld.read = new Promise((done) => { read = done; });
    if (dark) { mockWorld.dark = true; await online(false); }
    await press(dayOf(v, 4));
    const [seen, slides] = [[] as ReturnType<typeof look>[], [] as (string | undefined)[]];
    for (let at = 0; at < 1_500; at += 50) {
      seen.push(look(v));
      if (place() === 'p3') slides.push(nativePage(v).stackAnimation);
      await wait(50);
    }
    expect([...new Set(seen.map((one) => one.top))]).toEqual([JSON.stringify([true, 'U|A||B||C|', 4, 1])]);
    expect([...new Set(seen.map((one) => one.words))]).toEqual(['Full body A: Week 3 \u00b7 Day 2 \u00b7 Saved', 'Full body B: Week 3 \u00b7 Day 4']);
    expect([slides[0], slides[slides.length - 1]]).toEqual(['none', 'default']); // Back slides as ever
    if (dark) return expect(v.getByText(/could not be loaded/)).toBeTruthy();
    expect(v.queryAllByTestId(/^row-/)).toEqual([]);
    // Moved and called something else on another phone meanwhile: the workout's own win, and nothing is sent.
    Object.assign(mockWorld.plans.p3, { name: 'Pull', day_index: 4 });
    await act(async () => { read(); });
    await wait(4_000);
    expect([look(v).words, letters(v), chosen(v), mockWorld.sent]).toEqual(['Pull: Week 3 \u00b7 Day 5 \u00b7 Saved', 'U|A|||P|C|', 5, []]);
  });
  it('a third day is tapped while the second is still read: it opens, and Back is still the program', async () => {
    const v = await open();
    mockWorld.read = new Promise(() => undefined);
    await press(dayOf(v, 4)); await wait(400);
    expect(place()).toBe('p3');
    await press(dayOf(v, 6)); await wait(400);
    expect([place(), look(v).words, chosen(v), nav.getRootState().routes.map((r) => r.name)]).toEqual(['p4', 'Full body C: Week 3 \u00b7 Day 6', 6, ['Program', 'CoachWorkoutBuilder']]);
  });
  it('a tap on the open day takes a waiting tap back', async () => {
    const v = await open();
    await press(dayOf(v, 4)); await wait(100);
    await press(dayOf(v, 2));
    expect(chosen(v)).toBe(2);
    await wait(1_500);
    expect([place(), chosen(v)]).toEqual(['p2', 2]);
  });
  it('a refused name is not the program\'s: neither in the strip nor on the page of the program', async () => {
    const v = await open();
    mockWorld.refuse = 403;
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect([letters(v), v.getByLabelText('Plan name').props.value]).toEqual(['U|A||B||C|', 'Legs']);
    await press(v.getByLabelText('Back'));
    await wait(600);
    expect((client.getQueryData(['coach', 'programs', 'detail', 'prog']) as { days: { name: string }[] }).days[1].name).toBe('Full body A');
  });
  it('no room on the phone and no line: the day stays open, as nothing holds what was typed but its page', async () => {
    const v = await open();
    const write = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('no room'));
    await online(false);
    mockWorld.dark = true;
    await type(v, 'Plan name', 'Legs');
    await press(dayOf(v, 4));
    await wait(2_000);
    expect([place(), chosen(v), v.getByLabelText('Plan name').props.value]).toEqual(['p2', 2, 'Legs']);
    // With room again it is kept, and the next tap goes.
    write.mockRestore();
    await type(v, 'Plan name', 'Legs B');
    await wait(1_500);
    await press(dayOf(v, 4)); await wait(1_000);
    expect(place()).toBe('p3');
  });
  it('a day that another phone has moved and named anew: the tap says what the program knew, then the workout its own', async () => {
    const v = await open();
    Object.assign(mockWorld.plans.p3, { day_index: 4, name: 'Upper body' });
    let land: () => void = () => undefined;
    mockWorld.read = new Promise<void>((done) => { land = done; });
    await press(dayOf(v, 4)); await wait(1_000);
    expect(wordsOf(v.getByTestId('builder-masthead'))).toMatch(/Week 3 \u00b7 Day 4/);
    await act(async () => { land(); }); await wait(1_000);
    expect([v.getByLabelText('Plan name').props.value, /Week 3 \u00b7 Day 5/.test(wordsOf(v.getByTestId('builder-masthead')))]).toEqual(['Upper body', true]);
  });
  it('a day that was taken out of the program on another phone: its page says so, and Back is the program', async () => {
    const v = await open();
    delete mockWorld.plans.p3;
    await press(dayOf(v, 4));
    await wait(1_000);
    expect([place(), !!v.getByText(/could not be loaded/), v.queryAllByTestId(/^row-/)]).toEqual(['p3', true, []]);
    await press(v.getByLabelText('Back'));
    await wait(600);
    expect(nav.getCurrentRoute()?.name).toBe('Program');
  });
  it('left with Back in the moment of the tap: no day opens afterwards', async () => {
    const v = await open();
    await press(dayOf(v, 4));
    await press(v.getByLabelText('Back'));
    await wait(1_500);
    expect(nav.getRootState().routes.map((r) => r.name)).toEqual(['Program']);
  });
});

describe('one page over the workout at a time', () => {
  const taps = (v: Drawn) => ({
    add: () => fireEvent.press(v.getByTestId('builder-add')), row: () => fireEvent.press(v.getByTestId('row-0-header')), dots: () => fireEvent.press(v.getByLabelText('Workout actions')), day: () => fireEvent.press(dayOf(v, 4)), undo: () => fireEvent.press(v.getByLabelText('Undo last change')),
  });
  const standing = (v: Drawn) => [v.queryByTestId('exercise-picker-page') && 'add', v.queryByTestId('builder-exercise') && 'row', v.queryByTestId('builder-menu') && 'dots', place() !== 'p2' && 'day', mockWorld.heads.p2 === 2 && 'undo'].filter(Boolean);
  it.each([['add', 'row'], ['row', 'add'], ['dots', 'add'], ['add', 'dots'], ['row', 'undo'], ['undo', 'row'], ['add', 'undo'], ['undo', 'add'], ['day', 'row'], ['row', 'day']] as const)('"%s" and "%s" in one moment: only the first', async (first, second) => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await wait(3_000); // there is a step to take back
    const tap = taps(v);
    await together(tap[first], tap[second]);
    await wait(1_000);
    expect(standing(v)).toEqual([first]);
  });
});

describe('the three dots', () => {
  it('a day of a program: the lines in their order; what cannot be tapped now is dim; nothing is under the name any more', async () => {
    const v = await open();
    await openMenu(v);
    expect(lines(v)).toEqual(['Ask Roman to change this workout', 'Rename', 'Type and minutesStrength, 55 min', 'Link as superset', 'Redo (dim)', 'History']);
    expect(v.getByTestId('menu-minutes').props.accessibilityLabel).toBe('Type and minutes, Strength, 55 min');
    await fireEvent(v.getByTestId('builder-menu'), 'requestClose');
    await wait(400);
    expect(v.queryByTestId('builder-menu')).toBeNull();
  });
  it.each([
    ['a new workout', {}, true, 'on', ['Ask Roman to change this workout', 'Rename', 'Type and minutesStrength', 'Link as superset (dim)']],
    ['autosave switched off', { planId: 'p2' }, false, 'on', ['Rename', 'Type and minutesStrength, 55 min', 'Link as superset']],
    ['a server without Ask AI', { planId: 'p2' }, true, null, ['Rename', 'Type and minutesStrength, 55 min', 'Link as superset', 'Redo (dim)']],
    ['a client\'s copy', { planId: 'p6', clientId: 'c1', clientName: 'Jordan Reyes' }, true, 'on', ['Ask Roman to change this workout', 'Rename', 'Type and minutesStrength, 55 min', 'Link as superset', 'Redo (dim)', 'History']],
  ] as const)('%s: only what applies is there', async (_what, params, autosave, ai, words) => {
    Object.assign(mockWorld, { autosave, ai });
    const v = await open(params);
    await openMenu(v);
    expect(lines(v)).toEqual(words);
  });
  it('"Rename" puts the finger into the name, at the top of the page, once the sheet has gone', async () => {
    const focus = jest.spyOn(TextInput.prototype as unknown as { focus: () => void }, 'focus').mockImplementation(() => undefined);
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const v = await open();
    await openMenu(v);
    await press(v.getByTestId('menu-rename'));
    expect(focus).not.toHaveBeenCalled();
    await wait(400);
    expect([focus.mock.calls.length, to.mock.calls.pop()]).toEqual([1, [{ y: 0, animated: false }]]);
  });
  it.each([['ai', 'ai-builder-input', false], ['history', 'revision-history-sheet', true]])('"%s" opens its page or its field once the sheet has gone, as an iPhone wants it', async (key, page, window) => {
    const v = await open();
    await openMenu(v);
    await press(v.getByTestId(`menu-${key}`));
    expect([mockPhone.up?.props.testID, v.queryByTestId(page)]).toEqual(['builder-menu', null]);
    await wait(400);
    expect(v.getByTestId(page)).toBeTruthy();
    expect([mockPhone.up !== null, mockPhone.up?.props.testID === 'builder-menu']).toEqual([window, false]); // Roman's field stands on the page itself
  });
  it('"History", and a row tapped while the sheet still leaves: one page; an iPhone that never says it has gone does not hold the page', async () => {
    const v = await open();
    await openMenu(v);
    await press(v.getByTestId('menu-history'));
    await wait(100);
    await press(v.getByTestId('row-0-header'));
    await wait(1_000);
    expect([!!v.queryByTestId('revision-history-sheet'), v.queryByTestId('builder-exercise')]).toEqual([true, null]);
    await v.unmount();
    mockPhone.up = null;
    const w = await open();
    await openMenu(w);
    mockPhone.slide = null;
    await press(w.getByTestId('menu-history'));
    await wait(800);
    await press(w.getByTestId('row-0-header'));
    await wait(100);
    expect(w.getByTestId('builder-exercise')).toBeTruthy();
    await act(async () => { mockPhone.word?.(); }); // it says so after all: the page that is open now stays the one page
    await wait(400);
    expect([!!w.queryByTestId('builder-exercise'), w.queryByTestId('revision-history-sheet')]).toEqual([true, null]);
  });
  it('Android, where the sheet goes at once: Roman\'s field opens', async () => {
    as('android');
    const v = await open();
    await openMenu(v);
    await press(v.getByTestId('menu-ai'));
    await wait(100);
    expect(v.getByTestId('ai-builder-input')).toBeTruthy();
  });
  it.each(['ios', 'android'])('"Redo" after an Undo (%s)', async (os) => {
    as(os);
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    await press(v.getByLabelText('Undo last change'));
    await wait(1_000);
    expect(mast(v).getByText('Undone. Redo puts the change back.')).toBeTruthy();
    await openMenu(v);
    expect(lines(v)[4]).toBe('Redo');
    await line(v, 'redo');
    await wait(1_000);
    expect(mast(v).getByText('Redone.')).toBeTruthy();
  });
});

// Assigning is what a coach comes to this page for: it stands in sight, and there is one way to it.
describe('a client\'s copy', () => {
  const COPY = { planId: 'p6', clientId: 'c1', clientName: 'Jordan Reyes' };
  const INTRO = 'Jordan\'s copy. Roman fits it to Jordan\'s consultation answers. Jordan gets it when you assign it.';
  const button = (v: Drawn) => within(v.getByTestId('builder-page')).queryByTestId('client-copy-assign');
  /** Its words, and "(dim)" while it cannot be tapped. */
  const says = (v: Drawn) => { const b = button(v)!; return `${wordsOf(b)}${b.props.accessibilityState.disabled ? ' (dim)' : ''}`; };
  const answer = (v: Drawn) => v.queryByTestId('client-copy-note')?.props.children ?? null;
  it('the button stands on the page of a client\'s copy, directly under the note, outlined', async () => {
    const v = await open(COPY);
    const b = button(v)!;
    expect(wordsOf(v.getByTestId('client-copy-bar'))).toBe(`${INTRO}Assign to Jordan for today`);
    expect([b.props.accessibilityRole, b.props.accessibilityLabel, b.props.accessibilityState]).toEqual(['button', 'Assign to Jordan for today', { disabled: false, busy: false }]);
    expect([flat(b).borderWidth, flat(b).borderColor, flat(b).backgroundColor, flat(b).minHeight]).toEqual([1, lightTokens.accentText, undefined, 44]);
  });
  it('it does not stand behind the dots', async () => {
    const v = await open(COPY);
    await openMenu(v);
    expect([v.queryByTestId('menu-assign'), lines(v).filter((words) => /assign/i.test(words))]).toEqual([null, []]);
  });
  it('it does not stand on any other workout', async () => {
    const seen: [string, boolean, boolean][] = [];
    for (const [what, params] of [['a day of a program', { planId: 'p2' }], ['a saved workout', { planId: 'p6' }], ['a new one', {}], ['a client\'s copy', COPY]] as const) {
      const v = await open(params);
      seen.push([what, !!button(v), !!v.queryByTestId('client-copy-bar')]);
      await v.unmount();
    }
    expect(seen).toEqual([['a day of a program', false, false], ['a saved workout', false, false], ['a new one', false, false], ['a client\'s copy', true, true]]);
  });
  it('is assigned once: "Assigning", then "Assigned" and the answer under the button, for as long as the page is open', async () => {
    let done: () => void = () => undefined;
    mockWorld.after = new Promise((ok) => { done = ok; });
    const v = await open(COPY);
    await press(button(v));
    await wait(50); // the state of a request is told in the next tick
    expect([says(v), button(v)!.props.accessibilityState.busy, answer(v)]).toEqual(['Assigning (dim)', true, null]);
    await act(async () => { done(); });
    await wait(400);
    expect([says(v), answer(v)]).toEqual(['Assigned (dim)', 'Assigned to Jordan for today.']);
    await openMenu(v);
    await fireEvent(v.getByTestId('builder-menu'), 'requestClose');
    await wait(400);
    await press(button(v));
    expect([says(v), mockWorld.made.length]).toEqual(['Assigned (dim)', 1]);
  });
  // GIVE-REASON-M: a refusal is no fault of the connection.
  it.each([['refused', 403, 'Something went wrong. Not given.'], ['without a signal', -1, 'The workout was not assigned to Jordan. Check your connection and try again.']] as const)('%s: it says that Jordan did not get it, and can be tapped again', async (_what, refuse, line) => {
    const v = await open(COPY);
    if (refuse < 0) await online(false);
    mockWorld.refuse = refuse;
    await press(button(v));
    await wait(400);
    expect([says(v), answer(v)]).toEqual(['Assign to Jordan for today', line]);
    await online(true);
    mockWorld.refuse = 0;
    await press(button(v));
    await wait(400);
    expect([says(v), answer(v)]).toEqual(['Assigned (dim)', 'Assigned to Jordan for today.']);
  });
});

describe('type and minutes', () => {
  const minutes = (v: Drawn) => v.getByLabelText('Estimated duration in minutes');
  const toMinutes = async (v: Drawn) => { await openMenu(v); await line(v, 'minutes'); };
  const done = async (v: Drawn) => { await press(v.getByTestId('menu-done')); await wait(400); };
  it('open in the same sheet; both save by themselves, and the count line follows', async () => {
    const v = await open();
    await toMinutes(v);
    expect([minutes(v).props.value, within(v.getByTestId('builder-menu')).getAllByRole('radio').map((r) => [wordsOf(r), r.props.accessibilityState.checked])]).toEqual(['55', [['Strength', true], ['Cardio', false], ['Mobility', false]]]);
    await press(v.getByRole('radio', { name: 'Mobility' }));
    await type(v, 'Estimated duration in minutes', '50');
    await done(v);
    await wait(3_000);
    expect([v.queryByTestId('builder-menu'), !!v.getByText('2 exercises \u00b7 about 50 min')]).toEqual([null, true]);
    expect([metaSent().map(([, meta]) => meta).reduce((all, one) => ({ ...(all as object), ...(one as object) }), {}), mockWorld.patched]).toEqual([{ type: 'mobility', duration_estimate_minutes: 50 }, []]);
    expect(mockWorld.plans.p2).toMatchObject({ type: 'mobility', duration_estimate_minutes: 50 });
  });
  it('the app is killed one second after the minutes were typed, without a connection: they are there when it is opened again', async () => {
    const v = await open();
    await online(false);
    mockWorld.refuse = -1;
    await openMenu(v);
    await line(v, 'minutes');
    await type(v, 'Estimated duration in minutes', '50');
    await wait(1_000);
    const phone = await Promise.all((await AsyncStorage.getAllKeys()).map(async (key) => [key, (await AsyncStorage.getItem(key)) ?? ''] as const));
    await v.unmount(); // a page that goes in good order writes once more: what it writes is taken back
    await wait(1_000);
    await AsyncStorage.clear();
    for (const [key, kept] of phone) await AsyncStorage.setItem(key, kept);
    client.clear();
    const again = await open();
    expect(again.getByText(/about 50 min/i)).toBeTruthy();
    await online(true);
    mockWorld.refuse = 0;
    await press(state(again));
    await wait(4_000);
    expect(mockWorld.plans.p2.duration_estimate_minutes).toBe(50);
  });
  it.each([['', null], ['0', null], ['007', 7], ['6x0', 60], ['999', 600]])('typed "%s" is saved as %s', async (typed, kept) => {
    const v = await open();
    await toMinutes(v);
    await type(v, 'Estimated duration in minutes', typed);
    await done(v);
    await wait(3_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, metaSent().length]).toEqual([kept, 1]);
  });
  it('changed on another device while the page is open: the newer number is shown, and is not written over', async () => {
    const v = await open();
    mockWorld.plans.p2.duration_estimate_minutes = 40;
    mockWorld.heads.p2 = 3;
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect([!!v.getByText('2 exercises \u00b7 about 40 min'), mockWorld.plans.p2]).toEqual([true, expect.objectContaining({ name: 'Legs', duration_estimate_minutes: 40 })]);
  });
  it('minutes the coach touches while the newest copy is still read stay, also when that is the first to name the day\'s note', async () => {
    delete mockWorld.plans.p2.day_note;
    const v = await open();
    await press(dayOf(v, 4)); await wait(1_000);
    let read: () => void = () => undefined;
    mockWorld.read = new Promise((ok) => { read = ok; });
    await press(dayOf(v, 2)); await wait(600); // on what the phone has
    await toMinutes(v);
    await type(v, 'Estimated duration in minutes', '45');
    Object.assign(mockWorld.plans.p2, { day_note: null, duration_estimate_minutes: 40 });
    await act(async () => { read(); });
    await wait(400);
    expect(minutes(v).props.value).toBe('45');
    await done(v);
    await wait(3_000);
    expect([mockWorld.plans.p2.duration_estimate_minutes, !!v.getByText(/about 45 min/i)]).toEqual([45, true]);
  });
  it('typed on a day, then another day at once: the minutes are in their own day', async () => {
    const v = await open();
    await toMinutes(v);
    await type(v, 'Estimated duration in minutes', '30');
    await done(v);
    await press(dayOf(v, 4));
    await wait(3_000);
    expect([place(), mockWorld.plans.p2.duration_estimate_minutes, mockWorld.plans.p3.duration_estimate_minutes]).toEqual(['p3', 30, 55]);
  });
  it.each([['takes them', 0, 45, '45'], ['does not let this coach set them', 403, 55, '55']])('a server from before the note %s: asked once, on "Done", and the workout saves on', async (_what, refuse, kept, shown) => {
    delete mockWorld.plans.p2.day_note;
    const v = await open();
    await toMinutes(v);
    await type(v, 'Estimated duration in minutes', '45');
    await wait(2_000);
    expect([mockWorld.patched, metaSent()]).toEqual([[], []]);
    mockWorld.refuse = refuse;
    await done(v);
    await wait(1_000);
    mockWorld.refuse = 0;
    expect([mockWorld.patched, mockWorld.plans.p2.duration_estimate_minutes]).toEqual([[['p2', { duration_estimate_minutes: 45 }]], kept]);
    expect(asked.mock.calls).toEqual(refuse ? [['Could not save workout', 'The workout could not be saved. Try again in a moment.']] : []);
    expect(v.getByText(new RegExp(`about ${shown} min`, 'i'))).toBeTruthy(); // a refused number is not on the page either
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect([mockWorld.plans.p2.name, wordsOf(state(v)), metaSent()]).toEqual(['Legs', 'Week 3 \u00b7 Day 2 \u00b7 Saved', [['p2', { name: 'Legs' }]]]);
    await toMinutes(v);
    expect(minutes(v).props.value).toBe(shown);
  });
});

describe('Roman beside the plan (ASK-ROMAN-BESIDE-M)', () => {
  const [ROW, PLANK] = ['seed:pull-004', 'seed:core-001'];
  const before = { order: 1, exercise_external_id: BENCH, sets: 4, reps_or_duration_seconds: 5, rest_seconds: 150, weight_lbs: 185 };
  const added = (id: string, ref: string, exercise: string, name: string) => ({ change_id: id, kind: 'added', op: { client_ref: ref }, before: null, after: { client_ref: ref, order: 2, exercise_external_id: exercise, sets: 3, reps_or_duration_seconds: 12, rest_seconds: 75 }, exercise: { id: exercise, name, thumbnail_url: null }, reason: 'A pull for the press.', warnings: [] });
  const CHANGES = [
    { change_id: 'c0', kind: 'changed', op: {}, before, after: { ...before, sets: 3 }, exercise: { id: BENCH, name: 'Barbell Bench Press', thumbnail_url: null }, reason: 'One set less.', warnings: [] },
    added('c1', 'n0', ROW, 'Dumbbell Row'), added('c2', 'n1', PLANK, 'Plank'),
  ];
  const DRAFT = { draft_id: 'd1', summary: 'A lighter day.', dropped: [], context_used: [], screening_flag: false, changes: CHANGES };
  const strip = (v: Drawn) => v.queryByTestId('roman-strip');
  const said = (v: Drawn) => wordsOf(v.getByTestId('roman-words'));
  const page = (v: Drawn) => v.getByTestId('builder-page');
  const buttonsOf = (at: number) => asked.mock.calls[at][2] as { text: string; onPress: () => void }[];
  async function ask(v: Drawn, words = 'less for the chest') {
    await press(v.getByTestId('ai-prompt-bar'));
    await act(async () => { await fireEvent.changeText(v.getByTestId('ai-builder-input'), words); });
    await press(v.getByTestId('ai-builder-send'));
    await wait(200);
  }
  beforeEach(async () => {
    mockRoman.propose.mockReset().mockResolvedValue(DRAFT);
    mockRoman.discard.mockReset().mockResolvedValue({ status: 'rejected' });
    mockRoman.apply.mockReset().mockImplementation(async () => {
      const [squat, bench] = mockWorld.plans.p2.exercises;
      mockWorld.plans.p2.exercises = [squat, { ...bench, sets: 3 }, { ...rowOf(2, ROW, 2), sets: 3, reps_or_duration_seconds: 12 }];
      mockWorld.heads.p2 = (mockWorld.heads.p2 ?? 0) + 1;
      return { status: 'approved', materialised_ref: { plan_id: 'p2', revision_index: mockWorld.heads.p2, lock_token: mockTok('p2') } };
    });
    await size(IPHONE, 1);
  });

  it.each([['with exercises', 'p2', 'Ask Roman to change this workout'], ['without any', 'p6', 'Ask Roman to build this workout']])('a workout %s: Roman stands under the green head and over the rows, and moves away with them', async (_what, planId, prompt) => {
    if (planId === 'p6') mockWorld.plans.p6.exercises = [];
    const v = await open({ planId });
    const children = (page(v) as unknown as Node).children.flatMap((n) => (typeof n === 'string' ? [] : n.children)) as Node[];
    const has = (n: Node | string, id: string): boolean => typeof n !== 'string' && (n.props.testID === id || (n.children ?? []).some((c) => has(c, id)));
    expect(children.flatMap((n) => ['builder-masthead', 'roman-strip', 'builder-list'].filter((id) => has(n, id)))).toEqual(['builder-masthead', 'roman-strip', 'builder-list']);
    expect([wordsOf(v.getByTestId('ai-prompt-bar')), page(v).props.stickyHeaderIndices, v.queryByTestId('ai-chip-deload')]).toEqual([prompt, undefined, null]);
    expect(!!v.queryByText('No exercises yet. Add the first one below.')).toBe(planId === 'p6');
  });
  it('a coach whom Ask Roman is not for sees no strip, and the head keeps its round corners', async () => {
    mockWorld.ai = '' as never;
    const v = await open();
    expect([strip(v), flat(v.getByTestId('builder-masthead')).borderBottomLeftRadius]).toEqual([null, flat(v.getByTestId('builder-masthead')).borderBottomRightRadius]);
    expect(flat(v.getByTestId('builder-masthead')).borderBottomLeftRadius).toBeGreaterThan(0);
  });
  it('the open field: the head folds, the strip stays under the bar, Add exercise goes; Back closes it, and the words stay', async () => {
    const v = await open();
    await press(v.getByTestId('ai-prompt-bar'));
    expect([days(v).length, page(v).props.stickyHeaderIndices, v.queryByTestId('builder-foot'), !!v.getByTestId('ai-chip-deload')]).toEqual([0, [1], null, true]);
    expect(bar(v).getByText('Full body A')).toBeTruthy(); // the bar says whose workout it is
    await act(async () => { await fireEvent.changeText(v.getByTestId('ai-builder-input'), 'no knee work'); });
    await press(v.getByLabelText('Back'));
    await wait(300);
    expect([place(), v.queryByTestId('ai-builder-input'), days(v).length, wordsOf(v.getByTestId('ai-prompt-bar')), !!v.getByTestId('builder-foot')]).toEqual(['p2', null, 7, 'no knee work', true]);
  });

  it('the draft stands in the plan before anything is saved: both numbers, the new rows, "Not applied yet"; the coach\'s own rest', async () => {
    const v = await open();
    await ask(v);
    expect([mockRoman.propose.mock.calls[0][0]]).toEqual([expect.objectContaining({ mode: 'edit', plan_id: 'p2', instruction: 'less for the chest' })]);
    const [c0, c1] = [within(v.getByTestId('ai-change-c0')), within(v.getByTestId('ai-change-c1'))];
    [c0.getByText(/^3 \u00d7 5 \u00b7 185 lb/), c0.getByText('was 4 \u00d7 5'), c1.getByText('Dumbbell Row')].forEach((el) => expect(el).toBeTruthy());
    expect([said(v), wordsOf(mast(v).getByText(/Not applied yet/)), !!v.getByText("Roman's draft"), !!v.getByText(/^4 exercises/i)]).toEqual(['Here are 3 changes. Take out what you do not want.', expect.stringContaining('Not applied yet'), true, true]);
    // Nothing of the coach's own can be opened, moved, renamed or undone meanwhile, and nothing was sent.
    expect([v.queryByTestId('row-0-header'), v.queryByTestId('builder-reorder'), v.queryByTestId('builder-foot'), v.getByLabelText('Plan name').props.editable, bar(v).getByLabelText('Undo last change').props.accessibilityState.disabled]).toEqual([null, null, null, false, true]);
    await openMenu(v);
    expect(lines(v).filter((l) => !/dim/.test(l))).toEqual(['History']);
    await wait(5_000);
    expect([mockWorld.sent, mockWorld.patched, mockWorld.plans.p2.exercises.length]).toEqual([[], [], 2]);
  });
  it('one out, the others applied: only those are sent, the page has the workout as the server has it, and Roman says it for ten seconds', async () => {
    const v = await open();
    await ask(v);
    await press(v.getByTestId('ai-keep-c2'));
    expect(said(v)).toBe('The plank is out. Two are left.');
    await press(v.getByTestId('ai-builder-apply'));
    await wait(600);
    expect(mockRoman.apply.mock.calls).toEqual([['d1', ['c0', 'c1']]]);
    expect([said(v), v.queryByTestId('ai-builder-review'), rowsOf(v).map((r) => r.sets), !!v.getByTestId('builder-foot')]).toEqual(['Done. 2 changes are in your plan.', null, ['4', '3', '3'], true]);
    expect(wordsOf(mast(v).getByText(/Day 2/))).toMatch(/Saved$/);
    await wait(10_000);
    expect([v.queryByTestId('roman-words'), wordsOf(v.getByTestId('ai-prompt-bar'))]).toEqual([null, 'Ask Roman to change this workout']); // the wish is done with
    // The coach goes on from there: the next change is stored on top of it.
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect(mockWorld.plans.p2.name).toBe('Legs');
  });
  const moved = (id: string, ...refs: string[]) => ({ change_id: id, kind: 'moved', op: { ordered_client_refs: refs }, before: null, after: null, exercise: null, reason: 'The row goes first.', warnings: [] });
  it('asked for a new order right after an Apply, and once more after a save: both orders stand there by name; the server calls the rows by Roman\'s names until that save', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await wait(3_000); // the page has a token of its own
    await ask(v);
    await press(v.getByTestId('ai-keep-c2'));
    await press(v.getByTestId('ai-builder-apply'));
    await wait(11_000);
    const order = async (...refs: string[]) => {
      mockRoman.propose.mockResolvedValue({ ...DRAFT, changes: [moved('c0', ...refs)] });
      await ask(v, 'the row first');
      const line = within(v.getByTestId('ai-change-c0'));
      return [!!line.getByText('New order'), ...line.queryAllByText(/, /).map(wordsOf)];
    };
    const [now, was] = ['Dumbbell Row, Back Squat, Barbell Bench Press', 'was Back Squat, Barbell Bench Press, Dumbbell Row'];
    expect(await order('n0', 'legacy-0', 'legacy-1')).toEqual([true, now, was]);
    await press(v.getByTestId('ai-builder-discard'));
    await type(v, 'Plan name', 'Legs and back');
    await wait(3_000);
    expect(await order('legacy-2', 'legacy-0', 'legacy-1')).toEqual([true, now, was]);
  });
  it('a workout that is opened again after Roman turned its order round: the phone does not know what the server calls its rows, so it tells no order, only why', async () => {
    const v = await open();
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    mockRoman.propose.mockResolvedValue({ ...DRAFT, changes: [moved('c0', 'legacy-1', 'legacy-0')] });
    mockRoman.apply.mockImplementation(async () => {
      mockWorld.plans.p2.exercises.reverse().forEach((r, i) => { r.order = i + 1; });
      mockWorld.heads.p2 += 1;
      return { status: 'approved', materialised_ref: { plan_id: 'p2', revision_index: mockWorld.heads.p2, lock_token: mockTok('p2') } };
    });
    await ask(v, 'the bench first');
    await press(v.getByTestId('ai-builder-apply'));
    await wait(11_000);
    await press(dayOf(v, 4)); await wait(1_000);
    await press(dayOf(v, 2)); await wait(1_000);
    expect(wordsOf(v.getByTestId('row-0-header'))).toContain('Barbell Bench Press');
    mockRoman.propose.mockResolvedValue({ ...DRAFT, changes: [moved('c0', 'legacy-0', 'legacy-1')] }); // the squat first: by their places it would read as the bench
    await ask(v, 'the squat first');
    const line = within(v.getByTestId('ai-change-c0'));
    expect([!!line.getByText('New order'), !!line.getByText('The row goes first.'), line.queryAllByText(/, /).map(wordsOf)]).toEqual([true, true, []]);
  });
  it('the coach\'s own exercise keeps its name when the server has only a stand-in for it', async () => {
    mockRoman.propose.mockResolvedValue({ ...DRAFT, changes: [{ ...CHANGES[0], exercise: { id: BENCH, name: 'Exercise in this workout', thumbnail_url: null } }] });
    const v = await open();
    await ask(v);
    expect([!!within(v.getByTestId('ai-change-c0')).getByText('Barbell Bench Press'), v.queryByText('Exercise in this workout')]).toEqual([true, null]);
    await press(v.getByTestId('ai-builder-discard'));
    await wait(300);
    expect(wordsOf(v.getByTestId('row-1-header'))).toContain('Barbell Bench Press');
  });
  it('an Apply without an answer: the three dots do not wipe "Tap Apply again", and Back says that the changes may stand', async () => {
    mockRoman.apply.mockRejectedValue(noAnswer());
    const v = await open();
    await ask(v);
    await press(v.getByTestId('ai-builder-apply'));
    await wait(300);
    const LOST = 'The answer did not arrive. Tap Apply again. Nothing is applied twice.';
    const told = () => wordsOf(v.getByTestId('ai-builder-error'));
    expect(told()).toBe(LOST);
    await openMenu(v);
    await act(async () => { await fireEvent(v.getByTestId('builder-menu'), 'requestClose'); }); await wait(800);
    expect([v.queryByTestId('builder-menu'), told()]).toEqual([null, LOST]);
    await press(v.getByLabelText('Back'));
    await wait(300);
    expect(asked.mock.calls.map(([title, line]) => [title, line])).toEqual([['Leave without an answer?', "Roman's changes may already be in this workout."]]);
    expect(buttonsOf(0).map((b) => b.text)).toEqual(['Keep looking', 'Leave']);
  });
  it('a strip taller than the page is not pinned, so that its last button can be reached; it stays so until that draft is gone', async () => {
    mockRoman.propose.mockResolvedValue({ ...DRAFT, changes: [], draft_id: null, summary: 'Five big lifts first, then two small ones. '.repeat(6) });
    const v = await open();
    const lay = (n: unknown, height: number) => act(async () => { await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } }); });
    await lay(page(v), 480);
    await ask(v, 'explain it');
    await lay(strip(v), 470);
    expect([page(v).props.stickyHeaderIndices, wordsOf(v.getByTestId('ai-builder-discard'))]).toEqual([[1], 'Done']);
    await lay(strip(v), 620);
    expect(page(v).props.stickyHeaderIndices).toBeUndefined();
    await lay(strip(v), 470);
    expect(page(v).props.stickyHeaderIndices).toBeUndefined();
    await press(v.getByTestId('ai-builder-discard'));
    await press(v.getByTestId('ai-prompt-bar'));
    expect(page(v).props.stickyHeaderIndices).toEqual([1]);
  });
  it('Undo beside Roman takes the workout back', async () => {
    const v = await open();
    await ask(v);
    await press(v.getByTestId('ai-builder-apply'));
    await wait(600);
    await press(v.getByTestId('ai-toast-undo'));
    await wait(1_000);
    expect([mockWorld.asked.length > 0, v.queryByText(/^Done\./)]).toEqual([true, null]);
    expect(mast(v).getByText('Undone. Redo puts the change back.')).toBeTruthy();
  });

  it.each([['Back', 'Program', undefined], ['another day', 'CoachWorkoutBuilder', 'p3']])('%s asks about the draft first; "Keep looking" keeps it, "Leave" turns it down and goes', async (way, route, planId) => {
    const v = await open();
    await ask(v);
    const go = () => press(way === 'Back' ? v.getByLabelText('Back') : dayOf(v, 4));
    await go(); await go(); // two taps ask once
    await wait(300);
    expect(asked.mock.calls.map(([title]) => title)).toEqual(["Leave without Roman's draft?"]);
    expect(buttonsOf(0).map((b) => b.text)).toEqual(['Keep looking', 'Leave']);
    await act(async () => buttonsOf(0)[0].onPress());
    await wait(300);
    expect([place(), !!v.getByTestId('ai-builder-review'), mockRoman.discard.mock.calls.length]).toEqual(['p2', true, 0]);
    await go();
    await act(async () => buttonsOf(1)[1].onPress());
    await wait(1_000);
    expect([nav.getCurrentRoute()?.name, place(), mockRoman.discard.mock.calls, mockWorld.sent]).toEqual([route, planId, [['d1']], []]);
  });
  it('left while Roman works: the answer that still comes is turned down', async () => {
    let answer!: (d: object) => void;
    mockRoman.propose.mockReturnValue(new Promise((done) => { answer = done; }));
    const v = await open();
    await ask(v);
    expect([!!v.getByTestId('ai-waiting-rows', HIDDEN), !!v.getByText('This can take a minute.'), rowsOf(v).length]).toEqual([true, true, 2]); // the coach's own stay in sight
    await press(v.getByLabelText('Back'));
    await act(async () => buttonsOf(0)[1].onPress());
    await wait(500);
    await act(async () => { answer(DRAFT); });
    expect([nav.getCurrentRoute()?.name, mockRoman.discard.mock.calls]).toEqual(['Program', [['d1']]]);
  });
  it('while an Apply is on its way nobody leaves: the answer says what the workout is', async () => {
    let answer!: (d: object) => void;
    mockRoman.apply.mockReturnValue(new Promise((done) => { answer = done; }));
    const v = await open();
    await ask(v);
    await press(v.getByTestId('ai-builder-apply'));
    await press(v.getByLabelText('Back'));
    await wait(300);
    expect([place(), asked.mock.calls.length, !!v.getByText('Applying')]).toEqual(['p2', 0, true]);
    await act(async () => { answer({ status: 'approved', materialised_ref: null }); });
    await wait(600);
    await press(v.getByLabelText('Back'));
    await wait(600);
    expect(nav.getCurrentRoute()?.name).toBe('Program');
  });

  it('another day has Roman there from its first picture, with the status the page before had read', async () => {
    const v = await open();
    await press(dayOf(v, 4));
    await wait(600);
    expect([place(), (nav.getCurrentRoute()?.params as { roman?: { state: string } }).roman?.state, !!strip(v)]).toEqual(['p3', 'on', true]);
  });
  it.each([['a short page: the head folds beside a draft, so that the rows have room', { ...IPHONE, width: 375, height: 667 }, 1, 0], ['large text: the same', IPHONE, 1.3, 0], ['a long page: the seven days stay in sight', IPHONE, 1, 7]] as const)('%s', async (_what, phone, fontScale, seen) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p2' }, phone);
    expect(days(v)).toHaveLength(7);
    await ask(v);
    expect([days(v).length, page(v).props.stickyHeaderIndices, !!v.getByTestId('ai-builder-apply')]).toEqual([seen, [1], true]);
  });
  it('an open folding phone: Roman at the left of the plan, outside what scrolls, with both buttons', async () => {
    const phone = { ...IPHONE, width: 673, height: 841 };
    await size(phone, 1);
    const v = await open({ planId: 'p2' }, phone);
    expect([page(v).props.stickyHeaderIndices, within(page(v)).queryByTestId('roman-strip'), within(page(v)).queryByTestId('builder-masthead'), !!strip(v)]).toEqual([undefined, null, null, true]);
    await ask(v);
    const column = within(strip(v) as never);
    expect([days(v).length, !!column.getByTestId('ai-builder-apply'), !!column.getByTestId('ai-builder-discard'), !!within(page(v)).getByTestId('ai-change-c1')]).toEqual([7, true, true, true]);
  });

  it('the arrival with the field open waits while another page is open, and comes once that one has gone', async () => {
    let read: () => void = () => undefined;
    mockWorld.read = new Promise((done) => { read = done; });
    const v = await open({ planId: 'p6', openAi: true });
    await press(v.getByTestId('builder-add'));
    await wait(100);
    expect(v.getByTestId('exercise-picker-page')).toBeTruthy();
    await act(async () => { read(); });
    await wait(1_000);
    expect(v.queryByTestId('ai-builder-input')).toBeNull();
    await press(within(v.getByTestId('exercise-picker-page')).getByLabelText('Back'));
    await wait(200);
    expect(v.queryByTestId('ai-builder-input')).toBeNull(); // it still slides away
    await wait(1_500);
    expect([!!v.getByTestId('ai-builder-input'), mockPhone.up]).toEqual([true, null]);
  });
});

describe('the page that adds exercises', () => {
  it('"Not here? Ask support to add it.": support opens once the page has gone, so its chat can come over it on an iPhone', async () => {
    const v = await open();
    await press(v.getByTestId('builder-add'));
    await wait(100);
    await press(v.getByTestId('picker-support'));
    await wait(100);
    expect([nav.getCurrentRoute()?.name, mockPhone.up !== null]).toEqual(['CoachWorkoutBuilder', true]);
    await wait(400);
    expect([nav.getCurrentRoute()?.name, mockPhone.up]).toEqual(['SupportInbox', null]);
    await act(async () => { nav.goBack(); });
    await wait(500);
    await press(v.getByTestId('builder-add'));
    await wait(100);
    expect(v.getByTestId('exercise-picker-page')).toBeTruthy();
  });
  it('Android: at once', async () => {
    as('android');
    const v = await open();
    await press(v.getByTestId('builder-add'));
    await wait(100);
    await press(v.getByTestId('picker-support'));
    expect(nav.getCurrentRoute()?.name).toBe('SupportInbox');
  });
  it('an iPhone that never says that the page has gone: it can be opened again', async () => {
    const v = await open();
    await press(v.getByTestId('builder-add'));
    await wait(100);
    mockPhone.slide = null;
    await tick(v, BENCH);
    await press(v.getByTestId('picker-add'));
    await wait(700);
    mockPhone.up = null; mockPhone.slide = 300;
    await press(v.getByTestId('builder-add'));
    await wait(100);
    expect([!!v.getByTestId('exercise-picker-page'), rowsOf(v).length]).toEqual([true, 3]);
  });
  // SHEET-CLOSE-M: both counted from 1, so the two stood side by side under one number.
  it('such an iPhone, and the page that links exercises comes next: the two go by a name of their own, also when the word comes late', async () => {
    const v = await open();
    await press(v.getByTestId('builder-add'));
    await wait(100);
    mockPhone.slide = null;
    await tick(v, BENCH);
    await press(v.getByTestId('picker-add'));
    await wait(700);
    const late = mockPhone.word;
    mockPhone.up = null; mockPhone.slide = 300;
    await openMenu(v);
    await line(v, 'link');
    expect(v.getByTestId('superset-page')).toBeTruthy();
    expect((console.error as jest.Mock).mock.calls.filter(([words]) => /same key/.test(String(words)))).toEqual([]);
    await act(async () => { late?.(); });
    expect([!!v.queryByTestId('superset-page'), v.queryByTestId('exercise-picker-page', HIDDEN)]).toEqual([true, null]);
  });
});

describe('the black band without a connection', () => {
  const OLD = 'You are offline. Reconnect to see the latest.';
  const NEW = 'You\'re offline. Workout edits are saved on this phone and sent when you reconnect.';
  const band = (v: Drawn) => [OLD, NEW].filter((words) => v.queryByText(words));
  it('says that changes are kept while a workout that saves itself is open, and its old line on the page before it', async () => {
    const v = await open();
    expect(band(v)).toEqual([]);
    await online(false);
    expect(band(v)).toEqual([NEW]);
    await press(dayOf(v, 4)); // the page of the next day takes over
    await wait(1_000);
    expect([place(), band(v)]).toEqual(['p3', [NEW]]);
    await press(v.getByLabelText('Back'));
    await wait(600);
    expect(band(v)).toEqual([OLD]);
  });
  it('support opened over the workout has the old line; back on it, the new one', async () => {
    const v = await open();
    await online(false);
    await act(async () => { nav.navigate('SupportInbox'); });
    await wait(500);
    expect(band(v)).toEqual([OLD]);
    await act(async () => { nav.goBack(); });
    await wait(500);
    expect(band(v)).toEqual([NEW]);
  });
  it('a page that opens under another one is not in front: the old line until it is', async () => {
    const v = await open(undefined, undefined, ['SupportInbox']);
    await online(false);
    expect(band(v)).toEqual([OLD]);
    await act(async () => { nav.goBack(); });
    await wait(500);
    expect(band(v)).toEqual([NEW]);
  });
  it.each([
    ['a new workout', {}, true, 0], ['autosave switched off', { planId: 'p2' }, false, 0], ['a workout that has not loaded', { planId: 'gone' }, true, 0], ['a coach who may not change it', { planId: 'p2' }, true, 403],
  ] as const)('%s: the old line, as nothing is kept', async (_what, params, autosave, refuse) => {
    mockWorld.autosave = autosave;
    const v = await open(params);
    if (refuse) { mockWorld.refuse = refuse; await type(v, 'Plan name', 'Legs'); await wait(3_000); }
    await online(false);
    expect(band(v)).toEqual([OLD]);
  });
  it('no room on the phone to keep the change: the old line, and the top asks to keep the app open', async () => {
    const v = await open();
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('no room'));
    await online(false);
    mockWorld.refuse = -1;
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    expect([band(v), wordsOf(state(v))]).toEqual([[OLD], 'Week 3 \u00b7 Day 2 \u00b7 Unable to save on this device \u2014 keep the app open until synced']);
    expect(v.getByTestId('builder-add-line').props.children).toBe('Adding exercises needs a connection.');
  });
});

// ─── On the phone ────────────────────────────────────────────────────────────

describe('on the phone', () => {
  const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
  const [end, wide] = [(p: Placed) => p.y + p.height, (p: Placed) => p.x + p.width];
  /** The part with this name alone, placed in a window of this size. */
  const laid = (v: Drawn, id: string, phone: Phone, fontScale: number) => {
    let page = [v.toJSON()].flat().find((p) => holds(p as unknown as Part, id)) as unknown as Part;
    while (page.props.testID !== id) page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, id))!;
    const all = onPhone([page], { ...phone, fontScale });
    return { all, at: (one: string) => all.find((p) => p.part.props.testID === one)!, seven: all.filter((p) => /^builder-day-\d$/.test(String(p.part.props.testID))) };
  };
  it.each([[320, 1], [320, 1.3], [320, 2], [360, 1], [360, 1.3], [375, 1], [375, 1.3], [390, 1], [390, 1.3], [390, 2], [430, 1], [820, 1]])(
    '%d wide, text times %d: seven days in one row, each takes a thumb, none stands on another, nothing is cut and nothing leaves the page', async (width, fontScale) => {
      const phone = { ...IPHONE, width };
      await size(phone, fontScale);
      const v = await open(undefined, phone);
      const { all, at, seven } = laid(v, 'builder-screen', phone, fontScale);
      expect(seven).toHaveLength(7);
      expect(new Set(seven.map((d) => Math.round(d.y))).size).toBe(1);
      expect(seven.filter((d, i) => d.width < 43.5 || d.height < 43.5 || d.x < 0 || wide(d) > width || (i > 0 && d.x < wide(seven[i - 1]) - 0.5))).toEqual([]);
      const word = all.find((p) => p.part.type === 'Text' && wordsOf(p.part) === 'Days')!;
      const five = (d: Placed) => (d.width - 34) / 2; // the disc in its place
      expect([word.x >= 23.5, word.y >= end(seven[0]) || end(word) <= seven[0].y + 1 || wide(word) <= seven[0].x + five(seven[0]) + 0.5]).toEqual([true, true]);
      const bars = [at('builder-top-bar'), at('builder-masthead')];
      expect([bars.map((b) => Math.round(b.width)), all.filter((p) => p.part.type === 'Text' && p.width > 0 && (p.x < 0 || wide(p) > width)).map((p) => wordsOf(p.part))]).toEqual([[width, width], []]);
    });
  it('drawn as C_day at 390 by 844: the bar, the name, the line, the discs and the end of the green', async () => {
    await size(IPHONE, 1);
    const v = await open();
    const { all, at, seven } = laid(v, 'builder-screen', IPHONE, 1);
    const [back, undo, dots] = ['Back', 'Undo last change', 'Workout actions'].map((l) => all.find((p) => p.part.props.accessibilityLabel === l)!);
    const middle = (p: Placed) => [Math.round(p.x + p.width / 2), Math.round(p.y + p.height / 2)];
    expect([middle(back)[1], middle(undo), middle(dots)]).toEqual([73, [308, 73], [354, 73]]);
    const disc = all.find((p) => p.width === 34 && p.height === 34)!;
    expect([Math.round(at('mwb-autosave-pill').y), Math.round(disc.y), Math.round(end(disc)), Math.round(end(at('builder-masthead')))]).toEqual([134, 182, 216, 233]);
    expect(seven.every((d) => d.height >= 44)).toBe(true);
  });
  it('the green is 233 points high from day to day, read or not, and while the name is empty', async () => {
    await size(IPHONE, 1);
    const v = await open();
    let read: () => void = () => undefined;
    mockWorld.read = new Promise((done) => { read = done; });
    const tall: number[] = [];
    const measure = () => tall.push(Math.round(end(laid(v, 'builder-screen', IPHONE, 1).at('builder-masthead'))));
    measure();
    await press(dayOf(v, 4)); measure();
    await wait(600); measure();
    await act(async () => { read(); }); await wait(600); measure();
    await type(v, 'Plan name', ''); measure();
    expect([place(), tall]).toEqual(['p3', [233, 233, 233, 233, 233]]);
  });
  it.each([{ width: 320, height: 568, top: 20, bottom: 0 }, { width: 375, height: 667, top: 20, bottom: 0 }])('%j, text times 2: far down the list "Check again" stands in sight, over the tab bar and what lies on it', async (phone) => {
    await size(phone, 2);
    const v = await open(undefined, phone);
    await type(v, 'Plan name', 'Legs');
    await wait(3_000);
    await act(async () => { await fireEvent.scroll(v.getByTestId('builder-page'), { nativeEvent: { contentOffset: { x: 0, y: 400 }, contentSize: { height: 2_000, width: phone.width }, layoutMeasurement: { height: 300, width: phone.width } } }); });
    mockWorld.undo = 500;
    await press(v.getByLabelText('Undo last change'));
    await wait(1_000);
    const room = phone.height - phone.bottom - 60; // the tab bar
    const { all, at } = laid(v, 'builder-screen', { ...phone, height: room }, 2);
    const again = all.find((p) => p.part.props.accessibilityLabel === 'Check again')!;
    expect([again.height >= 43.5, end(again) <= (at('builder-foot')?.y ?? room)]).toEqual([true, true]);
  });
  it.each([[{ width: 375, height: 667, top: 20, bottom: 0 }, 1], [{ width: 375, height: 667, top: 20, bottom: 0 }, 1.3], [{ width: 360, height: 640, top: 24, bottom: 0 }, 1.3]])('%j, text times %d: a whole row stands between the top and the tab bar', async (phone, fontScale) => {
    await size(phone, fontScale);
    const v = await open(undefined, phone);
    const { at } = laid(v, 'builder-screen', phone, fontScale);
    expect(end(at('row-0-header'))).toBeLessThanOrEqual(phone.height - 60);
  });
  it.each([[IPHONE, 1], [IPHONE, 1.3], [{ width: 375, height: 667, top: 20, bottom: 0 }, 1], [{ width: 375, height: 667, top: 20, bottom: 0 }, 1.3], [{ width: 360, height: 640, top: 24, bottom: 0 }, 1.3], [{ width: 320, height: 568, top: 20, bottom: 0 }, 1.3]])('a client\'s copy, %j, text times %d: "Assign to Jordan for today" and its answer stand over the tab bar; where Roman and large text leave no room for them, the page comes to the answer and the button stays in sight', async (phone, fontScale) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p6', clientId: 'c1', clientName: 'Jordan Reyes' }, phone);
    await press(v.getByTestId('client-copy-assign'));
    await wait(400);
    const { at } = laid(v, 'builder-screen', phone, fontScale);
    const [button, answer] = [at('client-copy-assign'), at('client-copy-note')];
    const [room, top, copy] = [phone.height - phone.bottom - 60, at('builder-page').y, at('client-copy-bar')];
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const lay = (id: string, y: number, height: number) => fireEvent(v.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y, width: phone.width, height } } });
    await act(async () => { await lay('builder-page', top, room - top); await lay('client-copy-bar', copy.y - top, copy.height); });
    const [{ y: moved } = { y: 0 }] = (to.mock.calls.pop() ?? []) as { y: number }[];
    expect([button.height >= 44, Math.round(button.x), Math.round(wide(button)), answer.y >= end(button), end(answer) - moved <= room + 0.5, end(button) - moved <= room, button.y - moved >= top]).toEqual([true, 24, phone.width - 24, true, true, true, true]);
    // ROMAN-NOTICE-M: what Roman is takes 55 points here, so on the smallest phone with large text the button begins over the tab bar and ends under it.
    expect([moved > 0, end(button) > room, button.y < room]).toEqual([phone.width === 320, phone.width === 320, true]);
  });
  it('a program\'s name of 120 letters and a workout\'s name of two lines leave the two buttons in the bar', async () => {
    const phone = { ...IPHONE, width: 320 };
    await size(phone, 1.3);
    mockWorld.plans.p2.name = 'Upper body strength, heavy top sets and back off';
    const v = await open(undefined, phone);
    await act(async () => { client.setQueryData(['coach', 'programs', 'detail', 'prog'], (was: object) => ({ ...was, name: 'Strength foundations '.repeat(6).slice(0, 120) })); });
    const { all, at } = laid(v, 'builder-screen', phone, 1.3);
    const dots = all.find((p) => p.part.props.accessibilityLabel === 'Workout actions')!;
    expect([wide(dots) <= 320, dots.width >= 43.5, at('builder-top-bar').height < 80]).toEqual([true, true, true]);
    expect(all.find((p) => p.part.props.accessibilityLabel === 'Plan name')!.height).toBeGreaterThan(90);
  });
  it.each([[320, 1], [320, 1.3], [320, 2], [390, 1.3]])('the pill with its longest words ends inside the page at %d wide, text times %d', async (width, fontScale) => {
    const v = await render(<View style={{ paddingHorizontal: 24 }}><AutosaveStatusPill testID="pill" status="offline" mirrorDegraded lastSavedAt={null} onPress={jest.fn()} /></View>);
    client = new QueryClient();
    const all = onPhone([v.toJSON() as unknown as Part], { width, height: 844, fontScale });
    const words = all.find((p) => p.part.type === 'Text' && /^Unable to save/.test(wordsOf(p.part)))!;
    expect([wide(words) <= width - 24, all.filter((p) => wide(p) > width - 24 + 0.5 && p.x >= 24).length]).toEqual([true, 0]);
    expect((words.part.props as { numberOfLines?: number }).numberOfLines).toBeUndefined();
  });
  it.each([[320, 1.3], [320, 2], [390, 1]])('the sheet at %d wide, text times %d: every line whole and high enough, "Done" over the edge of the phone', async (width, fontScale) => {
    const phone = { ...IPHONE, width };
    await size(phone, fontScale);
    const v = await open({ planId: 'p6', clientId: 'c1', clientName: 'Jordan Reyes' }, phone);
    await openMenu(v);
    const { all } = laid(v, 'builder-menu-sheet', phone, fontScale);
    const rows = all.filter((p) => /^menu-/.test(String(p.part.props.testID)));
    expect([rows.length, rows.filter((r) => r.height < 44)]).toEqual([6, []]);
    expect(all.filter((p) => p.part.type === 'Text' && (p.x < 23.5 || wide(p) > width - 23.5)).map((p) => wordsOf(p.part))).toEqual([]);
    await line(v, 'minutes');
    const { at } = laid(v, 'builder-menu-page', phone, fontScale);
    expect([at('menu-done').height >= 44, end(at('menu-done')) <= phone.height - phone.bottom, at('builder-menu-sheet').y > 0]).toEqual([true, true, true]);
  });
  const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
  it.each([[IPHONE, 336, 1], [IPHONE, 336, 1.3], [SMALL, 260, 1], [SMALL, 260, 1.3], [SMALL, 260, 2]])('%j with a keyboard of %d, text times %d: the box for the minutes and "Done" stand over it', async (phone, keyboard, fontScale) => {
    await size(phone, fontScale);
    const v = await open(undefined, phone);
    await openMenu(v);
    await line(v, 'minutes');
    const tell = (id: string, height: number) => fireEvent(v.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height } }, persist: () => undefined });
    const keys = (name: string) => act(async () => { DeviceEventEmitter.emit(name, { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
    await tell('builder-menu-page', phone.height);
    await keys('keyboardWillShow');
    const { all, at } = laid(v, 'builder-menu-page', phone, fontScale);
    const [area, box] = [at('builder-menu-scroll'), all.find((p) => p.part.props.accessibilityLabel === 'Estimated duration in minutes')!];
    expect([at('builder-menu-sheet').y >= 0, end(area) <= at('menu-done').y, end(at('menu-done')) <= phone.height - keyboard, box.height >= 44]).toEqual([true, true, true, true]);
    // The keyboard is up: the sheet is sent to the box in use, where it must be.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const content = all[all.indexOf(area) + 1];
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, say: (x: number, y: number, w: number, h: number) => void) => say(box.x, box.y - content.y, box.width, box.height) } as never);
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear().mockImplementation(() => undefined);
    await tell('builder-menu-scroll', area.height);
    await keys('keyboardDidShow');
    await wait(50);
    const sent = to.mock.contexts.flatMap((c, i) => ((c as ScrollView).props.testID === 'builder-menu-scroll' ? [(to.mock.calls[i][0] as { y: number }).y] : []));
    const by = sent[sent.length - 1] ?? 0;
    expect([box.y - by >= area.y - 0.5, end(box) - by <= end(area) + 0.5, fontScale < 2 || by > 0]).toEqual([true, true, true]);
    await keys('keyboardDidHide');
  });
});
