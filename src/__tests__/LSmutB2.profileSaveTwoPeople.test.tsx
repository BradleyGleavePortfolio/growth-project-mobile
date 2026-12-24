// @ts-nocheck
jest.mock('../screens/client/EditProfileScreen', () => jest.requireActual('../screens/client/EditProfileScreen.LSB2'));
/**
 * PROFILE-SAVE-M (DECISION after round 1 on growth-project-mobile#1128): two people, one phone, one save of Edit profile
 * or of the food answers in Recipes that is answered late. It is never written, shown, counted or said for anyone but
 * the person who tapped Save; one person on a slow line keeps working. The real pages, record, start, sign-out, session
 * store and API client; the transport is doubled, and the rest of the client app is a stand-in (ageRecordTwoPeople).
 */
const mockSecure: Record<string, string | null> = {};
/** A read of this phone that waits until the case lets it go, by key; once. */
const mockSlowReads: Record<string, Promise<void> | undefined> = {};
const mockStack: { it?: any } = {};
const mockWait = async (key: string) => {
  const slow = mockSlowReads[key];
  delete mockSlowReads[key];
  await slow;
};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => {
    const value = mockSecure[k] ?? null;
    await mockWait(k);
    return value;
  },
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
/** The client app: a Home that opens the two real pages of this suite, in a real stack. */
jest.mock('../navigation/ClientNavigator', () => () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const Stack = (mockStack.it ??= createNativeStackNavigator());
  const Home = ({ navigation }: { navigation: { navigate: (page: string) => void } }) =>
    React.createElement(React.Fragment, null,
      React.createElement(Text, { testID: 'nav-client' }, 'Home'),
      ...['EditProfile', 'Recipes'].map((page) => React.createElement(Text, { key: page, testID: `open-${page}`, onPress: () => navigation.navigate(page) }, page)));
  return React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'Home', component: Home }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../screens/client/EditProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'Recipes', component: require('../screens/client/RecipesScreen').default }));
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
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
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
import { track } from '../lib/analytics';
import * as userCache from '../lib/userCache';
import { HapticService } from '../ui/haptics/haptics.service';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

const UNDER_16 = `${new Date().getFullYear() - 12}-01-01`;
const client = (id: string, name: string, profile: object) =>
  ({ id, email: `${id}@example.com`, role: 'student', name, profile: { onboardingCompleted: true, ...profile } }) as CurrentUser;
/** The first person: every value of the form is known, so a save sends the targets too. */
const JO = client('client-A', 'Jo Smith', {
  sex: 'female', date_of_birth: '1990-01-01', dob: '1990-01-01', height_cm: 170, current_weight: 150, target_weight: 140,
  activity_level: 'moderate', primary_goal: 'maintain', diet_type: 'vegan', workout_days_per_week: 3, gym_membership: 'home_gym',
});
const ADULT = client('client-B', 'Ben Ray', { sex: 'male', date_of_birth: '1985-05-05', dob: '1985-05-05', height_cm: 190, diet_restrictions: ['Nut Allergy'] });
const CHILD = client('client-B', 'Ben Ray', { date_of_birth: UNDER_16, dob: UNDER_16 });

type Reply = { status: number; data?: unknown } | 'no answer';
type Sent = { route: string; body: Record<string, unknown> };
let sent: Sent[] = [];
let server: Record<string, (token: unknown) => Reply | Promise<Reply>> = {};
let accounts: Record<string, CurrentUser> = {};
const saves = () => sent.filter((s) => s.route === 'PUT /profile');

const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  sent.push({ route, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const reply = await (server[route]?.(config.headers?.Authorization) ?? { status: 404, data: {} });
  if (reply === 'no answer') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const response: AxiosResponse = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: {}, config };
  if (reply.status < 300) return response;
  throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
/** The next request of this route waits for its answer; the ones after it are answered at once. */
function answerLate(route: string) {
  const usual = server[route];
  let answer: (r: Reply) => void = () => undefined;
  server[route] = () => {
    server[route] = usual;
    return new Promise((resolve) => { answer = resolve; });
  };
  return async (r: Reply) => { await act(async () => answer(r)); await settle(); };
}
/** The next write of this key on the phone lands, but says so only when it is let go. */
function writeLate(key: string) {
  const write = AsyncStorage.setItem;
  let go: () => void = () => undefined;
  jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => {
    await write(k, v);
    if (k !== key) return;
    jest.mocked(AsyncStorage.setItem).mockImplementation(write);
    await new Promise<void>((resolve) => { go = resolve; });
  });
  return async () => { await act(async () => go()); await settle(); };
}
/** One read of the record on this phone fails: nobody seems signed in until it is read again. */
async function readFails() {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk')).mockRejectedValueOnce(new Error('disk'));
  await act(async () => { await userCache.readUserCache(); });
  expect(userCache.readUserCacheSync()).toBeNull();
}

/** What a sign-in does: the session, the account, then the auth event. */
async function signsIn(user: CurrentUser) {
  accounts[`Bearer jwt-${user.id}`] = user;
  await secureStorage.setItem('supabase_token', `jwt-${user.id}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${user.id}`);
  await userCache.setUserCache(user);
  await act(async () => authEvents.emit());
}
const open = () => render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser | null;
const leaves = () => act(async () => { await signOut(); });

const oldAdapter = api.defaults.adapter;
const realGetItem = AsyncStorage.getItem;
let alert: jest.SpyInstance;
let felt: jest.SpyInstance[];
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) => realGetItem(k));
  queryClient.clear();
  for (const all of [mockSecure, mockSlowReads]) for (const k of Object.keys(all)) delete all[k];
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }));
  __setSignOutForTests(signOut);
  dunningLockoutStore.__resetForTests();
  sent = [];
  accounts = {};
  server = {
    'GET /auth/me': (token) => ({ status: 200, data: accounts[String(token)] }),
    'PUT /profile': () => ({ status: 200 }),
    'GET /me/first-win/status': () => ({ status: 200, data: { completed: true } }),
    'PATCH /users/me/push-token': () => ({ status: 200 }),
    'GET /recipes': () => ({ status: 200, data: [] }),
    'GET /recipes/allergens': () => ({ status: 200, data: { allergens: [], your_allergens: [] } }),
  };
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  felt = [jest.spyOn(HapticService, 'success').mockResolvedValue(undefined), jest.spyOn(HapticService, 'error').mockResolvedValue(undefined)];
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});
afterAll(() => {
  api.defaults.adapter = oldAdapter;
  __resetRefreshStateForTests();
});

const CHANGED = { height_cm: 171, dob: '1990-01-02', diet_restrictions: ['None'] };
type Late = (r: Reply) => Promise<void>;
/** The first person changes three values in Edit profile and taps Save; the save waits for its answer. */
async function savesProfileLate(): Promise<{ view: View; answer: Late }> {
  const answer = answerLate('PUT /profile');
  await signsIn(JO);
  const view = await open();
  await fireEvent.press(await view.findByTestId('open-EditProfile'));
  await waitFor(() => expect(view.getByLabelText('Height in centimetres').props.value).toBe('170'));
  await fireEvent.changeText(view.getByLabelText('Height in centimetres'), '171');
  await fireEvent.changeText(view.getByLabelText('Date of birth'), '1990-01-02');
  await fireEvent.press(view.getByLabelText('None'));
  await fireEvent.press(view.getByLabelText('Save profile'));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0].body).toMatchObject({ ...CHANGED, calorie_target: expect.any(Number) });
  return { view, answer };
}
/** The first person answers the food question that Recipes asks once; the save waits for its answer. */
async function savesFoodAnswersLate(): Promise<{ view: View; answer: Late }> {
  const answer = answerLate('PUT /profile');
  await signsIn(JO);
  await AsyncStorage.setItem('lean_onboarding_done', 'true');
  const view = await open();
  await fireEvent.press(await view.findByTestId('open-Recipes'));
  await fireEvent.press(await view.findByRole('button', { name: 'Fish' }));
  await act(async () => { void fireEvent.press(view.getByRole('button', { name: 'Save restrictions' })); }); // the press ends with the answer
  await waitFor(() => expect(saves()).toHaveLength(1));
  return { view, answer };
}
const PAGES: Array<[string, () => Promise<{ view: View; answer: Late }>, string]> = [
  ['Edit profile', savesProfileLate, 'EditProfile'],
  ['the food answers in Recipes', savesFoodAnswersLate, 'Recipes'],
];
const ANSWERS: Array<[string, Reply]> = [
  ['saved', { status: 200 }],
  ['refused as wrong (400)', { status: 400, data: { message: 'Height is not valid.' } }],
  ['refused as signed out (401)', { status: 401 }],
  ['not answered', 'no answer'],
];

/** From here on, what is said, felt, counted and sent belongs to the next person. */
function forget() {
  sent = [];
  alert.mockClear();
  felt.forEach((f) => f.mockClear());
  jest.mocked(track).mockClear();
}
/** Nothing of the first person is on this phone, said, felt, counted or asked for again. */
async function expectNothingOf(next: CurrentUser | null) {
  expect(await onPhone()).toEqual(next);
  expect(userCache.readUserCacheSync()).toEqual(next);
  expect(await AsyncStorage.getItem('macro_targets')).toBeNull();
  expect(await AsyncStorage.getItem('allergy_prompt_shown')).toBeNull();
  expect(alert).not.toHaveBeenCalled();
  felt.forEach((f) => expect(f).not.toHaveBeenCalled());
  expect(track).not.toHaveBeenCalled();
  expect(sent).toEqual([]);
}

describe.each(PAGES)('%s, signed out before the answer', (_page, savesLate, page) => {
  describe.each(ANSWERS)('the save is %s, late', (_what, late) => {
    it('nobody is signed in: no record is made and nothing is said', async () => {
      const { view, answer } = await savesLate();
      await leaves();
      await view.findByTestId('nav-auth');
      forget();
      await answer(late);
      await expectNothingOf(null);
      expect(view.queryByTestId('nav-auth')).not.toBeNull();
    });
    it('while the next person signs in: only that person\'s own record', async () => {
      const { view, answer } = await savesLate();
      await leaves();
      await view.findByTestId('nav-auth');
      forget();
      await secureStorage.setItem('supabase_token', 'jwt-client-B'); // the session is there, the record is not yet
      await answer(late);
      await expectNothingOf(null);
      await signsIn(ADULT);
      await view.findByTestId('nav-client');
      await settle();
      expect(await onPhone()).toEqual(ADULT);
    });
    it('the next person is under 16: the age step stays, also after the app is opened again', async () => {
      const { view, answer } = await savesLate();
      await leaves();
      await view.findByTestId('nav-auth');
      await signsIn(CHILD);
      await view.findByTestId('consult-screen-B2');
      await settle();
      forget();
      await answer(late);
      await expectNothingOf(CHILD);
      await view.unmount();
      const again = await open();
      await again.findByTestId('consult-screen-B2');
      expect(again.queryByTestId('nav-client')).toBeNull();
    });
    it('the next person has the same page open: it stays open with that person\'s own values', async () => {
      const { view, answer } = await savesLate();
      await leaves();
      await view.findByTestId('nav-auth');
      await signsIn(ADULT);
      await fireEvent.press(await view.findByTestId(`open-${page}`));
      await settle();
      forget();
      await answer(late);
      await expectNothingOf(ADULT);
      expect(view.queryByTestId('nav-client')).toBeNull(); // Home is behind the page
      if (page !== 'EditProfile') return;
      expect(view.getByLabelText('Height in centimetres').props.value).toBe('190');
      expect(view.getByLabelText('Nut Allergy').props.accessibilityState.selected).toBe(true);
      await fireEvent.press(view.getByLabelText('Save profile'));
      await view.findByTestId('nav-client');
      expect(saves().map((s) => s.body)).toEqual([expect.objectContaining({ sex: 'male', dob: '1985-05-05', height_cm: 190 })]);
      expect(saves()[0].body).not.toHaveProperty('calorie_target');
      expect(saves()[0].body).not.toHaveProperty('diet_restrictions'); // PROFILE-TRUE-M: a list left alone is not sent
    });
  });
});

describe('the sign-out runs meanwhile', () => {
  it.each(ANSWERS)('Edit profile, the save is %s before the record is removed: the next person still gets nothing', async (_what, late) => {
    const { view, answer } = await savesProfileLate();
    const pushAnswered = answerLate('PATCH /users/me/push-token');
    let out: Promise<void> = Promise.resolve();
    await act(async () => { out = signOut(); });
    await waitFor(() => expect(sent.map((s) => s.route)).toContain('PATCH /users/me/push-token'));
    await answer(late);
    await pushAnswered({ status: 200 });
    await act(async () => { await out; });
    await view.findByTestId('nav-auth');
    await signsIn(CHILD);
    await view.findByTestId('consult-screen-B2');
    await settle();
    forget();
    await expectNothingOf(CHILD);
  });
  it('Edit profile, signed out while the targets are being written: the rest is not written, said or counted', async () => {
    const { view, answer } = await savesProfileLate();
    const landed = writeLate('macro_targets');
    await answer({ status: 200 });
    await leaves();
    await view.findByTestId('nav-auth');
    await signsIn(ADULT);
    await view.findByTestId('nav-client');
    await settle();
    forget();
    await landed();
    await expectNothingOf(ADULT);
  });
  it.each(PAGES)('%s, signed out while the record is being written: nothing is said or counted over the next page', async (_page, savesLate) => {
    const { view, answer } = await savesLate();
    const landed = writeLate('prefs:auth.user_data');
    await answer({ status: 200 });
    await leaves();
    await view.findByTestId('nav-auth');
    await signsIn(ADULT);
    await view.findByTestId('nav-client');
    await settle();
    forget();
    await landed();
    await expectNothingOf(ADULT);
  });
});

describe('one person on a slow line', () => {
  const kept = async () => (await onPhone())?.profile;
  it('Edit profile is saved late: the record and the targets are kept, it is counted once, and the page closes', async () => {
    const { view, answer } = await savesProfileLate();
    forget();
    await answer({ status: 200 });
    await view.findByTestId('nav-client');
    expect(await onPhone()).toMatchObject({ id: JO.id, email: JO.email, profile: { ...CHANGED, date_of_birth: '1990-01-02' } });
    expect(JSON.parse((await AsyncStorage.getItem('macro_targets')) ?? '{}').calories).toBe((await kept())?.calorie_target);
    expect(jest.mocked(track).mock.calls.map(([event]) => event)).toEqual(['profile_edit_saved']);
    expect(felt[0]).toHaveBeenCalledTimes(1);
  });
  it.each(ANSWERS.filter(([, r]) => r === 'no answer' || r.status === 400))('Edit profile is %s: the page says so and stays, and Save works again', async (_what, late) => {
    const { view, answer } = await savesProfileLate();
    await answer(late);
    expect(alert.mock.calls.map(([title]) => title)).toEqual(["Couldn't save"]);
    expect(await onPhone()).toEqual(JO);
    await fireEvent.press(view.getByLabelText('Save profile'));
    await view.findByTestId('nav-client');
    expect((await kept())?.height_cm).toBe(171);
  });
  it('Edit profile is left and opened again before the answer: the values are kept', async () => {
    const { view, answer } = await savesProfileLate();
    await fireEvent.press(view.getByLabelText('Back'));
    await fireEvent.press(await view.findByTestId('open-EditProfile'));
    await settle();
    await answer({ status: 200 });
    expect((await kept())?.height_cm).toBe(171);
    expect(alert).not.toHaveBeenCalled();
  });
  it.each(['the read of the account', 'the save itself'])('Edit profile is left and opened again during %s: the late answer does not close the page that is open now', async (part) => {
    await signsIn(JO);
    const view = await open();
    await fireEvent.press(await view.findByTestId('open-EditProfile'));
    await waitFor(() => expect(view.getByLabelText('Height in centimetres').props.value).toBe('170'));
    const answer = answerLate(part === 'the save itself' ? 'PUT /profile' : 'GET /auth/me');
    await fireEvent.press(view.getByLabelText('Soy'));
    await fireEvent.press(view.getByLabelText('Save profile'));
    await settle();
    await fireEvent.press(view.getByLabelText('Back'));
    await fireEvent.press(await view.findByTestId('open-EditProfile'));
    await settle();
    await answer({ status: 200, data: JO });
    expect(saves().map((s) => s.body.diet_restrictions)).toEqual([['Soy']]);
    expect((await kept())?.diet_restrictions).toEqual(['Soy']);
    expect(view.getByLabelText('Height in centimetres')).toBeTruthy();
    expect(view.queryByTestId('nav-client')).toBeNull(); // Home is behind the page
    await fireEvent.press(view.getByLabelText('Back')); // one page, not two
    await view.findByTestId('nav-client');
  });
  it('another page is opened over Edit profile before the answer: that page stays, and Edit profile alone closes under it', async () => {
    const { view, answer } = await savesProfileLate();
    await fireEvent.press(view.getByTestId('open-Recipes', { includeHiddenElements: true })); // as a tap on a push does
    await settle();
    expect(view.queryByLabelText('Height in centimetres')).toBeNull();
    await answer({ status: 200 });
    expect((await kept())?.height_cm).toBe(171);
    expect(view.queryByTestId('nav-client')).toBeNull(); // Recipes is still in front
    expect(view.queryByLabelText('Height in centimetres', { includeHiddenElements: true })).toBeNull();
  });
  it('signed out and in again before the answer: it is that person\'s own save, and is kept', async () => {
    const { view, answer } = await savesProfileLate();
    await leaves();
    await view.findByTestId('nav-auth');
    await signsIn(JO);
    await view.findByTestId('nav-client');
    await answer({ status: 200 });
    expect(await onPhone()).toMatchObject({ id: JO.id, profile: CHANGED });
  });
  it('the food answers are saved late: they are kept, counted once, and not asked again', async () => {
    const { answer } = await savesFoodAnswersLate();
    forget();
    await answer({ status: 200 });
    expect((await kept())?.diet_restrictions).toEqual(['Fish']);
    expect(await AsyncStorage.getItem('allergy_prompt_shown')).toBe('true');
    expect(jest.mocked(track).mock.calls.map(([event]) => event)).toEqual(['allergy_prompt_answered']);
    expect(sent.map((s) => s.route)).toContain('GET /recipes');
  });
  it('the food answers are not saved: the question is not asked again, as before', async () => {
    const { answer } = await savesFoodAnswersLate();
    await answer('no answer');
    expect((await kept())?.diet_restrictions).toBeUndefined();
    expect(await AsyncStorage.getItem('allergy_prompt_shown')).toBe('true');
  });
});

describe('one read of this phone fails while the same person is signed in', () => {
  /** The age step is open and a date over 16 is sent; the save waits for its answer. */
  async function savesDateLate() {
    const answer = answerLate('PUT /profile');
    const NO_DATE = client('client-A', 'Jo Smith', {});
    await signsIn(NO_DATE);
    const view = await open();
    await view.findByTestId('consult-screen-B2');
    for (const [id, row] of [['month', 0], ['day', 0], ['year', 60]] as const) {
      await fireEvent(view.getByTestId(`wheel-dob-${id}-scroll`, { includeHiddenElements: true }), 'momentumScrollEnd', { nativeEvent: { contentOffset: { y: row * 44 } } });
    }
    await fireEvent.press(view.getByTestId('consult-continue'));
    await waitFor(() => expect(saves()).toHaveLength(1));
    return { view, answer };
  }
  /** Continue is alive: the next tap saves again and the app opens with the date in this person's record. */
  async function continueGoesOn(view: View) {
    expect(alert).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId('consult-continue'));
    await view.findByTestId('nav-client');
    expect(await onPhone()).toMatchObject({ id: 'client-A', email: 'client-A@example.com', profile: { date_of_birth: expect.stringMatching(/^\d{4}-01-01$/) } });
  }
  it('during the save of the birth date: the next tap on Continue goes on', async () => {
    const { view, answer } = await savesDateLate();
    await readFails();
    await answer({ status: 200 });
    await continueGoesOn(view);
  });
  it('while the birth date is being written: the next tap on Continue goes on', async () => {
    const { view, answer } = await savesDateLate();
    const landed = writeLate('prefs:auth.user_data');
    await answer({ status: 200 });
    await readFails();
    await landed();
    await continueGoesOn(view);
  });
  it('before Save in Edit profile: the person\'s own record is kept whole and gets the new values', async () => {
    await signsIn(JO);
    const view = await open();
    await fireEvent.press(await view.findByTestId('open-EditProfile'));
    await waitFor(() => expect(view.getByLabelText('Height in centimetres').props.value).toBe('170'));
    await fireEvent.changeText(view.getByLabelText('Height in centimetres'), '171');
    await readFails();
    await fireEvent.press(view.getByLabelText('Save profile'));
    await view.findByTestId('nav-client');
    expect(await onPhone()).toMatchObject({ id: JO.id, email: JO.email, profile: { height_cm: 171 } });
  });
  it('before the food answers are saved in Recipes: the record is kept whole and gets the answers', async () => {
    await signsIn(JO);
    await AsyncStorage.setItem('lean_onboarding_done', 'true');
    const view = await open();
    await fireEvent.press(await view.findByTestId('open-Recipes'));
    await fireEvent.press(await view.findByRole('button', { name: 'Fish' }));
    await readFails();
    await act(async () => { void fireEvent.press(view.getByRole('button', { name: 'Save restrictions' })); });
    await settle();
    expect(await onPhone()).toEqual({ ...JO, profile: { ...JO.profile, diet_restrictions: ['Fish'] } });
  });
  it('during the save in Edit profile: nothing is lost, and Save works again', async () => {
    const { view, answer } = await savesProfileLate();
    await readFails();
    await answer({ status: 200 });
    expect(await onPhone()).toEqual(JO);
    await fireEvent.press(view.getByLabelText('Save profile'));
    await view.findByTestId('nav-client');
    expect(await onPhone()).toMatchObject({ id: JO.id, email: JO.email, profile: CHANGED });
  });
});
