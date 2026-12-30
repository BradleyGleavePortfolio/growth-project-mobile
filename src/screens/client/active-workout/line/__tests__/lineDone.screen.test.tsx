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
/** "Save for later" on the last page, and the workout opened again, with `saved` in what the phone held of it. */
async function laterWith(saved: { effort?: number; coachNote?: string }) {
  await tap('line-cross');
  await answer('Save for later');
  await onTrain();
  await settled();
  const { session } = (await loadActiveWorkoutSession(CLIENT))!;
  await saveActiveWorkoutSession(CLIENT, { ...session, ...saved });
  await act(async () => { fireEvent.press(await screen.findByTestId('workout-resume-card')); });
  await screen.findByTestId('line-done');
  await settled();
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

describe('how it felt', () => {
  it('sent without an answer: neither a rating nor a note, not even an empty one', async () => {
    await done();
    expect(button()).toBe('Send to Sam');
    expect(chosen()).toEqual([]);
    await tap('line-button');
    await onTrain();
    await settled();
    expect([posts().length, ticked.length]).toEqual([1, 1]);
    expect(Object.keys(ticked[0]).filter((key) => key.startsWith('post_'))).toEqual([]);
  });

  it.each([['Easy', 3], ['Just right', 6], ['Hard', 9]])('%s goes out as %s, once, with the own words', async (name, rpe) => {
    await done();
    await choose(name);
    expect(chosen()).toEqual([name]);
    await write(`  ${words}\n`);
    await tap('line-button');
    await onTrain();
    await settled();
    expect(ticked).toHaveLength(1);
    expect(ticked[0]).toMatchObject({ post_rpe: rpe, post_notes: words });
  });

  it('sent with the keyboard up: one tap closes it and sends what was written', async () => {
    const down = jest.spyOn(Keyboard, 'dismiss');
    await done();
    await act(async () => { fireEvent(field(), 'focus'); });
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: 500, width: 393, height: 336 }, duration: 0, easing: 'keyboard' }); });
    expect(screen.queryByText('All done')).toBeNull();
    await choose('Hard');
    await write(words);
    await tap('line-button');
    expect(down).toHaveBeenCalled();
    await onTrain();
    await settled();
    expect(ticked.map((t) => [t.post_rpe, t.post_notes])).toEqual([[9, words]]);
  });

  it('a second tap takes the answer back, and another answer takes its place', async () => {
    await done();
    await choose('Hard');
    await choose('Easy');
    expect(chosen()).toEqual(['Easy']);
    await choose('Easy');
    expect(chosen()).toEqual([]);
    await tap('line-button');
    await onTrain();
    await settled();
    expect(ticked[0]).not.toHaveProperty('post_rpe');
  });

  // 8 was tapped on today's page, "1 to 10", before the "Line by line" pages came with an update.
  it('a saved number that none of the three says is taken back when the page opens: what is sent is what it shows', async () => {
    await done();
    await write(words);
    await laterWith({ effort: 8 });
    expect([chosen(), field().props.value]).toEqual([[], words]);
    await tap('line-button');
    await onTrain();
    await settled();
    expect(ticked.map((t) => [t.post_rpe, t.post_notes])).toEqual([[undefined, words]]);
  });

  it('is one group for a screen reader, and the note holds what the server takes', async () => {
    await done();
    expect(screen.getByLabelText('How hard').props.accessibilityRole).toBe('radiogroup');
    expect(field().props.maxLength).toBe(1000);
  });
});

describe('the result', () => {
  it('what went up, as a recent best that opens the share card', async () => {
    history = [{ id: 'last', exercises: [{ exercise_name: BENCH, muscle_group: 'chest', sets_completed: 1, weight_per_set: [90], reps_per_set: [8] }] }];
    await done();
    expect(await screen.findByText(`${BENCH}, up\u00a0to`)).toBeTruthy();
    const result = screen.getByRole('button', { name: `Share ${BENCH} at 100 lb` });
    expect(screen.queryByText('Share outside the app')).toBeNull();
    await act(async () => { fireEvent.press(result); });
    expect(await screen.findByText('Share outside the app')).toBeTruthy();
    expect(screen.getByText('Recent best')).toBeTruthy();
    expect(left).toEqual([]);
  });

  it('sets left out: the page says how many, and the server is told which', async () => {
    await open([row(BENCH, 2, 100, 'seed:push-001'), row('Goblet Squat', 1, 35, 'seed:legs-001')]);
    await tap('line-button');
    await act(async () => { mockEngine.finish(); });
    expect(screen.getByText('1\u00a0of\u00a03\u00a0sets')).toBeTruthy();
    await tap('line-cross');
    expect(asked().at(-1)![1]).toContain('Finishing leaves out the sets you have not done.');
    await tap('line-button');
    await onTrain();
    await settled();
    // What Home's rings count: each exercise with its place in the coach's workout, and which of its sets were done.
    const payload = ticked[0].completion_payload as { exercises: Array<{ workoutPlanExerciseId: string; sets: Array<{ status: string }> }> };
    expect(payload.exercises.map((e) => [e.workoutPlanExerciseId, e.sets.map((s) => s.status)])).toEqual([
      ['plan-seed:push-001', ['completed', 'skipped']], ['plan-seed:legs-001', ['skipped']],
    ]);
  });
});

describe('never twice', () => {
  it('on a slow phone two taps are one, the page waits, and nothing leaves it', async () => {
    const server = slow();
    way = () => server.wait;
    await done();
    await choose('Hard');
    await tap('line-button');
    await tap('line-button');
    await tap('line-button', 100);
    await settled();
    expect(posts()).toHaveLength(1);
    expect(screen.getByTestId('line-button').props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(chip('Easy').props.accessibilityState).toMatchObject({ disabled: true });
    await choose('Easy');
    expect(chosen()).toEqual(['Hard']);
    expect(field().props.editable).toBe(false);
    await tap('line-cross');
    await goBack();
    expect(asked()).toEqual([]);
    expect(screen.getByTestId('line-done')).toBeTruthy();
    way = () => undefined;
    await server.answer();
    await onTrain();
    await act(async () => { await triggerSync(); });
    await settled();
    expect([posts().length, ticks().length, kept.size]).toEqual([1, 1, 1]);
  });

  it('the cross closes the keyboard too', async () => {
    await done();
    const down = jest.spyOn(Keyboard, 'dismiss'); // from here on: the sets before close the keyboard too
    await act(async () => { fireEvent(field(), 'focus'); });
    await tap('line-cross');
    expect(down).toHaveBeenCalledTimes(1);
    expect(asked().at(-1)![0]).toBe('Log this workout?');
  });

  it('the cross: "Finish and log" sends as the button does, once', async () => {
    await done();
    await choose('Hard');
    await tap('line-cross');
    expect(asked().at(-1)![0]).toBe('Log this workout?');
    expect(asked().at(-1)![2].map((b) => b.text)).toEqual(['Keep training', 'Save for later', 'Finish and log']);
    await answer('Finish and log');
    if (screen.queryByTestId('line-button')) await tap('line-button'); // still here: a second send at once
    await onTrain();
    await settled();
    expect([posts().length, ticked.map((t) => t.post_rpe)]).toEqual([1, [9]]);
  });

  it('the answer was lost on its way back: Try again sends the same bytes under the same key, and the server keeps one', async () => {
    way = () => { kept.set(left.at(-1)!.key!, JSON.parse(left.at(-1)!.bytes)); return null; };
    await done();
    await choose('Hard');
    await write(words);
    await tap('line-button');
    expect(await screen.findByText('Not sent to Sam yet')).toBeTruthy();
    expect(button()).toBe('Try again');
    ahead += 90_000; // a minute and a half later the same minutes are sent
    way = () => undefined;
    await tap('line-button');
    await onTrain();
    await settled();
    await act(async () => { await triggerSync(); });
    await settled();
    const [first, second, ...more] = posts();
    expect([second, more]).toEqual([first, []]);
    expect(kept.size).toBe(1);
    expect(ticked).toHaveLength(1);
    expect(ticked[0]).toMatchObject({ post_rpe: 9, post_notes: words });
  });

  it('Try again while the phone sends it by itself: one workout, one completion', async () => {
    way = () => null;
    await done();
    await tap('line-button');
    await screen.findByText('Not sent to Sam yet');
    const server = slow();
    way = () => server.wait;
    await act(async () => { void triggerSync(); await Promise.resolve(); });
    await settled();
    await tap('line-button');
    way = () => undefined;
    await server.answer();
    await onTrain();
    await act(async () => { await triggerSync(); });
    await settled();
    expect(new Set(posts().map((p) => `${p.key} ${p.bytes}`)).size).toBe(1);
    expect(kept.size).toBe(1);
    expect(ticked).toHaveLength(1);
  });
});

describe('never lost', () => {
  const noSignal = async () => {
    way = () => null;
    await done();
    await choose('Just right');
    await write(words);
    await tap('line-button');
    await screen.findByText('Not sent to Sam yet');
  };

  it('no signal: the page says so, holds the answer and the words, and shuts them', async () => {
    await noSignal();
    expect(screen.getByText('All done')).toBeTruthy();
    const safe = 'Your sets are safe on this phone. They go to Sam when the connection is back, or you can try now.';
    expect(screen.getByText(safe)).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(`Not sent to Sam yet. ${safe}`);
    expect(chosen()).toEqual(['Just right']);
    await choose('Easy');
    expect(chosen()).toEqual(['Just right']);
    expect(field().props).toMatchObject({ value: words, editable: false });
  });

  it('the phone sends it when the signal is back, and the page leaves by itself', async () => {
    await noSignal();
    way = () => undefined;
    await act(async () => { await triggerSync(); });
    await onTrain();
    await settled();
    expect(screen.queryByTestId('workout-queued-notice')).toBeNull();
    expect([kept.size, ticked.map((t) => [t.post_rpe, t.post_notes])]).toEqual([1, [[6, words]]]);
  });

  it.each([['the cross', () => tap('line-cross')], ['Android\'s Back', goBack]])('left by %s: Train says that it waits, asks nothing, and it goes out later', async (_way, leave) => {
    await noSignal();
    await leave();
    await onTrain();
    expect(asked()).toEqual([]);
    expect(await screen.findByTestId('workout-queued-notice')).toBeTruthy();
    way = () => undefined;
    await act(async () => { await triggerSync(); });
    await settled();
    expect([kept.size, ticked.length]).toEqual([1, 1]);
    await waitFor(() => expect(screen.queryByTestId('workout-queued-notice')).toBeNull());
  });

  it('Save for later: nothing is sent, the sets are on the phone, and it opens on this page again with the answer and the words', async () => {
    await done();
    await choose('Easy');
    await write(words);
    await tap('line-cross');
    await answer('Save for later');
    await onTrain();
    expect(left).toEqual([]);
    const { session } = (await loadActiveWorkoutSession(CLIENT))!;
    expect(session.sessionExercises).toMatchObject([{ exerciseName: BENCH, workoutPlanExerciseId: 'plan-seed:push-001', sets: [{ completed: true, weight: 100 }] }]);
    await act(async () => { fireEvent.press(await screen.findByTestId('workout-resume-card')); });
    expect(await screen.findByTestId('line-done')).toBeTruthy();
    expect([chosen(), field().props.value]).toEqual([['Easy'], words]);
  });

  it.each([
    ['Android\'s Back', async () => { await goBack(); expect(asked()).toEqual([]); }],
    ['"Keep training"', async () => { await tap('line-cross'); await answer('Keep training'); }],
  ])('%s is back at the sets with the answer and the words kept, and nothing is sent', async (_way, leave) => {
    await done();
    await choose('Easy');
    await write(words);
    await leave();
    expect([screen.queryByTestId('line-done'), left]).toEqual([null, []]);
    expect(screen.getByText(BENCH)).toBeTruthy();
    await act(async () => { mockEngine.finish(); });
    expect([chosen(), field().props.value]).toEqual([['Easy'], words]);
  });

  it('refused by the server: today\'s words, back at the sets, and the cross then has "Leave"', async () => {
    way = () => ({ status: 400, data: { code: 'WORKOUT_INVALID', message: 'no', next_step: 'Check the sets, then send it again.' } });
    await done();
    await choose('Hard');
    await tap('line-button');
    await waitFor(() => expect(asked().map(([title]) => title)).toEqual(['Workout not saved']));
    expect(screen.queryByTestId('line-done')).toBeNull();
    await act(async () => { mockEngine.finish(); });
    expect(chosen()).toEqual(['Hard']);
    await tap('line-cross');
    expect(asked().at(-1)![2].map((b) => b.text)).toEqual(['Keep training', 'Finish and log', 'Leave']);
    await answer('Leave');
    await onTrain();
    expect(ticks()).toEqual([]);
  });
});

describe('not saved, for a reason without a code: the words name the button that leads back here', () => {
  const refused = () => { way = () => ({ status: 400, data: { message: 'no' } }); };
  const told = async () => {
    await waitFor(() => expect(asked().map(([title]) => title)).toEqual(['Workout not saved yet']));
    way = () => undefined;
    return asked()[0][1];
  };

  it('every set done: "Done"', async () => {
    refused();
    await done();
    await choose('Hard');
    await tap('line-button');
    expect(await told()).toMatch(/The sets stay on this screen\. Check the connection, then tap Done again\.$/);
    expect(button()).toBe('Done');
    await tap('line-button');
    expect([button(), chosen()]).toEqual(['Send to Sam', ['Hard']]);
    await tap('line-button');
    await onTrain();
    await settled();
    expect([kept.size, ticked.length]).toEqual([1, 1]);
  });

  it('sets left out: "Finish workout" behind the dots, never "Done", which would mark the next set', async () => {
    refused();
    await open([row(BENCH, 2, 100, 'seed:push-001')]);
    await tap('line-button');
    await tap('line-dots');
    expect(screen.getByText('Finish workout')).toBeTruthy();
    await tap('line-finish');
    await tap('line-button');
    expect(await told()).toMatch(/The sets stay on this screen\. Check the connection, then tap Finish workout again\.$/);
    expect(button()).toBe('Done');
    await tap('line-dots');
    expect(screen.getByText('Finish workout')).toBeTruthy();
    await tap('line-finish');
    expect(screen.getByText('1\u00a0of\u00a02\u00a0sets')).toBeTruthy();
  });
});

describe('a client who has no coach any more, with a workout that a coach once gave', () => {
  beforeEach(() => setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee' }));

  it('the page asks nothing for a coach and offers no coach; the workout and its day are saved', async () => {
    await done();
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect(button()).toBe('Finish workout');
    expect(screen.queryByText(/coach|Sam/)).toBeNull();
    await write(words);
    await tap('line-button');
    await onTrain();
    await settled();
    expect(posts().map(({ bytes }) => JSON.parse(bytes).notes)).toEqual([words]);
    expect(ticked).toHaveLength(1);
    expect(Object.keys(ticked[0]).filter((key) => key.startsWith('post_'))).toEqual([]);
  });

  it('no signal: it speaks of no coach', async () => {
    way = () => null;
    await done();
    await tap('line-button');
    expect(await screen.findByText('Not sent yet')).toBeTruthy();
    expect(screen.queryByText(/coach|Sam/)).toBeNull();
  });

  it('an answer and words that waited for the coach are not shown, so they are not sent', async () => {
    await done();
    await laterWith({ effort: 9, coachNote: words });
    expect(field().props.value).toBe('');
    await tap('line-button');
    await onTrain();
    await settled();
    expect(ticked).toHaveLength(1);
    expect(Object.keys(ticked[0]).filter((key) => key.startsWith('post_'))).toEqual([]);
    expect(JSON.stringify(left)).not.toContain(words);
  });
});

describe('a workout of the client\'s own', () => {
  it('no chips, the words go into its note, "Finish workout" sends at once and nobody is told', async () => {
    await done(ONE, null);
    expect(screen.queryByLabelText('How hard')).toBeNull();
    expect(screen.queryAllByRole('radio')).toEqual([]);
    expect(button()).toBe('Finish workout');
    expect(field().props.maxLength).toBe(2000);
    await write(words);
    await tap('line-button');
    await onTrain();
    await settled();
    expect(asked()).toEqual([]);
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0].bytes)).toMatchObject({ notes: words });
    expect(ticks()).toEqual([]);
  });

  it('no signal: the same page, and it speaks of no coach', async () => {
    way = () => null;
    await done(ONE, null);
    await tap('line-button');
    expect(await screen.findByText('Not sent yet')).toBeTruthy();
    expect(screen.getByText('Your sets are safe on this phone. They are sent when the connection is back, or you can try now.')).toBeTruthy();
    expect(screen.queryByText(/coach/)).toBeNull();
    way = () => undefined;
    await tap('line-button');
    await onTrain();
    expect([posts()[1], kept.size]).toEqual([posts()[0], 1]);
  });
});

it('one rule for the three words, here and in the coach\'s file', () => {
  expect([3, 6, 9].map(lineWords.feltAs)).toEqual(['Easy', 'Just right', 'Hard']);
  expect([1, 2, 4, 5, 7, 8, 10, null, undefined].map(lineWords.feltAs).filter((word) => word !== null)).toEqual([]);
});
