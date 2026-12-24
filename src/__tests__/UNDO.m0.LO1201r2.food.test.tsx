/**
 * LO round 2 of growth-project-mobile#1201 (LO lens): a food save goes out with what the page shows after its own read.
 * The stand-ins of the first part are those of profileOpenedAgain.test.tsx; the cases are this review's own.
 */
jest.mock('../screens/client/EditProfileScreen', () => jest.requireActual('../screens/client/EditProfileScreen.m0'));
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

describe('1 the read of Profile and the read of Save, in every order', () => {
  const STARTS = ['another phone saved nuts', 'nuts were saved here and the answer was lost', 'nuts were named at sign-up, whose last read failed'] as const;
  const PROFILE = ['before Save', 'while Save waits', 'while the save is out', 'fails while Save waits', 'never'] as const;
  const OWN = ['answers', 'no answer', 'a 500', 'the row of another account', 'never comes'] as const;
  const TAPS = [['Soy'], ['Soy', 'None']] as const;
  type Case = [(typeof STARTS)[number], (typeof PROFILE)[number], (typeof OWN)[number], (typeof TAPS)[number]];
  const CASES: Case[] = STARTS.flatMap((s) => PROFILE.flatMap((p) => OWN.flatMap((o) => TAPS.map((t) => [s, p, o, t] as Case))))
    .filter(([, p, o]) => o !== 'never comes' || p === 'while Save waits' || p === 'never');
  it.each(CASES)('%s; Profile: %s; own read: %s; tapped %j', async (start, profile, own, taps) => {
    let view: View;
    if (start === STARTS[0]) { view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] }); await tab(view, 'you'); }
    else if (start === STARTS[2]) { view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: null }); await tab(view, 'you'); }
    else {
      view = await starts();
      await tab(view, 'you'); await go(view, 'EditProfile');
      const put = hold('PUT /profile');
      await tap(view, NUTS); await save(view); await put('no answer'); await back(view);
      expect([onServer(), copy()?.diet_restrictions]).toEqual([[NUTS], undefined]);
    }
    const before = { saves: saves().length, alerts: alert.mock.calls.length, me: asked('GET /auth/me') };
    const slow = hold('GET /profile');
    await go(view, 'Profile'); await edits(view);
    await tap(view, ...taps);
    if (profile === 'before Save') await slow();
    const atSave = look(view);
    const mine = hold('GET /auth/me'), put = hold('PUT /profile');
    await save(view);
    expect(asked('GET /auth/me') - before.me).toBe(1);
    if (profile === 'while Save waits') await slow();
    if (profile === 'fails while Save waits') await slow('no answer');
    const shows = look(view); // what stands on the page when Save's own read ends
    if (own === 'answers') await mine();
    else if (own === 'no answer') await mine('no answer');
    else if (own === 'a 500') await mine({ status: 500 });
    else if (own === 'the row of another account') await mine({ status: 200, data: client('a-stranger', { ...ROW, dietary_restrictions: ['fish'] }) });
    else await act(async () => { await new Promise((r) => setTimeout(r, 4200)); });
    const out = saves().slice(before.saves);
    if (profile === 'while the save is out') await slow();
    await put();
    if (profile === 'never') await slow('no answer');

    const known = profile === 'before Save' || profile === 'while Save waits', read = own === 'answers', soy = taps.length === 1;
    const heldBack = start !== STARTS[0] && !known && !read && (soy || start === STARTS[2]);
    const gaveWay = !soy && profile === 'while Save waits';
    const expected = heldBack || gaveWay ? { sent: 0, server: [NUTS], open: true }
      : { sent: 1, server: soy ? (known || read ? [NUTS, 'Soy'] : ['Soy']) : known ? [NUTS] : [], open: false };
    expect({ sent: out.length, server: names(onServer()), open: isOpen(view) }).toEqual(expected);
    expect(alert.mock.calls.length - before.alerts).toBe(heldBack ? 1 : 0);
    // Whatever the page showed as picked when its own read ended went out; None went out only where None stood.
    if (out.length) {
      const list = names(out[0].body.diet_restrictions);
      expect(list).toEqual(expect.arrayContaining(names(shows)));
      if (list.length === 0) expect([atSave, shows]).toEqual([['None'], ['None']]);
      expect('food_unsure' in out[0].body).toBe(false);
      expect([listOfCopy(), copy()?.food_unsure]).toEqual([names(onServer()), []]); // the phone ends with what the server has
    } else {
      if (known) expect(shows).toEqual([NUTS, ...(soy ? ['Soy'] : [])]);
      // Pressed again with the line back: what stands there now is what is saved.
      const stands = look(view);
      await save(view);
      expect([names(onServer()), isOpen(view)]).toEqual([names(stands.includes('None') ? [] : [...stands, NUTS]).filter((n, i, all) => all.indexOf(n) === i), false]);
    }
  }, 30000);
});

describe('2 None on purpose, taken off on purpose, Back, and who is asked', () => {
  /** Profile has read the nuts and is read again, slowly, when Edit profile is opened over it. */
  async function shownThenSlow(over: object = { dietary_restrictions: ['nuts'] }) {
    const view = await starts(over, { dietary_restrictions: [] });
    await tab(view, 'you'); await go(view, 'Profile'); expect(says(view, FOOD)).toContain(NUTS);
    await tab(view, 'home');
    const slow = hold('GET /profile');
    await tab(view, 'you'); await edits(view);
    expect(chosen(view, NUTS)).toBe(true);
    return { view, slow };
  }
  it.each([['answers', undefined], ['no answer', 'no answer'], ['a 500', { status: 500 }]] as [string, Reply | undefined][])('None tapped over the nuts it showed; Profile names them once more while Save waits; own read: %s: None is saved', async (_name, answer) => {
    const { view, slow } = await shownThenSlow();
    await tap(view, 'None');
    const own = hold('GET /auth/me');
    await save(view); await slow();
    expect(look(view)).toEqual(['None']);
    await own(answer);
    expect([onServer(), isOpen(view), alert.mock.calls.length, listOfCopy()]).toEqual([['None'], false, 0, []]);
  });
  it.each([['answers', undefined], ['no answer', 'no answer']] as [string, Reply | undefined][])('nuts taken off and Soy tapped, the same; own read: %s: the nuts are off', async (_name, answer) => {
    const { view, slow } = await shownThenSlow();
    await tap(view, NUTS, 'Soy');
    const own = hold('GET /auth/me');
    await save(view); await slow(); await own(answer);
    expect([onServer(), isOpen(view)]).toEqual([['Soy'], false]);
  });
  it('None gave way: tapped again it is said of the allergy too, and saved', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you');
    const slow = hold('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy', 'None'); await types(view, '149');
    const own = hold('GET /auth/me');
    await save(view); await slow(); await own('no answer');
    expect([saves().length, look(view), weight(view)]).toEqual([0, [NUTS], '149']);
    await tap(view, 'None'); expect(look(view)).toEqual(['None']);
    await save(view);
    expect([saves().length, onServer(), row.current_weight_lbs, isOpen(view)]).toEqual([1, ['None'], 149, false]);
  });
  it('an answer without a chip of its own (Halal only) comes in under None while Save waits: it stands on the page and is kept', async () => {
    const view = await starts({ dietary_restrictions: ['halal'] }, { dietary_restrictions: [] });
    await tab(view, 'you');
    const slow = hold('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy', 'None');
    const own = hold('GET /auth/me');
    await save(view); await slow(); await own('no answer');
    expect([saves().length, look(view)]).toEqual([0, ['Halal only']]);
    await save(view);
    expect(onServer()).toEqual(['halal']);
  });
  it.each([['Soy', [NUTS, 'Soy']], ['None', [NUTS]]] as const)('%s tapped, Save, Back while it waits for its read: Profile reads the nuts in front, the save has no read: the nuts stay, and the weight is saved', async (name, end) => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you');
    const first = hold('GET /profile');
    await go(view, 'Profile'); await edits(view);
    await tap(view, ...(name === 'None' ? ['Soy', 'None'] : ['Soy'])); await types(view, '149');
    const own = hold('GET /auth/me');
    await save(view); await back(view); // Profile is in front again and reads
    expect(says(view, FOOD)).toBe(NUTS);
    await own('no answer'); await first();
    expect([names(onServer()), row.current_weight_lbs, alert.mock.calls.length]).toEqual([end, 149, 0]);
    expect(says(view, FOOD).split(', ').sort()).toEqual(end);
    expect(listOfCopy()).toEqual(end);
  });
  it('signed out while Save waits for its read, and somebody else in: nothing goes out, and that person has own answers alone', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you');
    const slow = hold('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy');
    const own = hold('GET /auth/me');
    await save(view);
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    const next = client('client-next', { ...ROW, dietary_restrictions: ['fish'] });
    await signsIn(next); await view.findByTestId('nav-client');
    await slow(); await own();
    expect([saves().length, listOfCopy(), alert.mock.calls.length]).toEqual([0, ['Fish'], 0]);
    expect(JSON.stringify(userCache.readUserCacheSync())).not.toContain('nuts');
  });
  it('no food touched: Save asks the server nothing first, waits for nothing, and names no food', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you'); await go(view, 'EditProfile'); await types(view, '149');
    const before = asked('GET /auth/me');
    noReads = true;
    await save(view);
    expect([asked('GET /auth/me') - before, saves().length, 'diet_restrictions' in saves()[0].body, onServer(), isOpen(view)]).toEqual([0, 1, false, ['nuts'], false]);
  });
  it('two saves in a row; Profile reads while the second waits for the first: both go out in turn, each asks once, and all is kept', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you'); await go(view, 'Profile'); await edits(view); // nuts are known
    const one = hold('PUT /profile');
    await tap(view, 'Soy'); await save(view); await back(view); await edits(view);
    const before = asked('GET /auth/me');
    await tap(view, 'Fish'); await save(view);
    expect([saves().length, asked('GET /auth/me') - before]).toEqual([1, 0]); // it waits, and has not asked yet
    noReads = true;
    await one();
    expect([saves().length, asked('GET /auth/me') - before, names(onServer())]).toEqual([2, 1, ['Fish', NUTS, 'Soy']]);
  });
});

/**
 * Clients at random, another phone among them. Every read of Profile can be slow and land before Save, while Save waits for
 * its own read, or while the save is out; Save's own read answers or not; the save is good, lost there, never there or
 * refused; Back while it waits; a new start of the app; the other phone adds an allergy at any time.
 */
describe('3 clients at random', () => {
  const TAPS = [NUTS, 'Soy', 'Fish', 'Egg Allergy', 'None'];
  let out = 0, held = 0, during = 0;
  it.each(Array.from({ length: 80 }, (_, i) => i + 1))('client %i', async (seed) => {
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
