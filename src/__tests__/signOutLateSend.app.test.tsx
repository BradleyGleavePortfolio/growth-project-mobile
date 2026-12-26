/**
 * SIGNOUT-LIMIT-M, point 6 (LO round 1, B1): the sign-out now ends though the store of finished workouts is silent, so the
 * next person can sign in while a send of the first one still reads that store. When the store answers, the first
 * person's finished workout must not go out under the session of the next one.
 *
 * Real: App.tsx, RootNavigator, the sign-out, the workout queue and its database code, the session store, the request
 * code. Stand-ins as in signOutSilentDatabase.app.test.tsx.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
/** `workouts`: the opening of the workout database. `count`, `remove`: what is asked of it once it is open. */
const mockPhone = { workouts: mockWell, count: mockWell, remove: mockWell, rows: mockWell };
type MockDb = Record<'getFirstAsync' | 'getAllAsync' | 'runAsync', (sql: string, values?: unknown[]) => Promise<unknown>>;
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
      getAllAsync: async (sql: string, values?: unknown[]) => { if (sql.includes("sync_status = 'pending'")) await mockPhone.rows(); return db.getAllAsync(sql, values); },
      closeAsync: async () => undefined,
    };
  },
}));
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
import { queueWorkout, releaseQueuedWorkout, triggerSync } from '../offline/sync/sync-engine';
import { answerWith } from '../services/__fixtures__/phoneNetwork';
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

let box: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  await __resetDatabaseForTests();
  __resetSessionFenceForTests();
  Object.assign(mockPhone, { workouts: mockWell, count: mockWell, remove: mockWell, rows: mockWell });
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
/** Finish on the train, as ActiveWorkoutScreen does it: queued, the request gets no answer, the row is let go. */
const finished = async () => {
  await queueWorkout({ clientKey: 'client-A:1', payload: { exercises: [], notes: '' }, userId: 'client-A' });
  await releaseQueuedWorkout('client-A:1', Object.assign(new Error('Cannot reach server.'), { code: 'ERR_NETWORK' }));
};


const answers = () => { held.splice(0).forEach((answer) => answer()); };
const sentAs: Array<string | null> = [];
const signalFor = (who: typeof JO) => {
  mockSignal = true;
  answerWith({
    'GET /auth/me': { data: who }, 'GET /me/first-win/status': { data: { completed: true } }, 'PATCH /users/me/push-token': { data: {} },
    'GET /workouts': { data: [] }, 'POST /workouts': () => { sentAs.push(mockSecure.supabase_token); return { status: 201, data: { id: 'w1' } }; },
  });
};
const signsIn = async (r: View, who: typeof JO) => {
  signalFor(who);
  await act(async () => { await isSignedIn(who); authEvents.emit('login'); });
  await until(r, 'nav-client');
};
beforeEach(() => { sentAs.length = 0; });

describe('6: Jo signs out while the store is silent, Ann signs in, then the store answers', () => {
  it.each([
    ['a send of the app was reading the store (back to the app)', async () => { Object.assign(mockPhone, { rows: never, count: never, remove: never }); void triggerSync(); }],
    ['the send of Sign out itself was reading the store', async () => {
      mockPhone.rows = () => { Object.assign(mockPhone, { count: never, remove: never }); return never(); };
    }],
  ])('%s: nothing of Jo is sent as Ann', async (_what, goSilent) => {
    const { r, says } = await leaves(async () => { await finished(); await goSilent(); });
    expect(says).toBe(UNCHECKED);
    await tapsSignOut();
    await until(r, 'nav-auth');
    await signsIn(r, ANN);
    expect(sentAs).toEqual([]);
    await act(async () => { answers(); await jest.advanceTimersByTimeAsync(500); });
    await wait(2000);
    expect(sentAs).toEqual([]);
  });
});
