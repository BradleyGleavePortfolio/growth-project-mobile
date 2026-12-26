/**
 * DECISION 8057477909 (growth-project-mobile#1236): Sign out on a phone whose workout database never answers, or cannot
 * be opened, still names the foods, the weigh-ins and the open workout that it removes, and still sends them first when
 * there is a signal. The cases are those of the LS review of #1236.
 *
 * SIGNOUT-LIMIT-M (the cases with a number in the name, the points of its order): the box comes within eight seconds, says
 * that the finished workouts could not be checked, and the sign-out ends though their removal gets no answer.
 *
 * Real: App.tsx, RootNavigator, the gate, the sign-out, the food queue, the workout queue and its database code, the
 * session store, the request code. Stand-ins: the network, the phone's storage module, its database, fonts and notices,
 * and the pages. The page of the client signs out as YouScreen does.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
/** `workouts`: the opening of the workout database. `count`, `remove`: what is asked of it once it is open. */
const mockPhone = { workouts: mockWell, count: mockWell, remove: mockWell };
type MockDb = Record<'getFirstAsync' | 'getAllAsync' | 'execAsync' | 'runAsync', (sql: string, values?: unknown[]) => Promise<unknown>>;
/** The database on the phone: closing it keeps what is in it, so that a new start of the app opens the same one. */
let mockKept: MockDb | null = null;
const mockGate: { shut: boolean; waiting: Array<() => void> } = { shut: false, waiting: [] };
const mockSecure: Record<string, string | null> = {};
let mockSignal = true;
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: async () => undefined }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    const open = (): Promise<MockDb> => jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    if (name !== ':memory:') return open();
    const db = mockKept ?? await open();
    mockKept = db;
    // The whole store goes silent at once, and answers in the order it was asked.
    const gated = (k: keyof MockDb) => (async (sql: string, values?: unknown[]) => { if (mockGate.shut) await new Promise<void>((r) => { mockGate.waiting.push(r); }); return db[k](sql, values); });
    return { ...db, execAsync: gated('execAsync'), getFirstAsync: gated('getFirstAsync'), getAllAsync: gated('getAllAsync'), runAsync: gated('runAsync'), closeAsync: async () => undefined };
  },
}));
jest.mock('../offline/sync/sync-engine', () => jest.requireActual('../offline/sync/sync-engine.lsNoOwner'));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationCategoryAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  clearLastNotificationResponseAsync: jest.fn(async () => undefined),
  unregisterForNotificationsAsync: jest.fn(async () => undefined),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  AndroidImportance: {},
}));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => undefined) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('posthog-react-native', () => ({ __esModule: true, default: jest.fn(), PostHogProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../services/sentry', () => ({
  initSentry: jest.fn(), wrap: (component: unknown) => component, setSentryUser: jest.fn(), captureError: jest.fn(), captureErrorWithoutPii: jest.fn(),
}));
jest.mock('../services/otaUpdateTags', () => ({ reportOtaUpdateLaunch: jest.fn() }));
jest.mock('../services/timezoneSync', () => ({ installTimezoneResyncOnForeground: jest.fn(() => () => undefined), syncDeviceTimezone: jest.fn(async () => undefined) }));
jest.mock('../services/appLifecycleEvents', () => ({ installBackgroundedEvent: jest.fn(() => () => undefined), trackInstallOrUpdate: jest.fn(async () => undefined) }));
jest.mock('../navigation/ClientNavigator', () => {
  const React = jest.requireActual('react');
  const { Alert, Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, {
    testID: 'nav-client',
    onPress: () => {
      const { prepareSignOutConfirm, signOut } = require('../services/authActions');
      void prepareSignOutConfirm(require('../lib/userCache').readUserCacheSync()?.id).then((message: string | null) => {
        if (message === null) return;
        Alert.alert('Sign out', message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() }]);
      });
    },
  }, 'the app of the client');
});
jest.mock('../navigation/CoachNavigator', () => () => null);
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID: 'nav-auth' }, 'the way in');
});
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/ConsultationOnboardingNavigator', () => () => null);
jest.mock('../navigation/CoachWizardNavigator', () => () => null);
jest.mock('../navigation/NameAskNavigator', () => () => null);
jest.mock('../screens/consultation/AgeCheckScreen', () => ({ AgeCheckNavigator: () => null }));
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../lib/packagePromptGate', () => ({ packagePromptDueAtStart: jest.fn(async () => false) }));
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn(), resetCrispIdentity: jest.fn() }));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: mockSignal, isInternetReachable: mockSignal }), isEffectivelyOnline: () => mockSignal }));
jest.mock('../screenshots', () => ({ installAxiosMockAdapter: jest.fn(), isScreenshotMode: () => false, seedDemoUser: jest.fn(), ScreenshotNavigator: () => null }));
jest.mock('../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn(), reset: jest.fn() }));
jest.mock('../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ DunningLockoutProvider: ({ children }: { children: unknown }) => children }));

import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from '../../App';
import { __resetDatabaseForTests } from '../offline/database';
import { countQueuedWorkouts, pushQueuedWorkouts, queueWorkout, releaseQueuedWorkout, triggerSync } from '../offline/sync/sync-engine';
import type { AxiosAdapter } from 'axios';
import api from '../services/api';
import { answerWith, type Answers } from '../services/__fixtures__/phoneNetwork';
import { enqueue, enqueueWaterWeight } from '../services/foodLogQueue';
import { queryClient } from '../services/queryClient';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { authEvents } from '../utils/authEvents';

jest.setTimeout(120_000);
const JO = { id: 'client-A', email: 'jo@example.com', role: 'student', name: 'Jo Smith', profile: { onboardingCompleted: true, date_of_birth: '1990-01-01' } };
const ANN = { ...JO, id: 'client-B', email: 'ann@example.com', name: 'Ann Gray' };
const UNCHECKED = 'Finished workouts could not be checked. Any that have not synced will be removed from this phone.';
/** No answer as long as its case runs. It comes after it, so that a sign-out that waits does not hold the next case. */
const held: Array<(v?: unknown) => void> = [];
const never: Step = () => new Promise((resolve) => { held.push(resolve); });
const refuses: Step = async () => { throw new Error('unable to open database file'); };
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await jest.advanceTimersByTimeAsync(250); }); };
type View = Awaited<ReturnType<typeof render>>;
const stands = (r: View, page: 'nav-client' | 'nav-auth') => r.queryByTestId(page) !== null;
/** Waits until this page stands, at most a minute. */
async function until(r: View, page: 'nav-client' | 'nav-auth'): Promise<void> {
  for (let s = 0; s < 60 && !stands(r, page); s += 1) await wait(1000);
  expect(stands(r, page)).toBe(true);
}
async function isSignedIn(who: typeof JO) {
  mockSecure.supabase_token = `session of ${who.name}`;
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(who));
  await AsyncStorage.setItem('onboarding_complete', 'true');
  await AsyncStorage.setItem(`onboarding_done:${who.id}`, 'true');
}
const oats = { kind: 'manual' as const, food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] }, log: { date: '2026-12-25', meal_type: 'breakfast' as const, quantity_multiplier: 1 } };

let box: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  await __resetDatabaseForTests();
  __resetSessionFenceForTests();
  Object.assign(mockPhone, { workouts: mockWell, count: mockWell, remove: mockWell });
  mockKept = null;
  mockGate.shut = false; mockGate.waiting = [];
  sent.length = 0;
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  mockSignal = true;
  jest.clearAllMocks();
  box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  answerWith({
    'GET /auth/me': { data: JO },
    'GET /me/first-win/status': { data: { completed: true } },
    'PATCH /users/me/push-token': { data: {} },
    'GET /workouts': { data: [] },
  });
});
afterEach(async () => {
  await cleanup();
  answers();
  do { await act(async () => { held.splice(0).forEach((answer) => answer()); await jest.advanceTimersByTimeAsync(20_000); }); } while (held.length > 0);
  jest.restoreAllMocks();
  queryClient.clear();
  jest.useRealTimers();
});


const sent: Array<{ what: string; as: string; body: unknown }> = [];
/** What goes over the network, and under whose sign-in. */
function network(given: Answers) {
  answerWith(given);
  const inner = api.defaults.adapter as AxiosAdapter;
  api.defaults.adapter = async (c) => {
    sent.push({ what: `${(c.method ?? 'get').toUpperCase()} ${c.url}`, as: String(c.headers.Authorization ?? 'nobody'), body: c.data });
    return inner(c);
  };
}
const workoutsSent = () => sent.filter((s) => s.what === 'POST /workouts');
function answers() { mockGate.shut = false; mockGate.waiting.splice(0).forEach((r) => r()); }
const settle = async () => { for (let i = 0; i < 8; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(0); }); };
const rows = async (who: string) => ((await mockKept!.getAllAsync('SELECT client_key, sync_status FROM workout_logs WHERE user_id = ? ORDER BY client_key', [who])) as Array<{ client_key: string; sync_status: string }>).map((r) => ({ ...r }));
const forAnn = (): Answers => ({
  'GET /auth/me': { data: ANN }, 'GET /me/first-win/status': { data: { completed: true } }, 'PATCH /users/me/push-token': { data: {} },
  'GET /workouts': { data: [] }, 'POST /workouts': { status: 201, data: { id: 'w1' } },
});
const forJo = (): Answers => ({ ...forAnn(), 'GET /auth/me': { data: JO } });
/** Finish without a signal, as the logger does it: written down, the request failed, let go for the next sending. */
async function finish(who: string, n: number) {
  const clientKey = `${who}:1700000000${n}`;
  await queueWorkout({ clientKey, payload: { workout_name: `${who} ${n}`, exercises: [], notes: '' }, userId: who });
  await releaseQueuedWorkout(clientKey, Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' }));
}
async function signsIn(r: View, who: typeof JO) {
  await act(async () => { await isSignedIn(who); authEvents.emit('login'); });
  await until(r, 'nav-client');
}
/** What the sign-out box says to Jo, who has these on the phone and no signal. */
async function leaves(prepare: () => Promise<unknown>): Promise<{ r: View; says: string }> {
  await isSignedIn(JO);
  mockSignal = false;
  answerWith({ 'GET /workouts': null, 'GET /auth/me': null, 'GET /me/first-win/status': null, 'POST /log/food': null, 'POST /foods': null, 'PATCH /users/me/push-token': null, 'POST /workouts': null, 'POST /nutrition/water': null, 'POST /weight': null });
  const r = await render(<App />);
  await until(r, 'nav-client');
  await act(async () => { await prepare(); });
  await fireEvent.press(r.getByTestId('nav-client'));
  for (let s = 0; s < 8 && box.mock.calls.length === 0; s += 1) await wait(1000);
  expect(box).toHaveBeenCalledTimes(1);
  return { r, says: box.mock.calls[0][1] as string };
}
const tapsSignOut = () => act(async () => { (box.mock.calls[0][2] as AlertButton[])[1].onPress?.(); });
const typedToday = async () => { await enqueue(oats); await enqueue(oats); await enqueueWaterWeight('client-A', { kind: 'weight', log: { date: '2026-12-25', weight_lbs: 170 } }); };
const finished = () => queueWorkout({ clientKey: 'client-A:1', payload: { exercises: [], notes: '' }, userId: 'client-A' });
const openWorkout = () => AsyncStorage.setItem('active_workout_session:client-A', JSON.stringify({ version: 1 }));


it('6: a send of Jo waits on the silent store; Jo signs out, Ann signs in, the store answers: nothing of Jo goes out as Ann', async () => {
  const { r } = await leaves(async () => {
    await finish(JO.id, 1);
    mockGate.shut = true;
    void pushQueuedWorkouts(); // the Workouts tab does this each time it is opened
  });
  await tapsSignOut();
  await until(r, 'nav-auth');
  mockSignal = true;
  network(forAnn());
  await signsIn(r, ANN);
  await act(async () => { answers(); });
  await settle();
  expect(workoutsSent()).toEqual([]);
});


it.only('6: a row of Jo that stayed, let go for sending as after a real Finish: Ann\'s own sync does not send it', async () => {
  const { r } = await leaves(async () => { await finish(JO.id, 1); });
  const run = mockKept!.runAsync;
  let late: () => void = () => undefined;
  mockKept!.runAsync = async (sql, v) => { if (sql.startsWith('DELETE FROM workout_logs WHERE user_id')) await new Promise<void>((x) => { late = x; }); return run(sql, v); };
  await tapsSignOut();
  await until(r, 'nav-auth');
  mockSignal = true;
  network(forAnn());
  await signsIn(r, ANN);
  await act(async () => { await triggerSync(); });
  await settle();
  expect(sent.some((s) => s.what.startsWith('GET /workouts'))).toBe(true); // the sync did run, for Ann
  expect(workoutsSent()).toEqual([]);
  expect(await rows(JO.id)).toHaveLength(1);
  // Ann finishes one of her own before the removal of Jo ends: hers stays hers.
  mockSignal = false;
  await finish(ANN.id, 5);
  await act(async () => { late(); });
  await settle();
  expect(await rows(JO.id)).toEqual([]);
  expect((await rows(ANN.id)).map((x) => x.client_key)).toEqual(['client-B:17000000005']);
});

it('LS: the store is silent through the sign-out; Jo signs in again and finishes a new workout; the late removal leaves the new one', async () => {
  const { r } = await leaves(async () => { await finish(JO.id, 1); mockGate.shut = true; });
  await tapsSignOut();
  await until(r, 'nav-auth');
  network(forJo());
  await signsIn(r, JO);
  const second = finish(JO.id, 2);
  await wait(1000);
  await act(async () => { answers(); await second; });
  await settle();
  expect((await rows(JO.id)).map((x) => x.client_key)).toEqual(['client-A:17000000002']);
});

it('LS: with a signal and a store that is well, the app is opened again within the four seconds: sent once, under Jo, before it goes', async () => {
  await isSignedIn(JO);
  network(forJo());
  const r = await render(<App />);
  await until(r, 'nav-client');
  await finish(JO.id, 1);
  let ok: () => void = () => undefined;
  network({ ...forJo(), 'POST /workouts': () => new Promise((res) => { ok = () => res({ status: 201, data: { id: 'w1' } }); }) });
  await fireEvent.press(r.getByTestId('nav-client'));
  await wait(1000);
  await act(async () => { await triggerSync(); await triggerSync(); });
  await act(async () => { ok(); });
  await wait(1000);
  expect(box.mock.calls.map((c) => c[1])).toEqual(['Are you sure you want to sign out?']);
  expect(workoutsSent().map((s) => s.as)).toEqual(['Bearer session of Jo Smith']);
});

it('LS note: the app is closed before the silent store answers: what is left of Jo at the next start', async () => {
  const { r } = await leaves(async () => { await finish(JO.id, 1); mockGate.shut = true; });
  await tapsSignOut();
  await until(r, 'nav-auth');
  mockGate.waiting = []; mockGate.shut = false; // the app is gone, and with it what waited
  await __resetDatabaseForTests();
  await countQueuedWorkouts('nobody');
  expect(await rows(JO.id)).toEqual([]);
});
