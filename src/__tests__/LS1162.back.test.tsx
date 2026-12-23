/**
 * LS lens, round 1 of growth-project-mobile#1162, C1: Save on Edit profile, Back while the account is still read, the page
 * opened again: the late answer must not close the page that is open now. The set-up is profileSaveTwoPeople.test.tsx's.
 */
const mockSecure: Record<string, string | null> = {};
/** A read of this phone that waits until the case lets it go, by key; once. */
const mockSlowReads: Record<string, Promise<void> | undefined> = {};
const mockStack: { it?: any } = {};
const mockWait = async (key: string) => {
  const slow = mockSlowReads[key];
  delete mockSlowReads[key];
  await slow;
};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => {
    const value = mockSecure[k] ?? null;
    await mockWait(k);
    return value;
  },
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    openURL: jest.fn(async () => true),
  },
}));
function mockPage(testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID }, testID);
}
jest.mock('../navigation/AuthNavigator', () => mockPage('nav-auth'));
jest.mock('../navigation/CoachNavigator', () => mockPage('nav-coach'));
jest.mock('../navigation/CoachWizardNavigator', () => mockPage('nav-coach-setup'));
/** The client app: a Home that opens the two real pages of this suite, in a real stack. */
jest.mock('../navigation/ClientNavigator', () => () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const Stack = (mockStack.it ??= createNativeStackNavigator());
  const Home = ({ navigation }: { navigation: { navigate: (page: string) => void } }) =>
    React.createElement(React.Fragment, null,
      React.createElement(Text, { testID: 'nav-client' }, 'Home'),
      ...['EditProfile', 'Recipes'].map((page) => React.createElement(Text, { key: page, testID: `open-${page}`, onPress: () => navigation.navigate(page) }, page)));
  return React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'Home', component: Home }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../screens/client/EditProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'Recipes', component: require('../screens/client/RecipesScreen').default }));
});
jest.mock('../navigation/ConsultationOnboardingNavigator', () => mockPage('nav-setup'));
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../lib/packagePromptGate', () => ({ packagePromptDueAtStart: jest.fn(async () => false) }));
jest.mock('../entitlements/EntitlementProvider', () => ({
  EntitlementProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({
  DunningLockoutProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('../services/support/crisp.service', () => ({
  initCrisp: jest.fn(),
  syncCrispIdentity: jest.fn(),
  resetCrispIdentity: jest.fn(),
}));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../services/foodLogQueue', () => ({
  flush: jest.fn(async () => ({ flushed: 0 })),
  readWaterWeight: jest.fn(async () => []),
  getQueueLength: jest.fn(async () => 0),
  countWaterWeight: jest.fn(async () => ({ water: 0, weighIns: 0 })),
}));
jest.mock('../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0),
  deleteWorkoutLogsForUser: jest.fn(async () => 0),
  pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn(), identify: jest.fn(), reset: jest.fn() }));

import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { secureStorage } from '../services/secureStorage';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { track } from '../lib/analytics';
import * as userCache from '../lib/userCache';
import { HapticService } from '../ui/haptics/haptics.service';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

const UNDER_16 = `${new Date().getFullYear() - 12}-01-01`;
const client = (id: string, name: string, profile: object) =>
  ({ id, email: `${id}@example.com`, role: 'student', name, profile: { onboardingCompleted: true, ...profile } }) as CurrentUser;
/** The first person: every value of the form is known, so a save sends the targets too. */
const JO = client('client-A', 'Jo Smith', {
  sex: 'female', date_of_birth: '1990-01-01', dob: '1990-01-01', height_cm: 170, current_weight: 150, target_weight: 140,
  activity_level: 'moderate', primary_goal: 'maintain', diet_type: 'vegan', workout_days_per_week: 3, gym_membership: 'home_gym',
});
const ADULT = client('client-B', 'Ben Ray', { sex: 'male', date_of_birth: '1985-05-05', dob: '1985-05-05', height_cm: 190, diet_restrictions: ['Nut Allergy'] });
const CHILD = client('client-B', 'Ben Ray', { date_of_birth: UNDER_16, dob: UNDER_16 });

type Reply = { status: number; data?: unknown } | 'no answer';
type Sent = { route: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let server: Record<string, (token: unknown) => Reply | Promise<Reply>> = {};
let accounts: Record<string, CurrentUser> = {};
const saves = () => sent.filter((s) => s.route === 'PUT /profile');

const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  sent.push({ route, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const reply = await (server[route]?.(config.headers?.Authorization) ?? { status: 404, data: {} });
  if (reply === 'no answer') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const response: AxiosResponse = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: {}, config };
  if (reply.status < 300) return response;
  throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
/** The next request of this route waits for its answer; the ones after it are answered at once. */
function answerLate(route: string) {
  const usual = server[route];
  let answer: (r: Reply) => void = () => undefined;
  server[route] = () => {
    server[route] = usual;
    return new Promise((resolve) => { answer = resolve; });
  };
  return async (r: Reply) => { await act(async () => answer(r)); await settle(); };
}
/** The next write of this key on the phone lands, but says so only when it is let go. */
function writeLate(key: string) {
  const write = AsyncStorage.setItem;
  let go: () => void = () => undefined;
  jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => {
    await write(k, v);
    if (k !== key) return;
    jest.mocked(AsyncStorage.setItem).mockImplementation(write);
    await new Promise<void>((resolve) => { go = resolve; });
  });
  return async () => { await act(async () => go()); await settle(); };
}
/** One read of the record on this phone fails: nobody seems signed in until it is read again. */
async function readFails() {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk')).mockRejectedValueOnce(new Error('disk'));
  await act(async () => { await userCache.readUserCache(); });
  expect(userCache.readUserCacheSync()).toBeNull();
}

/** What a sign-in does: the session, the account, then the auth event. */
async function signsIn(user: CurrentUser) {
  accounts[`Bearer jwt-${user.id}`] = user;
  await secureStorage.setItem('supabase_token', `jwt-${user.id}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${user.id}`);
  await userCache.setUserCache(user);
  await act(async () => authEvents.emit());
}
const open = () => render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser | null;
const leaves = () => act(async () => { await signOut(); });

const oldAdapter = api.defaults.adapter;
const realGetItem = AsyncStorage.getItem;
let alert: jest.SpyInstance;
let felt: jest.SpyInstance[];
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) => realGetItem(k));
  queryClient.clear();
  for (const all of [mockSecure, mockSlowReads]) for (const k of Object.keys(all)) delete all[k];
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }));
  __setSignOutForTests(signOut);
  dunningLockoutStore.__resetForTests();
  sent = [];
  accounts = {};
  server = {
    'GET /auth/me': (token) => ({ status: 200, data: accounts[String(token)] }),
    'PUT /profile': () => ({ status: 200 }),
    'GET /me/first-win/status': () => ({ status: 200, data: { completed: true } }),
    'PATCH /users/me/push-token': () => ({ status: 200 }),
    'GET /recipes': () => ({ status: 200, data: [] }),
    'GET /recipes/allergens': () => ({ status: 200, data: { allergens: [], your_allergens: [] } }),
  };
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  felt = [jest.spyOn(HapticService, 'success').mockResolvedValue(undefined), jest.spyOn(HapticService, 'error').mockResolvedValue(undefined)];
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});
afterAll(() => {
  api.defaults.adapter = oldAdapter;
  __resetRefreshStateForTests();
});

it('C1: Save, Back during the read of the account, the page opened again: the late answer does not close the page that is open now', async () => {
  const read = answerLate('GET /auth/me');
  await signsIn(JO);
  const view = await open();
  await read({ status: 200, data: JO }); // the start's own read
  const again = answerLate('GET /auth/me');
  await fireEvent.press(await view.findByTestId('open-EditProfile'));
  await waitFor(() => expect(view.getByLabelText('Height in centimetres').props.value).toBe('170'));
  await fireEvent.press(view.getByLabelText('Soy'));
  await fireEvent.press(view.getByLabelText('Save profile'));
  await fireEvent.press(view.getByLabelText('Back'));
  await fireEvent.press(await view.findByTestId('open-EditProfile'));
  await settle();
  expect(saves()).toHaveLength(0);
  await again({ status: 200, data: JO });
  await settle();
  expect(saves().map((s) => s.body.diet_restrictions)).toEqual([['Soy']]);
  expect(view.queryByLabelText('Height in centimetres')).not.toBeNull();
});
