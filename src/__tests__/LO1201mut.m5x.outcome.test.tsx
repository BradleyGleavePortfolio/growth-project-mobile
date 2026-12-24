/**
 * LO round 1 of growth-project-mobile#1201 (LO lens): a client who has just signed in, and one who has just finished
 * sign-up with a nut allergy to add. Can one thing be changed and saved, every time, and does the app say why not?
 * The harness is that of profileOpenedAgain.test.tsx: real pages, real tabs, the real copy, a server that keeps the row.
 */
jest.mock('../screens/client/EditProfileScreen', () => jest.requireActual('../screens/client/EditProfileScreen_m5'));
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
import { allergensFromRestrictions as hides } from '../lib/__fixtures__/serverAllergens';
import { calcBMR, calcMacros, calcTDEE, calculateAge } from '../utils/nutrition';
import { authEvents } from '../utils/authEvents';
import { keepOnboardingDone, noteOnboardingShown, restoreOnboardingDoneAtSignIn } from '../lib/profileOnboarding';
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
  if (body.dob) next.date_of_birth = new Date(String(body.dob)).toISOString();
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

const FOOD = 'Allergies and restrictions', DAY = 'Date of birth', NUTS = 'Nut Allergy';
const list = () => row.dietary_restrictions as string[];
const copy = () => userCache.readUserCacheSync()?.profile as Record<string, unknown> | undefined;
const me = () => String(userCache.readUserCacheSync()?.id);
const FOODS = ['None', NUTS, 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame', 'Fish', 'Gluten-Free'];
const food = (view: View) => FOODS.filter((f) => chosen(view, f));
const reasons = (view: View) => view.queryAllByText(/^Enter a/).map((t) => String(t.props.children));
const closed = (view: View) => !!view.queryByTestId('you-index');
const box = (view: View, label: string) => view.getByLabelText(label).props.value;
const typesIn = (view: View, label: string, value: string) => fireEvent.changeText(view.getByLabelText(label), value);
/** The app is closed and opened: the pages go, and only the disk is left. */
async function restarts(view: View) {
  const disk = String(await AsyncStorage.getItem('prefs:auth.user_data'));
  const mine = row, keepServer = { ...server };
  await act(async () => { await userCache.setUserCache(client('in-between', { ...ROW })); });
  await go(view, 'EditProfile'); await typesIn(view, WEIGHT, '151'); await save(view); // what Edit profile has in mind is now somebody else's
  row = mine; server = keepServer;
  await act(async () => { await userCache.setUserCache(JSON.parse(disk) as CurrentUser); });
}

const signIn = () => restoreOnboardingDoneAtSignIn({ id: me(), role: 'student', profile: { onboardingCompleted: true } });
const signUpEnds = () => { noteOnboardingShown(me()); return keepOnboardingDone(me()); };
type Change = [string, (v: View) => Promise<unknown>, object];
const CHANGES: Change[] = [
  ['the weight', (v) => typesIn(v, WEIGHT, '149'), { current_weight_lbs: 149 }],
  ['the height', (v) => typesIn(v, 'Height in centimetres', '171'), { height_cm: 171 }],
  ['the target', (v) => typesIn(v, 'Target weight in pounds', '139'), { target_weight_lbs: 139 }],
  ['the date', (v) => typesIn(v, DAY, '1991-02-28'), { date_of_birth: '1991-02-28T00:00:00.000Z' }],
  ['the activity', (v) => tap(v, 'Active'), { activity_level: 'active' }],
  ['the place', (v) => tap(v, 'A gym'), { has_gym_membership: true }],
  ['a nut allergy', (v) => tap(v, NUTS), { dietary_restrictions: [NUTS] }],
];
const lands0 = (body: Record<string, unknown>) => { if (body.height_cm) row = { ...row, height_cm: body.height_cm }; };

describe('1 one thing changed and saved, every time', () => {
  const STARTS: [string, (v: View) => Promise<View>][] = [
    ['just signed in', async (v) => { await act(async () => { await signIn(); }); return v; }],
    ['sign-up just finished', async (v) => { await act(async () => { await userCache.patchUserCache({ profile: { onboardingCompleted: true, dietary_restrictions: null } }); await signUpEnds(); }); return v; }],
    ['signed in, then the app opened again', async (v) => { await act(async () => { await signIn(); }); await restarts(v); return v; }],
    ['signed in, then Profile read', async (v) => { await act(async () => { await signIn(); }); await go(v, 'Profile'); await back(v); return v; }],
  ];
  const all = STARTS.flatMap(([when, how]) => [true, false].flatMap((reads) => CHANGES.map(([what, change, wants]) => [when, reads, what, how, change, wants] as const)));
  it.each(all)('%s, reads answered: %s, %s', async (_when, reads, _what, how, change, wants) => {
    const view = await starts();
    await tab(view, 'you');
    await how(view);
    const before = saves().length, usual = server['PUT /profile'];
    server['PUT /profile'] = (b) => { lands0(b); return usual(b); };
    noReads = !reads;
    await go(view, 'EditProfile');
    expect(box(view, DAY)).toBe('1990-01-01');
    await change(view); await save(view);
    expect([saves().length - before, closed(view), reasons(view), alert.mock.calls.length]).toEqual([1, true, [], 0]);
    expect(row).toMatchObject(wants);
    // and once more, right after it
    await go(view, 'EditProfile'); await typesIn(view, WEIGHT, '148'); await save(view);
    expect(row).toMatchObject({ ...wants, current_weight_lbs: 148 });
  });
  it('the last read of the sign-up fails, no line at all: nothing is lost, the app says so, and with the line back it is saved beside the answer of the sign-up', async () => {
    const view = await starts({ dietary_restrictions: ['dairy'] }, { dietary_restrictions: null });
    noReads = true;
    await act(async () => { await signUpEnds(); });
    await tab(view, 'you'); await go(view, 'EditProfile');
    expect([box(view, DAY), food(view)]).toEqual(['1990-01-01', []]);
    await tap(view, NUTS); await save(view);
    expect([saves().length, alert.mock.calls.length, alert.mock.calls[0]?.[0]]).toEqual([0, 1, "Couldn't save"]);
    expect(food(view)).toEqual([NUTS]);
    noReads = false; await save(view);
    expect([list(), closed(view)]).toEqual([['dairy', NUTS], true]);
  });
  const ODD: [string, Reply | 'never'][] = [['no answer', 'no answer'], ['never answered within 4 seconds', 'never'], ['500', { status: 500 }], ['a sign-in page of a hotel', { status: 200, data: '<html>' }], ['the row of another account', { status: 200, data: client('someone', { ...ROW, dietary_restrictions: ['fish'] }) }], ['a row with no profile', { status: 200, data: { id: 'x', profile: null } }]];
  it.each(ODD)('the read before the save: %s: the allergy the phone knows stays and the new one is saved', async (_n, reply) => {
    const view = await starts({ dietary_restrictions: ['dairy'] });
    await act(async () => { await signIn(); });
    await tab(view, 'you'); await go(view, 'EditProfile');
    server['GET /auth/me'] = () => (reply === 'never' ? new Promise<Reply>(() => undefined) : reply);
    await tap(view, NUTS); await save(view);
    if (reply === 'never') { await act(async () => { await new Promise((r) => setTimeout(r, 4100)); }); await settle(); }
    expect([list(), closed(view), alert.mock.calls.length]).toEqual([['dairy', NUTS], true, 0]);
  }, 20000);
});

describe('2 a save without an answer', () => {
  const lost = async (names: string[], over: object = {}) => {
    const view = await starts(over);
    await act(async () => { await signIn(); });
    await tab(view, 'you'); await go(view, 'EditProfile');
    const answer = late();
    await tap(view, ...names); await save(view); await answer('no answer');
    expect(alert).toHaveBeenCalledTimes(1);
    return view;
  };
  it('the page is still open: Save pressed again, and it is saved', async () => {
    const view = await lost([NUTS]);
    await save(view);
    expect([list(), closed(view)]).toEqual([[NUTS], true]);
    expect(copy()?.food_unsure).toEqual([]);
  });
  it('left, the app opened again, only the weight changed: the food list is not sent at all', async () => {
    const view = await lost([NUTS]); await back(view); await restarts(view);
    noReads = true;
    await go(view, 'EditProfile'); await typesIn(view, WEIGHT, '147'); await save(view);
    expect(['diet_restrictions' in saves()[saves().length - 1].body, 'food_unsure' in saves()[saves().length - 1].body, list(), row.current_weight_lbs]).toEqual([false, false, [NUTS], 147]);
  });
  it('left, the app opened twice, a weight saved between: still in mind', async () => {
    const view = await lost([NUTS]); await back(view); await restarts(view);
    await go(view, 'EditProfile'); await typesIn(view, WEIGHT, '147'); await save(view); await restarts(view);
    noReads = true;
    await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
    expect(list()).toEqual([NUTS]);
  });
  it('an allergy taken off, the answer lost, the app opened again, another answer without a read: the one kept stays, nothing unseen is lost', async () => {
    const view = await lost([NUTS], { dietary_restrictions: ['nuts', 'soy'] }); await back(view); await restarts(view);
    noReads = true;
    await go(view, 'EditProfile'); await tap(view, 'Fish'); await save(view);
    expect(list()).toEqual(expect.arrayContaining(['soy']));
  });
  it('an allergy taken off, the answer lost, Profile has read that it is off, then Fish without a read', async () => {
    const view = await lost([NUTS], { dietary_restrictions: ['nuts', 'soy'] }); await back(view);
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Soy'); await back(view);
    await go(view, 'EditProfile'); expect(food(view)).toEqual(['Soy']);
    noReads = true;
    await tap(view, 'Fish'); await save(view);
    expect({ list: list(), said: alert.mock.calls.length }).toEqual({ list: ['soy', 'Fish'], said: 1 }); // order, point d: an answered read ends it
  });
  it('every allergy taken off, the answer lost, Profile has read None: Edit profile and Profile say the same', async () => {
    const view = await lost([NUTS], { dietary_restrictions: ['nuts'] }); await back(view);
    await go(view, 'Profile'); const said = says(view, FOOD); await back(view);
    await go(view, 'EditProfile');
    expect([said, food(view)]).toEqual(['None', ['None']]);
  });
  it('signed out and in again as the same person: the row of the server, nothing held back', async () => {
    const view = await lost([NUTS]); await back(view);
    const id = me();
    await act(async () => { await signOut(); }); await view.findByTestId('nav-auth');
    expect(JSON.stringify(await Promise.all((await AsyncStorage.getAllKeys()).map((k) => AsyncStorage.getItem(k))))).not.toContain('food_unsure');
    await signsIn(client(id, { ...row })); await view.findByTestId('nav-client');
    await tab(view, 'you'); noReads = true; await go(view, 'EditProfile');
    expect(food(view)).toEqual([NUTS]);
    await tap(view, 'Soy'); await save(view);
    expect(list()).toEqual([NUTS, 'Soy']);
  });
  it('None tapped on purpose over what a lost save may have left, no read', async () => {
    const view = await lost([NUTS]); await back(view); await restarts(view);
    noReads = true;
    await go(view, 'EditProfile'); await tap(view, 'Soy', 'Soy', 'None'); await save(view);
    expect([food(view), list()]).toEqual([[], ['None']]);
  });
  it('Soy tapped and tapped off again, no read: the page shows nothing picked and must not send an empty list over the allergy', async () => {
    const view = await lost([NUTS]); await back(view); await restarts(view);
    noReads = true;
    await go(view, 'EditProfile'); await tap(view, 'Soy', 'Soy'); await save(view);
    expect(list()).toEqual([NUTS]);
  });
  it('the same with a read', async () => {
    const view = await lost([NUTS]); await back(view); await restarts(view);
    await go(view, 'EditProfile'); await tap(view, 'Soy', 'Soy'); await save(view);
    expect(list()).toContain(NUTS);
  });
});

describe('3 what Profile has read', () => {
  it('its answer comes while a food save waits for its own read, which has none: the allergy stays', async () => {
    const view = await starts({ dietary_restrictions: [] });
    row = { ...row, dietary_restrictions: ['nuts'] }; // answered on another phone
    await tab(view, 'you');
    const read = late('GET /profile');
    await go(view, 'Profile');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    const own = late('GET /auth/me');
    await tap(view, 'Soy'); await save(view);
    await read(); // the phone knows of the nuts from here on
    expect(copy()?.diet_restrictions).toEqual(['nuts']);
    await own('no answer');
    expect(list()).toContain('nuts');
  });
  it('after a sign-up whose last read failed ("Nothing" was the answer), Profile read: Home does not ask again', async () => {
    const view = await starts({}, { dietary_restrictions: null });
    await tab(view, 'you'); await go(view, 'Profile'); expect(says(view, FOOD)).toBe('None');
    await tab(view, 'home');
    expect(homeAsks(view)).toBe('');
  });
  it('after a sign-up whose last read failed (nuts were named), Profile read: Home does not ask again', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: null });
    expect(homeAsks(view)).toContain('allergies');
    await tab(view, 'you'); await go(view, 'Profile');
    await tab(view, 'home');
    expect(homeAsks(view)).toBe('');
  });
  it('a refused read, a page of a hotel, a row without a list: the copy stays as it is', async () => {
    for (const reply of ['no answer', { status: 500 }, { status: 200, data: '<html>' }, { status: 200, data: { user_id: 'x' } }, { status: 200, data: { dietary_restrictions: 'nuts' } }] as Reply[]) {
      const view = await starts({ dietary_restrictions: ['soy'] });
      const before = JSON.stringify(copy());
      server['GET /profile'] = () => reply;
      await tab(view, 'you'); await go(view, 'Profile');
      expect(JSON.stringify(copy())).toBe(before);
      await cleanup();
    }
  });
  it('the phone has an older food answer of its own (a food save of last week), the answer of the next one is lost, Profile reads it: Edit profile shows it, and it goes along without a read', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] });
    await tab(view, 'you'); await go(view, 'EditProfile'); await tap(view, 'Fish'); await save(view);
    expect(copy()?.diet_restrictions).toEqual(['soy', 'Fish']);
    await go(view, 'EditProfile');
    const answer = late(); await tap(view, NUTS); await save(view); await answer('no answer'); await back(view);
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Soy, Fish, Nut Allergy'); await back(view);
    await restarts(view); noReads = true;
    await go(view, 'EditProfile'); expect(food(view)).toEqual([NUTS, 'Soy', 'Fish']);
    await tap(view, 'Sesame'); await save(view);
    expect(list()).toEqual(['soy', 'Fish', NUTS, 'Sesame']);
  });
  it('N: None tapped on purpose clears what the read right before the save names, though the page never showed it (as on main)', async () => {
    const view = await starts({});
    row = { ...row, dietary_restrictions: ['nuts'] };
    await tab(view, 'you'); await go(view, 'EditProfile'); await tap(view, 'Soy', 'None'); await save(view);
    expect(list()).toEqual(['None']);
  });
  it('None picked and not saved yet, then the answer of Profile names an allergy: None gives way, and Save keeps the allergy', async () => {
    const view = await starts({});
    row = { ...row, dietary_restrictions: ['nuts'] };
    await tab(view, 'you');
    const read = late('GET /profile');
    await go(view, 'Profile');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    await tap(view, 'None', 'None'); await typesIn(view, WEIGHT, '146');
    await read();
    expect(food(view)).toEqual([NUTS]);
    await save(view);
    expect(row).toMatchObject({ dietary_restrictions: ['nuts'], current_weight_lbs: 146 });
  });
});

describe('4 random clients on one phone, reads of Profile that come late among them', () => {
  // A small, repeatable source of chance.
  const chance = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('client %i', async (seed) => {
    const r = chance(seed * 7919), pick = <X,>(xs: readonly X[]): X => xs[Math.floor(r() * xs.length)];
    const view = await starts({ dietary_restrictions: pick([[], ['nuts'], ['dairy', 'soy'], ['halal']]) });
    if (r() < 0.5) await act(async () => { await signIn(); });
    await tab(view, 'you');
    const story: string[] = [];
    const waiting: (() => Promise<void>)[] = [];
    for (let step = 0; step < 8; step++) {
      const what = r();
      if (what < 0.2) { story.push('starts again'); noReads = false; await restarts(view); }
      else if (what < 0.45) {
        noReads = r() < 0.3; const slow = !noReads && r() < 0.5;
        story.push(`Profile, ${noReads ? 'no read' : slow ? 'slow read' : 'read'}`);
        const answer = slow ? late('GET /profile') : null;
        await go(view, 'Profile');
        if (answer) { if (r() < 0.5) { await back(view); await answer(); } else { waiting.push(answer); await back(view); } } else await back(view);
      } else {
        await go(view, 'EditProfile');
        const names = [pick(FOODS.slice(1)), ...(r() < 0.4 ? [pick(FOODS.slice(1))] : [])];
        const had = [...list()], shown = food(view);
        await tap(view, ...names);
        const now = food(view);
        noReads = r() < 0.5;
        const end = pick(['good', 'good', 'lost', 'refused'] as const);
        story.push(`${names.join('+')} (${noReads ? 'no read' : 'read'}, ${end})`);
        const usual = server['PUT /profile'];
        server['PUT /profile'] = (b) => { server['PUT /profile'] = usual; if (end === 'refused') return { status: 409, data: { message: 'No' } }; const a = usual(b); return end === 'lost' ? 'no answer' : a; };
        await save(view);
        server['PUT /profile'] = usual;
        if (waiting.length && r() < 0.5) await waiting.pop()?.();
        // An allergy leaves the server only when it was tapped off on this page.
        const names2 = (l: string[]) => l.map((w) => ({ nuts: NUTS, dairy: 'Dairy Allergy', soy: 'Soy' } as Record<string, string>)[w] ?? w).filter((w) => w !== 'None');
        const gone = names2(had).filter((n) => !names2(list()).includes(n));
        const untouched = gone.filter((n) => !names.includes(n));
        expect({ story, untouched }).toEqual({ story, untouched: [] });
        // What the page showed as picked and what was saved: a good save holds all of it.
        if (closed(view)) for (const n of now.filter((x) => x !== 'None')) expect({ story, shown, n, saved: names2(list()).includes(n) }).toEqual({ story, shown, n, saved: true });
        else await back(view);
        noReads = false;
      }
    }
    for (const w of waiting) await w();
  }, 60000);
});
