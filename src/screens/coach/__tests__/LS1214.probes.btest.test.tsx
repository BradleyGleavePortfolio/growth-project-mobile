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
let signIn: () => void = () => undefined;
function Root() {
  const [signedIn, setSignedIn] = React.useState(true);
  signOut = () => setSignedIn(false);
  signIn = () => setSignedIn(true);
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


describe('LS probes', () => {
  it('Back while Create plan runs on a bad line, then the save fails: what the coach is told and what is left', async () => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await addSquat(v);
    Object.assign(mockEnv, { saves: 'fail', takes: 20_000 });
    await press(v.getByTestId('builder-save'));
    await pass(5_000);
    await headerBack(v);
    const asked = questions().length;
    await pass(40_000);
    expect({ asked, at: here(), said: alerts().map(([t, m]) => [t, m]), made: mockEnv.made }).toEqual({ asked: 1, at: 'CoachWorkoutBuilder', said: [], made: 0 });
  });

  it('a second person signed in under the question: Leave moves nothing of theirs', async () => {
    const v = await openNew();
    await addSquat(v);
    await programsTab(v);
    expect(questions()).toHaveLength(1);
    await act(async () => { signOut(); });
    await pass(200);
    await act(async () => { signIn(); });
    await pass(500);
    await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder', initial: false }); });
    await pass(500);
    await type(v, 'Plan name', 'Second coach');
    const state = JSON.stringify(nav.getRootState());
    await answer('Leave');
    expect(JSON.stringify(nav.getRootState())).toBe(state);
    expect(v.getByLabelText('Plan name').props.value).toBe('Second coach');
    expect(questions()).toHaveLength(1);
  });

  it('the swipe is under way while the first letter lands, and while the last one goes', async () => {
    const v = await openNew();
    expect(nativePage(v).props.preventNativeDismiss).not.toBe(true);
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), 'P'); });
    expect(nativePage(v).props.preventNativeDismiss).toBe(true);
    await act(async () => { await fireEvent.changeText(v.getByLabelText('Plan name'), ''); });
    expect(nativePage(v).props.preventNativeDismiss).not.toBe(true);
  });

  it('Create plan and Back in the same moment make one workout, and no question is left behind', async () => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await addSquat(v);
    await act(async () => { await fireEvent.press(v.getByTestId('builder-save')); await fireEvent.press(v.getByLabelText('Back')); });
    await pass(3_000);
    expect({ made: mockEnv.made, at: here(), said: alerts().map(([t]) => t) }).toEqual({ made: 1, at: 'ProgramsLibrary', said: ['Plan saved'] });
  });

  it('Back and Create plan in the same moment: the question stands while the save runs and the page goes under it', async () => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await addSquat(v);
    await act(async () => { await fireEvent.press(v.getByLabelText('Back')); await fireEvent.press(v.getByTestId('builder-save')); });
    await pass(3_000);
    const before = { made: mockEnv.made, at: here(), said: alerts().map(([t]) => t) };
    const state = JSON.stringify(nav.getRootState());
    if (questions().length) await answer('Leave');
    expect(JSON.stringify(nav.getRootState())).toBe(state);
    expect(before).toEqual({ made: 1, at: 'ProgramsLibrary', said: ['Leave without saving?', 'Plan saved'] });
  });

  it('the Ask AI sheet over a new workout (paused): it closes first, then Back asks', async () => {
    const v = await openNew();
    await addSquat(v);
    await press(v.getByTestId('ai-prompt-bar'));
    await pass(1_000);
    onPage();
    expect(questions()).toHaveLength(0);
    await pressAndroidBack();
    expect(questions()).toHaveLength(1);
  });

  it('a saved workout with a change that waits: Back at once, the change is sent once', async () => {
    const v = await openWith({ planId: 'p1' });
    await type(v, 'Plan name', 'Leg day, heavier');
    await headerBack(v);
    atList();
    expect(alerts()).toHaveLength(0);
  });

  it('two different ways off at once: one question, and the one that was asked first counts', async () => {
    const v = await openNew();
    await addSquat(v);
    await act(async () => { await fireEvent.press(v.getByLabelText('Back')); [...androidBack].reverse().some((take) => take()); });
    await programsTab(v);
    expect(questions()).toHaveLength(1);
    await answer('Leave');
    atList();
    await pressAndroidBack();
    expect(questions()).toHaveLength(1);
  });

  it('Leave pressed twice moves one step only', async () => {
    const v = await start();
    await act(async () => { nav.navigate('Programs', { screen: 'ProgramForm', initial: false }); });
    await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder' }); });
    await pass(500);
    await type(v, 'Plan name', 'Push day A');
    await headerBack(v);
    await answer('Leave');
    expect(here()).toBe('ProgramForm');
    await answer('Leave');
    expect(here()).toBe('ProgramForm');
    await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder' }); });
    await pass(500);
    await type(v, 'Plan name', 'Push day A');
    await pressAndroidBack();
    await answer('Leave');
    expect(here()).toBe('ProgramForm');
    await answer('Leave');
    expect(here()).toBe('ProgramForm');
  });
});
