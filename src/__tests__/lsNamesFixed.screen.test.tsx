/**
 * SIGNOUT-LIMIT-M, fix round 2: Finish sends a workout only while the person who tapped it is signed in, also when it had
 * to wait for the phone's database; in every other state it goes out once, and "done" for the coach after it. The real
 * live workout, summary, queue with its SQL, and request code. Stand-ins: the network, the opening of the database and
 * its answers. The same through the whole app: signOutFinishWaits.app.test.tsx.
 */
let mockOpen: () => Promise<unknown>;
/** The database is asked and does not answer until the case lets it. */
let mockGate: Promise<void> | null = null;
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    await mockOpen();
    const db = await jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    const slow = (run: (sql: string, v?: unknown[]) => Promise<unknown>) => async (sql: string, v?: unknown[]) => { if (mockGate) await mockGate; return run(sql, v); };
    return { ...db, runAsync: slow(db.runAsync), getFirstAsync: slow(db.getFirstAsync), getAllAsync: slow(db.getAllAsync) };
  },
}));
jest.mock('../lib/startupTimebox', () => {
  const actual = jest.requireActual('../lib/startupTimebox');
  return { ...actual, withStartupTimeout: (work: Promise<unknown>, step: string, ms: number = actual.STARTUP_STEP_TIMEOUT_MS) => actual.withStartupTimeout(work, step, ms / 40) };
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
import { Alert, Text, type AlertButton } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen.lsFix';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { pushQueuedWorkouts } from '../offline/sync/sync-engine';
import { __resetDatabaseForTests } from '../offline/database';
import { queryClient } from '../services/queryClient';
import { answerWith } from '../services/__fixtures__/phoneNetwork';
import { authEvents } from '../utils/authEvents';

jest.setTimeout(30_000);
const person = (id: string) => ({ id, email: `${id}@example.com`, role: 'student', name: id, coach_id: 'coach-1' });
const well = async () => undefined;
const never = () => new Promise<never>(() => undefined);
/** Who is signed in; '' is nobody. Each request is written down under the person of its moment. */
let who = '';
let sent: string[];
let signal: boolean;
let onPost: () => Promise<void>;
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60); }); });
const signsIn = async (id: string) => { await act(async () => { who = id; await setUserCache(person(id)); authEvents.emit('login'); }); };
const signsOut = async () => { await act(async () => { who = ''; await clearUserCache(); authEvents.emit('logout'); }); };
const sync = async () => { await act(async () => { await pushQueuedWorkouts(); }); };

const Stack = createNativeStackNavigator();
const PLAN = { routineName: 'Legs', exercises: JSON.stringify([{ exerciseId: 'seed:push-001', exerciseName: 'Barbell Bench Press', sets: 1, reps: 8, weightLbs: 80, restSec: 0 }]) };
type Kind = 'from a coach' | 'a free one';
/** The live workout with its one set done, then Finish as far as the tap that sends. */
async function finishes(kind: Kind) {
  const params = kind === 'from a coach' ? { ...PLAN, assignmentId: 'a' } : PLAN;
  const Main = ({ navigation }: { navigation: { navigate: (n: string, p: object) => void } }) => <Text testID="train" onPress={() => navigation.navigate('ActiveWorkout', params)}>Train</Text>;
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="WorkoutMain" component={Main} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen as never} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await fireEvent.press(view.getByTestId('train'));
  await fireEvent.press(await view.findByTestId('set-done-0-0'));
  await fireEvent.press(await view.findByTestId('finish-workout'));
  return { view, send: async () => {
    if (kind === 'from a coach') { await fireEvent.press(await view.findByTestId('send-to-coach')); return; }
    const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] as AlertButton[];
    await act(async () => { buttons.find((b) => b.text === 'Finish')?.onPress?.(); });
  } };
}
/** Finish is tapped and waits for the database; `answers` lets it go on. */
async function waits(kind: Kind) {
  const { view, send } = await finishes(kind);
  let open: () => void = () => undefined;
  mockGate = new Promise((resolve) => { open = resolve; });
  await send();
  await settle();
  expect(sent).toEqual([]);
  return { view, answers: async () => { mockGate = null; open(); await settle(); await settle(); } };
}

beforeEach(async () => {
  mockOpen = well;
  mockGate = null;
  queryClient.clear();
  await __resetDatabaseForTests();
  sent = [];
  signal = true;
  onPost = async () => undefined;
  who = 'jo';
  await setUserCache(person('jo'));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  answerWith({
    'GET /workouts': { data: [] },
    'POST /workouts': async () => { if (!signal) return null; sent.push(`${who}: workout`); await onPost(); return { status: 201, data: { id: 'w-1' } }; },
    'PATCH /assignments/a/complete': () => { if (!signal) return null; sent.push(`${who}: done`); return { data: {} }; },
  });
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.restoreAllMocks(); });


describe.each<[Kind, string[]]>([['from a coach', ['jo: workout', 'jo: done']], ['a free one', ['jo: workout']]])('LS, a workout %s', (kind, once) => {
  it('the name was not known at the tap, Finish waited, and another person has signed in: nothing goes out for them', async () => {
    await act(async () => { await clearUserCache(); });
    const { view, answers } = await waits(kind);
    await view.unmount();
    await signsOut();
    await signsIn('ann');
    await answers();
    expect(sent).toEqual([]);
  });
  it('the name was not known at the tap, and nobody signed out: it goes out once', async () => {
    await act(async () => { await clearUserCache(); });
    const { answers } = await waits(kind);
    await act(async () => { await setUserCache(person('jo')); });
    await answers();
    await settle();
    await sync();
    expect(sent).toEqual(once);
  });
  it('the same person signs in again under an open page and the name is not readable: it is held, no word says saved, and it goes out once later', async () => {
    const { view, answers } = await waits(kind);
    jest.mocked(Alert.alert).mockClear();
    await act(async () => { await clearUserCache(); authEvents.emit('login'); });
    await answers();
    process.stderr.write(`LSNOTE HELD ${kind} ${JSON.stringify({ sent, alerts: jest.mocked(Alert.alert).mock.calls.map((c) => c[0]), onTrain: view.queryByTestId('train') !== null })}\n`);
    expect(sent).toEqual([]);
    expect(jest.mocked(Alert.alert)).not.toHaveBeenCalled();
    await act(async () => { await setUserCache(person('jo')); });
    await sync();
    await settle();
    await sync();
    expect(sent).toEqual(once);
  });
});
