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
  it.each([320, 344, 353, 360, 375, 384, 390, 393, 402, 412, 430].flatMap((w) => [1, 1.15, 1.3, 1.5, 2, 3.1].map((f) => [w, f] as [number, number])))(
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
  it.each([[{ width: 375, height: 667, top: 20, bottom: 0 }, 1], [{ width: 375, height: 667, top: 20, bottom: 0 }, 1.3], [{ width: 360, height: 640, top: 24, bottom: 0 }, 1.3]])('%j, text times %d: a whole row stands between the top and the tab bar', async (phone, fontScale) => {
    await size(phone, fontScale);
    const v = await open(undefined, phone);
    const { at } = laid(v, 'builder-screen', phone, fontScale);
    expect(end(at('row-0-header'))).toBeLessThanOrEqual(phone.height - 60);
  });
  it.each([[IPHONE, 1], [IPHONE, 1.3], [{ width: 375, height: 667, top: 20, bottom: 0 }, 1], [{ width: 375, height: 667, top: 20, bottom: 0 }, 1.3], [{ width: 360, height: 640, top: 24, bottom: 0 }, 1.3], [{ width: 320, height: 568, top: 20, bottom: 0 }, 1.3]])('a client\'s copy, %j, text times %d: "Assign to Jordan for today" and its answer stand over the tab bar without a scroll', async (phone, fontScale) => {
    await size(phone, fontScale);
    const v = await open({ planId: 'p6', clientId: 'c1', clientName: 'Jordan Reyes' }, phone);
    await press(v.getByTestId('client-copy-assign'));
    await wait(400);
    const { at } = laid(v, 'builder-screen', phone, fontScale);
    const [button, answer] = [at('client-copy-assign'), at('client-copy-note')];
    expect([button.height >= 44, Math.round(button.x), Math.round(wide(button)), answer.y >= end(button), end(answer) <= phone.height - phone.bottom - 60]).toEqual([true, 24, phone.width - 24, true, true]);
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
  it.each([320, 360, 375, 390, 430].flatMap((w) => [1, 1.3, 2].map((f) => [w, f] as [number, number])))('the sheet at %d wide, text times %d: every line whole and high enough, "Done" over the edge of the phone', async (width, fontScale) => {
    const phone = { ...IPHONE, width };
    await size(phone, fontScale);
    const v = await open({ planId: 'p6', clientId: 'c1', clientName: 'Jordan Reyes' }, phone);
    await openMenu(v);
    const { all } = laid(v, 'builder-menu-sheet', phone, fontScale);
    const rows = all.filter((p) => /^menu-/.test(String(p.part.props.testID)));
    expect([rows.length, rows.filter((r) => r.height < 44)]).toEqual([5, []]);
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
