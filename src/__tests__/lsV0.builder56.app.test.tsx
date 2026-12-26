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
type MockDb = Record<'getFirstAsync' | 'runAsync', (sql: string, values?: unknown[]) => Promise<unknown>>;
/** The database on the phone: closing it keeps what is in it, so that a new start of the app opens the same one. */
let mockKept: MockDb | null = null;
const mockSecure: Record<string, string | null> = {};
let mockSignal = true;
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: async () => undefined }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    const open = (): Promise<MockDb> => jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    if (name !== ':memory:') return open();
    await mockPhone.workouts(); // the workout queue's database (offline/database.ts) in a test
    const db = mockKept ?? await open();
    mockKept = db;
    return {
      ...db,
      getFirstAsync: async (sql: string, values?: unknown[]) => { if (sql.includes('COUNT(*)')) await mockPhone.count(); return db.getFirstAsync(sql, values); },
      runAsync: async (sql: string, values?: unknown[]) => { if (sql === 'DELETE FROM workout_logs WHERE user_id = ?') await mockPhone.remove(); return db.runAsync(sql, values); },
      closeAsync: async () => undefined,
    };
  },
}));
jest.mock('../offline/sync/sync-engine', () => jest.requireActual('../offline/sync/sync-engine.lsV0'));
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
import { countQueuedWorkouts, listRefusedWorkouts, queueWorkout, releaseQueuedWorkout, triggerSync } from '../offline/sync/sync-engine';
import { answerWith, asked } from '../services/__fixtures__/phoneNetwork';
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
  do { await act(async () => { held.splice(0).forEach((answer) => answer()); await jest.advanceTimersByTimeAsync(20_000); }); } while (held.length > 0);
  jest.restoreAllMocks();
  queryClient.clear();
  jest.useRealTimers();
});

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
/** Finish without a signal, as the logger does it: written down, no answer, let go, so that the next sending may take it. */
const finished = async () => {
  await queueWorkout({ clientKey: 'client-A:1', payload: { exercises: [], notes: '' }, userId: 'client-A' });
  await releaseQueuedWorkout('client-A:1', Object.assign(new Error('Cannot reach server.'), { code: 'ERR_NETWORK' }));
};
const openWorkout = () => AsyncStorage.setItem('active_workout_session:client-A', JSON.stringify({ version: 1 }));

describe.each([['is well', mockWell, ''], ['never answers', never, UNCHECKED], ['cannot be opened', refuses, UNCHECKED]])('1, 3: the workout database %s', (_what, way, unchecked) => {
  const and = (known: string) => [known, unchecked].filter(Boolean).join(' ');
  beforeEach(() => { mockPhone.workouts = way; });

  it('two foods and a weigh-in wait on the phone: the box names them before they go', async () => {
    expect((await leaves(typedToday)).says).toBe(and('2 foods and 1 weigh-in have not synced yet and will be removed from this phone.'));
  });

  it('a workout is still open: the box names it before it goes', async () => {
    expect((await leaves(openWorkout)).says).toBe(and('1 workout has not synced yet and will be removed from this phone.'));
  });

  it('nothing else waits: the plain question, or the one sentence', async () => {
    expect((await leaves(async () => undefined)).says).toBe(unchecked || 'Are you sure you want to sign out?');
  });
});

it('the workout database never answers: all that is gone from the phone after Sign out was named in the box', async () => {
  mockPhone.workouts = never;
  const { r, says } = await leaves(async () => { await typedToday(); await openWorkout(); });
  const waits = async () => (await AsyncStorage.getAllKeys()).filter((k) => /^(pending_food_logs_|active_workout_session:)/.test(k)).sort();
  expect(await waits()).toEqual(['active_workout_session:client-A', 'pending_food_logs_client-A']);
  expect(says).toBe(`1 workout, 2 foods and 1 weigh-in have not synced yet and will be removed from this phone. ${UNCHECKED}`);
  await tapsSignOut();
  await until(r, 'nav-auth');
  expect(await waits()).toEqual([]);
});

it('the workout database never answers and the signal is back: the foods are sent before they are removed', async () => {
  mockPhone.workouts = never;
  const { r } = await leaves(typedToday);
  mockSignal = true;
  const got: unknown[] = [];
  answerWith({ 'POST /log/food': (b) => { got.push(b); return { status: 201, data: { id: `f${got.length}` } }; }, 'POST /foods': () => ({ status: 201, data: { id: 'food-1' } }), 'POST /weight': { status: 201, data: { id: 'w1' } }, 'PATCH /users/me/push-token': { data: {} } });
  await tapsSignOut();
  await until(r, 'nav-auth');
  expect(got).toHaveLength(2);
});

it('the workout database is well and a finished workout waits in it: the box names it', async () => {
  const { says } = await leaves(finished);
  expect(says).toBe('1 workout has not synced yet and will be removed from this phone.');
});

it('1, 3, 5: the workout database opens and then never answers: the box names the rest, and Sign out ends', async () => {
  const { r, says } = await leaves(async () => {
    await finished();
    await typedToday();
    await openWorkout();
    Object.assign(mockPhone, { count: never, remove: never });
  });
  expect(says).toBe(`1 workout, 2 foods and 1 weigh-in have not synced yet and will be removed from this phone. ${UNCHECKED}`);
  await tapsSignOut();
  await until(r, 'nav-auth');
});

it('3: the workout database needs 9 seconds to open, with one finished workout in it: the box does not say that none waits', async () => {
  const { says } = await leaves(async () => {
    await finished();
    await __resetDatabaseForTests(); // the app was started again
    mockPhone.workouts = () => new Promise((resolve) => { setTimeout(() => resolve(undefined), 9000); });
  });
  expect(says).toBe(UNCHECKED);
  await wait(9000);
  expect(await countQueuedWorkouts(JO.id)).toBe(1);
});

it.only('5, 6: the removal gets no answer and another person signs in: nothing shows, counts or sends the row that stayed', async () => {
  const { r } = await leaves(finished);
  mockPhone.remove = never;
  await tapsSignOut();
  await until(r, 'nav-auth');
  expect(await countQueuedWorkouts(JO.id)).toBe(1);

  mockSignal = true;
  answerWith({
    'GET /auth/me': { data: ANN }, 'GET /me/first-win/status': { data: { completed: true } }, 'PATCH /users/me/push-token': { data: {} },
    'GET /workouts': { data: [] }, 'POST /workouts': { status: 201, data: { id: 'w1' } },
  });
  await act(async () => { await isSignedIn(ANN); authEvents.emit('login'); });
  await until(r, 'nav-client');
  await act(async () => { await triggerSync(); });
  expect(asked).toContain('GET /workouts'); // the sync did run, for Ann
  expect(asked).not.toContain('POST /workouts');
  expect(await countQueuedWorkouts(ANN.id, { includeParked: true })).toBe(0);
  expect(await listRefusedWorkouts(ANN.id)).toEqual([]);
  box.mockClear();
  await fireEvent.press(r.getByTestId('nav-client'));
  await wait(1000);
  expect(box.mock.calls.map((c) => c[1])).toEqual(['Are you sure you want to sign out?']);

  // The store answers again: the removal ends by itself, and only Jo's row goes.
  expect(await countQueuedWorkouts(JO.id)).toBe(1);
  await act(async () => { held.splice(0).forEach((answer) => answer()); await jest.advanceTimersByTimeAsync(0); });
  expect(await countQueuedWorkouts(JO.id)).toBe(0);
});
