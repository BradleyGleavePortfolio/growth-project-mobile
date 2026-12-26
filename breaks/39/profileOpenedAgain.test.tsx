/**
 * PROFILE-REOPEN-M: Edit profile, opened again while a save still runs, follows the copy on the phone and never writes
 * back what that save changed. The real pages in real tabs and stacks, with the real copy; the server is a stand-in that
 * keeps the row as growth-project-backend does (src/profile/profile.service.ts). A1 to A4 and the lost read of Profile
 * are from the LO audit of growth-project-mobile#1162, "one client, two openings" and "a failed save" from the LS audit;
 * G1 to G7 and the cases of what Profile says after a lost answer are from both audits of growth-project-mobile#1195.
 * PROFILE-DATE-M, at the end: the date of birth as the server sends it, what Profile has read fills the copy, and what a
 * lost save may have left outlives a new start of the app. P2, P4 and CHAIN are from the LS audit, round 2 of #1195.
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
jest.mock('../../src/navigation/AuthNavigator', () => mockPage('nav-auth'));
jest.mock('../../src/navigation/CoachNavigator', () => mockPage('nav-coach'));
jest.mock('../../src/navigation/CoachWizardNavigator', () => mockPage('nav-coach-setup'));
/** The client app: real tabs. Home holds the real notice; the You tab holds its index, the real Profile and the real Edit profile. */
jest.mock('../../src/components/community/MilestoneCabinet', () => () => null);
jest.mock('../../src/navigation/ClientNavigator', () => () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const { createBottomTabNavigator } = jest.requireActual('@react-navigation/bottom-tabs');
  const Stack = (mockStack.it ??= createNativeStackNavigator());
  const Tabs = (mockStack.tabs ??= createBottomTabNavigator());
  mockStack.Home ??= () => {
    const { HomeNoticeSlot } = require('../../src/components/home/HomeNoticeSlot');
    const Nudge = require('../../src/components/home/ProfileNudge').default;
    return React.createElement(React.Fragment, null, React.createElement(Text, { testID: 'nav-client' }, 'Home'),
      React.createElement(HomeNoticeSlot, null, React.createElement(Nudge, { hasCoachPlan: false, hasTargets: true })));
  };
  mockStack.Index ??= ({ navigation }: { navigation: { navigate: (page: string) => void } }) =>
    React.createElement(React.Fragment, null, React.createElement(Text, { testID: 'you-index' }, 'You'),
      ...['Profile', 'EditProfile', 'Recipes'].map((page) => React.createElement(Text, { key: page, testID: `open-${page}`, onPress: () => navigation.navigate(page) }, page)));
  mockStack.You ??= () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'MoreIndex', component: mockStack.Index }),
    React.createElement(Stack.Screen, { name: 'Profile', component: require('../../src/screens/client/ProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../../src/screens/client/EditProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'Recipes', component: require('../../src/screens/client/RecipesScreen').default }));
  return React.createElement(Tabs.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Tabs.Screen, { name: 'Home', component: mockStack.Home, options: { tabBarButtonTestID: 'tab-home' } }),
    React.createElement(Tabs.Screen, { name: 'MoreTab', component: mockStack.You, options: { tabBarButtonTestID: 'tab-you' } }));
});
jest.mock('../../src/navigation/ConsultationOnboardingNavigator', () => mockPage('nav-setup'));
jest.mock('../../src/navigation/OnboardingNavigator', () => () => null);
jest.mock('../../src/components/OfflineBanner', () => () => null);
jest.mock('../../src/components/PackageSelectionSheet', () => () => null);
jest.mock('../../src/screens/client/Day1WinScreen', () => () => null);
jest.mock('../../src/lib/packagePromptGate', () => ({ packagePromptDueAtStart: jest.fn(async () => false) }));
jest.mock('../../src/entitlements/EntitlementProvider', () => ({
  EntitlementProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('../../src/entitlements/dunning/DunningLockoutProvider', () => ({
  DunningLockoutProvider: ({ children }: { children: unknown }) => children,
}));
jest.mock('../../src/services/support/crisp.service', () => ({
  initCrisp: jest.fn(),
  syncCrispIdentity: jest.fn(),
  resetCrispIdentity: jest.fn(),
}));
jest.mock('../../src/hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../src/services/foodLogQueue', () => ({
  flush: jest.fn(async () => ({ flushed: 0 })),
  readWaterWeight: jest.fn(async () => []),
  getQueueLength: jest.fn(async () => 0),
  countWaterWeight: jest.fn(async () => ({ water: 0, weighIns: 0 })),
}));
jest.mock('../../src/offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0),
  deleteWorkoutLogsForUser: jest.fn(async () => 0),
  pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../../src/offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../../src/services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn() }));
jest.mock('../../src/lib/analytics', () => ({ track: jest.fn(), identify: jest.fn(), reset: jest.fn() }));

jest.mock('../../src/screens/client/EditProfileScreen', () => jest.requireActual('./EditProfileScreen'));
import React from 'react';
import { Alert, ScrollView, StyleSheet, View as Box } from 'react-native';
import { act, cleanup, configure, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../../src/navigation/RootNavigator';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../../src/services/api';
import { queryClient } from '../../src/services/queryClient';
import { signOut } from '../../src/services/authActions';
import { secureStorage } from '../../src/services/secureStorage';
import { __resetSessionFenceForTests } from '../../src/services/sessionFence';
import { dunningLockoutStore } from '../../src/entitlements/dunning/dunningLockoutStore';
import * as userCache from '../../src/lib/userCache';
import { allergensFromRestrictions as hides } from '../../src/lib/__fixtures__/serverAllergens';
import { calcBMR, calcMacros, calcTDEE, calculateAge } from '../../src/utils/nutrition';
import { authEvents } from '../../src/utils/authEvents';
import { lightTokens } from '../../src/theme/tokens';
import { keepOnboardingDone, noteOnboardingShown, restoreOnboardingDoneAtSignIn } from '../../src/lib/profileOnboarding';
import type { CurrentUser } from '../../src/hooks/useCurrentUser';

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

describe('Save, Back, opened again, then the answer', () => {
  const answered = async () => { const { view, answer } = await again(threeAnswers); await answer(); expect(row).toMatchObject(SAVED); return view; };
  it('A1 the page that is open now shows what has just been saved, and stays open', async () => {
    const view = await answered();
    expect([place(view), weight(view), chosen(view, 'Nut Allergy')]).toEqual(['Bodyweight only', '145', true]);
  });
  it('A2 something else saved from it does not undo the first save', async () => {
    const view = await answered();
    await tap(view, 'Active'); await save(view);
    expect(row).toMatchObject({ ...SAVED, activity_level: 'active' });
  });
  it('A3 after that Profile and Edit profile name one place', async () => {
    const view = await answered();
    await tap(view, 'Active'); await save(view);
    await go(view, 'EditProfile'); const edit = place(view); await back(view);
    await go(view, 'Profile');
    expect([edit, says(view, 'Equipment')]).toEqual(['Bodyweight only', 'Bodyweight only']);
  });
  it('A4 Soy picked on it, the read before the save has no answer: the nut allergy just saved stays on the server', async () => {
    const view = await answered();
    noReads = true;
    await tap(view, 'Soy'); await save(view);
    expect(row.dietary_restrictions).toEqual(['Nut Allergy', 'Soy']);
  });
  it('the answer lands while another tab is in front: the page shows it when the client comes back', async () => {
    const { view, answer } = await again(threeAnswers);
    await tab(view, 'home'); await answer(); await tab(view, 'you');
    expect([place(view), weight(view), chosen(view, 'Nut Allergy')]).toEqual(['Bodyweight only', '145', true]);
  });
  it('a weight typed before the answer stays, the allergy comes in, and both are saved', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await types(view, '143'); await answer();
    expect([weight(view), chosen(view, 'Nut Allergy')]).toEqual(['143', true]);
    await tap(view, 'Active'); await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 143, activity_level: 'active', dietary_restrictions: ['Nut Allergy'] });
  });
  it('one allergy taken off while the answer brings another in: the first stays off, the other is kept', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'Soy'); await answer();
    expect([chosen(view, 'Soy'), chosen(view, 'Nut Allergy')]).toEqual([false, true]);
    noReads = true;
    await save(view);
    expect(row.dietary_restrictions).toEqual(['Nut Allergy']);
  });
  it('None tapped before the answer brings an allergy in: the allergy stands on the page, and None tapped again takes it out', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None');
    expect([chosen(view, 'None'), chosen(view, 'Soy')]).toEqual([true, false]);
    await answer();
    expect([chosen(view, 'None'), chosen(view, 'Soy'), chosen(view, 'Nut Allergy')]).toEqual([false, false, true]);
    await save(view);
    expect(row.dietary_restrictions).toEqual(['Nut Allergy']);
    await go(view, 'EditProfile'); await tap(view, 'None'); await save(view);
    expect(row.dietary_restrictions).toEqual(['None']);
  });
  it('an allergy the first save took off does not come back with a tap on another one', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['nuts'] });
    await tap(view, 'Soy'); await answer();
    expect([chosen(view, 'Soy'), chosen(view, 'Nut Allergy')]).toEqual([true, false]);
    await save(view);
    expect(row.dietary_restrictions).toEqual(['Soy']);
    await go(view, 'EditProfile');
    expect([chosen(view, 'Soy'), chosen(view, 'Nut Allergy')]).toEqual([true, false]);
  });
  it('an answer without a choice of its own that the first save took out keeps its place, so nothing under it moves', async () => {
    const { view, answer } = await again((v) => tap(v, 'Halal only'), { dietary_restrictions: ['halal', 'nuts'] });
    await answer();
    expect(view.queryAllByLabelText('Halal only')).toHaveLength(1);
    expect([chosen(view, 'Halal only'), chosen(view, 'Nut Allergy')]).toEqual([false, true]);
  });
});

it('PROFILE-EDIT-C-M 1: opened from the notice on Home the page is green, with its title, in the tab of You', async () => {
  const view = await starts({ target_weight_lbs: null });
  await fireEvent.press(view.getByLabelText(/^Complete your profile/));
  expect(StyleSheet.flatten(view.getByTestId('you-bar-inset', { includeHiddenElements: true }).props.style)).toMatchObject({ backgroundColor: lightTokens.surface.masthead });
  expect(view.getByRole('header', { name: 'Edit profile' })).toBeTruthy();
  expect(view.getByText('Save progress')).toBeTruthy();
});

describe('Save on the page opened again, the first save still on its way', () => {
  it('it goes out after the answer, and takes back nothing the first one saved', async () => {
    const { view, answer } = await again(threeAnswers);
    noReads = true;
    await tap(view, 'Soy'); await save(view);
    expect(view.getByLabelText('Save profile')).toBeBusy();
    await answer();
    expect(row).toMatchObject({ ...SAVED, dietary_restrictions: ['Nut Allergy', 'Soy'] });
    expect(saves()).toHaveLength(2);
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it('None tapped and Save pressed, then the first save brings an allergy in: nothing is sent, the page stays open with it picked and in sight, and the next Save sends what stands there', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    // Where the phone says the card of the food answers stands on the page; the page stops 12 points over it.
    jest.spyOn(Box.prototype, 'measureLayout').mockImplementation(function (this: { props: { testID?: string } }, ...[, place]: Parameters<Box['measureLayout']>) {
      if (this.props.testID === 'edit-food') place(24, 1152, 342, 620);
    } as never);
    const comesTo = jest.mocked(ScrollView.prototype.scrollTo).mockClear();
    await tap(view, 'None'); await types(view, '145'); await save(view);
    expect(chosen(view, 'None')).toBe(true);
    expect(comesTo).not.toHaveBeenCalled();
    await answer();
    expect(comesTo.mock.calls).toEqual([[{ y: 1140, animated: false }]]); // Save stands at the foot, the food answers far above it
    expect([saves().length, row.dietary_restrictions]).toEqual([1, ['soy', 'Nut Allergy']]);
    expect([!!view.queryByLabelText('Save profile'), weight(view), ...['None', 'Soy', 'Nut Allergy'].map((n) => chosen(view, n))]).toEqual([true, '145', false, false, true]);
    await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect(view.queryByTestId('you-index')).toBeTruthy();
  });
  it('the same, but the client has gone Back meanwhile: the weight is saved all the same, and the allergy stays', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await tap(view, 'None'); await types(view, '145'); await save(view); await back(view); await answer();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect(alert).not.toHaveBeenCalled();
  });
  it('None stands there from before and nobody tapped it: the weight is saved, and the allergy of the first save stays', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    expect(chosen(view, 'None')).toBe(true);
    await types(view, '145'); await save(view); await answer();
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
  });
  it('the first save is refused: the second one goes out with its own change alone', async () => {
    const { view, answer } = await again(threeAnswers, {}, {}, 'with the answer');
    await tap(view, 'Soy'); await save(view);
    await answer({ status: 500 });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({ current_weight_lbs: 150, dietary_restrictions: ['Soy'], equipment_access: ['home_gym', 'dumbbells'] });
  });
  it('the first save reached the server and its answer was lost: with no read either nothing is sent and the page says so, then the allergy stays', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'));
    await answer('no answer');
    noReads = true;
    await tap(view, 'Soy'); await save(view);
    expect([saves().length, alert.mock.calls.length, row.dietary_restrictions, chosen(view, 'Soy')]).toEqual([1, 2, ['Nut Allergy'], true]);
    await tap(view, 'None'); await save(view); // None is said for all of them
    expect(row.dietary_restrictions).toEqual(['None']);
  });
  it('after it a second save that has no answer either does not make the phone forget the first', async () => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), { dietary_restrictions: ['soy'] });
    await answer('no answer');
    const none = late('PUT /profile', 'with the answer');
    await tap(view, 'None'); await save(view); await none('no answer'); await back(view);
    await go(view, 'EditProfile');
    noReads = true;
    await tap(view, 'Fish'); await save(view);
    expect(saves().map((s) => s.body.diet_restrictions)).toEqual([['soy', 'Nut Allergy'], ['None']]);
    noReads = false;
    await save(view);
    expect(row.dietary_restrictions).toEqual(['soy', 'Nut Allergy', 'Fish']);
  });
  it.each([['no answer', false], ['no answer', true], [{ status: 500 }, false]] as const)('the first save never reached the server (%j, the line back: %s): the second one never adds an answer the page does not show', async (first, lineBack) => {
    const { view, answer } = await again((v) => tap(v, 'Nut Allergy'), {}, {}, 'with the answer');
    await answer(first);
    noReads = !lineBack;
    await tap(view, 'Soy'); await save(view);
    expect(row.dietary_restrictions).toEqual(lineBack ? ['Soy'] : []);
    noReads = false;
    if (!lineBack) await save(view);
    expect(row.dietary_restrictions).toEqual(['Soy']);
  });
  it('signed out meanwhile, and another person in: that person has only own values, saves at once, and the late answer changes nothing', async () => {
    const { view, answer } = await again(threeAnswers);
    await types(view, '143'); await save(view); // waits for the first, and never goes out
    await act(async () => { await signOut(); });
    await view.findByTestId('nav-auth');
    const next = client('client-B', { ...ROW, current_weight_lbs: 190, dietary_restrictions: ['fish'] });
    server['GET /auth/me'] = () => ({ status: 200, data: next });
    server['PUT /profile'] = () => ({ status: 200 });
    await signsIn(next);
    await view.findByTestId('nav-client');
    await tab(view, 'you'); await go(view, 'EditProfile');
    const shows = () => [place(view), weight(view), chosen(view, 'Fish'), chosen(view, 'Nut Allergy'), chosen(view, 'Soy')];
    expect(shows()).toEqual(['Home setup', '190', true, false, false]);
    await tap(view, 'Sesame'); await save(view);
    expect(saves().map((s) => s.body.diet_restrictions)).toEqual([['Nut Allergy'], ['fish', 'Sesame']]);
    await go(view, 'EditProfile');
    await answer();
    expect(shows()).toEqual(['Home setup', '190', true, false, false]);
    expect(saves()).toHaveLength(2);
    expect(userCache.readUserCacheSync()).toMatchObject({ id: 'client-B', profile: { current_weight: 190, diet_restrictions: ['fish', 'Sesame'] } });
  });
});

describe('what a waiting save, and a save after one without an answer, goes by', () => {
  const onRow = () => row.dietary_restrictions;
  const edit = async (over: object = {}, onPhone: object = {}) => { const view = await starts(over, onPhone); await tab(view, 'you'); await go(view, 'EditProfile'); return view; };
  const reopened = async (view: View) => { await back(view); await go(view, 'EditProfile'); };
  /** A save from the open page that gets no answer; it reached the server, or not. */
  const lost = async (view: View, reaches: 'at once' | 'with the answer', ...names: string[]) => { const answer = late('PUT /profile', reaches); await tap(view, ...names); await save(view); await answer('no answer'); };
  it('G1 an allergy the first save takes off stays off when Save was pressed before its answer, also without a read', async () => {
    const { view, answer } = await again((v) => tap(v, 'Soy'), { dietary_restrictions: ['nuts', 'soy'] });
    noReads = true;
    await tap(view, 'Fish'); await save(view); await answer();
    expect(onRow()).toEqual(['nuts', 'Fish']);
  });
  it('G2 the daily targets are made from the weight the first save changed', async () => {
    const { view, answer } = await again(async (v) => types(v, '190'));
    await tap(view, 'Active'); await save(view); await answer();
    const right = calcMacros(190, calcTDEE(calcBMR(190, 170, calculateAge('1990-01-01'), 'female'), 'active'), 'lose_moderate').calories;
    expect(saves()[1].body).toMatchObject({ current_weight: 190, calorie_target: right });
    expect(JSON.parse(String(await AsyncStorage.getItem('macro_targets'))).calories).toBe(right);
  });
  it('G3 the equipment list of a place goes on from what the first save wrote', async () => {
    const { view, answer } = await again((v) => tap(v, 'Bodyweight only'));
    await tap(view, 'A gym'); await save(view); await answer();
    expect(row).toMatchObject({ has_gym_membership: true, equipment_access: ['full_gym'] });
  });
  it('G4 what the read before a lost save said is kept in mind: without a read the next save does not drop it', async () => {
    const view = await edit({ dietary_restrictions: ['nuts', 'fish'] }, { dietary_restrictions: ['nuts'] });
    await lost(view, 'with the answer', 'None'); await reopened(view);
    noReads = true;
    await tap(view, 'Soy'); await save(view);
    expect([onRow(), saves().length]).toEqual([['nuts', 'fish'], 1]);
    noReads = false; await save(view);
    expect(onRow()).toEqual(['nuts', 'fish', 'Soy']);
  });
  it('G5 two saves without an answer, the second without a read: the allergy of the first is still in mind', async () => {
    const view = await edit({ dietary_restrictions: ['soy'] });
    await lost(view, 'at once', 'Nut Allergy'); await reopened(view);
    noReads = true;
    await lost(view, 'with the answer', 'None'); await reopened(view);
    await tap(view, 'Fish'); await save(view);
    expect([onRow(), saves().length]).toEqual([['soy', 'Nut Allergy'], 2]);
    noReads = false; await save(view);
    expect(onRow()).toEqual(['soy', 'Nut Allergy', 'Fish']);
  });
  it('G6 a None without an answer does not hold the next save back', async () => {
    const view = await edit({ dietary_restrictions: ['soy'] });
    noReads = true;
    await lost(view, 'with the answer', 'None'); await reopened(view);
    await tap(view, 'Fish'); await save(view);
    expect(onRow()).toEqual(['soy', 'Fish']);
  });
  it('G7 an allergy of a save without an answer, taken off on that page, does not hold the next save back, also without a read', async () => {
    const view = await edit();
    await lost(view, 'at once', 'Nut Allergy', 'Soy');
    noReads = true;
    await tap(view, 'Nut Allergy'); await save(view);
    expect(onRow()).toEqual(['Soy']);
  });
});

describe('a failed save', () => {
  it('remembers the tap: with the line back the same page saves the new place, list included', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile');
    const usual = server['PUT /profile'];
    server['PUT /profile'] = () => 'no answer';
    await tap(view, 'Bodyweight only'); await save(view);
    expect(alert).toHaveBeenCalledTimes(1);
    expect([place(view), row.equipment_access, userCache.readUserCacheSync()?.profile?.gym_membership]).toEqual(['Bodyweight only', ['home_gym', 'dumbbells'], undefined]);
    server['PUT /profile'] = usual;
    await save(view);
    expect(row).toMatchObject({ has_gym_membership: false, equipment_access: ['bodyweight_only'] });
    expect(userCache.readUserCacheSync()?.profile).toMatchObject({ gym_membership: 'no_gym', equipment_access: ['bodyweight_only'] });
  });
  it('that reached the server all the same: an allergy taken off again on the page is off', async () => {
    const view = await starts();
    await tab(view, 'you'); await go(view, 'EditProfile');
    const answer = late();
    await tap(view, 'Nut Allergy', 'Soy'); await save(view); await answer('no answer');
    expect(row.dietary_restrictions).toEqual(['Nut Allergy', 'Soy']);
    await tap(view, 'Nut Allergy'); await save(view);
    expect(row.dietary_restrictions).toEqual(['Soy']);
  });
});

it('an answer this phone does not know of, tapped on and off again here, stays on the server', async () => {
  const view = await starts({ dietary_restrictions: ['nuts', 'fish'] }, { dietary_restrictions: ['nuts'] });
  await tab(view, 'you'); await go(view, 'EditProfile');
  await tap(view, 'Fish', 'Fish', 'Soy'); await save(view);
  expect(row.dietary_restrictions).toEqual(['nuts', 'fish', 'Soy']);
});

it('an allergy saved here and taken off since in another place of the app does not come back, also without a read', async () => {
  const view = await starts();
  await tab(view, 'you'); await go(view, 'EditProfile');
  await tap(view, 'Nut Allergy'); await save(view);
  await act(async () => { await userCache.patchUserCache({ profile: { diet_restrictions: [] } }); });
  noReads = true;
  await go(view, 'EditProfile');
  await tap(view, 'Soy'); await save(view);
  expect(row.dietary_restrictions).toEqual(['Soy']);
});

describe('an account nobody asked about food', () => {
  it.each([[true, 'A gym'], [true, 'Home setup'], [false, 'Bodyweight only'], [true, ''], [false, '']])('the row says gym: %s, %s picked and the weight changed, twice over a slow line: Home still asks', async (gym, to) => {
    const change = async (v: View) => { if (to) await tap(v, to); await types(v, '145'); };
    const { view, answer } = await again(change, { has_gym_membership: gym, equipment_access: [] });
    await answer();
    expect(['None', 'Nut Allergy'].filter((n) => chosen(view, n))).toEqual([]);
    await types(view, '144'); await save(view);
    expect(row).toMatchObject({ current_weight_lbs: 144, equipment_access: [], dietary_restrictions: [] });
    expect(saves().filter((s) => 'equipment_access' in s.body || 'diet_restrictions' in s.body)).toEqual([]);
    await tab(view, 'home');
    expect(homeAsks(view)).toContain('allergies and restrictions');
  });
});

describe('Profile', () => {
  const FOOD = 'Allergies and restrictions';
  const opens = async (view: View) => { await tab(view, 'you'); await go(view, 'Profile'); };
  const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };
  it('saved, and the read after it has no answer: Profile does not say the old values', async () => {
    const view = await starts();
    await opens(view); await edits(view);
    await tap(view, 'Bodyweight only', 'Nut Allergy');
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (body) => { noReads = true; return usual(body); };
    await save(view);
    expect([says(view, FOOD), says(view, 'Equipment')]).toEqual(['Nut Allergy', 'Bodyweight only']);
  });
  it('saved, and the read is on its way: the new values already', async () => {
    const view = await starts();
    await opens(view); await edits(view);
    await tap(view, 'Nut Allergy');
    const answer = late('GET /profile');
    await save(view);
    expect(says(view, FOOD)).toBe('Nut Allergy');
    await answer();
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
  it.each(['before', 'after'])('Back before the save reached the server, the old row read %s the answer: the new values once it is saved', async (when) => {
    const view = await starts();
    await opens(view); await edits(view);
    const saved = late('PUT /profile', 'with the answer');
    await tap(view, 'Nut Allergy'); await save(view);
    const read = late('GET /profile');
    await back(view);
    if (when === 'before') { await read(); expect(says(view, FOOD)).toBe('None'); }
    await saved();
    if (when === 'after') await read();
    expect(says(view, FOOD)).toBe('Nut Allergy');
  });
  /** A save that goes through; the read after it is on its way, or gets no answer. */
  const savedThen = async (view: View, next: string) => {
    const usual = server['PUT /profile'];
    let read: () => Promise<void> = async () => undefined;
    server['PUT /profile'] = (body) => { server['PUT /profile'] = usual; if (next === 'has no answer') noReads = true; else read = late('GET /profile'); return usual(body); };
    await save(view);
    return read;
  };
  /** Profile is open; a save from Edit profile reaches the server, its answer is lost, and Profile reads the row. */
  const lostThenRead = async (view: View, change: () => Promise<unknown>) => {
    await opens(view); await edits(view);
    const answer = late();
    await change(); await save(view); await answer('no answer'); await back(view);
  };
  it.each(['is on its way', 'has no answer'])('an allergy named after its save lost the answer: the weight is saved then, the next read %s, and Profile still names it', async (next) => {
    const view = await starts();
    await lostThenRead(view, () => tap(view, 'Nut Allergy'));
    expect(says(view, FOOD)).toBe('Nut Allergy');
    await edits(view); await types(view, '145');
    const read = await savedThen(view, next);
    expect(row).toMatchObject({ current_weight_lbs: 145, dietary_restrictions: ['Nut Allergy'] });
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Nut Allergy', '145 lbs']);
    await read();
  });
  it.each(['is on its way', 'has no answer'])('a sign-up whose last read had no answer: the activity is saved, the next read %s, and Profile still says all it had read', async (next) => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    const me = userCache.readUserCacheSync() as CurrentUser;
    await act(async () => { await userCache.setUserCache({ ...me, profile: { onboardingCompleted: true, dietary_restrictions: null } }); });
    await opens(view);
    const shows = () => [FOOD, 'Equipment', 'Current weight', 'Activity level'].map((label) => says(view, label));
    expect(shows()).toEqual(['Nut Allergy', 'Home setup', '150 lbs', 'Moderately active']);
    await edits(view); await tap(view, 'Active');
    const read = await savedThen(view, next);
    expect(shows()).toEqual(['Nut Allergy', 'Home setup', '150 lbs', 'Active']);
    await read();
  });
  it('an allergy of a lost save taken off again does not come back on Profile, though the list saved is the one the phone had', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] }, { diet_restrictions: ['soy'] });
    await lostThenRead(view, () => tap(view, 'Nut Allergy'));
    expect(says(view, FOOD)).toBe('Soy, Nut Allergy');
    await edits(view); await tap(view, 'Nut Allergy'); // it stands picked, since Profile has read it (PROFILE-DATE-M): off again
    await savedThen(view, 'has no answer');
    expect([row.dietary_restrictions, says(view, FOOD)]).toEqual([['soy'], 'Soy']);
  });
  it('the weight of a lost save, then a save with the weight the phone had: Profile says the one that is saved', async () => {
    const view = await starts({}, { current_weight: 150 });
    await lostThenRead(view, async () => types(view, '145'));
    expect(says(view, 'Current weight')).toBe('145 lbs');
    await edits(view); await tap(view, 'Active');
    await savedThen(view, 'has no answer');
    expect([row.current_weight_lbs, says(view, 'Current weight')]).toEqual([150, '150 lbs']);
  });
  it('a read that began after a save goes before what that save wrote: a change from another phone shows', async () => {
    const view = await starts();
    await opens(view); await edits(view);
    await tap(view, 'Nut Allergy'); await types(view, '145'); await save(view);
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Nut Allergy', '145 lbs']);
    row = { ...row, dietary_restrictions: ['Nut Allergy', 'Fish'], current_weight_lbs: 143 };
    await tab(view, 'home'); await tab(view, 'you');
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['Nut Allergy, Fish', '143 lbs']);
  });
  it('what is written for another person never stands on the page of the one it shows', async () => {
    const view = await starts();
    await opens(view);
    await act(async () => { await userCache.setUserCache(client('client-B', { ...ROW })); await userCache.patchUserCache({ profile: { diet_restrictions: ['Fish'] } }); });
    expect(says(view, FOOD)).toBe('None');
  });
  it('nothing saved: what the server said last stays while it is read again, also when the phone learns the coach', async () => {
    const view = await starts({ current_weight_lbs: 148 }, { current_weight_lbs: 150 });
    await opens(view);
    expect(says(view, 'Current weight')).toBe('148 lbs');
    await tab(view, 'home');
    const answer = late('GET /profile');
    await tab(view, 'you');
    expect(says(view, 'Current weight')).toBe('148 lbs');
    await act(async () => { await userCache.patchUserCache({ coach_id: 'coach-1' }); });
    expect(says(view, 'Current weight')).toBe('148 lbs');
    await answer();
  });
  it('opened with no targets: when they have come, the page does not say so again on the way back to it', async () => {
    server['GET /me/macros/current'] = () => ({ status: 200, data: null });
    const view = await starts();
    await opens(view);
    expect(view.queryByText('No daily targets yet.')).toBeTruthy();
    await tab(view, 'home');
    server['GET /me/macros/current'] = () => ({ status: 200, data: { calories_kcal: 2100, protein_g: 140, carbs_g: 220, fats_g: 60 } });
    const answer = late('GET /me/macros/current');
    await tab(view, 'you');
    expect(view.queryByText('No daily targets yet.')).toBeNull();
    await answer();
    expect(view.queryByText('2100 kcal')).toBeTruthy();
  });
});

describe('Recipes goes by the server alone', () => {
  const RECIPES = [['Satay bowl', 'peanuts'], ['Almond cake', 'tree_nuts'], ['Tofu bowl', 'soy'], ['Lentil soup', '']];
  /** GET /recipes and its allergen list as the server answers them for the row it has. */
  async function starting(over: object, profile?: object) {
    const view = await starts(over);
    const hidden = () => hides(row.dietary_restrictions as string[]);
    server['GET /recipes'] = () => (noReads ? 'no answer' : { status: 200, data: RECIPES.filter(([, a]) => !hidden().includes(a)).map(([title, a]) => ({
      id: title, title, allergens: a ? [a] : [], allergens_declared: true, tags: [], ingredients: [], instructions: [], prep_time_min: 5, cook_time_min: 5, servings: 1, calories: 400, protein: 20, carbs: 30, fat: 10 })) });
    server['GET /recipes/allergens'] = () => (noReads ? 'no answer' : { status: 200, data: { allergens: [], your_allergens: hidden() } });
    if (profile) await act(async () => { await userCache.setUserCache({ ...(userCache.readUserCacheSync() as CurrentUser), profile }); });
    await tab(view, 'you');
    return view;
  }
  const NOTE = 'Recipes that list peanuts or tree nuts are hidden.';
  const page = (view: View) => [RECIPES.map(([title]) => title).filter((title) => view.queryByText(title)), !!view.queryByText(NOTE)];
  /** Neither the word None nor the food question of this page, which only an older sign-up can meet. */
  const claimsNothing = (view: View) => expect([view.queryAllByText(/\bNone\b/), view.queryAllByTestId('allergy-sheet')]).toEqual([[], []]);
  const THIN = { onboardingCompleted: true, dietary_restrictions: null };
  it('a save whose answer was lost: the nut recipes are hidden, and it says so', async () => {
    const view = await starting({});
    await go(view, 'EditProfile');
    const answer = late();
    await tap(view, 'Nut Allergy'); await save(view); await answer('no answer'); await back(view);
    await go(view, 'Recipes');
    expect(page(view)).toEqual([['Tofu bowl', 'Lentil soup'], true]);
    claimsNothing(view);
  });
  it('a sign-up whose last read had no answer: the same, though the phone does not know the allergy', async () => {
    const view = await starting({ dietary_restrictions: ['nuts'] }, THIN);
    await go(view, 'Recipes');
    expect(page(view)).toEqual([['Tofu bowl', 'Lentil soup'], true]);
    claimsNothing(view);
  });
  it('no answer to the read: no recipe is offered and nothing is said about allergens; with the line back it is right', async () => {
    const view = await starting({ dietary_restrictions: ['nuts'] }, THIN);
    noReads = true;
    await go(view, 'Recipes');
    expect(page(view)).toEqual([[], false]); // still reading
    await view.findByText("Couldn't load recipes", {}, { timeout: 9000 });
    expect(page(view)).toEqual([[], false]);
    claimsNothing(view);
    noReads = false;
    await fireEvent.press(view.getByText('Try again')); await settle();
    expect(page(view)[0]).toEqual(['Tofu bowl', 'Lentil soup']);
    claimsNothing(view);
  }, 20000);
  it('nobody asked: nothing is hidden, the page does not say None, and Home still asks', async () => {
    const view = await starting({ equipment_access: [] });
    await go(view, 'Recipes');
    expect(page(view)).toEqual([['Satay bowl', 'Almond cake', 'Tofu bowl', 'Lentil soup'], false]);
    claimsNothing(view);
    await tab(view, 'home');
    expect(homeAsks(view)).toContain('allergies and restrictions');
  });
});

describe('PROFILE-DATE-M', () => {
  const FOOD = 'Allergies and restrictions', NUTS = 'Nut Allergy', DAY = 'Date of birth';
  const opens = async (view: View) => { await tab(view, 'you'); await go(view, 'Profile'); };
  const edits = async (view: View) => { await fireEvent.press(view.getByLabelText('Edit personal info')); await settle(); };
  const onServer = () => row.dietary_restrictions;
  const copy = () => userCache.readUserCacheSync()?.profile;
  const me = () => String(userCache.readUserCacheSync()?.id);
  /** A nut allergy is saved from Edit profile, opened straight from You; it reaches the server, and the answer is lost. */
  const lost = async (over: object = {}) => {
    const view = await starts(over);
    await tab(view, 'you'); await go(view, 'EditProfile');
    const answer = late();
    await tap(view, NUTS); await save(view); await answer('no answer'); await back(view);
    expect(onServer()).toContain(NUTS);
    return view;
  };
  /** A new start of the app: what stands on the disk is all that is left. What a page had in mind goes with the save of somebody else. */
  const startsAgain = async (view: View) => {
    const disk = JSON.parse(String(await AsyncStorage.getItem('prefs:auth.user_data'))) as CurrentUser, mine = row;
    await act(async () => { await userCache.setUserCache(client('somebody-else', { ...ROW })); });
    await go(view, 'EditProfile'); await tap(view, 'Fish'); await save(view);
    await act(async () => { await userCache.setUserCache(disk); });
    row = mine;
  };

  describe('the date of birth as the server sends it, "1990-01-01T00:00:00.000Z"', () => {
    const WAYS: [string, object, () => Promise<unknown>][] = [
      ['a sign-in', {}, () => restoreOnboardingDoneAtSignIn({ id: me(), role: 'student', profile: { onboardingCompleted: true } })],
      ['the end of sign-up', { dietary_restrictions: null }, () => { noteOnboardingShown(me()); return keepOnboardingDone(me()); }],
      ['the age step, which found no date on the phone', { date_of_birth: null }, async () => undefined],
    ];
    it.each(WAYS)('after %s: the box shows the day, the allergy tapped is saved, and nut recipes are hidden', async (_way, onPhone, how) => {
      const view = await starts({}, onPhone);
      await act(async () => { await how(); });
      await tab(view, 'you'); await go(view, 'EditProfile');
      expect(view.getByLabelText(DAY).props.value).toBe('01/01/1990');
      await tap(view, NUTS); await save(view);
      expect(saves().map((s) => [s.body.dob, s.body.diet_restrictions])).toEqual([['1990-01-01', [NUTS]]]);
      expect([row.date_of_birth, hides(onServer() as string[]).includes('tree_nuts'), !!view.queryByTestId('you-index')]).toEqual([ROW.date_of_birth, true, true]);
      await go(view, 'Profile');
      expect([says(view, DAY), says(view, FOOD)]).toEqual(['January 1, 1990', NUTS]);
    });
    it('the next person on this phone meets only own values', async () => {
      const view = await lost();
      await act(async () => { await signOut(); });
      await view.findByTestId('nav-auth');
      const next = client('client-next', { ...ROW, date_of_birth: '1985-06-30T00:00:00.000Z', dietary_restrictions: ['fish'] });
      server['GET /auth/me'] = () => (noReads ? 'no answer' : { status: 200, data: next });
      await signsIn(next); await view.findByTestId('nav-client');
      noReads = true;
      await tab(view, 'you'); await go(view, 'EditProfile');
      expect([view.getByLabelText(DAY).props.value, chosen(view, 'Fish'), chosen(view, NUTS)]).toEqual(['06/30/1985', true, false]);
      await tap(view, 'Soy'); await save(view); // nothing of the first person holds it back
      expect(saves()[1].body).toMatchObject({ dob: '1985-06-30', diet_restrictions: ['fish', 'Soy'] });
    });
  });

  describe('what Profile has read fills the copy on the phone', () => {
    it('CHAIN a lost answer, Profile read once, the app started again, no read any more, Soy picked: the nut allergy stays', async () => {
      const view = await lost();
      await go(view, 'Profile'); expect(says(view, FOOD)).toBe(NUTS); await back(view);
      await startsAgain(view);
      noReads = true;
      await go(view, 'Profile'); expect(says(view, FOOD)).toBe(NUTS); await back(view);
      await go(view, 'EditProfile');
      expect([chosen(view, NUTS), chosen(view, 'None')]).toEqual([true, false]);
      await tap(view, 'Soy'); await save(view);
      expect(onServer()).toEqual([NUTS, 'Soy']);
    });
    it('a sign-up whose last read had no answer: after Profile has read it, a save without a read goes out whole', async () => {
      const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: null });
      await opens(view); await back(view);
      noReads = true;
      await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
      expect(onServer()).toEqual(['nuts', 'Soy']);
    });
    it('answered while Edit profile is in front: the page takes it over, and Profile names it when it comes back without a read', async () => {
      const view = await lost();
      const read = late('GET /profile');
      await go(view, 'Profile'); await edits(view);
      expect(chosen(view, 'None')).toBe(true);
      await tap(view, 'Soy');
      await read(); noReads = true;
      expect([chosen(view, NUTS), chosen(view, 'Soy'), chosen(view, 'None')]).toEqual([true, true, false]);
      await back(view);
      expect(says(view, FOOD)).toBe(NUTS);
    });
    it('read while its save is still on its way: Edit profile shows the allergy, so None tapped then is said of it too', async () => {
      const view = await starts({ dietary_restrictions: ['soy'] });
      await opens(view); await edits(view);
      const answer = late();
      await tap(view, NUTS); await save(view); await back(view); await edits(view);
      expect([chosen(view, 'Soy'), chosen(view, NUTS)]).toEqual([true, true]);
      await tap(view, 'None'); await save(view); await answer();
      expect(onServer()).toEqual(['None']);
    });
    it.each([['Profile is in front again', 'Profile'], ['Profile is closed', 'You']])('an old row that is answered after a newer save, %s: the allergy taken off does not come back on the phone', async (_name, front) => {
      const view = await starts({ dietary_restrictions: ['nuts', 'soy'] });
      await tab(view, 'you');
      const first = late('GET /profile');
      await go(view, 'Profile');
      let second = first;
      if (front === 'You') { await back(view); await go(view, 'EditProfile'); await tap(view, NUTS); await save(view); }
      else {
        await edits(view);
        const put = late('PUT /profile', 'with the answer');
        await tap(view, NUTS); await save(view);
        second = late('GET /profile'); await back(view);
        await put();
      }
      expect(onServer()).toEqual(['soy']);
      await first(); await second();
      expect(copy()?.diet_restrictions).toEqual(['soy']);
      noReads = true;
      if (front === 'Profile') await edits(view); else await go(view, 'EditProfile');
      expect([chosen(view, 'Soy'), chosen(view, NUTS)]).toEqual([true, false]);
    });
    // RACE and RACE-NONE of the LS audit, round 1 of growth-project-mobile#1201; the first is C2 of the LO audit too.
    it('answered while Save waits for its own read, which has no answer: the allergy the page shows by then goes out with the rest', async () => {
      const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] }); // saved on another phone
      await tab(view, 'you');
      const slow = late('GET /profile');
      await go(view, 'Profile'); await edits(view); await tap(view, 'Soy');
      const own = late('GET /auth/me');
      await save(view); await slow();
      expect([chosen(view, NUTS), chosen(view, 'Soy')]).toEqual([true, true]);
      await own('no answer');
      expect(onServer()).toEqual(['nuts', 'Soy']);
    });
    it('the same with None tapped, after a lost answer: None gives way, nothing is sent, and the allergy stands picked', async () => {
      const view = await lost();
      const slow = late('GET /profile');
      await go(view, 'Profile'); await edits(view); await tap(view, 'Soy', 'None');
      const own = late('GET /auth/me');
      await save(view); await slow(); await own('no answer');
      expect([onServer(), saves().length, chosen(view, NUTS), chosen(view, 'None'), !!view.queryByLabelText('Save profile')]).toEqual([[NUTS], 1, true, false, true]);
    });
    it('another person is in when the answer comes: that copy stays as it is', async () => {
      const view = await starts({ dietary_restrictions: ['nuts'] });
      await tab(view, 'you');
      const read = late('GET /profile');
      await go(view, 'Profile');
      const next = client('client-next', { ...ROW, dietary_restrictions: ['fish'] });
      await act(async () => { await userCache.setUserCache(next); });
      await read();
      expect(userCache.readUserCacheSync()).toEqual(next);
    });
    // PROFILE-EDIT-C-M: TAKEN-OFF of the LS audit and N2 of the LO audit, round 1 of growth-project-mobile#1201.
    it('TAKEN-OFF the only allergy taken off, the answer lost, and Profile reads the empty list: Edit profile says None too, and the next save does not bring it back', async () => {
      const view = await starts({ dietary_restrictions: ['nuts'] });
      await tab(view, 'you'); await go(view, 'EditProfile');
      const answer = late();
      await tap(view, NUTS); await save(view); await answer('no answer'); await back(view);
      expect(onServer()).toEqual([]);
      await go(view, 'Profile'); expect(says(view, FOOD)).toBe('None'); await back(view);
      await go(view, 'EditProfile');
      expect([chosen(view, NUTS), chosen(view, 'None')]).toEqual([false, true]);
      await tap(view, 'Soy'); await save(view);
      expect(onServer()).toEqual(['Soy']);
    });
    it('"Nothing" said at a sign-up whose last read had no answer: once Profile has read it, Home asks no more', async () => {
      const view = await starts({}, { dietary_restrictions: null });
      expect(homeAsks(view)).toContain('allergies and restrictions');
      await opens(view); expect(says(view, FOOD)).toBe('None');
      await tab(view, 'home');
      expect(homeAsks(view)).toBe('');
    });
    it('nobody asked: an empty list says nothing, and Home still asks', async () => {
      const view = await starts({ equipment_access: [] });
      await opens(view); await tab(view, 'home');
      expect(homeAsks(view)).toContain('allergies and restrictions');
    });
    it('opened empty, then the allergy comes: another tab and back while it is read again, and it is still named', async () => {
      const view = await starts();
      await opens(view); expect(says(view, FOOD)).toBe('None');
      row = { ...row, dietary_restrictions: ['nuts'] };
      await tab(view, 'home'); await tab(view, 'you'); expect(says(view, FOOD)).toBe(NUTS);
      const read = late('GET /profile');
      await tab(view, 'home'); await tab(view, 'you'); expect(says(view, FOOD)).toBe(NUTS);
      await read();
    });
  });

  describe('Edit profile opened straight, as from Home: Profile has read nothing', () => {
    it('a lost answer, the app started again, no read, Soy picked: nothing is sent and the page says so; with the line back both are saved', async () => {
      const view = await lost();
      await startsAgain(view);
      const before = saves().length;
      noReads = true;
      await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
      expect([onServer(), saves().length - before, alert.mock.calls.length]).toEqual([[NUTS], 0, 2]);
      noReads = false; await save(view);
      expect(onServer()).toEqual([NUTS, 'Soy']);
    });
    it('the same, with the allergy tapped on and off again: it is taken off for good', async () => {
      const view = await lost();
      await startsAgain(view);
      await go(view, 'EditProfile'); await tap(view, NUTS, NUTS, 'Soy'); await save(view);
      expect(onServer()).toEqual(['Soy']);
    });
    it('a food save that is answered ends it: after a new start the next one goes out without a read', async () => {
      const view = await lost({ dietary_restrictions: ['soy'] });
      await go(view, 'EditProfile'); await tap(view, NUTS, NUTS); await save(view);
      expect(onServer()).toEqual(['soy']);
      await startsAgain(view);
      noReads = true;
      await go(view, 'EditProfile'); await tap(view, 'Fish'); await save(view);
      expect(onServer()).toEqual(['soy', 'Fish']);
    });
    it('the app is closed while the save is still on its way: what it may leave is on the disk already, and the next start does not go over it', async () => {
      const view = await starts();
      await tab(view, 'you'); await go(view, 'EditProfile');
      const answer = late();
      await tap(view, NUTS); await save(view); // no answer yet, and the app is closed here
      const disk = String(await AsyncStorage.getItem('prefs:auth.user_data'));
      expect(JSON.parse(disk).profile.food_unsure).toEqual([NUTS]);
      await answer('no answer');
      await act(async () => { await userCache.setUserCache(JSON.parse(disk)); });
      await back(view); noReads = true;
      await go(view, 'EditProfile'); await tap(view, 'Soy'); await save(view);
      expect([onServer(), saves().length]).toEqual([[NUTS], 1]);
    });
    it('two lost saves, and the first reaches the server only after the second: it is still in mind', async () => {
      const view = await starts();
      await tab(view, 'you'); await go(view, 'EditProfile');
      const first = late('PUT /profile', 'with the answer');
      await tap(view, NUTS); await save(view); await first('no answer'); await back(view); await go(view, 'EditProfile');
      const second = late('PUT /profile', 'with the answer');
      await tap(view, 'Soy'); await save(view); await second('no answer');
      row = { ...row, dietary_restrictions: [NUTS] }; // here the first one lands
      noReads = true;
      await tap(view, 'Fish'); await save(view);
      expect([onServer(), saves().length]).toEqual([[NUTS], 2]);
    });
    it('the phone cannot write its copy: the allergy is saved all the same', async () => {
      const view = await starts();
      await tab(view, 'you'); await go(view, 'EditProfile');
      jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('disk full'));
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      await tap(view, NUTS); await save(view);
      expect([onServer(), alert.mock.calls.length, !!view.queryByTestId('you-index')]).toEqual([[NUTS], 0, true]);
    });
  });

  // The next two are from the LO audit, round 2 of growth-project-mobile#1201 (its N2).
  const asked = (route: string) => sent.filter((s) => s.route === route).length;
  it('no food touched: Save asks the server nothing first, waits for nothing, and names no food', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await tab(view, 'you'); await go(view, 'EditProfile'); await types(view, '149');
    const before = asked('GET /auth/me');
    noReads = true;
    await save(view);
    expect([asked('GET /auth/me') - before, saves().length, 'diet_restrictions' in saves()[0].body, onServer(), !!view.queryByLabelText('Save profile')]).toEqual([0, 1, false, ['nuts'], false]);
  });
  it('two saves in a row; Profile reads while the second waits for the first: both go out in turn, each asks once, and all is kept', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] }, { dietary_restrictions: [] });
    await opens(view); await edits(view); // the nuts are known by now
    const one = late();
    await tap(view, 'Soy'); await save(view); await back(view); await edits(view);
    const before = asked('GET /auth/me');
    await tap(view, 'Fish'); await save(view);
    expect([saves().length, asked('GET /auth/me') - before]).toEqual([1, 0]); // it waits, and has not asked yet
    noReads = true;
    await one();
    expect([saves().length, asked('GET /auth/me') - before, onServer()]).toEqual([2, 1, ['nuts', 'Soy', 'Fish']]);
  });
  it('P2 two saves answered while one slow read of the row before both is on its way: Profile says what both wrote', async () => {
    const view = await starts({ dietary_restrictions: ['soy'] });
    await opens(view); await edits(view);
    const one = late('PUT /profile', 'with the answer');
    await tap(view, NUTS); await save(view); await back(view); await edits(view);
    await types(view, '141'); await save(view); // this one says nothing of the food
    const read = late('GET /profile');
    await back(view);
    const old = { ...row };
    await one(); await settle();
    expect(row).toMatchObject({ current_weight_lbs: 141, dietary_restrictions: ['soy', NUTS] });
    await read({ status: 200, data: old });
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual([`Soy, ${NUTS}`, '141 lbs']);
  });
  it('P4 an allergy taken off, then the weight saved, and no read has an answer: it stays off; what is read then stands', async () => {
    const view = await starts({ dietary_restrictions: ['nuts'] });
    await opens(view); await edits(view); await tap(view, NUTS);
    const usual = server['PUT /profile'];
    server['PUT /profile'] = (body) => { noReads = true; return usual(body); };
    await save(view);
    expect(says(view, FOOD)).toBe('None');
    await edits(view); await types(view, '149'); await save(view);
    expect([says(view, FOOD), says(view, 'Current weight')]).toEqual(['None', '149 lbs']);
    noReads = false; row = { ...row, dietary_restrictions: ['Egg Allergy'] };
    await tab(view, 'home'); await tab(view, 'you');
    expect(says(view, FOOD)).toBe('Egg Allergy');
  });
});
