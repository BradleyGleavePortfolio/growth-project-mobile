/**
 * NAME-ASK-3-M (DECISION on growth-project-mobile#1120): on the name question no button moves under a finger, a page that
 * has gone on is busy, an account page over it always has a way back, sign-out says what is lost, and the support mail
 * has its own title. AGE-RECORD-M: one sign-out box at a time, and none once the page is gone. The real start, navigation container, age step, setup stack and account screens; the transport is
 * doubled (rootNavigatorNameAsk.test.tsx has the question's own cases).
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
type Ref = { getCurrentRoute: () => { name: string } | undefined; getRootState: () => { routes: { name: string }[] }; isReady: () => boolean; canGoBack: () => boolean };
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return { ...actual, createNavigationContainerRef: () => ((globalThis as { navRef?: unknown }).navRef = actual.createNavigationContainerRef()) };
});
/** An app or setup navigator: its id, and the signed-in person's own name as every screen reads it (useCurrentUser). */
function mockNavPage(testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => {
    const me = jest.requireActual('../hooks/useCurrentUser').useCurrentUser();
    return React.createElement(Text, { testID }, me ? `own name: ${me.name}` : 'loading');
  };
}
jest.mock('../navigation/AuthNavigator', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const Stack = jest.requireActual('@react-navigation/native-stack').createNativeStackNavigator();
  const Page = ({ route }: { route: { name: string } }) => React.createElement(Text, { testID: 'nav-auth' }, `auth: ${route.name}`);
  return () => React.createElement(Stack.Navigator, null, ['Welcome', 'Login', 'AcceptInvite', 'ResetPassword'].map((name) => React.createElement(Stack.Screen, { key: name, name, component: Page })));
});
jest.mock('../navigation/CoachNavigator', () => mockNavPage('nav-coach'));
jest.mock('../navigation/ClientNavigator', () => mockNavPage('nav-client'));
jest.mock('../screens/consultation/ConsultationFlow', () => mockNavPage('nav-setup'));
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
import { ActionSheetIOS, Alert, Linking, type AlertButton } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import { turnWheel } from '../testSupport/turnWheel';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { noteDeletionState } from '../services/deletionSchedule';
import { flush, getQueueLength } from '../services/foodLogQueue';
import { countQueuedWorkouts, pushQueuedWorkouts } from '../offline/sync/sync-engine';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { setUserCache } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

const TITLE = 'What is your name?';
const DOB = 'When were you born?';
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
/** Time for a request that is on its way to be sent: it reads the session first, after the page is drawn. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
/** The phone's own word on the connection, as NetInfo gives it to the app. */
const phone = NetInfo as unknown as { __setState: (next: object) => void; __reset: () => void };

const oldAdapter = api.defaults.adapter;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  phone.__reset();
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


const OFF = { isConnected: false, isInternetReachable: false };
const ON = { isConnected: true, isInternetReachable: true };
const net = (s: object) => act(async () => phone.__setState(s));
const nav = () => (globalThis as unknown as { navRef: Ref }).navRef;
const route = () => nav().getCurrentRoute()?.name;
let sheet: jest.SpyInstance;
let alert: jest.SpyInstance;
beforeEach(() => {
  sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'none' } });
});
afterEach(() => { sheet.mockRestore(); alert.mockRestore(); });
async function choose(view: View, row: string) {
  await fireEvent.press(await view.findByRole('button', { name: 'Account and support' }));
  const [{ options }, pick] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
  await act(async () => pick(options.indexOf(row)));
}

describe('NAME-ASK-3-M: once Not now is on the page it stays', () => {
  it('typed without a connection: Not now is still there, and Continue has not taken its place under the finger', async () => {
    await signedIn(CLIENT);
    phone.__setState(OFF);
    const view = await open();
    await view.findByText(TITLE);
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Sm');
    await view.findByRole('button', { name: 'Not now' });
    await net(ON);
    expect(view.queryByRole('button', { name: 'Not now' })).not.toBeNull();
  });
  it('a first try sent without a connection still runs: Not now still works', async () => {
    await signedIn(CLIENT);
    phone.__setState(OFF);
    saves = [new Promise(() => undefined)];
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByRole('button', { name: 'Not now' });
    await net(ON);
    expect(view.queryByRole('button', { name: 'Not now' })).not.toBeNull();
  });
  it.each<[string, CurrentUser]>([['client', CLIENT], ['coach', COACH]])('a %s: off, then on and off again at each moment, Not now stays and then opens the app', async (_who, user) => {
    await signedIn(user);
    saves = ['no answer', new Promise(() => undefined)];
    const view = await open();
    await view.findByText(TITLE);
    const flip = async () => {
      for (const s of [OFF, ON, OFF, ON]) {
        await net(s);
        expect(view.getByRole('button', { name: 'Not now' })).toBeEnabled();
      }
    };
    await flip(); // nothing typed
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
    await flip(); // typed
    await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
    await fireEvent.press(await view.findByRole('button', { name: 'Try again' }));
    await flip(); // the second try runs
    await fireEvent.press(view.getByRole('button', { name: 'Not now' }));
    await view.findByTestId(user === CLIENT ? 'nav-client' : 'nav-coach');
  });
});

describe('NAME-ASK-3-M: the deletion of the account is scheduled from the question, then Go back while the start is slow', () => {
  async function backFromDeletion() {
    await signedIn({ ...CLIENT, profile: { onboardingCompleted: true } } as CurrentUser);
    const view = await open();
    await view.findByText(TITLE);
    server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'confirmed' } });
    await choose(view, 'Delete my account');
    await waitFor(() => expect(routes()).toContain('GET /me/delete-account/status'));
    await settle();
    let me: (r: Answer) => void = () => undefined;
    server['GET /auth/me'] = () => new Promise((resolve) => { me = resolve; });
    await fireEvent.press(view.getByLabelText('Go back'));
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    await settle();
    return { view, start: () => act(async () => me({ status: 200, data: { ...person, profile: {} } })) };
  }
  it('the question is not asked again meanwhile', async () => {
    const { view } = await backFromDeletion();
    const asked = !!view.queryByText(TITLE) && !view.queryByRole('button', { name: 'Continue', busy: true });
    expect(asked).toBe(false);
  });
  it('an account page opened meanwhile does not replace the age step', async () => {
    const { view, start } = await backFromDeletion();
    const link = view.queryByRole('button', { name: 'Account and support', disabled: false });
    if (link) await choose(view, 'Download my data');
    await start();
    await waitFor(() => expect(mockStates.at(-1)).toBe('age_check'));
    await settle();
    expect({ page: route(), back: nav().canGoBack() }).toEqual({ page: 'AgeCheck', back: false });
  });
});

/** Nothing on the question can be pressed or typed in: it waits for the start. */
function expectBusy(view: View) {
  expect(view.getByLabelText('Full name').props.editable).toBe(false);
  expect(view.getByRole('button', { name: 'Continue' })).toBeBusy();
  expect(view.getByRole('button', { name: 'Account and support' })).toBeDisabled();
}

describe('NAME-ASK-3-M: the page has gone on and waits for the start', () => {
  const NEW = { ...CLIENT, profile: {} } as CurrentUser;
  const NO_DATE = { ...CLIENT, profile: { onboardingCompleted: true } } as CurrentUser;

  it.each<[string, CurrentUser, string, () => Promise<unknown>]>([
    ['a client, the app', NO_DATE, 'GET /auth/me', async () => ({ ...person, profile: DONE })],
    ['a client, the age step', NO_DATE, 'GET /auth/me', async () => person],
    ['a coach, the app', COACH, 'GET /coach/onboarding', async () => ({ is_complete: true })],
    ['a coach, the setup questions', COACH, 'GET /coach/onboarding', async () => ({ is_complete: false })],
    ['a client, the sign-in page', NO_DATE, 'GET /auth/me', async () => { delete mockSecure['supabase_token']; authEvents.emit('logout'); return person; }],
  ])('a deletion scheduled here, %s next: busy until the start answers, and Not now is off too', async (what, user, slow, answer) => {
    await signedIn(user);
    phone.__setState(OFF);
    const view = await open();
    await view.findByText(TITLE);
    await view.findByRole('button', { name: 'Not now' });
    server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'confirmed' } });
    await choose(view, 'Delete my account');
    await waitFor(() => expect(routes()).toContain('GET /me/delete-account/status'));
    await settle();
    let reply: (r: Answer) => void = () => undefined;
    server[slow] = () => new Promise((resolve) => { reply = resolve; });
    sent = [];
    await fireEvent.press(view.getByLabelText('Go back'));
    await waitFor(() => expect(routes()).toContain(slow));
    await settle();
    expectBusy(view);
    expect(view.getByRole('button', { name: 'Not now' })).toBeDisabled();
    await act(async () => { const data = await answer(); reply({ status: 200, data }); });
    if (what.endsWith('age step')) await view.findByText(DOB);
    else if (what.endsWith('sign-in page')) await view.findByTestId('nav-auth');
    else if (what.endsWith('setup questions')) await waitFor(() => expect(mockStates.at(-1)).toBe('coach_wizard'));
    else await view.findByTestId(user === COACH ? 'nav-coach' : 'nav-client');
    expect(view.queryByText(TITLE)).toBeNull();
    expect(sent.filter((s) => s.route === slow)).toHaveLength(1);
  });

  it('Not now, then a slow start: busy until it answers', async () => {
    await signedIn(NO_DATE);
    phone.__setState(OFF);
    server['GET /auth/me'] = () => new Promise(() => undefined);
    const view = await open();
    await view.findByText(TITLE);
    await fireEvent.press(await view.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    expectBusy(view);
  });

  it.each([['Download my data', 'DataExport'], ['Delete my account', 'DeleteAccount']])('%s is open when the start ends in the age step: it stays, and Go back finds that step', async (row, page) => {
    await signedIn(NO_DATE);
    const view = await open();
    await view.findByText(TITLE);
    server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'confirmed' } });
    await choose(view, row);
    await waitFor(() => expect(route()).toBe(page));
    await settle();
    await act(async () => { noteDeletionState('confirmed'); authEvents.emit(); });
    await waitFor(() => expect(mockStates.at(-1)).toBe('age_check'));
    await settle();
    expect(route()).toBe(page);
    await fireEvent.press(view.getByLabelText('Go back'));
    await view.findByText(DOB);
    expect({ page: route(), back: nav().canGoBack() }).toEqual({ page: 'AgeCheck', back: false });
  });

  it('a deletion scheduled while the name saves behind the page: Go back starts nothing twice', async () => {
    await signedIn(NO_DATE);
    const view = await open();
    await view.findByText(TITLE);
    let me: (r: Answer) => void = () => undefined;
    server['GET /auth/me'] = () => new Promise((resolve) => { me = resolve; });
    server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'confirmed' } });
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
    sent = [];
    await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
    await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    const [{ options }, pick] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
    await act(async () => pick(options.indexOf('Delete my account')));
    await waitFor(() => expect(routes()).toContain('GET /me/delete-account/status'));
    await settle();
    await fireEvent.press(view.getByLabelText('Go back'));
    await settle();
    expect(routes().filter((r) => r === 'GET /auth/me')).toHaveLength(1);
    await act(async () => me({ status: 200, data: { ...person, profile: {} } }));
    await view.findByText(DOB);
  });

  it('the age step opened the plain way: one page under Download my data, however often it is opened', async () => {
    await signedIn({ ...NO_DATE, name: 'Jo Smith' });
    const view = await open();
    await view.findByText(DOB);
    const pages = () => nav().getRootState().routes.map((r) => r.name);
    expect(pages()).toEqual(['AgeCheck']);
    for (let i = 0; i < 3; i += 1) {
      await choose(view, 'Download my data');
      await waitFor(() => expect(pages()).toEqual(['AgeCheck', 'DataExport']));
      await fireEvent.press(view.getByLabelText('Go back'));
      await waitFor(() => expect(pages()).toEqual(['AgeCheck']));
    }
  });

  it.each<[string, CurrentUser, string]>([
    ['the client app', CLIENT, 'nav-client'],
    ['the coach app', COACH, 'nav-coach'],
    ['the setup questions', NEW, 'nav-setup'],
    ['the sign-in page', CLIENT, 'nav-auth'],
  ])('Download my data is open when the start ends in %s: that opens in its place, never a page with no way on', async (_where, user, end) => {
    await signedIn(user);
    const view = await open();
    await view.findByText(TITLE);
    await choose(view, 'Download my data');
    await view.findByTestId('data-export-screen');
    if (end === 'nav-auth') delete mockSecure['supabase_token'];
    await act(async () => { noteDeletionState('confirmed'); authEvents.emit(); });
    await view.findByTestId(end);
    expect(view.queryByTestId('data-export-screen')).toBeNull();
    expect(nav().canGoBack()).toBe(false);
  });
});

const TODAY = 'Answers that have not reached the server yet are removed from this phone. You can sign in again at any time.';
const AGE = { ...CLIENT, name: 'Jo Smith', profile: { onboardingCompleted: true } } as CurrentUser;
const PLACES: Array<[string, CurrentUser, string]> = [
  ['a client on the name question', CLIENT, TITLE],
  ['a coach on the name question', COACH, TITLE],
  ['a client on the age step', AGE, DOB],
];

describe.each(PLACES)('NAME-ASK-3-M: %s', (_who, user, question) => {
  async function box() {
    await signedIn(user);
    const view = await open();
    await view.findByText(question);
    sent = [];
    await choose(view, 'Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1), { timeout: 2000 });
    const [title, body, buttons] = alert.mock.calls[0] as [string, string, AlertButton[]];
    expect(title).toBe('Sign out?');
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Sign out']);
    return { view, body, buttons };
  }
  afterEach(() => {
    jest.mocked(countQueuedWorkouts).mockImplementation(async () => 0);
    jest.mocked(getQueueLength).mockImplementation(async () => 0);
  });

  it('the sign-out box names the workouts and foods that go, without sending or waiting for anything; Sign out still signs out', async () => {
    jest.mocked(countQueuedWorkouts).mockImplementation(async (id) => (id === user.id ? 2 : 0));
    jest.mocked(getQueueLength).mockImplementation(async () => 1);
    jest.mocked(pushQueuedWorkouts).mockClear();
    const { view, body, buttons } = await box();
    expect(body).toBe('2 workouts and 1 food have not synced yet and will be removed from this phone.');
    expect(sent).toEqual([]);
    expect(pushQueuedWorkouts).not.toHaveBeenCalled();
    expect(flush).not.toHaveBeenCalled();
    await act(async () => buttons[1].onPress?.());
    await view.findByTestId('nav-auth');
  });

  it.each<[string, () => void]>([
    ['nothing waits', () => undefined],
    ['the read of what waits fails', () => { jest.mocked(getQueueLength).mockImplementation(async () => { throw new Error('disk'); }); }],
    ['the read of what waits never answers', () => { jest.mocked(getQueueLength).mockImplementation(() => new Promise(() => undefined)); }],
  ])('%s: the box opens with the words of today', async (_case, arrange) => {
    arrange();
    expect((await box()).body).toBe(TODAY);
  });

  it.each<[string, () => Promise<number>]>([
    ['fails', async () => { throw new Error('disk'); }],
    ['never answers', () => new Promise(() => undefined)],
  ])('SIGNOUT-LIMIT-M 2, 3: the count of the finished workouts %s: the box says that they could not be checked', async (_case, count) => {
    jest.mocked(countQueuedWorkouts).mockImplementation(count);
    expect((await box()).body).toBe('Finished workouts could not be checked. Any that have not synced will be removed from this phone.');
  });

  /** The phone is being read for the box until the case answers with the workouts that wait. */
  function readSlowly() {
    let answer: (n: number) => void = () => undefined;
    jest.mocked(countQueuedWorkouts).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    return async (n: number) => { await act(async () => answer(n)); await settle(); };
  }

  it('AGE-RECORD-M: Sign out chosen twice while the phone is being read opens one box; after Cancel it opens again', async () => {
    await signedIn(user);
    const view = await open();
    await view.findByText(question);
    const answer = readSlowly();
    await choose(view, 'Sign out');
    await choose(view, 'Sign out');
    await answer(2);
    expect(alert.mock.calls.map((c) => c[1])).toEqual(['2 workouts have not synced yet and will be removed from this phone.']);
    await choose(view, 'Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(2));
  });

  it('AGE-RECORD-M: after a read that failed Sign out opens the box again', async () => {
    jest.mocked(getQueueLength).mockImplementation(async () => { throw new Error('disk'); });
    const { view } = await box();
    await choose(view, 'Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(2));
  });

  it('AGE-RECORD-M: the page has gone before the phone is read: no box opens over the next page', async () => {
    await signedIn(user);
    phone.__setState(OFF);
    server['PUT /profile'] = () => ({ status: 200 });
    const view = await open();
    await view.findByText(question);
    const answer = readSlowly();
    await choose(view, 'Sign out');
    if (question === TITLE) {
      await fireEvent.press(await view.findByRole('button', { name: 'Not now' }));
    } else {
      for (const [wheel, row] of [['month', 0], ['day', 0], ['year', 60]] as const) {
        await turnWheel(fireEvent, view.getByTestId(`wheel-dob-${wheel}-scroll`, { includeHiddenElements: true }), row * 44);
      }
      await fireEvent.press(view.getByTestId('consult-continue'));
    }
    await view.findByTestId(user === COACH ? 'nav-coach' : 'nav-client');
    await answer(2);
    expect(alert).not.toHaveBeenCalled();
  });

  it('the support mail has the title of its page', async () => {
    await signedIn(user);
    const view = await open();
    await view.findByText(question);
    await choose(view, 'Contact support');
    const [[url]] = jest.mocked(Linking.openURL).mock.calls;
    expect(new URL(url).searchParams.get('subject')).toBe(question === TITLE ? 'Help with my account' : 'Help with my consultation');
  });
});
