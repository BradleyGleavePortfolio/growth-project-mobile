/**
 * LS lens, round 1 on growth-project-mobile#1133: two or three people, one phone, the real Edit profile and food question,
 * record, start, sign-out, session store and API client. The transport is doubled by a server that keeps one record per
 * account. Every account has its own range of values, so a value of one person in another one's record, body or targets shows.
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
/** The client app: two real tabs, Home and You; You is a real stack with the two real pages and one more page. */
jest.mock('../navigation/ClientNavigator', () => () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const { createNativeStackNavigator } = jest.requireActual('@react-navigation/native-stack');
  const { createBottomTabNavigator } = jest.requireActual('@react-navigation/bottom-tabs');
  const Stack = (mockStack.it ??= createNativeStackNavigator());
  const Tab = (mockStack.tab ??= createBottomTabNavigator());
  const page = (id: string) => ({ navigation }: { navigation: { navigate: (page: string) => void } }) =>
    React.createElement(React.Fragment, null, React.createElement(Text, { testID: `at-${id}` }, id),
      ...['EditProfile', 'Recipes', 'Settings'].map((p) => React.createElement(Text, { key: p, testID: `${id}-open-${p}`, onPress: () => navigation.navigate(p) }, p)));
  mockStack.home ??= () => React.createElement(Text, { testID: 'at-home' }, 'Home');
  mockStack.you ??= page('you');
  mockStack.settings ??= page('settings');
  mockStack.more ??= () => React.createElement(Stack.Navigator, { screenOptions: { headerShown: false } },
    React.createElement(Stack.Screen, { name: 'You', component: mockStack.you }),
    React.createElement(Stack.Screen, { name: 'EditProfile', component: require('../screens/client/EditProfileScreen').default }),
    React.createElement(Stack.Screen, { name: 'Recipes', component: require('../screens/client/RecipesScreen').default }),
    React.createElement(Stack.Screen, { name: 'Settings', component: mockStack.settings }));
  return React.createElement(React.Fragment, null, React.createElement(Text, { testID: 'nav-client' }, 'client'),
    React.createElement(Tab.Navigator, { screenOptions: { headerShown: false } },
      React.createElement(Tab.Screen, { name: 'Home', component: mockStack.home }),
      React.createElement(Tab.Screen, { name: 'MoreTab', component: mockStack.more, options: { tabBarButtonTestID: 'tab-more' } })));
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
import { Alert, AppState } from 'react-native';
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
import { restoreOnboardingDoneAtSignIn } from '../lib/profileOnboarding';
import { confirmsMinClientAge } from '../lib/ageGate';
import type { CurrentUser } from '../hooks/useCurrentUser';


configure({ asyncUtilTimeout: 12000 });
jest.setTimeout(240000);

type Row = { id: string; role: string; name: string; profile: Record<string, unknown> };
type How = 'answer' | 'answer lost' | 'no answer' | 400 | 401 | 500;
type Hold = { route: string; who: string | null; body: Record<string, unknown>; let: (how: How) => void };
/** Each account's own values: nobody else ever has them. */
const RANGE: Record<string, { cm: number; year: string; chip: string; lb: number; sex: string }> = {
  'client-A': { cm: 170, year: '1990', chip: 'Fish', lb: 150, sex: 'female' },
  'client-B': { cm: 190, year: '1985', chip: 'Soy', lb: 210, sex: 'male' },
  'client-C': { cm: 150, year: '1977', chip: 'Sesame', lb: 110, sex: 'female' },
};
const UNDER_16 = `${new Date().getFullYear() - 12}-01-01`;
const full = (id: string, extra: object = {}): Row => {
  const r = RANGE[id];
  return { id, role: 'student', name: `Name ${id}`, profile: { onboardingCompleted: true, sex: r.sex, date_of_birth: `${r.year}-01-01`, height_cm: r.cm,
    current_weight: r.lb, target_weight: r.lb, activity_level: 'moderate', primary_goal: 'maintain', ...extra } };
};
let db: Record<string, Row> = {};
let sent: Array<{ route: string; who: string | null; body: Record<string, unknown> }> = [];
let holds: Hold[] = [];
let holdNext: Record<string, number> = {};
let calories: Record<string, Set<number>> = {};
const whoOf = (config: { headers?: unknown }) =>
  /^Bearer jwt-(.+)-\d+$/.exec(String((config.headers as { Authorization?: string } | undefined)?.Authorization ?? ''))?.[1] ?? null;
const me = (r: Row) => ({ id: r.id, email: `${r.id}@example.com`, role: r.role, name: r.name, profile: { ...r.profile } });
/** Every value in `p` that is not this account's own. */
function foreign(id: string | null, p: Record<string, unknown> | undefined): string[] {
  if (!p || !id) return [];
  const r = RANGE[id];
  const out: string[] = [];
  const within = (v: unknown, base: number) => typeof v === 'number' && v >= base && v < base + 20;
  if (p.height_cm != null && !within(p.height_cm, r.cm)) out.push(`height_cm ${p.height_cm}`);
  if (p.current_weight != null && !within(p.current_weight, r.lb)) out.push(`current_weight ${p.current_weight}`);
  if (p.target_weight != null && !within(p.target_weight, r.lb)) out.push(`target_weight ${p.target_weight}`);
  if (p.sex != null && p.sex !== r.sex) out.push(`sex ${p.sex}`);
  for (const k of ['dob', 'date_of_birth']) if (p[k] != null && !String(p[k]).startsWith(r.year) && String(p[k]) !== UNDER_16) out.push(`${k} ${p[k]}`);
  if (Array.isArray(p.diet_restrictions)) for (const c of p.diet_restrictions) if (c !== r.chip) out.push(`diet ${c}`);
  if (typeof p.calorie_target === 'number' && !calories[id]?.has(p.calorie_target)) out.push(`calories ${p.calorie_target}`);
  return out;
}
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const who = whoOf(config);
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  sent.push({ route, who, body });
  const row = who ? db[who] : undefined;
  if (route === 'PUT /profile' && who && typeof body.calorie_target === 'number') (calories[who] ??= new Set()).add(body.calorie_target);
  const apply = () => { if (row && route === 'PUT /profile') row.profile = { ...row.profile, ...body, ...(body.dob ? { date_of_birth: body.dob } : {}) }; };
  let status = row ? 200 : 401; let data: unknown = {};
  if (row && route === 'GET /auth/me') data = me(row);
  else if (route === 'GET /recipes') data = [];
  else if (route === 'GET /recipes/allergens') data = { allergens: [], your_allergens: [] };
  else if (route === 'GET /me/first-win/status') data = { completed: true };
  if ((holdNext[route] ?? 0) > 0) {
    holdNext[route] -= 1;
    const how = await new Promise<How>((resolve) => { holds.push({ route, who, body, let: resolve }); });
    if (how === 'answer lost') apply();
    if (how === 'answer lost' || how === 'no answer') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    if (typeof how === 'number') { status = how; data = { message: 'Refused.' }; }
  }
  const response: AxiosResponse = { data, status, statusText: '', headers: {}, config };
  if (status < 300) { apply(); return response; }
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
};
const settle = (ms = 25) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const release = async (h: Hold, how: How) => {
  holds = holds.filter((x) => x !== h);
  await act(async () => h.let(how));
  await settle();
};
const only = (route: string) => { const h = holds.find((x) => x.route === route); if (!h) throw new Error(`nothing held for ${route}`); return h; };
let signIns = 0;
/** LoginScreen's order. `bare`: a Google or Apple answer, with no profile and through the old key first. */
async function signsIn(id: string, bare = false) {
  signIns += 1;
  await secureStorage.setItem('supabase_token', `jwt-${id}-${signIns}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${id}-${signIns}`);
  const u = me(db[id]) as unknown as CurrentUser;
  const user = (bare ? { ...u, profile: undefined } : u) as CurrentUser;
  if (bare) { await userCache.clearUserCache(); await AsyncStorage.setItem('user_data', JSON.stringify(user)); }
  await userCache.setUserCache(user);
  await restoreOnboardingDoneAtSignIn(user);
  await act(async () => authEvents.emit());
}
const open = () => render(<QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;
const onPhone = async () => JSON.parse((await AsyncStorage.getItem('prefs:auth.user_data')) ?? 'null') as CurrentUser | null;
const PAGES = ['nav-auth', 'nav-client', 'consult-screen-B2', 'at-home', 'at-you', 'at-settings'];
const pageOf = (view: View) => [...PAGES.filter((p) => view.queryByTestId(p) !== null), ...(view.queryByLabelText('Save profile') ? ['edit'] : []),
  ...(view.queryByText('Search recipes\u2026') || view.queryByPlaceholderText('Search recipes\u2026') ? ['recipes'] : [])].join('+') || 'none';
/** One read of the record on this phone fails: nobody seems signed in until it is read again. */
async function readFails() {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk')).mockRejectedValueOnce(new Error('disk'));
  await act(async () => { await userCache.readUserCache(); });
}
const CM = 'Height in centimetres';
const openEdit = async (view: View) => {
  await view.findByTestId('nav-client');
  if (!view.queryByTestId('at-you')) await fireEvent.press(await view.findByTestId('tab-more'));
  await fireEvent.press(await view.findByTestId('you-open-EditProfile'));
  await waitFor(() => expect(view.getByLabelText(CM).props.value).not.toBe(''));
};
const save = async (view: View, cm: number) => {
  await fireEvent.changeText(view.getByLabelText(CM), String(cm));
  await act(async () => { void fireEvent.press(view.getByLabelText('Save profile')); });
  await settle();
};

const oldAdapter = api.defaults.adapter;
const realGetItem = AsyncStorage.getItem;
let alert: jest.SpyInstance;
let felt: jest.SpyInstance[];
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear(); await userCache.clearUserCache();
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) => realGetItem(k));
  queryClient.clear();
  for (const all of [mockSecure, mockSlowReads]) for (const k of Object.keys(all)) delete all[k];
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }));
  __setSignOutForTests(signOut);
  dunningLockoutStore.__resetForTests();
  sent = []; holds = []; holdNext = {}; calories = {};
  db = { 'client-A': full('client-A'), 'client-B': full('client-B'), 'client-C': full('client-C') };
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  felt = [jest.spyOn(HapticService, 'success').mockResolvedValue(undefined), jest.spyOn(HapticService, 'error').mockResolvedValue(undefined)];
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });
afterAll(() => { api.defaults.adapter = oldAdapter; __resetRefreshStateForTests(); });

/** What stands for the account `id` (null: nobody): its record here and on the server, and this phone's targets. */
async function stands(id: string | null, note: string) {
  const rec = await onPhone();
  const sync = userCache.readUserCacheSync();
  const targets = JSON.parse((await AsyncStorage.getItem('macro_targets')) ?? 'null') as { calories: number } | null;
  expect({ note, rec: rec?.id ?? null, sync: sync?.id ?? null, half: rec !== null && !rec.email, foreign: foreign(id, rec?.profile as Record<string, unknown>),
    foreignSync: foreign(id, sync?.profile as Record<string, unknown>), targets: targets ? (id ? calories[id]?.has(targets.calories) === true : false) : true,
    server: Object.keys(db).flatMap((k) => foreign(k, db[k].profile)) })
    .toEqual({ note, rec: id, sync: id, half: false, foreign: [], foreignSync: [], targets: true, server: [] });
}
const said = () => ({ alerts: alert.mock.calls.length, felt: felt.reduce((n, f) => n + f.mock.calls.length, 0), counted: jest.mocked(track).mock.calls.filter(([e]) => /profile_edit_saved|allergy_prompt_answered/.test(String(e))).length });
const hush = () => { alert.mockClear(); felt.forEach((f) => f.mockClear()); jest.mocked(track).mockClear(); sent = []; };
const QUIET = { alerts: 0, felt: 0, counted: 0 };

describe('the table: Edit profile', () => {
  const MOMENTS = ['during the sign-out', 'nobody signed in', 'between the sign-in and its record (Google, Apple)', 'on the next person\'s own Edit profile, half typed',
    'after the next person left', 'after the first person is in again'] as const;
  describe.each<How>(['answer', 'answer lost', 'no answer', 400, 401, 500])('the save: %s', (how) => {
    it.each(MOMENTS)('comes %s', async (moment) => {
      const view = await open();
      await signsIn('client-A');
      await openEdit(view);
      holdNext['PUT /profile'] = 1;
      await save(view, 171);
      const h = only('PUT /profile');
      expect(h.who).toBe('client-A');
      const answer = () => release(h, how);
      const PUSH = 'PATCH /users/me/push-token';
      if (moment === 'during the sign-out') holdNext[PUSH] = 1;
      let out: Promise<void> = Promise.resolve();
      await act(async () => { out = signOut(); });
      if (moment === 'during the sign-out') {
        await waitFor(() => expect(holds.some((x) => x.route === PUSH)).toBe(true));
        await answer(); await release(only(PUSH), 'answer');
      }
      await act(async () => { await out; });
      await view.findByTestId('nav-auth');
      await stands(null, 'signed out'); hush();
      if (moment === 'nobody signed in') { await answer(); await stands(null, 'nobody'); }
      if (moment.startsWith('between')) {
        signIns += 1;
        await secureStorage.setItem('supabase_token', `jwt-client-B-${signIns}`);
        await userCache.clearUserCache();
        await AsyncStorage.setItem('user_data', JSON.stringify({ ...me(db['client-B']), profile: undefined }));
        await answer();
        expect(await onPhone()).toBeNull();
        expect((await userCache.readUserCache())?.id).toBe('client-B');
      }
      await signsIn('client-B', true);
      await openEdit(view);
      expect(view.getByLabelText(CM).props.value).toBe('190');
      await fireEvent.changeText(view.getByLabelText(CM), '195');
      if (moment.startsWith('on the next')) await answer();
      expect(said()).toEqual(QUIET);
      await stands('client-B', 'next person');
      expect(pageOf(view)).toBe('nav-client+edit');
      expect(view.getByLabelText(CM).props.value).toBe('195'); // what was typed stays
      expect(sent.filter((s) => s.route === 'PUT /profile')).toEqual([]);
      await save(view, 195);
      expect(sent.filter((s) => s.route === 'PUT /profile').map((s) => [s.who, s.body.height_cm, foreign('client-B', s.body)])).toEqual([['client-B', 195, []]]);
      await stands('client-B', 'next person, saved');
      expect((await onPhone())?.profile?.height_cm).toBe(195);
      await act(async () => { await signOut(); });
      await view.findByTestId('nav-auth'); hush();
      if (moment === 'after the next person left') { await answer(); await stands(null, 'both out'); expect(said()).toEqual(QUIET); }
      await signsIn('client-A', true);
      await view.findByTestId('nav-client'); await settle();
      if (moment === 'after the first person is in again') await answer();
      await stands('client-A', 'first person again');
      // The save counts on the server, and its person reads it at the next sign-in.
      const kept = how === 'answer' || how === 'answer lost';
      expect(db['client-A'].profile.height_cm).toBe(kept ? 171 : 170);
      expect(db['client-B'].profile.height_cm).toBe(195);
      if (moment !== 'after the first person is in again' || how !== 'answer lost') expect((await onPhone())?.profile?.height_cm).toBe(kept ? 171 : 170);
      await view.unmount();
    });
  });
});

describe('one attack each', () => {
  const start = async (id = 'client-A') => { const view = await open(); await signsIn(id); await openEdit(view); return view; };
  const leaves = async (view: View) => { await act(async () => { await signOut(); }); await view.findByTestId('nav-auth'); };

  it('two saves of two people cross, answered the other way round: each account and record keeps its own', async () => {
    const view = await start();
    holdNext['PUT /profile'] = 1; await save(view, 171); const a = only('PUT /profile');
    await leaves(view);
    await signsIn('client-B'); await openEdit(view);
    holdNext['PUT /profile'] = 1; await save(view, 195); const b = holds.find((h) => h.who === 'client-B') as Hold;
    hush();
    await release(a, 500);
    expect(said()).toEqual(QUIET); expect(pageOf(view)).toBe('nav-client+edit');
    await release(b, 'answer');
    expect(said()).toEqual({ alerts: 0, felt: 1, counted: 1 });
    await stands('client-B', 'crossed');
    expect((await onPhone())?.profile?.height_cm).toBe(195);
  });

  it('the save is refused (401), its renewal answers only after the next person is in: nothing is sent again in that person\'s name', async () => {
    let renewed: (v: unknown) => void = () => undefined;
    __setRefreshSessionForTests((() => new Promise((resolve) => { renewed = resolve; })) as never);
    const view = await start();
    holdNext['PUT /profile'] = 1; await save(view, 171);
    await release(only('PUT /profile'), 401);
    await leaves(view);
    await signsIn('client-B'); await openEdit(view); hush();
    await act(async () => renewed({ data: { session: { access_token: 'jwt-client-A-99', refresh_token: 'refresh-A-99' } }, error: null })); await settle(60);
    expect(sent.filter((s) => s.route === 'PUT /profile')).toEqual([]);
    expect(mockSecure.supabase_token).toMatch(/^jwt-client-B-/);
    expect(said()).toEqual(QUIET);
    await stands('client-B', 'renewal late');
  });

  it('Save touched while the sign-out has emptied the record and the page still stands: no record is made, and the next one is clean', async () => {
    const view = await start();
    let gone: () => void = () => undefined;
    const real = AsyncStorage.removeMany;
    jest.spyOn(AsyncStorage, 'removeMany').mockImplementationOnce(async (k: string[]) => { await real(k); await new Promise<void>((r) => { gone = r; }); });
    let out: Promise<void> = Promise.resolve();
    await act(async () => { out = signOut(); });
    await waitFor(() => expect(userCache.readUserCacheSync()).toBeNull());
    expect(view.queryByLabelText('Save profile')).not.toBeNull();
    hush();
    await save(view, 171);
    expect(await onPhone()).toBeNull();
    await act(async () => { gone(); await out; }); await settle(60);
    await view.findByTestId('nav-auth');
    await stands(null, 'out'); expect(said().alerts).toBe(0);
    await signsIn('client-B'); await openEdit(view);
    await stands('client-B', 'next');
  });

  it('the second read of the record hangs: sign-out waits for the same read, so the save still goes out for its own person', async () => {
    const view = await start();
    await readFails();
    let go: () => void = () => undefined;
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(async (k: string) => { const v = await realGetItem(k); await new Promise<void>((r) => { go = r; }); return v; });
    await fireEvent.changeText(view.getByLabelText(CM), '171');
    await act(async () => { void fireEvent.press(view.getByLabelText('Save profile')); });
    let left = false;
    let out: Promise<void> = Promise.resolve();
    await act(async () => { out = signOut().then(() => { left = true; }); });
    await settle(100);
    expect({ left, sent: sent.filter((s) => s.route === 'PUT /profile').length }).toEqual({ left: false, sent: 0 });
    await act(async () => { go(); await out; }); await settle();
    expect(sent.filter((s) => s.route === 'PUT /profile').map((s) => s.who)).toEqual(['client-A']);
    await signsIn('client-B'); await settle();
    await stands('client-B', 'next');
  });

  it('the read fails twice, then Save again: silent once, then saved and the record is whole', async () => {
    const view = await start();
    await readFails();
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk')).mockRejectedValueOnce(new Error('disk'));
    hush();
    await save(view, 171);
    expect({ ...said(), page: pageOf(view), cm: db['client-A'].profile.height_cm }).toEqual({ ...QUIET, page: 'nav-client+edit', cm: 171 });
    await save(view, 172);
    await stands('client-A', 'second save');
    expect((await onPhone())?.profile?.height_cm).toBe(172);
    expect(said()).toEqual({ alerts: 0, felt: 1, counted: 1 });
  });

  it('one person: the phone is locked and opened during the save; two taps; the answer keeps the value, counted once', async () => {
    const view = await start();
    const app = jest.mocked(AppState.addEventListener);
    holdNext['PUT /profile'] = 1; await save(view, 171);
    await act(async () => { void fireEvent.press(view.getByLabelText('Save profile')); });
    for (const s of ['inactive', 'background', 'active'] as const) await act(async () => { app.mock?.calls.forEach(([, f]) => (f as (v: string) => void)(s)); });
    await settle();
    expect(sent.filter((s) => s.route === 'PUT /profile')).toHaveLength(1);
    hush();
    await release(only('PUT /profile'), 'answer');
    await stands('client-A', 'answered');
    expect((await onPhone())?.profile?.height_cm).toBe(171);
    expect(said()).toEqual({ alerts: 0, felt: 1, counted: 1 });
    expect(pageOf(view)).toBe('nav-client+at-you');
  });

  it('one person: Save, Back, another page; where the late answer leaves that person', async () => {
    const view = await start();
    holdNext['PUT /profile'] = 1; await save(view, 171);
    await fireEvent.press(view.getByLabelText('Back')); await settle();
    const you = pageOf(view);
    await release(only('PUT /profile'), 'answer');
    const afterYou = pageOf(view);
    await openEdit(view); holdNext['PUT /profile'] = 1; await save(view, 172);
    await fireEvent.press(view.getByLabelText('Back')); await fireEvent.press(await view.findByTestId('you-open-Settings')); await settle();
    const other = pageOf(view);
    await release(only('PUT /profile'), 'answer');
    console.info(`LATE-BACK you: ${you} -> ${afterYou}; settings: ${other} -> ${pageOf(view)}`);
    expect((await onPhone())?.profile?.height_cm).toBe(172);
  });

  it.each(['client-A', 'client-B'])('Save, sign-out, then %s is in and on another page: the late answer moves nothing', async (next) => {
    const view = await start();
    holdNext['PUT /profile'] = 1; await save(view, 171);
    await leaves(view);
    await signsIn(next); await view.findByTestId('nav-client');
    await fireEvent.press(await view.findByTestId('tab-more')); await fireEvent.press(await view.findByTestId('you-open-Settings')); await settle();
    const before = pageOf(view);
    expect(before).toBe('nav-client+at-settings');
    await release(only('PUT /profile'), 'answer'); await settle();
    expect(pageOf(view)).toBe(before);
    await stands(next, 'other page');
    expect((await onPhone())?.profile?.height_cm).toBe(next === 'client-A' ? 171 : 190);
  });
});

describe('random walks: three people, Edit profile and the food question, answers in any order', () => {
  const N = Number(process.env.LS_SEEDS ?? 40);
  const FROM = Number(process.env.LS_FROM ?? 1);
  const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  it.each(Array.from({ length: N }, (_, i) => FROM + i))('walk %i', async (seed) => {
    const r = rng(seed * 7919); for (let i = 0; i < 5; i += 1) r();
    const pick = <T,>(of: readonly T[]): T => of[Math.floor(r() * of.length)];
    let view = await open();
    let who: string | null = null; let session = 0; let n = 0;
    const log: string[] = [];
    const began = new Map<Hold, number>();
    const step = async () => {
      const page = pageOf(view);
      const saves = holds.filter((h) => h.route === 'PUT /profile');
      const can: string[] = [];
      if (who === null) can.push('in', 'in', 'in');
      else can.push('out', 'fail');
      if (page.includes('nav-client') && !page.includes('edit') && !page.includes('recipes')) can.push('edit', 'edit', 'food');
      if (page.includes('edit')) can.push('save', 'save', 'save', 'back');
      if (page.includes('recipes')) can.push('back');
      if (saves.length) can.push('answer', 'answer');
      if (r() < 0.05) can.push('restart');
      const what = pick(can);
      log.push(what);
      if (what === 'in') {
        who = pick(Object.keys(db)); session += 1; log.push(who);
        await signsIn(who, r() < 0.5);
        if (r() < 0.7) await AsyncStorage.setItem('lean_onboarding_done', 'true');
        await view.findByTestId('nav-client');
      } else if (what === 'out') {
        await act(async () => { await signOut(); }); who = null; session += 1; await view.findByTestId('nav-auth');
        expect(await AsyncStorage.getItem('macro_targets')).toBeNull();
      } else if (what === 'fail') { await readFails(); expect(userCache.readUserCacheSync()).toBeNull(); if (r() < 0.6) { await act(async () => { await userCache.readUserCache(); }); }
      } else if (what === 'edit' || what === 'food') {
        if (!view.queryByTestId('at-you')) await fireEvent.press(await view.findByTestId('tab-more'));
        if (view.queryByTestId('at-settings')) return;
        await fireEvent.press(await view.findByTestId(`you-open-${what === 'edit' ? 'EditProfile' : 'Recipes'}`)); await settle();
        const chip = what === 'food' ? view.queryByRole('button', { name: RANGE[who as string].chip }) : null;
        if (chip) {
          await fireEvent.press(chip);
          if (r() < 0.8) holdNext['PUT /profile'] = 1;
          await act(async () => { void fireEvent.press(view.getByRole('button', { name: 'Save restrictions' })); }); await settle(); holdNext['PUT /profile'] = 0;
          for (const h of holds) if (!began.has(h)) began.set(h, session);
          log.push('asked');
        }
      } else if (what === 'save') {
        if (view.getByLabelText(CM).props.value === '') return;
        expect(foreign(who, { height_cm: Number(view.getByLabelText(CM).props.value) })).toEqual([]);
        n += 1;
        if (r() < 0.8) holdNext['PUT /profile'] = 1;
        await save(view, RANGE[who as string].cm + (n % 19) + 1); holdNext['PUT /profile'] = 0;
        for (const h of holds) if (!began.has(h)) began.set(h, session);
      } else if (what === 'back') {
        await fireEvent.press(view.queryByLabelText('Back') ?? view.getByLabelText('Go back')); await settle();
      } else if (what === 'answer') {
        const h = pick(saves); const how = pick<How>(['answer', 'answer', 'answer', 'answer lost', 'no answer', 400, 500, 401]);
        log.push(`${h.who} ${how}`);
        const mine = h.who === who; const stale = began.get(h) !== session; const knows = userCache.readUserCacheSync() !== null;
        const before = pageOf(view); hush();
        await release(h, how); await settle();
        if (how === 401 && !stale) { await view.findByTestId('nav-auth'); who = null; session += 1; expect(said()).toEqual(QUIET); } // the renewal is refused: that person is signed out
        else if (!mine) { expect({ log, ...said(), page: pageOf(view), again: sent.filter((s) => s.route !== 'GET /auth/me') }).toEqual({ log, ...QUIET, page: before, again: [] }); }
        else if (knows && how === 'answer') {
          const rec = (await onPhone())?.profile as Record<string, unknown>;
          expect({ log, cm: h.body.height_cm ?? null, diet: h.body.diet_restrictions ?? null }).toEqual({ log, cm: h.body.height_cm === undefined ? null : rec.height_cm, diet: h.body.diet_restrictions === undefined ? null : rec.diet_restrictions });
        }
      } else if (what === 'restart') {
        holds = []; await view.unmount(); await act(async () => { await userCache.readUserCache(); }); view = await open(); await view.findByTestId(who ? 'nav-client' : 'nav-auth'); await settle();
      }
    };
    for (let i = 0; i < 14; i += 1) {
      await step();
      if (userCache.readUserCacheSync() === null && who !== null) { await act(async () => { await userCache.readUserCache(); }); if (i % 2) await readFails(); }
      const rec = await onPhone();
      const bodies = sent.filter((s) => s.route === 'PUT /profile').flatMap((s) => foreign(s.who, s.body));
      const targets = JSON.parse((await AsyncStorage.getItem('macro_targets')) ?? 'null') as { calories: number } | null;
      expect({ log, rec: rec?.id ?? null, half: rec !== null && !rec.email, foreign: foreign(who, rec?.profile as Record<string, unknown>), bodies,
        server: Object.keys(db).flatMap((k) => foreign(k, db[k].profile)), targets: targets === null || (who !== null && calories[who]?.has(targets.calories) === true) })
        .toEqual({ log, rec: who, half: false, foreign: [], bodies: [], server: [], targets: true });
    }
    await view.unmount();
  });
});
