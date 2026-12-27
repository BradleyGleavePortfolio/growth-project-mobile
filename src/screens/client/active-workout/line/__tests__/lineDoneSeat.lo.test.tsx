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

const log = (name: string, value: unknown) => process.stdout.write(`SEAT ${name}: ${JSON.stringify(value)}\n`);
const all = () => screen.queryAllByText(/./).map((one) => (one.props.children as unknown[])).flat().filter((c) => typeof c === 'string');

it('S1 a client whose coach is gone finishes a day of the old plan: the page names no coach', async () => {
  coaches = [];
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: null } as never);
  await open();
  await tap('line-button');
  await screen.findByTestId('line-done');
  await settled();
  log('S1', [button(), all(), screen.queryByLabelText('How hard') !== null]);
  expect(button()).not.toContain('coach');
});

it('S2 the page goes away while it sends (the logger is left by the system), the answer is lost: the phone sends it, once', async () => {
  const server = slow();
  way = () => server.wait;
  await done();
  await choose('Hard');
  await write(words);
  await tap('line-button');
  await settled();
  expect(posts()).toHaveLength(1);
  await cleanup();
  kept.set(posts()[0].key!, JSON.parse(posts()[0].bytes)); // the server kept it, its answer is lost
  await server.answer(null);
  way = () => undefined;
  await act(async () => { await triggerSync(); });
  await settled();
  log('S2', [posts().length, new Set(posts().map((p) => p.key + p.bytes)).size, kept.size, ticked.length]);
  expect([new Set(posts().map((p) => p.key + p.bytes)).size, kept.size, ticked.map((t) => [t.post_rpe, t.post_notes])]).toEqual([1, 1, [[9, words]]]);
});

it('S3 the workout is stored, the finish of the day is lost twice: the same finish again, never another', async () => {
  way = () => (left.at(-1)!.to.startsWith('PATCH') ? null : undefined);
  await done();
  await choose('Easy');
  await write(words);
  await tap('line-button');
  await onTrain();
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  way = () => undefined;
  await act(async () => { await triggerSync(); });
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  log('S3', [posts().length, ticks().length, new Set(ticks().map((t) => t.bytes)).size]);
  expect([posts().length, new Set(ticks().map((t) => t.bytes)).size, ticked.length]).toEqual([1, 1, 1]);
  expect(ticked[0]).toMatchObject({ post_rpe: 3, post_notes: words });
});

it('S4 refused, another answer and other words, sent again: the server has the second, once', async () => {
  way = () => ({ status: 400, data: { code: 'WORKOUT_INVALID', message: 'no', next_step: 'Check the sets, then send it again.' } });
  await done();
  await choose('Hard');
  await write('First.');
  await tap('line-button');
  await waitFor(() => expect(screen.queryByTestId('line-done')).toBeNull());
  await settled();
  way = () => undefined;
  await tap('line-button'); // Done on a done set: back to the last page
  expect(screen.getByTestId('line-done')).toBeTruthy();
  await choose('Easy');
  await write('Second.');
  await tap('line-button');
  await onTrain();
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  log('S4', [posts().length, ticked]);
  expect([kept.size, ticked.map((t) => [t.post_rpe, t.post_notes])]).toEqual([1, [[3, 'Second.']]]);
});

it('S5 a workout saved with an 8 of today\'s page opens here: what is chosen is what is sent', async () => {
  await done();
  await choose('Hard');
  await tap('line-cross');
  await answer('Save for later');
  await onTrain();
  const { session } = (await loadActiveWorkoutSession(CLIENT))!;
  await saveActiveWorkoutSession(CLIENT, { ...session, effort: 8 } as never);
  await act(async () => { fireEvent.press(await screen.findByTestId('workout-resume-card')); });
  await screen.findByTestId('line-done');
  await settled();
  const shown = chosen();
  await tap('line-button');
  await onTrain();
  await settled();
  log('S5', [shown, ticked[0].post_rpe]);
  expect([shown, ticked[0].post_rpe ?? null]).toEqual([[], null]);
});

it('S6 honest counts: added, passed over, a set taken back, an exercise taken out', async () => {
  await open([row(BENCH, 2, 100, 'seed:push-001'), row('Goblet Squat', 2, 35, 'seed:legs-001'), row('Leg Press', 1, 90, 'seed:legs-002')]);
  const seen: Record<string, unknown> = {};
  const count = async (name: string) => { await act(async () => { mockEngine.finish(); }); seen[name] = all().filter((t) => /set/.test(String(t))); await goBack(); };
  await tap('line-button');
  await count('one done of five');
  await act(async () => { mockEngine.toggle(0, 1); });
  await count('two done');
  await act(async () => { mockEngine.toggle(0, 1); });
  await count('one taken back');
  await act(async () => { mockEngine.addSet(1); });
  await count('a set added');
  await act(async () => { mockEngine.removeSet(1, 2, () => undefined); });
  await act(async () => { mockEngine.toggle(0, 1); });
  await act(async () => { mockEngine.remove(2); });
  await count('the third exercise taken out');
  await act(async () => { mockEngine.remove(1); });
  await act(async () => { mockEngine.finish(); });
  seen['the second taken out too'] = all().filter((t) => /set/.test(String(t)));
  await tap('line-button');
  await onTrain();
  await settled();
  log('S6', [seen, ticked[0].completion_payload]);
  expect(seen['one taken back']).toEqual(['1\u00a0of\u00a05\u00a0sets']);
});

it('S7 the phone corrects a word of an own workout after the first Send: nothing is kept twice', async () => {
  way = () => { kept.set(left.at(-1)!.key!, JSON.parse(left.at(-1)!.bytes)); return null; };
  await done(ONE, null);
  await write('teh last set was hard');
  await tap('line-button');
  await screen.findByText('Not sent yet');
  await act(async () => { field().props.onChangeText('the last set was hard'); });
  way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  log('S7', left.map((l) => [l.to, l.key?.slice(-6), JSON.parse(l.bytes).notes]));
  expect(kept.size).toBe(1);
});

it('S8 the phone sends by itself and the server refuses it while the page is open', async () => {
  way = () => null;
  await done();
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  way = () => ({ status: 400, data: { code: 'WORKOUT_INVALID', message: 'no', next_step: 'Check the sets, then send it again.' } });
  await act(async () => { await triggerSync(); });
  await settled();
  const before = all();
  await tap('line-button');
  await settled();
  log('S8', [before, asked().at(-1)?.slice(0, 2), screen.queryByTestId('line-done') !== null]);
  expect(asked().at(-1)![0]).toBe('Workout not saved');
});

it('S9 no room on the phone and no signal: nothing is lost, the page goes back to the sets', async () => {
  const { phone } = require('../../../../../offline/__fixtures__/phoneDatabase');
  const write0 = phone.write;
  way = () => null;
  await done();
  await choose('Hard');
  phone.write = async (sql: string) => { if (/INSERT INTO workout_logs/.test(sql)) throw new Error('disk full'); };
  await tap('line-button');
  await settled();
  phone.write = write0;
  const { session } = (await loadActiveWorkoutSession(CLIENT))!;
  log('S9', [asked().map((a) => a.slice(0, 2)), session.effort, screen.queryByTestId('line-done') !== null]);
  expect(session.sessionExercises[0].sets[0].completed).toBe(true);
});

it('S10 a list of last time that comes late changes the result, never what is sent again', async () => {
  const server = slow();
  way = () => null;
  history = [{ id: 'last', exercises: [{ exercise_name: BENCH, muscle_group: 'chest', sets_completed: 1, weight_per_set: [90], reps_per_set: [8] }] }];
  await done();
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  expect(screen.queryByText(/lb$/)).toBeNull();
  void server;
  await tap('line-button');
  await settled();
  expect(new Set(posts().map((p) => p.bytes)).size).toBe(1);
  log('S10', [posts().length, all()]);
});
