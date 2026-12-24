/**
 * PROFILE-REOPEN-M: Edit profile, opened again while a save still runs, follows the copy on the phone and never writes
 * back what that save changed. The real pages in real tabs and stacks, with the real copy; the server is a stand-in that
 * keeps the row as growth-project-backend does (src/profile/profile.service.ts). A1 to A4 and the lost read of Profile
 * are from the LO audit of growth-project-mobile#1162, "one client, two openings" and "a failed save" from the LS audit.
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
import { allergensFromRestrictions } from '../lib/__fixtures__/serverAllergens';
import { restrictionNames } from '../lib/foodRestrictions';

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
let who = 'client-N';
async function starts(over: object = {}, onPhone: object = {}) {
  row = { ...ROW, ...over };
  noReads = false;
  server['GET /auth/me'] = () => (noReads ? 'no answer' : { status: 200, data: client(who, { ...row }) });
  server['GET /profile'] = () => (noReads ? 'no answer' : { status: 200, data: { ...row } });
  server['PUT /profile'] = (body) => { lands(body); return { status: 200 }; };
  await signsIn(client(who, { ...row, ...onPhone }));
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


jest.setTimeout(400000);
const FOODS = ['Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame', 'Fish', 'Gluten-Free', 'No Pork', 'No Fish', 'Halal only', 'Something else', 'None'];
const WORDS = ['full_gym', 'home_gym', 'dumbbells', 'kettlebells', 'barbell', 'resistance_bands', 'pull_up_bar', 'cardio_machine', 'bodyweight_only', 'other'];
function dice(seed: number) { let a = seed; return () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }
const names = (l: unknown) => restrictionNames((l as string[]) ?? []).filter((n) => n !== 'None').sort();
it.each(Array.from({ length: 8 }, (_, i) => i))('walks, group %s', async (group) => {
  const bodies = new Set<string>();
  let checks = 0, held = 0, twice = 0, waited = 0;
  for (let run = 0; run < 10; run += 1) {
    const seed = 9100 + group * 10 + run + 1, d = dice(seed), any = <T,>(l: readonly T[]) => l[Math.floor(d() * l.length)];
    const LISTS = [[], ['nuts'], ['dairy', 'halal'], ['Soy', 'nut_free'], ['other', 'fish', 'eggs']];
    sent = [];
    who = `client-${seed}`;
    const view = await starts({ dietary_restrictions: any(LISTS) });
    await tab(view, 'you');
    const said: string[] = [];
    let muddy = false; // a save landed whose answer was lost: from here the phone may know less than the server
    for (let round = 0; round < 5; round += 1) {
      const at = () => `seed ${seed} round ${round}: ${said.join(' | ')}`;
      const off = new Set<string>();
      const before = { ...row };
      const some = async (n: number) => { for (let i = 0; i < n; i += 1) {
        const what = d();
        if (what < 0.65) { const f = any(FOODS); const el = view.queryAllByLabelText(f)[0]; if (!el) continue; if (chosen(view, f)) off.add(f); if (f === 'None' && !chosen(view, f)) FOODS.forEach((x) => off.add(x)); await tap(view, f); said.push(f + (chosen(view, f) ? '+' : '-')); }
        else if (what < 0.8) { const p = any(PLACES); await tap(view, p); said.push(p); }
        else { const w = String(120 + Math.floor(d() * 80)); await types(view, w); said.push(w); }
      } };
      const shown = () => ({ food: FOODS.filter((f) => f !== 'None' && chosen(view, f)).sort(), weight: weight(view), place: place(view) });
      await go(view, 'EditProfile');
      let expected: ReturnType<typeof shown>;
      const twoPages = d() < 0.6;
      if (twoPages) {
        twice += 1;
        const end = any(['ok', 'ok', 'ok', 'refused', 'lost', 'offline'] as const);
        const answer = late('PUT /profile', end === 'refused' || end === 'offline' ? 'with the answer' : 'at once');
        await some(1 + Math.floor(d() * 3)); noReads = d() < 0.4;
        const n0 = saves().length; await save(view);
        if (saves().length === n0) { expect([at(), noReads, said.some((x) => /first (refused|lost|offline)/.test(x))]).toEqual([at(), true, true]); held += 1; noReads = false; said.push('first held, again'); await save(view); expect([at(), saves().length]).toEqual([at(), n0 + 1]); }
        await back(view); await go(view, 'EditProfile');
        const gives = async () => { said.push(`first ${end}`); if (end === 'lost') muddy = true; await answer(end === 'ok' ? { status: 200 } : end === 'refused' ? { status: 500 } : 'no answer'); };
        await some(Math.floor(d() * 3));
        noReads = d() < 0.5;
        if (d() < 0.4) { waited += 1; const n = saves().length; await save(view); said.push(`save waits, noReads ${noReads}`); expect([at(), saves().length]).toEqual([at(), n]); await gives(); expected = { food: [], weight: '', place: '' }; }
        else { await gives(); await some(Math.floor(d() * 3)); expected = shown(); await save(view); said.push(`save, noReads ${noReads}`); }
      } else { await some(1 + Math.floor(d() * 4)); noReads = d() < 0.5; expected = shown(); await save(view); said.push(`save, noReads ${noReads}`); }
      if (!view.queryByTestId('you-index')) { // not sent: only after a save without a good answer, and with no read
        expect([at(), noReads, said.some((x) => /first (refused|lost|offline)/.test(x))]).toEqual([at(), true, true]);
        held += 1; noReads = false; if (expected.weight) expected = shown(); await save(view); said.push('again');
      }
      noReads = false;
      expect([at(), !!view.queryByTestId('you-index')]).toEqual([at(), true]);
      const copy = userCache.readUserCacheSync()?.profile as Record<string, unknown>;
      const last = saves()[saves().length - 1].body;
      // every word is one the server takes
      expect([at(), ((last.equipment_access as string[]) ?? []).every((w) => WORDS.includes(w))]).toEqual([at(), true]);
      // no allergen that was hidden shows again unless its answer was taken off here
      const now = allergensFromRestrictions(row.dietary_restrictions as string[]);
      const gone = allergensFromRestrictions(before.dietary_restrictions as string[]).filter((a) => !now.includes(a) && !allergensFromRestrictions([...off]).includes(a));
      expect([at(), gone]).toEqual([at(), []]);
      if (expected.weight) {
        expect([at(), String(row.current_weight_lbs)]).toEqual([at(), expected.weight]);
        if (!muddy || last.diet_restrictions) expect([at(), expected.food.filter((f) => !names(row.dietary_restrictions).includes(f))]).toEqual([at(), []]);
        if (!muddy) expect([at(), names(row.dietary_restrictions)]).toEqual([at(), expected.food]);
      }
      if (!muddy) expect([at(), names(copy.diet_restrictions ?? copy.dietary_restrictions)]).toEqual([at(), names(row.dietary_restrictions)]);
      // the page opened now, and Profile, say what the server has
      await go(view, 'EditProfile');
      const page = shown();
      if (!muddy) expect([at(), page.food, page.weight]).toEqual([at(), names(row.dietary_restrictions), String(row.current_weight_lbs)]);
      await back(view); await go(view, 'Profile');
      expect([at(), says(view, 'Current weight')]).toEqual([at(), `${row.current_weight_lbs} lbs`]);
      await back(view).catch(() => undefined);
      if (!view.queryByTestId('you-index')) { await act(async () => undefined); }
      checks += 1;
      if (!view.queryByTestId('you-index')) throw new Error(`not back on You: ${at()}`);
    }
    saves().forEach((x) => bodies.add(JSON.stringify(x.body)));
    await view.unmount();
    await userCache.clearUserCache();
  }
  console.log('BODIES ' + JSON.stringify([...bodies]));
  console.log(`WALK group ${group}: ${checks} rounds, ${twice} with two openings, ${waited} waited, ${held} not sent`);
});
