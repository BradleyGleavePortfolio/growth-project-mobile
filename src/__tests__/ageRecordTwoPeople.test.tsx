/**
 * AGE-RECORD-M (DECISION on growth-project-mobile#1124, point 1): two people, one phone, one request that is answered
 * late. What the first person's start or age step still waits for is never written for the next person, nor when nobody
 * is signed in; one person on a slow line keeps working. The real start, navigation container, age step, sign-out,
 * session store and API client; the transport is doubled, and the two apps, the sign-in and the setup pages are stand-ins.
 */
const mockSecure: Record<string, string | null> = {};
/** A read of this phone that waits until the case lets it go, by key; once. */
const mockSlowReads: Record<string, Promise<void> | undefined> = {};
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
jest.mock('../navigation/ClientNavigator', () => mockPage('nav-client'));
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
import { ActionSheetIOS, Alert, type AlertButton } from 'react-native';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import { turnWheel } from '../testSupport/turnWheel';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { secureStorage } from '../services/secureStorage';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { syncCrispIdentity } from '../services/support/crisp.service';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import * as userCache from '../lib/userCache';
import { HapticService } from '../ui/haptics/haptics.service';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

configure({ asyncUtilTimeout: 5000 }); // a full CI machine draws the first page late

const ADULT = '1990-01-01';
const UNDER_16 = `${new Date().getFullYear() - 12}-01-01`;
const client = (id: string, name: string, profile: object = {}) =>
  ({ id, email: `${id}@example.com`, role: 'student', name, profile: { onboardingCompleted: true, ...profile } }) as CurrentUser;
const coach = (id: string, name: string) => ({ id, email: `${id}@example.com`, role: 'coach', name }) as CurrentUser;
/** The first person: a client whose birth date this phone does not hold, or a coach. */
const JO = client('client-A', 'Jo Smith');
const COACH_JO = coach('coach-A', 'Jo Smith');

/** The next person on this phone, and the page that person's own record opens. */
type Next = [string, CurrentUser | null, string];
const NEXT: Next[] = [
  ['a client with no birth date', client('client-B', 'Ben Ray'), 'consult-screen-B2'],
  ['a client under 16', client('client-B', 'Ben Ray', { date_of_birth: UNDER_16 }), 'consult-screen-B2'],
  ['a client over 16', client('client-B', 'Ben Ray', { date_of_birth: '1985-05-05' }), 'nav-client'],
  ['a coach', coach('coach-B', 'Ben Ray'), 'nav-coach'],
  ['nobody', null, 'nav-auth'],
];

type Answer = { status: number; data?: unknown };
type Reply = Answer | 'no answer';
let sent: Array<{ route: string; token: unknown }> = [];
let server: Record<string, (token: unknown) => Reply | Promise<Reply>> = {};
let accounts: Record<string, CurrentUser> = {};
const routes = () => sent.map((s) => s.route);

const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const token = config.headers?.Authorization;
  sent.push({ route, token });
  const reply = await (server[route]?.(token) ?? { status: 404, data: {} });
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
/** The next read of this key on the phone waits until it is let go. */
function readLate(key: string) {
  let go: () => void = () => undefined;
  mockSlowReads[key] = new Promise((resolve) => { go = resolve; });
  return async () => { await act(async () => go()); await settle(); };
}

/** What a sign-in does: the session, the account, then the auth event. */
async function signsIn(user: CurrentUser) {
  accounts[`Bearer jwt-${user.id}`] = user;
  await secureStorage.setItem('supabase_token', `jwt-${user.id}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${user.id}`);
  await userCache.setUserCache(user);
  await act(async () => authEvents.emit());
}
const open = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <RootNavigator />
    </QueryClientProvider>,
  );
type View = Awaited<ReturnType<typeof open>>;
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser | null;

const oldAdapter = api.defaults.adapter;
const realGetItem = AsyncStorage.getItem;
let sheet: jest.SpyInstance;
let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => {
    const value = await realGetItem(k);
    await mockWait(k);
    return value;
  });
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
    'GET /coach/onboarding': () => ({ status: 200, data: { is_complete: true } }),
    'GET /me/first-win/status': () => ({ status: 200, data: { completed: true } }),
    'PUT /profile': () => ({ status: 200, data: {} }),
    'GET /refused': () => ({ status: 401, data: {} }),
  };
  sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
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

/** The two ways a person leaves: Sign out, and a session the server renews no more. */
const LEAVE: Array<[string, () => Promise<void>]> = [
  ['signs out', () => act(async () => { await signOut(); })],
  ['is signed out by a refused session', () => act(async () => { await api.get('/refused').catch(() => undefined); })],
];

/** The first person leaves and the next one signs in (or nobody does): that person's own page is open. */
async function changeOver(view: View, leave: () => Promise<void>, [, next, page]: Next) {
  await leave();
  await view.findByTestId('nav-auth');
  jest.mocked(syncCrispIdentity).mockClear();
  alert.mockClear();
  if (next) await signsIn(next);
  await view.findByTestId(page);
  await settle();
  sent = [];
}

/** Nothing of the first person is on this phone: the record, the page, the support chat, and the page after a restart. */
async function expectOnlyNext(view: View, [, next, page]: Next) {
  expect(await onPhone()).toEqual(next);
  expect(userCache.readUserCacheSync()).toEqual(next);
  expect(view.queryByTestId(page)).not.toBeNull();
  expect(jest.mocked(syncCrispIdentity).mock.calls.filter(([who]) => who.userId !== next?.id)).toEqual([]);
  expect(sent.filter((s) => !s.route.startsWith('GET '))).toEqual([]); // a late start may still read; it writes nothing
  expect(alert).not.toHaveBeenCalled();
  await view.unmount();
  const again = await open();
  await again.findByTestId(page);
}

describe.each(LEAVE)('the first person %s while the start still waits for an answer', (_way, leave) => {
  describe.each<[string, Reply]>([
    ['the birth date of somebody over 16', { status: 200, data: { ...JO, profile: { onboardingCompleted: true, date_of_birth: ADULT } } }],
    ['the birth date of somebody under 16', { status: 200, data: { ...JO, profile: { onboardingCompleted: true, date_of_birth: UNDER_16 } } }],
    ['no answer', 'no answer'],
  ])('GET /auth/me brings %s, late', (_what, late) => {
    it.each(NEXT)('then %s: nothing of the first person is kept', async (...next) => {
      const answer = answerLate('GET /auth/me');
      await signsIn(JO);
      const view = await open();
      await waitFor(() => expect(routes()).toContain('GET /auth/me'));
      await changeOver(view, leave, next);
      await answer(late);
      await expectOnlyNext(view, next);
    });
  });

  describe.each<[string, Reply]>([
    ['a finished setup', { status: 200, data: { is_complete: true } }],
    ['no setup row', { status: 404, data: {} }],
    ['no answer', 'no answer'],
  ])('a coach, and GET /coach/onboarding brings %s, late', (_what, late) => {
    it.each(NEXT)('then %s: nothing of the coach is kept, and no setup is started in the next name', async (...next) => {
      const answer = answerLate('GET /coach/onboarding');
      await signsIn(COACH_JO);
      const view = await open();
      await waitFor(() => expect(routes()).toContain('GET /coach/onboarding'));
      await changeOver(view, leave, next);
      await answer(late);
      await expectOnlyNext(view, next);
    });
  });
});

/** The age step is open and a date over 16 is sent; the save waits for its answer. */
async function saveDateLate() {
  const answer = answerLate('PUT /profile');
  await signsIn(JO);
  const view = await open();
  await view.findByTestId('consult-screen-B2');
  for (const [id, row] of [['month', 0], ['day', 0], ['year', 60]] as const) {
    await turnWheel(fireEvent, view.getByTestId(`wheel-dob-${id}-scroll`, { includeHiddenElements: true }), row * 44);
  }
  await fireEvent.press(view.getByTestId('consult-continue'));
  await waitFor(() => expect(routes()).toContain('PUT /profile'));
  return { view, answer };
}
/** Sign out as the age step offers it: the link, the row, the box. */
async function signsOutByHand(view: View) {
  await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
  const [{ options }, pick] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
  await act(async () => pick(options.indexOf('Sign out')));
  await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
  const buttons = alert.mock.calls[0][2] as AlertButton[];
  await act(async () => buttons[1].onPress?.());
}

describe.each<[string, Reply]>([['is saved', { status: 200 }], ['is not saved', 'no answer'], ['is refused', { status: 401, data: {} }]])('the birth date of the first person %s, late', (_what, late) => {
  it.each(NEXT)('signed out by hand, then %s: nothing of the first person is kept', async (...next) => {
    const { view, answer } = await saveDateLate();
    await changeOver(view, () => signsOutByHand(view), next);
    await answer(late);
    await expectOnlyNext(view, next);
  });
  it.each(NEXT)('signed out by a refused session, then %s: nothing of the first person is kept', async (...next) => {
    const { view, answer } = await saveDateLate();
    await changeOver(view, LEAVE[1][1], next);
    await answer(late);
    await expectOnlyNext(view, next);
  });
});

describe('one person on a slow line', () => {
  const dateOf = async () => (await onPhone())?.profile?.date_of_birth;
  it('GET /auth/me brings the birth date: it is kept, the app opens, and the next open asks nothing', async () => {
    const answer = answerLate('GET /auth/me');
    await signsIn(JO);
    const view = await open();
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    await answer({ status: 200, data: { ...JO, profile: { date_of_birth: ADULT } } });
    await view.findByTestId('nav-client');
    expect(await dateOf()).toBe(ADULT);
    expect(jest.mocked(syncCrispIdentity).mock.calls.at(-1)?.[0]).toMatchObject({ userId: JO.id, email: JO.email });
    await view.unmount();
    sent = [];
    await (await open()).findByTestId('nav-client');
    expect(routes()).not.toContain('GET /auth/me');
  });
  it('the start runs again meanwhile: the first answer is still this person\'s, and is kept', async () => {
    const answer = answerLate('GET /auth/me');
    await signsIn(JO);
    const view = await open();
    await waitFor(() => expect(routes()).toContain('GET /auth/me'));
    await act(async () => authEvents.emit());
    await view.findByTestId('consult-screen-B2');
    await answer({ status: 200, data: { ...JO, profile: { date_of_birth: ADULT } } });
    expect(await dateOf()).toBe(ADULT);
  });
  it('the save is answered late: the date is kept and the app opens', async () => {
    const { view, answer } = await saveDateLate();
    await answer({ status: 200 });
    await view.findByTestId('nav-client');
    expect(await dateOf()).toMatch(/^\d{4}-01-01$/);
  });
  it('the save fails late: the page says so and stays', async () => {
    const { view, answer } = await saveDateLate();
    await answer('no answer');
    expect(alert.mock.calls.map(([title]) => title)).toEqual(["Couldn't save"]);
    expect(view.queryByTestId('consult-screen-B2')).not.toBeNull();
    expect(await onPhone()).toEqual(JO);
  });
  it('signed out and in again before the save is answered: it is that person\'s own date, and the app opens', async () => {
    const { view, answer } = await saveDateLate();
    await changeOver(view, () => signsOutByHand(view), ['the same person', JO, 'consult-screen-B2']);
    await answer({ status: 200 });
    await view.findByTestId('nav-client');
    expect(await dateOf()).toMatch(/^\d{4}-01-01$/);
  });
  it('GET /auth/me brings the record of somebody else: that birth date is not kept and does not open the app', async () => {
    server['GET /auth/me'] = () => ({ status: 200, data: client('client-X', 'Kim Lee', { date_of_birth: ADULT }) });
    await signsIn(JO);
    const view = await open();
    await view.findByTestId('consult-screen-B2');
    expect(await onPhone()).toEqual(JO);
  });
});

describe('a read of this phone that comes late', () => {
  it('the start of a client who finished setup: the next person still gets the setup questions', async () => {
    const go = readLate(`onboarding_done:${JO.id}`);
    await signsIn(JO);
    const view = await open();
    await settle();
    const next = { ...client('client-C', 'Ben Ray'), profile: {} } as CurrentUser; // the setup questions note this id
    await changeOver(view, LEAVE[0][1], ['a new client', next, 'nav-setup']);
    await go();
    expect(await AsyncStorage.getItem('onboarding_complete')).toBeNull();
    await expectOnlyNext(view, ['a new client', next, 'nav-setup']);
  });
  it('the start of a coach: the support chat stays the next person\'s', async () => {
    await signsIn(COACH_JO);
    const view = await open();
    await view.findByTestId('nav-coach');
    const go = readLate('supabase_token');
    await act(async () => authEvents.emit());
    await changeOver(view, LEAVE[0][1], NEXT[2]);
    await go();
    await expectOnlyNext(view, NEXT[2]);
  });
  it('the server refused the first person for age: the date of the next person is not cleared', async () => {
    await signsIn(client('client-A', 'Jo Smith', { date_of_birth: ADULT }));
    const view = await open();
    await view.findByTestId('nav-client');
    server['GET /plan'] = () => ({ status: 403, data: { code: 'AGE_CONFIRMATION_REQUIRED' } });
    const go = readLate('prefs:auth.user_data');
    void api.get('/plan').catch(() => undefined);
    await view.findByTestId('consult-screen-B2');
    await LEAVE[0][1]();
    const [, next, page] = NEXT[2] as [string, CurrentUser, string];
    await signsIn(next);
    await go();
    await view.findByTestId(page);
    sent = [];
    jest.mocked(syncCrispIdentity).mockClear();
    await expectOnlyNext(view, NEXT[2]);
  });
  it('signed out while the date is being written: nothing is felt or started again over the next page', async () => {
    const { view, answer } = await saveDateLate();
    const write = AsyncStorage.setItem;
    let landed: () => void = () => undefined;
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => {
      await write(k, v);
      if (k !== 'prefs:auth.user_data') return;
      jest.mocked(AsyncStorage.setItem).mockImplementation(write);
      await new Promise<void>((resolve) => { landed = resolve; });
    });
    await answer({ status: 200 });
    expect((await onPhone())?.profile?.date_of_birth).toMatch(/^\d{4}-01-01$/); // still the first person's own record
    await changeOver(view, LEAVE[0][1], NEXT[2]);
    const felt = jest.spyOn(HapticService, 'success');
    const started = jest.spyOn(authEvents, 'emit');
    await act(async () => landed());
    await settle();
    expect(felt).not.toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
    await expectOnlyNext(view, NEXT[2]);
  });
  it('the server refuses for age before this phone knows whose record it holds: the date is cleared all the same', async () => {
    await signsIn(client('client-A', 'Jo Smith', { date_of_birth: ADULT }));
    const view = await open();
    await view.findByTestId('nav-client');
    server['GET /plan'] = () => ({ status: 403, data: { code: 'AGE_CONFIRMATION_REQUIRED' } });
    const unread = jest.spyOn(userCache, 'readUserCacheSync').mockReturnValue(null);
    void api.get('/plan').catch(() => undefined);
    await view.findByTestId('consult-screen-B2');
    await settle();
    unread.mockRestore();
    expect((await onPhone())?.id).toBe('client-A');
    expect((await onPhone())?.profile?.date_of_birth ?? null).toBeNull();
  });
});
