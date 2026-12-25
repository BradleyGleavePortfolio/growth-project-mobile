/**
 * DECISION 8057477909 (growth-project-mobile#1236): Sign out on a phone whose workout database never answers, or cannot
 * be opened, still names the foods, the weigh-ins and the open workout that it removes, and still sends them first when
 * there is a signal. The cases are those of the LS review of #1236.
 *
 * Real: App.tsx, RootNavigator, the gate, the sign-out, the food queue, the workout queue and its database code, the
 * session store, the request code. Stand-ins: the network, the phone's storage module, its database, fonts and notices,
 * and the pages. The page of the client signs out as YouScreen does.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
const mockPhone = { workouts: mockWell };
const mockSecure: Record<string, string | null> = {};
let mockSignal = true;
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: async () => undefined }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    if (name === ':memory:') await mockPhone.workouts(); // the workout queue's database (offline/database.ts) in a test
    return jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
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
jest.mock('../services/authActions', () => jest.requireActual('../services/authActionsBreak'));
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
import { queueWorkout } from '../offline/sync/sync-engine';
import { answerWith } from '../services/__fixtures__/phoneNetwork';
import { enqueue, enqueueWaterWeight } from '../services/foodLogQueue';
import { queryClient } from '../services/queryClient';
import { __resetSessionFenceForTests } from '../services/sessionFence';

jest.setTimeout(120_000);
const JO = { id: 'client-A', email: 'jo@example.com', role: 'student', name: 'Jo Smith', profile: { onboardingCompleted: true, date_of_birth: '1990-01-01' } };
const never: Step = () => new Promise(() => undefined);
const refuses: Step = async () => { throw new Error('unable to open database file'); };
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await jest.advanceTimersByTimeAsync(250); }); };
type View = Awaited<ReturnType<typeof render>>;
const stands = (r: View, page: 'nav-client' | 'nav-auth') => r.queryByTestId(page) !== null;
/** Waits until this page stands, at most a minute. */
async function until(r: View, page: 'nav-client' | 'nav-auth'): Promise<void> {
  for (let s = 0; s < 60 && !stands(r, page); s += 1) await wait(1000);
  expect(stands(r, page)).toBe(true);
}
async function joIsSignedIn() {
  mockSecure.supabase_token = 'session of Jo';
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(JO));
  await AsyncStorage.setItem('onboarding_complete', 'true');
  await AsyncStorage.setItem(`onboarding_done:${JO.id}`, 'true');
}
const oats = { kind: 'manual' as const, food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] }, log: { date: '2026-12-25', meal_type: 'breakfast' as const, quantity_multiplier: 1 } };

let box: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  await __resetDatabaseForTests();
  __resetSessionFenceForTests();
  mockPhone.workouts = mockWell;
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
  await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
  jest.restoreAllMocks();
  queryClient.clear();
  jest.useRealTimers();
});

/** What the sign-out box says to Jo, who has these on the phone and no signal. */
async function leaves(prepare: () => Promise<unknown>): Promise<{ r: View; says: string }> {
  await joIsSignedIn();
  mockSignal = false;
  answerWith({ 'GET /workouts': null, 'GET /auth/me': null, 'GET /me/first-win/status': null, 'POST /log/food': null, 'POST /foods': null, 'PATCH /users/me/push-token': null, 'POST /workouts': null, 'POST /nutrition/water': null, 'POST /weight': null });
  const r = await render(<App />);
  await until(r, 'nav-client');
  await act(async () => { await prepare(); });
  await fireEvent.press(r.getByTestId('nav-client'));
  for (let s = 0; s < 30 && box.mock.calls.length === 0; s += 1) await wait(1000);
  expect(box).toHaveBeenCalledTimes(1);
  return { r, says: box.mock.calls[0][1] as string };
}
const tapsSignOut = () => act(async () => { (box.mock.calls[0][2] as AlertButton[])[1].onPress?.(); });
const typedToday = async () => { await enqueue(oats); await enqueue(oats); await enqueueWaterWeight('client-A', { kind: 'weight', log: { date: '2026-12-25', weight_lbs: 170 } }); };
const openWorkout = () => AsyncStorage.setItem('active_workout_session:client-A', JSON.stringify({ version: 1 }));

describe.each([['is well', mockWell], ['never answers', never], ['cannot be opened', refuses]])('the workout database %s', (_what, way) => {
  beforeEach(() => { mockPhone.workouts = way; });

  it('two foods and a weigh-in wait on the phone: the box names them before they go', async () => {
    expect((await leaves(typedToday)).says).toBe('2 foods and 1 weigh-in have not synced yet and will be removed from this phone.');
  });

  it('a workout is still open: the box names it before it goes', async () => {
    expect((await leaves(openWorkout)).says).toBe('1 workout has not synced yet and will be removed from this phone.');
  });

  it('nothing waits: the box is the plain question', async () => {
    expect((await leaves(async () => undefined)).says).toBe('Are you sure you want to sign out?');
  });
});

it('the workout database never answers: all that is gone from the phone after Sign out was named in the box', async () => {
  mockPhone.workouts = never;
  const { r, says } = await leaves(async () => { await typedToday(); await openWorkout(); });
  const waits = async () => (await AsyncStorage.getAllKeys()).filter((k) => /^(pending_food_logs_|active_workout_session:)/.test(k)).sort();
  expect(await waits()).toEqual(['active_workout_session:client-A', 'pending_food_logs_client-A']);
  expect(says).toBe('1 workout, 2 foods and 1 weigh-in have not synced yet and will be removed from this phone.');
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
  const { says } = await leaves(() => queueWorkout({ clientKey: 'client-A:1', payload: { exercises: [], notes: '' }, userId: 'client-A' }));
  expect(says).toBe('1 workout has not synced yet and will be removed from this phone.');
});
