/**
 * CLIENT-DAY-M points 3 and 5: a client does the coach's workout and comes back to Train. The real Train, live workout,
 * summary, queue, engine and saved person in a real stack; the network is the stand-in (the phone's database is Node's
 * SQLite). Point 3: the card of a workout that waits on this phone goes when the workout has gone, and not before. Point
 * 5: the breakdown by muscle has the muscle of the exercise list, and is not there when it would be six dashes.
 */
import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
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
jest.mock('../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }),
}));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTrainV2: true, romanChat: false, learnCourses: false, clientTutorial: false } };
});

import WorkoutScreen from '../screens/client/WorkoutScreen';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { triggerSync } from '../offline';
import { __resetDatabaseForTests } from '../offline/database';
import { phone } from '../offline/__fixtures__/phoneDatabase';
import { queryClient } from '../services/queryClient';
import { answerWith, asked, type Answer } from '../services/__fixtures__/phoneNetwork';
import { authEvents } from '../utils/authEvents';
import { getTodayString } from '../utils/date';

const ONE_WAITS = '1 workout is saved on this phone and will be sent once the phone is back online.';
const CLIENT = 'client-day-m';
const plan = (id: string, exercise: string) => ({
  id, workout_plan_id: `plan-${id}`, client_id: CLIENT, assigned_by_coach_id: 'coach-1', scheduled_for: getTodayString(),
  completed_at: null as string | null, post_rpe: null, post_notes: null, snapshot_source: true,
  snapshot: { plan_name: `Workout ${id}`, plan_type: 'strength' },
  workout_plan: { id: `plan-${id}`, name: `Workout ${id}`, type: 'strength', exercises: [] },
  exercises: [{ exercise_external_id: exercise, order: 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null }],
});

/** The server's side of a day: what it holds, and what it says to the next workout. */
let saved: Array<Record<string, unknown>>;
let today: ReturnType<typeof plan>[];
let onSave: () => Answer | Promise<Answer>;
let onDone: () => Answer | Promise<Answer>;
const slow = () => {
  let answer: (a: Answer) => void = () => undefined;
  const wait = new Promise<Answer>((resolve) => { answer = resolve; });
  return { wait, answer: (a: Answer) => act(async () => { answer(a); await wait; }) };
};

const Stack = createNativeStackNavigator();
async function train() {
  answerWith({
    'GET /workouts': () => ({ data: saved }),
    'GET /workouts/volume': { data: [] },
    'GET /routines': { data: [] },
    'GET /assignments/me': () => ({ data: today }),
    'GET /scheduling/my-coaches': { data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] },
    'POST /workouts': async (body) => {
      const said = await onSave();
      if (!said || (said.status ?? 200) >= 400) return said;
      saved.unshift({ id: `w-${saved.length + 1}`, date: getTodayString(), created_at: new Date().toISOString(), ...(body as object) });
      return { status: 201, data: saved[0] };
    },
    ...Object.fromEntries(['a', 'b'].map((id) => [`PATCH /assignments/${id}/complete`, async () => {
      const said = await onDone();
      if (said && (said.status ?? 200) < 400) today = today.map((d) => (d.id === id ? { ...d, completed_at: new Date().toISOString() } : d));
      return said;
    }])),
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
  return view;
}
type View = Awaited<ReturnType<typeof train>>;
/** Start, the one set done, Finish, How hard, Send. */
async function workOut(view: View) {
  await waitFor(() => expect(view.getByTestId('train-start')).toBeEnabled());
  await fireEvent.press(view.getByTestId('train-start'));
  await fireEvent.press(await view.findByTestId('set-done-0-0'));
  await fireEvent.press(await view.findByTestId('finish-workout'));
  await fireEvent.press(await view.findByTestId('send-to-coach'));
}
const backOnTrain = (view: View) => waitFor(() => expect(view.getByTestId('train-masthead')).toBeTruthy());
/** Everything that was on its way has landed. */
const settled = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  queryClient.clear();
  await __resetDatabaseForTests();
  phone.write = async () => undefined;
  saved = [];
  today = [plan('a', 'seed:push-001')];
  onSave = () => ({ status: 201 });
  onDone = () => ({ data: {} });
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { queryClient.clear(); jest.restoreAllMocks(); });

describe('point 3: the card of a workout that waits on this phone', () => {
  const card = (view: View) => view.queryByTestId('workout-queued-notice');
  /** Send with no signal: the page says so, and Back is Train. */
  const sendWithoutSignal = async (view: View) => {
    onSave = () => null;
    await workOut(view);
    await fireEvent.press(await view.findByTestId('summary-back'));
    await backOnTrain(view);
    await settled();
  };

  it('goes when the workout has gone, on a phone that writes it down a moment after the page came back', async () => {
    const write = slow();
    phone.write = async (sql) => { if (/SET sync_status = 'synced'/.test(sql)) await write.wait; };
    const view = await train();
    await workOut(view);
    await backOnTrain(view);
    await settled();
    expect(saved).toHaveLength(1);
    await write.answer(null);
    await settled();
    expect(card(view)).toBeNull();
  });

  it('stays without a signal, goes with the workout and not only after the slow rest, and comes back for another', async () => {
    const view = await train();
    await sendWithoutSignal(view);
    expect(view.getByText(ONE_WAITS)).toBeTruthy();
    // The signal is back: the workout is taken, the coach's tick answers after seven seconds.
    onSave = () => ({ status: 201 });
    const tick = slow();
    onDone = () => tick.wait;
    let sync: Promise<void> = Promise.resolve();
    await act(async () => { sync = triggerSync(); });
    await settled();
    expect(saved).toHaveLength(1);
    expect(card(view)).toBeNull();
    await tick.answer({ data: {} });
    await act(async () => { await sync; });
    expect(card(view)).toBeNull();
    // Another one, again without a signal.
    today = [plan('b', 'seed:push-001')];
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ['assignments'] }); });
    await sendWithoutSignal(view);
    expect(view.getByText(ONE_WAITS)).toBeTruthy();
  });

  it('two wait: the first is taken and the second has no answer yet, so one waits', async () => {
    const view = await train();
    await sendWithoutSignal(view);
    today = [plan('b', 'seed:push-001')];
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ['assignments'] }); });
    await sendWithoutSignal(view);
    expect(view.getByText(/^2 workouts are saved on this phone/)).toBeTruthy();
    const second = slow();
    let sent = 0;
    onSave = () => { sent += 1; return sent === 1 ? { status: 201 } : second.wait; };
    let sync: Promise<void> = Promise.resolve();
    await act(async () => { sync = triggerSync(); });
    await settled();
    expect(view.getByText(ONE_WAITS)).toBeTruthy();
    // The server refuses the second: it waits no more.
    await second.answer({ status: 422, data: { code: 'WORKOUT_REFUSED', message: 'no' } });
    await act(async () => { await sync; });
    await settled();
    expect(card(view)).toBeNull();
  });

  it('signed out with one waiting: the next person sees no card, and the first one has it back', async () => {
    const view = await train();
    await sendWithoutSignal(view);
    expect(view.getByText(ONE_WAITS)).toBeTruthy();
    const nowHere = (id: string) => act(async () => {
      await clearUserCache();
      authEvents.emit('logout');
      await setUserCache({ id, email: `${id}@example.com`, role: 'student', name: 'Robin Moss', coach_id: 'coach-1' });
      authEvents.emit('login');
    });
    await nowHere('client-two');
    await act(async () => { await triggerSync(); });
    await settled();
    expect(card(view)).toBeNull();
    await nowHere(CLIENT);
    await settled();
    expect(view.getByText(ONE_WAITS)).toBeTruthy();
    expect(saved).toHaveLength(0);
  });
});

describe('point 5: the breakdown by muscle', () => {
  it('has the muscle of the exercise the coach planned', async () => {
    const view = await train();
    await workOut(view);
    await backOnTrain(view);
    await settled();
    expect(saved[0]).toMatchObject({ exercises: [{ exercise_name: 'Barbell Bench Press', muscle_group: 'chest' }] });
  });

  it('is not there when it would be six dashes', async () => {
    saved = [{ id: 'w-1', date: getTodayString(), created_at: new Date().toISOString(), notes: 'Workout',
      exercises: [{ exercise_name: 'Sled Push', muscle_group: 'full_body', sets_completed: 1, weight_per_set: [100], reps_per_set: [8] }] }];
    const view = await train();
    await settled();
    expect(asked).toContain('GET /workouts');
    expect(view.queryByText('Muscle breakdown')).toBeNull();
  });
});
