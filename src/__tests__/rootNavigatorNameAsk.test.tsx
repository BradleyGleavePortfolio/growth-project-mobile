/**
 * NAME-ASK-M (owner rule ALM-D145, "a client shouldnt be able to have no name"), caller level: a signed-in client or
 * coach whose saved name is no real name (utils/userName) is asked for it once, after sign-in and the role, before the
 * setup questions; nobody is locked out by it; a person with a name sees nothing new.
 *
 * Real chain: RootNavigator, the page, lib/userCache, services/api with its interceptors (only the transport adapter
 * is doubled: `sent` holds every request), signOut, and for the coach in setup CoachWizardNavigator with the
 * consultation. The other navigators are names on screen.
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
import { featureFlags } from '../config/featureFlags';
import RootNavigator from '../navigation/RootNavigator';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { noteDeletionState } from '../services/deletionSchedule';
import { syncCrispIdentity } from '../services/support/crisp.service';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { draftKey } from '../lib/coachConsultation/draft';
import { setUserCache } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

/** What an old client's start asks today: the first win, but not in a build with the consultation on. */
const CLIENT_START = featureFlags.consultationOnboarding ? [] : ['GET /me/first-win/status'];
const TITLE = 'What is your name?';
const NOT_SAVED = 'Your name did not save.';
const ONCE = 'Check the spelling. You cannot change it in the app yet.';
const EMAIL = 'jo.smith@example.com';
const DONE = { onboardingCompleted: true, date_of_birth: '1990-01-01' };
const CLIENT = { id: 'client-A', email: EMAIL, role: 'student', name: '', profile: DONE } as CurrentUser;
const COACH = { id: 'coach-A', email: EMAIL, role: 'coach', name: '' } as CurrentUser;

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

type Answer = { status: number; data?: unknown };
type Reply = Answer | 'no answer' | Promise<Answer>;
type Sent = { route: string; body: unknown; token: unknown };
let sent: Sent[] = [];
let saves: Reply[] = [];
let server: Record<string, (body: unknown) => Reply> = {};
let person: CurrentUser = CLIENT;
const saved = () => sent.filter((s) => s.route === 'PATCH /users/me/name');
const routes = () => sent.map((s) => s.route);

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
/** `nav` opens, and the first name it draws is this one ("loading" until its own read of the phone is back). */
async function opensWith(view: View, nav: string, name: string) {
  await view.findByTestId(nav);
  await waitFor(() => expect(view.getByTestId(nav)).not.toHaveTextContent('loading'));
  expect(view.getByTestId(nav)).toHaveTextContent(`own name: ${name}`);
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
  noteDeletionState(null);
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

const NO_NAME: Array<[string, string | undefined]> = [
  ['no name at all', undefined],
  ['an empty name', ''],
  ['only spaces', '   '],
  ['the address', EMAIL],
  ['the address in capitals', EMAIL.toUpperCase()],
  ['the first part of the address', 'jo.smith'],
];

describe('NAME-ASK-M: who is asked', () => {
  it.each(NO_NAME)('a client with %s is asked first, before any request', async (_case, name) => {
    await signedIn({ ...CLIENT, name });
    const view = await open();
    expect(await view.findByText(TITLE)).toBeTruthy();
    expect(view.getByText('Your coach and other members see this name.')).toBeTruthy();
    expect(view.getByText(ONCE)).toBeTruthy();
    expect(view.queryByText('Not now')).toBeNull();
    expect(sent).toEqual([]);
    expect(mockStates).toEqual(['loading', 'name_ask']);
  });

  it.each(NO_NAME)('a coach past setup with %s, on the phone and on the server, is asked', async (_case, name) => {
    await signedIn({ ...COACH, name });
    const view = await open();
    expect(await view.findByText(TITLE)).toBeTruthy();
    expect(view.getByText('Your clients see this name.')).toBeTruthy();
    expect(view.getByText(ONCE)).toBeTruthy();
    expect(view.queryByText('Your coach and other members see this name.')).toBeNull();
    expect(mockStates).toEqual(['loading', 'name_ask']);
  });

  it.each<[string, CurrentUser, string, string[], string[]]>([
    ['client', { ...CLIENT, name: 'Jo Smith' }, 'nav-client', ['loading', 'student'], CLIENT_START],
    ['coach', { ...COACH, name: 'Jo Smith' }, 'nav-coach', ['loading', 'coach'], ['GET /coach/onboarding']],
    ['owner with no name', { ...COACH, role: 'owner' }, 'nav-coach', ['loading', 'coach'], []],
  ])('an old account, %s: straight in, no page for one frame, only the requests of today', async (_who, user, nav, states, asks) => {
    await signedIn(user);
    const view = await open();
    await view.findByTestId(nav);
    await waitFor(() => expect(routes()).toEqual(asks));
    await settle();
    expect(routes()).toEqual(asks);
    expect(mockStates).toEqual(states);
  });

  it.each<[string, () => void]>([
    ['the payment lock', () => dunningLockoutStore.reportLocked({ requestId: null, generation: dunningLockoutStore.currentGeneration() })],
    ['a deletion on its way', () => noteDeletionState('confirmed')],
  ])('a client this phone knows is in %s is not asked: as today', async (_case, known) => {
    await signedIn(CLIENT);
    known();
    const view = await open();
    await view.findByTestId('nav-client');
    expect(mockStates).toEqual(['loading', 'student']);
  });
});

describe('NAME-ASK-M: the name is saved', () => {
  it('a new client: the tidied name is sent once, the setup questions open with it, and a restart does not ask', async () => {
    await signedIn({ ...CLIENT, profile: undefined });
    const view = await open();
    await view.findByText(TITLE);
    await send(view, '  Jo   Smith ');
    await opensWith(view, 'nav-setup', 'Jo Smith');
    expect(saved().map((s) => s.body)).toEqual([{ name: 'Jo Smith' }]);
    expect((await onPhone()).name).toBe('Jo Smith');
    await view.unmount();
    mockStates.length = 0;
    const again = await open();
    await again.findByTestId('nav-setup');
    expect(mockStates).toEqual(['loading', 'onboarding']);
  });

  it('an older client: the app opens with the name, support gets it, and lists kept from before are read again', async () => {
    await signedIn(CLIENT);
    const view = await open();
    await view.findByText(TITLE);
    queryClient.setQueryData(['community', 'posts'], [{ author: 'Member' }]);
    await send(view, 'Jo Smith');
    await opensWith(view, 'nav-client', 'Jo Smith');
    expect(syncCrispIdentity).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'client-A', displayName: 'Jo Smith' }));
    expect(queryClient.getQueryState(['community', 'posts'])?.isInvalidated).toBe(true);
    expect((await onPhone()).profile).toEqual(expect.objectContaining(DONE));
  });

  it('a coach: the coach app opens with the name and support gets it', async () => {
    await signedIn(COACH);
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await opensWith(view, 'nav-coach', 'Jo Smith');
    expect(syncCrispIdentity).toHaveBeenLastCalledWith(expect.objectContaining({ role: 'coach', displayName: 'Jo Smith' }));
    expect((await onPhone()).name).toBe('Jo Smith');
  });

  it('a link that opened the app waits behind the page and opens once the name is in', async () => {
    await signedIn(CLIENT);
    const id = '137c1340-c8a2-45d6-a006-7a6e695ed845';
    jest.mocked(Linking.getInitialURL).mockResolvedValueOnce(`tgp://meal-plan/${id}`);
    const view = await open();
    await view.findByText(TITLE);
    expect(mockNavigate).not.toHaveBeenCalled();
    await send(view, 'Jo Smith');
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('MoreTab', expect.objectContaining({ params: { assignmentId: id } })));
  });

  it('the age step still comes after it', async () => {
    await signedIn({ ...CLIENT, profile: { onboardingCompleted: true } });
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByTestId('nav-age');
    expect(mockStates).toEqual(['loading', 'name_ask', 'age_check']);
  });
});

describe('NAME-ASK-M: every other answer', () => {
  it.each<[string, Reply]>([
    ['no connection', 'no answer'],
    ['404, a server without the route', { status: 404, data: { message: 'Cannot PATCH /users/me/name' } }],
    ['400 without a code', { status: 400, data: { message: 'Bad Request' } }],
    ['429', { status: 429 }],
    ['500', { status: 500 }],
    ['503', { status: 503 }],
  ])('%s: the notice, Try again and Not now; Not now opens the app; asked again only at the next open', async (_case, reply) => {
    await signedIn(CLIENT);
    saves = [reply];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    expect(await view.findByText(NOT_SAVED)).toBeTruthy();
    expect(view.getByRole('button', { name: 'Try again' })).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'Not now' }));
    await view.findByTestId('nav-client');
    // The same open again (every sign-in screen emits this): never twice.
    await act(async () => authEvents.emit());
    await waitFor(() => expect(view.getByTestId('nav-client')).toBeTruthy());
    expect(mockStates).toEqual(['loading', 'name_ask', 'student']);
    await view.unmount();
    const next = await open();
    await next.findByText(TITLE);
  });

  it('no connection, then Try again: saved, with the same name', async () => {
    await signedIn(CLIENT);
    saves = ['no answer'];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByText(NOT_SAVED);
    await fireEvent.press(view.getByRole('button', { name: 'Try again' }));
    await opensWith(view, 'nav-client', 'Jo Smith');
    expect(saved().map((s) => s.body)).toEqual([{ name: 'Jo Smith' }, { name: 'Jo Smith' }]);
  });

  it('a coach who takes Not now goes into the coach app and is not asked again in this open', async () => {
    await signedIn(COACH);
    saves = [{ status: 503 }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await fireEvent.press(await view.findByRole('button', { name: 'Not now' }));
    await view.findByTestId('nav-coach');
    await act(async () => authEvents.emit());
    await waitFor(() => expect(view.getByTestId('nav-coach')).toBeTruthy());
    expect(mockStates).toEqual(['loading', 'name_ask', 'coach']);
  });

  it('400 name_is_address: the question stays with its line, and no Not now', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 400, data: { code: 'name_is_address' } }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    expect(await view.findByText('Type your name, not your email address.')).toBeTruthy();
    expect(view.queryByText(NOT_SAVED)).toBeNull();
    expect(view.queryByText('Not now')).toBeNull();
    expect((await onPhone()).name).toBe('');
  });

  it('409 name_already_set: the saved name is read from GET /auth/me and the app opens, no message', async () => {
    await signedIn(CLIENT, { name: 'Joanna Smith' });
    saves = [{ status: 409, data: { code: 'name_already_set' } }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await opensWith(view, 'nav-client', 'Joanna Smith');
    expect(routes().slice(0, 2)).toEqual(['PATCH /users/me/name', 'GET /auth/me']);
    expect(view.queryByText(NOT_SAVED)).toBeNull();
  });

  it('409, and GET /auth/me does not answer: the app opens all the same', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 409, data: { code: 'name_already_set' } }];
    server['GET /auth/me'] = () => 'no answer';
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByTestId('nav-client');
    expect((await onPhone()).name).toBe('');
  });

  it('403 LOCKED_DUNNING: into the app, where the lock page is, with the lock reported and no message', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 403, data: { code: 'LOCKED_DUNNING' } }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByTestId('nav-client');
    expect(dunningLockoutStore.isLocked()).toBe(true);
    expect(view.queryByText(NOT_SAVED)).toBeNull();
  });

  it('403 without a code (the account is being deleted): into the app as today, no message', async () => {
    await signedIn(CLIENT);
    saves = [{ status: 403, data: { message: 'Forbidden' } }];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByTestId('nav-client');
    expect((await onPhone()).name).toBe('');
  });
});

describe('NAME-ASK-M: a coach is asked by one page only', () => {
  it('a coach in the setup questions gives the name there; the phone keeps it and the coach app opens', async () => {
    await signedIn({ ...COACH, name: EMAIL });
    let done = false;
    server['GET /coach/onboarding'] = () => ({ status: 200, data: { is_complete: done } });
    server['POST /coach/consultation/complete'] = () => {
      done = true;
      return { status: 200 };
    };
    await AsyncStorage.setItem(
      draftKey('coach-A'),
      JSON.stringify({ v: 1, step: 'K8', updatedAt: '2026-12-20T20:00:00.000Z', answers: { display_name: ' Jo  Smith ', clients_today: 'none' } }),
    );
    const view = await open();
    // From here GET /auth/me never answers: only what the setup questions gave can hold the page back.
    server['GET /auth/me'] = () => 'no answer';
    await fireEvent.press(await view.findByTestId('k8-show-me-around'));
    await opensWith(view, 'nav-coach', 'Jo Smith');
    expect((await onPhone()).name).toBe('Jo Smith');
    expect(mockStates).toEqual(['loading', 'coach_wizard', 'coach']);
  });

  it('a coach who gave it in setup on an earlier build (the phone kept the address): never asked, and the name shows', async () => {
    await signedIn({ ...COACH, name: EMAIL }, { name: 'Jo Smith' });
    const view = await open();
    await opensWith(view, 'nav-coach', 'Jo Smith');
    expect(mockStates).toEqual(['loading', 'coach']);
    expect((await onPhone()).name).toBe('Jo Smith');
  });

  it.each<[string, () => void]>([
    ['the name read fails', () => { server['GET /auth/me'] = () => 'no answer'; }],
    ['the name read never answers', () => { server['GET /auth/me'] = () => new Promise(() => undefined); }],
    ['there is no connection at all', () => { for (const r of ['GET /auth/me', 'GET /coach/onboarding']) server[r] = () => 'no answer'; }],
  ])('%s: the coach app opens as today, and the next open asks', async (_case, arrange) => {
    await signedIn(COACH);
    const working = { ...server };
    arrange();
    const view = await open();
    await view.findByTestId('nav-coach', {}, { timeout: 4000 });
    expect(mockStates).toEqual(['loading', 'coach']);
    await view.unmount();
    server = working;
    const next = await open();
    await next.findByText(TITLE);
  });
});

describe('NAME-ASK-M: two people on one phone', () => {
  it('after sign-out the next person is asked on their own, with an empty field', async () => {
    await signedIn(CLIENT);
    saves = ['no answer'];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await fireEvent.press(await view.findByRole('button', { name: 'Not now' }));
    await view.findByTestId('nav-client');
    await act(async () => { await signOut('client-A'); });
    await view.findByTestId('nav-auth');
    await signedIn({ ...CLIENT, id: 'client-B', email: 'ben@example.com' });
    await act(async () => authEvents.emit());
    await view.findByText(TITLE);
    expect(view.getByLabelText('Full name').props.value).toBe('');
    await send(view, 'Ben Hall');
    await opensWith(view, 'nav-client', 'Ben Hall');
    expect(saved()[1]).toEqual({ route: 'PATCH /users/me/name', body: { name: 'Ben Hall' }, token: 'Bearer jwt-client-B' });
  });

  it('an answer that comes after sign-out never names the next person', async () => {
    await signedIn(CLIENT);
    let answer: (r: Answer) => void = () => undefined;
    saves = [new Promise((resolve) => { answer = resolve; })];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await waitFor(() => expect(saved()).toHaveLength(1));
    await act(async () => { await signOut('client-A'); });
    await signedIn({ ...CLIENT, id: 'client-B', email: 'ben@example.com' });
    await act(async () => authEvents.emit());
    await view.findByText(TITLE);
    await act(async () => answer({ status: 200, data: { ...CLIENT, name: 'Jo Smith' } }));
    expect(await onPhone()).toEqual(expect.objectContaining({ id: 'client-B', name: '' }));
    expect(view.getByText(TITLE)).toBeTruthy();
  });
});
