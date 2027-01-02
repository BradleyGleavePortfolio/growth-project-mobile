/**
 * BUILDER-ASKS-M: a new workout is on no server until its first save, so every way off its page asks once before what the coach
 * wrote is gone. BUILDER-TOP-2-M: its first exercise makes that save, so one with an exercise in it is only here when that failed. The real library, the real builder and the real Programs stack in a real tab bar, in one container that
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
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS); // BUILDER-TOP-M: a line behind the three dots runs once that sheet has gone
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
} }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: mockEnv.ai, credits: { remaining_pct: 80, resets_at: null } }) } }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mwbAutosave: true, mealPlansV2: false, coachLessons: false } };
});
jest.mock('../../client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
// Another page of this stack, for one that is opened over the question. `holds`: it holds itself too, as the day plan builder of this stack does.
const MockText = Text;
jest.mock('../../support/SupportInboxScreen', () => ({ __esModule: true, default: function OverIt() {
  const { usePreventRemove, useRoute } = require('@react-navigation/native');
  usePreventRemove(useRoute().params?.holds === true, () => undefined);
  return <MockText>A page over it</MockText>;
} }));

import ProgramsStackNavigator from '../../../navigation/ProgramsStackNavigator';

const { addExercises, openPicker, openRow, pickType, pressOn, tapDots, tick, typeMinutes } = builderRows({ act, fireEvent, within });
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
const pages = () => nav.getRootState().routes.find((r) => r.name === 'Programs')?.state?.routes.map((r) => r.name);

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
/** Its first save does not arrive; the next one does. */
async function addSquat(v: View) {
  await pass(1_000);
  mockEnv.saves = 'fail';
  await addExercises(v, 'squat');
  await pass(1_000);
  mockEnv.saves = 'work';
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

describe('a new workout with an exercise in it, whose first save did not arrive', () => {
  it.each(WAYS)('%s asks once, in the approved words; Keep working keeps the page as it was, Leave goes back to the list', async (_way, leave) => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await addSquat(v);
    const closeKeyboard = jest.spyOn(Keyboard, 'dismiss');
    const [state, box] = [JSON.stringify(nav.getRootState()), v.getByLabelText('Plan name')];

    await leave(v);
    expect(alerts()).toHaveLength(1);
    const [title, text, buttons] = alerts()[0];
    expect([title, text]).toEqual(['Leave without saving?', 'This workout is not saved yet.']);
    expect((buttons as AlertButton[]).map((b) => [b.text, b.style])).toEqual([['Keep working', 'cancel'], ['Leave', 'destructive']]);
    onPage();

    await answer('Keep working');
    onPage();
    // The very same page and the very same box, so the cursor and the place on the page are where they were.
    expect(JSON.stringify(nav.getRootState())).toBe(state);
    expect(v.getByLabelText('Plan name')).toBe(box);
    expect(v.getByLabelText('Plan name').props.value).toBe('Push day A');
    expect(v.getByTestId('row-0-header')).toBeTruthy();
    expect(closeKeyboard).not.toHaveBeenCalled();
    expect(alerts()).toHaveLength(1);

    await leave(v);
    expect(questions()).toHaveLength(2);
    await answer('Leave');
    atList();
    expect(alerts()).toHaveLength(2);
    expect(mockEnv.made).toBe(0);
  });

  it('Leave goes where the coach was going, and one step only: Back to the page under it, the tab to the list', async () => {
    const v = await start();
    await act(async () => { nav.navigate('Programs', { screen: 'ProgramForm', initial: false }); });
    await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder' }); });
    await pass(500);
    await type(v, 'Plan name', 'Push day A');
    await headerBack(v);
    await answer('Leave');
    expect(here()).toBe('ProgramForm');
    await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder' }); });
    await pass(500);
    await type(v, 'Plan name', 'Push day B');
    await programsTab(v);
    await answer('Leave');
    atList();
    expect(questions()).toHaveLength(2);
  });

  it('two quick taps on Back ask once, and the next Back after Keep working asks again', async () => {
    const v = await openNew();
    await addSquat(v);
    await act(async () => { await fireEvent.press(v.getByLabelText('Back')); await fireEvent.press(v.getByLabelText('Back')); });
    await pass(500);
    expect(alerts()).toHaveLength(1);
    await answer('Keep working');
    await headerBack(v);
    expect(alerts()).toHaveLength(2);
    await answer('Leave');
    atList();
  });

  it('Android takes the question down for a newer window of the phone: nobody has answered, so the next Back asks again', async () => {
    const v = await openNew();
    await addSquat(v);
    await pressAndroidBack();
    await act(async () => { questions()[0][3]?.onDismiss?.(); });
    onPage();
    await pressAndroidBack();
    expect(questions()).toHaveLength(2);
    await answer('Leave');
    atList();
  });

  it('another tab and back: the page is still there with all of it, and nothing asks', async () => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await addSquat(v);
    await press(v.getByTestId('tab-overview'));
    await pass(500);
    expect(here()).toBe('Overview');
    await programsTab(v);
    onPage();
    expect(v.getByLabelText('Plan name').props.value).toBe('Push day A');
    expect(v.getByTestId('row-0-header')).toBeTruthy();
    expect(alerts()).toHaveLength(0);
  });

  it("Back closes what stands over the page first, as today: the exercise's page, and the picker over that", async () => {
    const v = await openNew();
    await addSquat(v);
    await openRow(v);
    await press(within(v.getByTestId('builder-exercise')).getByLabelText('Swap exercise'));
    // A window that stands over the page has Android's Back for itself.
    const closeWindow = (id: string) => act(async () => { await fireEvent(v.getByTestId(id), 'requestClose'); });
    await closeWindow('exercise-find-sheet');
    await pass(500);
    expect(v.getByTestId('builder-exercise')).toBeTruthy();
    await closeWindow('builder-exercise');
    await pass(500);
    expect(v.queryByTestId('builder-exercise')).toBeNull();
    onPage();
    expect(alerts()).toHaveLength(0);
    await pressAndroidBack();
    expect(questions()).toHaveLength(1);
  });
});

describe('the question still stands, and the page is no longer the one on top', () => {
  const openOver = async (params?: object) => {
    await act(async () => { nav.navigate('Programs', { screen: 'SupportInbox', params }); });
    await pass(500);
    expect(pages()).toEqual(['ProgramsLibrary', 'CoachWorkoutBuilder', 'SupportInbox']);
  };

  it.each(WAYS.filter(([way]) => !/tab/.test(way)))('%s, and another page opens over the question: Leave closes the workout and leaves that page open', async (_way, leave) => {
    const v = await openNew();
    await addSquat(v);
    await leave(v);
    await openOver();
    await answer('Leave');
    expect(pages()).toEqual(['ProgramsLibrary', 'SupportInbox']);
    expect(here()).toBe('SupportInbox');
    await pressAndroidBack();
    atList();
    expect(questions()).toHaveLength(1);
  });

  it('Leave that another page holds up has answered the question: the workout is still there, and the next Back asks again', async () => {
    const v = await openNew();
    await addSquat(v);
    await programsTab(v);
    await openOver({ holds: true });
    await answer('Leave');
    expect(pages()).toEqual(['ProgramsLibrary', 'CoachWorkoutBuilder', 'SupportInbox']);
    await act(async () => { nav.setParams({ holds: false }); });
    await pressAndroidBack();
    onPage();
    expect(v.getByTestId('row-0-header')).toBeTruthy();
    await headerBack(v);
    expect(questions()).toHaveLength(2);
    await answer('Leave');
    atList();
  });

  // Two fingers: the phone's window covers the page, so only a tap in the same moment still reaches "Create plan".
  it.each(WAYS)('%s and Create plan in one moment: the saved page waits for the answer, and Leave takes no page away that the coach was not leaving', async (way, leave) => {
    const v = await start();
    await act(async () => { nav.navigate('Programs', { screen: 'ProgramForm', initial: false }); });
    await act(async () => { nav.navigate('Programs', { screen: 'CoachWorkoutBuilder' }); });
    await pass(500);
    await type(v, 'Plan name', 'Push day A');
    await leave(v);
    await press(v.getByTestId('builder-save'));
    await pass(2_000);
    expect(alerts().map(([title]) => title)).toEqual(['Leave without saving?']);
    expect(pages()).toEqual(['ProgramsLibrary', 'ProgramForm', 'CoachWorkoutBuilder']);
    await answer('Leave');
    expect(pages()).toEqual(/tab/.test(way) ? ['ProgramsLibrary'] : ['ProgramsLibrary', 'ProgramForm']);
    expect(mockEnv.made).toBe(1);
  });
});

describe('what counts as something in it', () => {
  it.each<[string, (v: View) => Promise<unknown>]>([
    ['a name', (v) => type(v, 'Plan name', 'P')],
    ['the minutes', (v) => typeMinutes(v, '30')],
    ['another type', (v) => pickType(v, 'Cardio')],
    ['an exercise', addSquat],
  ])('%s alone: Back and the swipe ask', async (_what, put) => {
    const v = await openNew();
    await put(v);
    await headerBack(v);
    expect(questions()).toHaveLength(1);
    await answer('Keep working');
    expect(await swipeBack(v)).toBe('held');
    expect(questions()).toHaveLength(2);
  });

  it.each<[string, (v: View) => Promise<unknown>]>([
    ['nothing at all', async () => undefined],
    ['only spaces for a name', (v) => type(v, 'Plan name', '  ')],
    ['a name typed and taken out again', async (v) => { await type(v, 'Plan name', 'Push'); await type(v, 'Plan name', ''); }],
    ['a type picked and put back', async (v) => { await pickType(v, 'Cardio'); await pickType(v, 'Strength'); }],
    ['an exercise added and taken out again', async (v) => { await addSquat(v); await pressOn(v, 'Remove exercise'); }],
    ['only a look at the page to add from, an exercise ticked there', async (v) => { await openPicker(v); await tick(v, 'squat'); await press(within(v.getByTestId('exercise-picker')).getByLabelText('Back')); }],
  ])('%s: the swipe and Back go at once, nothing asks', async (_what, put) => {
    const v = await openNew();
    await put(v);
    await pass(500);
    expect(nativePage(v).props.preventNativeDismiss).not.toBe(true);
    await headerBack(v);
    atList();
    expect(alerts()).toHaveLength(0);
  });
});

describe('a new workout that is left while its first save runs', () => {
  /** Its first exercise makes it: three seconds for the workout, three for its exercises. */
  const openSaving = async (saves: typeof mockEnv.saves) => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    Object.assign(mockEnv, { saves, takes: 3_000 });
    await addExercises(v, 'squat');
    await pass(1_000);
    return v;
  };

  it.each(WAYS)('%s asks; the save then fails, and Keep working finds the name, the exercise and "Try again"', async (_way, leave) => {
    const v = await openSaving('fail');
    await leave(v);
    expect(alerts().map(([title, text]) => [title, text])).toEqual([['Leave without saving?', 'This workout is not saved yet.']]);
    onPage();
    await pass(10_000);
    await answer('Keep working');
    onPage();
    expect([v.getByLabelText('Plan name').props.value, !!v.getByTestId('row-0-header'), alerts().length]).toEqual(['Push day A', true, 1]);
    mockEnv.saves = 'work';
    await press(v.getByLabelText('Try again'));
    await pass(10_000);
    expect([nav.getCurrentRoute()?.params, mockEnv.made, alerts().length]).toEqual([expect.objectContaining({ planId: 'made' }), 1, 1]);
  });

  it.each(WAYS)('%s asks; the save lands while the question stands: Leave goes to the list, one page only, and it is stored once', async (_way, leave) => {
    const v = await openSaving('work');
    await leave(v);
    await pass(10_000);
    onPage();
    expect([alerts().length, mockEnv.made]).toEqual([1, 1]);
    await answer('Leave');
    await pass(10_000);
    expect([pages(), alerts().length, mockEnv.made]).toEqual([['ProgramsLibrary'], 1, 1]);
  });

  it.each(WAYS)('%s asks; the save lands while the question stands: Keep working opens the saved one, and nothing asks from then on', async (_way, leave) => {
    const v = await openSaving('work');
    await leave(v);
    await pass(10_000);
    await answer('Keep working');
    await pass(1_000);
    expect([nav.getCurrentRoute()?.params, pages()]).toEqual([expect.objectContaining({ planId: 'made' }), ['ProgramsLibrary', 'CoachWorkoutBuilder']]);
    await headerBack(v);
    expect([pages(), alerts().length, mockEnv.made]).toEqual([['ProgramsLibrary'], 1, 1]);
  });

  it.each(['fail', 'fail the exercises'] as const)('Leave while it runs, and it does not work (%s): the coach reads it in the phone\'s window', async (how) => {
    const v = await openSaving(how);
    await headerBack(v);
    await answer('Leave');
    atList();
    await pass(10_000);
    expect(alerts().map(([title]) => title)).toEqual(['Leave without saving?', 'Could not save workout']);
    atList();
  });

  it('another page opened over it while it ran, and the coach is back on it: it is the saved one, so what is typed there now saves itself and nothing asks', async () => {
    const v = await openSaving('work');
    await act(async () => { nav.navigate('Programs', { screen: 'SupportInbox' }); });
    await pass(10_000);
    expect(pages()).toEqual(['ProgramsLibrary', 'CoachWorkoutBuilder', 'SupportInbox']);
    await pressAndroidBack();
    onPage();
    expect(nav.getCurrentRoute()?.params).toEqual(expect.objectContaining({ planId: 'made' }));
    await type(v, 'Plan name', 'Pull day');
    await headerBack(v);
    atList();
    expect(alerts()).toHaveLength(0);
  });

  it('nothing in it: Ask AI makes an empty one, and Back meanwhile asks nothing', async () => {
    Object.assign(mockEnv, { ai: 'on', takes: 1_000 });
    const v = await openNew();
    await tapDots(v, 'ai');
    await pass(300);
    await headerBack(v);
    atList();
    await pass(4_000);
    expect([alerts(), mockEnv.made]).toEqual([[], 1]);
  });
});

describe('while Create plan runs, and after it', () => {
  it.each(WAYS)('%s while it runs asks, and after Leave the save goes on: the workout is saved', async (_way, leave) => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    mockEnv.takes = 3_000;
    await press(v.getByTestId('builder-save'));
    await pass(200);
    expect(nativePage(v).props.preventNativeDismiss).toBe(true);
    await leave(v);
    onPage();
    await answer('Leave');
    atList();
    await pass(8_000);
    expect(mockEnv.made).toBe(1);
    atList();
    expect(alerts()).toHaveLength(1);
  });

  it('it worked: the page closes by itself, and no window says so', async () => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await press(v.getByTestId('builder-save'));
    await pass(2_000);
    atList();
    expect([alerts(), mockEnv.made]).toEqual([[], 1]);
  });

  it.each(['fail', 'fail the exercises'] as const)('it did not work (%s): the question stands again, until a second try works', async (how) => {
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    mockEnv.saves = how;
    await press(v.getByTestId('builder-save'));
    await pass(10_000);
    expect([alerts(), !!v.getByText('This workout is not saved yet. Check your connection and try again.')]).toEqual([[], true]);
    onPage();
    await headerBack(v);
    expect(questions()).toHaveLength(1);
    await answer('Keep working');
    mockEnv.saves = 'work';
    await press(v.getByTestId('builder-save'));
    await pass(2_000);
    atList();
    expect(questions()).toHaveLength(1);
  });

  it('Ask AI saves the new workout first: Back meanwhile asks, Leave goes to the list, and the list stays', async () => {
    mockEnv.ai = 'on';
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    mockEnv.takes = 1_000;
    await tapDots(v, 'ai');
    await pass(300);
    await headerBack(v);
    await answer('Leave');
    atList();
    await pass(4_000);
    expect(mockEnv.made).toBe(1);
    atList();
    expect(alerts()).toHaveLength(1);
  });

  it.each(['fail', 'fail the exercises'] as const)('Ask AI saves it first, Back and Leave meanwhile, and that save does not work (%s): the coach reads it in the phone\'s window', async (how) => {
    Object.assign(mockEnv, { ai: 'on', saves: how });
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    mockEnv.takes = 2_000;
    await tapDots(v, 'ai');
    await pass(300);
    await headerBack(v);
    await answer('Leave');
    atList();
    expect(alerts()).toHaveLength(1);
    await pass(10_000);
    expect(alerts().slice(1)).toEqual([['Could not save workout', 'The workout could not be saved. Try again in a moment.']]);
    atList();
  });

  it.each(['fail', 'fail the exercises'] as const)('a first save that failed, then Ask AI that fails too (%s): "Try again" stays, and saves the exercises, once', async (how) => {
    mockEnv.ai = 'on';
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await addSquat(v);
    mockEnv.saves = how;
    await tapDots(v, 'ai');
    await pass(10_000);
    const words = [/so Ask Roman did not open/, 'This workout is not saved yet. Check your connection and try again.'];
    expect(words.map((one) => !!v.queryByText(one))).toEqual([true, true]);
    const put = jest.spyOn(jest.requireMock('../../../services/api').default, 'put');
    mockEnv.saves = 'work';
    await press(v.getByLabelText('Try again'));
    await pass(3_000);
    // Its exercises are sent, it opens as the saved one, and Ask AI does not open by itself.
    expect([nav.getCurrentRoute()?.params, mockEnv.made, put.mock.calls.length]).toEqual([{ planId: 'made', y: 0, roman: expect.objectContaining({ state: 'on' }) }, 1, 1]);
    expect(JSON.stringify(put.mock.calls[0])).toContain('"rows":[{"exercise_external_id":"seed:legs-001","order":1,');
    expect([...words, 'Try again'].map((one) => v.queryByText(one))).toEqual([null, null, null]);
    await headerBack(v);
    atList();
    expect(alerts()).toHaveLength(0);
  });

  it('Ask AI has saved it: the saved workout opens in its place, and nothing asks from then on', async () => {
    mockEnv.ai = 'on';
    const v = await openNew();
    await type(v, 'Plan name', 'Push day A');
    await tapDots(v, 'ai');
    await pass(2_000);
    onPage();
    expect(nav.getCurrentRoute()?.params).toEqual({ planId: 'made', openAi: true, roman: expect.objectContaining({ state: 'on' }) });
    // ASK-ROMAN-BESIDE-M: Roman's field stands open on the page; the first Back shuts it, as it shut the sheet.
    expect(!!v.queryByTestId('ai-builder-input')).toBe(true);
    await pressAndroidBack();
    onPage();
    expect(v.queryByTestId('ai-builder-input')).toBeNull();
    await pressAndroidBack();
    atList();
    expect(alerts()).toHaveLength(0);
  });
});

describe('REAL-MENDS-1: "New workout with Roman" and Back leave no empty workout behind, and nothing that holds something goes', () => {
  const api = jest.requireMock('../../../services/api').default;
  /** What the server has of the new workout when the page is left. */
  const onServer = (more: object) => {
    const get = api.get;
    return jest.spyOn(api, 'get').mockImplementation(async (url: unknown) => (url === '/workout-plans/made'
      ? { data: { ...mockPlan('made', 'New workout'), duration_estimate_minutes: null, day_note: null, exercises: [], ...more } } : get(url)));
  };
  /** Programs, Saved workouts, New workout with Roman; `stay`: until Roman's field stands open. */
  const withRoman = async (stay = 3_000) => {
    mockEnv.ai = 'on';
    const v = await start();
    await pass(500);
    await press(v.getByLabelText('New workout with Roman'));
    await pass(stay);
    onPage();
    return v;
  };
  const back = async () => { await pressAndroidBack(); if (here() === 'CoachWorkoutBuilder') await pressAndroidBack(); await pass(2_000); atList(); };
  let gone: jest.SpyInstance;
  let reads: jest.SpyInstance | undefined;
  beforeEach(() => { gone = jest.spyOn(api, 'delete'); });
  afterEach(() => { gone.mockRestore(); reads?.mockRestore(); reads = undefined; });

  it('left as it was made, it goes again, also when Back comes before its save is answered', async () => {
    reads = onServer({});
    const v = await withRoman();
    expect(v.getByTestId('ai-builder-input')).toBeTruthy();
    await back();
    expect(gone.mock.calls).toEqual([['/workout-plans/made']]);
    await press(v.getByLabelText('New workout with Roman'));
    await pass(50);
    await back();
    expect(gone.mock.calls).toEqual([['/workout-plans/made'], ['/workout-plans/made']]);
    expect(alerts()).toHaveLength(0);
  });

  it.each<[string, object]>([
    ['an exercise', { exercises: mockPlan('made', 'x').exercises }], ['a name of its own', { name: 'Push day' }], ['its minutes', { duration_estimate_minutes: 30 }],
    ['a type', { type: 'cardio' }], ['a note', { day_note: 'Slow' }], ['a place in a program', { program_id: 'g1' }],
  ])('with %s it stays', async (_what, more) => {
    reads = onServer(more);
    await withRoman();
    await back();
    expect(gone).not.toHaveBeenCalled();
  });

  it('a name typed on the page just before Back is kept too, though the server has not read it yet', async () => {
    reads = onServer({});
    const v = await withRoman();
    await pressAndroidBack(); // shuts Roman's field
    await type(v, 'Plan name', 'Push day A');
    await back();
    expect(gone).not.toHaveBeenCalled();
  });

  it('a saved workout that was opened from the list stays, empty or not', async () => {
    reads = onServer({});
    await openWith({ planId: 'made' });
    await back();
    expect(gone).not.toHaveBeenCalled();
  });
});

describe('a workout that exists is as before: it saves itself, and nothing asks', () => {
  it.each<[string, object, string | null]>([
    ['a saved one', { planId: 'p1' }, null],
    ["a client's copy", { planId: 'p1', clientId: 'cl1', clientName: 'Ana Diaz' }, null],
    ['a day of a program', { planId: 'p1' }, 'g1'],
  ])('%s', async (_what, params, programId) => {
    mockEnv.programId = programId;
    const v = await openWith(params);
    await type(v, 'Plan name', 'Leg day, heavier');
    expect(await swipeBack(v)).toBe('gone');
    atList();
    expect(alerts()).toHaveLength(0);
  });
});

describe('signed out, or the session ended elsewhere', () => {
  it('nothing holds the page: the sign-in page is there at once', async () => {
    const v = await openNew();
    await addSquat(v);
    await act(async () => { signOut(); });
    await pass(500);
    expect(here()).toBe('Login');
    expect(v.getByText('Sign in')).toBeTruthy();
    expect(alerts()).toHaveLength(0);
  });

  // The phone keeps its question window over the sign-in page: the app cannot take it down.
  it.each(WAYS)('with the question of %s still on the screen: its Leave moves nothing on the pages after it', async (_way, leave) => {
    const v = await openNew();
    await addSquat(v);
    await leave(v);
    expect(questions()).toHaveLength(1);
    await act(async () => { signOut(); });
    await act(async () => { nav.navigate('Forgot'); });
    await pass(500);
    const state = JSON.stringify(nav.getRootState());
    await answer('Leave');
    expect(here()).toBe('Forgot');
    expect(v.getByText('Reset password')).toBeTruthy();
    expect(JSON.stringify(nav.getRootState())).toBe(state);
  });
});
