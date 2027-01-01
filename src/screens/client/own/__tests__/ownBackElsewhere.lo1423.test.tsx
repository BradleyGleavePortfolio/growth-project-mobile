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
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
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
          <Stack.Screen name="OwnWorkout" component={OwnWorkoutScreen} />
        </Stack.Navigator>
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


const Tabs = createBottomTabNavigator();
const Train = () => <Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="WorkoutMain" component={WorkoutScreen} /><Stack.Screen name="OwnWorkout" component={OwnWorkoutScreen} /></Stack.Navigator>;
it("LO: a coach's message opened in the middle: the phone's back belongs to the chat, not to the hidden workout", async () => {
  network();
  await setUserCache({ id: MAYA, email: 'maya@example.com', role: 'student', name: 'Maya Lopez', coach_id: 'coach-1' } as never);
  authEvents.emit('login');
  const nav = createNavigationContainerRef();
  await render(<QueryClientProvider client={queryClient}><NavigationContainer ref={nav}><Tabs.Navigator screenOptions={{ headerShown: false }}>
    <Tabs.Screen name="WorkoutTab" component={Train} /><Tabs.Screen name="Chat" component={() => null} /></Tabs.Navigator></NavigationContainer></QueryClientProvider>);
  await screen.findByTestId(/^own-(start|go-on)$/);
  await allAnswered(queryClient);
  await tap('own-start'); await pick('Pull Up'); await number('8');
  await act(async () => { (nav as any).navigate('Chat'); });
  expect(nav.getCurrentRoute()?.name).toBe('Chat');
  await goBack();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(nav.getCurrentRoute()?.name).not.toBe('Chat');
});
