/**
 * Review of growth-project-mobile#1312, round 1, seat LO-RINGS-TODAY-M-1: RED at dc3f6f289.
 * The client marks a set with no signal, the phone closes the app, the client opens it again, still with no signal. The
 * coach's list for today is on the phone (the saved query file, read this morning; Train shows it), the workout under way
 * too, and Home's Movements ring says a dash until there is a signal.
 * The cases after it are the builder's (round 2): Home alone, a finished day, and every list that must not count.
 */
import React from 'react';
import { Alert, AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-sqlite', () => require('../offline/__fixtures__/phoneDatabase'));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn(), refreshEntitlement: jest.fn(async () => undefined) }),
}));
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientHomeRings: true, clientTrainV2: true, romanChat: false, learnCourses: false, clientTutorial: false } };
});

import HomeScreen from '../screens/client/HomeScreen';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { useMyWorkoutAssignments } from '../hooks/useWorkoutBuilder';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { listUnsentCompletions, pushQueuedWorkouts } from '../offline';
import { __resetDatabaseForTests } from '../offline/database';
import { deleteWorkoutLogsForUser } from '../offline/sync/sync-engine';
import { createIdentityPersistence, purgePersistedQueryCacheForAllUsers, queryClient } from '../services/queryClient';
import { answerWith, type Answer } from '../services/__fixtures__/phoneNetwork';
import { clearActiveWorkoutSession } from '../storage/activeWorkoutSession';
import { useClientStore } from '../store/clientStore';
import { getTodayString } from '../utils/date';
import { assignmentPrescription } from '../utils/workout/assignmentPrescription';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';

// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
const CLIENT = 'client-lo-rings';
const LIFTS = ['seed:push-001', 'seed:push-002', 'seed:pull-001'];
const plan = (scheduled_for = getTodayString()) => ({
  id: 'a', workout_plan_id: 'plan-a', client_id: CLIENT, assigned_by_coach_id: 'coach-1', scheduled_for,
  completed_at: null as string | null, completion_payload: null as unknown, post_rpe: null, post_notes: null, snapshot_source: true,
  snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, workout_plan: { id: 'plan-a', name: 'Upper A', type: 'strength', exercises: [] },
  exercises: LIFTS.map((exercise_external_id, i) => ({
    exercise_external_id, order: i + 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null,
  })),
});
let signal: boolean;
let saved: Array<Record<string, unknown>>;
let today: ReturnType<typeof plan>[];
let food: [number, number, number, number];
const reached = (answer: (body: unknown) => Answer) => (body: unknown) => (signal ? answer(body) : null);
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
/** What Train, You and the Food day read: the coach's list as kept on the phone. */
function TrainReads() {
  const q = useMyWorkoutAssignments();
  return <Text testID="train-reads">{q.data ? `${q.data.length} workout, ${q.data[0]?.snapshot?.plan_name}` : 'nothing'}</Text>;
}
function net() {
  answerWith({
    'GET /workouts': reached(() => ({ data: saved })),
    'GET /assignments/me': reached(() => ({ data: today })),
    'GET /log/daily': reached(() => ({ data: { entries: [], total_calories: food[0], total_protein_g: food[1], total_carbs_g: food[2], total_fat_g: food[3] } })),
    'GET /nutrition/water': reached(() => ({ data: { total_ml: 0, logs: [] } })),
    'GET /me/macros/current': reached(() => ({ data: { calories_kcal: 2200, protein_g: 165, carbs_g: 230, fats_g: 70 } })),
    'POST /workouts': reached((body) => {
      saved.unshift({ id: `w-${saved.length + 1}`, date: getTodayString(), created_at: new Date().toISOString(), ...(body as object) });
      return { status: 201, data: saved[0] };
    }),
    'PATCH /assignments/a/complete': reached((body) => {
      today = today.map((d) => ({ ...d, completed_at: new Date().toISOString(), completion_payload: (body as { completion_payload?: unknown }).completion_payload }));
      return { data: today[0] };
    }),
  });
}
async function open(withTrain = false) {
  net();
  return render(
    <QueryClientProvider client={queryClient}>
      {withTrain ? <TrainReads /> : null}
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="WorkoutMain" component={HomeScreen} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
}
type View = Awaited<ReturnType<typeof open>>;
const label = (view: View, id: string) => view.getByTestId(id, { includeHiddenElements: true }).props.accessibilityLabel as string;
const rings = (view: View) => ['calories', 'protein', 'movements'].map((k) => label(view, `home-dial-${k}`));
const settled = () => act(async () => { for (let i = 0; i < 30; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const openLogger = async (view: View) => {
  await act(async () => {
    nav.navigate('ActiveWorkout', { routineName: 'Upper A', exercises: JSON.stringify(buildActiveWorkoutExercises(assignmentPrescription(today[0] as never))), assignmentId: 'a' });
  });
  return view.findByTestId('set-done-0-0');
};
const onHome = () => waitFor(() => expect(nav.getCurrentRoute()?.name).toBe('WorkoutMain'));
const leave = async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === 'Save for later')?.onPress?.(); });
  await act(async () => { nav.goBack(); });
  await onHome();
};
const appState = new Set<(s: string) => void>();

beforeEach(async () => {
  queryClient.clear();
  await __resetDatabaseForTests();
  await clearActiveWorkoutSession(CLIENT);
  useClientStore.getState().reset();
  signal = true; saved = []; today = [plan()]; food = [550, 40, 60, 12];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, h: (s: string) => void) => { appState.add(h); return { remove: () => appState.delete(h) }; }) as never);
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { queryClient.clear(); await clearUserCache(); jest.restoreAllMocks(); appState.clear(); });

it('a workout under way, the app closed and opened again with no signal: the ring keeps 1 of 3', async () => {
  let kept = createIdentityPersistence(CLIENT);
  await kept.restore();
  let view = await open(true);
  await waitFor(() => expect(rings(view)[2]).toBe('Movements, 0 of 3 done. Opens Train'));
  await waitFor(() => expect(view.getByTestId('train-reads').props.children).toBe('1 workout, Upper A'));
  signal = false;
  await fireEvent.press(await openLogger(view));
  await leave(); await wait(2500); // the saved query file is written once a second
  expect(rings(view)[2]).toBe('Movements, 1 of 3 done. Opens Train');
  // The phone closes the app: its memory goes, what it keeps stays.
  await view.unmount(); kept.retire(); await kept.drain({ timeoutMs: 2000 }); await settled();
  queryClient.clear(); useClientStore.getState().reset();
  kept = createIdentityPersistence(CLIENT);
  expect(await kept.restore()).toBe('restored');
  view = await open(true); await wait(900); await settled();
  try {
    // The coach's list for today is still on the phone, read this morning: Train shows the workout from it.
    expect(view.getByTestId('train-reads').props.children).toBe('1 workout, Upper A');
    expect(rings(view)[2]).toBe('Movements, 1 of 3 done. Opens Train');
  } finally { kept.retire(); }
}, 120_000);

type Kept = ReturnType<typeof createIdentityPersistence>;
const LIST = ['assignments', 'me'];
const says = (view: View, words: string) => expect(rings(view)[2]).toBe(`Movements, ${words}. Opens Train`);
/** The app opens: what the phone keeps of this person comes back first, then Home alone (no Train under it). */
async function openApp(who = CLIENT): Promise<{ view: View; kept: Kept; outcome: string }> {
  const kept = createIdentityPersistence(who);
  const outcome = await kept.restore();
  return { view: await open(), kept, outcome };
}
/** The phone closes the app: its memory goes, what it keeps stays. The saved file is written once a second. */
async function closeApp({ view, kept }: { view: View; kept: Kept }) {
  await wait(2500);
  await view.unmount(); kept.retire(); await kept.drain({ timeoutMs: 2000 }); await settled();
  queryClient.clear(); useClientStore.getState().reset();
}
/** Every read has answered or failed, and Home has looked at the logger again (700 ms). */
const quiet = async () => { await wait(900); await settled(); };
/** The morning with a signal, then the first `sets` exercises marked with none. */
async function train(app: { view: View }, sets: number) {
  await waitFor(() => says(app.view, '0 of 3 done'));
  signal = false;
  await openLogger(app.view);
  for (let i = 0; i < sets; i += 1) await fireEvent.press(await app.view.findByTestId(`set-done-${i}-0`));
}
async function finish(view: View) {
  await fireEvent.press(await view.findByTestId('finish-workout'));
  await fireEvent.press(await view.findByTestId('send-to-coach'));
  await fireEvent.press(await view.findByTestId('summary-back'));
  await onHome(); await settled();
}
/** A moment of signal: the finished workout goes out, and nothing can be read any more. */
async function sendsAlone() {
  signal = true;
  answerWith({
    'POST /workouts': { status: 201, data: { id: 'w-1' } },
    'PATCH /assignments/a/complete': (body) => ({ data: { ...today[0], completed_at: new Date().toISOString(), completion_payload: (body as { completion_payload?: unknown }).completion_payload } }),
    'GET /workouts': null, 'GET /assignments/me': null, 'GET /log/daily': null, 'GET /nutrition/water': null, 'GET /me/macros/current': null,
  });
  await act(async () => { await pushQueuedWorkouts(); });
  signal = false;
  expect(await listUnsentCompletions(CLIENT)).toEqual([]);
}
let app: { view: View; kept: Kept; outcome: string };
beforeEach(async () => { await purgePersistedQueryCacheForAllUsers(); }); // no file of the case before
afterEach(() => { app?.kept.retire(); });

it('Train never opened: Home keeps the list itself, and the ring keeps 2 of 3', async () => {
  app = await openApp();
  expect(app.outcome).toBe('empty');
  await train(app, 2); await leave();
  await closeApp(app);
  app = await openApp(); await quiet();
  says(app.view, '2 of 3 done');
  expect(app.view.getByLabelText('Resume workout')).toBeTruthy();
}, 120_000);

it('finished with no signal, opened again twice: 3 of 3, waiting and after a moment of signal that took the workout alone', async () => {
  app = await openApp();
  await train(app, 3); await finish(app.view);
  says(app.view, '3 of 3 done');
  await closeApp(app);
  app = await openApp(); await quiet();
  says(app.view, '3 of 3 done');
  await sendsAlone(); await quiet();
  says(app.view, '3 of 3 done');
  await closeApp(app);
  app = await openApp(); await quiet();
  says(app.view, '3 of 3 done'); // nothing waits here any more: the kept list says what was done
}, 120_000);

it('sent, and the app closed before the kept list was written: a dash, never "0 of 3"', async () => {
  app = await openApp();
  await train(app, 3); await wait(2500);
  app.kept.retire(); // nothing more reaches the file, so not the finish either (TRAIN-DONE writes it at once)
  await finish(app.view);
  await sendsAlone();
  await closeApp(app);
  app = await openApp(); await quiet();
  expect(queryClient.getQueryData<ReturnType<typeof plan>[]>(LIST)?.[0].completed_at).toBeNull(); // the old list, still open
  says(app.view, 'not loaded');
}, 120_000);

it('opened again with nothing done yet: 0 of 3 from today\'s list, and a dash from yesterday\'s', async () => {
  app = await openApp();
  await waitFor(() => says(app.view, '0 of 3 done'));
  signal = false;
  await closeApp(app);
  app = await openApp(); await quiet();
  says(app.view, '0 of 3 done');
  // The same list, read the day before: the coach can have changed today since.
  queryClient.getQueryCache().find({ queryKey: LIST })?.setState({ dataUpdatedAt: Date.now() - 24 * 60 * 60 * 1000 });
  await closeApp(app);
  app = await openApp(); await quiet();
  expect(queryClient.getQueryData(LIST)).toHaveLength(1);
  says(app.view, 'not loaded');
}, 120_000);

it('two workouts, one of them sent: the other one still counts from the kept list', async () => {
  today = [plan(), { ...plan(), id: 'b', workout_plan_id: 'plan-b' }];
  app = await openApp();
  await waitFor(() => says(app.view, '0 of 6 done, 2 workouts'));
  signal = false;
  await openLogger(app.view);
  for (const i of [0, 1, 2]) await fireEvent.press(await app.view.findByTestId(`set-done-${i}-0`));
  await finish(app.view); await sendsAlone(); await quiet();
  await closeApp(app);
  app = await openApp(); await quiet();
  says(app.view, '3 of 6 done, 2 workouts');
}, 120_000);

it('signed out and in again, and another person on this phone: nothing of the list or the count', async () => {
  app = await openApp();
  await train(app, 2); await leave(); await closeApp(app);
  // Another person, and the worst case: the list of the one before still in memory.
  const other = 'client-other';
  await setUserCache({ id: other, email: 'sam@example.com', role: 'student', name: 'Sam Ray', coach_id: 'coach-1' });
  app = await openApp(other);
  expect(app.outcome).toBe('empty');
  await act(async () => { queryClient.setQueryData(LIST, today); });
  await quiet();
  says(app.view, 'not loaded');
  await closeApp(app);
  // Signing out empties the file, the queue and the workout under way (authActions signOut).
  await purgePersistedQueryCacheForAllUsers(); await deleteWorkoutLogsForUser(CLIENT); await clearActiveWorkoutSession(CLIENT);
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  app = await openApp();
  expect(app.outcome).toBe('empty');
  await quiet();
  says(app.view, 'not loaded');
}, 120_000);
