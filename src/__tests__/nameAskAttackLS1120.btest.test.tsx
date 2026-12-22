/** LS seat, round 1, growth-project-mobile#1120: the attack cases. The real start, container, age step and account screens. */
const mockUrl = new Set<(e: { url: string }) => void>();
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
    addEventListener: (_: string, fn: (e: { url: string }) => void) => {
      mockUrl.add(fn);
      return { remove: () => mockUrl.delete(fn) };
    },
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
jest.mock('../navigation/ConsultationOnboardingNavigator', () => mockNavPage('nav-setup'));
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
import { ActionSheetIOS, Alert, Keyboard, Linking, ScrollView } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import { featureFlags } from '../config/featureFlags';
import RootNavigator from '../navigation/RootNavigator';
import NameAskScreen from '../screens/auth/NameAskScreen';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { noteDeletionState } from '../services/deletionSchedule';
import { syncCrispIdentity } from '../services/support/crisp.service';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { draftKey } from '../lib/coachConsultation/draft';
import { packagePromptDueAtStart } from '../lib/packagePromptGate';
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
/** The phone's own word on the connection, as NetInfo gives it to the app. */
const phone = NetInfo as unknown as { __setState: (next: object) => void; __reset: () => void };
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser;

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


const AGE_REFUSED: Answer = { status: 403, data: { code: 'AGE_CONFIRMATION_REQUIRED' } };
const OFF = { isConnected: false, isInternetReachable: false };
const ON = { isConnected: true, isInternetReachable: true };
const net = (s: object) => act(async () => phone.__setState(s));
const openLink = (url: string) => act(async () => { [...mockUrl].forEach((fn) => fn({ url })); await new Promise((r) => setTimeout(r, 50)); });
const nav = () => (globalThis as unknown as { navRef: Ref }).navRef;
const route = () => nav().getCurrentRoute()?.name;
let sheet: jest.SpyInstance;
let alert: jest.SpyInstance;
beforeEach(() => {
  mockUrl.clear();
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

describe('LS C1: the connection comes back while Not now is wanted', () => {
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
});

it('LS C2: the connection goes while the name is being typed: the page scrolls the field over the keyboard again', async () => {
  const on: Record<string, Array<(e: unknown) => void>> = {};
  const listen = jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: (e: unknown) => void) => {
    (on[event] ??= []).push(fn);
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  await signedIn(CLIENT);
  const view = await render(<NameAskScreen onDone={jest.fn()} />);
  const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
  await act(async () => on.keyboardDidShow.forEach((fn) => fn({ endCoordinates: { screenY: 430, height: 310 } })));
  expect(toEnd).toHaveBeenCalledTimes(1);
  await view.rerender(<NameAskScreen onDone={jest.fn()} offline />);
  const calls = toEnd.mock.calls.length;
  toEnd.mockRestore();
  listen.mockRestore();
  expect(calls).toBeGreaterThan(1);
});

describe('LS C3: the deletion of the account is scheduled from the question, then Go back while the start is slow', () => {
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

describe('control cases', () => {
  it('twenty flips in a row with text typed: one page, the text stays, and ten taps on Not now start the app once', async () => {
    await signedIn(CLIENT);
    const view = await open();
    await view.findByText(TITLE);
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Sm');
    for (let i = 0; i < 20; i += 1) await net(i % 2 ? ON : OFF);
    await net(OFF);
    expect(view.getByLabelText('Full name').props.value).toBe('Jo Sm');
    const later = view.getByRole('button', { name: 'Not now' });
    await act(async () => { for (let i = 0; i < 10; i += 1) fireEvent.press(later); });
    await view.findByTestId('nav-client');
    await settle();
    expect(saved()).toEqual([]);
    expect(routes()).toEqual(CLIENT_START);
    expect(mockStates).toEqual(['loading', 'name_ask', 'student']);
  });

  it('flips while the data page is open over the question: the data page stays, and Back finds the text', async () => {
    await signedIn(CLIENT);
    const view = await open();
    await view.findByText(TITLE);
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Sm');
    await choose(view, 'Download my data');
    await view.findByTestId('data-export-screen');
    for (let i = 0; i < 6; i += 1) await net(i % 2 ? ON : OFF);
    await act(async () => authEvents.emit());
    await settle();
    expect(route()).toBe('DataExport');
    await fireEvent.press(view.getByLabelText('Go back'));
    expect(view.getByLabelText('Full name').props.value).toBe('Jo Sm');
  });

  it.each([['reset', 'tgp://reset-password#access_token=a&refresh_token=b'], ['accept', 'tgp://invite/accept/tok-123']])(
    'the %s link on the account pages of the question signs out and lands on the sign-in side', async (kind, url) => {
      await signedIn(CLIENT);
      const view = await open();
      await view.findByText(TITLE);
      await choose(view, 'Delete my account');
      await waitFor(() => expect(route()).toBe('DeleteAccount'));
      await openLink(url);
      await view.findByTestId('nav-auth');
      await settle();
      expect(mockSecure['supabase_token']).toBeUndefined();
      if (kind === 'accept') expect(route()).toBe('AcceptInvite');
      else expect(Linking.openURL).toHaveBeenCalledWith(url);
      expect(saved()).toEqual([]);
    });

  it('killed at each step: page open, typed, save on its way (the server has it), Not now', async () => {
    await signedIn(CLIENT);
    let view = await open();
    await view.findByText(TITLE);
    await view.unmount();
    view = await open();
    await view.findByText(TITLE);
    expect(view.getByLabelText('Full name').props.value).toBe('');
    // the server saves, the answer never arrives, the app is killed
    server['PATCH /users/me/name'] = (body) => { person = { ...person, name: (body as { name: string }).name }; return new Promise(() => undefined); };
    await send(view, 'Jo Smith');
    await waitFor(() => expect(saved()).toHaveLength(1));
    await view.unmount();
    server['PATCH /users/me/name'] = (body) => ((body as { name: string }).name === person.name
      ? { status: 200, data: person } : { status: 409, data: { code: 'name_already_set' } });
    view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smyth');
    await opensWith(view, 'nav-client', 'Jo Smith');
    await view.unmount();
    mockStates.length = 0;
    view = await open();
    await view.findByTestId('nav-client');
    expect(mockStates).toEqual(['loading', 'student']);
  });

  it('first person: try runs, Not now, signs out; the late answer never names the second person, who is asked with an empty page', async () => {
    await signedIn(CLIENT);
    let answer: (r: Answer) => void = () => undefined;
    saves = [new Promise((resolve) => { answer = resolve; })];
    phone.__setState(OFF);
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await waitFor(() => expect(saved()).toHaveLength(1));
    await fireEvent.press(await view.findByRole('button', { name: 'Not now' }));
    await view.findByTestId('nav-client');
    await act(async () => { await signOut('client-A'); });
    await view.findByTestId('nav-auth');
    await signedIn({ ...CLIENT, id: 'client-B', email: 'ben@example.com' });
    await act(async () => authEvents.emit());
    await view.findByText(TITLE);
    await act(async () => answer({ status: 200, data: { ...CLIENT, name: 'Jo Smith' } }));
    await settle();
    expect(await onPhone()).toEqual(expect.objectContaining({ id: 'client-B', name: '' }));
    expect(view.getByLabelText('Full name').props.value).toBe('');
    expect(view.getByText(TITLE)).toBeTruthy();
  });

  it('the refused date, whole chain: name saved, the real age step, a new date, the app; the name asked once', async () => {
    await signedIn(CLIENT);
    let refused = true;
    server['GET /v1/clients/me/entitlement'] = () => (refused ? AGE_REFUSED : { status: 200, data: {} });
    jest.mocked(packagePromptDueAtStart).mockImplementationOnce(async () => { await api.get('/v1/clients/me/entitlement'); return false; });
    server['GET /me/first-win/status'] = () => (refused ? AGE_REFUSED : { status: 200, data: { completed: true } });
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await view.findByText('When were you born?');
    expect(route()).toBe('AgeCheck');
    refused = false;
    await waitFor(async () => expect((await onPhone()).profile).toEqual(expect.objectContaining({ date_of_birth: null })));
    await act(async () => { await setUserCache({ ...(await onPhone()), profile: DONE } as CurrentUser); authEvents.emit(); });
    await opensWith(view, 'nav-client', 'Jo Smith');
    expect(mockStates).toEqual(['loading', 'name_ask', 'age_check', 'student']);
  });

  it.each<[string, Partial<Record<string, unknown>>]>([
    ['true', { name: true }], ['a list', { name: ['Jo'] }], ['zero', { name: 0 }], ['null and a number as address', { name: null, email: 7 }],
    ['no address', { name: '', email: undefined }],
  ])('a damaged record (%s): asked, and the name given is kept', async (_w, bad) => {
    await signedIn({ ...CLIENT, ...bad } as unknown as CurrentUser);
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await opensWith(view, 'nav-client', 'Jo Smith');
  });

  it.each<[string, unknown]>([['null', null], ['a list', []], ['a number as id', { id: 7, name: 'Jo Smith' }], ['the record in a wrapper', { user: { ...CLIENT, name: 'Jo Smith' } }]])(
    'a 200 with %s: the notice, no name kept, Try again works', async (_w, data) => {
      await signedIn(CLIENT);
      saves = [{ status: 200, data }];
      const view = await open();
      await view.findByText(TITLE);
      await send(view, 'Jo Smith');
      await view.findByText(NOT_SAVED);
      expect((await onPhone()).name).toBe('');
      await fireEvent.press(view.getByRole('button', { name: 'Try again' }));
      await opensWith(view, 'nav-client', 'Jo Smith');
    });

  it('a client saves, signs out, comes back as a coach past setup: setup is read, the coach app opens', async () => {
    await signedIn(CLIENT);
    const view = await open();
    await view.findByText(TITLE);
    await send(view, 'Jo Smith');
    await opensWith(view, 'nav-client', 'Jo Smith');
    await act(async () => { await signOut('client-A'); });
    await view.findByTestId('nav-auth');
    sent = [];
    await signedIn({ ...CLIENT, role: 'coach', name: '' }, { name: 'Jo Smith' });
    await act(async () => authEvents.emit());
    await view.findByTestId('nav-coach');
    expect(routes()).toContain('GET /coach/onboarding');
  });

});
