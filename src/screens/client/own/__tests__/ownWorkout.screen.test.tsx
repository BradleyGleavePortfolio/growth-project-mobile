/**
 * OWN-WORKOUT-M: a workout of the client's own, from Train to the server and back. The real Train, pages, queue with its SQL, kept
 * draft and request code in a real stack; the network is the stand-in: a server as it is today, which answers 400 to a field it
 * does not know, and keeps one workout for one key.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Alert, BackHandler, type AlertButton } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AxiosAdapter } from 'axios';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-sqlite', () => require('../../../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', messageCoach: jest.fn() }),
}));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTrainV2: true, romanChat: false, learnCourses: false, clientTutorial: false } };
});

import WorkoutScreen from '../../WorkoutScreen';
import OwnWorkoutScreen from '../OwnWorkoutScreen';
import { setUserCache } from '../../../../lib/userCache';
import { triggerSync } from '../../../../offline';
import { listUnsentWorkouts } from '../../../../offline/unsentWorkouts';
import { __resetDatabaseForTests } from '../../../../offline/database';
import api from '../../../../services/api';
import { queryClient } from '../../../../services/queryClient';
import { answerWith } from '../../../../services/__fixtures__/phoneNetwork';
import { allAnswered } from '../../../../testSupport/answers';
import { authEvents } from '../../../../utils/authEvents';

jest.setTimeout(30_000);
const MAYA = 'client-own-workout';
const DAY = '2027-01-01';
const at = (h: number, m: number) => new Date(2027, 0, 1, h, m).getTime();
type Body = { workout_name: string; exercises: Array<Record<string, unknown>> } & Record<string, unknown>;

/** What the server holds, newest first; what was sent to it; whether there is a signal, whether it knows #1541, and whether Maya has a coach's workout today. */
let held: Body[];
let sent: Array<{ to: string; key?: string; body: Body }>;
let [signal, knows, coached, units, planned] = [true, false, true, 'imperial', false];
let deleted: string[];
/** A save gets its answer only when this ends. */
let slow: Promise<void> | null = null;
let back: Array<() => boolean>;
/** No two cases press "Next" at one time: the button takes two taps within half a second for one. */
let [start, cases] = [0, 0];

const plan = {
  id: 'a', workout_plan_id: 'plan-a', client_id: MAYA, assigned_by_coach_id: 'coach-1', scheduled_for: DAY, completed_at: null, post_rpe: null, post_notes: null,
  snapshot_source: true, snapshot: { plan_name: 'Session A', plan_type: 'strength' }, workout_plan: { id: 'plan-a', name: 'Session A', type: 'strength', exercises: [] },
  exercises: [{ exercise_external_id: 'seed:push-001', order: 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null }],
};
const NEW = ['started_at', 'duration_seconds', 'distance_meters', 'seconds_per_set'];
function network() {
  const save = (key?: string, id?: string) => (raw: unknown) => {
    const body = raw as Body;
    const unknown = NEW.filter((field) => field in body || body.exercises.some((e) => field in e));
    if (!knows && unknown.length) return { status: 400, data: { message: unknown.map((field) => `property ${field} should not exist`) } };
    const old = held.find((row) => row.id === id || (key && row.key === key));
    const row = { created_at: new Date(Date.now()).toISOString(), ...old, ...body, id: old?.id ?? `w-${held.length + 1}`, key: old?.key ?? key } as unknown as Body;
    held = [row, ...held.filter((one) => one !== old)];
    return { status: 200, data: row };
  };
  answerWith({
    'GET /routines': { data: [] },
    'GET /assignments/me': { data: planned ? [plan] : [] },
    'GET /scheduling/my-coaches': { data: coached ? [{ coach_id: 'coach-1', name: 'Sam Rivera' }] : [] },
    'GET /users/me/preferences': { data: { units } },
    'GET /workouts': () => ({ data: held }),
  });
  const reads = api.defaults.adapter as AxiosAdapter;
  api.defaults.adapter = async (config) => {
    const [method, url] = [(config.method ?? 'get').toUpperCase(), config.url ?? ''];
    if (method === 'DELETE' && signal) { deleted.push(url); held = held.filter((row) => row.id !== url.split('/')[2]); answerWith({ [`DELETE ${url}`]: { data: {} } }); const gone = api.defaults.adapter as AxiosAdapter; network(); return gone(config); }
    if (!signal) { answerWith({ [`${method} ${url.split('?')[0]}`]: null }); const dead = api.defaults.adapter as AxiosAdapter; network(); return dead(config); }
    if (method === 'GET' || !url.startsWith('/workouts')) return reads(config);
    if (slow) await slow;
    const key = config.headers.get('Idempotency-Key') as string | undefined;
    sent.push({ to: `${method} ${url}`, key, body: JSON.parse(String(config.data)) });
    answerWith({ [`${method} ${url}`]: save(key, url.split('/')[2]) });
    const write = api.defaults.adapter as AxiosAdapter;
    network();
    return write(config);
  };
}

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Chat = () => null;
const Train = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="WorkoutMain" component={WorkoutScreen} />
    <Stack.Screen name="OwnWorkout" component={OwnWorkoutScreen} />
  </Stack.Navigator>
);
let nav = createNavigationContainerRef<Record<string, undefined>>();
async function open() {
  nav = createNavigationContainerRef<Record<string, undefined>>();
  network();
  await setUserCache({ id: MAYA, email: 'maya@example.com', role: 'student', name: 'Maya Lopez', ...(coached ? { coach_id: 'coach-1' } : {}) } as never);
  authEvents.emit('login');
  await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer ref={nav}>
        <Tabs.Navigator screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="WorkoutTab" component={Train} />
          <Tabs.Screen name="Chat" component={Chat} />
        </Tabs.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await screen.findByTestId(/^own-(start|go-on)$/);
  await allAnswered(queryClient);
}
const tap = async (testID: string) => { await fireEvent.press(await screen.findByTestId(testID)); };
const type = async (text: string) => { await fireEvent.changeText(screen.getByTestId('run-number'), text); };
/** The dark button. */
const main = async () => { jest.setSystemTime(Date.now() + 1000); await tap('line-button'); };
const dark = () => screen.queryByTestId('line-button')?.props.accessibilityLabel as string | undefined;
const number = async (text: string) => { await type(text); await main(); };
const pick = (x: string) => tap(`own-pick-${x}`);
const says = (testID: string) => screen.getByTestId(testID).props.children as string;
const words = (testID: string) => screen.getByTestId(testID).props.accessibilityLabel as string;
const goBack = () => act(async () => { [...back].reverse().some((one) => one()); });
const asked = () => (Alert.alert as jest.Mock).mock.calls.at(-1) as [string, string, AlertButton[]];
const choose = async (text: string) => { await act(async () => { asked()[2].find((one) => one.text === text)?.onPress?.(); }); };
const saved = () => screen.findByTestId('own-saved');
const rows = (i = sent.length - 1) => sent[i].body.exercises.map((e) => [e.exercise_name, e.sets_completed, e.reps_per_set, e.weight_per_set, e.notes]);
const letAnswer = () => act(async () => { await new Promise((done) => setTimeout(done, 60)); });

const REAL: never[] = ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] as never[];
beforeEach(async () => {
  slow = null;
  [held, sent, deleted, back, signal, knows, coached, units, planned] = [[], [], [], [], true, false, true, 'imperial', false];
  cases += 1;
  start = at(8, 12) + cases * 40 * 60_000;
  jest.useFakeTimers({ now: start, doNotFake: REAL });
  queryClient.clear();
  await AsyncStorage.clear();
  await __resetDatabaseForTests();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, cb: () => boolean) => {
    back.push(cb);
    return { remove: () => { back = back.filter((one) => one !== cb); } };
  }) as never);
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

/** The workout of the drawing: pull ups 8 and 7, a goblet squat with 35 lb, a plank for 45 seconds. */
async function theWorkout() {
  await tap('own-start');
  await pick('Pull Up');
  await number('8');
  await main();
  await number('7');
  await tap('own-another');
  await pick('Goblet Squat');
  await number('35');
  await number('12');
  await tap('own-another');
  await pick('Plank');
  await number('45');
}

describe('while training', () => {
  it('nothing is preset: each exercise is picked while going, each number typed, and it ends any time', async () => {
    await open();
    await tap('own-start');
    expect(screen.getByTestId('run-question').props.children).toBe('What comes first?');
    await pick('Pull Up');
    // Nothing typed, nothing to repeat: no dark button that would write a hole, and a plain way to say so.
    expect(dark()).toBeUndefined();
    expect(says('own-question')).toBe('How many in a row?');
    expect(screen.getByText('I did not count')).toBeTruthy();
    await type('8');
    expect(dark()).toBe('Done');
    expect(screen.queryByText('I did not count')).toBeNull();
    await main();
    expect(screen.getByText('Rest as long as you like')).toBeTruthy();
    expect(dark()).toBe('Pull Up again');
    await main();
    expect(says('own-question')).toBe('How many the second time?');
    expect(dark()).toBe('8 times again');
    await type('7');
    expect(dark()).toBe('Done');
    await main();
    await tap('own-another');
    expect(words('own-pick-Pull Up')).toBe('Pull Up. 8 and 7 times so far');
    await pick('Goblet Squat');
    expect(says('own-question')).toBe('How heavy is the weight?');
    await number('35');
    await number('12');
    await main();
    expect(words('own-weight')).toBe('35 pounds. Change');
    await main();
    expect(screen.getByTestId('own-n-3').props.accessibilityLabel).toBe('The second time, 12. Change');
    jest.setSystemTime(Date.now() + 30 * 60_000);
    await tap('own-finish');
    // The clock knows it: one tap.
    expect(screen.getByText('How long did you train?')).toBeTruthy();
    expect(dark()).toBe('30 min');
    await main();
    await saved();
    await waitFor(() => expect(says('own-note')).toBe('Tap a number or the day to change it.\nYour coach Sam can see this workout.'));
    const { body } = sent.at(-1) as (typeof sent)[number];
    expect(body).toMatchObject({ date: DAY, workout_name: 'Pull Up and Goblet Squat', workout_type: 'own workout', duration_minutes: 30 });
    expect(rows()).toEqual([['Pull Up', 2, [8, 7], [], ''], ['Goblet Squat', 2, [12, 12], [35, 35], '']]);
    expect(held).toHaveLength(1);
    await main();
    expect(words('train-own-0')).toMatch(/^Today, saved \d+:\d\d [ap]m\. 30 min, Pull Up, Goblet Squat$/);
    expect(words('train-day-4')).toBe('1, done');
  });

  it('what was not counted and a weight nobody knows are said in words, never sent as 0', async () => {
    await open();
    await tap('own-start');
    await pick('Goblet Squat');
    await tap('own-not-known');
    await tap('own-not-known');
    await tap('own-another');
    await pick('Plank');
    expect(says('own-question')).toBe('How long did you hold it?');
    await number('45');
    await main();
    await tap('own-not-known');
    await tap('own-finish');
    await main();
    await saved();
    await waitFor(() => expect(held).toHaveLength(1));
    expect(rows()).toEqual([['Goblet Squat', 1, [], [], 'Not counted'], ['Plank', 2, [], [], '45 seconds, not timed']]);
    expect(JSON.stringify(sent.at(-1)?.body)).not.toMatch(/\[0/);
    expect(screen.getByText('Add how many')).toBeTruthy();
  });

  it('comes back after the app was closed, on the page it stood on, and there is never a second beside it', async () => {
    await open();
    await tap('own-start');
    await pick('Pull Up');
    await number('8');
    await cleanup();
    await open();
    expect(screen.queryByTestId('own-start')).toBeNull();
    await tap('own-go-on');
    await screen.findByTestId('own-rest');
    expect(screen.getByTestId('own-n-0').props.accessibilityLabel).toBe('The first time, 8. Change');
    await goBack();
    expect(asked()[0]).toBe('This workout is still open');
    await choose('Throw this away');
    await screen.findByTestId('own-start');
    expect(sent).toEqual([]);
  });

  it('a name of her own, when the list has none', async () => {
    await open();
    await tap('own-start');
    await fireEvent.changeText(screen.getByTestId('own-search'), 'tire flip');
    await pick('Tire Flip');
    await number('6');
    await tap('own-finish');
    await main();
    await saved();
    await waitFor(() => expect(rows()).toEqual([['Tire Flip', 1, [6], [], '']]));
  });

  it('a run is asked its minutes and how far, never times, and each answer can be changed', async () => {
    await open();
    await tap('own-start');
    await pick('Sit Up');
    await number('20');
    await tap('own-another');
    await fireEvent.changeText(screen.getByTestId('own-search'), 'outdoor run');
    await pick('Outdoor Run');
    expect(says('own-question')).toBe('How many minutes?');
    expect(screen.queryByText(/How many in a row|times|I did not count/)).toBeNull();
    await type('28');
    expect(dark()).toBe('Next');
    await main();
    expect(says('own-question')).toBe('How far?');
    expect(screen.getByText('miles')).toBeTruthy();
    await number('3.1');
    expect(words('own-far-1')).toBe('How far. Change');
    await tap('own-finish');
    await main();
    await saved();
    await waitFor(() => expect(rows()).toEqual([['Sit Up', 1, [20], [], ''], ['Outdoor Run', 1, [], [], '3.1 miles, 28 min']]));
    await tap('own-long-1');
    await number('30');
    await waitFor(() => expect(rows()[1]).toEqual(['Outdoor Run', 1, [], [], '3.1 miles, 30 min']));
    // "Finish" with the minutes typed keeps them.
    await tap('own-add-exercise');
    await fireEvent.changeText(screen.getByTestId('own-search'), 'walk');
    await pick('Walk');
    await type('15');
    await tap('run-finish');
    await waitFor(() => expect(rows()[2]).toEqual(['Walk', 1, [], [], '15 min']));
  });

  it('a run nobody measured: how far is not known, and nothing is made up; kilometers by her own setting', async () => {
    units = 'metric';
    await open();
    await tap('own-start');
    await fireEvent.changeText(screen.getByTestId('own-search'), 'walk');
    await pick('Walk');
    await number('40');
    expect(screen.getByText('km')).toBeTruthy();
    await tap('own-not-known');
    await tap('own-finish');
    expect(dark()).toBe('40 min');
    await main();
    await saved();
    await waitFor(() => expect(rows()).toEqual([['Walk', 1, [], [], '40 min']]));
    knows = true;
    await tap('own-add-far-0');
    await number('3.5');
    await waitFor(() => expect(sent.at(-1)?.body.exercises[0]).toMatchObject({ duration_seconds: 2400, distance_meters: 3500, notes: '3.5 km, 40 min' }));
  });
});

it('a run with neither number known can still be given its minutes', async () => {
  await open();
  await tap('own-start');
  await fireEvent.changeText(screen.getByTestId('own-search'), 'walk');
  await pick('Walk');
  await tap('own-not-known');
  await tap('own-not-known');
  expect([screen.getByText('Add how long'), screen.getByText('Add how far')]).toHaveLength(2);
  await tap('own-add-long-0');
  await number('40');
  expect(words('own-long-0')).toBe('How long. Change');
});

it("the phone's Back belongs to the page in front: to the coach's message, not to the workout behind it", async () => {
  await open();
  await tap('own-start');
  await pick('Pull Up');
  await number('8');
  await act(async () => { nav.navigate('Chat'); });
  await goBack();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(nav.getCurrentRoute()?.name).not.toBe('Chat');
  await goBack();
  expect(asked()[0]).toBe('This workout is still open');
});

it('corrected twice while the save waits for its answer: the phone has the newest at once, the server after it, once', async () => {
  await open();
  await tap('own-start');
  await pick('Pull Up');
  await number('12');
  await tap('own-finish');
  let answer = (): void => undefined;
  slow = new Promise((done) => { answer = done; });
  await main();
  await saved();
  for (const n of ['11', '10']) { await tap('own-n-0'); await number(n); await letAnswer(); }
  expect((await listUnsentWorkouts(MAYA)).map(({ body }) => (body as Body).exercises[0].reps_per_set)).toEqual([[10]]);
  slow = null;
  await act(async () => { answer(); });
  await waitFor(() => expect(held.map(({ exercises }) => exercises[0].reps_per_set)).toEqual([[10]]));
  await waitFor(() => expect(says('own-note')).toMatch(/can see this workout/));
  expect(await listUnsentWorkouts(MAYA)).toEqual([]);
});

it('the run log waits: Train has no door to it', async () => {
  await open();
  expect(screen.queryByText(/log a run/i)).toBeNull();
  expect(screen.queryByTestId('train-log-run')).toBeNull();
  const navigator = readFileSync(join(__dirname, '../../../../navigation/ClientNavigator.tsx'), 'utf8');
  expect(navigator).toContain('name="OwnWorkout"');
  expect(navigator).not.toContain('RunLog');
});

describe('written down afterwards', () => {
  it('asks for the day, has no rest and no clock, and the length may stay empty', async () => {
    await open();
    await tap('own-write');
    expect(screen.getByText('What did you do?')).toBeTruthy();
    await tap('own-day');
    await tap('own-day-2026-12-31');
    await pick('Push Up');
    expect(screen.queryByTestId('own-clock')).toBeNull();
    await number('15');
    expect(screen.queryByTestId('own-time')).toBeNull();
    expect(screen.queryByText('Rest as long as you like')).toBeNull();
    await tap('own-finish');
    expect(dark()).toBeUndefined();
    await tap('own-not-known');
    await saved();
    await waitFor(() => expect(sent.at(-1)?.body).toMatchObject({ date: '2026-12-31' }));
    expect(sent.at(-1)?.body).not.toHaveProperty('duration_minutes');
    expect(screen.getByText('Add how long you trained')).toBeTruthy();
  });

  it('only how long', async () => {
    await open();
    await tap('own-write');
    await tap('own-only-time');
    await number('40');
    await saved();
    await waitFor(() => expect(sent.at(-1)?.body).toMatchObject({ workout_name: 'Own workout', duration_minutes: 40, exercises: [] }));
  });
});

it('without a signal it is kept and says so, stands on Train, and goes out once when the signal is back', async () => {
  await open();
  signal = false;
  await theWorkout();
  await tap('own-finish');
  await main();
  await saved();
  await waitFor(() => expect(says('own-note')).toBe('Tap a number or the day to change it.\nKept on this phone. Sam can see it as soon as there is a signal.'));
  await main();
  expect(words('train-own-0')).toMatch(/^Today\. \d+ min, Pull Up, Goblet Squat, Plank$/);
  signal = true;
  await act(async () => { await triggerSync(); });
  expect(held).toHaveLength(1);
  await waitFor(() => expect(screen.getAllByTestId(/^train-own-\d/)).toHaveLength(1));
});

it('without a coach no line names one; with a workout of the coach it is one quiet row under it', async () => {
  coached = false;
  await open();
  await theWorkout();
  await tap('own-finish');
  await main();
  await saved();
  await waitFor(() => expect(held).toHaveLength(1));
  await letAnswer();
  expect(says('own-note')).toBe('Tap a number or the day to change it.');
  await cleanup();
  coached = true;
  planned = true;
  await open();
  await screen.findByTestId('train-start');
  const order = screen.getAllByTestId(/^(train-start|own-start|own-write)$/).map((one) => one.props.testID);
  expect(order).toEqual(['train-start', 'own-start', 'own-write']);
  expect(words('train-day-4')).toBe('1, Today');
});

describe('a saved one', () => {
  const done = async () => { await open(); await theWorkout(); await tap('own-finish'); await main(); await saved(); await waitFor(() => expect(held).toHaveLength(1)); await letAnswer(); };

  it('can be corrected, moved to another day, given another length and one more exercise: always the same one', async () => {
    await done();
    await tap('own-n-1');
    expect(dark()).toBe('Done');
    expect(screen.getByTestId('line-button').props.accessibilityState).toMatchObject({ disabled: true });
    await number('9');
    await waitFor(() => expect(rows()[0]).toEqual(['Pull Up', 2, [8, 9], [], '']));
    await tap('own-lb-2');
    await number('40');
    await waitFor(() => expect(rows()[1]).toEqual(['Goblet Squat', 1, [12], [40], '']));
    await tap('own-minutes');
    await number('50');
    await waitFor(() => expect(sent.at(-1)?.body.duration_minutes).toBe(50));
    await tap('own-day');
    await tap('own-day-2026-12-30');
    await waitFor(() => expect(sent.at(-1)?.body.date).toBe('2026-12-30'));
    await tap('own-add-exercise');
    await pick('Push Up');
    await number('10');
    await tap('own-finish');
    await saved();
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(held).toHaveLength(1);
    expect(sent.slice(1).every(({ to }) => to === 'PUT /workouts/w-1' || to === 'POST /workouts')).toBe(true);
    await tap('own-n-0');
    await tap('own-remove');
    await waitFor(() => expect(rows()[0]).toEqual(['Pull Up', 1, [9], [], '']));
  });

  it('is read again from the server as it was, and deleted whole', async () => {
    await done();
    await cleanup();
    queryClient.clear();
    await open();
    await tap('train-own-0');
    await saved();
    expect(screen.getByTestId('own-n-3').props.accessibilityLabel).toBe('The first time, 45. Change');
    expect(dark()).toBe('Do this again');
    await tap('own-delete');
    expect(asked().slice(0, 2)).toEqual(['Delete this workout?', 'It will be removed from your history and from what your coach sees.']);
    await choose('Delete');
    await screen.findByTestId('own-start');
    expect(deleted).toEqual(['/workouts/w-1']);
    await waitFor(() => expect(screen.queryByTestId('train-own-0')).toBeNull());
  });

  it('"Do this again" begins at once with its first exercise and leads through the day to the last, then to the end', async () => {
    await done();
    await main();
    await tap('train-own-0');
    await saved();
    expect(dark()).toBe('Do this again');
    await main();
    expect(says('own-name')).toBe('Pull Up');
    expect(dark()).toBe('8 times, as last time');
    await main();
    expect(dark()).toBe('Pull Up again');
    await main();
    expect(dark()).toBe('7 times, as last time');
    await main();
    expect(dark()).toBe('Goblet Squat');
    expect(screen.getByTestId('own-another')).toBeTruthy();
    await main();
    expect(dark()).toBe('35 lb, as last time');
    await main();
    await main();
    expect(dark()).toBe('Plank');
    await main();
    expect(dark()).toBe('45 sec, as last time');
    await main();
    expect(dark()).toBe('Finish workout');
    await main();
    await main();
    await saved();
    await waitFor(() => expect(held).toHaveLength(2));
    expect(rows().map(([x]) => x)).toEqual(['Pull Up', 'Goblet Squat', 'Plank']);
  });
});
