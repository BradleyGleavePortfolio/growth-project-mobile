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

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-sqlite', () => require('../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }),
}));
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTrainV2: true, romanChat: false, learnCourses: false, clientTutorial: false } };
});

import WorkoutScreen from '../../screens/client/WorkoutScreen';
import ActiveWorkoutScreen from '../../screens/client/ActiveWorkoutScreen';
import { clearUserCache, setUserCache } from '../../lib/userCache';
import { triggerSync } from '../../offline';
import { __resetDatabaseForTests } from '../../offline/database';
import { phone } from '../../offline/__fixtures__/phoneDatabase';
import { queryClient } from '../../services/queryClient';
import { answerWith, asked, type Answer } from '../../services/__fixtures__/phoneNetwork';
import { authEvents } from '../../utils/authEvents';
import { getTodayString } from '../../utils/date';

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

describe('LS: the card and what the queue holds', () => {
  const text = (view: View) => { const c = view.queryByTestId('workout-queued-notice'); return c ? (view.getByText(/on this phone and will be sent/).props.children as string) : null; };
  const lose = async (view: View) => {
    onSave = () => null;
    await workOut(view);
    await fireEvent.press(await view.findByTestId('summary-back'));
    await backOnTrain(view);
    await settled();
  };
  const next = async (id: string) => { today = [plan(id, 'seed:push-001')]; await act(async () => { await queryClient.invalidateQueries({ queryKey: ['assignments'] }); }); };

  it('the workout is taken, the coach\'s tick has no signal: no workout waits any more', async () => {
    const view = await train();
    await lose(view);
    expect(text(view)).toBe(ONE_WAITS);
    onSave = () => ({ status: 201 });
    onDone = () => null;
    await act(async () => { await triggerSync(); });
    await settled();
    expect(saved).toHaveLength(1);
    expect(text(view)).toBeNull();
    await act(async () => { await triggerSync(); });
    await settled();
    expect(saved).toHaveLength(1);
    expect(text(view)).toBeNull();
  });

  it('the server is in trouble, then the phone loses its signal, then the page is opened anew: one waits all the time, and is sent once', async () => {
    const view = await train();
    await lose(view);
    for (const answer of [{ status: 503 }, null, { status: 429 }] as Answer[]) {
      onSave = () => answer;
      await act(async () => { await triggerSync(); });
      await settled();
      expect(text(view)).toBe(ONE_WAITS);
    }
    await view.unmount(); // the app is closed; the phone's database stays
    const again = await train();
    await settled();
    expect(text(again)).toBe(ONE_WAITS);
    onSave = () => ({ status: 201 });
    await act(async () => { await triggerSync(); });
    await settled();
    expect(saved).toHaveLength(1);
    expect(text(again)).toBeNull();
  });

  it('closed between "the server has it" and "the phone wrote it down": opened again, no card for a workout that is there', async () => {
    const view = await train();
    await lose(view);
    const write = slow();
    phone.write = async (sql) => { if (/SET sync_status = 'synced'/.test(sql)) await write.wait; };
    onSave = () => ({ status: 201 });
    let sync: Promise<void> = Promise.resolve();
    await act(async () => { sync = triggerSync(); });
    await settled();
    await view.unmount();
    const again = await train();
    await write.answer(null);
    await act(async () => { await sync; });
    await settled();
    expect(text(again)).toBeNull();
  });

  it('two wait, the first is refused while the second takes its time: the client can see the refused one', async () => {
    const view = await train();
    await lose(view);
    await next('b');
    await lose(view);
    const second = slow();
    let sent = 0;
    onSave = () => { sent += 1; return sent === 1 ? { status: 400, data: { statusCode: 400, code: 'WORKOUT_INVALID', message: ['x'], error: 'Bad Request', next_step: 'Check this workout, then send it again.' } } : second.wait; };
    let sync: Promise<void> = Promise.resolve();
    await act(async () => { sync = triggerSync(); });
    await settled();
    expect(text(view)).toBe(ONE_WAITS);
    const refusedShown = !!view.queryByText('Workout not saved');
    await second.answer({ status: 201 });
    await act(async () => { await sync; });
    await settled();
    expect(text(view)).toBeNull();
    const after = !!view.queryByText('Workout not saved');
    expect({ refusedShown, after }).toEqual({ refusedShown: true, after: true });
  });
});

describe('LS: the breakdown', () => {
  it.each([['an id nobody knows', 'seed:nobody-1'], ['the coach\'s own exercise', '3f0e8c1a-1111-4222-8333-444455556666'], ['a stretch', 'STRETCH']])(
    '%s: saved as full_body, and no breakdown', async (_n, id) => {
      const { EXERCISE_LIST } = jest.requireActual('../../data/exerciseList') as typeof import('../../data/exerciseList');
      today = [plan('a', id === 'STRETCH' ? (EXERCISE_LIST.find((e) => e.bodyPart === 'mobility') as { id: string }).id : id)];
      const view = await train();
      await workOut(view);
      await backOnTrain(view);
      await settled();
      expect(saved[0]).toMatchObject({ exercises: [{ muscle_group: 'full_body' }] });
      expect(view.queryByText('Muscle breakdown')).toBeNull();
    });

  it('one chest and one nobody knows: the breakdown is there, with chest', async () => {
    today = [{ ...plan('a', 'seed:push-001'), exercises: [plan('a', 'seed:push-001').exercises[0]] }];
    const view = await train();
    await workOut(view);
    await backOnTrain(view);
    await settled();
    expect(view.getByText('Muscle breakdown')).toBeTruthy();
    expect(view.getAllByText('Chest').length).toBeGreaterThan(0);
  });
});
