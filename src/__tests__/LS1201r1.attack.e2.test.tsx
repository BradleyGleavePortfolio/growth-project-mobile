/**
 * Review seat LS, round 1 of growth-project-mobile#1201. The head of this file (the real pages in real tabs, the real copy, a
 * stand-in server) is taken from profileOpenedAgain.test.tsx of the pull request; the cases are the seat's own.
 */
jest.mock('../screens/client/EditProfileScreen', () => jest.requireActual('../screens/client/EditProfileScreen.e2'));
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

const FOOD = 'Allergies and restrictions', NUTS = 'Nut Allergy', DAY = 'Date of birth';
const onServer = () => row.dietary_restrictions as string[];
const copy = () => userCache.readUserCacheSync()?.profile as Record<string, unknown> | undefined;
const me = () => String(userCache.readUserCacheSync()?.id);
const KEY = 'prefs:auth.user_data';
const toEdit = async (view: View) => { await tab(view, 'you'); await go(view, 'EditProfile'); };
const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };

/** The app is closed and opened: no page is left, and the phone knows what stands on its disk, nothing else. */
async function restarts(): Promise<View> {
  await cleanup();
  const disk = String(await AsyncStorage.getItem(KEY));
  await userCache.clearUserCache();
  await AsyncStorage.setItem(KEY, disk);
  await act(async () => { await userCache.readUserCache(); });
  expect(JSON.stringify(userCache.readUserCacheSync())).toBe(disk);
  const view = await open();
  await view.findByTestId('nav-client');
  return view;
}
/** Nut Allergy is saved from Edit profile; it reaches the server or not, and no answer comes. */
async function lostNuts(view: View, reaches: 'at once' | 'with the answer' = 'at once') {
  await toEdit(view);
  const answer = late('PUT /profile', reaches);
  await tap(view, NUTS); await save(view); await answer('no answer'); await back(view);
}

describe('the food list, one phone', () => {
  it('closed while the save is still on its way, no answer ever: the next start does not put the old None over it', async () => {
    const view = await starts();
    await toEdit(view);
    const answer = late();
    await tap(view, NUTS); await save(view); // no answer yet, and the app is closed here
    const disk = JSON.parse(String(await AsyncStorage.getItem(KEY)));
    expect(disk.profile.food_unsure).toEqual([NUTS]);
    await answer('no answer');
    const next = await restarts();
    noReads = true;
    await toEdit(next); await tap(next, 'Soy'); await save(next);
    expect(onServer()).toEqual([NUTS]);
  });
  it('a food answer was saved from this phone before (the copy has the app\'s own name for the list): what Profile reads still reaches Edit profile', async () => {
    const view = await starts();
    await toEdit(view); await tap(view, 'Fish'); await save(view);
    expect(copy()?.diet_restrictions).toEqual(['Fish']);
    await lostNuts(view);
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Fish, Nut Allergy'); await back(view);
    const next = await restarts();
    noReads = true;
    await toEdit(next);
    expect([chosen(next, 'Fish'), chosen(next, NUTS)]).toEqual([true, true]);
    await tap(next, 'Soy'); await save(next);
    expect(onServer()).toEqual(['Fish', NUTS, 'Soy']);
  });
  it('signed out after a lost answer and in again, the read after it has no answer: the sign-in answer holds the allergy', async () => {
    const view = await starts();
    const id = me();
    await lostNuts(view);
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    await signsIn(client(id, { ...row })); await view.findByTestId('nav-client');
    noReads = true;
    await toEdit(view);
    expect([chosen(view, NUTS), copy()?.food_unsure]).toEqual([true, undefined]);
    await tap(view, 'Soy'); await save(view);
    expect(onServer()).toEqual([NUTS, 'Soy']);
  });
  it('the weight alone is saved after a lost food save, then a new start: the food is still held', async () => {
    const view = await starts();
    await lostNuts(view);
    await go(view, 'EditProfile'); await types(view, '149'); await save(view);
    expect([row.current_weight_lbs, onServer()]).toEqual([149, [NUTS]]);
    const next = await restarts();
    noReads = true;
    await toEdit(next); await tap(next, 'Soy'); await save(next);
    expect(onServer()).toEqual([NUTS]);
  });
  it('what stays on the phone alone is never sent', async () => {
    const view = await starts();
    await lostNuts(view);
    await go(view, 'EditProfile'); await types(view, '149'); await tap(view, 'Soy'); await save(view);
    expect(sent.filter((s) => 'food_unsure' in s.body)).toEqual([]);
    expect([onServer(), copy()?.food_unsure]).toEqual([[NUTS, 'Soy'], []]);
  });
  // The order of the builder, point d: "An answered read or an answered save ends it."
  it('ORDER-D a save that never reached the server, then Profile reads the row with an answer: after a new start a food save without a read goes out', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] });
    await lostNuts(view, 'with the answer');
    expect(onServer()).toEqual(['soy']);
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Soy'); await back(view);
    const next = await restarts();
    noReads = true;
    await toEdit(next); await tap(next, 'Fish'); await save(next);
    expect([onServer(), alert.mock.calls.length]).toEqual([['soy', 'Fish'], 1]);
  });
});

describe('an allergy taken off, and the answer lost', () => {
  // As before this pull request: it errs to the safe side.
  it('TAKEN-OFF Profile has read the empty list and says None: Edit profile does not go on with the allergy picked', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    await toEdit(view);
    const answer = late();
    await tap(view, NUTS); await save(view); await answer('no answer'); await back(view);
    expect(onServer()).toEqual([]);
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('None'); await back(view);
    await go(view, 'EditProfile');
    expect(chosen(view, NUTS)).toBe(false);
  });
});

describe('the food list, another phone saved an allergy', () => {
  it('RACE Profile\'s slow read brings it in while Save waits for its own read, which has no answer: it stays on the server', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you');
    const slow = late('GET /profile');
    await go(view, 'Profile'); await edits(view);
    await tap(view, 'Soy');
    const own = late('GET /auth/me');
    await save(view);
    await slow(); // the page shows the nut allergy from here on
    expect([chosen(view, NUTS), chosen(view, 'Soy')]).toEqual([true, true]);
    await own('no answer');
    expect(onServer()).toContain('nuts');
  });
  it('RACE-NONE one phone: a lost nut allergy, then None tapped and Save pressed, and Profile\'s slow read brings the allergy in while Save waits for its own read: the page shows it picked, so it stays', async () => {
    const view = await starts();
    await lostNuts(view);
    const slow = late('GET /profile');
    await go(view, 'Profile'); await edits(view);
    await tap(view, 'Soy', 'None');
    const own = late('GET /auth/me');
    await save(view);
    await slow();
    expect([chosen(view, NUTS), chosen(view, 'None')]).toEqual([true, false]);
    await own('no answer');
    expect(onServer()).toEqual([NUTS]);
  });
  it('KNOWN never read on this phone, the read before the save has no answer: as on main the list of this phone goes out', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    noReads = true;
    await toEdit(view); await tap(view, 'Soy'); await save(view);
    expect(onServer()).toEqual(['Soy']); // the known limit, not a finding of this round
  });
});

describe('the day of birth', () => {
  it('after a sign-in and a new start without a signal: the day, and a weight typed is sent with it', async () => {
    await starts();
    await act(async () => { await restoreOnboardingDoneAtSignIn({ id: me(), role: 'student', profile: { onboardingCompleted: true } }); });
    expect(copy()?.dob).toBe('1990-01-01T00:00:00.000Z');
    const view = await restarts();
    noReads = true;
    await toEdit(view);
    expect(view.getByLabelText(DAY).props.value).toBe('1990-01-01');
    await types(view, '149'); await save(view);
    expect([saves()[0].body.dob, row.date_of_birth, row.current_weight_lbs]).toEqual(['1990-01-01', '1990-01-01T00:00:00.000Z', 149]);
  });
  it('a date under 16 typed on Edit profile does not keep the app open at the next start', async () => {
    const view = await starts();
    await toEdit(view);
    const y = new Date().getUTCFullYear() - 15;
    await fireEvent.changeText(view.getByLabelText(DAY), `${y}-01-01`); await save(view);
    expect([copy()?.dob, copy()?.date_of_birth]).toEqual([`${y}-01-01`, `${y}-01-01`]);
    await cleanup();
    const again = await open(); await settle(); await settle();
    expect(again.queryByTestId('nav-client')).toBeNull();
  });
  it('a date typed and refused, then Back: nothing of it stays', async () => {
    const view = await starts();
    await toEdit(view);
    await fireEvent.changeText(view.getByLabelText(DAY), '1990-02-30'); await save(view);
    expect([saves().length, view.queryAllByText(/^Enter a date/).length]).toEqual([0, 1]);
    await back(view); await go(view, 'EditProfile');
    expect([view.getByLabelText(DAY).props.value, view.queryAllByText(/^Enter a date/).length]).toEqual(['1990-01-01', 0]);
  });
});

/**
 * Clients at random. Each step: Edit profile with one to three food taps (None among them) and perhaps a weight, saved with
 * every kind of end, perhaps pressed again; Profile read well, slowly or not at all; a new start; a sign-out and in; another
 * tab. After each save: whatever food answer the server lost, this client saw as picked on that page and tapped off, or
 * tapped None last; whatever it gained stood picked there. The day of birth never changes.
 */
describe('clients at random', () => {
  const ANSWERS = [NUTS, 'Soy', 'Fish', 'Egg Allergy', 'None'];
  const names = (list: unknown) => (Array.isArray(list) ? list : []).map((w: string) => (w === 'nuts' ? NUTS : w)).filter((w: string) => w !== 'None');
  let held = 0, sentOut = 0;
  it.each(Array.from({ length: 100 }, (_, i) => i + 1))('client %i', async (seed) => {
    let x = seed * 7919 + 17;
    const dice = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
    const first = [[], ['nuts'], ['Soy'], ['None'], ['nuts', 'Fish']][dice(5)];
    let view = await starts({ dietary_restrictions: first }, dice(4) === 0 ? { dietary_restrictions: null } : {});
    const id = me();
    await tab(view, 'you');
    let slow: null | ((r?: Reply) => Promise<void>) = null;
    const story: string[] = [`starts with ${JSON.stringify(first)}, phone ${JSON.stringify(copy()?.dietary_restrictions)}`];
    const tapped = { off: new Set<string>(), none: false, shown: new Set<string>() };
    const look = () => ANSWERS.filter((a) => chosen(view, a));
    const wrong: unknown[] = [];
    const base = server['PUT /profile'];
    server['PUT /profile'] = (body) => {
      const before = names(onServer());
      const reply = base(body);
      if (Array.isArray(body.diet_restrictions)) {
        sentOut += 1;
        const after = names(onServer());
        const lost = before.filter((a) => !after.includes(a) && !tapped.off.has(a) && !tapped.none);
        const gained = after.filter((a) => !before.includes(a) && !tapped.shown.has(a));
        if (lost.length || gained.length) wrong.push({ lost, gained, story: [...story] });
      }
      if (body.dob !== '1990-01-01' || 'food_unsure' in body) wrong.push({ body });
      return reply;
    };
    for (let step = 0; step < 9; step += 1) {
      const what = dice(10);
      if (what < 5) {
        const viaProfile = dice(3) === 0;
        noReads = dice(3) === 0;
        if (viaProfile) { await go(view, 'Profile'); await edits(view); } else await go(view, 'EditProfile');
        tapped.off = new Set(); tapped.none = false; tapped.shown = new Set(look());
        for (let n = 1 + dice(3); n > 0; n -= 1) {
          const name = ANSWERS[dice(5)], was = chosen(view, name), stood = look();
          await tap(view, name);
          if (name === 'None') { tapped.none = !was; if (!was) stood.forEach((a) => tapped.off.add(a)); } else { tapped.none = false; if (was) tapped.off.add(name); else tapped.off.delete(name); }
          look().forEach((a) => tapped.shown.add(a));
          story.push(`tap ${name} -> ${look()}`);
        }
        if (dice(4) === 0) await types(view, String(140 + dice(20)));
        if (slow && dice(2)) { await slow(); slow = null; look().forEach((a) => tapped.shown.add(a)); story.push(`slow read lands: ${look()}`); tapped.none = tapped.none && chosen(view, 'None'); }
        for (let tries = 1 + dice(2); tries > 0 && view.queryByLabelText('Save profile'); tries -= 1) {
          noReads = dice(3) === 0;
          const end = dice(4), before = saves().length, mine = server['PUT /profile'];
          if (end === 1) server['PUT /profile'] = (body) => { server['PUT /profile'] = mine; mine(body); return 'no answer'; };
          if (end === 2) server['PUT /profile'] = () => { server['PUT /profile'] = mine; return 'no answer'; };
          if (end === 3) server['PUT /profile'] = () => { server['PUT /profile'] = mine; return { status: 500 }; };
          story.push(`save, read ${noReads ? 'none' : 'ok'}, end ${['good', 'lost there', 'never there', 'refused'][end]}, phone ${JSON.stringify([copy()?.diet_restrictions, copy()?.dietary_restrictions, copy()?.food_unsure])}`);
          await save(view);
          server['PUT /profile'] = mine;
          if (saves().length === before) held += 1;
          story.push(`server ${JSON.stringify(onServer())}`);
          look().forEach((a) => tapped.shown.add(a));
        }
        while (!view.queryByTestId('you-index')) await back(view);
      } else if (what < 7) {
        if (slow) { await slow(); slow = null; }
        const kind = dice(3);
        noReads = kind === 1;
        if (kind === 2) slow = late('GET /profile');
        await go(view, 'Profile'); story.push(`Profile, read ${['ok', 'none', 'slow'][kind]}: ${says(view, FOOD)}`);
        await back(view);
        if (slow && dice(2)) { await slow(dice(2) ? 'no answer' : undefined); slow = null; }
      } else if (what === 7) {
        if (slow) { await slow('no answer'); slow = null; }
        noReads = dice(2) === 0;
        view = await restarts(); await tab(view, 'you'); story.push('new start');
      } else if (what === 8) {
        if (slow) { await slow(); slow = null; }
        await act(async () => { await signOut(); });
        await view.findByTestId('nav-auth');
        noReads = dice(2) === 0;
        const who = client(id, { ...row });
        await signsIn(who);
        if (dice(2)) await act(async () => { await restoreOnboardingDoneAtSignIn({ id, role: 'student', profile: { onboardingCompleted: true } }); });
        await view.findByTestId('nav-client'); await tab(view, 'you'); story.push('signed out and in');
      } else { await tab(view, 'home'); await tab(view, 'you'); }
    }
    expect(wrong).toEqual([]);
    expect(row.date_of_birth).toBe('1990-01-01T00:00:00.000Z');
  }, 60000);
  it('the clients did save', () => { expect([sentOut > 60, held > 5]).toEqual([true, true]); });
});
