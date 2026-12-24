/**
 * PROFILE-REOPEN-M: Edit profile, opened again while a save still runs, follows the copy on the phone and never writes
 * back what that save changed. The real pages in real tabs and stacks, with the real copy; the server is a stand-in that
 * keeps the row as growth-project-backend does (src/profile/profile.service.ts). A1 to A4 and the lost read of Profile
 * are from the LO audit of growth-project-mobile#1162, "one client, two openings" and "a failed save" from the LS audit;
 * G1 to G7 and the cases of what Profile says after a lost answer are from both audits of growth-project-mobile#1195.
 */
const mockSecure: Record<string, string | null> = {};
const mockStack: Record<string, any> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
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
      ...['Profile', 'EditProfile', 'Recipes'].map((page) => React.createElement(Text, { key: page, testID: `open-${page}`, onPress: () => navigation.navigate(page) }, page)));
  mockStack.You ??= () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'MoreIndex', component: mockStack.Index }),
    React.createElement(Stack.Screen, { name: 'Profile', component: require('../screens/client/ProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../screens/client/EditProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'Recipes', component: require('../screens/client/RecipesScreen').default }));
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
import { Alert, ScrollView } from 'react-native';
import { act, cleanup, configure, fireEvent, render } from '@testing-library/react-native';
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
import * as userCache from '../lib/userCache';


import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

type Reply = { status: number; data?: unknown } | 'no answer';
type Sent = { route: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let server: Record<string, (body: Record<string, unknown>) => Reply | Promise<Reply>> = {};
const saves = () => sent.filter((s) => s.route === 'PUT /profile');

const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  sent.push({ route, body });
  const reply = await (server[route]?.(body) ?? { status: 404, data: {} });
  if (reply === 'no answer') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const response: AxiosResponse = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: {}, config };
  if (reply.status < 300) return response;
  throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
/** What a sign-in does: the session, the account, then the auth event. */
async function signsIn(user: CurrentUser) {
  await secureStorage.setItem('supabase_token', `jwt-${user.id}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${user.id}`);
  await userCache.setUserCache(user);
  await act(async () => authEvents.emit());
}
const open = () => render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;

const oldAdapter = api.defaults.adapter;
let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }));
  __setSignOutForTests(signOut);
  dunningLockoutStore.__resetForTests();
  sent = [];
  server = {
    'GET /me/first-win/status': () => ({ status: 200, data: { completed: true } }),
    'PATCH /users/me/push-token': () => ({ status: 200 }),
    'GET /recipes': () => ({ status: 200, data: [] }),
    'GET /recipes/allergens': () => ({ status: 200, data: { allergens: [], your_allergens: [] } }),
  };
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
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
  onboardingCompleted: true, sex: 'female', date_of_birth: '1990-01-01T00:00:00.000Z', height_cm: 170, current_weight_lbs: 150, target_weight_lbs: 140,
  activity_level: 'moderate', goal_type: 'fat_loss', dietary_pattern: 'none', dietary_restrictions: [] as string[] | null, workout_days_per_week: 3,
  has_gym_membership: false, equipment_access: ['home_gym', 'dumbbells'],
};
let row: Record<string, unknown> = {};
/** The reads of the account and of Profile get no answer. */
let noReads = false;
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
const client = (id: string, profile: object) => ({ id, email: `${id}@example.com`, role: 'student', name: 'Nuria Vale', profile }) as unknown as CurrentUser;
let people = 0;
async function starts(over: object = {}, onPhone: object = {}) {
  // Each case is a person of its own: what Edit profile keeps in mind of a save without an answer is one person's.
  const id = `client-${++people}`;
  row = { ...ROW, ...over };
  noReads = false;
  server['GET /auth/me'] = () => (noReads ? 'no answer' : { status: 200, data: client(id, { ...row }) });
  server['GET /profile'] = () => (noReads ? 'no answer' : { status: 200, data: { ...row } });
  server['PUT /profile'] = (body) => { lands(body); return { status: 200 }; };
  await signsIn(client(id, { ...row, ...onPhone }));
  const view = await open();
  await view.findByTestId('nav-client');
  return view;
}
/** The next request on this route waits for its answer; a save reaches the server at once, or with its answer. */
function late(route = 'PUT /profile', reaches: 'at once' | 'with the answer' = 'at once') {
  const usual = server[route];
  let answer: (r: Reply) => void = () => undefined;
  server[route] = (body) => {
    server[route] = usual;
    const reply = reaches === 'at once' ? usual(body) : null;
    return new Promise((resolve) => { answer = (r) => resolve(r === 'no answer' || r.status > 299 ? r : reply ?? usual(body)); });
  };
  return async (r: Reply = { status: 200 }) => { await act(async () => answer(r)); await settle(); };
}
const tab = async (view: View, name: 'you' | 'home') => { await fireEvent.press(view.getByTestId(`tab-${name}`)); await settle(); };
const go = async (view: View, page: string) => { await fireEvent.press(await view.findByTestId(`open-${page}`)); await settle(); };
const chosen = (view: View, name: string) => view.queryAllByLabelText(name)[0]?.props.accessibilityState?.selected === true;
const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
const place = (view: View) => PLACES.filter((p) => chosen(view, p)).join('+') || 'nothing picked';
const tap = async (view: View, ...names: string[]) => { for (const name of names) await fireEvent.press(view.getAllByLabelText(name)[0]); };
const save = async (view: View) => { await fireEvent.press(view.getByLabelText('Save profile')); await settle(); };
const back = async (view: View) => { await fireEvent.press(view.getByLabelText('Back')); await settle(); };
const WEIGHT = 'Current weight in pounds';
const weight = (view: View) => view.getByLabelText(WEIGHT).props.value;
const types = (view: View, value: string) => fireEvent.changeText(view.getByLabelText(WEIGHT), value);
const says = (view: View, label: string) => String(view.getByLabelText(new RegExp(`^${label}: `)).props.accessibilityLabel).replace(`${label}: `, '').replace('. Tap to edit.', '');
const homeAsks = (view: View) => String(view.queryByLabelText(/^Complete your profile/)?.props.accessibilityLabel ?? '');

/** Something is picked on Edit profile and saved; the client goes Back and opens the page again before the answer. */
async function again(first: (view: View) => Promise<unknown>, over: object = {}, onPhone: object = {}, reaches?: 'with the answer') {
  const view = await starts(over, onPhone);
  await tab(view, 'you'); await go(view, 'EditProfile');
  const answer = late('PUT /profile', reaches);
  await first(view);
  await save(view); await back(view); await go(view, 'EditProfile');
  return { view, answer };
}

/*
 * LS lens, round 2 of growth-project-mobile#1195. The gap the operator asks about: Profile opened for the first time, before
 * its read is answered. No finding against that change: it is as on main. Red here on purpose; what each cure mends is in the audit.
 */
const FOOD = 'Allergies and restrictions';
const lostThen = async (over: object = {}, onPhone: object = {}) => {
  const view = await starts(over, onPhone);
  await tab(view, 'you'); await go(view, 'EditProfile');
  const answer = late();
  await tap(view, 'Nut Allergy'); await save(view); await answer('no answer'); await back(view);
  expect(row.dietary_restrictions).toContain('Nut Allergy');
  return view;
};
const NOTHING = ['None', 'Not set'];
describe('GAP opened anew, the read on its way', () => {
  it('a save whose answer was lost: not None', async () => {
    const view = await lostThen();
    const read = late('GET /profile');
    await go(view, 'Profile');
    expect(NOTHING).not.toContain(says(view, FOOD));
    await read();
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
  it('a sign-up whose last read had no answer: not "Not set"', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    const me = userCache.readUserCacheSync() as CurrentUser;
    await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); });
    await tab(view, 'you');
    const read = late('GET /profile');
    await go(view, 'Profile');
    expect(NOTHING).not.toContain(says(view, FOOD));
    await read();
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
  it('no answer at all: never None', async () => {
    const view = await lostThen();
    noReads = true;
    await go(view, 'Profile');
    expect(NOTHING).not.toContain(says(view, FOOD));
  });
  it('an allergy the phone knows is named at once, and None stands once it is read', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    await tab(view, 'you'); let read = late('GET /profile');
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Nut Allergy'); await read(); await back(view);
    row = { ...row, dietary_restrictions: [] };
    await act(async () => { await userCache.patchUserCache({ profile: { dietary_restrictions: [] } }); });
    read = late('GET /profile');
    await go(view, 'Profile'); await read(); expect(says(view, FOOD)).toBe('None');
  });
});
it('GAP the first read answered while Edit profile is in front, the next one not at all: what had come is not thrown away', async () => {
  const view = await lostThen();
  const read = late('GET /profile');
  await go(view, 'Profile');
  await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
  await read(); noReads = true; await back(view);
  expect(says(view, FOOD)).toBe('Nut Allergy');
});
it('PLACE a sign-up whose last read had no answer, a home setup picked: Profile says the same before and after its read', async () => {
  const view = await starts({ has_gym_membership: true, equipment_access: ['full_gym'] });
  const me = userCache.readUserCacheSync() as CurrentUser;
  await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); });
  await tab(view, 'you'); await go(view, 'Profile');
  await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
  await tap(view, 'Home setup');
  const usual = server['PUT /profile']; let read: () => Promise<void> = async () => undefined;
  server['PUT /profile'] = (body) => { read = late('GET /profile'); return usual(body); };
  await save(view);
  expect(says(view, 'Equipment')).toBe('Home setup');
  await read();
  expect(says(view, 'Equipment')).toBe('Home setup');
});
describe('AFTER Profile has read the row once', () => {
  it('Edit profile shows the allergy too', async () => {
    const view = await lostThen(); await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Nut Allergy');
    await back(view); await go(view, 'EditProfile');
    expect([chosen(view, 'Nut Allergy'), chosen(view, 'None')]).toEqual([true, false]);
  });
  it('the app started again, Profile opened with no line: the allergy, not None', async () => {
    const view = await lostThen(); await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Nut Allergy');
    await back(view); noReads = true; await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
  it('an account nobody asked: Home still asks', async () => {
    const view = await starts({ equipment_access: [], has_gym_membership: false });
    await opensIt(view); await tab(view, 'home');
    expect(homeAsks(view)).toContain('allergies and restrictions');
  });
});
const opensIt = async (view: View) => { await tab(view, 'you'); await go(view, 'Profile'); };
describe('CHAIN the client acts on the wrong None after the app was started again', () => {
  /** What a new start of the app forgets: Edit profile's own memory of a save nobody answered. The copy on the phone stays. */
  async function startsAgain(view: View) {
    const me = userCache.readUserCacheSync() as CurrentUser; const mine = row; const reads = noReads;
    noReads = false;
    await act(async () => { await userCache.setUserCache(client('someone-else', { ...ROW })); });
    await go(view, 'EditProfile'); await types(view, '150'); await save(view);
    await act(async () => { await userCache.setUserCache(me); });
    row = mine; noReads = reads;
  }
  it('Soy picked, no answer to the read before the save: the nut allergy the server has stays', async () => {
    const view = await lostThen(); await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Nut Allergy'); await back(view);
    await startsAgain(view);
    noReads = true;
    await go(view, 'Profile'); await back(view); await go(view, 'EditProfile');
    await tap(view, 'Soy'); await save(view);
    expect(row.dietary_restrictions).toEqual(['Nut Allergy', 'Soy']);
  });
  it('the same with an answer to that read: nothing is lost', async () => {
    const view = await lostThen(); await startsAgain(view);
    await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
    expect(row.dietary_restrictions).toEqual(['Nut Allergy', 'Soy']);
  });
  it('within the same start the page says so and sends nothing', async () => {
    const view = await lostThen(); noReads = true;
    await go(view, 'Profile'); await back(view); await go(view, 'EditProfile');
    const before = alert.mock.calls.length;
    await tap(view, 'Soy'); await save(view);
    expect([row.dietary_restrictions, alert.mock.calls.length - before]).toEqual([['Nut Allergy'], 1]);
  });
  it('a sign-up whose last read had no answer, opened with "Not set", Soy picked with no read: nothing is lost', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    const me = userCache.readUserCacheSync() as CurrentUser;
    await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); });
    noReads = true;
    await tab(view, 'you'); await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
    expect(row.dietary_restrictions).toEqual(['nuts']);
  });
});
