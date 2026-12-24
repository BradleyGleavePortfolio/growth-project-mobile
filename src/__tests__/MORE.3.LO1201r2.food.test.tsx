/**
 * LO round 2 of growth-project-mobile#1201 (LO lens): a food save goes out with what the page shows after its own read.
 * The stand-ins of the first part are those of profileOpenedAgain.test.tsx; the cases are this review's own.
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

const FOOD = 'Allergies and restrictions', NUTS = 'Nut Allergy', CHIPS = ['None', NUTS, 'Soy', 'Fish', 'Egg Allergy', 'Halal only'];
const onServer = () => row.dietary_restrictions as string[];
const copy = () => userCache.readUserCacheSync()?.profile as Record<string, unknown> | undefined;
const me = () => String(userCache.readUserCacheSync()?.id);
const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };
const look = (view: View) => CHIPS.filter((c) => chosen(view, c));
const isOpen = (view: View) => !!(view.queryByLabelText('Save profile') ?? view.queryByLabelText('Saving profile'));
const WORDS: Record<string, string> = { nuts: NUTS, soy: 'Soy', fish: 'Fish', eggs: 'Egg Allergy', halal: 'Halal only' };
/** What a list names, "None" left out. */
const names = (list: unknown) => (Array.isArray(list) ? (list as string[]) : []).map((w) => WORDS[w] ?? w).filter((w) => w !== 'None').sort();
const listOfCopy = () => names(copy()?.diet_restrictions ?? copy()?.dietary_restrictions);
const asked = (route: string) => sent.filter((s) => s.route === route).length;
/** The next request on this route is held: its answer is made now, and given when it is let go, or another one instead. */
function hold(route: string) {
  const usual = server[route];
  let give: ((r?: Reply) => void) | null = null;
  server[route] = (body) => {
    server[route] = usual;
    const own = usual(body);
    return new Promise<Reply>((resolve) => { give = (r) => resolve(r ?? own); });
  };
  return async (r?: Reply) => {
    if (!give) server[route] = usual; // it was never asked for
    await act(async () => give?.(r)); await settle();
  };
}

/**
 * Clients at random, another phone among them. Every read of Profile can be slow and land before Save, while Save waits for
 * its own read, or while the save is out; Save's own read answers or not; the save is good, lost there, never there or
 * refused; Back while it waits; a new start of the app; the other phone adds an allergy at any time.
 */
describe('3 clients at random', () => {
  const TAPS = [NUTS, 'Soy', 'Fish', 'Egg Allergy', 'None'];
  let out = 0, held = 0, during = 0;
  it.each(Array.from({ length: 80 }, (_, i) => i + 241))('client %i', async (seed) => {
    let x = seed * 6007 + 31;
    const dice = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
    const first = [[], ['nuts'], ['Soy'], ['nuts', 'halal']][dice(4)];
    const view = await starts({ dietary_restrictions: first }, [{}, { dietary_restrictions: null }, { dietary_restrictions: [] }][dice(3)]);
    await tab(view, 'you');
    const story: string[] = [`server ${JSON.stringify(first)}, phone ${JSON.stringify(copy()?.dietary_restrictions)}`], wrong: unknown[] = [];
    const page = { off: new Set<string>(), seen: new Set<string>(), read: false, none: false };
    let slow: ((r?: Reply) => Promise<void>) | null = null;
    const letGo = async (r?: Reply) => { const s = slow; slow = null; if (s) await s(r); };
    const otherPhone = () => {
      const more = ['nuts', 'eggs', 'fish'][dice(3)];
      if (!names(onServer()).includes(WORDS[more])) row = { ...row, dietary_restrictions: [...onServer().filter((w) => w !== 'None'), more] };
      story.push(`the other phone adds ${more}: ${JSON.stringify(onServer())}`);
    };
    const base = server['PUT /profile'];
    let end = 0;
    server['PUT /profile'] = (body) => {
      if ('food_unsure' in body || body.dob !== '1990-01-01') wrong.push({ body });
      if (Array.isArray(body.diet_restrictions)) {
        out += 1;
        const before = names(onServer()), list = names(body.diet_restrictions), phone = [...listOfCopy(), ...names(copy()?.food_unsure)];
        const shows = isOpen(view) ? look(view) : null, none = page.none && !(shows && names(shows).length);
        // Lost: what the server had and this save does not name. Right only if tapped off, under a None that stands, or never known here with no read.
        const lost = before.filter((a) => !list.includes(a) && !page.off.has(a) && !none && (page.read || phone.includes(a) || (shows ?? []).includes(a)));
        const unshown = names(shows).filter((a) => !list.includes(a));
        const gained = list.filter((a) => !before.includes(a) && !page.seen.has(a) && !(shows ?? []).includes(a) && !phone.includes(a));
        if (lost.length || unshown.length || gained.length) wrong.push({ lost, unshown, gained, list, before, phone, shows, story: [...story] });
      }
      if (end === 2) return 'no answer';
      if (end === 3) return { status: 500 };
      const reply = base(body);
      return end === 1 ? 'no answer' : reply;
    };
    for (let step = 0; step < 7; step += 1) {
      const what = dice(10);
      if (what < 2) otherPhone();
      else if (what < 3) {
        await letGo('no answer');
        const disk = JSON.parse(String(await AsyncStorage.getItem('prefs:auth.user_data'))) as CurrentUser, mine = row;
        await act(async () => { await userCache.setUserCache(client('somebody-else', { ...ROW })); });
        await act(async () => { await userCache.setUserCache(disk); });
        row = mine; story.push('a new start');
      } else if (what < 4) {
        await letGo(); noReads = dice(3) === 0;
        await go(view, 'Profile'); story.push(`Profile ${noReads ? 'without a read' : 'read'}: ${says(view, FOOD)}`); await back(view); noReads = false;
      } else {
        const viaProfile = dice(4) > 0;
        if (viaProfile) {
          await letGo('no answer');
          if (dice(4) > 0) slow = hold('GET /profile');
          await go(view, 'Profile'); await edits(view);
        } else await go(view, 'EditProfile');
        page.off = new Set(); page.seen = new Set(look(view)); page.none = false;
        for (let n = 1 + dice(3); n > 0; n -= 1) {
          const name = TAPS[dice(5)], was = chosen(view, name), stood = names(look(view));
          await tap(view, name);
          if (name === 'None') { if (!was) stood.forEach((a) => page.off.add(a)); } else if (was) page.off.add(name); else page.off.delete(name);
          look(view).forEach((a) => page.seen.add(a));
          story.push(`tap ${name}: ${look(view)}`);
        }
        if (dice(4) === 0) await types(view, String(140 + dice(20)));
        if (dice(5) === 0) otherPhone();
        if (slow && dice(3) === 0) { await letGo(); look(view).forEach((a) => page.seen.add(a)); story.push(`Profile's read lands: ${look(view)}`); }
        for (let tries = 1 + dice(2); tries > 0 && view.queryByLabelText('Save profile'); tries -= 1) {
          end = dice(4); page.read = false; page.none = look(view).join() === 'None';
          const before = saves().length, own = hold('GET /auth/me'), answers = dice(2) === 0;
          const put = dice(3) === 0 ? hold('PUT /profile') : null;
          noReads = dice(3) === 0; // of Profile, when it comes to the front again
          await save(view);
          if (dice(6) === 0) otherPhone(); // after the read was asked for
          if (slow && dice(2) === 0) { during += 1; await letGo(); look(view).forEach((a) => page.seen.add(a)); story.push(`Profile's read lands while Save waits: ${look(view)}`); }
          const left = dice(6) === 0;
          if (left) { await back(view); story.push('Back'); }
          page.read = answers;
          story.push(`save, own read ${answers ? 'answers' : 'fails'}, ${['good', 'lost there', 'never there', 'refused'][end]}, server ${JSON.stringify(onServer())}, phone ${JSON.stringify([copy()?.diet_restrictions, copy()?.dietary_restrictions, copy()?.food_unsure])}`);
          await own(answers ? { status: 200, data: client(me(), { ...row }) } : 'no answer');
          if (slow && dice(2) === 0) { await letGo(); story.push(`Profile's read lands while the save is out: ${look(view)}`); }
          await put?.();
          if (saves().length === before) held += 1;
          story.push(`then server ${JSON.stringify(onServer())}, page ${isOpen(view) ? look(view) : 'closed'}`);
          look(view).forEach((a) => page.seen.add(a));
          if (left) break;
        }
        while (!view.queryByTestId('you-index')) await back(view);
        noReads = false;
      }
      if (wrong.length) break;
    }
    await letGo('no answer');
    expect(wrong).toEqual([]);
    expect(row.date_of_birth).toBe('1990-01-01T00:00:00.000Z');
  }, 60000);
  it('they did save, were held back, and had reads land in the wait', () => { expect([out > 100, held > 10, during > 20]).toEqual([true, true, true]); });
});
