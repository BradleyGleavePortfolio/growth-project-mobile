/**
 * RUN-LOG-M: a client logs a run from Train and reads it there again. The real Train, questions, queue with its SQL, kept
 * answers and request code in a real stack; the network is the stand-in: a server as it is today, which answers 400 to a
 * field it does not know, and keeps one workout for one key.
 */
import React from 'react';
import { Alert, BackHandler, type AlertButton } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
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

import ActiveWorkoutScreen from '../../ActiveWorkoutScreen';
import WorkoutScreen from '../../WorkoutScreen';
import RunLogScreen from '../RunLogScreen';
import { setUserCache } from '../../../../lib/userCache';
import { triggerSync } from '../../../../offline';
import { __resetDatabaseForTests } from '../../../../offline/database';
import api from '../../../../services/api';
import { queryClient } from '../../../../services/queryClient';
import { answerWith } from '../../../../services/__fixtures__/phoneNetwork';
import { allAnswered } from '../../../../testSupport/answers';
import { authEvents } from '../../../../utils/authEvents';

jest.setTimeout(30_000);
const MAYA = 'client-run-log';
const DAY = '2027-01-01';
const at = (h: number, m: number) => new Date(2027, 0, 1, h, m).getTime();
type Body = { workout_name: string; exercises: Array<Record<string, unknown>> } & Record<string, unknown>;

/** What the server holds, newest first; what was sent to it; whether there is a signal, whether it knows #1541. */
let held: Body[];
let sent: Array<{ to: string; key?: string; body: Body }>;
let [signal, knows, coached, units] = [true, false, true, 'imperial'];
let back: Array<() => boolean>;
/** What is other about the coach's workout: open and of today, unless a case says so. */
let day: Partial<Record<keyof typeof plan, unknown>>;
/** No two cases press "Next" at one time: the button takes two taps within half a second for one. */
let [start, cases] = [0, 0];

const plan = {
  id: 'a', workout_plan_id: 'plan-a', client_id: MAYA, assigned_by_coach_id: 'coach-1', scheduled_for: DAY, completed_at: null, post_rpe: null, post_notes: null,
  snapshot_source: true, snapshot: { plan_name: 'Session A', plan_type: 'strength' }, workout_plan: { id: 'plan-a', name: 'Session A', type: 'strength', exercises: [] },
  exercises: [{ exercise_external_id: 'seed:push-001', order: 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null }],
};
const NEW = ['started_at', 'duration_seconds', 'distance_meters'];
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
    'GET /workouts/exercise-history': () => ({ data: { best: null, first: null, sessions: held.map((row) => ({ workout_id: row.id, coach_comments: row.comment ? [{ coach_name: 'Sam Rivera', body: row.comment }] : [] })) } }),
    'GET /assignments/me': () => ({ data: coached ? [{ ...plan, ...day }] : [] }),
    'GET /scheduling/my-coaches': { data: coached ? [{ coach_id: 'coach-1', name: 'Sam Rivera' }] : [] },
    'GET /users/me/preferences': { data: { units } },
    'GET /workouts': () => ({ data: held }),
  });
  const reads = api.defaults.adapter as AxiosAdapter;
  api.defaults.adapter = async (config) => {
    const [method, url] = [(config.method ?? 'get').toUpperCase(), config.url ?? ''];
    if (!signal) { answerWith({ [`${method} ${url.split('?')[0]}`]: null }); const dead = api.defaults.adapter as AxiosAdapter; network(); return dead(config); }
    if (method === 'GET' || !url.startsWith('/workouts')) return reads(config);
    const key = config.headers.get('Idempotency-Key') as string | undefined;
    sent.push({ to: `${method} ${url}`, key, body: JSON.parse(String(config.data)) });
    answerWith({ [`${method} ${url}`]: save(key, url.split('/')[2]) });
    const write = api.defaults.adapter as AxiosAdapter;
    network();
    return write(config);
  };
}

const Stack = createNativeStackNavigator();
async function open() {
  network();
  await setUserCache({ id: MAYA, email: 'maya@example.com', role: 'student', name: 'Maya Lopez', ...(coached ? { coach_id: 'coach-1' } : {}) } as never);
  authEvents.emit('login');
  await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="WorkoutMain" component={WorkoutScreen} />
          <Stack.Screen name="RunLog" component={RunLogScreen} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen as never} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await screen.findByTestId('train-log-run');
  await allAnswered(queryClient);
}
const tap = async (testID: string) => { await fireEvent.press(await screen.findByTestId(testID)); };
const type = async (text: string) => { await fireEvent.changeText(screen.getByTestId('run-number'), text); };
const next = async () => { jest.setSystemTime(Date.now() + 1000); await tap('line-button'); };
const question = () => screen.getByTestId('run-question').props.children as string;
const says = (testID: string) => screen.getByTestId(testID).props.children as string;
const goBack = () => act(async () => { [...back].reverse().some((one) => one()); });
const asked = () => (Alert.alert as jest.Mock).mock.calls.at(-1) as [string, string, AlertButton[]];
const sentence = () => screen.queryAllByTestId(/^run-said-/).map((part) => String(part.props.accessibilityLabel).replace('Change ', '')).join(', ');
/** Train, and the way to the question "When?". */
const begin = async (kind = 'Outdoor Run') => { await tap('train-log-run'); await tap(`run-kind-${kind}`); };
/** The run of the drawing: 6:30 pm, 28 min, 3.1 miles, just right. */
async function theRun() {
  await begin();
  await tap('run-answer-earlier');
  await type('28');
  await next();
  await tap('run-hour-6:30 pm');
  await type('3.1');
  await next();
  await tap('run-answer-6');
  await screen.findByTestId('run-saved');
}

const REAL: never[] = ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] as never[];
beforeEach(async () => {
  [held, sent, back, signal, knows, coached, units] = [[], [], [], true, false, true, 'imperial'];
  day = {};
  cases += 1;
  start = at(21, 12) + cases * 4000;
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

describe('a run that is over', () => {
  it('three plain answers to "When?"; earlier today asks how long first, and offers only what can be true', async () => {
    await open();
    await begin();
    expect(question()).toBe('When?');
    expect(screen.getAllByTestId(/^run-answer-/).map((one) => one.props.accessibilityLabel)).toEqual(['I am starting now', 'I just finished', 'Earlier']);
    await tap('run-answer-earlier');
    expect(question()).toBe('How long?');
    await type('28');
    await next();
    expect(question()).toBe('When did it begin?');
    // It is 9:12 pm: 28 min that began at 9:00 pm would not be over.
    expect(screen.getAllByTestId(/^run-hour-/).map((one) => one.props.accessibilityLabel)[0]).toBe('8:30 pm');
    expect(screen.getByTestId('run-another-day')).toBeTruthy();
  });

  it('is saved with the last answer, in plain words, and stands on Train beside the open workout', async () => {
    await open();
    await theRun();
    expect(screen.getByLabelText('Saved')).toBeTruthy();
    for (const words of ['3.1 miles', '28 min', '9:02 a mile', 'Today, 6:30 pm', 'Just right']) expect(screen.getByText(words)).toBeTruthy();
    await waitFor(() => expect(says('run-sent')).toBe('Sam can see this run.'));
    // Today's server: refused with the new fields, kept without them, once, under one key.
    expect(sent.map(({ to }) => to)).toEqual(['POST /workouts', 'POST /workouts']);
    expect(new Set(sent.map(({ key }) => key)).size).toBe(1);
    expect(held).toHaveLength(1);
    expect(held[0]).toMatchObject({
      date: DAY, workout_name: 'Outdoor run, 3.1 miles, 28 min', workout_type: 'cardio', duration_minutes: 28,
      exercises: [{ exercise_name: 'Outdoor Run', sets_completed: 1, reps_per_set: [], weight_per_set: [], rpe: 6, notes: '3.1 miles, 28 min, began 6:30 pm' }],
    });
    await next();
    const row = await screen.findByTestId('train-run-0');
    expect(row.props.accessibilityLabel).toBe('Outdoor run. 3.1 miles, 28 min');
    expect(screen.getByTestId('train-start')).toBeTruthy();
    // As drawn: under Start, in sight without a scroll, and over the list of exercises.
    const order = screen.getAllByTestId(/^(train-start|train-run-0|train-log-run|train-details)$/).map((one) => one.props.testID as string);
    expect(order).toEqual(['train-start', 'train-run-0', 'train-log-run', 'train-details']);
    expect(screen.getByText('3.1 miles in 28 min, 9:02 a mile')).toBeTruthy(); // in Recent workouts, and no sets
    expect(screen.queryByText('1 set')).toBeNull();
  });

  it.each([
    ['is done', { completed_at: new Date(2027, 0, 1, 18, 0).toISOString() }, 'train-done', ['train-see', 'train-run-0', 'train-log-run']],
    ['is for tomorrow', { scheduled_for: '2027-01-02' }, 'train-rest', ['train-next', 'train-run-0', 'train-log-run']],
  ])('stands after the day when the coach\'s workout %s', async (_, other, testID, rows) => {
    day = other;
    await open();
    await theRun();
    await next();
    await screen.findByTestId('train-run-0');
    expect(screen.getByTestId(testID)).toBeTruthy();
    expect(screen.getAllByTestId(/^train-(start|see|next|run-0|log-run)$/).map((one) => one.props.testID as string)).toEqual(rows);
  });

  it('the sentence on top grows, and its parts can be changed', async () => {
    await open();
    await begin();
    await tap('run-answer-done');
    expect(sentence()).toBe('Outdoor run, just now');
    await type('28');
    await next();
    expect(sentence()).toBe('Outdoor run, today 8:44 pm, 28 min');
    await tap('run-said-long');
    expect(screen.getByTestId('run-number').props.value).toBe('28');
    await type('27');
    await next();
    expect([question(), sentence()]).toEqual(['How far?', 'Outdoor run, today 8:45 pm, 27 min']);
    await tap('run-said-hour');
    await tap('run-hour-6:30 pm');
    expect(sentence()).toBe('Outdoor run, today 6:30 pm, 27 min');
    await type('31');
    expect(says('run-pace')).toBe('0:52 a mile');
    await goBack();
    expect(question()).toBe('When did it begin?');
  });

  it('"I do not know" is a full answer, the feeling can be skipped, and what is missing can be added later', async () => {
    await open();
    await begin('Walk');
    await tap('run-answer-done');
    await type('35');
    await next();
    await tap('run-unknown');
    await tap('run-skip');
    await screen.findByTestId('run-saved');
    await waitFor(() => expect(says('run-sent')).toBe('Sam can see this walk.'));
    expect(held).toMatchObject([{ workout_name: 'Walk, 35 min' }]);
    expect(held[0].exercises[0]).not.toHaveProperty('rpe');
    await tap('run-add-far');
    await type('2');
    await next();
    await screen.findByText('17:30 a mile');
    await waitFor(() => expect(held).toMatchObject([{ id: 'w-1', workout_name: 'Walk, 2 miles, 35 min' }]));
    expect(held).toHaveLength(1);
  });

  it('another day: its hours, or only the day', async () => {
    await open();
    await begin();
    await tap('run-answer-earlier');
    await type('28');
    await next();
    await tap('run-another-day');
    await tap('run-day-2026-12-30');
    expect(screen.getByText('Wed, Dec 30')).toBeTruthy();
    await goBack();
    await tap('run-day-2026-12-31');
    await tap('run-unknown');
    expect(sentence()).toBe('Outdoor run, yesterday, 28 min');
    await tap('run-finish');
    await screen.findByTestId('run-saved');
    await waitFor(() => expect(held).toMatchObject([{ date: '2026-12-31', exercises: [{ notes: '28 min' }] }]));
  });

  it('two quick taps on the last answer save one run', async () => {
    await open();
    await begin();
    await tap('run-answer-done');
    await type('28');
    await next();
    await tap('run-unknown');
    const last = screen.getByTestId('run-answer-6');
    await act(async () => { fireEvent.press(last); fireEvent.press(last); });
    await screen.findByTestId('run-saved');
    await waitFor(() => expect(held).toHaveLength(1));
    expect(new Set(sent.map(({ key }) => key)).size).toBe(1);
  });
});

describe('a run that starts now', () => {
  it('one tap after "Which one?" and the clock runs, by the time since the start, also after the app was closed', async () => {
    await open();
    await begin();
    await tap('run-answer-now');
    expect(says('run-clock-face')).toBe('0:00');
    expect(screen.getByText('Began 9:12 pm')).toBeTruthy();
    // The app is closed, and opened again 12 minutes and 48 seconds after the start.
    await cleanup();
    queryClient.clear();
    jest.setSystemTime(start + 768_000);
    await open();
    expect((await screen.findByTestId('train-run-clock')).props.accessibilityLabel).toBe('Outdoor run. Began 9:12 pm, the clock is running');
    await tap('train-run-clock');
    await waitFor(() => expect(says('run-clock-face')).toBe('12:48'));
  });

  it('Pause stands still, Go on goes on, Stop asks how far, and Back there lets the clock run on', async () => {
    await open();
    await begin();
    await tap('run-answer-now');
    jest.setSystemTime(start + 480_000);
    await tap('run-pause');
    expect([says('run-clock-face'), says('run-clock-began')]).toEqual(['8:00', 'Paused']);
    jest.setSystemTime(start + 1_080_000);
    await tap('run-pause');
    jest.setSystemTime(start + 2_280_000);
    await tap('run-stop');
    expect([question(), sentence()]).toEqual(['How far?', 'Outdoor run, today 9:12 pm, 28 min']);
    await goBack();
    jest.setSystemTime(start + 2_340_000);
    await waitFor(() => expect(says('run-clock-face')).toBe('29:00'));
    await tap('run-stop');
    await type('3.1');
    await next();
    await tap('run-answer-3');
    await waitFor(() => expect(held).toMatchObject([{ workout_name: 'Outdoor run, 3.1 miles, 29 min', exercises: [{ notes: '3.1 miles, 29 min, began 9:12 pm' }] }]));
  });

  it('leaving asks: the clock goes on by itself, or the run is thrown away', async () => {
    await open();
    await begin();
    await tap('run-answer-now');
    await goBack();
    expect(asked()[2].map(({ text }) => text)).toEqual(['Leave it running', 'Throw this away', 'Stay here']);
    await act(async () => { asked()[2][0].onPress?.(); });
    await tap('train-run-clock');
    await tap('line-cross');
    await act(async () => { asked()[2][1].onPress?.(); });
    await waitFor(() => expect(screen.queryByTestId('train-run-clock')).toBeNull());
    expect(held).toEqual([]);
  });
});

it('next time the last one stands first with its numbers, and its way is offered, never filled in', async () => {
  await open();
  await theRun();
  await waitFor(() => expect(held).toHaveLength(1));
  await next();
  await tap('train-log-run');
  expect(screen.getAllByTestId(/^run-kind-/)[0].props.accessibilityLabel).toBe('Outdoor run. Last time 3.1 miles, 28 min, Today');
  await tap('run-kind-Outdoor Run');
  await tap('run-answer-done');
  await type('27');
  await next();
  expect(screen.getByTestId('run-number').props.value).toBe('');
  expect(screen.getByTestId('run-as-last-time').props.accessibilityLabel).toBe('3.1 miles, as last time');
  await tap('run-as-last-time');
  expect(sentence()).toBe('Outdoor run, today 8:45 pm, 27 min, 3.1 miles');
});

it('without a signal it is kept and says so, stands on Train, and goes out once when the signal is back', async () => {
  await open();
  signal = false;
  await theRun();
  await waitFor(() => expect(says('run-sent')).toBe('Kept on this phone. Sam can see it as soon as there is a signal.'));
  await next();
  expect((await screen.findByTestId('train-run-0')).props.accessibilityLabel).toBe('Outdoor run. 3.1 miles, 28 min');
  signal = true;
  await act(async () => { await triggerSync(); });
  expect(held).toHaveLength(1);
  await waitFor(() => expect(screen.getAllByTestId(/^train-run-\d/)).toHaveLength(1));
});

it('without a coach no line names one', async () => {
  coached = false;
  await open();
  signal = false;
  await theRun();
  await waitFor(() => expect(says('run-sent')).toBe('Kept on this phone. It is sent as soon as there is a signal.'));
  signal = true;
  await act(async () => { await triggerSync(); });
  await next();
  await tap('train-run-0');
  await waitFor(() => expect(says('run-sent').trim()).toBe(''));
  expect(screen.queryByText(/coach|Sam/i)).toBeNull();
});

it('what was written to a run that was the whole workout is read on Train, and stays when an answer is changed', async () => {
  held = [{
    id: 'w-1', date: DAY, created_at: new Date(at(19, 0)).toISOString(), workout_name: 'Quick Workout', workout_type: 'strength', duration_minutes: 28, notes: '',
    exercises: [{ exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, reps_per_set: [], weight_per_set: [], rpe: 6, notes: '3.1 miles, 28 min. Left knee hurt from mile 2.' }],
  }];
  await open();
  expect(await screen.findByText('Note: Left knee hurt from mile 2.')).toBeTruthy();
  await tap('train-run-0');
  expect((await screen.findByTestId('run-words')).props.value).toBe('Left knee hurt from mile 2.');
  await tap('run-saved-felt');
  await tap('run-answer-9');
  await waitFor(() => expect(held).toMatchObject([{ id: 'w-1', notes: 'Left knee hurt from mile 2.', exercises: [{ rpe: 9, notes: '3.1 miles, 28 min' }] }]));
  expect((await screen.findByTestId('run-words')).props.value).toBe('Left knee hurt from mile 2.');
});

it('the new server gets the fields at once; kilometers by the setting; what the coach wrote back stands under the run', async () => {
  [knows, units] = [true, 'metric'];
  await open();
  await begin();
  await tap('run-answer-done');
  await type('28');
  await next();
  await type('5');
  expect(says('run-pace')).toBe('5:36 a km');
  await next();
  await tap('run-skip');
  await waitFor(() => expect(held).toMatchObject([{ started_at: new Date(start - 1_680_000).toISOString(), workout_name: 'Outdoor run, 5 km, 28 min', exercises: [{ duration_seconds: 1680, distance_meters: 5000 }] }]));
  expect(sent).toHaveLength(1);
  held[0].comment = 'Take Session A tomorrow.';
  queryClient.clear();
  await next();
  await waitFor(() => expect(screen.getByTestId('train-run-0').props.accessibilityLabel).toBe('Outdoor run. 5 km, 28 min. Sam: Take Session A tomorrow.'));
});

describe('what was typed on the page "Saved" stays', () => {
  const KNEE = 'My left knee hurt on the hill';
  const write = async (text: string) => { await fireEvent.changeText(screen.getByTestId('run-words'), text); };
  /** 28 min, just finished, and no more said: the page "Saved" from "How far?". */
  const finished = async () => {
    await open();
    await begin();
    await tap('run-answer-done');
    await type('28');
    await next();
    expect(question()).toBe('How far?');
    await tap('run-finish');
    await screen.findByTestId('run-saved');
  };

  it('own words stay when an underlined part is answered anew, and go with that answer', async () => {
    await open();
    await theRun();
    await waitFor(() => expect(held).toHaveLength(1));
    await write(KNEE);
    await tap('run-saved-felt');
    await tap('run-answer-9');
    await screen.findByTestId('run-saved');
    expect(screen.getByTestId('run-words').props.value).toBe(KNEE);
    await waitFor(() => expect(held).toMatchObject([{ notes: KNEE, exercises: [{ rpe: 9 }] }]));
  });

  it('own words stay when an underlined part is opened and left with Back, and Done sends them', async () => {
    await open();
    await theRun();
    await waitFor(() => expect(held).toHaveLength(1));
    await write(KNEE);
    await tap('run-saved-long');
    await goBack();
    await screen.findByTestId('run-saved');
    expect(screen.getByTestId('run-words').props.value).toBe(KNEE);
    await next();
    await waitFor(() => expect(held).toMatchObject([{ notes: KNEE }]));
  });

  it('a distance added after Finish is saved by its own Done, and no other question follows', async () => {
    await finished();
    await tap('run-add-far');
    await type('3.1');
    await next();
    expect(screen.queryByTestId('run-felt')).toBeNull();
    await screen.findByTestId('run-saved');
    expect(screen.getByText('3.1 miles')).toBeTruthy();
    await waitFor(() => expect(held).toMatchObject([{ workout_name: 'Outdoor run, 3.1 miles, 28 min' }]));
  });

  it('an hour changed after Finish does not ask "How far?" a second time', async () => {
    await finished();
    await tap('run-saved-hour');
    await tap('run-hour-6:30 pm');
    await screen.findByTestId('run-saved');
    expect(screen.getByText('Today, 6:30 pm')).toBeTruthy();
  });

  it('after Finish at "When did it begin?" a distance that is added does not ask for the hour again', async () => {
    await open();
    await begin();
    await tap('run-answer-earlier');
    await type('28');
    await next();
    await tap('run-finish');
    await tap('run-add-far');
    await type('3.1');
    await next();
    await screen.findByTestId('run-saved');
    await waitFor(() => expect(held).toMatchObject([{ workout_name: 'Outdoor run, 3.1 miles, 28 min' }]));
  });
});
