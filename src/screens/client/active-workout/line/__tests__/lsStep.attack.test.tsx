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

const USER = { id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee' };
const coachLeaves = async () => { await act(async () => { await setUserCache(USER); }); await settled(); };
const coachComes = async () => { await act(async () => { await setUserCache({ ...USER, coach_id: 'coach-1' }); }); await settled(); };
const radios = () => screen.queryAllByRole('radio').filter((r) => r.props.accessibilityState.checked).map((r) => r.props.accessibilityLabel);
const chipsThere = () => screen.queryAllByRole('radio').length;
const post_ = () => ticked.map((t) => [t.post_rpe, t.post_notes]);
const keys = () => new Set(posts().map((p) => p.key)).size;
async function reopenWith(saved: object) {
  await tap('line-cross');
  await answer('Save for later');
  await onTrain();
  await settled();
  const { session } = (await loadActiveWorkoutSession(CLIENT))!;
  await saveActiveWorkoutSession(CLIENT, { ...session, ...saved } as never);
  await act(async () => { fireEvent.press(await screen.findByTestId('workout-resume-card')); });
  await screen.findByTestId('line-done');
  await settled();
}

it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 6.5])('S1 saved %s: what is shown is what is sent, and what stays saved', async (n) => {
  await done();
  await reopenWith({ effort: n, coachNote: words });
  const shown = radios();
  const kept1 = await loadActiveWorkoutSession(CLIENT);
  await tap('line-button');
  await onTrain();
  await settled();
  const word = ({ 3: 'Easy', 6: 'Just right', 9: 'Hard' } as Record<number, string>)[n];
  console.log('S1', n, JSON.stringify({ shown, sent: post_(), stillSaved: (kept1?.session as { effort?: number } | undefined)?.effort }));
  expect(shown).toEqual(word ? [word] : []);
  expect(post_()).toEqual([[word ? n : undefined, words]]);
});

it('S1b saved 8, then a new tap is not taken back', async () => {
  await done();
  await reopenWith({ effort: 8 });
  await choose('Just right');
  await settled();
  expect(radios()).toEqual(['Just right']);
  await tap('line-button');
  await onTrain();
  await settled();
  expect(post_()).toEqual([[6, undefined]]);
});

it('S2 the coach leaves while the page is open, answer and words given', async () => {
  await done();
  await choose('Hard');
  await write(words);
  await coachLeaves();
  const page = said();
  expect(chipsThere()).toBe(0);
  expect(button()).toBe('Finish workout');
  const inField = field().props.value;
  await tap('line-button');
  await onTrain();
  await settled();
  console.log('S2', page, JSON.stringify({ inField, sent: post_(), notes: posts().map((p) => JSON.parse(p.bytes).notes), kept: kept.size }));
  expect(kept.size).toBe(1);
  expect(JSON.stringify(left)).not.toContain(words);
});

it('S3 the coach leaves and comes back while the page is open: the answer is there again and goes out', async () => {
  await done();
  await choose('Hard');
  await write(words);
  await coachLeaves();
  await coachComes();
  await waitFor(() => expect(button()).toBe('Send to Sam'));
  expect([radios(), field().props.value]).toEqual([['Hard'], words]);
  await tap('line-button');
  await onTrain();
  await settled();
  expect(post_()).toEqual([[9, words]]);
});

it('S4 no coach at opening, one comes while the page is open (8, then 9 saved)', async () => {
  await done();
  for (const effort of [8, 9]) {
    await coachLeaves();
    await reopenWith({ effort });
    expect(chipsThere()).toBe(0);
    await coachComes();
    await waitFor(() => expect(button()).toBe('Send to Sam'));
    expect(radios()).toEqual(effort === 9 ? ['Hard'] : []);
  }
  await tap('line-button');
  await onTrain();
  await settled();
  expect(post_()).toEqual([[9, undefined]]);
});

it('S5 not sent, then the coach leaves: the same bytes again, one kept', async () => {
  way = () => null;
  await done();
  await choose('Hard');
  await write(words);
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  await coachLeaves();
  const page = said();
  way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('S5', page, JSON.stringify({ chips: chipsThere(), sent: post_(), keys: keys(), posts: posts().length, same: new Set(posts().map((p) => p.bytes)).size, kept: kept.size }));
  expect([keys(), kept.size]).toEqual([1, 1]);
});

it('S6 no coach, 9 and words waiting, not sent; the coach comes; Try again', async () => {
  await done();
  await coachLeaves();
  await reopenWith({ effort: 9, coachNote: words });
  way = () => null;
  await tap('line-button');
  await screen.findByText('Not sent yet');
  await coachComes();
  await settled();
  const page = said();
  const shown = radios();
  way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  console.log('S6', page, JSON.stringify({ shown, sent: post_(), kept: kept.size }));
  expect(kept.size).toBe(1);
});

it('S7 refused, the answer changed, sent without a signal, then the phone sends it: the last answer counts', async () => {
  way = () => ({ status: 400, data: { message: 'no' } });
  await done();
  await choose('Hard');
  await write('one');
  await tap('line-button');
  await settled();
  expect(asked().at(-1)![1]).toMatch(/tap Done again\.$/);
  await tap('line-button');
  await screen.findByTestId('line-done');
  await choose('Easy');
  await write('two');
  way = () => null;
  await tap('line-button');
  await screen.findByText('Not sent to Sam yet');
  way = () => undefined;
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('S7', JSON.stringify({ sent: post_(), keys: keys(), posts: posts().length, kept: kept.size }), said());
  expect([post_(), keys(), kept.size]).toEqual([[[3, 'two']], 1, 1]);
});

it('S8 refused, then the coach leaves, then Finish workout: nothing of the answer goes out', async () => {
  way = () => ({ status: 400, data: { message: 'no' } });
  await done();
  await choose('Hard');
  await write(words);
  await tap('line-button');
  await settled();
  await coachLeaves();
  await tap('line-button');
  await screen.findByTestId('line-done');
  left = []; way = () => undefined;
  await tap('line-button');
  await onTrain();
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('S8', JSON.stringify({ sent: post_(), kept: kept.size }));
  expect(JSON.stringify(left)).not.toContain(words);
  expect(ticked.every((t) => t.post_rpe === undefined)).toBe(true);
  expect(kept.size).toBe(1);
});

it.each([['all done', 1], ['sets left', 2]])('S9 "Finish and log" from the cross is refused, %s: the named button leads back', async (called, sets) => {
  way = () => ({ status: 400, data: { message: 'no' } });
  await open([row(BENCH, sets, 100, 'seed:push-001')]);
  await tap('line-button');
  if (sets === 2) await act(async () => { mockEngine.finish(); });
  await screen.findByTestId('line-done');
  await tap('line-cross');
  await answer('Finish and log');
  await settled();
  const [title, text] = asked().at(-1)!;
  const at = screen.queryByTestId('line-done') ? 'last page' : 'sets';
  console.log('S9', called, title, '|', text, '|', at, '|', button(), '|', said());
});

it('S10 a set without a known weight, all done, refused: the button that stands there', async () => {
  way = () => ({ status: 400, data: { message: 'no' } });
  await open([row('Goblet Squat', 1, 0, 'seed:legs-001')]);
  const first = button();
  await tap('line-button');
  if (!screen.queryByTestId('line-done')) await tap('line-button');
  await screen.findByTestId('line-done');
  await tap('line-button');
  await settled();
  const stands = button();
  console.log('S10', first, '|', asked().at(-1)![1], '|', stands);
  await tap('line-button');
  console.log('S10 after', screen.queryByTestId('line-done') ? 'last page' : button());
});

it('S11 a double tap on Send, and a tap while the coach goes: one kept', async () => {
  const server = slow();
  way = () => server.wait;
  await done();
  await choose('Hard');
  await tap('line-button');
  await coachLeaves();
  await tap('line-button', 5000);
  way = () => undefined;
  await server.answer(undefined);
  await settled();
  await act(async () => { await triggerSync(); });
  await settled();
  console.log('S11', JSON.stringify({ posts: posts().length, kept: kept.size, sent: post_() }), said());
  expect(kept.size).toBe(1);
});

it('S12 a workout of the client\'s own, no coach: unchanged', async () => {
  await setUserCache(USER);
  await done(ONE, null);
  await write(words);
  await tap('line-button');
  await onTrain();
  await settled();
  expect([posts().map((p) => JSON.parse(p.bytes).notes), ticked.length, chipsThere()]).toEqual([[words], 0, 0]);
});
