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
import { triggerSync } from '../../../../../offline';
import { __resetDatabaseForTests } from '../../../../../offline/database';
import api from '../../../../../services/api';
import { queryClient } from '../../../../../services/queryClient';
import { answerWith, type Answer } from '../../../../../services/__fixtures__/phoneNetwork';
import { clearActiveWorkoutSession, loadActiveWorkoutSession } from '../../../../../storage/activeWorkoutSession';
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
    'GET /scheduling/my-coaches': { data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] },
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

import { saveActiveWorkoutSession } from '../../../../../storage/activeWorkoutSession';
const last = (name: string, weights: number[], more: object = {}) => ({ id: 'last', exercises: [{ exercise_name: name, muscle_group: 'chest', sets_completed: weights.length, weight_per_set: weights, reps_per_set: weights.map(() => 8), ...more }] });
const said = () => screen.getAllByText(/./).map((n) => [n.props.children].flat().join('')).join(' | ');

it('A1 an answer of 7 given on today\'s page and saved: what the new page shows and what it sends', async () => {
  await open(ONE);
  await tap('line-button');
  await screen.findByTestId('line-done');
  await tap('line-cross');
  await answer('Save for later');
  await onTrain();
  const { session } = (await loadActiveWorkoutSession(CLIENT))!;
  await saveActiveWorkoutSession(CLIENT, { ...session, effort: 7 } as never);
  await act(async () => { fireEvent.press(await screen.findByTestId('workout-resume-card')); });
  await screen.findByTestId('line-done');
  await waitFor(() => expect(button()).toBe('Send to Sam'));
  const shown = chosen();
  await tap('line-button');
  await onTrain();
  await settled();
  console.log('A1', JSON.stringify({ shown, sent: ticked[0]?.post_rpe }));
});

it('A2 own workout: the phone\'s correction of the last word comes after the tap; then Try again', async () => {
  way = () => { kept.set(left.at(-1)!.key!, JSON.parse(left.at(-1)!.bytes)); return null; };
  await done(ONE, null);
  await write('Felt gret');
  const late = field().props.onChangeText as (t: string) => void;
  await tap('line-button');
  await screen.findByText('Not sent yet');
  await act(async () => { late('Felt great'); });
  const shows = field().props.value;
  way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('A2', JSON.stringify({ shows, kept: kept.size, writes: left.map((l) => [l.to, l.key?.slice(-6), JSON.parse(l.bytes).notes]) }));
});

it('A2b coach\'s workout: the same late correction', async () => {
  way = () => null;
  await done();
  await write('Felt gret');
  const late = field().props.onChangeText as (t: string) => void;
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  await act(async () => { late('Felt great'); });
  const shows = field().props.value;
  way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  console.log('A2b', JSON.stringify({ shows, note: ticked[0]?.post_notes, posts: posts().length }));
});

it('A3 one of the coach\'s two exercises removed: what the page says and what goes to the coach', async () => {
  await open([row(BENCH, 2, 100, 'seed:push-001'), row('Goblet Squat', 3, 35, 'seed:legs-001')]);
  await act(async () => { mockEngine.remove(1); });
  await tap('line-button');
  await tap('line-button');
  await screen.findByTestId('line-done');
  const words1 = said();
  const bar = screen.getByTestId('line-bar').props.accessibilityValue;
  await tap('line-button');
  await onTrain();
  await settled();
  console.log('A3', words1, JSON.stringify({ bar, exercises: (ticked[0].completion_payload as { exercises: Array<{ exerciseName: string; sets: unknown[] }> }).exercises.map((e) => [e.exerciseName, e.sets.length]) }));
});

it('A4 an exercise the client added and left: the count', async () => {
  await open([row(BENCH, 1, 100, 'seed:push-001')]);
  const set = { reps: 8, weight: 20, completed: false };
  void set;
  await act(async () => { mockEngine.addSet(0); });
  await tap('line-button');
  await act(async () => { mockEngine.finish(); });
  console.log('A4', said());
});

it('A5 no signal, then the phone\'s own sending is refused in the background: the page and Try again', async () => {
  way = () => null;
  await done();
  await choose('Hard');
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  way = () => ({ status: 400, data: { code: 'WORKOUT_INVALID', message: 'no', next_step: 'Check the sets, then send it again.' } });
  await act(async () => { await triggerSync(); });
  await settled();
  const after = said();
  await tap('line-button');
  await settled();
  console.log('A5', after, '||', JSON.stringify(asked().map(([t, m]) => [t, m])), screen.queryByTestId('line-done') ? 'still last page' : 'at the sets');
  way = () => undefined;
  await act(async () => { mockEngine.finish(); });
  await tap('line-button');
  await onTrain();
  await settled();
  console.log('A5b', JSON.stringify([kept.size, ticked.map((t) => t.post_rpe)]));
});

it('A6 the workout arrives, the completion has no answer: the page', async () => {
  way = () => (left.at(-1)!.to === 'POST /workouts' ? undefined : null);
  await done();
  await choose('Hard');
  await tap('line-button');
  await onTrain();
  await settled();
  way = () => undefined;
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('A6', JSON.stringify([posts().length, ticks().length, new Set(ticks().map((t) => t.bytes)).size, ticked.length]));
});

it('A7 signed out while the last page is not sent: nothing leaves under another name', async () => {
  way = () => null;
  await done();
  await choose('Hard');
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  await setUserCache({ id: 'someone-else', email: 'other@example.com', role: 'student', name: 'O', coach_id: 'coach-1' });
  way = () => undefined;
  const n = left.length;
  await tap('line-button');
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('A7', left.length - n, said());
});

it('A8 history arrives after the page is open; and a history that cannot be read', async () => {
  history = [last(BENCH, [90])];
  await done();
  await settled();
  console.log('A8', said());
});

it('A9 odd history rows do not break the page', async () => {
  history = [{ id: 'x' }, { id: 'y', exercises: null }, last(BENCH, [null as never, 80]), last(BENCH, [], { sets_completed: 0 })];
  await done();
  console.log('A9', said());
});

it('A10 "Finish and log" from the question with the keyboard up, no signal: the page after', async () => {
  way = () => null;
  await done();
  await act(async () => { fireEvent(field(), 'focus'); });
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: 500, width: 393, height: 336 }, duration: 0, easing: 'keyboard' }); });
  await write('tight');
  const down = jest.spyOn(Keyboard, 'dismiss');
  await tap('line-cross');
  await answer('Finish and log');
  await settled();
  console.log('A10', down.mock.calls.length, said());
});

it('A11 while it sends the app goes to the background and comes back, then the answer is lost', async () => {
  const server = slow();
  way = () => server.wait;
  await done();
  await choose('Easy');
  await tap('line-button');
  await act(async () => { DeviceEventEmitter.emit('appStateDidChange', { app_state: 'background' }); });
  await settled();
  const saved = await loadActiveWorkoutSession(CLIENT);
  await act(async () => { DeviceEventEmitter.emit('appStateDidChange', { app_state: 'active' }); });
  await server.answer(null as never);
  await settled();
  console.log('A11', JSON.stringify({ savedAgain: !!saved }), said());
});

it('A12 words of blanks only, then not sent: the field', async () => {
  way = () => null;
  await done();
  await write('   ');
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  console.log('A12', !!screen.queryByTestId('line-own'), said());
});

it('A13 Home\'s ring of #1312, fed with what this page really sends', async () => {
  const { movementsDial } = jest.requireActual('../../../../../components/home/rings/movements');
  const plan = [row(BENCH, 1, 100, 'seed:push-001'), row('Goblet Squat', 1, 35, 'seed:legs-001')];
  const today = '2026-05-02';
  const dial = (payload: unknown) => movementsDial({
    today, history: [], active: null, unsent: [], assignments: [{
      id: 'a', scheduled_for: `${today}T00:00:00.000Z`, completed_at: `${today}T10:00:00.000Z`, skipped_at: null, snapshot_source: true, completion_payload: payload,
      snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, workout_plan: { id: 'p', name: 'Upper A', type: 'strength', exercises: [] },
      exercises: plan.map((r, i) => ({ id: r.workoutPlanExerciseId, exercise_external_id: r.exerciseId, order: i + 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 0, superset_group_id: null, notes: null })),
    }],
  }).value;
  const out: string[] = [];
  for (const how of ['all', 'one left out', 'one removed']) {
    [left, kept, ticked] = [[], new Map(), []];
    await open(plan);
    if (how === 'one removed') await act(async () => { mockEngine.remove(1); });
    await tap('line-button');
    if (how === 'all') await tap('line-button');
    if (how === 'one left out') await act(async () => { mockEngine.finish(); });
    await screen.findByTestId('line-done');
    const says = said();
    await tap('line-button');
    await onTrain();
    await settled();
    out.push(`${how}: page "${says}", ring ${dial(ticked[0].completion_payload)}`);
    await cleanup();
    await clearActiveWorkoutSession(CLIENT);
    queryClient.clear();
  }
  console.log('A13', out.join(' ;; '));
});
