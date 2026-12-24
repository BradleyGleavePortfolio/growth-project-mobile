/**
 * BUILDER-ASKS-M: a new workout is on no server until "Create plan", so every way off its page asks once before what the coach
 * wrote is gone. The real library, the real builder and the real Programs stack in a real tab bar, in one container that
 * signs out as RootNavigator does (the signed-in tree goes, the container stays). Stand-ins: the network, the phone's question
 * window, and what the phone itself sends (Android's Back button, the end of an iPhone's swipe). Names are made up.
 */
import React from 'react';
import { Alert, BackHandler, Keyboard, Text, type AlertButton } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient as appClient } from '../../../services/queryClient';
import { builderRows } from '../../../testSupport/builderRows';
import { authEvents } from '../../../utils/authEvents';

const mockEnv = { saves: 'work' as 'work' | 'fail' | 'fail the exercises', takes: 100, ai: 'paused' as 'on' | 'paused', made: 0, programId: null as string | null };
const mockPlan = (id: string, name: string) => ({
  id, coach_id: 'c', name, type: 'strength', duration_estimate_minutes: 45, created_at: 'x', updated_at: 'x', archived_at: null, program_id: mockEnv.programId,
  exercises: [{ id: '10000000-0000-4000-8000-000000000000', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 10,
    unit: 'reps', rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null }],
});
const mockWait = () => new Promise<void>((done) => { setTimeout(done, mockEnv.takes); });
const mockLost = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
jest.mock('../../../services/api', () => ({ __esModule: true, coachApi: { getClients: async () => ({ data: [] }) }, default: {
  get: async (url: string) => {
    if (url.endsWith('/saved-workouts')) return { data: { items: [{ id: 'p1', name: 'Leg day', type: 'strength', duration_estimate_minutes: 45, exercise_count: 1, updated_at: 'x' }], next_cursor: null } };
    if (url === '/v1/coach/programs') return { data: { items: [], next_cursor: null, goal_tags: [] } };
    return { data: url.startsWith('/workout-plans/') ? mockPlan(url.split('/')[2], 'Leg day') : {} };
  },
  post: async (_url: string, body: { name: string }) => {
    await mockWait();
    if (mockEnv.saves === 'fail') throw mockLost();
    mockEnv.made += 1;
    return { data: mockPlan('made', body.name) };
  },
  put: async () => { await mockWait(); if (mockEnv.saves !== 'work') throw mockLost(); return { data: mockPlan('made', 'x').exercises }; },
  patch: async (url: string, body: { name: string }) => ({ data: url.endsWith('/autosave')
    ? { head_revision_index: 1, lock_token: '0000000000abc001', saved_at: '2026-12-24T00:00:00.000Z' } : mockPlan(url.split('/')[2], body.name) }),
  delete: async () => ({ data: {} }),
} }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: {
  getById: async (id: string) => ({ data: { id, name: 'Back Squat' } }),
  search: async () => ({ data: { items: [{ id: 'squat', name: 'Back Squat', bodyPart: 'upper legs' }], nextCursor: null, total: 1 } }),
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: mockEnv.ai, credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mwbAutosave: true, mealPlansV2: false, coachLessons: false } };
});
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import ProgramsStackNavigator from '../../../navigation/ProgramsStackNavigator';

const { openRow, pressOn } = builderRows({ act, fireEvent, within });
type View = Awaited<ReturnType<typeof render>>;
type Host = { props: Record<string, any>; queryAll: (match: (n: Host) => boolean) => Host[] };

const Tabs = createBottomTabNavigator();
const Outside = createNativeStackNavigator();
const nav = createNavigationContainerRef<ParamListBase>();
let signOut: () => void = () => undefined;
function Root() {
  const [signedIn, setSignedIn] = React.useState(true);
  signOut = () => setSignedIn(false);
  if (!signedIn) {
    return (
      <Outside.Navigator>
        <Outside.Screen name="Login">{() => <Text>Sign in</Text>}</Outside.Screen>
        <Outside.Screen name="Forgot">{() => <Text>Reset password</Text>}</Outside.Screen>
      </Outside.Navigator>
    );
  }
  return (
    <Tabs.Navigator backBehavior="history" screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="Overview" options={{ tabBarButtonTestID: 'tab-overview' }}>{() => <Text>Overview page</Text>}</Tabs.Screen>
      <Tabs.Screen name="Programs" component={ProgramsStackNavigator} options={{ tabBarButtonTestID: 'tab-programs' }} />
    </Tabs.Navigator>
  );
}

let client: QueryClient;
let androidBack: (() => boolean | null | undefined)[] = [];
const pass = async (ms: number) => { for (let at = 0; at < ms; at += 50) await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };
const press = (n: unknown) => act(async () => { await fireEvent.press(n as never); });
const type = (v: View, label: string, text: string) => act(async () => { await fireEvent.changeText(v.getByLabelText(label), text); });
const here = () => nav.getCurrentRoute()?.name;
const onPage = () => expect(here()).toBe('CoachWorkoutBuilder');
const atList = () => expect(here()).toBe('ProgramsLibrary');

async function start(): Promise<View> {
  client = new QueryClient({ defaultOptions: appClient.getDefaultOptions() });
  const v = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}><NavigationContainer ref={nav}><Root /></NavigationContainer></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await press(v.getByTestId('tab-programs'));
  await pass(500);
  return v;
}
/** As a coach comes to it: Programs, Saved workouts, New workout. */
async function openNew(): Promise<View> {
  const v = await start();
  await press(v.getAllByText('Saved workouts')[0]);
  await pass(500);
  await press(v.getByLabelText('New workout'));
  await pass(500);
  onPage();
  return v;
}
/** A page that opens with something: a saved workout, a client's copy. */
async function openWith(params: object): Promise<View> {
  const v = await start();
  await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder', params, initial: false }); });
  await pass(1_000);
  onPage();
  return v;
}
async function addSquat(v: View) {
  await type(v, 'Search exercise catalog', 'squat');
  await pass(1_000);
  await press(v.getAllByText('Back Squat').at(-1));
  expect(v.getByTestId('row-0-header')).toBeTruthy();
}

/** The native screen of the page: what an iPhone knows of it before a swipe. */
function nativePage(v: View): Host {
  const key = nav.getCurrentRoute()?.key;
  const root = v.root as unknown as Host;
  const [found] = [root, ...root.queryAll(() => true)].filter((n) => n.props?.screenId === key && typeof n.props?.onDismissed === 'function');
  return found;
}
/**
 * What the native stack does with a swipe to the end (react-native-screens 4.25.2, RNSScreen.mm, viewDidDisappear): a page that
 * says preventNativeDismiss is put back and only says that a swipe was held; any other page is gone before the app hears of it.
 */
async function swipeBack(v: View): Promise<'held' | 'gone'> {
  const { props } = nativePage(v);
  expect(props.gestureEnabled).not.toBe(false);
  const held = props.preventNativeDismiss === true;
  await act(async () => { (held ? props.onNativeDismissCancelled : props.onDismissed)({ nativeEvent: { dismissCount: 1 } }); });
  await pass(500);
  return held ? 'held' : 'gone';
}
/** Android's button: the newest listener that takes it ends it. */
const pressAndroidBack = async () => {
  await act(async () => { [...androidBack].reverse().some((take) => take()); });
  await pass(500);
};
const headerBack = async (v: View) => { await press(v.getByLabelText('Back')); await pass(500); };
const programsTab = async (v: View) => { await press(v.getByTestId('tab-programs')); await pass(500); };

const alerts = () => jest.mocked(Alert.alert).mock.calls;
const questions = () => alerts().filter(([title]) => title === 'Leave without saving?');
/** A tap on a button of the newest question. */
const answer = async (label: 'Keep working' | 'Leave') => {
  const button = (questions().at(-1)?.[2] as AlertButton[]).find((b) => b.text === label);
  expect(button).toBeDefined();
  await act(async () => { button?.onPress?.(); });
  await pass(500);
};

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  Object.assign(mockEnv, { saves: 'work', takes: 100, ai: 'paused', made: 0, programId: null });
  androidBack = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  // jest-expo runs as iOS, where BackHandler does nothing: Android's way of handing the button out runs here.
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, take) => {
    androidBack.push(take);
    return { remove: () => { androidBack = androidBack.filter((f) => f !== take); } };
  });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { authEvents.emit('logout'); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

const WAYS: [string, (v: View) => Promise<unknown>][] = [
  ['the Back arrow', headerBack],
  ["an iPhone's swipe", async (v) => expect(await swipeBack(v)).toBe('held')],
  ["Android's Back", pressAndroidBack],
  ['a tap on the tab it stands in', programsTab],
];

const titles = () => alerts().map(([title]) => title);
it('A1 Ask AI saves it first, Back meanwhile, and that save fails: what is said?', async () => {
  mockEnv.ai = 'on';
  const v = await openNew();
  await type(v, 'Plan name', 'Push day A');
  await addSquat(v);
  Object.assign(mockEnv, { takes: 3_000, saves: 'fail' });
  await press(v.getByTestId('ai-prompt-bar'));
  await pass(300);
  await headerBack(v);
  atList();
  await pass(10_000);
  expect({ made: mockEnv.made, titles: titles() }).toEqual({ made: 0, titles: ['Could not save workout'] });
});
it('A2 Create plan runs, Back meanwhile, and it fails: said, and the page is gone', async () => {
  const v = await openNew();
  await type(v, 'Plan name', 'Push day A');
  await addSquat(v);
  Object.assign(mockEnv, { takes: 3_000, saves: 'fail' });
  await press(v.getByTestId('builder-save'));
  await pass(300);
  await headerBack(v);
  await pass(10_000);
  expect({ made: mockEnv.made, titles: titles(), at: here() }).toEqual({ made: 0, titles: ['Could not save workout'], at: 'ProgramsLibrary' });
});
it.each(['work', 'fail'] as const)('A3 Create plan runs while the coach is on another tab: %s', async (how) => {
  const v = await openNew();
  await type(v, 'Plan name', 'Push day A');
  await addSquat(v);
  Object.assign(mockEnv, { takes: 2_000, saves: how });
  await press(v.getByTestId('builder-save'));
  await pass(200);
  await press(v.getByTestId('tab-overview'));
  await pass(8_000);
  expect(here()).toBe('Overview');
  await programsTab(v);
  if (how === 'work') { atList(); expect(titles()).toEqual(['Plan saved']); return; }
  onPage();
  expect(v.getByLabelText('Plan name').props.value).toBe('Push day A');
  await headerBack(v);
  expect(titles()).toEqual(['Could not save workout', 'Leave without saving?']);
});
it('A4 New workout with AI (arrival), its save fails: an empty page is left without a question; with a name it asks', async () => {
  mockEnv.ai = 'on'; mockEnv.saves = 'fail';
  const v = await openWith({ openAi: true });
  await pass(8_000);
  onPage();
  await headerBack(v);
  atList();
  expect(titles()).toEqual([]);
});
it('A5 Keep working, then Create plan: saved once, no second question', async () => {
  const v = await openNew();
  await type(v, 'Plan name', 'Push day A');
  await addSquat(v);
  await programsTab(v);
  await answer('Keep working');
  await press(v.getByTestId('builder-save'));
  await pass(3_000);
  atList();
  expect(titles()).toEqual(['Leave without saving?', 'Plan saved']);
  expect(mockEnv.made).toBe(1);
});
it('A6 Create plan and Back in the same moment: at most one step back, and one workout', async () => {
  const v = await start();
  await act(async () => { nav.navigate('Programs', { screen: 'ProgramForm', initial: false }); });
  await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder' }); });
  await pass(500);
  await type(v, 'Plan name', 'Push day A');
  await act(async () => { await fireEvent.press(v.getByLabelText('Back')); await fireEvent.press(v.getByTestId('builder-save')); });
  await pass(5_000);
  const after = here();
  if (questions().length) await answer('Leave');
  expect([after, here(), titles(), mockEnv.made]).toEqual(['ProgramForm', 'ProgramForm', expect.anything(), 1]);
});
it('A7 a note, a load and a swap are kept by Keep working; the same page after three questions', async () => {
  const v = await openNew();
  await addSquat(v);
  for (let i = 0; i < 3; i += 1) { await headerBack(v); await answer('Keep working'); expect(await swipeBack(v)).toBe('held'); await answer('Keep working'); }
  onPage();
  expect(questions()).toHaveLength(6);
  await pressAndroidBack();
  await answer('Leave');
  atList();
});
