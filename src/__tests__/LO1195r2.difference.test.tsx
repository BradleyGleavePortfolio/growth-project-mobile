/**
 * LO audit, round 2, of growth-project-mobile#1195: what fix round 1 changed since c390b5b9, met by a client on one bar of signal. The real
 * pages in real tabs and stacks; the server is a stand-in that keeps the row as growth-project-backend does. Red at
 * 81512f12, 8 of 53: "place in a save whose answer is lost", "the goal", "race" (three notes), the three of Q named "as on main", and the two
 * of D, which lie outside this change and are red on main too. All others hold what is right.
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
import { keepOnboardingDone, noteOnboardingShown, restoreOnboardingDoneAtSignIn } from '../lib/profileOnboarding';
import { buildProfileRows } from '../screens/client/profileDisplay';
import { extractClientDietaryRestrictions } from '../utils/coach/clientSafetyContext';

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
let people = 0, who = '';
async function starts(over: object = {}, onPhone: object = {}) {
  who = `client-${++people}`; // what Edit profile keeps in mind of a save without an answer is one person's
  row = { ...ROW, ...over };
  noReads = false;
  limits = {};
  server['GET /auth/me'] = () => (noReads ? 'no answer' : { status: 200, data: client(who, { ...row }) });
  server['GET /profile'] = () => (noReads ? 'no answer' : { status: 200, data: { ...row } });
  server['PUT /profile'] = (body) => { lands(body); return { status: 200 }; };
  server['GET /recipes'] = () => (noReads ? 'no answer' : { status: 200, data: RECIPES.filter(([, , a]) => !a.some((x) => hides(list()).includes(x)))
    .map(([id, title, allergens]) => ({ id, title, allergens, allergens_declared: true, tags: [], ingredients: [], instructions: [], prep_time_min: 5, cook_time_min: 5, servings: 1, calories: 400, protein: 20, carbs: 30, fat: 10 })) });
  server['GET /recipes/allergens'] = () => (noReads ? 'no answer' : { status: 200, data: { allergens: [], your_allergens: hides(list()) } });
  await signsIn(client(who, { ...row, ...onPhone }));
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

const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };
const onProfile = async (over: object = {}, onPhone: object = {}) => { const view = await starts(over, onPhone); await tab(view, 'you'); await go(view, 'Profile'); return view; };
const LABELS = ['Sex', 'Date of birth', 'Height', 'Current weight', 'Target weight', 'Activity level', 'Diet', FOOD, 'Workout days', 'Equipment'];
const shows = (view: View) => Object.fromEntries(LABELS.map((l) => [l, says(view, l)]));
const held = () => Object.fromEntries(buildProfileRows(null, { ...row }).filter((r) => LABELS.includes(r.label)).map((r) => [r.label, r.value]));
/** From Profile: a save that reaches the server and whose answer is lost; Back on Profile, which reads the row. */
async function lost(view: View, change: (v: View) => Promise<unknown>) {
  await edits(view);
  const answer = late();
  await change(view); await save(view); await answer('no answer'); await back(view);
}
/** From Profile: a save that goes through, and no read after it has an answer. */
async function savedNoRead(view: View, change: (v: View) => Promise<unknown>) {
  await edits(view); await change(view);
  const usual = server['PUT /profile'];
  server['PUT /profile'] = (b) => { server['PUT /profile'] = usual; noReads = true; return usual(b); };
  await save(view); await settle();
}
const CHANGES: [string, (v: View) => Promise<unknown>][] = [
  ['sex', (v) => tap(v, 'Male')], ['date of birth', async (v) => types(v, '1991-02-03', 'Date of birth')], ['weight', async (v) => types(v, '145')],
  ['height', async (v) => types(v, '171', 'Height in centimetres')], ['target', async (v) => types(v, '135', 'Target weight in pounds')],
  ['activity', (v) => tap(v, 'Active')], ['diet', (v) => tap(v, 'Paleo')], ['an allergy', (v) => tap(v, 'Nut Allergy')], ['days', (v) => tap(v, '5')],
  ['place', (v) => tap(v, 'Bodyweight only')], ['None', (v) => tap(v, 'None')], ['an allergy off', (v) => tap(v, 'Soy')],
];

describe('P Profile after a save', () => {
  it.each(CHANGES)('%s in a save whose answer is lost, read by Profile, then the next save and no read: every line says what the server holds', async (name, change) => {
    const view = await onProfile({ dietary_restrictions: ['soy'] });
    await lost(view, change);
    expect(shows(view)).toEqual(held());
    await savedNoRead(view, name === 'activity' ? async (v) => types(v, '144') : (v) => tap(v, 'Very active'));
    expect(shows(view)).toEqual(held());
    expect([saves().length, noReads]).toEqual([2, true]);
  });
  it.each(CHANGES)('%s saved and answered, no read after it: every line says what the server holds, and so after two more such saves', async (_name, change) => {
    const view = await onProfile({ dietary_restrictions: ['soy', 'eggs'] });
    await savedNoRead(view, change);
    expect(shows(view)).toEqual(held());
    await savedNoRead(view, (v) => tap(v, 'Fish'));
    await savedNoRead(view, (v) => tap(v, 'Fish'));
    expect(shows(view)).toEqual(held());
  });
  it('the only allergy taken off in a good save, no read: it is off on Profile', async () => {
    const view = await onProfile({ dietary_restrictions: ['nuts'] });
    await savedNoRead(view, (v) => tap(v, 'Nut Allergy'));
    expect([list(), says(view, FOOD)]).toEqual([[], 'None']);
  });
  it('an allergy taken off in a save that is refused: it stays, as on the server', async () => {
    const view = await onProfile({ dietary_restrictions: ['nuts'] });
    await edits(view); await tap(view, 'Nut Allergy');
    const answer = late('PUT /profile', 'with the answer');
    await save(view); await answer({ status: 409, data: { message: 'No' } }); await back(view);
    expect([list(), says(view, FOOD)]).toEqual([['nuts'], 'Nut Allergy']);
  });
  it('a sign-up without a read, Profile read once, two saves without a read: nothing it had read is lost', async () => {
    const view = await starts({ dietary_restrictions: ['nuts', 'halal'] });
    const me = userCache.readUserCacheSync() as CurrentUser;
    await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); });
    await tab(view, 'you'); await go(view, 'Profile');
    await savedNoRead(view, async (v) => types(v, '145'));
    expect(shows(view)).toEqual(held());
    noReads = false;
    await savedNoRead(view, (v) => tap(v, 'Fish'));
    expect(shows(view)).toEqual(held());
    expect(list()).toEqual(['nuts', 'halal', 'Fish']);
  });
  it('the goal said at sign-up has no pace: after a save of the weight, no read, Profile names none', async () => {
    const view = await onProfile();
    expect(says(view, 'Goal')).toBe('Lose weight');
    await savedNoRead(view, async (v) => types(v, '145'));
    expect(says(view, 'Goal')).toBe('Lose weight');
  });
  it('a slow read from before the save is answered after it: the save stands, the rest is the row', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] });
    await tab(view, 'you'); await go(view, 'EditProfile');
    const put = late('PUT /profile', 'with the answer');
    await tap(view, 'Nut Allergy'); await save(view); await back(view);
    row = { ...row, height_cm: 171 }; // changed on another phone, not known here
    const read = late('GET /profile'); // the row from before the save
    await go(view, 'Profile');
    await put();
    expect(says(view, FOOD)).toBe('Soy, Nut Allergy');
    await read();
    expect([says(view, FOOD), list()]).toEqual(['Soy, Nut Allergy', ['soy', 'Nut Allergy']]);
  });
  it('race: two saves in a row, the second loses its answer, and one slow read began before the first was answered', async () => {
    const view = await onProfile({});
    await edits(view);
    const first = late('PUT /profile', 'with the answer');
    await tap(view, 'Nut Allergy'); await save(view); await back(view); await edits(view);
    await tap(view, 'Fish'); await save(view); await back(view);
    // Profile is in front: its read is answered only once both saves are on the server.
    const usual = server['GET /profile'];
    let read: () => void = () => undefined;
    server['GET /profile'] = () => { server['GET /profile'] = usual; return new Promise((resolve) => { read = () => resolve({ status: 200, data: { ...row } }); }); };
    await tab(view, 'home'); await tab(view, 'you');
    const put = server['PUT /profile'];
    server['PUT /profile'] = put; // the first one is held by late()
    const lands2 = (b: Record<string, unknown>) => { lands(b); return 'no answer' as const; };
    server['PUT /profile'] = lands2;
    await first(); await settle();
    expect(list()).toEqual(['Nut Allergy', 'Fish']);
    await act(async () => read()); await settle();
    expect(says(view, FOOD)).toBe('Nut Allergy, Fish');
  });
  it('another person signs in while the first one\'s save is on its way: neither page nor row of the second has it', async () => {
    const view = await onProfile({});
    await edits(view);
    const put = late('PUT /profile', 'with the answer');
    await tap(view, 'Nut Allergy'); await save(view); await back(view);
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    const other = { ...ROW, dietary_restrictions: ['soy'] };
    server['GET /auth/me'] = () => ({ status: 200, data: client('client-other', other) });
    server['GET /profile'] = () => ({ status: 200, data: other });
    await signsIn(client('client-other', other));
    await view.findByTestId('nav-client');
    await tab(view, 'you'); await go(view, 'Profile');
    await put();
    expect(says(view, FOOD)).toBe('Soy');
    expect(userCache.readUserCacheSync()?.profile?.dietary_restrictions).toEqual(['soy']);
  });
  it('nobody asked: the weight saved, no read: Profile says Not set, not None, and Home still asks', async () => {
    const view = await onProfile({ equipment_access: [] });
    await savedNoRead(view, async (v) => types(v, '145'));
    expect(says(view, FOOD)).toBe('Not set');
    await tab(view, 'home');
    expect(homeAsks(view)).toContain('allergies');
  });
  it('the page left open under its tab: opened empty, the data arrive, another tab and back: nothing says "none" while the read runs', async () => {
    server['GET /me/macros/current'] = () => ({ status: 200, data: null });
    const view = await starts({ dietary_restrictions: [], equipment_access: [], macro_target_calories: null });
    await tab(view, 'you'); await go(view, 'Profile');
    expect(says(view, FOOD)).toBe('Not set');
    row = { ...row, dietary_restrictions: ['nuts'] };
    const read = late('GET /profile');
    await tab(view, 'home'); await tab(view, 'you');
    expect(says(view, FOOD)).toBe('Not set');
    await read();
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
});

describe('N None pressed, then an allergy that lands', () => {
  /** Nut Allergy on its way; the page opened again, None and 145 lbs, Save pressed. */
  const waiting = async (over: object = { dietary_restrictions: ['soy'] }) => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), over);
    await tap(view, 'None'); await types(view, '145'); await save(view);
    expect(view.queryByLabelText('Saving profile')).toBeTruthy();
    return { view, answer };
  };
  it('None tapped once more and Save: None is saved, the weight too, the page closes', async () => {
    const { view, answer } = await waiting();
    await answer();
    expect([saves().length, food(view)]).toEqual([1, ['Nut Allergy']]);
    await tap(view, 'None'); expect(food(view)).toEqual(['None']);
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['None'] });
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it('the next Save without a read goes out with what stands there', async () => {
    const { view, answer } = await waiting();
    await answer(); noReads = true;
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect(alert).not.toHaveBeenCalled();
  });
  it('the next Save is refused, then goes through: the page can always be saved', async () => {
    const { view, answer } = await waiting();
    await answer();
    const put = late('PUT /profile', 'with the answer');
    await save(view); await put({ status: 409, data: { message: 'No' } });
    expect(view.queryByLabelText('Save profile')).toBeTruthy();
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
  });
  it.each([['has no answer', 'no answer'], ['is refused', { status: 409, data: { message: 'No' } }]] as [string, Reply][])('the first save %s: None goes out, since nothing else came in', async (_n, r) => {
    const { view, answer } = await (async () => { const a = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] }, {}, 'with the answer'); await tap(a.view, 'None'); await types(a.view, '145'); await save(a.view); return a; })();
    await answer(r); await settle();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['None'] });
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it('the first save changes the weight alone: None goes out', async () => {
    const { view, answer } = await again(async (v) => types(v, '148'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await save(view); await answer(); await settle();
    expect(row).toMatchObject({ current_weight_lbs: 148, dietary_restrictions: ['None'] });
  });
  it('the first save takes one of two off: None goes out for the other', async () => {
    const { view, answer } = await again((v) => tap(v, 'Soy'), { dietary_restrictions: ['soy', 'nuts'] });
    await tap(view, 'None'); await save(view); await answer(); await settle();
    expect(list()).toEqual(['None']);
  });
  it('twice in a row: the page of the third opening gives way as well, and can be saved', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'Fish'); await save(view); await back(view); await go(view, 'EditProfile'); // the second waits for the first
    await tap(view, 'None'); await save(view); // the third waits for both
    await answer(); await settle();
    expect([saves().length, list()]).toEqual([2, ['soy', 'Nut Allergy', 'Fish']]);
    expect(food(view)).toEqual(['Nut Allergy', 'Fish']);
    await tap(view, 'None'); await save(view);
    expect(list()).toEqual(['None']);
  });
  it('another tab in front when the answer lands: nothing is sent, and the page keeps all of it for the client who comes back', async () => {
    const { view, answer } = await waiting();
    await tab(view, 'home'); await answer();
    expect([saves().length, row.current_weight_lbs]).toEqual([1, 150]);
    await tab(view, 'you');
    expect([food(view), box(view, WEIGHT)]).toEqual([['Nut Allergy'], '145']);
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
  });
  it('Back to Profile while it waits: the weight and the allergy, on the server and on the page', async () => {
    const view = await onProfile({ dietary_restrictions: ['soy'] });
    await edits(view);
    const answer = late();
    await tap(view, 'Nut Allergy'); await save(view); await back(view); await edits(view);
    await tap(view, 'None'); await types(view, '145'); await save(view); await back(view);
    await answer(); await settle();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Nut Allergy', '145 lbs']);
  });
  it('signed out while it waits: nothing is sent and nothing moves', async () => {
    const { view, answer } = await waiting();
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    await answer();
    expect(saves()).toHaveLength(1);
  });
});

describe('C the coach\'s file and the client\'s own Profile go by one rule', () => {
  const ways: Record<string, unknown>[] = [];
  for (const onboardingCompleted of [true, false, null]) for (const dietary_pattern of ['none', 'vegan', null]) for (const equipment_access of [[], ['full_gym'], ['bodyweight_only']]) for (const has_gym_membership of [true, false])
    for (const dietary_restrictions of [[], ['nuts'], ['None'], ['Nut Allergy', 'halal'], null, undefined]) ways.push({ ...ROW, onboardingCompleted, dietary_pattern, equipment_access, has_gym_membership, dietary_restrictions });
  it(`${ways.length} rows: "Not asked" where Profile says "Not set", none where it says None, else the same answers`, () => {
    for (const way of ways) {
      const mine = buildProfileRows(null, way as never).find((r) => r.label === FOOD)?.value;
      const coach = extractClientDietaryRestrictions(way);
      const says2 = coach === undefined ? 'Not set' : restrictionNames(coach).join(', ') || 'None';
      expect([JSON.stringify(way), says2]).toEqual([JSON.stringify(way), mine]);
    }
  });
});

/** What is left of a run of the app when it starts again: the copy on the phone. What Edit profile had in mind goes with another person's save. */
async function startsAgain(view: View) {
  const copy = JSON.parse(JSON.stringify(userCache.readUserCacheSync())) as CurrentUser, kept = row, me = server['GET /auth/me'];
  const other = client('client-between', { ...ROW });
  server['GET /auth/me'] = () => ({ status: 200, data: other });
  await act(async () => { await signOut(); }); await view.findByTestId('nav-auth');
  await signsIn(other); await view.findByTestId('nav-client');
  await tab(view, 'you'); await go(view, 'EditProfile'); await types(view, '151'); await save(view);
  await act(async () => { await signOut(); }); await view.findByTestId('nav-auth');
  row = kept; server['GET /auth/me'] = me;
  await signsIn(copy); await view.findByTestId('nav-client');
}

describe('Q Profile opened anew: the question of the operator', () => {
  const lostThenAway = async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile');
    const answer = late();
    await tap(view, 'Nut Allergy'); await save(view); await answer('no answer'); await back(view);
    return view;
  };
  it('as on main: a lost answer, Profile opened anew: what it says until the read is answered, and after it', async () => {
    const view = await lostThenAway();
    const read = late('GET /profile');
    await go(view, 'Profile');
    const before = says(view, FOOD);
    await read();
    expect(says(view, FOOD)).toBe('Nut Allergy');
    expect(before).not.toBe('None');
  });
  it('as on main: read once and right, Back, opened again with no signal', async () => {
    const view = await lostThenAway();
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Nut Allergy');
    await back(view); noReads = true; await go(view, 'Profile');
    expect(says(view, FOOD)).not.toBe('None');
  });
  it('acted on in the same run of the app: Soy tapped on Edit profile, no read: nothing is sent, the allergy stays', async () => {
    const view = await lostThenAway();
    noReads = true; await go(view, 'Profile');
    await edits(view); await tap(view, 'Soy'); await save(view);
    expect([list(), saves().length]).toEqual([['Nut Allergy'], 1]);
    expect(alert).toHaveBeenCalled();
  });
  it('acted on with a read: Soy tapped: both are saved', async () => {
    const view = await lostThenAway();
    await go(view, 'Profile'); await edits(view);
    expect(food(view)).toEqual(['None']); // Profile has just said Nut Allergy
    await tap(view, 'Soy'); await save(view);
    expect(list()).toEqual(['Nut Allergy', 'Soy']);
  });
  it('as on main: the app started again since the lost answer, Soy tapped, the read has no answer and the save goes through: the allergy must stay', async () => {
    const view = await lostThenAway();
    await go(view, 'Profile'); expect(says(view, FOOD)).toBe('Nut Allergy'); await back(view); // the client is told that it is there
    await startsAgain(view);
    await tab(view, 'you'); await go(view, 'EditProfile');
    expect(food(view)).toEqual(['None']);
    noReads = true;
    await tap(view, 'Soy'); await save(view);
    expect(list()).toContain('Nut Allergy');
  });
  it('a sign-up whose last read failed, opened anew: "Not set", never None', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    const me = userCache.readUserCacheSync() as CurrentUser;
    await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); });
    noReads = true;
    await tab(view, 'you'); await go(view, 'Profile');
    expect(says(view, FOOD)).not.toBe('None');
    await edits(view); await tap(view, 'Soy'); await save(view);
    expect([list(), saves().length]).toEqual([['nuts'], 0]);
  });
});

describe('D outside this change, as on main: the date of birth after a sign-in', () => {
  /** The server's row carries the date as it is stored: 1990-01-01T00:00:00.000Z. */
  const signedIn = async (how: () => Promise<unknown>) => { const view = await starts(); await act(async () => { await how(); }); await tab(view, 'you'); await go(view, 'EditProfile'); return view; };
  const WAYS: [string, () => Promise<unknown>][] = [
    ['a sign-in (restoreOnboardingDoneAtSignIn, as LoginScreen calls it)', () => restoreOnboardingDoneAtSignIn({ id: who, role: 'student', profile: { onboardingCompleted: true } })],
    ['the end of sign-up (keepOnboardingDone, as RootNavigator calls it)', () => { noteOnboardingShown(who); return keepOnboardingDone(who); }],
  ];
  it.each(WAYS)('%s: Nut Allergy tapped and Save pressed: it is saved', async (_n, how) => {
    const view = await signedIn(how);
    await tap(view, 'Nut Allergy'); await save(view);
    expect({ sent: saves().length, server: list(), box: view.queryByLabelText('Date of birth')?.props.value ?? 'closed', said: view.queryAllByText(/^Enter a date/).length, dialogs: alert.mock.calls.length })
      .toEqual({ sent: 1, server: ['Nut Allergy'], box: 'closed', said: 0, dialogs: 0 });
  });
});
