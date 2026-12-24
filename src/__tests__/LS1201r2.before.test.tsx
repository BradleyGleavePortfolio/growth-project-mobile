// @ts-nocheck
jest.mock('../screens/client/EditProfileScreen', () => jest.requireActual('../screens/client/EditProfileScreen.LSold'));
/**
 * Review seat LS, round 2 of growth-project-mobile#1201. The head of this file (the real pages in real tabs, the real copy, a
 * stand-in server) is taken from profileOpenedAgain.test.tsx of the pull request; the cases are the seat's own.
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

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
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

type Start = 'another phone' | 'never asked here' | 'a lost save' | 'known here';
type Lands = 'before Save' | 'while Save waits' | 'while the save is on its way' | 'after it all' | 'never';
const TAPS: Record<string, string[]> = { Soy: ['Soy'], None: ['None'], 'Soy, then None': ['Soy', 'None'], 'the nuts once': [NUTS], 'the nuts twice': [NUTS, NUTS] };
const LANDS: Lands[] = ['before Save', 'while Save waits', 'while the save is on its way', 'after it all', 'never'];
const named = (list: unknown) => (Array.isArray(list) ? list : []).map((w: string) => (w === 'nuts' ? NUTS : w)).filter((w: string) => w !== 'None').sort();
const picked = (view: View) => [NUTS, 'Soy', 'Fish', 'Halal only'].filter((a) => chosen(view, a)).sort();

async function opened(start: Start) {
  if (start === 'another phone') return starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
  if (start === 'never asked here') return starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: null });
  if (start === 'known here') return starts({ dietary_restrictions: ['nuts'] });
  const view = await starts();
  await lostNuts(view);
  await tab(view, 'home');
  return view;
}
/** By hand, from the rule: what the page shows as picked goes out; what was taken out there is gone; None tapped on purpose is none. */
function expected(start: Start, taps: string, lands: Lands, own: boolean): { sent: boolean; nuts: boolean; soy: boolean } {
  const here = start === 'known here', none = taps.endsWith('None');
  const knows = here || lands === 'before Save' || lands === 'while Save waits';
  const out = (here && (none || taps === 'the nuts once')) || (start === 'a lost save' && taps === 'the nuts twice');
  if (none && !here && lands === 'while Save waits') return { sent: false, nuts: true, soy: false };
  if (!own && !knows) {
    if (start === 'never asked here') return { sent: false, nuts: true, soy: false };
    if (start === 'a lost save' && taps === 'Soy') return { sent: false, nuts: true, soy: false };
    if (start === 'another phone' && !none && taps !== 'the nuts once') return { sent: true, nuts: false, soy: taps === 'Soy' }; // the known limit, ruled
  }
  return { sent: true, nuts: !out && !(none && !(knows && !here)), soy: taps === 'Soy' };
}
async function walked(start: Start, taps: string, lands: Lands, own: true | false | 'never', end: 'good' | 'lost') {
  const view = await opened(start);
  await tab(view, 'you');
  const slow = late('GET /profile');
  await go(view, 'Profile'); await edits(view);
  // None stands picked where the copy holds an empty list: tapped on purpose there it goes off, and then on.
  await tap(view, ...(taps === 'None' && chosen(view, 'None') ? ['None', 'None'] : TAPS[taps]));
  if (taps.endsWith('None')) expect(chosen(view, 'None')).toBe(true);
  if (lands === 'before Save') await slow();
  const answer = late('GET /auth/me'), put = late('PUT /profile'), before = saves().length;
  await save(view);
  if (lands === 'while Save waits') await slow();
  const shown = picked(view), none = chosen(view, 'None');
  if (own === 'never') await act(async () => { await new Promise((r) => setTimeout(r, 4100)); }); else await answer(own ? undefined : 'no answer');
  const sentNow = saves().slice(before);
  if (sentNow.length > 0) {
    const went = named(sentNow[0].body.diet_restrictions);
    // What the page showed as picked goes out, whatever else the server's own list adds.
    expect({ went: shown.every((a) => went.includes(a)), none: !none || went.length === 0 }).toEqual({ went: true, none: true });
    expect('food_unsure' in sentNow[0].body).toBe(false);
  }
  if (lands === 'while the save is on its way') await slow();
  if (sentNow.length > 0) await put(end === 'good' ? undefined : 'no answer');
  if (lands === 'after it all') await slow();
  const wish = expected(start, taps, lands, own === true);
  const has = named(onServer());
  expect({ sent: sentNow.length === 1, nuts: has.includes(NUTS), soy: has.includes('Soy') }).toEqual(wish);
  if (!wish.sent) expect([!!view.queryByLabelText('Save profile'), alert.mock.calls.filter((c) => c[0] === "Couldn't save").length > (start === 'a lost save' ? 1 : 0)]).toEqual([true, !(taps.endsWith('None') && lands === 'while Save waits' && start !== 'known here')]);
  if (wish.sent && end === 'good') expect([named(copy()?.diet_restrictions), copy()?.food_unsure, !!view.queryByLabelText('Save profile')]).toEqual([has, [], false]);
  if (wish.sent && end === 'lost') {
    // Another answer without any read: what the server has by now is not lost. More can come back: Profile's row can be from
    // before the save whose answer was lost, and then stands picked on the page.
    noReads = true;
    await tap(view, 'Fish');
    const stood = picked(view);
    await save(view);
    const now = named(onServer());
    expect({ lost: has.filter((a) => !now.includes(a)), more: now.filter((a) => !has.includes(a) && !stood.includes(a)) }).toEqual({ lost: [], more: [] });
  }
}
describe.each(['another phone', 'a lost save'] as Start[])('%s', (start) => {
  describe.each(['while Save waits'] as Lands[])("Profile's read lands %s", (lands) => {
    describe.each([true, false] as const)("Save's own read answers: %s", (own) => {
      describe.each(['good'] as const)('the save itself: %s', (end) => {
        it.each(Object.keys(TAPS))('%s', async (taps) => { await walked(start, taps, lands, own, end); }, 20000);
      });
    });
  });
});
describe('while Save waits for its own read', () => {
  it('None, the allergy comes in and the page shows it; None tapped once more on purpose is none', async () => {
    const view = await opened('another phone');
    await tab(view, 'you');
    const slow = late('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy', 'None');
    const own = late('GET /auth/me');
    await save(view); await slow(); await own('no answer');
    expect([saves().length, picked(view), chosen(view, 'None')]).toEqual([0, [NUTS], false]);
    noReads = true;
    await tap(view, 'None'); expect(chosen(view, 'None')).toBe(true); await save(view);
    expect([named(onServer()), saves().length]).toEqual([[], 1]);
  });
  it('Back is tapped, Profile reads again in front, and its answer comes first: the allergy goes out with the soy', async () => {
    const view = await opened('another phone');
    await tab(view, 'you');
    const first = late('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy');
    const own = late('GET /auth/me');
    await save(view);
    const second = late('GET /profile');
    await back(view); await first(); // of a page no longer in front: too old to count
    await second(); await own('no answer');
    expect([named(onServer()), says(view, FOOD)]).toEqual([[NUTS, 'Soy'].sort(), 'Nut Allergy, Soy']);
  });
  it('Back is tapped after None, and the allergy comes in: it stays on the server', async () => {
    const view = await opened('another phone');
    await tab(view, 'you');
    await go(view, 'Profile'); noReads = false;
    await tab(view, 'home'); await tab(view, 'you'); // read by now
    row = { ...row, dietary_restrictions: ['nuts', 'dairy'] }; // and the other phone saves once more
    await edits(view); await tap(view, 'None');
    const own = late('GET /auth/me');
    await save(view); await back(view); await own('no answer');
    expect(onServer()).toEqual(['dairy']);
  });
  it('an answer without a choice of its own (Halal only) comes in with it: both go out', async () => {
    const view = await starts({ dietary_restrictions: ['nuts', 'halal'] }, { dietary_restrictions: [] });
    await tab(view, 'you');
    const slow = late('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy');
    const own = late('GET /auth/me');
    await save(view); await slow();
    expect(picked(view)).toEqual(['Halal only', NUTS, 'Soy']);
    await own('no answer');
    expect(onServer()).toEqual(['nuts', 'halal', 'Soy']);
  });
  it('a weight and a place go out with it as typed, and equipment follows the place', async () => {
    const view = await opened('another phone');
    await tab(view, 'you');
    const slow = late('GET /profile');
    await go(view, 'Profile'); await edits(view); await tap(view, 'Soy', 'A gym'); await types(view, '149');
    const own = late('GET /auth/me');
    await save(view); await slow(); await own('no answer');
    expect([saves()[0].body.current_weight, saves()[0].body.gym_membership, saves()[0].body.dob, Array.isArray(saves()[0].body.equipment_access), saves()[0].body.diet_restrictions]).toEqual([149, 'yes_regular', '1990-01-01', true, ['nuts', 'Soy']]);
  });
  it('signed out, and another person is in when the read is answered: nothing is sent, and the copy of that person stays', async () => {
    const view = await opened('known here');
    await toEdit(view); await tap(view, 'Soy');
    const own = late('GET /auth/me');
    await save(view);
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    const mine = { ...ROW, dietary_restrictions: ['Fish'], date_of_birth: '1985-05-05T00:00:00.000Z' };
    await signsIn(client('somebody-else', mine)); await view.findByTestId('nav-client');
    const was = JSON.stringify(copy());
    await own();
    expect([saves().length, JSON.stringify(copy()), alert.mock.calls.length]).toEqual([0, was, 0]);
  });
  it('the weight alone: no read of the account is asked for', async () => {
    const view = await opened('known here');
    await toEdit(view); await types(view, '149');
    const asked = sent.filter((s) => s.route === 'GET /auth/me').length;
    await save(view);
    expect([sent.filter((s) => s.route === 'GET /auth/me').length - asked, saves().length, 'diet_restrictions' in saves()[0].body]).toEqual([0, 1, false]);
  });
  it('the account and Profile each read once for a food save, and the save goes out once', async () => {
    const view = await opened('known here');
    await toEdit(view); await tap(view, 'Soy');
    const asked = sent.filter((s) => s.route === 'GET /auth/me').length;
    await save(view);
    expect([sent.filter((s) => s.route === 'GET /auth/me').length - asked, saves().length]).toEqual([1, 1]);
  });
  it('two saves after another from two openings: the second waits, asks, and takes over what the first saved', async () => {
    const view = await opened('known here');
    await toEdit(view); await tap(view, 'Soy');
    const one = late('PUT /profile');
    await save(view); await back(view); await go(view, 'EditProfile');
    await tap(view, 'Fish'); noReads = true;
    await save(view); // waits for the first
    expect(saves().length).toBe(1);
    await one();
    expect([named(onServer()), saves().length]).toEqual([['Fish', NUTS, 'Soy'].sort(), 2]);
  });
});
