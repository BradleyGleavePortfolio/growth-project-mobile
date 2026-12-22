/**
 * AUDIT LS round 1 on growth-project-mobile#1111: what the attack broke, one failing case per finding (C1 to C5). The
 * doubles are those of rootNavigatorNameAsk.test.tsx: the real start, page, user cache, api client and sign-out; only
 * the transport is doubled.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('../services/secureStorage', () => ({
  secureStorage: {
    getItem: jest.fn(async (k: string) => mockSecure[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => {
      mockSecure[k] = v;
    }),
    removeItem: jest.fn(async (k: string) => {
      delete mockSecure[k];
    }),
  },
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
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const React = jest.requireActual('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    NavigationContainer: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    createNavigationContainerRef: () => ({
      isReady: () => true,
      navigate: (...args: unknown[]) => mockNavigate(...args),
      getRootState: () => ({ routeNames: ['Home', 'WorkoutTab', 'MoreTab', 'Log'] }),
      getCurrentRoute: () => undefined,
      addListener: () => () => undefined,
    }),
  };
});
/** An app or setup navigator: its id, and the signed-in person's own name as every screen reads it (useCurrentUser). */
function mockNav(testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => {
    const me = jest.requireActual('../hooks/useCurrentUser').useCurrentUser();
    return React.createElement(Text, { testID }, me ? `own name: ${me.name}` : 'loading');
  };
}
jest.mock('../navigation/AuthNavigator', () => mockNav('nav-auth'));
jest.mock('../navigation/CoachNavigator', () => mockNav('nav-coach'));
jest.mock('../navigation/ClientNavigator', () => mockNav('nav-client'));
jest.mock('../navigation/ConsultationOnboardingNavigator', () => mockNav('nav-setup'));
jest.mock('../screens/consultation/AgeCheckScreen', () => ({ AgeCheckNavigator: mockNav('nav-age') }));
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
jest.mock('../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn(), identify: jest.fn(), reset: jest.fn() }));
/** Every state the root ever drew, in order: "not for one frame" is read from here. */
const mockStates: string[] = [];
jest.mock('../services/pushTapRouter', () => {
  const actual = jest.requireActual('../services/pushTapRouter');
  return {
    ...actual,
    pushSessionFor: (state: string, id: string | null | undefined) => {
      if (mockStates[mockStates.length - 1] !== state) mockStates.push(state);
      return actual.pushSessionFor(state, id);
    },
  };
});

import React from 'react';
import { Linking } from 'react-native';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { packagePromptDueAtStart } from '../lib/packagePromptGate';
import { setUserCache } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

const TITLE = 'What is your name?';
const NOT_SAVED = 'Your name did not save.';
const EMAIL = 'jo.smith@example.com';
const DONE = { onboardingCompleted: true, date_of_birth: '1990-01-01' };
const CLIENT = { id: 'client-A', email: EMAIL, role: 'student', name: '', profile: DONE } as CurrentUser;

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

type Answer = { status: number; data?: unknown };
type Reply = Answer | 'no answer' | Promise<Answer>;
type Sent = { route: string; body: unknown; token: unknown };
let sent: Sent[] = [];
let saves: Reply[] = [];
let server: Record<string, (body: unknown) => Reply> = {};
let person: CurrentUser = CLIENT;

const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : undefined;
  sent.push({ route, body, token: config.headers?.Authorization });
  const reply = await (server[route]?.(body) ?? { status: 404, data: {} });
  if (reply === 'no answer') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const response: AxiosResponse = { data: reply.data ?? {}, status: reply.status, statusText: '', headers: {}, config };
  if (reply.status < 300) return response;
  throw new AxiosError(`Request failed with status code ${reply.status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

/** A person signed in on this phone; `onServer` is what GET /auth/me holds (the same person unless a case says so). */
async function signedIn(user: CurrentUser, onServer: Partial<CurrentUser> = {}) {
  person = { ...user, ...onServer };
  mockSecure['supabase_token'] = `jwt-${user.id}`;
  await setUserCache(user);
}
const open = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>,
  );
type View = Awaited<ReturnType<typeof open>>;
/** Types a name and presses the page's button (Continue, or Try again after a failed save). */
async function send(view: View, name: string, button = 'Continue') {
  await fireEvent.changeText(view.getByLabelText('Full name'), name);
  await fireEvent.press(view.getByRole('button', { name: button }));
}
/** Time for a request that is on its way to be sent: it reads the session first, after the page is drawn. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser;

const oldAdapter = api.defaults.adapter;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  api.defaults.adapter = adapter;
  dunningLockoutStore.__resetForTests();
  mockStates.length = 0;
  sent = [];
  saves = [];
  server = {
    'GET /auth/me': () => ({ status: 200, data: person }),
    'GET /coach/onboarding': () => ({ status: 200, data: { is_complete: true } }),
    'GET /me/first-win/status': () => ({ status: 200, data: { completed: true } }),
    'PATCH /users/me/name': (body) => {
      const next = saves.shift();
      if (next) return next;
      person = { ...person, name: (body as { name: string }).name };
      return { status: 200, data: person };
    },
  };
});
afterEach(async () => {
  await cleanup();
});
afterAll(() => {
  api.defaults.adapter = oldAdapter;
});

const AGE_REFUSED = { status: 403, data: { code: 'AGE_CONFIRMATION_REQUIRED' } };

/** A start whose requests after the age check go out in every build: the first win, or with the consultation on the package sheet. */
function refuseTheStartForAge() {
  server['GET /me/first-win/status'] = () => AGE_REFUSED;
  jest.mocked(packagePromptDueAtStart).mockImplementationOnce(async () => {
    await api.get('/v1/clients/me/entitlement');
    return false;
  });
  server['GET /v1/clients/me/entitlement'] = () => AGE_REFUSED;
}

describe('C1: the page is never left spinning for good', () => {
  it('control, as on main: a named client whose kept date of birth the server refuses gets the age step', async () => {
    await signedIn({ ...CLIENT, name: 'Jo Smith' });
    refuseTheStartForAge();
    const view = await open();
    expect(await view.findByTestId('nav-age')).toBeTruthy();
  });

  it('the same client with no name: once the name is saved the age step opens', async () => {
    await signedIn(CLIENT);
    refuseTheStartForAge();
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    // Longer than the 8 s a start step may take: after that nothing else moves the page.
    await waitFor(() => expect(mockStates).toEqual(['loading', 'name_ask', 'age_check']), { timeout: 10000 });
  }, 20000);
});

describe('C2: only this account\'s own answer is a saved name', () => {
  it('a 200 page of html saves nothing: the notice, and the phone keeps no name the server does not have', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 200, data: '<!doctype html><title>Please wait</title>' }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await settle();
    expect((await onPhone()).name).toBe('');
    expect(view.getByText(NOT_SAVED)).toBeTruthy();
  });

  it('a 200 with another person in it never names this account', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 200, data: { ...CLIENT, id: 'client-Z', name: 'Zoe Zed' } }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await settle();
    expect((await onPhone()).name).not.toBe('Zoe Zed');
  });
});

describe('C3: the page asked as a client does not skip a coach\'s setup', () => {
  it('back in the same open as a coach with setup not done: the setup questions, not the coach app', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 503 }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await fireEvent.press(await view.findByRole('button', { name: 'Not now' }));
    await view.findByTestId('nav-client');
    await act(async () => { await signOut('client-A'); });
    await view.findByTestId('nav-auth');
    server['GET /coach/onboarding'] = () => ({ status: 200, data: { is_complete: false } });
    await signedIn({ ...CLIENT, role: 'coach' });
    await act(async () => authEvents.emit());
    await waitFor(() => expect(view.queryByTestId('nav-auth')).toBeNull());
    expect(mockStates[mockStates.length - 1]).toBe('coach_wizard');
  });
});

describe('C4: a damaged record on the phone', () => {
  it('a saved name that is not text is no name: asked, never sent to the sign-in page', async () => {
    await signedIn({ ...CLIENT, name: 42 } as unknown as CurrentUser);
    const view = await open();
    await waitFor(() => expect(mockStates.length).toBeGreaterThan(1));
    await settle();
    expect(mockStates).not.toContain('unauthenticated');
    expect(view.queryByTestId('nav-auth')).toBeNull();
  });
});

describe('C5: a name that is saved once is saved as typed', () => {
  it('the phone does not correct the name on its own', async () => {
    await signedIn(CLIENT);
    const view = await open();
    await view.findByText(TITLE);
    expect(view.getByLabelText('Full name').props.autoCorrect).toBe(false);
  });
});
