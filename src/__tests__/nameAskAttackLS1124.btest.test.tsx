/** LS seat, round 1, growth-project-mobile#1124: the attack cases. The real start, container, age step, setup stack and account screens. */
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
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { countQueuedWorkouts } from '../offline/sync/sync-engine';
import { noteDeletionState } from '../services/deletionSchedule';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { packagePromptDueAtStart } from '../lib/packagePromptGate';
import { setUserCache } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

const TITLE = 'What is your name?';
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


const DOB = 'When were you born?';
const NO_DATE = { ...CLIENT, profile: { onboardingCompleted: true } } as CurrentUser;
const iso = (yearsAgo: number, days = 0) => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear() - yearsAgo, n.getUTCMonth(), n.getUTCDate() + days)).toISOString().slice(0, 10);
};
const LATER = () => ({ name: 'Not now' });

describe('1. which page opens first, and never the app before the age step', () => {
  type Row = [string, Partial<CurrentUser>, Partial<CurrentUser>, 'age' | 'app' | 'setup'];
  const named = { name: 'Jo Smith' };
  const p = (profile: object) => ({ profile } as Partial<CurrentUser>);
  const rows: Row[] = [
    ['no birth date anywhere', p({ onboardingCompleted: true }), {}, 'age'],
    ['no birth date here, 16+ on the server', p({ onboardingCompleted: true }), p({ onboardingCompleted: true, date_of_birth: '1990-01-01' }), 'app'],
    ['under 16 here and there', p({ onboardingCompleted: true, date_of_birth: iso(15) }), {}, 'age'],
    ['16 tomorrow', p({ onboardingCompleted: true, date_of_birth: iso(16, 1) }), {}, 'age'],
    ['exactly 16 today', p({ onboardingCompleted: true, date_of_birth: iso(16) }), {}, 'app'],
    ['over 16', p(DONE), {}, 'app'],
    ['two dates here that differ, one under 16', p({ onboardingCompleted: true, date_of_birth: '1990-01-01', dob: iso(12) }), p({ onboardingCompleted: true }), 'age'],
    ['setup unfinished', p({}), {}, 'setup'],
  ];
  for (const nameless of [true, false]) {
    it.each(rows)(`${nameless ? 'no name' : 'a name'}, %s`, async (_w, cached, onServer, end) => {
      await signedIn({ ...CLIENT, ...cached, ...(nameless ? {} : named) } as CurrentUser, onServer);
      const view = await open();
      const first = ['loading'];
      if (nameless) {
        await view.findByText(TITLE);
        first.push('name_ask');
        await send(view, 'Jo Smith');
      }
      if (end === 'age') await view.findByText(DOB);
      else await view.findByTestId(end === 'app' ? 'nav-client' : 'nav-setup');
      expect(mockStates).toEqual([...first, end === 'age' ? 'age_check' : end === 'app' ? 'student' : 'onboarding']);
      expect(nav().canGoBack()).toBe(false);
    });
  }
  it.each<[string, () => Reply]>([['fails', () => 'no answer'], ['500', () => ({ status: 500 })], ['somebody else, no profile', () => ({ status: 200, data: { id: 'x' } })], ['a web page', () => ({ status: 200, data: '<html>' })]])(
    'no birth date on the phone and GET /auth/me %s: the age step, for each way off the question', async (_w, reply) => {
      for (const way of ['save', 'later'] as const) {
        noteDeletionState(null);
        mockStates.length = 0;
        await signedIn(NO_DATE);
        server['GET /auth/me'] = reply;
        phone.__setState(OFF);
        const view = await open();
        await view.findByText(TITLE);
        if (way === 'save') await send(view, 'Jo Smith');
        else await fireEvent.press(await view.findByRole('button', LATER()));
        await view.findByText(DOB);
        expect(mockStates).toEqual(['loading', 'name_ask', 'age_check']);
        await view.unmount();
      }
    });
  it('a second person on the same phone, after the first one left the question: own question, own age step, nothing kept', async () => {
    await signedIn(CLIENT);
    phone.__setState(OFF);
    const view = await open();
    await view.findByText(TITLE);
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Sm');
    await choose(view, 'Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await act(async () => (alert.mock.calls[0][2] as { onPress?: () => void }[])[1].onPress?.());
    await view.findByTestId('nav-auth');
    mockStates.length = 0;
    await signedIn({ ...NO_DATE, id: 'client-B', email: 'ben@example.com' } as CurrentUser);
    await net(ON);
    await act(async () => authEvents.emit());
    await view.findByText(TITLE);
    expect(view.getByLabelText('Full name').props.value).toBe('');
    expect(view.getByLabelText('Full name').props.editable).toBe(true);
    expect(view.queryByRole('button', LATER())).toBeNull();
    await send(view, 'Ben Ray');
    await view.findByText(DOB);
    expect(saved().map((s) => [s.token, (s.body as { name: string }).name])).toEqual([['Bearer jwt-client-B', 'Ben Ray']]);
    expect(mockStates).not.toContain('student');
  });
  it('the deletion is scheduled and the app is killed: the next open asks the name, then the age', async () => {
    await signedIn(NO_DATE);
    noteDeletionState('confirmed');
    let view = await open();
    await view.findByText(DOB); // this session knows of the deletion: no name question, the age step stays
    expect(mockStates).toEqual(['loading', 'age_check']);
    await view.unmount();
    noteDeletionState(null);
    mockStates.length = 0;
    view = await open();
    await view.findByText(TITLE);
    expect(mockStates).toEqual(['loading', 'name_ask']);
  });
});

/** Everything on the question, pressed ten times each, as fast as it goes. */
async function pressEverything(view: View) {
  const field = view.getByLabelText('Full name');
  for (let i = 0; i < 10; i += 1) {
    await fireEvent.changeText(field, `Other ${i}`);
    await fireEvent(field, 'submitEditing');
    for (const b of view.queryAllByRole('button')) await fireEvent.press(b);
  }
}

describe('2. the busy page', () => {
  it.each<[string, CurrentUser, string]>([['client', NO_DATE, 'GET /auth/me'], ['coach', COACH, 'GET /coach/onboarding']])(
    'a %s: from each way out everything ten times does nothing, and the start runs once', async (_w, user, slow) => {
      for (const way of ['save', 'later', 'deletion'] as const) {
        noteDeletionState(null);
        await signedIn(user);
        phone.__setState(OFF);
        const view = await open();
        await view.findByText(TITLE);
        await view.findByRole('button', LATER());
        if (way === 'deletion') {
          server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'confirmed' } });
          await choose(view, 'Delete my account');
          await waitFor(() => expect(routes()).toContain('GET /me/delete-account/status'));
          await settle();
        }
        const before = server[slow];
        let reply: (r: Answer) => void = () => undefined;
        server[slow] = () => new Promise((resolve) => { reply = resolve; });
        sent = [];
        sheet.mockClear();
        if (way === 'save') await send(view, 'Jo Smith');
        else if (way === 'later') await fireEvent.press(view.getByRole('button', LATER()));
        else await fireEvent.press(view.getByLabelText('Go back'));
        await waitFor(() => expect(routes()).toContain(slow));
        await settle();
        await pressEverything(view);
        await net(ON);
        await pressEverything(view);
        await net(OFF);
        await settle();
        expect(sheet).not.toHaveBeenCalled();
        expect(saved().map((s) => (s.body as { name: string }).name)).toEqual(way === 'save' ? ['Jo Smith'] : []);
        expect(routes().filter((r) => r === slow)).toHaveLength(1);
        expect(route()).toBe('NameAsk');
        const answer = user === COACH ? { is_complete: true } : { ...person, profile: DONE };
        await act(async () => reply({ status: 200, data: answer }));
        await view.findByTestId(user === COACH ? 'nav-coach' : 'nav-client');
        server[slow] = before;
        await view.unmount();
      }
    }, 30000);

  /** The link and Continue touched together: the menu is open while the name saves and the start goes on. */
  describe.each(['Download my data', 'Delete my account'])('the menu was open first, then the page went on; then %s', (row) => {
    const pick = async (label: string) => {
      const [{ options }, go] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
      await act(async () => go(options.indexOf(label)));
    };
    it.each<[string, CurrentUser, string, () => unknown, string]>([
      ['the app', NO_DATE, 'GET /auth/me', () => ({ ...person, profile: DONE }), 'nav-client'],
      ['the age step', NO_DATE, 'GET /auth/me', () => ({ ...person, profile: {} }), 'age'],
      ['the coach app', COACH, 'GET /coach/onboarding', () => ({ is_complete: true }), 'nav-coach'],
    ])('while the start runs: the page has a Go back at once, and %s after', async (_w, user, slow, answer, end) => {
      await signedIn(user);
      const view = await open();
      await view.findByText(TITLE);
      let reply: (r: Answer) => void = () => undefined;
      const wait = () => { server[slow] = () => new Promise((resolve) => { reply = resolve; }); };
      wait();
      await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
      sent = [];
      await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
      await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
      await waitFor(() => expect(routes()).toContain(slow));
      await settle();
      await pick(row);
      const page = row === 'Download my data' ? 'DataExport' : 'DeleteAccount';
      await waitFor(() => expect(route()).toBe(page));
      await fireEvent.press(view.getByLabelText('Go back'));
      expect(route()).toBe('NameAsk');
      expect(view.getByRole('button', { name: 'Continue' })).toBeBusy();
      expect(routes().filter((r) => r === slow)).toHaveLength(1);
      await act(async () => reply({ status: 200, data: answer() }));
      if (end === 'age') await view.findByText(DOB);
      else await view.findByTestId(end);
      expect(nav().canGoBack()).toBe(false);
    });
    it('left open until the start ends in the age step: it stays, Go back finds the step', async () => {
      await signedIn(NO_DATE);
      const view = await open();
      await view.findByText(TITLE);
      let reply: (r: Answer) => void = () => undefined;
      server['GET /auth/me'] = () => new Promise((resolve) => { reply = resolve; });
      await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
      sent = [];
      await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
      await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
      await waitFor(() => expect(routes()).toContain('GET /auth/me'));
      await pick(row);
      const page = row === 'Download my data' ? 'DataExport' : 'DeleteAccount';
      await waitFor(() => expect(route()).toBe(page));
      await act(async () => reply({ status: 200, data: { ...person, profile: {} } }));
      await waitFor(() => expect(mockStates.at(-1)).toBe('age_check'));
      await settle();
      expect(route()).toBe(page);
      await fireEvent.press(view.getByLabelText('Go back'));
      await view.findByText(DOB);
      expect(route()).toBe('AgeCheck');
      // and the step's own way out still works from there, with its own way back
      await choose(view, row);
      await waitFor(() => expect(route()).toBe(page));
      await fireEvent.press(view.getByLabelText('Go back'));
      await waitFor(() => expect(route()).toBe('AgeCheck'));
      expect(mockStates).not.toContain('student');
    });
    it('picked only after the age step or the app has opened: no crash, never a page with no way on', async () => {
      for (const profile of [{}, DONE]) {
        noteDeletionState(null);
        mockStates.length = 0;
        await signedIn(NO_DATE);
        person = { ...person, profile } as CurrentUser;
        const view = await open();
        await view.findByText(TITLE);
        await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
        await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
        await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
        if (profile === DONE) await view.findByTestId('nav-client');
        else await view.findByText(DOB);
        await pick(row);
        await settle();
        const at = route();
        if (profile === DONE) expect(view.queryByTestId('nav-client')).not.toBeNull();
        else if (at !== 'AgeCheck') {
          await fireEvent.press(view.getByLabelText('Go back'));
          await view.findByText(DOB);
        }
        await view.unmount();
      }
    });
  });
});

describe('3. two fast taps on two different buttons', () => {
  const both = async (view: View, a: string, b: string) => {
    const [x, y] = [view.getByRole('button', { name: a }), view.getByRole('button', { name: b })];
    await act(async () => { fireEvent.press(x); fireEvent.press(y); });
  };
  it.each([['Not now', 'Continue'], ['Continue', 'Not now']])('%s then %s with a half typed name: one start, one name at most', async (a, b) => {
    await signedIn(CLIENT);
    phone.__setState(OFF);
    const view = await open();
    await view.findByText(TITLE);
    await view.findByRole('button', LATER());
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Sm');
    await both(view, a, b);
    await view.findByTestId('nav-client');
    await settle();
    expect(saved().length).toBe(a === 'Continue' ? 1 : 0);
    expect(routes().filter((r) => r === 'GET /me/first-win/status').length).toBeLessThanOrEqual(1);
    expect(mockStates).toEqual(['loading', 'name_ask', 'student']);
  });
  it.each([['Account and support', 'Not now'], ['Not now', 'Account and support']])('%s then %s: the app opens, the menu leads nowhere bad', async (a, b) => {
    await signedIn(CLIENT);
    phone.__setState(OFF);
    const view = await open();
    await view.findByText(TITLE);
    await view.findByRole('button', LATER());
    await both(view, a, b);
    await view.findByTestId('nav-client');
    for (const [{ options }, go] of sheet.mock.calls as [{ options: string[] }, (i: number) => void][]) await act(async () => go(options.indexOf('Download my data')));
    await settle();
    expect(view.queryByTestId('nav-client')).not.toBeNull();
  });
});

describe('4. the sign-out box', () => {
  const words = () => alert.mock.calls.map((c) => c[1] as string);
  afterEach(() => { jest.mocked(countQueuedWorkouts).mockImplementation(async () => 0); });
  it('Sign out chosen twice while the read on the phone is slow: one box', async () => {
    await signedIn(CLIENT);
    jest.mocked(countQueuedWorkouts).mockImplementation(() => new Promise((resolve) => { setTimeout(() => resolve(2), 300); }));
    const view = await open();
    await view.findByText(TITLE);
    await choose(view, 'Sign out');
    await choose(view, 'Sign out');
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); });
    expect(words()).toHaveLength(1);
  });
  it('Sign out chosen, the read slow, then Not now: no Sign out box over the app', async () => {
    await signedIn(CLIENT);
    phone.__setState(OFF);
    jest.mocked(countQueuedWorkouts).mockImplementation(() => new Promise((resolve) => { setTimeout(() => resolve(2), 600); }));
    const view = await open();
    await view.findByText(TITLE);
    await choose(view, 'Sign out');
    await fireEvent.press(await view.findByRole('button', LATER()));
    await view.findByTestId('nav-client');
    await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
    expect(words()).toHaveLength(0);
  });
  it('nothing waits: the words of today; signed out by another way while the box is open', async () => {
    await signedIn(CLIENT);
    const view = await open();
    await view.findByText(TITLE);
    await choose(view, 'Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(words()[0]).toMatch(/^Answers that have not reached/);
    await act(async () => { await signOut('client-A'); });
    await view.findByTestId('nav-auth');
  });
});

describe('5. more ways across the seam', () => {
  const pick = async (label: string) => {
    const [{ options }, go] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
    await act(async () => go(options.indexOf(label)));
  };
  /** The menu is open, the name saves, the start hangs on GET /auth/me. */
  async function busyWithMenu() {
    await signedIn(NO_DATE);
    const view = await open();
    await view.findByText(TITLE);
    let reply: (r: Answer) => void = () => undefined;
    server['GET /auth/me'] = () => new Promise((resolve) => { reply = resolve; });
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
    sent = [];
    await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
    await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    return { view, answer: (data: unknown) => act(async () => reply({ status: 200, data })) };
  }
  it('Sign out from the menu while the start runs: signed out, and the late answer opens nothing', async () => {
    const { view, answer } = await busyWithMenu();
    await pick('Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await act(async () => (alert.mock.calls[0][2] as { onPress?: () => void }[])[1].onPress?.());
    await view.findByTestId('nav-auth');
    await answer({ ...person, profile: DONE });
    await settle();
    expect(mockStates.at(-1)).toBe('unauthenticated');
    expect(mockSecure['supabase_token']).toBeUndefined();
  });
  it('the age step opened the plain way has one page under Download my data, however often it is opened', async () => {
    await signedIn({ ...NO_DATE, name: 'Jo Smith' } as CurrentUser);
    const view = await open();
    await view.findByText(DOB);
    const names = () => nav().getRootState().routes.map((r) => r.name);
    expect(names()).toEqual(['AgeCheck']);
    for (let i = 0; i < 3; i += 1) {
      await choose(view, 'Download my data');
      await waitFor(() => expect(names()).toEqual(['AgeCheck', 'DataExport']));
      await fireEvent.press(view.getByLabelText('Go back'));
      await waitFor(() => expect(names()).toEqual(['AgeCheck']));
    }
  });
  it('the server refuses for age while Download my data is open over the busy page: it stays, Go back finds the age step, never the app', async () => {
    await signedIn(CLIENT);
    let refuse: () => void = () => undefined;
    jest.mocked(packagePromptDueAtStart).mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => { refuse = resolve; });
      await api.get('/v1/clients/me/entitlement');
      return false;
    });
    server['GET /v1/clients/me/entitlement'] = () => AGE_REFUSED;
    const view = await open();
    await view.findByText(TITLE);
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
    await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
    await fireEvent.press(view.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(packagePromptDueAtStart).toHaveBeenCalled());
    await pick('Download my data');
    await waitFor(() => expect(route()).toBe('DataExport'));
    await act(async () => refuse());
    await waitFor(() => expect(mockStates.at(-1)).toBe('age_check'));
    await settle();
    expect(nav().getRootState().routes.map((r) => r.name)).toEqual(['AgeCheck', 'DataExport']);
    await fireEvent.press(view.getByLabelText('Go back'));
    await view.findByText(DOB);
    expect(mockStates).toEqual(['loading', 'name_ask', 'age_check']);
  });
  it('the deletion is scheduled while the name saves behind the page: back starts nothing twice', async () => {
    const { view, answer } = await busyWithMenu();
    server['GET /me/delete-account/status'] = () => ({ status: 200, data: { state: 'confirmed' } });
    await pick('Delete my account');
    await waitFor(() => expect(routes()).toContain('GET /me/delete-account/status'));
    await settle();
    await fireEvent.press(view.getByLabelText('Go back'));
    await settle();
    expect(routes().filter((r) => r === 'GET /auth/me')).toHaveLength(1);
    await answer({ ...person, profile: {} });
    await view.findByText(DOB);
  });
  it('on Android the menu is a sheet of the page: open while the app opens, it goes with the page', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    try {
      await signedIn(CLIENT);
      const view = await open();
      await view.findByText(TITLE);
      await fireEvent.changeText(view.getByLabelText('Full name'), 'Jo Smith');
      const go = view.getByRole('button', { name: 'Continue' });
      await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
      expect(view.getByText('Download my data')).toBeTruthy();
      await fireEvent.press(go);
      await view.findByTestId('nav-client');
      expect(view.queryByText('Download my data')).toBeNull();
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    }
  });
});

describe('6. next to this change and older than it: a late answer for the first person, after the second one signed in', () => {
  const SECOND = { ...NO_DATE, id: 'client-B', email: 'ben@example.com', name: 'Ben Ray' } as CurrentUser;
  /** The second person signs in, with no birth date here or on the server. */
  async function secondSignsIn(view: View) {
    await signedIn(SECOND);
    server['GET /auth/me'] = () => ({ status: 200, data: SECOND });
    mockStates.length = 0;
    await act(async () => authEvents.emit());
    await view.findByText(DOB);
  }
  /** The app is closed and opened again: the second person still gets the age step. */
  async function reopen(view: View) {
    await settle();
    await view.unmount();
    mockStates.length = 0;
    const again = await open();
    await settle();
    await waitFor(() => expect(['age_check', 'student']).toContain(mockStates.at(-1)));
    await again.unmount();
    return mockStates.at(-1);
  }
  it('the start of the first person was reading GET /auth/me: that birth date is never the second one\'s', async () => {
    await signedIn({ ...NO_DATE, name: 'Jo Smith' } as CurrentUser);
    let me: (r: Answer) => void = () => undefined;
    server['GET /auth/me'] = () => new Promise((resolve) => { me = resolve; });
    const view = await open();
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    await act(async () => { await signOut('client-A'); });
    await view.findByTestId('nav-auth');
    await secondSignsIn(view);
    await act(async () => me({ status: 200, data: { ...CLIENT, name: 'Jo Smith' } }));
    await settle();
    expect(await onPhone()).toEqual(SECOND);
    expect(await reopen(view)).toBe('age_check');
  });
  it('the first person had saved a birth date on the age step: it does not open the app for the second one', async () => {
    await signedIn({ ...NO_DATE, name: 'Jo Smith' } as CurrentUser);
    let put: (r: Answer) => void = () => undefined;
    server['PUT /profile'] = () => new Promise((resolve) => { put = resolve; });
    const view = await open();
    await view.findByText(DOB);
    for (const [id, row] of [['month', 1], ['day', 1], ['year', 60]] as const) {
      await fireEvent(view.getByTestId(`wheel-dob-${id}-scroll`, { includeHiddenElements: true }), 'momentumScrollEnd', { nativeEvent: { contentOffset: { y: row * 44 } } });
    }
    await fireEvent.press(view.getByTestId('consult-continue'));
    await waitFor(() => expect(routes()).toContain('PUT /profile'));
    await choose(view, 'Sign out');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await act(async () => (alert.mock.calls[0][2] as { onPress?: () => void }[])[1].onPress?.());
    await view.findByTestId('nav-auth');
    await secondSignsIn(view);
    await act(async () => put({ status: 200, data: {} }));
    await settle();
    expect({ states: [...mockStates], phone: await onPhone() }).toEqual({ states: expect.not.arrayContaining(['student']), phone: SECOND });
  });
});
