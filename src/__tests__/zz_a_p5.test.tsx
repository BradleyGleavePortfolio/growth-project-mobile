/**
 * PROFILE-REOPEN-M: Edit profile, opened again while a save still runs, follows the copy on the phone and never writes
 * back what that save changed. The real pages in real tabs and stacks, with the real copy; the server is a stand-in that
 * keeps the row as growth-project-backend does (src/profile/profile.service.ts). A1 to A4 and the lost read of Profile
 * are from the LO audit of growth-project-mobile#1162, "one client, two openings" and "a failed save" from the LS audit;
 * G1 to G7 and the cases of what Profile says after a lost answer are from both audits of growth-project-mobile#1195.
 */
const mockSecure: Record<string, string | null> = {};
const mockStack: Record<string, any> = {};
jest.mock('../screens/client/ProfileScreen', () => jest.requireActual('../screens/client/ProfileScreen.p5'));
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
const threeAnswers = async (view: View) => { await tap(view, 'Bodyweight only', 'Nut Allergy'); await types(view, '145'); };
const SAVED = { current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'], equipment_access: ['bodyweight_only'] };
import { restrictionNames } from '../lib/foodRestrictions';

/* LS lens, round 2 of growth-project-mobile#1195: cases of this seat, on the same real pages. */
const FOOD = 'Allergies and restrictions';
const opens = async (view: View) => { await tab(view, 'you'); await go(view, 'Profile'); };
const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };
const thin = async () => { const me = userCache.readUserCacheSync() as CurrentUser; await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); }); };
/** Edit profile straight from the You page; a save on its way; Back; Profile opened for the first time. */
const anew = async (first: (v: View) => Promise<unknown>, reaches: 'at once' | 'with the answer', over: object = {}, onPhone: object = {}) => {
  const view = await starts(over, onPhone);
  await tab(view, 'you'); await go(view, 'EditProfile');
  const answer = late('PUT /profile', reaches);
  await first(view); await save(view); await back(view);
  return { view, answer };
};

describe('P Profile', () => {
  it.each(['before', 'after', 'never'])('P1 opened for the first time while a save runs, its read (the old row) answered %s that save: the allergy stands there', async (when) => {
    const { view, answer } = await anew((v) => tap(v, 'Nut Allergy'), 'with the answer');
    const read = late('GET /profile');
    if (when === 'never') noReads = true;
    await go(view, 'Profile');
    if (when === 'before') await read();
    await answer();
    if (when === 'after') await read();
    if (when === 'never') await read('no answer');
    expect([row.dietary_restrictions, says(view, FOOD)]).toEqual([['Nut Allergy'], 'Nut Allergy']);
  });
  it('P2 two saves answered while one slow read of the row before both is on its way: both stand', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] });
    await opens(view); await edits(view);
    const one = late('PUT /profile', 'with the answer');
    await tap(view, 'Nut Allergy'); await save(view); await back(view); await edits(view);
    await types(view, '141'); await tap(view, 'Fish'); await save(view);
    const read = late('GET /profile');
    await back(view);
    const old = { ...row };
    await one(); await settle();
    expect(row).toMatchObject({ current_weight_lbs: 141, dietary_restrictions: ['soy', 'Nut Allergy', 'Fish'] });
    await read({ status: 200, data: old });
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Soy, Nut Allergy, Fish', '141 lbs']);
  });
  it('P3 an allergy taken off in a save whose answer was lost, read by Profile as gone: it does not come back with the next save, though the phone still has it', async () => {
    const view = await starts({ dietary_restrictions: ['nuts', 'soy'] });
    await opens(view); await edits(view);
    const lost = late();
    await tap(view, 'Nut Allergy'); await save(view); await lost('no answer'); await back(view);
    expect([row.dietary_restrictions, says(view, FOOD)]).toEqual([['soy'], 'Soy']);
    await edits(view); await types(view, '145');
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (body) => { noReads = true; return usual(body); };
    await save(view);
    expect([row.dietary_restrictions, says(view, FOOD), says(view, 'Current weight')]).toEqual([['soy'], 'Soy', '145 lbs']);
  });
  it('P4 taken off in a good save, then three reads without an answer, a save of the weight, and the page left and met again: it stays off; and what is read then stands', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    await opens(view); await edits(view);
    await tap(view, 'Nut Allergy');
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (body) => { noReads = true; return usual(body); };
    await save(view);
    // no read before that save either: the list goes on from the phone
    expect(says(view, FOOD)).toBe('None');
    for (const _ of [1, 2]) { await tab(view, 'home'); await tab(view, 'you'); expect(says(view, FOOD)).toBe('None'); }
    await edits(view); await types(view, '149'); await save(view);
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['None', '149 lbs']);
    noReads = false; row = { ...row, dietary_restrictions: ['Egg Allergy'] };
    await tab(view, 'home'); await tab(view, 'you');
    expect(says(view, FOOD)).toBe('Egg Allergy');
  });
  it('P5 signed out while a save runs under Profile, another person in, whose reads have no answer: only that person, also when the late answer comes', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] });
    await opens(view); await edits(view);
    const answer = late();
    await tap(view, 'Nut Allergy'); await save(view); await back(view);
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    const next = client('client-Z', { ...ROW, current_weight_lbs: 190, dietary_restrictions: ['fish'] });
    server['GET /auth/me'] = () => ({ status: 200, data: next });
    await signsIn(next); await view.findByTestId('nav-client');
    noReads = true;
    await opens(view);
    const shown = () => [says(view, FOOD), says(view, 'Current weight')];
    expect(shown()).toEqual(['Fish', '190 lbs']);
    await answer();
    expect(shown()).toEqual(['Fish', '190 lbs']);
  });
  it('P6 a sign-up whose last read failed: a place, a diet and an activity saved one after another, reads failing: nothing Profile had read turns to Not set', async () => {
    const view = await starts({ dietary_restrictions: ['nuts', 'halal'] });
    await thin(); await opens(view);
    const all = () => ['Sex', 'Date of birth', 'Height', 'Current weight', 'Target weight', 'Activity level', 'Goal', 'Diet', FOOD, 'Workout days', 'Equipment'].map((l) => says(view, l));
    const before = all();
    expect(before).not.toContain('Not set');
    noReads = true;
    for (const [name, at] of [['Bodyweight only', 10], ['Keto', 7], ['Active', 5]] as const) {
      await edits(view); await tap(view, name); await save(view);
      before[at] = name;
      expect(all()).toEqual(before);
    }
  });
  it('P7 the read is refused (500) and then a page of a hotel, then no answer: never less than was read', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await opens(view);
    expect(says(view, FOOD)).toBe('Nut Allergy');
    for (const bad of [{ status: 500 }, { status: 200, data: '<html>' }, 'no answer'] as Reply[]) {
      const usual = server['GET /profile']; server['GET /profile'] = () => bad;
      await tab(view, 'home'); await tab(view, 'you');
      expect(says(view, FOOD)).toBe('Nut Allergy');
      server['GET /profile'] = usual;
    }
  });
});

describe('E None under a waiting save', () => {
  const held = async (over: object = { dietary_restrictions: ['soy'] }) => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), over);
    await tap(view, 'None'); await types(view, '145'); await save(view); await answer();
    return view;
  };
  it.each([false, true])('E1 the page after it is alive: every choice and box on, the next Save goes out (reads failing: %s)', async (failing) => {
    const view = await held();
    noReads = failing;
    expect(saves()).toHaveLength(1);
    for (const n of ['None', 'Nut Allergy', 'Soy', 'Active']) expect(view.getAllByLabelText(n)[0].props.accessibilityState?.disabled).not.toBe(true);
    expect(view.getByLabelText(WEIGHT).props.editable).not.toBe(false);
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it.each([false, true])('E2 None tapped again and Save: None is saved (reads failing: %s)', async (failing) => {
    const view = await held();
    noReads = failing;
    await tap(view, 'None'); await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['None'] });
  });
  it('E3 the allergy that came in, tapped off, and Save: no allergy left', async () => {
    const view = await held();
    await tap(view, 'Nut Allergy'); await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145 });
    expect(hides(row.dietary_restrictions as string[])).toEqual([]);
  });
  it('E4 the first save took the only allergy off: None goes out, nothing is held', async () => {
    const { view, answer } = await again((v) => tap(v, 'Soy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await save(view); await answer();
    expect([saves().length, row.dietary_restrictions]).toEqual([2, ['None']]);
  });
  it.each(['no answer', { status: 500 }] as Reply[])('E5 the first save gets %j: None goes out', async (end) => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] }, {}, 'with the answer');
    await tap(view, 'None'); await save(view); await answer(end);
    expect([saves().length, row.dietary_restrictions]).toEqual([2, ['None']]);
  });
  it('E6 another tab in front when the allergy comes in: the page is there with all that was typed, and the next Save sends it', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await types(view, '145'); await save(view);
    await tab(view, 'home'); await answer(); await tab(view, 'you');
    expect([saves().length, weight(view), chosen(view, 'Nut Allergy'), chosen(view, 'None')]).toEqual([1, '145', true, false]);
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
  });
  it('E7 a third opening behind the one left with Back: both saves land, the allergy stays, None gives way there too', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await types(view, '145'); await save(view); await back(view);
    await go(view, 'EditProfile');
    await tap(view, 'None', 'Active'); await save(view);
    await answer(); await settle();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect([saves().length, chosen(view, 'Nut Allergy'), chosen(view, 'Active')]).toEqual([2, true, true]);
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, activity_level: 'active', dietary_restrictions: ['Nut Allergy'] });
  });
  it('E8 signed out while None waits: nothing goes out, nothing moves, nobody is told', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await save(view);
    await act(async () => { await signOut(); });
    await answer();
    expect([saves().length, alert.mock.calls.length]).toEqual([1, 0]);
  });
  it('E9 a page held once can be held no more by a save that changes nothing of the food', async () => {
    const view = await held();
    await tap(view, 'None'); // the client means it
    const slow = late();
    await save(view); await back(view); await go(view, 'EditProfile');
    await tap(view, 'Active'); await save(view); await slow();
    expect(row).toMatchObject({ activity_level: 'active', current_weight_lbs: 145, dietary_restrictions: ['None'] });
  });
});

/** Random days: Profile lies under Edit profile or is opened anew; every kind of end for a save and a read. */
function dice(seed: number) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
describe('R random days', () => {
  const N = ['Nut Allergy', 'Soy', 'Fish', 'Sesame', 'None'];
  const names = (list: unknown) => restrictionNames((list as string[]) ?? []);
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('R client %i', async (seed) => {
    const d = dice(seed * 7919); const pick = <T,>(list: readonly T[]) => list[Math.floor(d() * list.length)];
    const asked = d() > 0.2;
    const view = await starts({ dietary_restrictions: asked ? pick([[], ['nuts'], ['soy', 'fish'], ['None']]) : [], ...(asked ? {} : { equipment_access: [], has_gym_membership: false }) });
    if (d() < 0.3) await thin();
    /** What this Profile page has a right to say: the row it read last with the good saves since that read began on it. */
    let known: string[] | null = null; let answered = !asked ? false : true; let touchedByNoneAsked = false;
    await tab(view, 'you');
    let onProfile = false;
    const open = async () => { noReads = d() < 0.4; await go(view, 'Profile'); onProfile = true; known = noReads ? null : names(row.dietary_restrictions); check('open'); };
    const check = (at: string) => {
      if (!known) return;
      const s = says(view, FOOD);
      const want = known.length ? known.slice().sort().join(', ') : (answered ? 'None' : 'Not set');
      expect([at, seed, s.split(', ').sort().join(', ')]).toEqual([at, seed, want]);
    };
    for (let step = 0; step < 7; step += 1) {
      if (!onProfile) { await open(); }
      if (d() < 0.25) { await back(view); onProfile = false; known = null; await open(); }
      noReads = d() < 0.35;
      await edits(view);
      const food = d() < 0.6;
      if (food) { await tap(view, pick(N)); if (d() < 0.3) await tap(view, pick(N)); touchedByNoneAsked = true; }
      if (!food || d() < 0.4) await types(view, String(140 + step));
      const end = pick(['good', 'good', 'lost there', 'lost before', 'refused'] as const);
      const before = saves().length;
      if (end !== 'good') { const a = late('PUT /profile', end === 'lost there' ? 'at once' : 'with the answer'); await save(view); if (saves().length > before) await a(end === 'refused' ? { status: 500 } : 'no answer'); else { server['PUT /profile'] = (b) => { lands(b); return { status: 200 }; }; } }
      else { const failing = d() < 0.4; const usual = (b: Record<string, unknown>) => { lands(b); return { status: 200 } as Reply; }; server['PUT /profile'] = (b) => { if (failing) noReads = true; return usual(b); }; await save(view); server['PUT /profile'] = usual; }
      const went = saves().slice(before);
      const good = end === 'good' && went.length > 0;
      if (good && 'diet_restrictions' in went[0].body) { answered = true; if (known) known = names(went[0].body.diet_restrictions); }
      if (end !== 'good' || went.length === 0) await back(view);
      if (!noReads) { known = names(row.dietary_restrictions); if (!asked) answered = names(row.dietary_restrictions).length > 0; }
      check(`${step} ${end} ${noReads ? 'no read' : 'read'}`);
    }
    if (!asked && !touchedByNoneAsked) { await tab(view, 'home'); expect(homeAsks(view)).toContain('allergies and restrictions'); }
  }, 30000);
});
