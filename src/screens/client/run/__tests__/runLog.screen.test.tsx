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

// The counting part has its own tests: here a run that moves by itself.
const mockLive: { now?: { engine: unknown } } = {};
jest.mock('../../../../utils/run/live/useLiveRun', () => {
  const actual = jest.requireActual('../../../../utils/run/live/useLiveRun');
  return { ...actual, useLiveRun: (userId: string) => actual.useLiveRun(userId, mockLive.now?.engine) };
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
import { standInRun } from '../../../../testSupport/standInRun';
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
let live: ReturnType<typeof standInRun>;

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
  live = standInRun();
  mockLive.now = live;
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
  it('two plain answers to "When?"; earlier today asks how long first, and offers only what can be true', async () => {
    await open();
    await begin();
    expect(question()).toBe('When?');
    expect(screen.getAllByTestId(/^run-answer-/).map((one) => one.props.accessibilityLabel)).toEqual(['I just finished', 'Earlier']);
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

describe('a run that starts now', () => {
  const after = async (seconds: number) => { jest.setSystemTime(Date.now() + seconds * 1000); await act(async () => { live.tell(); }); };
  const words = (testID: string) => {
    const read = (node: unknown): string => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(read).join('') : node && typeof node === 'object' ? read((node as { children?: unknown }).children ?? '') : '');
    return read(screen.getByTestId(testID).children.map((one) => (typeof one === 'string' ? one : one.toJSON?.() ?? '')));
  };
  const unitOf = () => screen.getByTestId('run-unit', { includeHiddenElements: true }).props.children as string;
  const go = async (kind = 'Outdoor Run') => { await tap('train-start-run'); await tap(`run-kind-${kind}`); };

  it('says why before the phone asks, looks for the first point in words and never 0.00, then counts; Stop, one answer, saved', async () => {
    await open();
    await go();
    expect(says('run-why-words')).toBe('To count your miles, TGP needs to know where you are while you\u00a0run.');
    expect(screen.getByText('TGP uses your location until you tap Stop, also with the screen off.')).toBeTruthy();
    expect(screen.getByText('The way you take is not kept. Your coach Sam sees how far and how long, never where.')).toBeTruthy();
    // One button and no other way out on the page, as Apple asks for before the phone's own question.
    expect(screen.getAllByRole('button').map((one) => one.props.accessibilityLabel)).toEqual(['Next']);
    await next();
    expect([says('run-finding'), says('run-clock-face'), words('run-say')]).toEqual(['Finding you', '0:00', 'Your miles start in a moment.']);
    await after(768);
    expect([says('run-far'), unitOf(), says('run-clock-face')]).toEqual(['1.38', 'miles', '12:48']);
    expect(words('run-say')).toBe('9:15 a mile so far');
    await tap('run-stop');
    expect([question(), sentence()]).toEqual(['How did it feel?', '']);
    expect(screen.getByText('1.38 miles')).toBeTruthy();
    await tap('run-answer-6');
    await screen.findByTestId('run-saved');
    await waitFor(() => expect(held).toMatchObject([{ workout_name: 'Outdoor run, 1.38 miles, 13 min', exercises: [{ rpe: 6 }] }]));
    expect(says('run-correct')).toBe('Tap a number to correct it.');
    // Nothing is left of the run but what was saved, and no place is in it.
    expect(live.engine.get()).toBeNull();
    expect(JSON.stringify(sent)).not.toMatch(/latitude|longitude|coords/i);
  });

  it('Stop by mistake: Go on joins a short while and tells a longer one; a pause stays a pause', async () => {
    live.world.phone = 'yes';
    await open();
    await go();
    await after(780);
    await tap('run-stop');
    await after(60);
    expect(screen.getByText('Not done? Go on')).toBeTruthy();
    await tap('run-go-on');
    expect([says('run-clock-face'), words('run-say')]).toEqual(['14:00', 'You are back. The clock went on.']);
    await after(30);
    expect(words('run-say')).toMatch(/ a mile so far$/);
    await tap('run-stop');
    await after(300);
    await tap('run-go-on');
    await after(30);
    expect([says('run-clock-face'), words('run-say')]).toEqual(['20:00', 'Not measured for 5 min. Those miles are missing.']);
    await tap('run-pause');
    expect(words('run-say')).toBe('Paused. Nothing is counted.');
    await after(60);
    await tap('run-stop');
    await tap('run-go-on');
    expect([says('run-clock-face'), words('run-say')]).toEqual(['20:00', 'Paused. Nothing is counted.']);
  });

  it('two hours after Stop the phone\'s own Back leaves the page; on Train the run stands with its 28 minutes, and a tap leads back to its question', async () => {
    const { createLiveRun } = jest.requireActual('../../../../utils/run/live/engine');
    const { straight, T0 } = jest.requireActual('../../../../utils/run/live/__fixtures__/ways');
    let hand: (points: unknown[]) => Promise<void> = async () => undefined;
    let on = false;
    const engine = createLiveRun({
      listen: (take: typeof hand) => { hand = take; }, look: async () => 'yes', ask: async () => 'yes', openSettings: async () => undefined,
      begin: async () => (on = true), end: async () => { on = false; }, isOn: async () => on,
    });
    mockLive.now = { engine };
    await open();
    await go();
    await screen.findByTestId('run-finding');
    const began = Date.now();
    jest.setSystemTime(began + 1_680_000);
    await act(async () => { await hand(straight(1680, 2.8).map((p: { at: number }) => ({ ...p, at: p.at - T0 + began }))); });
    await tap('run-stop');
    expect(engine.get()).toMatchObject({ state: 'stopped', seconds: 1680 });
    jest.setSystemTime(began + 1_680_000 + 7_200_000);
    await goBack();
    expect(engine.get()).toMatchObject({ state: 'stopped', seconds: 1680 });
    expect((await screen.findByTestId('train-run-clock')).props.accessibilityLabel).toMatch(/^Outdoor run\. 2\.9\d miles, 28:00, not saved yet$/);
    await tap('train-run-clock');
    expect([question(), on]).toEqual(['How did it feel?', false]);
  });

  it('half an hour in one place: it stands paused by itself and says why', async () => {
    live.world.phone = 'yes';
    await open();
    await go();
    await after(600);
    await act(async () => { live.rest(); });
    expect(words('run-say')).toBe('Paused. You stayed in one place for 30 min. The time since then is not counted.');
    await tap('run-pause');
    expect(words('run-say')).toBe('9:20 a mile so far');
  });

  it('no signal: the miles stand still; the gap is told, says no pace, and goes when the miles are corrected', async () => {
    live.world.phone = 'yes';
    await open();
    await go();
    await after(600);
    live.world.lost = true;
    await after(240);
    expect(words('run-say')).toBe('No signal. Your miles stand still. The clock goes on.');
    live.world.lost = false;
    await after(0);
    expect(words('run-say')).toBe('No signal for 4 min. Those miles are missing.');
    await tap('run-stop');
    await tap('run-skip');
    await screen.findByTestId('run-saved');
    expect(says('run-correct')).toMatch(/^The miles of 4 min are missing\. Tap 1\.07 miles to correct it\.$/);
    expect(screen.queryByText(/a mile$/)).toBeNull();
    await waitFor(() => expect(held).toMatchObject([{ exercises: [{ notes: expect.stringMatching(/^1\.07 miles, 14 min, began 9:1\d pm, 4 min not measured$/) }] }]));
    await tap('run-saved-far');
    await type('1.5');
    await next();
    await waitFor(() => expect(held).toMatchObject([{ exercises: [{ notes: expect.stringMatching(/^1\.5 miles, 14 min, began 9:1\d pm$/) }] }]));
    expect(screen.getByText('9:20 a mile')).toBeTruthy();
  });

  it('after a no the clock runs alone and how far is asked at the end; "Turn it on" counts from then on', async () => {
    live.world.answer = 'no';
    await open();
    await go();
    await next();
    await after(768);
    expect(says('run-clock-face')).toBe('12:48');
    expect(screen.queryByTestId('run-far')).toBeNull();
    expect(words('run-say')).toContain('Your location is not allowed, so only the clock runs. You can tell how far at the end.');
    await tap('run-stop');
    expect(question()).toBe('How far?');
    await tap('run-go-on');
    live.world.answer = 'yes';
    await tap('run-turn-on');
    await after(300);
    expect(screen.getByTestId('run-far')).toBeTruthy();
  });

  it('a treadmill asks for no place, and its own number at the end', async () => {
    await open();
    await go('Treadmill Run');
    expect(screen.queryByTestId('run-why')).toBeNull();
    await after(1680);
    expect([says('run-clock-face'), words('run-say')]).toEqual(['28:00', 'The treadmill shows how far. You can tell it at the end.']);
    await tap('run-stop');
    expect(question()).toBe('How far does the treadmill say?');
    await type('3.1');
    await next();
    await tap('run-answer-3');
    await waitFor(() => expect(held).toMatchObject([{ workout_name: 'Treadmill, 3.1 miles, 28 min' }]));
  });

  it('the kind and the unit can be changed while it goes on, and nothing starts anew', async () => {
    live.world.phone = 'yes';
    await open();
    await go();
    await after(561);
    expect(says('run-far')).toBe('1.00');
    expect(unitOf()).toBe('mile');
    await tap('run-change-kind');
    expect(screen.getByText('The clock goes on.')).toBeTruthy();
    await tap('run-units-metric');
    await tap('run-kind-Walk');
    await waitFor(() => expect([says('run-far'), unitOf()]).toEqual(['1.60', 'km']));
    expect(screen.getByLabelText('Change Walk')).toBeTruthy();
    expect(says('run-clock-face')).toBe('9:21');
  });

  it('leaving asks: it goes on by itself with its numbers on Train, or is thrown away', async () => {
    live.world.phone = 'yes';
    await open();
    await go();
    await after(768);
    await goBack();
    expect(asked()[2].map(({ text }) => text)).toEqual(['Leave it running', 'Throw this away', 'Stay here']);
    await act(async () => { asked()[2][0].onPress?.(); });
    expect((await screen.findByTestId('train-run-clock')).props.accessibilityLabel).toBe('Outdoor run. 1.38 miles, 12:48');
    expect(screen.queryByTestId('train-start-run')).toBeNull();
    await tap('train-run-clock');
    await tap('line-cross');
    await act(async () => { asked()[2][1].onPress?.(); });
    await screen.findByTestId('train-start-run');
    expect(held).toEqual([]);
  });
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
