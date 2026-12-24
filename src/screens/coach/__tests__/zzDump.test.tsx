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
import { closeRow, openRow } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens, radius } from '../../../theme/tokens';
import { ScreenTopBar } from '../../../ui';
import { queryClient as appClient } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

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
const mockEnv = { plan: 'here' as 'here' | 'never' | 'fail', exercises: FIVE as object[], name: 'Full body A', search: 'three' as 'three' | 'fail', undo: 'ok' as 'ok' | 'lost' | 'refused', head: 0 };
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
const mockHttp = (status: number, data: object = {}) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data, headers: {} } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {
  get: (url: string) => (url.endsWith('/revisions') ? Promise.resolve({ data: { revisions: [] } }) : mockEnv.plan === 'never' ? new Promise(() => undefined) : mockEnv.plan === 'fail' ? mockHttp(402)
    : Promise.resolve({ data: { id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, exercises: JSON.parse(JSON.stringify(mockEnv.exercises)) } })),
  patch: (url: string, body: { lock_token: string }) => {
    if (mockEnv.undo === 'refused') return mockHttp(403);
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
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Programs' }, { name: 'CoachWorkoutBuilder', params: { planId } }] }}>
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
  Object.assign(mockEnv, { plan: 'here', exercises: FIVE, name: 'Full body A', search: 'three', undo: 'ok', head: 0 });
});
afterEach(() => { authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks(); });

const BLOCK = { superset_group_id: 'g' };
const DRAWN = [
  rowOf('squat', 0, { sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185, rest_seconds: 150, notes: 'Pause one second at the bottom.' }),
  rowOf('seed:push-001', 1, { reps_or_duration_seconds: 6, weight_lbs: 155, rest_seconds: 120, notes: 'Elbows tucked, bar to the lower chest.' }),
  rowOf('hinge', 2, { reps_or_duration_seconds: 8, weight_lbs: 135 }), rowOf('row', 3, BLOCK), rowOf('plank', 4, BLOCK),
];
// ─── On the phone ────────────────────────────────────────────────────────────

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
async function laid(v: View, phone: Phone, fontScale: number, tabs = 0, exercise = false) {
  let page = [v.toJSON()].flat()[0] as unknown as Part;
  if (exercise) while (page.props.testID !== 'builder-exercise-page') page = page.children!.find((c): c is Part => typeof c !== 'string' && holds(c, 'builder-exercise-page'))!;
  else for (;;) { // down to the page itself: the stack around it stands on parts of the phone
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


const dump = (name: string, all: Placed[]) => process.stdout.write(`\nDUMP ${name}\n` + all.filter((p) => p.width > 0).map((p) => `DUMP ${p.y.toFixed(1)}-${end(p).toFixed(1)} x${p.x.toFixed(0)}-${wide(p).toFixed(0)} ${p.part.type} ${p.part.props.testID ?? ''} ${(p.part.type === 'Text' ? said(p.part) : p.part.props.accessibilityLabel ?? '').slice(0, 60)}`).join('\n') + '\n');
it('list', async () => { await size(IPHONE, 1); mockEnv.exercises = DRAWN; const v = await open('p1'); dump('list', (await laid(v, IPHONE, 1, 94)).all); });
it.each([1, 4])('page %d', async (i) => { await size(IPHONE, 1); mockEnv.exercises = DRAWN; const v = await open('p1'); await openRow(v, i); dump(`page ${i}`, (await laid(v, IPHONE, 1, 0, true)).all); });
