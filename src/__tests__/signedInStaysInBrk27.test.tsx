/**
 * SIGNED-IN-STAYS-IN-M (AUDIT LO of growth-project-mobile#1213, follow-up 1): after a sign-in that worked no sign-in page
 * comes back while the app finds out which page is the first one. The start's own waiting view stands there.
 *
 * Real parts: RootNavigator, the navigation container, the auth stack with Welcome, Sign in and the pairing step, the gate
 * of the saved answers, the user cache, sign-out, the session store, the API client. The transport is doubled, and the
 * apps, the setup, age and name pages are stand-ins with real route names. Every sign-in goes through the page's own
 * button. `mockDrawn` holds each page as it comes on, so a page that stood for one frame counts too.
 */
const mockDrawn: string[] = [];
const mockSecure: Record<string, string | null> = {};
/** A request, or a read of this phone, that waits until the case lets it go. */
type Held = { pass: number; once: boolean; asked: number; until: Promise<void> };
const mockHeld: Record<string, Held | undefined> = {};
const mockWait = async (name: string) => {
  const held = mockHeld[name];
  if (!held) return;
  if (held.pass > 0) {
    held.pass -= 1;
    return;
  }
  held.asked += 1;
  if (held.once) mockHeld[name] = undefined;
  await held.until;
};
/** A dead line, forty times faster: the start's own limits as they are, in that ratio. */
let mockFaster = 1;
let mockCeilingMs = 15000;
jest.mock('../lib/startupTimebox', () => {
  const actual = jest.requireActual('../lib/startupTimebox');
  const mocked = {
    ...actual,
    withStartupTimeout: (work: Promise<unknown>, step: string, ms: number = actual.STARTUP_STEP_TIMEOUT_MS) =>
      actual.withStartupTimeout(work, step, ms / mockFaster),
  };
  // Read anew by every waiting view; a getter inside the literal above would be read once, at import.
  return Object.defineProperty(mocked, 'STARTUP_CEILING_MS', { get: () => mockCeilingMs });
});
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
const mockUrlListeners = new Set<(event: { url: string }) => void>();
const mockDeliver = (url: string) => [...mockUrlListeners].forEach((listener) => listener({ url }));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: {
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn((_type: string, listener: (event: { url: string }) => void) => {
      mockUrlListeners.add(listener);
      return { remove: () => mockUrlListeners.delete(listener) };
    }),
    openURL: jest.fn(async (url: string) => mockDeliver(url)),
  },
}));
/** A page of the auth stack that only says what it was opened with. */
function mockLeaf(testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return ({ route }: { route: { params?: object } }) => React.createElement(Text, { testID }, JSON.stringify(route.params ?? null));
}
/** A navigator of the app with these routes; each says what it was opened with. */
function mockApp(name: string, ...routes: string[]) {
  const React = jest.requireActual('react');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const Stack = createNativeStackNavigator();
  const pages = routes.map((route) => React.createElement(Stack.Screen, { key: route, name: route, component: mockLeaf(route) }));
  return function AppNavigator() {
    React.useState(() => mockDrawn.push(name));
    return React.createElement(Stack.Navigator, null, ...pages);
  };
}
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const Real = jest.requireActual('../navigation/AuthNavigator').default;
  return {
    __esModule: true,
    default: function AuthNavigator() {
      React.useState(() => mockDrawn.push('sign-in pages'));
      return React.createElement(Real);
    },
  };
});
jest.mock('../screens/auth/AcceptInviteScreen', () => ({ __esModule: true, default: mockLeaf('invite') }));
jest.mock('../screens/auth/ResetPasswordScreen', () => ({ __esModule: true, default: mockLeaf('new-password') }));
jest.mock('../navigation/CoachNavigator', () => mockApp('dashboard', 'ClientsStack', 'Messages', 'SettingsStack'));
jest.mock('../navigation/ClientNavigator', () => mockApp('client app', 'Home', 'WorkoutTab', 'Log', 'MoreTab'));
jest.mock('../navigation/CoachWizardNavigator', () => mockApp('coach setup', 'coach-setup'));
jest.mock('../navigation/ConsultationOnboardingNavigator', () => mockApp('setup questions', 'setup-questions'));
jest.mock('../navigation/NameAskNavigator', () => mockApp('name question', 'name-question'));
jest.mock('../screens/consultation/AgeCheckScreen', () => ({ AgeCheckNavigator: mockApp('age step', 'age-step') }));
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../lib/packagePromptGate', () => ({
  packagePromptDueAtStart: async () => { await mockWait('package question'); return false; },
}));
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
jest.mock('../lib/analytics', () => ({ track: jest.fn(), identify: jest.fn(), reset: jest.fn(), AnalyticsEvents: {} }));
jest.mock('../utils/googleAuth', () => ({
  signInWithGoogle: jest.fn(),
  completeGoogleSignup: jest.fn(),
  cancelGoogleSignup: jest.fn(async () => undefined),
}));
jest.mock('../utils/appleAuth', () => ({ signInWithApple: jest.fn(), isAppleAuthAvailable: jest.fn(async () => true) }));
jest.mock('../components/AppleSignInButton', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress }: { onPress: () => void }) => React.createElement(Text, { testID: 'apple-button', onPress }, 'Apple') };
});

import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigatorBrk27';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { secureStorage } from '../services/secureStorage';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { __resetPushTapRouterForTests, routePushTap } from '../services/pushTapRouter';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { __resetSignupPolicyCacheForTests } from '../lib/signupPolicy';
import { SIGNUP_ROLE_NOTICE_KEY } from '../lib/signupRoleNotice';
import { markRoleSelectionPending } from '../lib/roleSelectionGate';
import { draftKey } from '../lib/coachConsultation/draft';
import * as userCacheModule from '../lib/userCache';
import { reportAgeConfirmationRequired } from '../lib/ageGate';
import { authEvents } from '../utils/authEvents';
import { signInWithGoogle } from '../utils/googleAuth';
import { signInWithApple } from '../utils/appleAuth';
import type { CurrentUser } from '../hooks/useCurrentUser';

const { clearUserCache, patchUserCache, setUserCache } = userCacheModule;

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

const ADULT = '1990-01-01';
const person = (id: string, role: string, name: string, profile?: object) =>
  ({ id, email: `${id}@example.com`, role, name, ...(profile ? { profile } : {}) }) as CurrentUser;
const COACH = person('coach-A', 'coach', 'Ana Quill');
const CLIENT = person('client-A', 'student', 'Jo Smith', { onboardingCompleted: true, date_of_birth: ADULT });
const NO_DATE = person('client-A', 'student', 'Jo Smith', { onboardingCompleted: true });
const IN_SETUP = person('client-A', 'student', 'Jo Smith', { onboardingCompleted: false });
const NEXT = person('client-B', 'student', 'Ben Ray', { onboardingCompleted: true, date_of_birth: '1985-05-05' });

type Answer = { status: number; data?: unknown };
type Sent = { body: Record<string, unknown> | undefined; token: string };
let server: Record<string, (sent: Sent) => Answer> = {};
let accounts: CurrentUser[] = [];
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const sent = { body: typeof config.data === 'string' ? JSON.parse(config.data) : undefined, token: String(config.headers?.Authorization) };
  await mockWait(route);
  const reply = server[route]?.(sent) ?? { status: 404, data: {} };
  const response: AxiosResponse = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: {}, config };
  if (reply.status < 300) return response;
  throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const waiting = new Set<() => void>();
const settle = (ms = 50) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
/** From now on this request (or read) waits, but for the first `pass` ones; with `once` only one of them does. */
function hold(name: string, { pass = 0, once = false } = {}) {
  let open: () => void = () => undefined;
  const held: Held = { pass, once, asked: 0, until: new Promise((resolve) => { open = resolve; }) };
  mockHeld[name] = held;
  waiting.add(open);
  return {
    asked: async (times = 1) => { await waitFor(() => expect(held.asked).toBe(times)); await settle(); },
    answer: async () => {
      if (mockHeld[name] === held) mockHeld[name] = undefined;
      await act(async () => open());
      await settle();
    },
  };
}

const open = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>,
  );
type View = Awaited<ReturnType<typeof open>>;
/** The start's waiting view, before or after the saved answers are read. */
const waits = (view: View) => !!(view.queryByTestId('startup-pending') ?? view.queryByTestId('persisted-cache-pending'));

async function toSignIn(view: View) {
  await fireEvent.press(await view.findByTestId('welcome-log-in'));
  await view.findByLabelText('Password');
  await settle(); // the sign-up rules are read
}
async function typed(view: View, user: CurrentUser) {
  accounts.push(user);
  await fireEvent.changeText(view.getByLabelText('Email'), String(user.email));
  await fireEvent.changeText(view.getByLabelText('Password'), 'Str0ng!pass');
  await fireEvent.press(view.getByLabelText('Sign in'));
}
async function byEmail(view: View, user: CurrentUser) {
  await toSignIn(view);
  await typed(view, user);
}
/** What the real Google and Apple helpers leave on the phone. */
const provider = (user: CurrentUser) => async () => {
  accounts.push(user);
  await secureStorage.setItem('supabase_token', `jwt-${user.id}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${user.id}`);
  return { success: true, is_new_user: false, server_confirmed: true, user } as never;
};
const WAYS: Array<[string, (view: View, user: CurrentUser) => Promise<void>]> = [
  ['email', byEmail],
  ['Google', async (view, user) => {
    jest.mocked(signInWithGoogle).mockImplementationOnce(provider(user));
    await toSignIn(view);
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
  }],
  ['Apple', async (view, user) => {
    jest.mocked(signInWithApple).mockImplementationOnce(provider(user));
    await toSignIn(view);
    await fireEvent.press(await view.findByTestId('apple-button'));
  }],
  ['the link of a verified email', async (view, user) => {
    await view.findByTestId('welcome-log-in');
    await act(async () => mockDeliver('tgp://verified'));
    await view.findByText('Email confirmed');
    await fireEvent.press(view.getByText('Sign in'));
    await view.findByLabelText('Password');
    await settle();
    await typed(view, user);
  }],
];

const oldAdapter = api.defaults.adapter;
const realGetItem = AsyncStorage.getItem;
beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => {
    const value = await realGetItem(k);
    await mockWait(k);
    return value;
  });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  queryClient.clear();
  for (const all of [mockSecure, mockHeld]) for (const k of Object.keys(all)) delete all[k];
  mockDrawn.length = 0;
  mockUrlListeners.clear();
  mockFaster = 1;
  mockCeilingMs = 15000;
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }));
  __setSignOutForTests(signOut);
  __resetSignupPolicyCacheForTests();
  __resetPushTapRouterForTests();
  dunningLockoutStore.__resetForTests();
  accounts = [];
  server = {
    'GET /auth/signup-policy': () => ({ status: 200, data: { invite_code_required: false, providers: ['email', 'google', 'apple'], role_choice: false } }),
    'POST /auth/login': ({ body }) => {
      const user = accounts.find((a) => a.email === body?.email);
      return user
        ? { status: 200, data: { access_token: `jwt-${user.id}`, refresh_token: `refresh-${user.id}`, user } }
        : { status: 401, data: {} };
    },
    'GET /auth/me': ({ token }) => ({ status: 200, data: accounts.find((a) => token === `Bearer jwt-${a.id}`) }),
    'POST /auth/select-role': () => ({ status: 200, data: { role: 'student' } }),
    'GET /coach/onboarding': () => ({ status: 200, data: { is_complete: true } }),
    'POST /coach/onboarding/start': () => ({ status: 200, data: {} }),
    'GET /me/first-win/status': () => ({ status: 200, data: { completed: true } }),
    'GET /refused': () => ({ status: 401, data: {} }),
    'GET /refused-for-age': () => ({ status: 403, data: { code: 'AGE_CONFIRMATION_REQUIRED' } }),
  };
});
afterEach(async () => {
  await cleanup();
  // What still waits is answered now, so nothing of this case runs on into the next one.
  waiting.forEach((answer) => answer());
  waiting.clear();
  await settle();
  jest.restoreAllMocks();
});
afterAll(() => {
  api.defaults.adapter = oldAdapter;
  __resetRefreshStateForTests();
});

/** The person is known and the saved answers are read, the first page is not known yet: only the waiting view stands. */
async function onlyTheWait(view: View) {
  await waitFor(() => expect(view.queryByTestId('persisted-cache-pending')).toBeNull());
  expect(mockDrawn).toEqual(['sign-in pages']);
  expect(view.queryByTestId('startup-pending')).toBeTruthy();
}
/** Signed in by email, and the start waits for this answer. */
async function onTheWay(user: CurrentUser, late: ReturnType<typeof hold>) {
  const view = await open();
  await byEmail(view, user);
  await late.asked();
  await waitFor(() => expect(view.queryByTestId('persisted-cache-pending')).toBeNull());
  return view;
}

describe('1: from the sign-in to the first page no sign-in page comes back', () => {
  it.each(WAYS)('a coach, signed in with %s: the waiting view, then the dashboard', async (_way, signIn) => {
    const late = hold('GET /coach/onboarding');
    const view = await open();
    await signIn(view, COACH);
    await late.asked();
    await onlyTheWait(view);
    await late.answer();
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
    expect(waits(view)).toBe(false);
  });

  type Who = [string, CurrentUser, [string, number] | null, string, Answer | null];
  it.each<Who>([
    ['a client without a birth date', NO_DATE, ['GET /auth/me', 1], 'age step', null],
    ['a client past setup', CLIENT, ['package question', 0], 'client app', null],
    ['a client in setup', IN_SETUP, ['onboarding_done:client-A', 1], 'setup questions', null],
    ['a client without a name', { ...CLIENT, name: '' }, null, 'name question', null],
    ['a coach in setup', COACH, ['GET /coach/onboarding', 0], 'coach setup', { status: 200, data: { is_complete: false } }],
    ['a coach whose setup starts now', COACH, ['POST /coach/onboarding/start', 0], 'coach setup', { status: 404, data: {} }],
    ['a coach without a name', { ...COACH, name: '' }, ['GET /auth/me', 0], 'name question', null],
    ['the owner', person('owner-A', 'owner', 'Pat Owner'), null, 'dashboard', null],
  ])('%s', async (_who, user, wait, first, setup) => {
    if (setup) server['GET /coach/onboarding'] = () => setup;
    const late = wait && hold(wait[0], { pass: wait[1] });
    const view = await open();
    await byEmail(view, user);
    if (late) {
      await late.asked();
      await onlyTheWait(view);
      await late.answer();
    }
    await waitFor(() => expect(mockDrawn).toContain(first));
    await settle();
    expect(mockDrawn).toEqual(['sign-in pages', first]);
    expect(waits(view)).toBe(false);
  });

  it('the server refuses a client for age meanwhile: the age step, and the late answer changes nothing', async () => {
    const late = hold('package question');
    const view = await onTheWay(CLIENT, late);
    await act(async () => { void api.get('/refused-for-age').catch(() => undefined); });
    await view.findByTestId('age-step');
    await late.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'age step']);
  });
});

describe('2: a dead line ends in what that person gets today', () => {
  const begun = JSON.stringify({ v: 1, answers: {}, step: 'K2', updatedAt: '2026-12-24T00:00:00.000Z', synced: false });
  it.each<[string, CurrentUser, [string, number], string]>([
    ['a coach past setup', COACH, ['GET /coach/onboarding', 0], 'dashboard'],
    ['a coach whose setup was begun', COACH, ['GET /coach/onboarding', 0], 'coach setup'],
    ['a client without a birth date', NO_DATE, ['GET /auth/me', 1], 'age step'],
    ['a client past setup', CLIENT, ['package question', 0], 'client app'],
  ])('%s', async (_who, user, [dead, pass], first) => {
    if (first === 'coach setup') await AsyncStorage.setItem(draftKey(user.id), begun);
    hold(dead, { pass });
    mockFaster = 40;
    mockCeilingMs = 15000 / 40;
    const view = await open();
    await byEmail(view, user);
    await waitFor(() => expect(mockDrawn).toContain(first));
    expect(mockDrawn).toEqual(['sign-in pages', first]);
    expect(waits(view)).toBe(false);
  });

  it('nothing comes: the startup error; Try again waits again, and a start that finishes opens the app', async () => {
    mockCeilingMs = 400;
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await view.findByTestId('startup-error');
    expect(waits(view)).toBe(false);
    await fireEvent.press(view.getByTestId('startup-error-retry'));
    expect(view.queryByTestId('startup-pending')).toBeTruthy();
    await late.asked(2);
    await view.findByTestId('startup-error');
    await late.answer();
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });
});

describe('3: a page of the app that stands is never covered', () => {
  const finished = async () => {
    await AsyncStorage.setItem('onboarding_complete', 'true');
    await patchUserCache({ profile: { onboardingCompleted: true, date_of_birth: ADULT } });
  };
  it.each<[string, CurrentUser, string, string, string, (() => Promise<unknown>) | null]>([
    ['a coach at work', COACH, 'dashboard', 'GET /coach/onboarding', 'dashboard', null],
    ['a client whose plan was renewed', CLIENT, 'client app', 'package question', 'client app', null],
    ['the birth date was given', NO_DATE, 'age step', 'package question', 'client app', () => patchUserCache({ profile: { date_of_birth: ADULT } })],
    ['the end of setup', IN_SETUP, 'setup questions', 'package question', 'client app', finished],
  ])('%s: the start runs behind the page', async (_who, user, stands, slow, then, before) => {
    const view = await open();
    await byEmail(view, user);
    await waitFor(() => expect(mockDrawn).toEqual(['sign-in pages', stands]));
    await settle();
    const late = hold(slow);
    await act(async () => { await before?.(); authEvents.emit('login'); });
    await late.asked();
    expect(mockDrawn).toEqual(['sign-in pages', stands]);
    expect(waits(view)).toBe(false);
    await late.answer();
    expect(mockDrawn).toEqual(stands === then ? ['sign-in pages', stands] : ['sign-in pages', stands, then]);
    expect(waits(view)).toBe(false);
  });
});

/** The ways a person leaves: Sign out, a session the server renews no more, a deleted account. */
const LEAVE: Array<[string, () => Promise<void>]> = [
  ['signs out', () => act(async () => { await signOut(); })],
  ['has a session that ended', () => act(async () => { await api.get('/refused').catch(() => undefined); })],
  ['deleted the account', () => act(async () => { await signOut(undefined, { accountDeleted: true }); })],
];

describe('4: the sign-in pages stand for everybody who belongs there', () => {
  it.each(LEAVE)('a person who %s, from the open app', async (_way, leave) => {
    const view = await open();
    await byEmail(view, COACH);
    await view.findByTestId('ClientsStack');
    await leave();
    await view.findByTestId('welcome-log-in');
    await settle();
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard', 'sign-in pages']);
    expect(waits(view)).toBe(false);
  });

  it.each(LEAVE)('a person who %s, while the waiting view stands', async (_way, leave) => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await leave();
    await view.findByTestId('welcome-log-in');
    await late.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
    expect(waits(view)).toBe(false);
  });

  it('a refused sign-in: the same page, and the right password goes in', async () => {
    const view = await open();
    await toSignIn(view);
    await fireEvent.changeText(view.getByLabelText('Email'), 'nobody@example.com');
    await fireEvent.changeText(view.getByLabelText('Password'), 'wrong');
    await fireEvent.press(view.getByLabelText('Sign in'));
    await settle(200);
    expect(mockDrawn).toEqual(['sign-in pages']);
    expect(waits(view)).toBe(false);
    await typed(view, COACH);
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });

  it('the app closed at the pairing step and opened again: the sign-in pages, also when an auth event runs the start again', async () => {
    accounts.push(IN_SETUP);
    await secureStorage.setItem('supabase_token', `jwt-${IN_SETUP.id}`);
    await setUserCache(IN_SETUP);
    await markRoleSelectionPending(IN_SETUP.id);
    const view = await open();
    await view.findByTestId('welcome-log-in');
    await act(async () => authEvents.emit());
    await settle(200);
    expect(view.queryByTestId('welcome-log-in')).toBeTruthy();
    expect(mockDrawn).toEqual(['sign-in pages']);
    expect(waits(view)).toBe(false);
  });

  it('the pairing step with an unread notice stands until its Continue; after it the way goes on without a sign-in page', async () => {
    await markRoleSelectionPending(IN_SETUP.id);
    await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'new_account_from_sign_in');
    const view = await open();
    await byEmail(view, IN_SETUP);
    await view.findByText('Pair with your coach');
    expect(view.getByTestId('signup-role-notice')).toBeTruthy();
    await settle(200);
    expect(mockDrawn).toEqual(['sign-in pages']);
    expect(waits(view)).toBe(false);
    const late = hold('onboarding_done:client-A', { pass: 1 });
    await fireEvent.press(view.getByTestId('role-continue'));
    await late.asked();
    await onlyTheWait(view);
    await late.answer();
    await view.findByTestId('setup-questions');
    expect(mockDrawn).toEqual(['sign-in pages', 'setup questions']);
    expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBeNull();
  });
});

describe('5: a link and a push arrive as before', () => {
  const PLAN = '137c1340-c8a2-45d6-a006-7a6e695ed845';
  const PUBLIC: Array<[string, string, string, object]> = [
    ['an invite', 'tgp://invite/accept/abcd-1234', 'invite', { token: 'abcd-1234' }],
    ['a password link', 'tgp://reset-password#access_token=aa&refresh_token=rr&type=recovery', 'new-password', { access_token: 'aa', refresh_token: 'rr' }],
  ];
  it.each(PUBLIC)('%s while the app is open: signed out, and its page stands', async (_what, url, page, params) => {
    const view = await open();
    await byEmail(view, COACH);
    await view.findByTestId('ClientsStack');
    await act(async () => mockDeliver(url));
    await view.findByTestId(page);
    await settle();
    expect(JSON.parse(String(view.getByTestId(page).props.children))).toMatchObject(params);
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard', 'sign-in pages']);
  });

  it.each(PUBLIC)('%s while the waiting view stands: signed out, and its page stands', async (_what, url, page, params) => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await act(async () => mockDeliver(url));
    await view.findByTestId(page);
    await late.answer();
    expect(JSON.parse(String(view.getByTestId(page).props.children))).toMatchObject(params);
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
  });

  it.each(['before the sign-in', 'while the waiting view stands'])('a link to a page of the app, tapped %s: that page opens after it, once', async (when) => {
    const late = hold('package question');
    const view = await open();
    await view.findByTestId('welcome-log-in');
    if (when === 'before the sign-in') await act(async () => mockDeliver(`tgp://meal-plan/${PLAN}`));
    await byEmail(view, CLIENT);
    await late.asked();
    if (when !== 'before the sign-in') await act(async () => mockDeliver(`tgp://meal-plan/${PLAN}`));
    await onlyTheWait(view);
    await late.answer();
    expect(JSON.parse(String((await view.findByTestId('MoreTab')).props.children))).toMatchObject({ screen: 'ClientDailyMealPlan', params: { assignmentId: PLAN } });
    expect(mockDrawn).toEqual(['sign-in pages', 'client app']);
  });

  it('a push: tapped while the waiting view stands it opens nothing, tapped in the app it opens its page', async () => {
    const late = hold('package question');
    const view = await onTheWay(CLIENT, late);
    await act(async () => routePushTap('Membership', undefined, 'push-1'));
    await late.answer();
    await view.findByTestId('Home');
    expect(view.queryByTestId('MoreTab')).toBeNull();
    await act(async () => routePushTap('Membership', undefined, 'push-2'));
    expect(JSON.parse(String((await view.findByTestId('MoreTab')).props.children))).toMatchObject({ screen: 'Membership' });
    expect(mockDrawn).toEqual(['sign-in pages', 'client app']);
  });
});

describe('6: two people on one phone, and two starts at once', () => {
  it.each(LEAVE)('the first %s while the waiting view stands and the next one signs in: nothing of the first is drawn', async (_way, leave) => {
    const late = hold('GET /coach/onboarding', { once: true });
    const view = await onTheWay(COACH, late);
    await leave();
    await byEmail(view, NEXT);
    await view.findByTestId('Home');
    await late.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages', 'client app']);
    expect(waits(view)).toBe(false);
  });

  it('a second start while the first one waits: the latest one opens the app, the late answer changes nothing', async () => {
    const late = hold('GET /coach/onboarding', { once: true });
    const view = await onTheWay(COACH, late);
    await act(async () => authEvents.emit());
    await view.findByTestId('ClientsStack');
    server['GET /coach/onboarding'] = () => ({ status: 200, data: { is_complete: false } });
    await late.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });
});

// From here on the cases of the two seats (AUDIT LS 8047793599 and LO 8047888181 of growth-project-mobile#1224): among them
// the lines of RootNavigator that decide who stays before the wait, or lands on another page, and that no case above holds.
describe('7: two people who both wait', () => {
  it('the first left in the wait, the next one waits too: the late answer of the first draws nothing and ends no wait', async () => {
    const first = hold('GET /coach/onboarding', { once: true });
    const view = await onTheWay(COACH, first);
    await act(async () => { await signOut(); });
    const second = hold('package question');
    await byEmail(view, NEXT);
    await second.asked();
    await first.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
    expect(view.queryByTestId('startup-pending')).toBeTruthy();
    await second.answer();
    await view.findByTestId('Home');
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages', 'client app']);
  });

  it('a late refusal for age of the first one does not send the next one to the age step', async () => {
    const start = hold('package question', { once: true });
    const view = await onTheWay(CLIENT, start);
    const refusal = hold('GET /refused-for-age', { once: true });
    await act(async () => { void api.get('/refused-for-age').catch(() => undefined); });
    await refusal.asked();
    await act(async () => { await signOut(); });
    const second = hold('package question');
    await byEmail(view, NEXT);
    await second.asked();
    await refusal.answer();
    await start.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
    expect(userCacheModule.readUserCacheSync()?.profile).toMatchObject({ date_of_birth: '1985-05-05' });
    await second.answer();
    await view.findByTestId('Home');
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages', 'client app']);
  });
});

describe('8: a refusal for age', () => {
  it.each<[string, CurrentUser, [string, number], string]>([
    ['the app', CLIENT, ['onboarding_done:client-A', 0], 'client app'],
    ['the age step, for a client without a birth date', NO_DATE, ['GET /auth/me', 1], 'age step'],
  ])('before the start\'s own age check it changes nothing: the wait goes on and ends in %s', async (_end, user, [slow, pass], first) => {
    const late = hold(slow, { pass });
    const view = await onTheWay(user, late);
    await act(async () => { void api.get('/refused-for-age').catch(() => undefined); });
    await settle();
    await onlyTheWait(view);
    await late.answer();
    await waitFor(() => expect(mockDrawn).toEqual(['sign-in pages', first]));
  });

  it('after the sign-out it opens nothing: Welcome stays', async () => {
    const view = await open();
    await byEmail(view, CLIENT);
    await view.findByTestId('Home');
    await act(async () => { await signOut(); });
    await view.findByTestId('welcome-log-in');
    await act(async () => { reportAgeConfirmationRequired(); });
    await settle(150);
    expect(view.queryByTestId('welcome-log-in')).toBeTruthy();
    expect(mockDrawn).toEqual(['sign-in pages', 'client app', 'sign-in pages']);
  });

  it('while a coach waits it changes nothing', async () => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await act(async () => { reportAgeConfirmationRequired(); });
    await onlyTheWait(view);
    await late.answer();
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });

  it('after it the date is given: the app, and no sign-in page', async () => {
    const late = hold('package question', { once: true });
    const view = await onTheWay(CLIENT, late);
    await act(async () => { void api.get('/refused-for-age').catch(() => undefined); });
    await view.findByTestId('age-step');
    await act(async () => { await patchUserCache({ profile: { date_of_birth: ADULT } } as never); authEvents.emit(); });
    await view.findByTestId('Home');
    await late.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'age step', 'client app']);
  });
});

describe('9: more links in the wait', () => {
  it('a join link, a client: the app, and the code is kept for Home', async () => {
    const late = hold('package question');
    const view = await onTheWay(CLIENT, late);
    await act(async () => mockDeliver('tgp://join/GP-LATE1'));
    await settle();
    await late.answer();
    await view.findByTestId('Home');
    expect(await AsyncStorage.getItem('pending_invite_code')).toBe('GP-LATE1');
    expect(mockDrawn).toEqual(['sign-in pages', 'client app']);
  });

  it('a join link, a coach: the own invite codes open after the wait', async () => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await act(async () => mockDeliver('tgp://join/GP-LATE1'));
    await settle();
    await late.answer();
    const page = await view.findByTestId('ClientsStack');
    await waitFor(() => expect(String(view.getByTestId('ClientsStack').props.children)).toContain('InviteCodes'));
    expect(page).toBeTruthy();
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });

  it('an invite tapped twice in the wait: one invite page, and it stays', async () => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await act(async () => { mockDeliver('tgp://invite/accept/abcd-1234'); mockDeliver('tgp://invite/accept/abcd-1234'); });
    await view.findByTestId('invite');
    await late.answer();
    await settle(300);
    expect(view.getAllByTestId('invite')).toHaveLength(1);
    expect(JSON.parse(String(view.getByTestId('invite').props.children))).toMatchObject({ token: 'abcd-1234' });
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
  });

  it('an invite tapped in the wait while the sign-out is slow and the start ends first: the invite page still stands', async () => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    const leaving = hold('fasting:scheduled_notification_id:coach-A');
    await act(async () => mockDeliver('tgp://invite/accept/abcd-1234'));
    await leaving.asked();
    await late.answer();
    await view.findByTestId('ClientsStack');
    await leaving.answer();
    await view.findByTestId('invite');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard', 'sign-in pages']);
  });
});

describe('10: the start fails, hangs or runs many times', () => {
  it('a save on the phone never answers: the error, not the sign-in pages; Try again goes in once the phone answers', async () => {
    mockCeilingMs = 400;
    let asked = 0;
    const view = await open();
    server['GET /auth/me'] = () => (asked++ === 0 ? { status: 500, data: {} } : { status: 200, data: { ...NO_DATE, profile: { onboardingCompleted: true, date_of_birth: ADULT } } });
    const stuck = jest.spyOn(userCacheModule, 'patchUserCache').mockImplementation(() => new Promise(() => undefined));
    await byEmail(view, NO_DATE);
    await view.findByTestId('startup-error');
    expect(stuck).toHaveBeenCalled();
    expect(mockDrawn).toEqual(['sign-in pages']);
    stuck.mockRestore();
    await fireEvent.press(view.getByTestId('startup-error-retry'));
    await view.findByTestId('Home');
    expect(mockDrawn).toEqual(['sign-in pages', 'client app']);
  });

  it('the same, and the app is closed and opened again: the session is there and the app opens', async () => {
    mockCeilingMs = 400;
    let asked = 0;
    const view = await open();
    server['GET /auth/me'] = () => (asked++ === 0 ? { status: 500, data: {} } : { status: 200, data: { ...NO_DATE, profile: { onboardingCompleted: true, date_of_birth: ADULT } } });
    const stuck = jest.spyOn(userCacheModule, 'patchUserCache').mockImplementation(() => new Promise(() => undefined));
    await byEmail(view, NO_DATE);
    await view.findByTestId('startup-error');
    stuck.mockRestore();
    await view.unmount();
    mockCeilingMs = 15000;
    const again = await open();
    await again.findByTestId('Home');
    expect(mockDrawn).toEqual(['sign-in pages', 'client app']);
  });

  it('Try again twice: the late answer of the first start opens nothing, the latest start does', async () => {
    mockCeilingMs = 400;
    const first = hold('GET /coach/onboarding', { once: true });
    const view = await onTheWay(COACH, first);
    await view.findByTestId('startup-error');
    mockCeilingMs = 15000;
    const last = hold('GET /coach/onboarding');
    await fireEvent.press(view.getByTestId('startup-error-retry'));
    await last.asked();
    server['GET /coach/onboarding'] = () => ({ status: 200, data: { is_complete: false } });
    await first.answer();
    expect(mockDrawn).toEqual(['sign-in pages']);
    server['GET /coach/onboarding'] = () => ({ status: 200, data: { is_complete: true } });
    await last.answer();
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });

  it('a read of the phone that fails outright in the wait ends on the sign-in pages, never in a wait', async () => {
    let fail: () => void = () => undefined;
    let asked = 0;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) =>
      k === 'onboarding_complete' ? new Promise((_done, no) => { asked += 1; fail = () => no(new Error('disk')); }) : realGetItem(k));
    const view = await open();
    await byEmail(view, CLIENT);
    await waitFor(() => expect(asked).toBe(1));
    await onlyTheWait(view);
    await act(async () => fail());
    await view.findByTestId('welcome-log-in');
    await settle(200);
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
    expect(waits(view)).toBe(false);
  });

  it('an account with a role this app does not know: the sign-in page stays, never a wait', async () => {
    const view = await open();
    await byEmail(view, person('other-A', 'reviewer', 'Kim Rowe'));
    await settle(400);
    expect(mockDrawn).toEqual(['sign-in pages']);
    expect(waits(view)).toBe(false);
  });

  it('five auth events at once in the wait: one app', async () => {
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await act(async () => { for (let i = 0; i < 5; i += 1) authEvents.emit('login'); });
    await settle();
    expect(mockDrawn).toEqual(['sign-in pages']);
    await late.answer();
    await view.findByTestId('ClientsStack');
    await settle(200);
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });

  it('the start\'s own request finds the session ended: the sign-in pages, without a page of the app before', async () => {
    const late = hold('GET /coach/onboarding');
    server['GET /coach/onboarding'] = () => ({ status: 401, data: {} });
    const view = await onTheWay(COACH, late);
    await onlyTheWait(view);
    await late.answer();
    await view.findByTestId('welcome-log-in');
    await settle(300);
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
    expect(waits(view)).toBe(false);
  });

  it('the saved answers are read slowly and the start is done first: the wait, then the app', async () => {
    const saved = hold('TGP_RQ_CACHE_V1:coach-A');
    const view = await open();
    await byEmail(view, COACH);
    await saved.asked();
    await settle(200);
    expect(view.queryByTestId('persisted-cache-pending')).toBeTruthy();
    expect(mockDrawn).toEqual(['sign-in pages']);
    await saved.answer();
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'dashboard']);
  });

  it('the same person leaves in the wait and signs in again: the late answer of the first start opens nothing', async () => {
    const first = hold('GET /coach/onboarding', { once: true });
    const view = await onTheWay(COACH, first);
    await act(async () => { await signOut(); });
    const second = hold('GET /coach/onboarding');
    await byEmail(view, COACH);
    await second.asked();
    await first.answer();
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
    await second.answer();
    await view.findByTestId('ClientsStack');
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages', 'dashboard']);
  });

  it('an invite tapped while the startup error of the wait stands: signed out, and its page stands', async () => {
    mockCeilingMs = 300;
    const late = hold('GET /coach/onboarding');
    const view = await onTheWay(COACH, late);
    await view.findByTestId('startup-error');
    await act(async () => mockDeliver('tgp://invite/accept/abcd-1234'));
    await view.findByTestId('invite');
    await late.answer();
    expect(view.queryByTestId('startup-error')).toBeNull();
    expect(mockDrawn).toEqual(['sign-in pages', 'sign-in pages']);
  });
});

describe('11: an app opened by a person who is signed in', () => {
  it('signed in: no sign-in page at any time; signed out from there: at once', async () => {
    accounts.push(COACH);
    await secureStorage.setItem('supabase_token', `jwt-${COACH.id}`);
    await setUserCache(COACH);
    const late = hold('GET /coach/onboarding');
    const view = await open();
    await late.asked();
    expect(view.queryByTestId('startup-pending')).toBeTruthy();
    expect(mockDrawn).toEqual([]);
    await late.answer();
    await view.findByTestId('ClientsStack');
    await act(async () => { await signOut(); });
    await view.findByTestId('welcome-log-in');
    expect(mockDrawn).toEqual(['dashboard', 'sign-in pages']);
  });
});
