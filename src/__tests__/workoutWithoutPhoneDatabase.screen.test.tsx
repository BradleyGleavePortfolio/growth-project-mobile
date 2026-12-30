/**
 * APP-OPENS-M-2 - the app opens on a phone whose database does not answer, and a workout is logged that day. The live
 * workout writes to the phone's database first and to the server next, so a database that never answers kept Finish
 * waiting for good. The real Train, live workout, summary, queue, engine and request code; the network and the opening
 * of the database are the stand-ins. The harness is the one of clientDayM.train.test.tsx.
 */
let mockOpen: () => Promise<unknown>;
let mockFaster = 100;
jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: () => mockOpen() }));
jest.mock('../lib/startupTimebox', () => {
  const actual = jest.requireActual('../lib/startupTimebox');
  return {
    ...actual,
    withStartupTimeout: (work: Promise<unknown>, step: string, ms: number = actual.STARTUP_STEP_TIMEOUT_MS) => actual.withStartupTimeout(work, step, ms / mockFaster),
  };
});
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }),
}));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTrainV2: true, romanChat: false, learnCourses: false, clientTutorial: false } };
});

import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import WorkoutScreen from '../screens/client/WorkoutScreen';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { setUserCache } from '../lib/userCache';
import { queueWorkout } from '../offline/sync/sync-engine';
import { __resetDatabaseForTests } from '../offline/database';
import { openDatabaseAsync } from '../offline/__fixtures__/phoneDatabase';
import { queryClient } from '../services/queryClient';
import { answerWith } from '../services/__fixtures__/phoneNetwork';
import { getTodayString } from '../utils/date';

const CLIENT = 'client-no-database';
const never = () => new Promise<never>(() => undefined);
const refuses = async () => { throw new Error('unable to open database file'); };
let saved: Array<Record<string, unknown>>;
let done: string[];
let signal: boolean;

const Stack = createNativeStackNavigator();
async function train() {
  answerWith({
    'GET /workouts': () => ({ data: saved }),
    'GET /workouts/volume': { data: [] },
    'GET /routines': { data: [] },
    'GET /assignments/me': () => ({
      data: [{
        id: 'a', workout_plan_id: 'plan-a', client_id: CLIENT, assigned_by_coach_id: 'coach-1', scheduled_for: getTodayString(),
        completed_at: done.length ? new Date().toISOString() : null, post_rpe: null, post_notes: null, snapshot_source: true,
        snapshot: { plan_name: 'Workout a', plan_type: 'strength' }, workout_plan: { id: 'plan-a', name: 'Workout a', type: 'strength', exercises: [] },
        exercises: [{ exercise_external_id: 'seed:push-001', order: 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null }],
      }],
    }),
    'GET /scheduling/my-coaches': { data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] },
    'POST /workouts': (body) => {
      if (!signal) return null;
      saved.unshift({ id: `w-${saved.length + 1}`, date: getTodayString(), created_at: new Date().toISOString(), ...(body as object) });
      return { status: 201, data: saved[0] };
    },
    'PATCH /assignments/a/complete': () => { if (!signal) return null; done.push('a'); return { data: {} }; },
  });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="WorkoutMain" component={WorkoutScreen} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(view.getByTestId('train-start')).toBeEnabled());
  await fireEvent.press(view.getByTestId('train-start'));
  await fireEvent.press(await view.findByTestId('set-done-0-0'));
  return view;
}
type View = Awaited<ReturnType<typeof train>>;
const finish = async (view: View) => {
  await fireEvent.press(await view.findByTestId('finish-workout'));
  await fireEvent.press(await view.findByTestId('send-to-coach'));
};

beforeEach(async () => {
  mockFaster = 100;
  queryClient.clear();
  await __resetDatabaseForTests();
  saved = [];
  done = [];
  signal = true;
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { queryClient.clear(); jest.restoreAllMocks(); });

describe.each([['never answers', never], ['cannot be opened', refuses]])('the phone\'s database %s', (_what, open) => {
  beforeEach(() => { mockOpen = open; });

  it('with a signal the workout goes to the server, once, and counts as done for the coach', async () => {
    const view = await train();
    await finish(view);
    await waitFor(() => expect(view.getByTestId('train-masthead')).toBeTruthy());
    await waitFor(() => expect([saved.length, done]).toEqual([1, ['a']]));
  });

  it('without a signal the page says that it is not saved and keeps the sets, and Finish again sends it once the signal is back', async () => {
    signal = false;
    const view = await train();
    await finish(view);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Workout not saved yet', 'No connection. The sets stay on this screen. Check the connection, then tap Finish again.'));
    expect(view.getByTestId('set-done-0-0')).toBeTruthy();
    signal = true;
    await finish(view);
    await waitFor(() => expect(view.getByTestId('train-masthead')).toBeTruthy());
    expect(saved).toHaveLength(1);
  });
});

it('a database that answers late is used from then on, and nobody waits for the limit twice', async () => {
  let answer: () => void = () => undefined;
  mockOpen = () => new Promise((resolve) => { answer = () => resolve(openDatabaseAsync()); });
  const ask = () => queueWorkout({ clientKey: `${CLIENT}:1`, payload: { exercises: [], notes: '' }, userId: CLIENT });
  await expect(ask()).rejects.toThrow('did not answer');
  mockFaster = 0.1; // the limit is far away now
  await expect(ask()).rejects.toThrow('did not answer');
  answer();
  await waitFor(async () => expect(await ask()).toMatchObject({ alreadySynced: false }));
});
