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

/**
 * Random days of one client on one phone, with every way a request can end. The model holds what this client did on each
 * opening of the page; each request to PUT /profile is weighed against the row it lands on.
 */
const names = (list: unknown) => (Array.isArray(list) ? [...new Set((list as string[]).map((w) => ({ nuts: 'Nut Allergy', halal: 'Halal only', soy: 'Soy' } as Record<string, string>)[w] ?? w))] : []);
const PILLS = ['Nut Allergy', 'Soy', 'Fish', 'Egg Allergy', 'None'];
const chance = (seed: number) => { let a = seed * 7919; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

type Opening = { n: number; off: Set<string>; on: Set<string>; food: boolean; weight?: string; place?: string; activity?: string };
type Pressed = { page: Opening; shown: string[]; state: 'waits' | 'sent' | 'done'; known: Record<string, unknown> };

async function days(seed: number, asked: boolean) {
  const r = chance(seed);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)];
  const wrong: string[] = [];
  const tally = { puts: 0, waited: 0, lost: 0, refused: 0, nothingSent: 0, noneGaveWay: 0, foundOne: 0, opened: 0, came: 0 };
  const start = asked ? { dietary_restrictions: pick([['nuts'], ['nuts', 'halal'], ['soy'], ['None'], ['nuts', 'soy']]) } : { dietary_restrictions: [], equipment_access: [], has_gym_membership: r() < 0.5 };
  const view = await starts(start);
  let pending: ((how: Reply) => Promise<void>) | null = null; // the one PUT without an answer yet
  let openings = 0;
  let page: Opening | null = null;
  const queue: Pressed[] = [];
  const takenOut = new Set<string>(); // names a save took out and the phone knows it
  const unsure = new Set<string>(); // names a save without an answer took out (point 1 of the body's Found, not fixed)
  let everFood = false;
  let read: 'ok' | 'none' | '500' = 'ok';
  const reading = (data: () => unknown) => () => (read === 'none' ? 'no answer' as const : read === '500' ? { status: 500 } : { status: 200, data: data() });
  server['GET /auth/me'] = reading(() => client('client-N', { ...row }));
  server['GET /profile'] = reading(() => ({ ...row }));
  let next: 'ok' | 'late' | 'lost' | 'late lost' | 'refused' | 'late refused' | 'never there' = 'ok';
  alert.mockImplementation(() => {
    if (queue[0]?.state === 'done') queue.shift();
    if (queue[0]?.state === 'waits') tally.nothingSent += 1;
    queue.shift();
  });
  const weigh = (body: Record<string, unknown>, reaches: boolean, answered: boolean) => {
    if (queue[0]?.state === 'done') queue.shift();
    const mine = queue[0];
    if (!mine || mine.state === 'sent') { wrong.push(`a request nobody pressed: ${JSON.stringify(body)}`); return; }
    mine.state = 'sent';
    tally.puts += 1;
    const on = names(row.dietary_restrictions), sends = 'diet_restrictions' in body, list = names(body.diet_restrictions);
    const p = mine.page, tag = `#${seed} opening ${p.n}`;
    if (sends && !p.food) wrong.push(`${tag}: a food list without a tap: ${list}`);
    if (!asked && 'equipment_access' in body) wrong.push(`${tag}: an equipment list for a client nobody asked`);
    if (sends) {
      everFood = true;
      for (const name of on.filter((n) => n !== 'None' && !list.includes(n))) {
        if (!p.off.has(name) && !list.includes('None')) wrong.push(`${tag}: LOST ${name}: row ${on} sent ${list} shown ${mine.shown}`);
      }
      for (const name of list.filter((n) => n !== 'None' && !on.includes(n) && !p.on.has(n))) {
        if (unsure.has(name)) tally.foundOne += 1;
        else wrong.push(`${tag}: ${takenOut.has(name) ? 'CAME BACK' : 'ADDED'} ${name}: row ${on} sent ${list} shown ${mine.shown}`);
      }
      const gone = mine.shown.filter((n) => !list.includes(n) && !(list.length === 0 && n === 'None'));
      if (gone.includes('None')) tally.noneGaveWay += 1;
      else for (const n of gone) if (!takenOut.has(n)) wrong.push(`${tag}: shown and not sent ${n}: sent ${list} shown ${mine.shown}`);
    }
    // what this page did not touch is what the phone knows now
    const copy = (userCache.readUserCacheSync()?.profile ?? {}) as Record<string, unknown>;
    const wants = { current_weight: p.weight ? Number(p.weight) : copy.current_weight ?? copy.current_weight_lbs, activity_level: p.activity ?? copy.activity_level };
    for (const [k, v] of Object.entries(wants)) if (body[k] !== v) wrong.push(`${tag}: ${k} sent ${String(body[k])}, wanted ${String(v)}`);
    if (reaches) {
      const before = names(row.dietary_restrictions);
      lands(body);
      if (sends) for (const n of before.filter((x) => !list.includes(x))) { takenOut.delete(n); unsure.delete(n); (answered ? takenOut : unsure).add(n); }
      if (sends) for (const n of list) { takenOut.delete(n); if (answered) unsure.delete(n); }
      // a good answer settles it: the phone knows the list now
      if (sends && answered) for (const n of [...unsure].filter((x) => !list.includes(x))) { unsure.delete(n); takenOut.add(n); }
    }
  };
  server['PUT /profile'] = (body) => {
    const how = next; next = 'ok';
    const reaches = how !== 'refused' && how !== 'late refused' && how !== 'never there';
    const good = how === 'ok' || how === 'late';
    weigh(body, reaches, good);
    const mine = queue[0];
    const end = (): Reply => { if (good) { if (mine) mine.state = 'done'; return { status: 200 }; } if (!reaches) tally.refused += 1; else tally.lost += 1; return how.includes('refused') ? { status: 500 } : 'no answer'; };
    if (!how.startsWith('late')) return end();
    return new Promise<Reply>((resolve) => { pending = async () => { pending = null; await act(async () => resolve(end())); await settle(); }; });
  };
  const inFront = () => (view.queryByLabelText('Save profile') ? 'edit' : view.queryByTestId('you-index') ? 'you' : 'other');
  await tab(view, 'you');
  for (let step = 0; step < 36; step += 1) {
    if (inFront() === 'you') {
      page = null;
      if (r() < 0.1 && pending) { await (pending as (h: Reply) => Promise<void>)('no answer'); continue; }
      openings += 1; tally.opened += 1;
      page = { n: openings, off: new Set(), on: new Set(), food: false };
      await go(view, 'EditProfile');
      continue;
    }
    if (!page) break;
    const saving = !!view.queryByLabelText('Saving profile');
    const roll = r();
    if (saving) {
      if (pending && roll < 0.2) await (pending as (h: Reply) => Promise<void>)('no answer');
      else if (roll < 0.95) await back(view);
      else await settle();
      continue;
    }
    if (roll < 0.4) {
      const name = pick(asked ? PILLS : PILLS.slice(0, 0).concat(['weight']));
      if (name === 'weight') { page.weight = String(140 + Math.floor(r() * 20)); await types(view, page.weight); continue; }
      const was = PILLS.concat('Halal only').filter((n) => chosen(view, n));
      await tap(view, name);
      const now = PILLS.concat('Halal only').filter((n) => chosen(view, n));
      page.food = true;
      for (const n of was.filter((x) => !now.includes(x))) { page.off.add(n); page.on.delete(n); }
      for (const n of now.filter((x) => !was.includes(x))) { page.on.add(n); page.off.delete(n); }
      if (name === 'None' ? now.join() !== (was.includes('None') ? '' : 'None') : now.includes(name) === was.includes(name)) wrong.push(`#${seed}: a tap on ${name} did not turn it: ${was} to ${now}`);
    } else if (roll < 0.5) { page.weight = String(140 + Math.floor(r() * 20)); await types(view, page.weight); }
    else if (roll < 0.57) { page.activity = pick(['active', 'sedentary']); await tap(view, page.activity === 'active' ? 'Active' : 'Sedentary'); }
    else if (roll < 0.63) { page.place = pick(PLACES); await tap(view, page.place); }
    else if (roll < 0.7 && pending) {
      const shown = PILLS.filter((n) => chosen(view, n));
      await (pending as (h: Reply) => Promise<void>)('no answer');
      if (inFront() === 'edit' && shown.join() !== PILLS.filter((n) => chosen(view, n)).join()) tally.came += 1;
    } else if (roll < 0.76) await back(view);
    else {
      read = pick(['ok', 'ok', 'none', '500'] as const);
      next = pending ? next : pick(['ok', 'late', 'late', 'late', 'late', 'lost', 'late lost', 'late lost', 'refused', 'late refused', 'never there'] as const);
      if (pending) { tally.waited += 1; next = pick(['ok', 'late', 'lost', 'late lost', 'refused'] as const); }
      queue.push({ page, shown: PILLS.concat('Halal only').filter((n) => chosen(view, n)), state: 'waits', known: {} });
      await save(view);
    }
  }
  for (let i = 0; i < 6 && pending; i += 1) await (pending as (h: Reply) => Promise<void>)('no answer');
  await settle();
  // a good line again: Profile says what the row holds, and so does Edit profile where the phone knows it
  read = 'ok';
  if (inFront() === 'edit') await back(view);
  await go(view, 'Profile');
  const said = says(view, 'Allergies and restrictions');
  if (asked && everFood && said !== (names(row.dietary_restrictions).filter((n, _i, all) => n !== 'None' || all.length === 1).join(', ') || 'None')) wrong.push(`#${seed}: Profile says ${said}, the row holds ${names(row.dietary_restrictions)}`);
  if (!asked) {
    if ((row.dietary_restrictions as string[]).length > 0 || (row.equipment_access as string[]).length > 0) wrong.push(`#${seed}: nobody asked, and the row holds ${JSON.stringify(row.dietary_restrictions)} ${JSON.stringify(row.equipment_access)}`);
    await tab(view, 'home');
    if (!homeAsks(view).includes('allergies and restrictions')) wrong.push(`#${seed}: Home is silent for a client nobody asked`);
  }
  return { wrong, tally };
}

it.each([[1001, 60, true], [1401, 25, false]])('random days from seed %i, %i clients, asked about food: %s', async (from, count, asked) => {
  const wrong: string[] = [];
  const all: Record<string, number> = {};
  for (let seed = from; seed < from + count; seed += 1) {
    const one = await days(seed, asked);
    wrong.push(...one.wrong);
    for (const [k, v] of Object.entries(one.tally)) all[k] = (all[k] ?? 0) + v;
    await cleanup();
    await AsyncStorage.clear(); queryClient.clear(); sent = [];
  }
  process.stdout.write(`TALLY ${from} ${JSON.stringify(all)}\n`);
  for (const w of wrong.slice(0, 25)) process.stdout.write(`WRONG ${w}\n`);
  expect(wrong).toEqual([]);
}, 600000);
