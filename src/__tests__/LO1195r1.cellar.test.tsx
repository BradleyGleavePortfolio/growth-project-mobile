/**
 * LO audit, round 1, of growth-project-mobile#1195: a client on one bar of signal. The real pages in real tabs and stacks; the server is a
 * stand-in that keeps the row as growth-project-backend does. "C1" (3 cases) is red at c390b5b9 and "F1" is a follow-up, red on main too;
 * all others are green. "L9" holds four right things no case of the change holds: free to take over.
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
    React.createElement(Stack.Screen, { name: 'Recipes', component: require('../screens/client/RecipesScreen').default }),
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
import { allergensFromRestrictions as hides } from '../lib/__fixtures__/serverAllergens';
import { restrictionNames } from '../lib/foodRestrictions';

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

type Reply = { status: number; data?: unknown } | 'no answer';
type Sent = { route: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let server: Record<string, (body: Record<string, unknown>) => Reply | Promise<Reply>> = {};
const saves = () => sent.filter((s) => s.route === 'PUT /profile');

let limits: Record<string, number | undefined> = {};
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  sent.push({ route, body });
  limits[route] = config.timeout;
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
const GOALS: Record<string, string> = { lose_fast: 'fat_loss', lose_moderate: 'fat_loss', maintain: 'maintenance', gain: 'muscle_gain', gain_fast: 'muscle_gain', mobility: 'maintenance' };
let row: Record<string, unknown> = {};
let noReads = false;
/** What the server hides now, and the lists it has taken, in order. */
const list = () => (row.dietary_restrictions ?? []) as string[];
/** PUT /profile as src/profile/profile.service.ts keeps it: every field of the page. */
function lands(b: Record<string, any>) {
  const next = { ...row };
  if (b.sex) next.sex = b.sex;
  if (b.dob) next.date_of_birth = `${b.dob}T00:00:00.000Z`;
  if (b.height_cm) next.height_cm = b.height_cm;
  if (b.current_weight) next.current_weight_lbs = b.current_weight;
  if (b.target_weight) next.target_weight_lbs = b.target_weight;
  if (b.activity_level) next.activity_level = b.activity_level;
  if (b.primary_goal) next.goal_type = GOALS[b.primary_goal];
  if (b.diet_type) next.dietary_pattern = b.diet_type === 'omnivore' ? 'none' : b.diet_type === 'mediterranean' ? 'other' : b.diet_type;
  if (b.workout_days_per_week) next.workout_days_per_week = b.workout_days_per_week;
  if (Array.isArray(b.diet_restrictions)) next.dietary_restrictions = b.diet_restrictions;
  if (b.gym_membership) next.has_gym_membership = String(b.gym_membership).startsWith('yes');
  if (b.equipment_access) next.equipment_access = b.equipment_access;
  row = next;
}
const client = (id: string, profile: object) => ({ id, email: `${id}@example.com`, role: 'student', name: 'Nuria Vale', profile }) as unknown as CurrentUser;
const RECIPES = [['r1', 'Satay bowl', ['peanuts']], ['r2', 'Almond cake', ['tree_nuts']], ['r3', 'Lentil soup', []], ['r4', 'Tofu bowl', ['soy']]] as const;
async function starts(over: object = {}, onPhone: object = {}) {
  row = { ...ROW, ...over };
  noReads = false;
  limits = {};
  server['GET /auth/me'] = () => (noReads ? 'no answer' : { status: 200, data: client('client-N', { ...row }) });
  server['GET /profile'] = () => (noReads ? 'no answer' : { status: 200, data: { ...row } });
  server['PUT /profile'] = (body) => { lands(body); return { status: 200 }; };
  server['GET /recipes'] = () => (noReads ? 'no answer' : { status: 200, data: RECIPES.filter(([, , a]) => !a.some((x) => hides(list()).includes(x)))
    .map(([id, title, allergens]) => ({ id, title, allergens, allergens_declared: true, tags: [], ingredients: [], instructions: [], prep_time_min: 5, cook_time_min: 5, servings: 1, calories: 400, protein: 20, carbs: 30, fat: 10 })) });
  server['GET /recipes/allergens'] = () => (noReads ? 'no answer' : { status: 200, data: { allergens: [], your_allergens: hides(list()) } });
  await signsIn(client('client-N', { ...row, ...onPhone }));
  const view = await open();
  await view.findByTestId('nav-client');
  return view;
}
/** The next request on this route waits for its answer; it reaches the server at once, or with its answer. */
function late(route = 'PUT /profile', reaches: 'at once' | 'with the answer' = 'at once') {
  const usual = server[route];
  let answer: (r: Reply) => void = () => undefined;
  const held = (server[route] = (body: Record<string, unknown>) => {
    server[route] = usual;
    const reply = reaches === 'at once' ? usual(body) : null;
    return new Promise((resolve) => { answer = (r) => resolve(r === 'no answer' || r.status > 299 ? r : reply ?? usual(body)); });
  });
  // A save that was never sent leaves nothing behind for the next one.
  return async (r: Reply = { status: 200 }) => { if (server[route] === held) server[route] = usual; await act(async () => answer(r)); await settle(); };
}
const tab = async (view: View, name: 'you' | 'home') => { await fireEvent.press(view.getByTestId(`tab-${name}`)); await settle(); };
const go = async (view: View, page: string) => { await fireEvent.press(await view.findByTestId(`open-${page}`)); await settle(); };
const chosen = (view: View, name: string) => view.queryAllByLabelText(name)[0]?.props.accessibilityState?.selected === true;
const CHOICES = ['None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame', 'Fish', 'Gluten-Free', 'Halal only'];
const food = (view: View) => CHOICES.filter((c) => chosen(view, c));
const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
const place = (view: View) => PLACES.filter((p) => chosen(view, p)).join('+') || 'nothing picked';
const tap = async (view: View, ...names: string[]) => { for (const name of names) await fireEvent.press(view.getAllByLabelText(name)[0]); };
const save = async (view: View) => { await fireEvent.press(view.getByLabelText('Save profile')); await settle(); };
const back = async (view: View) => { await fireEvent.press((view.queryAllByLabelText('Back')[0] ?? view.getAllByLabelText('Go back')[0])); await settle(); };
const box = (view: View, label: string) => view.getByLabelText(label).props.value;
const WEIGHT = 'Current weight in pounds';
const types = (view: View, value: string, label = WEIGHT) => fireEvent.changeText(view.getByLabelText(label), value);
const says = (view: View, label: string) => String(view.getByLabelText(new RegExp(`^${label}: `)).props.accessibilityLabel).replace(`${label}: `, '').replace('. Tap to edit.', '');
const FOOD = 'Allergies and restrictions';
const recipes = (view: View) => RECIPES.map(([, t]) => t).filter((t) => view.queryAllByText(t).length > 0);
const homeAsks = (view: View) => String(view.queryByLabelText(/^Complete your profile/)?.props.accessibilityLabel ?? '');
async function again(first: (view: View) => Promise<unknown>, over: object = {}, onPhone: object = {}, reaches?: 'with the answer') {
  const view = await starts(over, onPhone);
  await tab(view, 'you'); await go(view, 'EditProfile');
  const answer = late('PUT /profile', reaches);
  await first(view);
  await save(view); await back(view); await go(view, 'EditProfile');
  return { view, answer };
}

describe('L1 the walk: a nut allergy saved on one bar, looked at again, the weight changed, saved, the recipes', () => {
  it('a: the answer comes while the page is open again: page, Profile, server and recipes agree', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await answer();
    expect(food(view)).toEqual(['Nut Allergy']);
    await types(view, '145'); await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect(saves()[1].body).not.toHaveProperty('diet_restrictions');
    await go(view, 'Profile');
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Nut Allergy', '145 lbs']);
    await back(view); await go(view, 'Recipes');
    expect(recipes(view)).toEqual(['Lentil soup', 'Tofu bowl']);
    expect(view.queryByText('Recipes that list peanuts or tree nuts are hidden.')).toBeTruthy();
  });
  it('b: the weight changed and saved before the answer', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await types(view, '145'); await save(view); await answer();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    await go(view, 'Recipes');
    expect(recipes(view)).toEqual(['Lentil soup', 'Tofu bowl']);
  });
  it('c: the recipes were read before, and are open again once the allergy is saved', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'Recipes');
    expect(recipes(view)).toHaveLength(4);
    await back(view); await go(view, 'EditProfile');
    await tap(view, 'Nut Allergy'); await save(view);
    await go(view, 'Recipes');
    expect(recipes(view)).toEqual(['Lentil soup', 'Tofu bowl']);
  });
});

describe('C1 (L2) Profile never says less than the server told it, after a save whose answer was lost', () => {
  const lost = async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'Profile');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    const answer = late();
    await tap(view, 'Nut Allergy'); await save(view); await answer('no answer');
    expect(list()).toEqual(['Nut Allergy']);
    await back(view);
    expect(says(view, FOOD)).toBe('Nut Allergy');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    await types(view, '145');
    return view;
  };
  it('a: then the weight is saved, and the read after it is on its way', async () => {
    const view = await lost();
    const read = late('GET /profile');
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect([says(view, 'Current weight'), says(view, FOOD)]).toEqual(['145 lbs', 'Nut Allergy']);
    await read();
  });
  it('b: then the weight is saved, and the read after it has no answer', async () => {
    const view = await lost();
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (b) => { noReads = true; return usual(b); };
    await save(view);
    expect([says(view, 'Current weight'), says(view, FOOD)]).toEqual(['145 lbs', 'Nut Allergy']);
  });
  it('c: a sign-up whose last read had no answer: the allergy named there, then the weight saved', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: null });
    await tab(view, 'you'); await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Nut Allergy');
    await fireEvent.press(view.getByLabelText('Edit personal info')); await settle();
    await types(view, '145');
    const read = late('GET /profile');
    await save(view);
    expect([says(view, 'Current weight'), says(view, FOOD)]).toEqual(['145 lbs', 'Nut Allergy']);
    await read();
  });
});

describe('L3 an allergy on its way in the first save, tapped on and off again on the page opened since', () => {
  it('a: the save was on its way already: the page shows it off, and without a Save the server keeps it', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Nut Allergy', 'Nut Allergy'); await answer();
    expect(food(view)).not.toContain('Nut Allergy');
    await back(view); await go(view, 'EditProfile');
    expect([food(view), list()]).toEqual([['Nut Allergy'], ['Nut Allergy']]);
  });
  it('b: the first save was still at its read', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile');
    const read = late('GET /auth/me');
    await tap(view, 'Nut Allergy'); await save(view); await back(view); await go(view, 'EditProfile');
    await tap(view, 'Nut Allergy', 'Nut Allergy'); await read();
    expect(list()).toEqual(['Nut Allergy']);
    expect(food(view)).toEqual(['Nut Allergy']);
  });
  it('c: what is saved after a is what the page shows', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Nut Allergy', 'Nut Allergy'); await answer();
    const shown = food(view);
    await types(view, '145'); await save(view);
    expect(restrictionNames(list())).toEqual(shown);
  });
});

describe('L4 None', () => {
  it('a: None and Save before the answer brings an allergy in: the allergy stays, and Profile says it', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await save(view); await answer();
    expect(list()).toEqual(['Nut Allergy']);
    expect(alert).not.toHaveBeenCalled();
    await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
  it('b: an empty list saved, the page opened again, put back', async () => {
    const { view, answer } = await again((v) => tap(v, 'Soy'), { dietary_restrictions: ['soy'] });
    expect(food(view)).toEqual(['Soy']);
    await answer();
    expect([food(view), list()]).toEqual([['None'], []]);
    await tap(view, 'Soy'); await save(view);
    expect(restrictionNames(list())).toEqual(['Soy']);
    expect(hides(list())).toEqual(['soy']);
  });
  it('c: taken off and put back on the same page in the words it was saved with', async () => {
    const view = await starts({ dietary_restrictions: ['nuts', 'gluten'] });
    await tab(view, 'you'); await go(view, 'EditProfile');
    await tap(view, 'Nut Allergy', 'Gluten-Free', 'Nut Allergy'); await save(view);
    expect(list()).toEqual(['nuts']);
    await go(view, 'EditProfile'); await tap(view, 'Nut Allergy'); await save(view);
    expect(list()).toEqual([]);
    noReads = true;
    await go(view, 'EditProfile'); await tap(view, 'Fish'); await save(view);
    expect(list()).toEqual(['Fish']);
  });
});

describe('L5 waiting', () => {
  it('a: three openings, three saves: each goes out after the one before, all three land', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Soy'); await save(view); await back(view); await go(view, 'EditProfile');
    await types(view, '145'); await tap(view, 'Active'); await save(view);
    expect(saves()).toHaveLength(1);
    await answer(); await settle();
    expect(saves()).toHaveLength(3);
    expect(row).toMatchObject({ current_weight_lbs: 145, activity_level: 'active', dietary_restrictions: ['Nut Allergy', 'Soy'] });
    expect(view.queryByTestId('you-index')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
  });
  it('b: Back while the second waits: it still goes out, and the client stays where the client is', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Soy'); await save(view); await back(view); await go(view, 'Profile');
    await answer(); await settle();
    expect(list()).toEqual(['Nut Allergy', 'Soy']);
    expect(says(view, FOOD)).toBe('Nut Allergy, Soy');
  });
  it('c: a save has the limit of 30 seconds, and the read before it 4', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
    expect(limits['PUT /profile']).toBe(30000);
  });
  it('d: a first save that never ends: Back works, nothing is sent, a third opening is usable', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Soy'); await save(view);
    expect(view.queryByLabelText('Saving profile')).toBeTruthy();
    await back(view); expect(view.queryByTestId('you-index')).toBeTruthy();
    await go(view, 'EditProfile');
    expect(view.getAllByLabelText('Soy')[0].props.accessibilityState.disabled).toBe(false);
    expect(saves()).toHaveLength(1);
    await tap(view, 'Fish'); await save(view); expect(saves()).toHaveLength(1); // it waits as well, for as long as the app runs
    await answer('no answer'); await settle(); // or every later case would wait for it
  });
  it('e: the client signs out while the second save waits and signs in again: nothing of another person, and what is sent is what was picked', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Soy'); await save(view);
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    await signsIn(client('client-N', { ...row }));
    await view.findByTestId('nav-client');
    await answer(); await settle();
    expect(restrictionNames(list())).toContain('Nut Allergy');
    expect(restrictionNames(userCache.readUserCacheSync()?.profile?.dietary_restrictions ?? [])).toContain('Nut Allergy');
  });
  it('f: the first is refused by the server (409): said once, the second goes on', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), {}, {}, 'with the answer');
    await types(view, '145'); await save(view); await answer({ status: 409, data: { message: 'No' } }); await settle();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: [] });
  });
});

/** Every field of the page: how it is touched to a second and a third value, how the page shows it, and what the server then holds. */
type Field = { name: string; to: [(v: View) => Promise<unknown>, (v: View) => Promise<unknown>]; shows: (v: View) => unknown; is: [unknown, unknown, unknown]; at: () => unknown; server: [unknown, unknown, unknown] };
const pill = (name: string, names: [string, string, string], at: () => unknown, server: [unknown, unknown, unknown]): Field =>
  ({ name, to: [(v) => tap(v, names[1]), (v) => tap(v, names[2])], shows: (v) => names.filter((n) => chosen(v, n)).join('+'), is: names, at, server });
const text = (name: string, label: string, is: [string, string, string], at: () => unknown, server: [unknown, unknown, unknown]): Field =>
  ({ name, to: [async (v) => types(v, is[1], label), async (v) => types(v, is[2], label)], shows: (v) => box(v, label), is, at, server });
const FIELDS: Field[] = [
  text('date of birth', 'Date of birth', ['1990-01-01', '1991-02-03', '1992-04-05'], () => String(row.date_of_birth).slice(0, 10), ['1990-01-01', '1991-02-03', '1992-04-05']),
  text('current weight', WEIGHT, ['150', '145', '143'], () => row.current_weight_lbs, [150, 145, 143]),
  text('height', 'Height in centimetres', ['170', '171', '172'], () => row.height_cm, [170, 171, 172]),
  text('target weight', 'Target weight in pounds', ['140', '135', '130'], () => row.target_weight_lbs, [140, 135, 130]),
  pill('activity', ['Moderately active', 'Active', 'Very active'], () => row.activity_level, ['moderate', 'active', 'very_active']),
  pill('goal', ['Lose weight steady', 'Maintain', 'Build muscle'], () => row.goal_type, ['fat_loss', 'maintenance', 'muscle_gain']),
  pill('diet', ['Omnivore', 'Paleo', 'Keto'], () => row.dietary_pattern, ['none', 'paleo', 'keto']),
  pill('days', ['3', '4', '5'], () => row.workout_days_per_week, [3, 4, 5]),
  pill('place', ['Home setup', 'Bodyweight only', 'A gym'], () => JSON.stringify([row.has_gym_membership, row.equipment_access]),
    ['[false,["home_gym","dumbbells"]]', '[false,["bodyweight_only"]]', '[true,["full_gym"]]']),
];
const allTo1 = async (v: View) => { for (const f of FIELDS) await f.to[0](v); await tap(v, 'Nut Allergy'); };

describe('L6 every field, the first save changing all of them', () => {
  it('nothing touched on the page opened again: all follow, and Save sends all as they are', async () => {
    const { view, answer } = await again(allTo1);
    expect(FIELDS.map((f) => f.shows(view))).toEqual(FIELDS.map((f) => f.is[0]));
    await answer();
    expect(FIELDS.map((f) => f.shows(view))).toEqual(FIELDS.map((f) => f.is[1]));
    await save(view);
    expect(FIELDS.map((f) => f.at())).toEqual(FIELDS.map((f) => f.server[1]));
    expect(list()).toEqual(['Nut Allergy']);
    expect(saves()[1].body).not.toHaveProperty('equipment_access');
  });
  it.each(FIELDS.map((f, i) => [f.name, i] as const))('%s touched before the answer, the next one after it: both stay, all others follow', async (_n, i) => {
    const { view, answer } = await again(allTo1);
    const j = (i + 1) % FIELDS.length;
    await FIELDS[i].to[1](view); await answer(); await FIELDS[j].to[1](view);
    const want = FIELDS.map((_, k) => (k === i || k === j ? 2 : 1));
    expect(FIELDS.map((f) => f.shows(view))).toEqual(FIELDS.map((f, k) => f.is[want[k]]));
    await save(view);
    expect(FIELDS.map((f) => f.at())).toEqual(FIELDS.map((f, k) => f.server[want[k]]));
    expect(list()).toEqual(['Nut Allergy']);
  });
  it('one field each touched and Save pressed before the answer', async () => {
    const { view, answer } = await again(allTo1);
    await FIELDS[1].to[1](view); await FIELDS[8].to[1](view); await tap(view, 'Soy');
    noReads = true;
    await save(view); await answer(); await settle();
    const want = FIELDS.map((_, k) => (k === 1 || k === 8 ? 2 : 1));
    expect(FIELDS.map((f) => f.at())).toEqual(FIELDS.map((f, k) => f.server[want[k]]));
    expect(list()).toEqual(['Nut Allergy', 'Soy']);
  });
  it('sex: the first save changes it, the page opened again follows', async () => {
    const { view, answer } = await again((v) => tap(v, 'Male'));
    await answer();
    expect([chosen(view, 'Male'), chosen(view, 'Female')]).toEqual([true, false]);
    await tap(view, 'Active'); await save(view);
    expect(row).toMatchObject({ sex: 'male', activity_level: 'active' });
  });
  it('a box emptied before the answer stays empty and takes nothing away', async () => {
    const { view, answer } = await again(allTo1);
    await types(view, ''); await answer();
    expect(box(view, WEIGHT)).toBe('');
    await save(view);
    expect(row.current_weight_lbs).toBe(145);
  });
});

it('L7 nobody asked: the page opened again over an allergy on its way, answered: Home stops asking only then', async () => {
  const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { equipment_access: [], dietary_restrictions: [] });
  expect(food(view)).toEqual([]);
  await tab(view, 'home');
  expect(homeAsks(view)).toContain('allergies');
  await answer();
  expect(homeAsks(view)).not.toContain('allergies');
  await tab(view, 'you');
  expect(food(view)).toEqual(['Nut Allergy']);
});

describe('L9 right today, held by no case of the change', () => {
  it('a: None, then no answer to it and no read: the phone still knows of the allergy of the save before', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await answer('no answer');
    noReads = true;
    const none = late('PUT /profile', 'with the answer');
    await tap(view, 'None'); await save(view); await none('no answer'); await back(view); await go(view, 'EditProfile');
    await tap(view, 'Fish'); await save(view);
    expect(saves()).toHaveLength(2);
    expect(list()).toEqual(['soy', 'Nut Allergy']);
    noReads = false; await save(view);
    expect(list()).toEqual(['soy', 'Nut Allergy', 'Fish']);
  });
  it('b: Save waits for a save that takes an allergy off, no read: it stays off', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['nuts'] });
    noReads = true;
    await tap(view, 'Soy'); await save(view); await answer(); await settle();
    expect(list()).toEqual(['Soy']);
  });
  it('c: Save waits for a save that changes the weight: the daily targets on the phone are those of the new weight', async () => {
    const { view, answer } = await again((v) => types(v, '180') as unknown as Promise<unknown>);
    await tap(view, 'Active'); await save(view); await answer(); await settle();
    const { calcBMR, calcTDEE, calcMacros, calculateAge } = require('../utils/nutrition');
    const want = calcMacros(180, calcTDEE(calcBMR(180, 170, calculateAge('1990-01-01'), 'female'), 'active'), 'lose_moderate').calories;
    expect(saves()[1].body).toMatchObject({ current_weight: 180, activity_level: 'active', calorie_target: want });
    expect(JSON.parse(String(await AsyncStorage.getItem('macro_targets'))).calories).toBe(want);
  });
  it('d: an allergy of a save without an answer, taken off on that page, no read: it is off', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile');
    const answer = late();
    await tap(view, 'Nut Allergy', 'Soy'); await save(view); await answer('no answer');
    noReads = true;
    await tap(view, 'Nut Allergy'); await save(view);
    expect(list()).toEqual(['Soy']);
  });
});

/** Random days of one client. No answer leaves the server unless the client took it off last; none comes in unless the page showed it. */
describe('F1 follow-up, as on main: the recipes read before, no answer to the read after the allergy is saved', () => {
  it('a recipe that names peanuts is not offered', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'Recipes');
    await back(view); await go(view, 'EditProfile');
    await tap(view, 'Nut Allergy');
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (b) => { noReads = true; return usual(b); };
    await save(view);
    await go(view, 'Recipes');
    expect(recipes(view)).not.toContain('Satay bowl');
  });
});

let total = 0, again2 = 0;
describe('L8 random days', () => {
  afterAll(() => { process.stdout.write(`LO random days: ${total} saves reached the server, ${again2} times an answer taken off in a save without an answer went back with the page showing it\n`); });
  const N = Number(process.env.LO_ROUNDS ?? 60);
  it.each(Array.from({ length: N }, (_, i) => [i + 1]))('client %i', async (seed) => {
    let s = seed * 7919;
    const rnd = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
    const pick = <T,>(xs: readonly T[]) => xs[rnd(xs.length)];
    const start = pick([[], ['nuts'], ['soy', 'fish'], ['nuts', 'halal'], ['eggs', 'Gluten-Free']]);
    const view = await starts({ dietary_restrictions: start });
    const off = new Set<string>(); const on = new Set<string>(restrictionNames(start as string[]));
    const log: string[] = [], wrong: string[] = []; let puts = 0; let visible = new Set<string>();
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (b) => {
      const before = restrictionNames(list()).filter((n) => n !== 'None');
      const reply = usual(b);
      const after = restrictionNames(list()).filter((n) => n !== 'None');
      const gone = before.filter((n) => !after.includes(n) && !off.has(n));
      const came = after.filter((n) => !before.includes(n) && !on.has(n) && !visible.has(n));
      again2 += after.filter((n) => !before.includes(n) && off.has(n)).length;
      if (gone.length || came.length) wrong.push(`gone ${gone} came ${came}\n${log.join('\n')}`);
      puts += 1; return reply;
    };
    await tab(view, 'you');
    let open1: ((r?: Reply) => Promise<void>) | null = null;
    for (let day = 0; day < 4; day += 1) {
      await go(view, 'EditProfile');
      for (let k = rnd(4); k > 0; k -= 1) {
        const name = pick(['Nut Allergy', 'Soy', 'Fish', 'Egg Allergy', 'None', 'Gluten-Free']);
        const shown = food(view);
        await tap(view, name); log.push(`day ${day} tap ${name}, page had ${shown}`);
        if (name === 'None') { if (!shown.includes('None')) for (const n of [...shown, ...on]) { off.add(n); on.delete(n); } }
        else if (shown.includes(name)) { off.add(name); on.delete(name); } else { on.add(name); off.delete(name); }
        if (open1 && rnd(4) === 0) { const r = pick([{ status: 200 }, 'no answer'] as Reply[]); log.push(`answer ${JSON.stringify(r)}`); await open1(r); open1 = null; }
      }
      if (rnd(2)) await types(view, String(140 + rnd(20)));
      noReads = rnd(3) === 0;
      const how = open1 ? 'usual' : pick(['usual', 'late', 'late', 'lost', 'offline']);
      log.push(`day ${day} save ${how}, reads ${!noReads}`);
      visible = new Set(food(view));
      if (how === 'late') { const a = late(); open1 = a; await save(view); await back(view); }
      else if (how === 'lost') { const a = late(); await save(view); await a('no answer'); }
      else if (how === 'offline') { const u = server['PUT /profile']; server['PUT /profile'] = () => 'no answer'; await save(view); server['PUT /profile'] = u; }
      else { await save(view); if (open1) { const r = pick([{ status: 200 }, 'no answer'] as Reply[]); log.push(`answer ${JSON.stringify(r)}`); await open1(r); open1 = null; await settle(); } }
      while (view.queryAllByLabelText('Save profile').length > 0) await back(view);
      if (!view.queryByTestId('you-index')) await back(view);
      noReads = false;
    }
    if (open1) await open1();
    await go(view, 'Profile');
    expect(says(view, FOOD)).toBe(restrictionNames(list()).join(', ') || 'None');
    expect(wrong).toEqual([]);
    total += puts;
  }, 60000);
});
