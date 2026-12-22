/**
 * LS lens, round 1 on growth-project-mobile#1128: two people on one phone, against a server that keeps one record per
 * account. The table of moments, the random walks, one person on a slow line and the sign-out box hold at 0bed0377.
 * The cases under "older gaps" fail there and on main alike; they are follow-ups, not findings against that change.
 * The birthday case needs a time zone east of UTC: TZ=Pacific/Auckland.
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { queryClient } from '../services/queryClient';
import * as queries from '../services/queryClient';
import { signOut } from '../services/authActions';
import { secureStorage } from '../services/secureStorage';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import * as userCache from '../lib/userCache';
import { restoreOnboardingDoneAtSignIn } from '../lib/profileOnboarding';
import { countQueuedWorkouts } from '../offline/sync/sync-engine';
import { getQueueLength } from '../services/foodLogQueue';
import { syncCrispIdentity } from '../services/support/crisp.service';
import { confirmsMinClientAge } from '../lib/ageGate';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

configure({ asyncUtilTimeout: 8000 });

const ADULT = '1985-05-05';
const UNDER_16 = `${new Date().getFullYear() - 12}-01-01`;
type Row = { id: string; role: string; name: string; date: string | null; setup: boolean };
/** The server: one row per account; a token names its account. */
let db: Record<string, Row> = {};
let sent: Array<{ route: string; who: string | null }> = [];
let holds: Array<{ route: string; let: (how: How) => void }> = [];
let holdNext: Record<string, number> = {};
type How = 'answer' | 'no answer' | number;
const me = (r: Row) => ({ id: r.id, email: `${r.id}@example.com`, role: r.role, name: r.name,
  profile: { onboardingCompleted: r.setup, date_of_birth: r.date } });
const whoOf = (config: { headers?: unknown }): string | null => {
  const t = String((config.headers as { Authorization?: string } | undefined)?.Authorization ?? '');
  return /^Bearer jwt-(.+)-\d+$/.exec(t)?.[1] ?? null;
};
/** Client routes the server refuses for age. */
const CLIENT_ROUTES = new Set(['GET /plan', 'GET /me/first-win/status']);
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const who = whoOf(config);
  sent.push({ route, who });
  const row = who ? db[who] : undefined;
  let status = 200; let data: unknown = {};
  if (!row) { status = 401; }
  else if (route === 'GET /auth/me') data = me(row);
  else if (route === 'PUT /profile') { row.date = (JSON.parse(String(config.data)) as { date_of_birth: string }).date_of_birth; }
  else if (route === 'GET /coach/onboarding') data = { is_complete: true };
  else if (CLIENT_ROUTES.has(route)) {
    if (row.role === 'student' && !confirmsMinClientAge(row.date)) { status = 403; data = { code: 'AGE_CONFIRMATION_REQUIRED' }; }
    else data = { completed: true };
  }
  if ((holdNext[route] ?? 0) > 0) {
    holdNext[route] -= 1;
    const how = await new Promise<How>((resolve) => { holds.push({ route, let: resolve }); });
    if (how === 'no answer') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    if (typeof how === 'number') { status = how; data = {}; }
  }
  const response: AxiosResponse = { data, status, statusText: '', headers: {}, config };
  if (status < 300) return response;
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};
const settle = (ms = 30) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const release = async (route: string, how: How = 'answer') => {
  const i = holds.findIndex((h) => h.route === route);
  if (i < 0) throw new Error(`nothing held for ${route}`);
  const [h] = holds.splice(i, 1);
  await act(async () => h.let(how));
  await settle();
};
let signIns = 0;
/** What LoginScreen does, in its order. `bare`: the answer of a Google or Apple sign-in, with no profile. */
async function signsIn(id: string, bare = false) {
  signIns += 1;
  await secureStorage.setItem('supabase_token', `jwt-${id}-${signIns}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${id}-${signIns}`);
  const u = me(db[id]) as unknown as CurrentUser;
  const user = (bare ? { ...u, profile: undefined } : u) as CurrentUser;
  await userCache.setUserCache(user);
  await restoreOnboardingDoneAtSignIn(user);
  await act(async () => authEvents.emit());
}
const open = () => render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser | null;
const PAGES = ['nav-auth', 'nav-client', 'nav-coach', 'nav-setup', 'nav-coach-setup', 'consult-screen-B2', 'consult-screen-UNDER_AGE'];
const pageOf = (view: View) => PAGES.filter((p) => view.queryByTestId(p) !== null).join('+') || 'none';
/** The page a person's own record opens. */
const own = (r: Row | null) => !r ? 'nav-auth' : r.role === 'coach' ? 'nav-coach' : !r.setup ? 'nav-setup' : confirmsMinClientAge(r.date) ? 'nav-client' : 'consult-screen-B2';

async function chooseDate(view: View, years: number) { // 60 rows down is about 40 years, 86 about 14
  for (const [id, row] of [['month', 0], ['day', 0], ['year', 100 - years]] as const) {
    await fireEvent(view.getByTestId(`wheel-dob-${id}-scroll`, { includeHiddenElements: true }), 'momentumScrollEnd', { nativeEvent: { contentOffset: { y: row * 44 } } });
  }
  await fireEvent.press(view.getByTestId('consult-continue'));
}
let sheet: jest.SpyInstance; let alert: jest.SpyInstance;
const pickSignOut = async (view: View) => {
  await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
  const [{ options }, pick] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
  await act(async () => pick(options.indexOf('Sign out')));
};
const confirmBox = async () => {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  alert.mockClear();
  await act(async () => buttons[1].onPress?.());
};

const oldAdapter = api.defaults.adapter;
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear(); await userCache.clearUserCache();
  queryClient.clear();
  for (const all of [mockSecure, mockSlowReads]) for (const k of Object.keys(all)) delete all[k];
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }));
  __setSignOutForTests(signOut);
  dunningLockoutStore.__resetForTests();
  sent = []; holds = []; holdNext = {}; db = {};
  sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });
afterAll(() => { api.defaults.adapter = oldAdapter; __resetRefreshStateForTests(); });

const A_NO_DATE: Row = { id: 'client-A', role: 'student', name: 'Jo Smith', date: null, setup: true };
const second: Record<string, Row> = {
  'a client under 16': { id: 'client-B', role: 'student', name: 'Ben Ray', date: UNDER_16, setup: true },
  'a client with no date': { id: 'client-B', role: 'student', name: 'Ben Ray', date: null, setup: true },
  'a client over 16': { id: 'client-B', role: 'student', name: 'Ben Ray', date: '1979-09-09', setup: true },
  'a client still in setup': { id: 'client-B', role: 'student', name: 'Ben Ray', date: null, setup: false },
  'a coach': { id: 'coach-B', role: 'coach', name: 'Ben Ray', date: null, setup: true },
};
const PUSH = 'PATCH /users/me/push-token';
const MOMENTS = ['before the sign-out', 'during the sign-out', 'nobody signed in', 'while the next sign-in runs', 'on the next person\'s page',
  'after the next person left', 'after the first person is in again'] as const;

/** What stands: this phone's record is this person's own, with that person's own date or none; the page is that person's own. */
async function stands(view: View, who: Row | null, note: string) {
  const rec = await onPhone();
  const row = who ? db[who.id] : null;
  const dates = [rec?.profile?.date_of_birth, rec?.profile?.dob].filter((d) => d != null).map((d) => String(d).slice(0, 10));
  expect({ note, rec: rec?.id ?? null, sync: userCache.readUserCacheSync()?.id ?? null, page: pageOf(view), foreign: dates.filter((d) => d !== row?.date) })
    .toEqual({ note, rec: who?.id ?? null, sync: who?.id ?? null, page: own(row), foreign: [] });
}

describe.each(Object.keys(second))('two people: then %s', (kind) => {
  describe.each<[string, 'GET /auth/me' | 'PUT /profile', string | null, How]>([
    ['the start reads a date over 16', 'GET /auth/me', ADULT, 'answer'],
    ['the start reads a date under 16', 'GET /auth/me', UNDER_16, 'answer'],
    ['the start gets no answer', 'GET /auth/me', ADULT, 'no answer'],
    ['the save of a date is answered', 'PUT /profile', null, 'answer'],
    ['the save of a date gets no answer', 'PUT /profile', null, 'no answer'],
  ])('%s', (_w, route, dateA, how) => {
    it.each(MOMENTS)('late: %s', async (moment) => {
      const a = { ...A_NO_DATE, date: dateA };
      const b = { ...second[kind] };
      db = { [a.id]: a, [b.id]: b };
      const dateB = b.date;
      // The first person: this phone holds no date (a sign-in answer with no profile, setup known by its own mark).
      await AsyncStorage.setItem(`onboarding_done:${a.id}`, 'true');
      if (route === 'GET /auth/me') holdNext[route] = 1; // the read at sign-in: no answer in time
      const signing = signsIn(a.id, true);
      if (route === 'GET /auth/me') { await waitFor(() => expect(holds).toHaveLength(1)); await release(route, 'no answer'); holdNext[route] = 1; }
      await signing;
      const view = await open();
      if (route === 'PUT /profile') {
        await view.findByTestId('consult-screen-B2');
        holdNext[route] = 1;
        await chooseDate(view, 40);
      }
      await waitFor(() => expect(holds.map((h) => h.route)).toEqual([route]));
      const answer = async () => { alert.mockClear(); await release(route, how); };
      let done = false;
      const at = async (m: (typeof MOMENTS)[number]) => { if (m === moment) { await answer(); done = true; } };

      await at('before the sign-out');
      if (done && route === 'PUT /profile' && how === 'no answer') expect(alert.mock.calls.map((c) => c[0])).toEqual(["Couldn't save"]);
      // Sign out, held at its one request.
      holdNext[PUSH] = 1;
      const out = signOut();
      await waitFor(() => expect(holds.some((h) => h.route === PUSH)).toBe(true));
      await at('during the sign-out');
      if (done) await settle(60); // the page of that moment is drawn
      await release(PUSH);
      await act(async () => { await out; });
      await view.findByTestId('nav-auth');
      await stands(view, null, 'signed out');
      alert.mockClear(); jest.mocked(syncCrispIdentity).mockClear(); sent = [];
      await at('nobody signed in');
      await stands(view, null, 'nobody');
      // The next person signs in; the sign-in's own read is held while the late answer comes.
      const running = moment === 'while the next sign-in runs';
      if (running && b.role === 'student') holdNext['GET /auth/me'] = 1;
      const bIn = signsIn(b.id);
      if (running && b.role === 'student') {
        await waitFor(() => expect(holds.filter((h) => h.route === 'GET /auth/me')).toHaveLength(route === 'GET /auth/me' ? 2 : 1));
      }
      await at('while the next sign-in runs');
      if (running && b.role === 'student') await release('GET /auth/me');
      await bIn;
      await view.findByTestId(own(b)); await settle();
      await stands(view, b, 'next person in');
      await at('on the next person\'s page');
      await stands(view, b, 'next person, after');
      expect(alert).not.toHaveBeenCalled();
      expect(jest.mocked(syncCrispIdentity).mock.calls.filter(([w]) => w.userId !== b.id)).toEqual([]);
      expect(sent.filter((s) => !s.route.startsWith('GET ') && s.who !== b.id)).toEqual([]);
      expect(db[b.id].date).toBe(dateB);
      await act(async () => { await signOut(); });
      await view.findByTestId('nav-auth');
      await at('after the next person left');
      await stands(view, null, 'both out');
      await signsIn(a.id, true);
      await view.findByTestId(own(db[a.id])); await settle();
      await at('after the first person is in again');
      await stands(view, db[a.id], 'first person in again');
      expect(done).toBe(true);
      // The app closed and opened.
      await view.unmount();
      const again = await open();
      await again.findByTestId(own(db[a.id])); await settle();
      await stands(again, db[a.id], 'opened again');
      expect(db[b.id].date).toBe(dateB);
    });
  });
});

describe('one sign-out box: ten fast taps', () => {
  const page = async (row: Row) => {
    db = { [row.id]: row };
    await AsyncStorage.setItem(`onboarding_done:${row.id}`, 'true');
    await signsIn(row.id);
    const view = await open();
    return view;
  };
  const menu = async (view: View) => {
    await fireEvent.press(view.getByRole('button', { name: 'Account and support' }));
    const [{ options }, pick] = sheet.mock.calls.at(-1) as [{ options: string[] }, (i: number) => void];
    return () => pick(options.indexOf('Sign out'));
  };
  it.each<[string, Row, string]>([
    ['age step', { ...A_NO_DATE }, 'When were you born?'],
    ['name question, client', { ...A_NO_DATE, name: '' }, 'What is your name?'],
    ['name question, coach', { id: 'coach-A', role: 'coach', name: '', date: null, setup: true }, 'What is your name?'],
  ])('%s: with work waiting and with none, slow, quick and failed', async (_n, row, title) => {
    const view = await page(row);
    await view.findByText(title);
    for (const [w, f] of [[0, 0], [3, 2]]) {
      for (const how of ['quick', 'slow', 'fails', 'never'] as const) {
        alert.mockClear();
        jest.mocked(getQueueLength).mockImplementation(async () => f);
        jest.mocked(countQueuedWorkouts).mockImplementation(async () => {
          if (how === 'slow') await new Promise((r) => setTimeout(r, 300));
          if (how === 'fails') throw new Error('disk');
          if (how === 'never') await new Promise((r) => setTimeout(r, 2500));
          return w;
        });
        const pick = await menu(view);
        await act(async () => { for (let i = 0; i < 10; i += 1) pick(); });
        await waitFor(() => expect(alert).toHaveBeenCalled());
        await settle(how === 'never' ? 1800 : 400);
        expect({ how, w, n: alert.mock.calls.length }).toEqual({ how, w, n: 1 });
        const said = String(alert.mock.calls[0][1]);
        if (w > 0 && (how === 'quick' || how === 'slow')) expect(said).toBe('3 workouts and 2 foods have not synced yet and will be removed from this phone.');
        else expect(said).not.toMatch(/synced/);
      }
    }
    jest.mocked(countQueuedWorkouts).mockImplementation(async () => 0); jest.mocked(getQueueLength).mockImplementation(async () => 0);
  }, 60000);
});

describe('one person', () => {
  const start = async () => {
    db = { [A_NO_DATE.id]: { ...A_NO_DATE } };
    await AsyncStorage.setItem(`onboarding_done:${A_NO_DATE.id}`, 'true');
    await signsIn(A_NO_DATE.id);
    const view = await open();
    await view.findByTestId('consult-screen-B2');
    return view;
  };
  const puts = () => sent.filter((s) => s.route === 'PUT /profile').length;

  it('Continue ten times on a slow line: one save, the date is kept, the app opens, the next open asks nothing', async () => {
    const view = await start();
    holdNext['PUT /profile'] = 1;
    await chooseDate(view, 40);
    for (let i = 0; i < 9; i += 1) await fireEvent.press(view.getByTestId('consult-continue'));
    await release('PUT /profile');
    await view.findByTestId('nav-client');
    expect(puts()).toBe(1);
    await view.unmount(); sent = [];
    const again = await open(); await again.findByTestId('nav-client');
    expect(sent.map((s) => s.route)).not.toContain('GET /auth/me');
  });
  it('no connection twice, then saved: said twice, then the app', async () => {
    const view = await start();
    for (let i = 1; i <= 2; i += 1) {
      holdNext['PUT /profile'] = 1;
      await chooseDate(view, 40);
      await release('PUT /profile', 'no answer');
      expect(alert).toHaveBeenCalledTimes(i);
    }
    await fireEvent.press(view.getByTestId('consult-continue'));
    await view.findByTestId('nav-client');
    await stands(view, db[A_NO_DATE.id], 'saved');
  });
  it('the app closed before the save is answered, then opened: the date on the server opens the app', async () => {
    const view = await start();
    holdNext['PUT /profile'] = 1;
    await chooseDate(view, 40);
    await view.unmount();
    const again = await open(); await again.findByTestId('nav-client'); await settle();
    await stands(again, db[A_NO_DATE.id], 'opened again');
  });
  it('Continue touched while the sign-out has emptied the record and the page still stands: nothing is written or said', async () => {
    const view = await start();
    let end: () => void = () => undefined;
    jest.spyOn(queries, 'settleAndClearQueryCache').mockImplementationOnce(() => new Promise<void>((resolve) => { end = resolve; }));
    const out = signOut();
    await waitFor(() => expect(queries.settleAndClearQueryCache).toHaveBeenCalled());
    expect(userCache.readUserCacheSync()).toBeNull();
    await chooseDate(view, 40); await settle(200);
    expect(sent.at(-1)).toEqual({ route: 'PUT /profile', who: null });
    expect(alert).not.toHaveBeenCalled();
    expect(await onPhone()).toBeNull();
    await act(async () => { end(); await out; });
    await view.findByTestId('nav-auth'); await settle(400);
    expect(alert).not.toHaveBeenCalled();
    expect(await onPhone()).toBeNull();
    expect(db[A_NO_DATE.id].date).toBeNull();
  });

  describe('older gaps', () => {
    it('two sign-outs run at once on a slow line: the second one does not sign out the next person', async () => {
      const view = await start();
      db['client-B'] = { id: 'client-B', role: 'student', name: 'Ben Ray', date: '1979-09-09', setup: true };
      holdNext[PUSH] = 2;
      await pickSignOut(view); await confirmBox();
      await waitFor(() => expect(holds).toHaveLength(1));
      await pickSignOut(view); await confirmBox(); // nothing on the page shows that the first one runs
      await waitFor(() => expect(holds).toHaveLength(2));
      await release(PUSH);
      await view.findByTestId('nav-auth');
      await signsIn('client-B');
      await view.findByTestId('nav-client');
      await release(PUSH); await settle(300);
      await stands(view, db['client-B'], 'after the second sign-out');
    });
    it('one read of the phone failed while the age step stands: Continue still goes on once the record is back', async () => {
      const view = await start();
      const broken = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async () => { throw new Error('disk'); });
      await userCache.readUserCache();
      broken.mockRestore();
      await chooseDate(view, 40); await settle(100);
      await userCache.readUserCache();
      if (view.queryByTestId('consult-continue')) await fireEvent.press(view.getByTestId('consult-continue'));
      await settle(150);
      expect(pageOf(view)).toBe('nav-client');
    });
    const morning = new Date('2026-12-22T20:00:00Z');
    (morning.getTimezoneOffset() < -240 ? it : it.skip)('16 today here, not yet in UTC: Continue does not go silent', async () => {
      jest.useFakeTimers({ doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
        'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: morning });
      try {
        const view = await start();
        for (const [id, row] of [['month', 11], ['day', morning.getDate() - 1], ['year', 84]] as const) {
          await fireEvent(view.getByTestId(`wheel-dob-${id}-scroll`, { includeHiddenElements: true }), 'momentumScrollEnd', { nativeEvent: { contentOffset: { y: row * 44 } } });
        }
        await fireEvent.press(view.getByTestId('consult-continue')); await settle(150);
        await (view.queryByTestId('consult-continue') && fireEvent.press(view.getByTestId('consult-continue'))); await settle(150);
        expect({ page: pageOf(view), said: alert.mock.calls.length, stopped: view.queryByTestId('consult-screen-UNDER_AGE') !== null }).not.toEqual({ page: 'consult-screen-B2', said: 0, stopped: false });
      } finally { jest.useRealTimers(); }
    });
  });
});

/** Random walks: requests are answered in any order, reads and writes of the phone take random time, people come and go. */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const SEEDS = Array.from({ length: Number(process.env.LS_SEEDS ?? 40) }, (_v, i) => i + Number(process.env.LS_FROM ?? 1));
const tally: Record<string, number> = {};
it.each(SEEDS)('walk %i', async (seed) => {
  const r = rng(seed * 7919);
  const pickOne = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const dates = [null, UNDER_16, ADULT, '1979-09-09', '2001-02-03'];
  db = {};
  for (const id of ['P', 'Q', 'R']) db[id] = { id, role: r() < 0.25 ? 'coach' : 'student', name: `Name ${id}`, date: pickOne(dates), setup: r() < 0.85 };
  const given: Record<string, Set<string | null>> = Object.fromEntries(Object.values(db).map((x) => [x.id, new Set<string | null>([x.date])]));
  for (const x of Object.values(db)) if (x.setup) await AsyncStorage.setItem(`onboarding_done:${x.id}`, 'true');
  // The phone's own storage: every call takes 0 to 12 ms.
  const slow = async () => { const ms = Math.floor(r() * 12); if (ms > 3) await new Promise((z) => setTimeout(z, ms)); };
  const get = AsyncStorage.getItem; const set = AsyncStorage.setItem; const del = AsyncStorage.removeItem;
  const spies = [
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (k: string) => { const v = await get(k); await slow(); return v; }),
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => { await set(k, v); await slow(); }),
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (k: string) => { await del(k); await slow(); }),
  ];
  // Two requests in three wait for a later answer.
  const HOLD = ['GET /auth/me', 'PUT /profile', 'GET /coach/onboarding', 'GET /me/first-win/status', 'GET /plan'];
  const rehold = () => { for (const k of HOLD) holdNext[k] = r() < 0.66 ? 1 : 0; };
  rehold();
  let who: Row | null = null;
  const view = await open();
  const log: string[] = [];
  const check = async (note: string) => {
    const rec = userCache.readUserCacheSync();
    const page = pageOf(view);
    const ds = [rec?.profile?.date_of_birth, rec?.profile?.dob].filter((d) => d != null).map((d) => String(d).slice(0, 10));
    const bad = ds.filter((d) => !who || !given[who.id].has(d));
    if (bad.length || (rec && who && rec.id !== who.id) || (rec && !who) || (page.includes('nav-client') && (!who || who.role !== 'student'))
      || (page.includes('nav-coach') && who?.role !== 'coach')) throw new Error(`${note} seed ${seed}: record ${JSON.stringify(rec)} page ${page} who ${who?.id} ${who?.role}\n${log.join('\n')}`);
    // Nobody under 16, or with no date anywhere, is in the client app.
    if (page.includes('nav-client') && who && !confirmsMinClientAge(db[who.id].date)) throw new Error(`UNDER 16 IN THE APP ${note} seed ${seed} ${JSON.stringify(db[who.id])}\n${log.join('\n')}`);
    for (const x of Object.values(db)) if (!given[x.id].has(x.date)) throw new Error(`server date of ${x.id} is ${x.date} seed ${seed}\n${log.join('\n')}`);
  };
  for (let step = 0; step < 14; step += 1) {
    rehold();
    const page = pageOf(view);
    const roll = r();
    const letOne = async () => {
      if (!holds.length) return;
      const i = Math.floor(r() * holds.length); const [h] = holds.splice(i, 1);
      const how: How = r() < 0.75 ? 'answer' : r() < 0.5 ? 'no answer' : pickOne([500, 401]);
      log.push(`answer ${h.route} ${how}`);
      if (how === 401) tally.r401 = (tally.r401 ?? 0) + 1;
      await act(async () => h.let(how));
    };
    if (roll < 0.4) await letOne();
    else if (who && roll < 0.65) {
      log.push(`${who.id} signs out`); tally.out = (tally.out ?? 0) + 1;
      const n = Math.floor(r() * 3);
      const p = signOut();
      for (let k = 0; k < n; k += 1) { await new Promise((z) => setTimeout(z, Math.floor(r() * 30))); await letOne(); }
      await act(async () => { await p; }); who = null; await settle(40);
    } else if (!who && page === 'nav-auth') {
      const next = db[pickOne(['P', 'Q', 'R'])];
      log.push(`${next.id} (${next.role} ${next.date} setup ${next.setup}) signs in`); tally.in = (tally.in ?? 0) + 1;
      who = next;
      let over = false;
      const p = signsIn(next.id, r() < 0.5).then(() => { over = true; });
      for (let k = 0; k < 12 && !over; k += 1) { await act(async () => { await new Promise((z) => setTimeout(z, 25)); }); if (!over && holds.length) await letOne(); }
      while (!over && holds.length) await letOne();
      await p;
    } else if (page === 'consult-screen-B2' && who) {
      const years = pickOne([40, 30, 14, 14]);
      const chosen = `${new Date().getFullYear() - years}-01-01`;
      if (years >= 16) given[who.id].add(chosen);
      log.push(`${who.id} answers ${chosen}`); tally.age = (tally.age ?? 0) + 1;
      try { await chooseDate(view, years); } catch (e) { if (pageOf(view) === 'consult-screen-B2') throw e; tally.moved = (tally.moved ?? 0) + 1; log.push('page moved on'); }
      if (years < 16) { const back = view.queryByTestId('consult-under-age-change'); if (back) await fireEvent.press(back); }
    } else if (page === 'nav-client') {
      log.push('client route'); void api.get('/plan').catch(() => undefined);
    }
    await settle(Math.floor(r() * 60));
    if (who && userCache.readUserCacheSync() === null) { await settle(120); if (pageOf(view) === 'nav-auth') { log.push('session refused'); tally.refused = (tally.refused ?? 0) + 1; who = null; } }
    await check(`step ${step}`);
  }
  for (const s of spies) s.mockRestore();
  let n = 0; while (holds.length && n < 40) { n += 1; const h = holds.shift(); holdNext = {}; await act(async () => h?.let('answer')); await settle(15); }
  await settle(150);
  if (who && userCache.readUserCacheSync() === null) who = null;
  await check('end');
  tally[`end ${pageOf(view)}`] = (tally[`end ${pageOf(view)}`] ?? 0) + 1;
}, 60000);
