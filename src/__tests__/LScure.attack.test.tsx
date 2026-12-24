/**
 * LS lens, round 1 of growth-project-mobile#1195: an attack on Edit profile opened again while a save still runs. The real
 * app around the pages is the builder's (profileOpenedAgain.test.tsx). The server keeps the row field by field, as
 * growth-project-backend does (src/profile/profile.service.ts, updateProfile and mapLegacyProfileFields).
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
      ...['Profile', 'EditProfile'].map((page) => React.createElement(Text, { key: page, testID: `open-${page}`, onPress: () => navigation.navigate(page) }, page)));
  mockStack.You ??= () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'MoreIndex', component: mockStack.Index }),
    React.createElement(Stack.Screen, { name: 'Profile', component: require('../screens/client/ProfileScreen.cure').default }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../screens/client/EditProfileScreen.cure').default }));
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
const GOALS: Record<string, string> = { lose_fast: 'fat_loss', lose_moderate: 'fat_loss', maintain: 'maintenance', mobility: 'maintenance', gain: 'muscle_gain', gain_fast: 'muscle_gain' };
/** What PUT /profile does to the row, every field of the page. */
function lands(body: Record<string, unknown>) {
  const next = { ...row };
  if (body.current_weight) next.current_weight_lbs = body.current_weight;
  if (body.target_weight) next.target_weight_lbs = body.target_weight;
  if (body.height_cm) next.height_cm = body.height_cm;
  if (body.sex) next.sex = body.sex;
  if (body.dob) next.date_of_birth = `${String(body.dob)}T00:00:00.000Z`;
  if (body.activity_level) next.activity_level = body.activity_level;
  if (body.primary_goal) next.goal_type = GOALS[String(body.primary_goal)];
  if (body.diet_type) next.dietary_pattern = body.diet_type === 'omnivore' ? 'none' : body.diet_type === 'mediterranean' ? 'other' : body.diet_type;
  if (body.workout_days_per_week !== undefined) next.workout_days_per_week = body.workout_days_per_week;
  if (Array.isArray(body.diet_restrictions)) next.dietary_restrictions = body.diet_restrictions;
  if (body.gym_membership) next.has_gym_membership = String(body.gym_membership).startsWith('yes');
  if (body.equipment_access) next.equipment_access = body.equipment_access;
  row = next;
}
const client = (id: string, profile: object) => ({ id, email: `${id}@example.com`, role: 'student', name: 'Nuria Vale', profile }) as unknown as CurrentUser;
async function starts(over: object = {}, onPhone: object = {}) {
  row = { ...ROW, ...over };
  noReads = false;
  server['GET /auth/me'] = () => (noReads ? 'no answer' : { status: 200, data: client('client-N', { ...row }) });
  server['GET /profile'] = () => (noReads ? 'no answer' : { status: 200, data: { ...row } });
  server['PUT /profile'] = (body) => { lands(body); return { status: 200 }; };
  await signsIn(client('client-N', { ...row, ...onPhone }));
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

const FOOD = 'Allergies and restrictions';
const onRow = () => (row.dietary_restrictions as string[]);

/** Every field of the page: how it is set, what the page then shows, what the row then holds. */
const FIELDS: Record<string, { set: (view: View, n: 1 | 2) => Promise<unknown>; shows: (view: View, n: 1 | 2) => boolean; row: [object, object] }> = {
  sex: { set: (v, n) => tap(v, ['Male', 'Female'][n - 1]), shows: (v, n) => chosen(v, ['Male', 'Female'][n - 1]), row: [{ sex: 'male' }, { sex: 'female' }] },
  birth: { set: (v, n) => box(v, 'Date of birth', ['1991-02-03', '1992-03-04'][n - 1]), shows: (v, n) => inBox(v, 'Date of birth') === ['1991-02-03', '1992-03-04'][n - 1], row: [{ date_of_birth: '1991-02-03T00:00:00.000Z' }, { date_of_birth: '1992-03-04T00:00:00.000Z' }] },
  weight: { set: (v, n) => box(v, WEIGHT, ['145', '143'][n - 1]), shows: (v, n) => inBox(v, WEIGHT) === ['145', '143'][n - 1], row: [{ current_weight_lbs: 145 }, { current_weight_lbs: 143 }] },
  height: { set: (v, n) => box(v, 'Height in centimetres', ['171', '172'][n - 1]), shows: (v, n) => inBox(v, 'Height in centimetres') === ['171', '172'][n - 1], row: [{ height_cm: 171 }, { height_cm: 172 }] },
  target: { set: (v, n) => box(v, 'Target weight in pounds', ['135', '132.5'][n - 1]), shows: (v, n) => inBox(v, 'Target weight in pounds') === ['135', '132.5'][n - 1], row: [{ target_weight_lbs: 135 }, { target_weight_lbs: 132.5 }] },
  activity: { set: (v, n) => tap(v, ['Active', 'Sedentary'][n - 1]), shows: (v, n) => chosen(v, ['Active', 'Sedentary'][n - 1]), row: [{ activity_level: 'active' }, { activity_level: 'sedentary' }] },
  goal: { set: (v, n) => tap(v, ['Maintain', 'Build muscle'][n - 1]), shows: (v, n) => chosen(v, ['Maintain', 'Build muscle'][n - 1]), row: [{ goal_type: 'maintenance' }, { goal_type: 'muscle_gain' }] },
  food: { set: (v, n) => tap(v, ['Nut Allergy', 'Fish'][n - 1]), shows: (v, n) => chosen(v, 'Nut Allergy') && (n === 1 || chosen(v, 'Fish')), row: [{ dietary_restrictions: ['Nut Allergy'] }, { dietary_restrictions: ['Nut Allergy', 'Fish'] }] },
  diet: { set: (v, n) => tap(v, ['Keto', 'Paleo'][n - 1]), shows: (v, n) => chosen(v, ['Keto', 'Paleo'][n - 1]), row: [{ dietary_pattern: 'keto' }, { dietary_pattern: 'paleo' }] },
  days: { set: (v, n) => tap(v, ['5', '6'][n - 1]), shows: (v, n) => chosen(v, ['5', '6'][n - 1]), row: [{ workout_days_per_week: 5 }, { workout_days_per_week: 6 }] },
  place: { set: (v, n) => tap(v, ['Bodyweight only', 'A gym'][n - 1]), shows: (v, n) => chosen(v, ['Bodyweight only', 'A gym'][n - 1]), row: [{ has_gym_membership: false, equipment_access: ['bodyweight_only'] }, { has_gym_membership: true, equipment_access: ['full_gym'] }] },
};
const box = async (view: View, name: string, value: string) => { await fireEvent.changeText(view.getByLabelText(name), value); };
const inBox = (view: View, name: string) => view.getByLabelText(name).props.value;
/** A row the server really writes, from a phone copy as sign-in gives it. */
const START = { ...ROW, sex: 'female' };

describe('every field, the answer before, during and after the touch', () => {
  const cases = Object.keys(FIELDS).flatMap((f) => (['untouched', 'touched before', 'touched after', 'saved before'] as const).map((when) => [f, when] as const));
  it.each(cases)('%s, %s the answer', async (name, when) => {
    const field = FIELDS[name];
    const { view, answer } = await again((v) => field.set(v, 1), START);
    if (when === 'touched before' || when === 'saved before') await field.set(view, 2);
    if (when === 'saved before') await save(view);
    await answer();
    if (when === 'touched after') await field.set(view, 2);
    const n = when === 'untouched' ? 1 : 2;
    if (when !== 'saved before') {
      expect(field.shows(view, n)).toBe(true);
      // one more field, so that there is a second request that touches another answer
      if (name === 'activity') await tap(view, '7'); else await tap(view, 'Very active');
      await save(view);
    }
    const want = { ...START, ...field.row[0], ...(n === 2 ? field.row[1] : {}), ...(when === 'saved before' ? {} : name === 'activity' ? { workout_days_per_week: 7 } : { activity_level: 'very_active' }) };
    expect(row).toEqual(want);
    expect(saves()).toHaveLength(2);
    expect(alert).not.toHaveBeenCalled();
    // the pages after it
    await go(view, 'EditProfile');
    expect(field.shows(view, n)).toBe(true);
  });
});

describe('the food list on the second page: how the first save ended, what is tapped, how the read ends', () => {
  const FIRST = { 'was answered': ['nuts', 'Soy'], 'is answered while Save waits': ['nuts', 'Soy'], 'lost its answer': ['nuts', 'Soy'], 'was refused': ['nuts'] } as const;
  const TAPS: Record<string, { taps: string[]; on: string[]; off: string[] }> = {
    'Fish on': { taps: ['Fish'], on: ['Fish'], off: [] },
    'Nut off': { taps: ['Nut Allergy'], on: [], off: ['nuts'] },
    'Nut off and on': { taps: ['Nut Allergy', 'Nut Allergy'], on: [], off: [] },
    'Fish on and off': { taps: ['Fish', 'Fish'], on: [], off: [] },
    'None': { taps: ['None'], on: ['None'], off: ['nuts', 'Soy'] },
    'None, then Fish': { taps: ['None', 'Fish'], on: ['Fish'], off: ['nuts'] },
  };
  const cases = Object.keys(FIRST).flatMap((first) => Object.keys(TAPS).flatMap((t) => (['answered', 'refused', 'no answer'] as const).map((read) => [first, t, read] as const)));
  it.each(cases)('the first save %s; %s; the read is %s', async (first, t, read) => {
    const { view, answer } = await again((v) => tap(v, 'Soy'), { dietary_restrictions: ['nuts'] }, {}, first === 'was refused' ? 'with the answer' : undefined);
    if (first === 'was answered') await answer();
    if (first === 'lost its answer') await answer('no answer');
    if (first === 'was refused') await answer({ status: 500 });
    const { taps, on, off } = TAPS[t];
    await tap(view, ...taps);
    const usual = server['GET /auth/me'];
    if (read !== 'answered') server['GET /auth/me'] = () => (read === 'refused' ? { status: 500 } : 'no answer');
    const shown = ['Nut Allergy', 'Soy', 'Fish', 'None'].filter((n) => chosen(view, n));
    const before = [...onRow()];
    await save(view);
    if (first === 'is answered while Save waits') await answer();
    server['GET /auth/me'] = usual;
    const seenSoy = first === 'was answered';
    // Nothing is lost that the client did not take out, nothing comes that is not shown.
    const names = onRow().map((w) => (w === 'nuts' ? 'Nut Allergy' : w));
    const sentTwice = saves().length === 2;
    if (!sentTwice) {
      // nothing is sent: the server may hold an allergy this page does not show, and no read says which
      const waited = first === 'is answered while Save waits' && t === 'None'; // only with a page that shows what came in
      if (!waited) expect([['lost its answer', 'was refused'].includes(first), read !== 'answered', alert.mock.calls.length]).toEqual([true, true, 2]);
      else expect(chosen(view, 'Soy')).toBe(true);
      expect([onRow(), !!view.queryByLabelText('Save profile')]).toEqual([before, true]);
      return;
    }
    const kept = FIRST[first as keyof typeof FIRST].filter((w) => !off.includes(w) || (w === 'Soy' && !seenSoy && t !== 'None'));
    if (t === 'None' && first !== 'is answered while Save waits') expect(names).toEqual(['None']);
    else if (t === 'None') expect([names, shown]).toEqual([['Soy'], ['None']]); // choice 3 of the builder, after Save was pressed
    else if (t === 'None, then Fish' && seenSoy) expect(names).toEqual(['Fish']);
    else expect([...names].sort()).toEqual([...kept.map((w) => (w === 'nuts' ? 'Nut Allergy' : w)), ...on].sort());
  });
});

describe('what is shown when Save is pressed is what is saved', () => {
  it('None picked and Save pressed while the first save runs, then its allergy lands: None is saved, or the page stays and shows the allergy', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None');
    await save(view);
    expect([chosen(view, 'None'), chosen(view, 'Soy'), chosen(view, 'Nut Allergy')]).toEqual([true, false, false]);
    await answer();
    const open = !!view.queryByLabelText('Save profile');
    expect(open || onRow()[0] === 'None' ? 'as shown' : `closed as saved, and the server has ${onRow().join(', ')}`).toBe('as shown');
  });
});

describe('Profile is never older than what it has said', () => {
  const opens = async (view: View) => { await tab(view, 'you'); await go(view, 'Profile'); };
  const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };
  it.each(['is on its way', 'has no answer'])('an allergy whose save lost its answer stands on Profile; the weight is saved after it, and the next read %s: the allergy still stands', async (how) => {
    const view = await starts();
    await opens(view); await edits(view);
    const answer = late();
    await tap(view, 'Nut Allergy'); await save(view); await answer('no answer'); await back(view);
    expect(says(view, FOOD)).toBe('Nut Allergy'); // read from the server
    await edits(view);
    await types(view, '145');
    const usual = server['PUT /profile'];
    let read: () => Promise<void> = async () => undefined;
    server['PUT /profile'] = (body) => { if (how === 'has no answer') noReads = true; else read = late('GET /profile'); return usual(body); };
    await save(view);
    expect(onRow()).toEqual(['Nut Allergy']);
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Nut Allergy', '145 lbs']);
    await read();
  });
  it.each(['is on its way', 'has no answer'])('a sign-up whose last read had no answer: Profile has the row of the server; the activity is saved, and the next read %s: the allergies still stand', async (how) => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    await act(async () => { await userCache.setUserCache(client('client-N', { onboardingCompleted: true, dietary_restrictions: null })); });
    await opens(view);
    expect([says(view, FOOD), says(view, 'Equipment'), says(view, 'Current weight')]).toEqual(['Nut Allergy', 'Home setup', '150 lbs']);
    await edits(view);
    await tap(view, 'Active');
    const usual = server['PUT /profile'];
    let read: () => Promise<void> = async () => undefined;
    server['PUT /profile'] = (body) => { if (how === 'has no answer') noReads = true; else read = late('GET /profile'); return usual(body); };
    await save(view);
    expect([says(view, FOOD), says(view, 'Equipment'), says(view, 'Current weight'), says(view, 'Activity level')]).toEqual(['Nut Allergy', 'Home setup', '150 lbs', 'Active']);
    await read();
  });
});

describe('odd ways round', () => {
  it('two presses on Save in one breath: nothing is lost, and the page closes once', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile');
    await tap(view, 'Nut Allergy');
    const press = view.getByLabelText('Save profile').props.onClick ?? view.getByLabelText('Save profile').props.onPress;
    await act(async () => { press({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined }); press({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined }); });
    await settle();
    expect([onRow(), !!view.queryByTestId('you-index')]).toEqual([['Nut Allergy'], true]);
  });
  it('three openings, three saves in a row before the first answer: they go out in order, each with its own change on top', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await tap(view, 'Soy'); await save(view); await back(view); await go(view, 'EditProfile');
    await tap(view, 'Fish'); await types(view, '141'); await save(view);
    expect(saves()).toHaveLength(1);
    await answer(); await settle(); await settle();
    expect(saves().map((s) => s.body.diet_restrictions)).toEqual([['Nut Allergy'], ['Nut Allergy', 'Soy'], ['Nut Allergy', 'Soy', 'Fish']]);
    expect(row).toMatchObject({ current_weight_lbs: 141, dietary_restrictions: ['Nut Allergy', 'Soy', 'Fish'] });
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it('signed out and in again as the same person while the first save runs: the next save waits, and nothing is lost', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), {}, {}, 'with the answer');
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    await signsIn(client('client-N', { ...row }));
    await view.findByTestId('nav-client');
    await tab(view, 'you'); await go(view, 'EditProfile');
    await tap(view, 'Soy'); await save(view);
    await answer(); await settle();
    expect(onRow()).toEqual(expect.arrayContaining(['Nut Allergy', 'Soy']));
  });
  it('the weight box emptied on the second page: the first save keeps its weight', async () => {
    const { view, answer } = await again((v) => types(v, '145') as unknown as Promise<unknown>);
    await types(view, ''); await answer(); await tap(view, 'Active'); await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, activity_level: 'active' });
  });
  it('one choice tapped on and off by a client nobody asked: Home still asks (N1 of round 1 of growth-project-mobile#1162, as on main)', async () => {
    const view = await starts({ equipment_access: [], dietary_restrictions: [] });
    await tab(view, 'you'); await go(view, 'EditProfile');
    await tap(view, 'Soy', 'Soy'); await types(view, '145'); await save(view);
    await tab(view, 'home');
    expect(homeAsks(view)).toContain('allergies and restrictions');
  });
});
