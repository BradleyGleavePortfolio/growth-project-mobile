/**
 * LO round 2 on growth-project-mobile#1162: one client, one phone. The real pages in real tabs and stacks; the server is a
 * stand-in that keeps the row as growth-project-backend a54f036c does (src/profile/profile.service.ts:32-92, :367-404).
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
/** The client app: real tabs. Home holds the real notice; the You tab holds its index, the real Profile and the real Edit profile. */
jest.mock('../components/community/MilestoneCabinet', () => () => null);
jest.mock('../navigation/ClientNavigator', () => () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const { createBottomTabNavigator } = jest.requireActual('@react-navigation/bottom-tabs');
  const Stack = (mockStack.it ??= createNativeStackNavigator());
  const Tabs = (mockStack.tabs ??= createBottomTabNavigator());
  mockStack.Home ??= () => {
    const { HomeNoticeSlot } = require('../components/home/HomeNoticeSlot');
    const Nudge = require('../components/home/ProfileNudge').default;
    return React.createElement(React.Fragment, null, React.createElement(Text, { testID: 'nav-client' }, 'Home'),
      React.createElement(HomeNoticeSlot, null, React.createElement(Nudge, { hasCoachPlan: false, hasTargets: true })));
  };
  mockStack.Index ??= ({ navigation }: { navigation: { navigate: (page: string) => void } }) =>
    React.createElement(React.Fragment, null, React.createElement(Text, { testID: 'you-index' }, 'You'),
      ...['Profile', 'EditProfile'].map((page) => React.createElement(Text, { key: page, testID: `open-${page}`, onPress: () => navigation.navigate(page) }, page)));
  mockStack.You ??= () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'MoreIndex', component: mockStack.Index }),
    React.createElement(Stack.Screen, { name: 'Profile', component: require('../screens/client/ProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../screens/client/EditProfileScreen').default }));
  return React.createElement(Tabs.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Tabs.Screen, { name: 'Home', component: mockStack.Home, options: { tabBarButtonTestID: 'tab-home' } }),
    React.createElement(Tabs.Screen, { name: 'MoreTab', component: mockStack.You, options: { tabBarButtonTestID: 'tab-you' } }));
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


const ROW = {
  onboardingCompleted: true, sex: 'female', date_of_birth: '1990-01-01T00:00:00.000Z', height_cm: 170, current_weight_lbs: 150, target_weight_lbs: 140 as number | null,
  activity_level: 'moderate', goal_type: 'fat_loss', dietary_pattern: 'none', dietary_restrictions: [] as string[], workout_days_per_week: 3,
  has_gym_membership: false, equipment_access: ['home_gym', 'dumbbells'],
};
let row: Record<string, unknown> = {};
let readFailsNow = false;
/** What PUT /profile does to the row. */
function lands(body: Record<string, unknown>) {
  const next = { ...row };
  if (body.current_weight) next.current_weight_lbs = body.current_weight;
  if (body.target_weight) next.target_weight_lbs = body.target_weight;
  if (body.activity_level) next.activity_level = body.activity_level;
  if (Array.isArray(body.diet_restrictions)) next.dietary_restrictions = body.diet_restrictions;
  if (body.gym_membership) next.has_gym_membership = String(body.gym_membership).startsWith('yes');
  if (body.equipment_access) next.equipment_access = body.equipment_access;
  row = next;
}
const NURIA = (profile: object) => ({ id: 'client-N', email: 'n@example.com', role: 'student', name: 'Nuria Vale', profile }) as unknown as CurrentUser;
async function starts(over: object = {}) {
  row = { ...ROW, ...over };
  readFailsNow = false;
  server['GET /auth/me'] = () => (readFailsNow ? 'no answer' : { status: 200, data: NURIA({ ...row }) });
  server['GET /profile'] = () => (readFailsNow ? 'no answer' : { status: 200, data: { ...row } });
  await signsIn(NURIA({ ...row }));
  accounts = {};
  const view = await open();
  await view.findByTestId('nav-client');
  return view;
}
/** The next PUT reaches the server at once; its answer waits. `lost`: the answer never comes. */
function putLate() {
  const usual = server['PUT /profile'];
  let answer: (r: Reply) => void = () => undefined;
  server['PUT /profile'] = () => {
    server['PUT /profile'] = usual;
    lands(saves()[saves().length - 1].body);
    return new Promise((resolve) => { answer = resolve; });
  };
  return async (r: Reply = { status: 200 }) => { await act(async () => answer(r)); await settle(); };
}
const you = async (view: View) => { await fireEvent.press(view.getByTestId('tab-you')); await settle(); };
const go = async (view: View, page: string) => { await fireEvent.press(await view.findByTestId(`open-${page}`)); await settle(); };
const chosen = (view: View, name: string) => view.getAllByLabelText(name)[0].props.accessibilityState?.selected === true;
const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
const place = (view: View) => PLACES.filter((p) => chosen(view, p)).join('+') || 'nothing picked';
const tap = (view: View, name: string) => fireEvent.press(view.getAllByLabelText(name)[0]);
const save = async (view: View) => { await fireEvent.press(view.getByLabelText('Save profile')); await settle(); };
const back = async (view: View) => { await fireEvent.press(view.getByLabelText('Back')); await settle(); };
const weight = (view: View) => view.getByLabelText('Current weight in pounds').props.value;
const says = (view: View, label: string) => String(view.getByLabelText(new RegExp(`^${label}: `)).props.accessibilityLabel).replace(`${label}: `, '').replace('. Tap to edit.', '');
beforeEach(() => { server['PUT /profile'] = () => { lands(saves()[saves().length - 1].body); return { status: 200 }; }; });

describe('saved, left with Back and opened again before the answer (one client, one phone)', () => {
  async function again() {
    const view = await starts();
    await you(view); await go(view, 'EditProfile');
    const answer = putLate();
    await tap(view, 'Bodyweight only'); await tap(view, 'Nut Allergy');
    await fireEvent.changeText(view.getByLabelText('Current weight in pounds'), '145');
    await save(view);
    await back(view); await go(view, 'EditProfile');
    await answer();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'], equipment_access: ['bodyweight_only'] });
    return view;
  }
  it('A1 the page that is open now shows what has just been saved', async () => {
    const view = await again();
    expect([place(view), weight(view), chosen(view, 'Nut Allergy')]).toEqual(['Bodyweight only', '145', true]);
  });
  it('A2 something else saved from it does not undo the first save', async () => {
    const view = await again();
    await tap(view, 'Active'); await save(view);
    expect(row).toMatchObject({ activity_level: 'active', current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'], equipment_access: ['bodyweight_only'] });
  });
  it('A3 after that Profile and Edit profile name one place', async () => {
    const view = await again();
    await tap(view, 'Active'); await save(view);
    await go(view, 'EditProfile'); const edit = place(view); await back(view);
    await go(view, 'Profile');
    expect([edit, says(view, 'Equipment')]).toEqual(['Bodyweight only', 'Bodyweight only']);
  });
  it('A4 Soy picked on it, the read before the save has no answer: the nut allergy just saved stays on the server', async () => {
    const view = await again();
    readFailsNow = true;
    await tap(view, 'Soy'); await save(view);
    expect(row.dietary_restrictions).toEqual(expect.arrayContaining(['Nut Allergy', 'Soy']));
  });
});

describe('a save whose answer was lost, the page left, something else saved later', () => {
  async function lost(to: string) {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    await you(view); await go(view, 'EditProfile');
    const answer = putLate();
    await tap(view, to); await save(view); await answer('no answer');
    expect(alert).toHaveBeenCalledTimes(1);
    await back(view); await go(view, 'EditProfile');
    await tap(view, 'Active'); await save(view);
    await go(view, 'EditProfile'); const edit = place(view); await back(view);
    await go(view, 'Profile');
    return [edit, says(view, 'Equipment'), row.has_gym_membership, row.equipment_access];
  }
  it.each(['A gym', 'Bodyweight only'])('B1 from Home setup to %s: both pages name one place, and the row holds one place', async (to) => {
    const [edit, profile, gym, list] = await lost(to);
    expect([edit, gym, (list as string[])[0]]).toEqual([profile, profile === 'A gym', { 'A gym': 'full_gym', 'Home setup': 'home_gym', 'Bodyweight only': 'bodyweight_only' }[String(profile)]]);
  });
});

describe('Profile stands under Edit profile', () => {
  it('C1 saved, and the read of Profile works: the new place, weight and allergy', async () => {
    const view = await starts();
    await you(view); await go(view, 'Profile');
    expect(says(view, 'Equipment')).toBe('Home setup');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    await tap(view, 'Bodyweight only'); await tap(view, 'Nut Allergy'); await save(view);
    expect([says(view, 'Equipment'), says(view, 'Allergies and restrictions')]).toEqual(['Bodyweight only', 'Nut Allergy']);
  });
  it('C2 saved, and the read of Profile after it has no answer: Profile does not say the old values', async () => {
    const view = await starts();
    await you(view); await go(view, 'Profile');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    await tap(view, 'Bodyweight only'); await tap(view, 'Nut Allergy');
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (t) => { const r = usual(t); readFailsNow = true; return r; };
    await save(view);
    expect([says(view, 'Allergies and restrictions'), says(view, 'Equipment')]).toEqual(['Nut Allergy', 'Bodyweight only']);
  });
});

describe('the answer comes while another tab is in front', () => {
  it('D1 from the notice on Home: Save, Home tab, the answer: Home stays in front, the notice goes, the You tab is back on its index', async () => {
    const view = await starts({ target_weight_lbs: null });
    await fireEvent.press(await view.findByLabelText(/^Complete your profile\. Missing target weight\.$/)); await settle();
    const answer = putLate();
    await fireEvent.changeText(view.getByLabelText('Target weight in pounds'), '140');
    await save(view);
    await fireEvent.press(view.getByTestId('tab-home')); await settle();
    expect(view.queryByLabelText(/^Complete your profile/)).toBeTruthy(); // not saved yet
    await answer();
    expect(view.queryByLabelText(/^Complete your profile/)).toBeNull();
    expect(view.queryByTestId('nav-client')).toBeTruthy();
    await you(view);
    expect(view.queryByLabelText('Height in centimetres', { includeHiddenElements: true })).toBeNull();
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it('D2 opened over Profile: the answer closes Edit profile, and Profile is in front with the new place', async () => {
    const view = await starts();
    await you(view); await go(view, 'Profile');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    const answer = putLate();
    await tap(view, 'A gym'); await save(view);
    expect(view.queryByLabelText('Saving profile')).toBeTruthy();
    await answer();
    expect(says(view, 'Equipment')).toBe('A gym');
    expect(view.queryByLabelText('Height in centimetres', { includeHiddenElements: true })).toBeNull();
  });
  it('D3 left with Back over Profile, then the answer: Profile stays in front', async () => {
    const view = await starts();
    await you(view); await go(view, 'Profile');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    const answer = putLate();
    await tap(view, 'A gym'); await save(view); await back(view);
    await answer();
    expect(view.queryByLabelText(/^Equipment: /)).toBeTruthy();
  });
});
