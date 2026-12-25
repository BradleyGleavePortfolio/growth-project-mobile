/**
 * LS seat, growth-project-mobile#1236 round 1, attack through the real App.tsx. Never merge.
 * Real: App.tsx, RootNavigator, the gate, the saved cache, the sign-out, the food queue, the workout queue and its
 * database code, the session store, the request code. Stand-ins: the network, the phone's storage module, database,
 * fonts and notifications, and the pages. The page of the client signs out as YouScreen.tsx:187-195 does.
 */
type Step = () => Promise<unknown>;
const mockWell: Step = async () => undefined;
const mockPhone = { fonts: mockWell, database: mockWell, workouts: mockWell, channels: mockWell };
const mockSecure: Record<string, string | null> = {};
const mockOpened: string[] = [];
const mockUrlListeners = new Set<(e: { url: string }) => void>();
let mockFirstUrl: string | null = null;
let mockSignal = true;
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: () => mockPhone.fonts() }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    const mine = name === ':memory:' ? 'workouts' : 'database';
    await mockPhone[mine]();
    const db = await jest.requireActual('../offline/__fixtures__/phoneDatabase').openDatabaseAsync();
    return { ...db, execAsync: async (sql: string) => { await mockPhone[mine](); return db.execAsync(sql); } };
  },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationCategoryAsync: jest.fn(() => mockPhone.channels()),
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
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => mockFirstUrl),
    addEventListener: jest.fn((_t: string, l: (e: { url: string }) => void) => { mockUrlListeners.add(l); return { remove: () => mockUrlListeners.delete(l) }; }),
    openURL: jest.fn(async (url: string) => { [...mockUrlListeners].forEach((l) => l({ url })); return true; }),
  },
}));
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
function mockStack(names: string[], testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const Stack = createNativeStackNavigator();
  const Page = ({ route }: { route: { name: string; params?: object } }) => {
    const said = `${route.name} ${JSON.stringify(route.params ?? {})}`;
    React.useEffect(() => { mockOpened.push(said); }, [said]);
    return React.createElement(Text, { testID }, said);
  };
  return () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } }, names.map((name) => React.createElement(Stack.Screen, { key: name, name, component: Page })));
}
jest.mock('../navigation/CoachNavigator', () => mockStack(['ClientsStack', 'SettingsStack'], 'nav-coach'));
jest.mock('../navigation/AuthNavigator', () => mockStack(['Welcome', 'Login', 'CreateAccount', 'AcceptInvite', 'ResetPassword', 'EmailVerified'], 'nav-auth'));
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/ConsultationOnboardingNavigator', () => mockStack(['Setup'], 'nav-setup'));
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
import { answerWith, asked } from '../services/__fixtures__/phoneNetwork';
import { enqueue, enqueueWaterWeight } from '../services/foodLogQueue';
import { queryClient } from '../services/queryClient';
import { setPushSession } from '../services/pushTapRouter';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { setPhoneLetters } from '../ui/text/FitText';

jest.setTimeout(120_000);
const JO = { id: 'client-A', email: 'jo@example.com', role: 'student', name: 'Jo Smith', profile: { onboardingCompleted: true, date_of_birth: '1990-01-01' } };
const BEA = { id: 'coach-B', email: 'b@example.com', role: 'coach', name: 'Bea' };
const never: Step = () => new Promise(() => undefined);
const refuses: Step = async () => { throw new Error('unable to open database file'); };
const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { await jest.advanceTimersByTimeAsync(250); }); };
type View = Awaited<ReturnType<typeof render>>;
function stands(r: View): string {
  const line = r.queryByTestId('nav-client') ?? r.queryByTestId('nav-coach') ?? r.queryByTestId('nav-auth') ?? r.queryByTestId('nav-setup') ?? r.queryByTestId('startup-error-line');
  if (line) return String(line.props.children);
  return r.toJSON() === null ? 'nothing is drawn' : 'a waiting page';
}
/** The seconds until this stands, or null after `most`. */
async function until(r: View, wanted: RegExp, most = 60): Promise<number | null> {
  for (let s = 0; s <= most; s += 1) { if (wanted.test(stands(r))) return s; await wait(1000); }
  return null;
}
async function signedIn(person: object & { id: string }, marks = true) {
  mockSecure.supabase_token = `session of ${person.id}`;
  await AsyncStorage.setItem('prefs:auth.user_data', JSON.stringify(person));
  if (marks) { await AsyncStorage.setItem('onboarding_complete', 'true'); await AsyncStorage.setItem(`onboarding_done:${person.id}`, 'true'); }
}
const oats = { kind: 'manual' as const, food: { name: 'Oats', brand_or_restaurant: null, category: 'grains', serving_description: '1 cup', serving_size_grams: 80, calories: 300, protein_g: 10, carbs_g: 54, fat_g: 5, tags: [], search_aliases: [] }, log: { date: '2026-12-25', meal_type: 'breakfast' as const, quantity_multiplier: 1 } };

let box: jest.SpyInstance;
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  queryClient.clear();
  await __resetDatabaseForTests();
  __resetSessionFenceForTests();
  Object.assign(mockPhone, { fonts: mockWell, database: mockWell, workouts: mockWell, channels: mockWell });
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  mockOpened.length = 0;
  mockUrlListeners.clear();
  mockFirstUrl = null;
  mockSignal = true;
  setPhoneLetters(false);
  setPushSession({ kind: 'unknown' });
  jest.clearAllMocks();
  box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  answerWith({
    'GET /coach/onboarding': { data: { is_complete: true } },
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

/** What the sign-out box says to Jo, who has these on the phone and no signal; null when no box came in half a minute. */
async function leaves(prepare: () => Promise<unknown>): Promise<{ r: View; says: string | null; after: number }> {
  await signedIn(JO);
  mockSignal = false;
  answerWith({ 'GET /workouts': null, 'GET /auth/me': null, 'GET /me/first-win/status': null, 'POST /log/food': null, 'POST /foods': null, 'PATCH /users/me/push-token': null, 'POST /workouts': null, 'POST /nutrition/water': null, 'POST /weight': null });
  const r = await render(<App />);
  expect(await until(r, /the app of the client/)).not.toBeNull();
  await act(async () => { await prepare(); });
  await fireEvent.press(r.getByTestId('nav-client'));
  let after = 0;
  while (box.mock.calls.length === 0 && after < 30) { await wait(1000); after += 1; }
  return { r, says: (box.mock.calls[0]?.[1] as string) ?? null, after };
}
const typedToday = async () => { await enqueue(oats); await enqueue(oats); await enqueueWaterWeight('client-A', { kind: 'weight', log: { date: '2026-12-25', weight_lbs: 170 } }); };
const openWorkout = () => AsyncStorage.setItem('active_workout_session:client-A', JSON.stringify({ version: 1 }));

describe.each([['is well', mockWell], ['never answers', never], ['cannot be opened', refuses]])('ATTACK sign-out: the workout database %s', (_what, way) => {
  beforeEach(() => { mockPhone.workouts = way; });

  it('two foods and a weigh-in wait on the phone: the box names them before they go', async () => {
    const { r, says, after } = await leaves(typedToday);
    process.stderr.write(`SEEN| foods, database ${_what}: after ${after} s the box says: ${says}\n`);
    expect(says).toBe('2 foods and 1 weigh-in have not synced yet and will be removed from this phone.');
    void r;
  });

  it('a workout is still open: the box names it before it goes', async () => {
    const { says, after } = await leaves(openWorkout);
    process.stderr.write(`SEEN| open workout, database ${_what}: after ${after} s the box says: ${says}\n`);
    expect(says).toBe('1 workout has not synced yet and will be removed from this phone.');
  });
});

it('ATTACK sign-out: the database never answers; what is gone from the phone after Sign out, though the box named nothing', async () => {
  mockPhone.workouts = never;
  const { r, says } = await leaves(async () => { await typedToday(); await openWorkout(); });
  const waits = async () => (await AsyncStorage.getAllKeys()).filter((k) => /^(pending_food_logs_|active_workout_session:)/.test(k)).sort();
  const before = await waits();
  await act(async () => { (box.mock.calls[0][2] as AlertButton[])[1].onPress?.(); });
  const came = await until(r, /Welcome/);
  const left = await waits();
  process.stderr.write(`SEEN| box: ${says} | before: ${before.join(', ')} | signed out after ${came} s | after: ${left.join(', ') || 'nothing'} | food was sent: ${asked.some((a) => /POST/.test(a))}\n`);
  expect(left.length === before.length || /food/.test(says ?? '')).toBe(true);
});

it('ATTACK sign-out: the signal is back and the database never answers: the foods are sent before they are removed', async () => {
  mockPhone.workouts = never;
  const { r } = await leaves(typedToday);
  mockSignal = true;
  const got: unknown[] = [];
  answerWith({ 'POST /log/food': (b) => { got.push(b); return { status: 201, data: { id: `f${got.length}` } }; }, 'POST /foods': () => ({ status: 201, data: { id: 'food-1' } }), 'POST /weight': { status: 201, data: { id: 'w1' } }, 'PATCH /users/me/push-token': { data: {} } });
  await act(async () => { (box.mock.calls[0][2] as AlertButton[])[1].onPress?.(); });
  const came = await until(r, /Welcome/);
  process.stderr.write(`SEEN| with a signal: signed out after ${came} s, foods sent ${got.length}, asked ${asked.join(', ')}\n`);
  expect(got).toHaveLength(2);
});

const LINKS: [string, string, RegExp][] = [
  ['an invite', 'tgp://invite/accept/abcd-1234', /AcceptInvite .*abcd-1234/],
  ['a new password', 'tgp://reset-password#access_token=aaa&refresh_token=bbb', /ResetPassword .*aaa/],
];
describe.each([['is well', mockWell], ['never answers', never], ['refuses', refuses]])('ATTACK link: every step of the phone %s', (_what, way) => {
  it.each(LINKS)('Bea is signed in and opens the app with the link of %s: its page comes, once', async (_name, url, wanted) => {
    Object.assign(mockPhone, { fonts: way, database: way, workouts: way, channels: way });
    await signedIn(BEA);
    mockFirstUrl = url;
    const r = await render(<App />);
    const s = await until(r, wanted);
    await wait(5000);
    process.stderr.write(`SEEN| link ${_name}, phone ${_what}: after ${s} s, opened ${mockOpened.join(' > ')}\n`);
    expect([s !== null, stands(r)]).toEqual([true, expect.stringMatching(wanted)]);
    expect(mockOpened.filter((o) => wanted.test(o))).toHaveLength(1);
  });

  it('Bea is signed in and opens the app with a link into the coach app: it opens there', async () => {
    Object.assign(mockPhone, { fonts: way, database: way, workouts: way, channels: way });
    await signedIn(BEA);
    mockFirstUrl = 'tgp://coach/invite-codes';
    const r = await render(<App />);
    await wait(25_000);
    process.stderr.write(`SEEN| link into the coach app, phone ${_what}: ${mockOpened.join(' > ')} stands ${stands(r)}\n`);
    expect(stands(r)).toMatch(/invite/i);
  });

  it('nobody is signed in and the app is opened with an invite: its page comes', async () => {
    Object.assign(mockPhone, { fonts: way, database: way, workouts: way, channels: way });
    mockFirstUrl = 'tgp://invite/accept/abcd-1234';
    const r = await render(<App />);
    expect(await until(r, /AcceptInvite .*abcd-1234/)).not.toBeNull();
    expect(mockOpened.filter((o) => /AcceptInvite/.test(o))).toHaveLength(1);
  });
});

describe('PROBE other steps: the phone answers every read and no write', () => {
  const noWrite = () => { jest.spyOn(AsyncStorage, 'setItem').mockImplementation(never as never); };
  const retry = async (r: View) => { const b = r.queryByTestId('startup-error-retry'); if (b) await fireEvent.press(b); };
  it.each<[string, object & { id: string }, boolean]>([
    ['a coach', BEA, true],
    ['a client whose setup mark is on the phone', JO, true],
    ['a client whose setup mark is not on the phone yet', JO, false],
    ['a client whose birth date is not on the phone yet', { ...JO, profile: { onboardingCompleted: true } }, true],
  ])('%s gets in', async (_who, person, marks) => {
    await signedIn(person, marks);
    if (!marks) await AsyncStorage.setItem('onboarding_complete', 'true');
    noWrite();
    const r = await render(<App />);
    const first = await until(r, /the app of the client|ClientsStack/, 20);
    const line = stands(r);
    await retry(r);
    const second = first ?? (await until(r, /the app of the client|ClientsStack/, 40));
    process.stderr.write(`SEEN| no write, ${_who}: ${first === null ? `after 20 s "${line}", after Try again ${second === null ? `"${stands(r)}"` : `in after ${second} s`}` : `in after ${first} s`}\n`);
    expect(second).not.toBeNull();
  });
});

it('CONTROL a finished workout waits in the queue and the database is well: the box names it', async () => {
  const { says } = await leaves(async () => { await queueWorkout({ clientKey: 'client-A:1', payload: { exercises: [], notes: '' }, userId: 'client-A' }); });
  expect(says).toBe('1 workout has not synced yet and will be removed from this phone.');
});
