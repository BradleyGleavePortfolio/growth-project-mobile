/**
 * LO round 3 of growth-project-mobile#1289: Finish waits on a silent store, and the store answers at each point of the way from Jo to
 * Ann. Real: App.tsx, the live workout, the sign-out, the queue with its SQL, the token storage, the request code.
 */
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
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { await new Promise((r) => { setTimeout(r, 40); }); delete mockSecure[k]; },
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
  const { Alert, Text, View } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const Stack = createNativeStackNavigator();
  let nav: { goBack: () => void } | null = null;
  const Logger = (p: { navigation: { goBack: () => void } }) => { nav = p.navigation; return React.createElement(View, null, React.createElement(Text, { testID: 'back', onPress: () => nav?.goBack() }, 'back'), React.createElement(require('../screens/client/ActiveWorkoutScreen').default, p)); };
  const Main = ({ navigation }: { navigation: { navigate: (n: string, p?: object) => void } }) => React.createElement(View, null,
    React.createElement(Text, { testID: 'open-logger', onPress: () => navigation.navigate('ActiveWorkout', {
      routineName: 'Legs of Jo', exercises: JSON.stringify([{ exerciseId: 'seed:push-001', exerciseName: 'Barbell Bench Press', sets: 1, reps: 8, weightLbs: 80, restSec: 0 }]),
    }) }, 'train'),
    React.createElement(Text, {
      testID: 'nav-client',
      onPress: () => {
        const { prepareSignOutConfirm, signOut } = require('../services/authActions');
        void prepareSignOutConfirm(require('../lib/userCache').readUserCacheSync()?.id).then((message: string | null) => {
          if (message === null) return;
          Alert.alert('Sign out', message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() }]);
        });
      },
    }, 'the app of the client'));
  return () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'WorkoutMain', component: Main }),
    React.createElement(Stack.Screen, { name: 'ActiveWorkout', component: Logger }));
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
import { countQueuedWorkouts, pushQueuedWorkouts } from '../offline/sync/sync-engine';
import { onUserCacheChange, readUserCacheSync } from '../lib/userCache';
import { authEpoch } from '../services/accountBinding';
import { signOut } from '../services/authActions';
import { secureStorage } from '../services/secureStorage';
import type { AxiosAdapter } from 'axios';
import api from '../services/api';
import { answerWith, type Answers } from '../services/__fixtures__/phoneNetwork';
import { queryClient } from '../services/queryClient';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { authEvents } from '../utils/authEvents';

jest.setTimeout(120_000);
const JO = { id: 'client-A', email: 'jo@example.com', role: 'student', name: 'Jo Smith', profile: { onboardingCompleted: true, date_of_birth: '1990-01-01' } };
const ANN = { ...JO, id: 'client-B', email: 'ann@example.com', name: 'Ann Gray' };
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
  await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
  jest.restoreAllMocks();
  queryClient.clear();
  jest.useRealTimers();
});

let lastAuth = '';
const sent: Array<{ what: string; as: string; body: unknown }> = [];
/** What goes over the network, and under whose sign-in. */
function network(given: Answers) {
  answerWith(given);
  const inner = api.defaults.adapter as AxiosAdapter;
  api.defaults.adapter = async (c) => {
    lastAuth = c.headers.Authorization ? String(c.headers.Authorization) : '';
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
  'GET /workouts': { data: [] }, 'POST /workouts': async () => { const known = lastAuth !== ''; await new Promise((r) => { setTimeout(r, 300); }); return known ? { status: 201, data: { id: 'w1' } } : { status: 401, data: {} }; },
});
const forJo = (): Answers => ({ ...forAnn(), 'GET /auth/me': { data: JO } });
async function signsIn(r: View, who: typeof JO) {
  await act(async () => { await isSignedIn(who); authEvents.emit('login'); });
  await until(r, 'nav-client');
}
const tapsSignOut = () => act(async () => { (box.mock.calls[0][2] as AlertButton[])[1].onPress?.(); });


type Point = 'before the sign-out is asked' | 'while the box stands' | 'as the saved person is emptied' | 'when Jo is out' | 'when the key of Ann is stored and Ann is not known yet' | 'when Ann is in';
const POINTS: Point[] = ['before the sign-out is asked', 'while the box stands', 'as the saved person is emptied', 'when Jo is out', 'when the key of Ann is stored and Ann is not known yet', 'when Ann is in'];
const under = (who: typeof JO) => workoutsSent().filter((s) => s.as.includes(who.name)).length;

it.each(POINTS)('the store answers %s: nothing goes out as Ann, and it is sent once when Jo is back, in the same run of the app', async (point) => {
  await isSignedIn(JO);
  network(forJo());
  const r = await render(<App />);
  await until(r, 'nav-client');
  await fireEvent.press(r.getByTestId('open-logger'));
  await wait(1000);
  await fireEvent.press(r.getByTestId('set-done-0-0'));
  await wait(250);
  await fireEvent.press(r.getByTestId('finish-workout'));
  await wait(250);
  await countQueuedWorkouts('nobody');
  mockGate.shut = true;
  const ask = box.mock.calls[box.mock.calls.length - 1];
  const go = (ask?.[2] as AlertButton[] | undefined)?.find((b) => /finish|log/i.test(b.text ?? ''));
  await act(async () => { go?.onPress?.(); });
  await wait(1000);
  const say: string[] = [];
  const note = (what: string) => say.push(`${what}: as Jo ${under(JO)}, as Ann ${under(ANN)}, as nobody ${workoutsSent().length - under(JO) - under(ANN)}, epoch ${authEpoch()}, name ${readUserCacheSync()?.name ?? 'none'}`);
  const answer = async () => { await act(async () => { answers(); }); await settle(); await wait(1000); note('answered'); };
  await fireEvent.press(r.getByTestId('back'));
  await wait(500);
  if (point === 'before the sign-out is asked') await answer();
  box.mockClear();
  await fireEvent.press(r.getByTestId('nav-client'));
  for (let i = 0; i < 9 && box.mock.calls.length === 0; i += 1) await wait(1000);
  say.push(`box: ${String(box.mock.calls[0]?.[1])}`);
  if (point === 'while the box stands') await answer();
  let stop: () => void = () => undefined;
  if (point === 'as the saved person is emptied') stop = onUserCacheChange((u) => { if (u === null) { note('emptied'); answers(); } });
  await tapsSignOut();
  await until(r, 'nav-auth');
  stop();
  note('Jo is out');
  if (point === 'when Jo is out') await answer();
  network(forAnn());
  if (point === 'when the key of Ann is stored and Ann is not known yet') {
    await act(async () => { await secureStorage.setItem('supabase_token', `session of ${ANN.name}`); });
    await answer();
  }
  await signsIn(r, ANN);
  if (point === 'when Ann is in') await answer();
  await act(async () => { void pushQueuedWorkouts(); });
  await wait(1000);
  note('Ann is in');
  expect(under(ANN)).toBe(0);
  const left = await rows(JO.id);
  const doneBefore = under(JO);
  await act(async () => { void signOut(); });
  await until(r, 'nav-auth');
  network(forJo());
  await signsIn(r, JO);
  await act(async () => { void pushQueuedWorkouts(); });
  await wait(1500);
  note('Jo is back');
  say.push(`rows of Jo before: ${JSON.stringify(left)}, after: ${JSON.stringify(await rows(JO.id))}, sent before ${doneBefore}`);
  console.log(`ORDER [${point}]\n${say.join('\n')}`);
  expect(under(ANN)).toBe(0);
  expect({ asJo: under(JO), waits: (await rows(JO.id)).filter((x) => x.sync_status === 'pending').length }).toEqual({ asJo: 1, waits: 0 });
});
