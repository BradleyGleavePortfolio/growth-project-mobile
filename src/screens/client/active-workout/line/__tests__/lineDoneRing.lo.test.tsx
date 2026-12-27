/**
 * LINE-DONE-M: a client finishes a workout on the last page. The real live workout, pages, queue with its SQL, saved session,
 * request code and "saved on this phone" card in a real stack; the network is the stand-in, and as the real server does it
 * keeps one workout for one key. A finished workout is never lost and never kept twice.
 */
import React from 'react';
import { AccessibilityInfo, Alert, BackHandler, DeviceEventEmitter, Keyboard, Text, type AlertButton } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AxiosAdapter } from 'axios';
import type { LineEngine } from '../lineModel';

jest.mock('../lineSwitch', () => ({ LINE_PAGES: true }));
let mockEngine: LineEngine;
jest.mock('../LineWorkout', () => {
  const { LineWorkout } = jest.requireActual('../LineWorkout');
  const { createElement } = jest.requireActual('react');
  return { LineWorkout: (props: { engine: LineEngine }) => { mockEngine = props.engine; return createElement(LineWorkout, props); } };
});
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-sqlite', () => require('../../../../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }),
}));
jest.mock('../../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTrainV2: true, shareSheetV2: true, romanChat: false, learnCourses: false, clientTutorial: false } };
});

import ActiveWorkoutScreen from '../../../ActiveWorkoutScreen';
import WorkoutSyncCards from '../../../../../components/workout/WorkoutSyncCards';
import { setUserCache } from '../../../../../lib/userCache';
import { listUnsentCompletions, triggerSync } from '../../../../../offline';
import { movementsDial } from '../../../../../components/home/rings/movements';
import { getTodayString } from '../../../../../utils/date';
import { __resetDatabaseForTests } from '../../../../../offline/database';
import api from '../../../../../services/api';
import { queryClient } from '../../../../../services/queryClient';
import { answerWith, type Answer } from '../../../../../services/__fixtures__/phoneNetwork';
import { clearActiveWorkoutSession, loadActiveWorkoutSession, saveActiveWorkoutSession } from '../../../../../storage/activeWorkoutSession';
import { authEvents } from '../../../../../utils/authEvents';
import { lineWords } from '../lineWords';

jest.setTimeout(30_000);
const CLIENT = 'client-line-done';
const BENCH = 'Barbell Bench Press';
const row = (exerciseName: string, sets: number, weightLbs: number, id: string) => ({ exerciseId: id, exerciseName, sets, reps: 8, weightLbs, restSec: 0, workoutPlanExerciseId: `plan-${id}` });
const ONE = [row(BENCH, 1, 100, 'seed:push-001')];
const words = 'My left shoulder felt tight.';

/** Every write that left the phone, with its key, in the bytes it left in. */
let left: Array<{ to: string; key?: string; bytes: string }>;
/** What the server keeps: one workout for one key, and the days it was told are done. */
let kept: Map<string, unknown>;
let ticked: Array<Record<string, unknown>>;
let history: unknown[];
/** The way to the server and back: no signal, a lost answer, a slow one, a refusal. */
let way: () => Answer | undefined | Promise<Answer | undefined>;
let back: Array<() => boolean>;
let ahead = 0;
let coaches: object[] = [];

const posts = () => left.filter((one) => one.to === 'POST /workouts');
const ticks = () => left.filter((one) => one.to === 'PATCH /assignments/a/complete');
const settled = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); });
/** A server that answers when the case says so. */
const slow = () => {
  let answer: (a?: Answer) => void = () => undefined;
  const wait = new Promise<Answer | undefined>((resolve) => { answer = resolve; });
  return { wait, answer: async (a?: Answer) => { await act(async () => { answer(a); await wait; }); await settled(); } };
};

function network() {
  answerWith({
    'GET /workouts': () => ({ data: history }),
    'GET /assignments/me': { data: [{ id: 'a', assigned_by_coach_id: 'coach-1' }] },
    'GET /scheduling/my-coaches': { data: coaches },
    'POST /workouts': () => ({ status: 201 }),
    'PATCH /assignments/a/complete': (body) => { ticked.push(body as Record<string, unknown>); return { data: {} }; },
  });
  const inner = api.defaults.adapter as AxiosAdapter;
  api.defaults.adapter = async (config) => {
    const to = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
    if (config.method === 'get') return inner(config);
    const key = config.headers.get('Idempotency-Key') as string | undefined;
    left.push({ to, key, bytes: String(config.data) });
    const said = await way();
    if (said === undefined) {
      if (to === 'POST /workouts' && !kept.has(key!)) kept.set(key!, JSON.parse(String(config.data)));
      const answer = await inner(config);
      return to === 'POST /workouts' ? { ...answer, data: { id: `w-${[...kept.keys()].indexOf(key!) + 1}` } } : answer;
    }
    const refuse = api.defaults.adapter;
    answerWith({ [to]: said });
    try { return await (api.defaults.adapter as AxiosAdapter)(config); } finally { api.defaults.adapter = refuse; }
  };
}

const Stack = createNativeStackNavigator();
async function open(exercises: object[] = ONE, assignmentId: string | null = 'a') {
  const params = { routineName: 'Upper A', assignmentId: assignmentId ?? undefined, exercises: JSON.stringify(exercises) };
  const Train = ({ navigation }: { navigation: { navigate: (n: string, p: object) => void } }) => (
    <>
      <Text testID="train" onPress={() => navigation.navigate('ActiveWorkout', params)}>Train</Text>
      <WorkoutSyncCards userId={CLIENT} />
    </>
  );
  network();
  await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="WorkoutMain" component={Train} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen as never} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByTestId('train'));
  await screen.findByTestId('line-button');
  await settled();
}
/** One tap, more than half a second after the one before it. */
const tap = (testID: string, later = 1000) => act(async () => { ahead += later; fireEvent.press(screen.getByTestId(testID)); });
const button = () => screen.getByTestId('line-button').props.accessibilityLabel as string;
const chip = (name: string) => screen.getByRole('radio', { name });
const choose = (name: string) => act(async () => { fireEvent.press(chip(name)); });
const chosen = () => ['Easy', 'Just right', 'Hard'].filter((name) => chip(name).props.accessibilityState.checked);
const field = () => screen.getByLabelText('Add your own words');
const write = (text: string) => act(async () => { fireEvent.changeText(field(), text); });
const onTrain = () => waitFor(() => { expect(screen.queryByTestId('line-done')).toBeNull(); expect(screen.getByTestId('train')).toBeTruthy(); });
const asked = () => (Alert.alert as jest.Mock).mock.calls as Array<[string, string, AlertButton[]]>;
const answer = (text: string) => act(async () => { asked().at(-1)![2].find((b) => b.text === text)!.onPress?.(); });
/** Android's Back: the page that came last is asked first. */
const goBack = () => act(async () => { [...back].reverse().some((one) => one()); });
/** The coach's workout with its one set done: the last page. */
async function done(exercises?: object[], assignmentId?: string | null) {
  await open(exercises, assignmentId);
  await tap('line-button');
  await screen.findByTestId('line-done');
  await waitFor(() => expect(button()).not.toBe('Send to your coach'));
}

beforeEach(async () => {
  [left, kept, ticked, history, way, back] = [[], new Map(), [], [], () => undefined, []];
  coaches = [{ coach_id: 'coach-1', name: 'Sam Rivera' }];
  queryClient.clear();
  await __resetDatabaseForTests();
  await clearActiveWorkoutSession(CLIENT);
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' });
  authEvents.emit('login');
  const now = Date.now.bind(Date);
  jest.spyOn(Date, 'now').mockImplementation(() => now() + ahead);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, cb: () => boolean) => {
    back.push(cb);
    return { remove: () => { back = back.filter((one) => one !== cb); } };
  }) as never);
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.restoreAllMocks(); });


const PLAN = [row(BENCH, 1, 100, 'seed:push-001'), row('Goblet Squat', 2, 35, 'seed:legs-001')];
const planned = (extra = {}) => ({ id: 'a', scheduled_for: `${getTodayString()}T00:00:00.000Z`, completed_at: null, skipped_at: null, snapshot_source: true,
  snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, workout_plan: { id: 'p', name: 'Upper A', type: 'strength', exercises: [] },
  exercises: PLAN.map((r, i) => ({ id: r.workoutPlanExerciseId, exercise_external_id: ['bench-press', 'goblet-squat'][i], order: i + 1, sets: r.sets, reps_or_duration_seconds: 8, weight_lbs: r.weightLbs, rest_seconds: 0, superset_group_id: null, notes: null })), ...extra });
const ring = async (extra = {}) => {
  const active = (await loadActiveWorkoutSession(CLIENT))?.session ?? null;
  return movementsDial({ today: getTodayString(), assignments: [planned(extra)] as never, history: [], active, unsent: await listUnsentCompletions(CLIENT) }).value;
};
const all = () => screen.queryAllByText(/set/).map((one) => one.props.children).flat();
/** Not sent, then sent: what the page says and the ring at both moments. */
async function rings() {
  await act(async () => { if (!screen.queryByTestId('line-done')) mockEngine.finish(); });
  const page = all();
  way = () => null;
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  await settled();
  const waits = await ring();
  way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  expect(await listUnsentCompletions(CLIENT)).toEqual([]);
  const sent = await ring({ completed_at: new Date().toISOString(), completion_payload: ticked[0].completion_payload });
  process.stdout.write(`SEAT ring ${expect.getState().currentTestName}: ${JSON.stringify([page, waits, sent])}\n`);
  return [waits, sent];
}
const two = async () => { await open(PLAN); };
it('R1 all done', async () => { await two(); await tap('line-button'); await tap('line-button'); await tap('line-button'); expect(await rings()).toEqual(['2 of 2', '2 of 2']); });
it('R2 one set left out', async () => { await two(); await tap('line-button'); await tap('line-button'); expect(await rings()).toEqual(['1 of 2', '1 of 2']); });
it('R3 an exercise taken out', async () => { await two(); await tap('line-button'); await act(async () => { mockEngine.remove(1); }); expect(await rings()).toEqual(['1 of 2', '1 of 2']); });
it('R4 a set taken out, the rest done', async () => { await two(); await tap('line-button'); await tap('line-button'); await act(async () => { mockEngine.removeSet(1, 1, () => undefined); }); const said = await rings(); expect(said[0]).toBe(said[1]); });
it('R5 a set added and not done', async () => { await two(); await tap('line-button'); await act(async () => { mockEngine.addSet(1); }); await tap('line-button'); await tap('line-button'); expect(await rings()).toEqual(['1 of 2', '1 of 2']); });
