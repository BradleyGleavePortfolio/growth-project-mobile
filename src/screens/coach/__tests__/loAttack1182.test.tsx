/**
 * COACH-BUILDER-C-M: the workout builder in Style C (K3 C_day, C_row, C_picker). The real page in the real stack, with demo
 * answers in place of the server. What a web picture cannot show is laid out by the phone's own engine (phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, TextInput } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens, radius } from '../../../theme/tokens';
import { ScreenTopBar } from '../../../ui';
import { queryClient as appClient } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

jest.setTimeout(180_000);
const mockNames: Record<string, string> = {
  squat: 'Back Squat', bench: 'Bench Press', plank: 'Plank', row: 'Single Arm Dumbbell Row With One Knee And Hand On A Flat Bed', hinge: 'Romanian Deadlift',
};
const LONG = mockNames.row; // 60 letters
const rowOf = (ex: string, i: number, more: object = {}) => ({
  id: `10000000-0000-4000-8000-00000000000${i}`, workout_plan_id: 'p1', exercise_external_id: ex, order: i + 1, sets: 3, reps_or_duration_seconds: 10,
  unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null, ...more,
});
const FIVE = [
  rowOf('squat', 0, { notes: 'Pause one second at the bottom.' }), rowOf('bench', 1), rowOf('plank', 2, { unit: 'seconds', reps_or_duration_seconds: 45 }),
  rowOf('row', 3), rowOf('hinge', 4),
];
const mockEnv = { plan: 'here' as 'here' | 'never' | 'fail', exercises: FIVE as object[], name: 'Full body A', search: 'three' as 'three' | 'fail', undo: 'ok' as 'ok' | 'lost', head: 0, pill: null as null | object, patch: 'ok' as 'ok' | 'net' | 403, clientId: undefined as string | undefined };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
const mockHttp = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data, headers: {} } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: (url: string) => (url.endsWith('/revisions') ? Promise.resolve({ data: { revisions: [] } }) : mockEnv.plan === 'never' ? new Promise(() => undefined) : mockEnv.plan === 'fail' ? mockHttp(402)
    : Promise.resolve({ data: { id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, exercises: JSON.parse(JSON.stringify(mockEnv.exercises)) } })),
  patch: (url: string, body: { lock_token: string }) => {
    if (mockEnv.patch === 'net') return Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
    if (mockEnv.patch === 403) return mockHttp(403, { code: 'forbidden' });
    if (!url.endsWith('/autosave') || body.lock_token !== mockTok()) return mockHttp(409, { code: 'autosave_lock_stale', head_revision_index: mockEnv.head, lock_token: mockTok() });
    mockEnv.head += 1;
    return Promise.resolve({ data: { head_revision_index: mockEnv.head, lock_token: mockTok(), saved_at: '2026-12-22T00:00:00.000Z' } });
  },
  post: () => { if (mockEnv.undo === 'lost') return mockHttp(500); mockEnv.head += 1; return Promise.resolve({ data: { head_revision_index: mockEnv.head, lock_token: mockTok() } }); },
  put: () => new Promise(() => undefined),
} }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: mockNames[id] } }),
  search: async () => { if (mockEnv.search === 'fail') throw { response: { status: 403, data: {} } };
    return { data: { items: ['Back Squat', 'Goblet Squat', 'Split Squat'].map((name) => ({ id: name, name, bodyPart: 'upper legs' })), nextCursor: null, total: 3 } }; },
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('../../../components/workout/AutosaveStatusPill', () => {
  const Real = jest.requireActual('../../../components/workout/AutosaveStatusPill').default;
  return { __esModule: true, default: (p: object) => <Real {...p} {...(mockEnv.pill ?? {})} /> };
});
// Each sign says its name and its colour, and is as large as on the phone.
jest.mock('@expo/vector-icons', () => {
  const { Text } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) => <Text testID={`sign-${name}`} accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Text> };
});

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type View = Awaited<ReturnType<typeof render>>;
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const up = (n: unknown) => { const all: Node[] = []; for (let p = (n as Node).parent; p; p = p.parent) all.push(p); return all; };
const GREEN = lightTokens.surface.masthead;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 100) await act(async () => { await jest.advanceTimersByTimeAsync(100); }); };

const Stack = createNativeStackNavigator<Record<'Programs' | 'CoachWorkoutBuilder', object | undefined>>();
const nav = createNavigationContainerRef<Record<'Programs' | 'CoachWorkoutBuilder', object | undefined>>();
let client: QueryClient;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
async function open(planId: string | undefined, phone: Phone = IPHONE): Promise<View> {
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Programs' }, { name: 'CoachWorkoutBuilder', params: { planId, ...(mockEnv.clientId ? { clientId: mockEnv.clientId, clientName: 'Bartholomew Featherstonehaugh' } : {}) } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Programs">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBarBand />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(1_000);
  return v;
}
const clock = (v: View) => flat(v.getByTestId('status-bar-band')).backgroundColor;
const type = (v: View, l: string, t: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(l), t); });
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });

const window0 = Dimensions.get('window');
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  Object.assign(mockEnv, { plan: 'here', exercises: FIVE, name: 'Full body A', search: 'three', undo: 'ok', head: 0, pill: null, patch: 'ok', clientId: undefined });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks(); });

/** What phoneScreen.ts does not know, as what it is on a phone: a left edge is room at the left, the italic is no wider than the upright, an auto margin moves a part sideways only. */
function known(part: Part): Part {
  const { marginStart, borderLeftWidth = 0, ...style } = flat(part);
  if (/_Italic$/.test(style.fontFamily ?? '')) style.fontFamily = style.fontFamily.replace('_Italic', '');
  if (marginStart !== undefined && marginStart !== 'auto') throw new Error('a margin with a width moves the parts beside it');
  if (borderLeftWidth) style.paddingLeft = borderLeftWidth + (style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0);
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const holds = (part: Part, id: string): boolean => part.props.testID === id || (part.children ?? []).some((c) => typeof c !== 'string' && holds(c, id));
const said = (part: Part | string): string => (typeof part === 'string' ? part.replace(/[\ue000-\uf8ff]/g, '') : (part.children ?? []).map(said).join(''));
const end = (p: Placed) => p.y + p.height;
const wide = (p: Placed) => p.x + p.width;
/** The page alone, as the phone's engine places it before any scroll, and at any size of text. */
async function laid(v: View, phone: Phone, fontScale: number, tabs = 0) {
  let page = [v.toJSON()].flat()[0] as unknown as Part;
  for (;;) { // down to the page itself: the stack around it stands on parts of the phone
    const next = page.children?.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-top-bar'));
    if (!next || flat(page).paddingTop === phone.top + 12) break;
    page = next;
  }
  const all = onPhone([known(page)], { width: phone.width, height: phone.height - tabs, fontScale });
  const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
  const inside = (p: Placed) => { const ids = new Set<Part>(); const walk = (q: Part) => { ids.add(q); q.children?.forEach((c) => typeof c !== 'string' && walk(c)); }; walk(p.part); return all.filter((q) => ids.has(q.part)); };
  return { all, at, inside, buttons: all.filter((p) => p.part.props.accessibilityRole === 'button'), text: (w: string) => all.find((p) => p.part.type === 'Text' && said(p.part) === w)! };
}
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const ANDROID: Phone = { width: 360, height: 640, top: 24, bottom: 0 };
const size = async (phone: Phone, fontScale: number) => { const w = { width: phone.width, height: phone.height, scale: 3, fontScale }; await act(async () => { Dimensions.set({ window: w, screen: w }); }); };


const TINY: Phone = { width: 320, height: 568, top: 20, bottom: 0 };
const N120 = 'Upper body strength, week three, heavy top sets and back off sets, then carries and a long easy walk to end it all ok go';
const TWELVE = Array.from({ length: 12 }, (_, i) => rowOf(['squat', 'bench', 'plank', 'row', 'hinge'][i % 5], i, i % 3 === 0 ? { notes: 'Pause one second at the bottom, then drive up hard. Keep the heels down and the chest tall all the way.' } : { reps_or_duration_seconds: 1200, rest_seconds: 1200, sets: 100 }))
  .map((r, i) => ({ ...r, id: `10000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}` }));
const LONG_PILLS: [string, object][] = [
  ['offline', { status: 'offline' }], ['elsewhere', { status: 'conflict' }], ['unable', { status: 'offline', mirrorDegraded: true }], ['no access', { status: 'offline', refused: true }], ['syncing', { status: 'syncing' }],
];
const STATES: [string, () => string | undefined][] = [
  ['120 letters and twelve exercises', () => { Object.assign(mockEnv, { name: N120, exercises: TWELVE }); return 'p1'; }],
  ['none', () => { mockEnv.exercises = []; return 'p1'; }], ['loading', () => { mockEnv.plan = 'never'; return 'p1'; }], ['failed', () => { mockEnv.plan = 'fail'; return 'p1'; }],
  ['a client copy', () => { mockEnv.clientId = 'c1'; return 'p1'; }], ['new', () => undefined],
  ...LONG_PILLS.map(([n, pill]) => [`pill ${n}`, () => { mockEnv.pill = pill; return 'p1'; }] as [string, () => string]),
];
const parents = (all: Placed[]) => { const m = new Map<Part, Part>(); all.forEach((p) => p.part.children?.forEach((c) => { if (typeof c !== 'string') m.set(c, p.part); })); return m; };
const faults = (l: Awaited<ReturnType<typeof laid>>, phone: Phone, tabs: number) => {
  const { all, at, buttons } = l; const out: string[] = []; const where = new Map(all.map((p) => [p.part, p])); const up2 = parents(all);
  const name = (p: Placed) => `${p.part.props.testID ?? p.part.props.accessibilityLabel ?? ''}|${said(p.part).slice(0, 40)}`;
  const seen = all.filter((p) => p.width > 0 && p.height > 0 && flat(p.part).position !== 'absolute');
  seen.forEach((p) => { if (p.x < -0.5 || wide(p) > phone.width + 0.5) out.push(`off the page: ${name(p)} ${p.x} ${wide(p)}`); });
  buttons.forEach((b) => { if (b.width < 43.5 || b.height < 43.5) out.push(`small: ${name(b)} ${b.width}x${b.height}`); });
  // A word or a box ends inside every part around it that has an edge or a ground.
  seen.forEach((p) => { if (p.part.type !== 'Text' && !/TextInput/.test(p.part.type)) return;
    for (let q = up2.get(p.part); q; q = up2.get(q)) { const f = flat(q); const w = where.get(q); if (!w || !(f.borderWidth || f.backgroundColor)) continue;
      if (p.x < w.x - 0.5 || wide(p) > wide(w) + 0.5 || p.y < w.y - 0.5 || (end(p) > end(w) + 0.5 && !/ScrollView/.test(q.type) && f.flex !== 1)) { out.push(`out of its box: ${name(p)} [${p.x.toFixed(0)} ${wide(p).toFixed(0)}] in [${w.x.toFixed(0)} ${wide(w).toFixed(0)}]`); break; } } });
  const over = (a: Placed, b: Placed) => Math.min(wide(a), wide(b)) - Math.max(a.x, b.x) > 0.5 && Math.min(end(a), end(b)) - Math.max(a.y, b.y) > 0.5;
  const scrolled = [...buttons.filter((b) => !['ai-prompt-bar', 'builder-top-bar-back'].includes(String(b.part.props.testID))), ...all.filter((p) => /TextInput/.test(p.part.type))];
  scrolled.forEach((a, i) => scrolled.slice(i + 1).forEach((b) => { if (over(a, b)) out.push(`on each other: ${name(a)} ${name(b)}`); }));
  if (at('ai-prompt-bar') && end(at('ai-prompt-bar')) > phone.height - tabs + 0.5) out.push('the bar is under the edge');
  const area = all.find((p) => /ScrollView/.test(p.part.type))!;
  if (area.height < phone.height * 0.33) out.push(`little room: ${area.height}`);
  return out;
};
const PHONES = [IPHONE, SMALL, ANDROID, TINY].flatMap((p) => [1, 1.3, 2].map((f) => [`${p.width}x${p.height}`, f, p] as const));
describe('LO: every state at every size', () => {
  it.each(STATES.flatMap(([n, set]) => PHONES.map(([s, f, p]) => [n, s, f, p, set] as const)))('%s, %s, text %d', async (n, _s, f, phone, set) => {
    await size(phone, f);
    const v = await open(set(), phone);
    const tabs = 60 + phone.bottom;
    const l = await laid(v, phone, f, tabs);
    const found = faults(l, phone, tabs);
    if (/pill|120/.test(n)) process.stderr.write(`\nLO ${n} ${_s} ${f}: name ${l.all.find((p) => /TextInput/.test(p.part.type))!.height.toFixed(0)} mast ${l.at('builder-masthead')?.height.toFixed(0)} area ${l.all.find((p) => /ScrollView/.test(p.part.type))!.height.toFixed(0)}`);
    expect(found).toEqual([]);
  });
});

describe('LO: the search with the keyboard up on an iPhone', () => {
  it.each([['390x844', IPHONE, 336], ['375x667', SMALL, 260]] as const)('%s: what the search says is in sight', async (_s, phone, keyboard) => {
    await size(phone, 1);
    const v = await open('p1', phone);
    const tabs = 60 + phone.bottom;
    const full = await laid(v, phone, 1, tabs);
    const area0 = full.all.find((p) => /ScrollView/.test(p.part.type))!;
    const box = (l: typeof full) => l.all.find((p) => p.part.props.accessibilityLabel === 'Search exercise catalog')!;
    const save = full.at('builder-save');
    const [top, content] = [box(full).y - area0.y, end(save) - area0.y + 32];
    const room0 = area0.height;
    const y0 = content - room0; // scrolled to the end, where the search is
    const kb = await laid(v, { ...phone, height: phone.height - keyboard + 0 }, 1, 0);
    const room = kb.all.find((p) => /ScrollView/.test(p.part.type))!.height;
    const calls: number[] = [];
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_t: unknown, d: (x: number, y: number, w: number, h: number) => void) => d(24, top, 342, box(full).height) } as never);
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => { calls.push(o.y); }) as never);
    const scroll = v.queryByTestId('builder-page')!;
    if (scroll) await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: room } } });
    if (scroll) await fireEvent(scroll, 'scroll', { nativeEvent: { contentOffset: { y: y0, x: 0 }, layoutMeasurement: { height: room, width: 1 }, contentSize: { height: content, width: 1 } } });
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
    const seenTo = (y: number) => y + room;
    await type(v, 'Search exercise catalog', 'squat');
    await wait(600);
    const after = await laid(v, phone, 1, tabs);
    if (scroll) await fireEvent(scroll, 'contentSizeChange', phone.width, content + 180);
    const y = Math.max(y0, ...calls);
    const hits = ['Back Squat', 'Goblet Squat', 'Split Squat'].map((w) => after.all.filter((p) => p.part.type === 'Text' && said(p.part) === w).slice(-1)[0]).map((p) => end(p) - after.all.find((q) => /ScrollView/.test(q.part.type))!.y);
    process.stderr.write(`\nLO search ${_s}: room ${room0} then ${room}; box ${top}..${top + box(full).height}; page at ${y0} then ${y}, seen to ${seenTo(y)}; hits end at ${hits.join(', ')}; calls ${calls.join(',')}`);
    expect(top + box(full).height).toBeLessThanOrEqual(seenTo(y) + 0.5); // the box
    expect(hits.filter((h) => h <= seenTo(y)).length).toBeGreaterThan(0); // and one of what it found
  });
});

it('LO: the words of a refused save and of a lost line are in the green, and a way on', async () => {
  mockEnv.patch = 'net';
  let v = await open('p1');
  await type(v, 'Plan name', 'Full body B'); await wait(15_000);
  const pill = within(v.getByTestId('builder-masthead')).getByTestId('mwb-autosave-pill');
  expect(pill.props.accessibilityLabel).toMatch(/^Offline/);
  mockEnv.patch = 'ok';
  await press(pill); await wait(1_000);
  expect(within(v.getByTestId('builder-masthead')).getByTestId('mwb-autosave-pill').props.accessibilityLabel).toMatch(/^Saved/);
  await v.unmount();
  mockEnv.patch = 403;
  v = await open('p1');
  await type(v, 'Plan name', 'Full body C'); await wait(15_000);
  expect(within(v.getByTestId('builder-masthead')).getByTestId('mwb-autosave-refusal')).toBeTruthy();
});

it('LO: a workout with exercises has no text that begins "1. " any more (what shown() of workoutBuilderAnyLine reads)', async () => {
  const v = await open('p1');
  expect(v.queryAllByTestId(/^row-\d+-header$/)).toHaveLength(5);
  expect(v.queryAllByText(/^\d+\. /)).toHaveLength(5);
});

describe('LO: the box in use with the keyboard up on an iPhone, at its true place', () => {
  it.each([['390x844', IPHONE, 336, 1], ['375x667', SMALL, 260, 1], ['375x667', SMALL, 260, 1.3]] as const)('%s: the name, a number of the seventh exercise, the last note and its lines', async (_s, phone, keyboard, f) => {
    await size(phone, f);
    Object.assign(mockEnv, { exercises: TWELVE });
    const v = await open('p1', phone);
    const tabs = 60 + phone.bottom;
    const full = await laid(v, phone, f, tabs);
    const area = full.all.find((p) => /ScrollView/.test(p.part.type))!;
    const room = (await laid(v, { ...phone, height: phone.height - keyboard }, f, 0)).all.find((p) => /ScrollView/.test(p.part.type))!.height;
    const inputs = full.all.filter((p) => /TextInput/.test(p.part.type));
    const spots = { name: inputs[0], number: inputs.filter((p) => p.part.props.accessibilityLabel === 'Rest (s)')[6], note: inputs.filter((p) => /-note$/.test(String(p.part.props.testID))).slice(-1)[0] };
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    let y = 0;
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => { y = o.y; }) as never);
    const scroll = v.getByTestId('builder-page');
    for (const [what, spot] of Object.entries(spots)) {
      const box = { top: spot.y - area.y, height: spot.height };
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_t: unknown, d: (x: number, y: number, w: number, h: number) => void) => d(24, box.top, 300, box.height) } as never);
      // The coach has the box in the lower half of the page as it was before the keyboard came.
      y = Math.max(0, box.top + box.height - area.height + 20);
      await fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: room } } });
      await fireEvent(scroll, 'scroll', { nativeEvent: { contentOffset: { y, x: 0 }, layoutMeasurement: { height: room, width: 1 }, contentSize: { height: 9_000, width: 1 } } });
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: phone.height - keyboard, width: phone.width, height: keyboard } }); });
      expect([what, box.top >= y - 0.5, box.top + box.height <= y + room + 0.5]).toEqual([what, true, true]);
      if (what !== 'note') continue;
      box.height += 104; // four more lines
      await fireEvent(scroll, 'contentSizeChange', phone.width, 9_104);
      expect(box.top + box.height).toBeLessThanOrEqual(y + room + 0.5);
    }
  });
});
