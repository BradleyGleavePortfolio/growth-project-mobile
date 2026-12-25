/**
 * BUILDER-PICKER-M: "Add exercise" opens a page that adds several exercises at once (K3 C_picker, C_offline). The real builder in
 * the real stack, with demo answers in place of the server; the list of exercises is the one in the phone. What a web picture
 * cannot show is laid out by the phone's own engine (phoneScreen.ts). Names of people and programs are made up.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, Text, View as Box } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { lightTokens } from '../../../theme/tokens';
import { authEvents } from '../../../utils/authEvents';
import { exerciseById, PICKER_ROWS, pickExercises } from '../../../utils/workout/exerciseSearch';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';

const { addExercises, openPicker, openRow, rowsOf, tick } = builderRows({ act, fireEvent, within });

const [SQUAT, BENCH, RDL, PULL] = ['seed:legs-001', 'seed:push-001', 'seed:legs-003', 'seed:pull-001'];
const rowOf = (ex: string, i = 0) => ({
  id: `10000000-0000-4000-8000-00000000000${i}`, workout_plan_id: 'p1', exercise_external_id: ex, order: i + 1, sets: 4, reps_or_duration_seconds: 5,
  unit: 'reps', rest_seconds: 150, weight_lbs: 185, superset_group_id: null, notes: 'Pause one second.',
});
const mockEnv = { rows: [] as object[], name: 'Full body A', program: 'program-1' as string | null, autosave: true, head: 0, puts: [] as unknown[], hold: undefined as Promise<void> | undefined, read: undefined as Promise<void> | undefined, ai: null as object | null };
const mockParams: Record<string, unknown> = {};
const mockTok = () => (0xabc000 + mockEnv.head).toString(16).padStart(16, '0');
jest.mock('../../../services/api', () => {
  const plan = () => ({ id: 'p1', coach_id: 'c', name: mockEnv.name, type: 'strength', duration_estimate_minutes: 55, created_at: '', updated_at: '', archived_at: null, program_id: mockEnv.program, exercises: JSON.parse(JSON.stringify(mockEnv.rows)) });
  return { __esModule: true, default: {
    get: async (url: string) => { if (!url.endsWith('/revisions')) await mockEnv.read; return { data: url.endsWith('/revisions') ? { revisions: [] } : plan() }; },
    patch: async (url: string, body: { lock_token: string }) => {
      if (url.endsWith('/autosave') && body.lock_token !== mockTok()) throw Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { code: 'autosave_lock_stale', head_revision_index: mockEnv.head, lock_token: mockTok() }, headers: {} } });
      mockEnv.head += 1;
      return { data: { head_revision_index: mockEnv.head, lock_token: mockTok(), saved_at: '2026-12-25T00:00:00.000Z' } };
    },
    post: async () => ({ data: plan() }),
    put: async (_url: string, body: { rows: unknown[] }) => { mockEnv.puts.push(body.rows); await mockEnv.hold; return { data: [] }; },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: () => new Promise(() => undefined), search: () => { throw new Error('the page asks no server'); } } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => mockEnv.ai } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { get mwbAutosave() { return mockEnv.autosave; } }, isFeatureEnabled: () => false }));
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { Text: Sign } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size, color }: { name: string; size: number; color: string }) => <Sign testID={`sign-${name}`} accessible={false} style={{ fontFamily: 'ionicons', fontSize: size, lineHeight: size, color }} allowFontScaling={false}>{'\ue900'}</Sign> };
});

type Node = { type: string; props: Record<string, any>; parent: Node | null; children: (Node | string)[] };
type View = Awaited<ReturnType<typeof render>>;
type Phone = { width: number; height: number; top: number; bottom: number };
const IPHONE: Phone = { width: 390, height: 844, top: 47, bottom: 34 };
const SMALL: Phone = { width: 375, height: 667, top: 20, bottom: 0 };
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style) ?? {}) as Record<string, any>;
const wait = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });

const Stack = createNativeStackNavigator<Record<'Programs' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>>();
const nav = createNavigationContainerRef<Record<'Programs' | 'CoachWorkoutBuilder' | 'SupportInbox', object | undefined>>();
let client: QueryClient;
async function open(planId: 'p1' | 'new' = 'p1', phone: Phone = IPHONE): Promise<View> {
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Programs' }, { name: 'CoachWorkoutBuilder', params: planId === 'new' ? {} : { planId, ...mockParams } }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Programs">{() => null}</Stack.Screen>
            <Stack.Screen name="CoachWorkoutBuilder" component={CoachWorkoutBuilderScreen} />
            <Stack.Screen name="SupportInbox">{() => <Text>The support inbox</Text>}</Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await wait(500);
  return v;
}
/** The builder with its page to add from open. */
const openIt = async (planId?: 'p1' | 'new', phone?: Phone) => { const v = await open(planId, phone); await openPicker(v); await wait(100); return v; };
const box = (v: View) => v.getByLabelText('Search exercise catalog');
const type = (v: View, text: string) => act(async () => { await fireEvent.changeText(box(v), text); });
const pillsOf = (v: View) => ['picker-muscle', 'picker-equipment'].map((id) => v.getByTestId(id).props.accessibilityLabel);
const foot = (v: View) => { const { accessibilityLabel, accessibilityState } = v.getByTestId('picker-add').props; return [accessibilityLabel, !accessibilityState.disabled]; };
const heads = (v: View) => within(v.getByTestId('picker-list')).getAllByRole('header').map((h) => h.props.children);
const spoken = (v: View) => within(v.getByTestId('picker-list')).queryAllByTestId(/^pick-/).map((r) => r.props.accessibilityLabel as string);
const ticked = (v: View) => v.queryAllByRole('checkbox', { checked: true }).map((r) => r.props.testID);
const recents = (v: View) => v.queryAllByTestId(/^recent-/).map((r) => exerciseById(r.props.testID.slice(7))!.name);
const isOpen = (v: View) => !!v.queryByTestId('exercise-picker');
const choose = async (v: View, pill: 'muscle' | 'equipment', choice: string) => { await press(v.getByTestId(`picker-${pill}`)); await press(v.getByRole('radio', { name: choice })); };
const NEW = '3 \u00d7 8 \u00b7 rest 1:30';
const line = (on: boolean) => act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: on, isInternetReachable: on }); });
const signIn = (id: string) => act(async () => { await setUserCache({ id } as CurrentUser); });

const window0 = Dimensions.get('window');
let said: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  await setUserCache({ id: 'coach-1' } as CurrentUser);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockClear().mockImplementation(() => undefined);
  Object.assign(mockEnv, { rows: [rowOf(SQUAT)], name: 'Full body A', program: 'program-1', autosave: true, head: 0, puts: [], hold: undefined, read: undefined });
});
afterEach(async () => {
  await line(true); await clearUserCache();
  authEvents.emit('logout'); client.clear(); Dimensions.set({ window: window0, screen: window0 }); jest.useRealTimers(); jest.restoreAllMocks();
});



const out = (line: string) => process.stdout.write(`LO>> ${line}\n`);
const clock = process.hrtime.bigint.bind(process.hrtime);
it('what an iPhone says aloud while a coach types on a page that opened on Legs', async () => {
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
  const v = await openIt();
  for (const t of ['squat', 'bench', 'bench pr', 'bensh', '']) { aloud.mockClear(); await type(v, t); await wait(800); out(`"${t}": ${JSON.stringify(aloud.mock.calls.map(([w]) => w))}`); }
});
it('how long a letter takes over the whole list', async () => {
  const took: number[] = [];
  for (const word of ['barbell bench press', 'single leg romanian deadlift', 'b', 'e', 'zzz']) for (let n = 1; n <= word.length; n += 1) {
    const from = clock(); pickExercises(PICKER_ROWS, word.slice(0, n), 'legs'); pickExercises(PICKER_ROWS, word.slice(0, n), 'All'); took.push(Number(clock() - from) / 1e6);
  }
  const s = [...took].sort((a, b) => a - b);
  out(`search of one letter: half under ${s[Math.floor(s.length / 2)].toFixed(1)} ms, the slowest ${s[s.length - 1].toFixed(1)} ms, the first ${took[0].toFixed(1)} ms`);
});
it('Ask AI was asked for on the way in, and the page to add from is opened before the workout is read', async () => {
  mockEnv.ai = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' };
  mockParams.openAi = true;
  let come: () => void = () => undefined;
  mockEnv.read = new Promise<void>((done) => { come = done; });
  const v = await openIt();
  await act(async () => { come(); }); await wait(1_000);
  out(`picker open: ${isOpen(v)}, the sheet of Ask AI open too: ${!!v.queryByTestId('ai-builder-sheet')}`);
  delete mockParams.openAi;
});
it('every exercise taken out, then two added: they stand there, and the page goes to them', async () => {
  const v = await open();
  await openRow(v, 0); await press(v.getByText('Remove from this day'));
  expect(v.getByText('No exercises yet. Add the first one below.')).toBeTruthy();
  await openPicker(v);
  expect(pillsOf(v)[0]).toBe('Muscle: All');
  for (const id of [PULL, RDL]) await tick(v, id);
  await press(v.getByTestId('picker-add'));
  expect(rowsOf(v).map((r) => r.name)).toEqual(['Pull Up', 'Romanian Deadlift']);
});
it('typed with capitals, blanks and a dash, on every muscle: the same first answer', async () => {
  const v = await openIt();
  for (const m of ['All muscles', 'Chest', 'Back', 'Cardio']) {
    await choose(v, 'muscle', m);
    for (const [t, first] of [['  Bench   PRESS ', 'Barbell Bench Press'], ['Push-Ups', 'Push Up'], ['ROMANIAN deadlift', 'Romanian Deadlift'], ['Farmer\u2019s walk', 'Farmers Walk']]) {
      await type(v, t); expect([m, t, spoken(v)[0]?.split(', ')[0]]).toEqual([m, t, first]);
    }
    await type(v, '');
  }
});
