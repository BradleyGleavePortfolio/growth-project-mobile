process.env.LSB = 'T2';
/**
 * RINGS-TODAY-M: a client trains, and Home's Movements ring follows. The real Home, live workout, summary, queue, engine
 * and saved person in a real stack; the network is the stand-in (the phone's database is Node's SQLite). A set marked in
 * the logger moves the ring when the client is back on Home, with a signal and without one; a finished workout keeps its
 * number while it waits on the phone, when it is sent, and once the server's list has it.
 */
import React from 'react';
import { Alert } from 'react-native';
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
import { clearUserCache, setUserCache } from '../lib/userCache';
import { triggerSync } from '../offline';
import { __resetDatabaseForTests } from '../offline/database';
import { queryClient } from '../services/queryClient';
import { answerWith, type Answer } from '../services/__fixtures__/phoneNetwork';
import { clearActiveWorkoutSession } from '../storage/activeWorkoutSession';
import { getTodayString } from '../utils/date';
import { assignmentPrescription } from '../utils/workout/assignmentPrescription';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';

// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
const CLIENT = 'client-rings-today';
const LIFTS = ['seed:push-001', 'seed:push-002', 'seed:pull-001'];
const plan = () => ({
  id: 'a', workout_plan_id: 'plan-a', client_id: CLIENT, assigned_by_coach_id: 'coach-1', scheduled_for: getTodayString(),
  completed_at: null as string | null, completion_payload: null as unknown, post_rpe: null, post_notes: null, snapshot_source: true,
  snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, workout_plan: { id: 'plan-a', name: 'Upper A', type: 'strength', exercises: [] },
  exercises: LIFTS.map((exercise_external_id, i) => ({
    exercise_external_id, order: i + 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null,
  })),
});

/** The server: what it holds, and whether the phone reaches it. */
let signal: boolean;
let saved: Array<Record<string, unknown>>;
let today: ReturnType<typeof plan>[];
const reached = (answer: (body: unknown) => Answer) => (body: unknown) => (signal ? answer(body) : null);

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
async function home() {
  answerWith({
    'GET /workouts': reached(() => ({ data: saved })),
    'GET /assignments/me': reached(() => ({ data: today })),
    'POST /workouts': reached((body) => {
      saved.unshift({ id: `w-${saved.length + 1}`, date: getTodayString(), created_at: new Date().toISOString(), ...(body as object) });
      return { status: 201, data: saved[0] };
    }),
    'PATCH /assignments/a/complete': reached((body) => {
      today = today.map((d) => ({ ...d, completed_at: new Date().toISOString(), completion_payload: (body as { completion_payload?: unknown }).completion_payload }));
      return { data: today[0] };
    }),
  });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {/* Every end of a workout leads to the page of this name (ActiveWorkoutScreen toTrain); here Home stands there. */}
          <Stack.Screen name="WorkoutMain" component={HomeScreen} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ring(view)).toBe('Movements, 0 of 3 done. Opens Train'));
  return view;
}
type View = Awaited<ReturnType<typeof home>>;
const ring = (view: View) => view.getByTestId('home-dial-movements', { includeHiddenElements: true }).props.accessibilityLabel as string;
const shows = (view: View, words: string) => waitFor(() => expect(ring(view)).toBe(`Movements, ${words}. Opens Train`), { timeout: 4000 });
/** Everything that was on its way has landed. */
const settled = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const openLogger = async (view: View) => {
  await act(async () => {
    nav.navigate('ActiveWorkout', { routineName: 'Upper A', exercises: JSON.stringify(buildActiveWorkoutExercises(assignmentPrescription(today[0] as never))), assignmentId: 'a' });
  });
  return view.findByTestId('set-done-0-0');
};
const onHome = () => waitFor(() => expect(nav.getCurrentRoute()?.name).toBe('WorkoutMain'));
/** Save for later, the logger's own way out of a workout under way. */
const leave = async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === 'Save for later')?.onPress?.(); });
  await act(async () => { nav.goBack(); });
  await onHome();
};

beforeEach(async () => {
  queryClient.clear();
  await __resetDatabaseForTests();
  await clearActiveWorkoutSession(CLIENT);
  signal = true; saved = []; today = [plan()];
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { queryClient.clear(); await clearUserCache(); jest.restoreAllMocks(); });

it.each([['with a signal', true], ['with no signal', false]])('a set marked in the logger, back on Home: the ring moved, %s', async (_how, on) => {
  const view = await home();
  signal = on;
  await fireEvent.press(await openLogger(view));
  await leave();
  await shows(view, '1 of 3 done');
  await openLogger(view);
  await fireEvent.press(await view.findByTestId('set-done-1-0'));
  await leave();
  await shows(view, '2 of 3 done');
}, 60_000);

it('finished with no signal, sent later, read from the server: 2 of 3 all the way', async () => {
  const view = await home();
  signal = false;
  await fireEvent.press(await openLogger(view));
  await fireEvent.press(await view.findByTestId('set-done-1-0'));
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === 'Finish')?.onPress?.(); }); // one set is open
  await fireEvent.press(await view.findByTestId('finish-workout'));
  await fireEvent.press(await view.findByTestId('send-to-coach'));
  await fireEvent.press(await view.findByTestId('summary-back'));
  await onHome();
  await settled();
  await shows(view, '2 of 3 done');
  expect(today[0].completed_at).toBeNull();
  signal = true;
  const seen = new Set<string>();
  const watch = setInterval(() => seen.add(ring(view)), 1);
  await act(async () => { await triggerSync(); });
  await waitFor(() => expect(today[0].completed_at).not.toBeNull());
  await settled();
  clearInterval(watch);
  seen.add(ring(view));
  expect([...seen]).toEqual(['Movements, 2 of 3 done. Opens Train']);
}, 60_000);
