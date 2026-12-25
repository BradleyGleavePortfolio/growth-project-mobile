/**
 * LO lens on LATE-ANSWERS-M: the walk of the owner on one iPhone on a slow line. The real start of the app, cache gate,
 * sign-out, session, API client, query client, client store, Grocery page, Settings page and "Log this meal"; only the
 * transport is doubled. First one person, then the next: nothing shows, sounds or stays, today or after a restart. Then
 * one person alone for a day.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => undefined), impactAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: { getInitialURL: jest.fn(async () => null), addEventListener: jest.fn(() => ({ remove: jest.fn() })), openURL: jest.fn(async () => true) },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined, setOptions: () => undefined }),
  useFocusEffect: (cb: () => void | (() => void)) => jest.requireActual('react').useEffect(() => cb(), [cb]),
}));
function mockPage(testID: string) {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return () => React.createElement(Text, { testID }, testID);
}
jest.mock('../navigation/AuthNavigator', () => mockPage('nav-auth'));
jest.mock('../navigation/CoachNavigator', () => mockPage('nav-coach'));
jest.mock('../navigation/CoachWizardNavigator', () => mockPage('nav-coach-setup'));
jest.mock('../navigation/ConsultationOnboardingNavigator', () => mockPage('nav-setup'));
jest.mock('../navigation/OnboardingNavigator', () => () => null);
jest.mock('../navigation/ClientNavigator', () => () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Grocery = require('../screens/client/GroceryListScreen').default;
  const Settings = require('../screens/client/SettingsScreen').default;
  const LogMeal = require('../components/mealplan/LogPlannedMealButton').default;
  return React.createElement(View, { testID: 'nav-client' },
    React.createElement(Grocery, { key: 'g' }),
    React.createElement(Settings, { key: 's', navigation: { goBack: () => undefined, navigate: () => undefined } }),
    React.createElement(LogMeal, { key: 'm', meal: { name: 'Soup', calories: 200, protein: 5, carbs: 20, fat: 6 }, slot: 'lunch' }));
});
jest.mock('../components/OfflineBanner', () => () => null);
jest.mock('../components/PackageSelectionSheet', () => () => null);
jest.mock('../components/BiometricUnlockSetting', () => () => null);
jest.mock('../screens/client/settings/ClientTutorialSetting', () => () => null);
jest.mock('../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../screens/client/Day1WinScreen', () => () => null);
jest.mock('../lib/packagePromptGate', () => ({ packagePromptDueAtStart: jest.fn(async () => false) }));
jest.mock('../entitlements/EntitlementProvider', () => ({ EntitlementProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ DunningLockoutProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../services/support/crisp.service', () => ({ initCrisp: jest.fn(), syncCrispIdentity: jest.fn(), resetCrispIdentity: jest.fn() }));
jest.mock('../hooks/useLeanOnboardingReconcile', () => ({ useLeanOnboardingReconcile: jest.fn() }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0), deleteWorkoutLogsForUser: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../offline', () => ({ triggerSync: jest.fn(async () => undefined) }));
jest.mock('../services/sentry', () => ({ setSentryUser: jest.fn(), captureError: jest.fn() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn(), identify: jest.fn(), reset: jest.fn(), capture: jest.fn() }));

import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { act, cleanup, configure, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios';
import RootNavigator from '../navigation/RootNavigator';
import { ThemeProvider } from '../theme/ThemeProvider';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { queryClient } from '../services/queryClient';
import { signOut } from '../services/authActions';
import { secureStorage } from '../services/secureStorage';
import { __resetSessionFenceForTests } from '../services/sessionFence';
import { dunningLockoutStore } from '../entitlements/dunning/dunningLockoutStore';
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../hooks/useSettings';
import { useClientStore } from '../store/clientStore';
import { track } from '../lib/analytics';
import * as userCache from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import type { CurrentUser } from '../hooks/useCurrentUser';

configure({ asyncUtilTimeout: 6000 });
jest.setTimeout(60000);

const client = (id: string) => ({ id, email: `${id}@example.com`, role: 'student', name: `Name ${id}`, profile: { onboardingCompleted: true, date_of_birth: '1990-01-01' } }) as unknown as CurrentUser;
const A = client('client-A');
const B = client('client-B');
const COACH = { id: 'coach-C', email: 'coach-C@example.com', role: 'coach', name: 'Name coach-C' } as unknown as CurrentUser;
const A_SETTINGS = { ...DEFAULT_SETTINGS, unit: 'kg', mealsPerDay: 6, waterGoalOz: 120 };

type Reply = 'good' | 'no answer' | 'refused';
interface Sent { route: string; who: string; body: Record<string, unknown> }
let sent: Sent[] = [];
let held: Array<{ route: string; end: (r: Reply) => Promise<void> }> = [];
let slow = false;
let noSignal = false;
/** What the server has, by person. */
let lists: Record<string, Array<{ id: string; name: string; quantity: number; is_checked: boolean; added_at: string }>> = {};
let logged: Array<{ who: string; food: unknown; key: unknown }> = [];
let glasses: Array<{ who: string; key: unknown; id: string; amount_ml: number }> = [];
const goals: Record<string, number> = { 'client-A': 120, 'client-B': 64 };
const row = (id: string, name: string) => ({ id, name, quantity: 1, is_checked: false, added_at: '2026-12-22T10:00:00Z' });

function serve(route: string, who: string, body: Record<string, unknown>): [number, unknown] {
  if (route === 'GET /auth/me') return [200, who === 'client-A' ? A : who === 'client-B' ? B : COACH];
  if (route === 'GET /coach/onboarding') return [200, { is_complete: true }];
  if (route === 'GET /me/first-win/status') return [200, { completed: true }];
  if (route === 'GET /profile') return [200, { water_goal_oz: goals[who] }];
  if (route === 'GET /lists/grocery') return [200, (lists[who] ?? []).map((r) => ({ ...r }))];
  if (route === 'GET /lists/shopping') return [200, []];
  if (route === 'GET /notifications/preferences') return [200, {}];
  if (route.startsWith('GET /log/daily')) return [200, { entries: [] }];
  if (route.startsWith('GET /nutrition/water')) { const mine = glasses.filter((g) => g.who === who); return [200, { total_ml: mine.reduce((n, g) => n + g.amount_ml, 0), logs: mine }]; }
  const item = /^PATCH \/lists\/items\/(.+)$/.exec(route);
  if (item) { const mine = (lists[who] ?? []).find((r) => r.id === item[1]); if (!mine) return [404, {}]; Object.assign(mine, body); return [200, mine]; }
  if (route.startsWith('DELETE /log/food/')) return [200, {}];
  if (route === 'PATCH /notifications/preferences' || route === 'PUT /profile' || route === 'PATCH /users/me/push-token') return [200, {}];
  if (route === 'POST /foods') return [200, { id: `food-of-${who}` }];
  if (route === 'POST /log/food') { if (!who) return [401, {}]; logged.push({ who, food: body.food_item_id, key: body.client_uuid }); return [200, { id: `entry-${logged.length}` }]; }
  if (route === 'POST /nutrition/water') {
    if (!who) return [401, {}];
    const old = glasses.find((g) => g.key === body.client_uuid);
    if (old && old.who !== who) return [404, { message: 'Entry not found' }];
    const glass = old ?? { who, key: body.client_uuid, id: `glass-${glasses.length + 1}`, amount_ml: Number(body.amount_ml) };
    if (!old) glasses.push(glass);
    return [200, glass];
  }
  return [404, {}];
}
let expired = '';
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const adapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url}`;
  const token = String(config.headers?.Authorization ?? '').replace('Bearer jwt-', '');
  const who = token.replace('-renewed', '');
  const body = (typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? {}) as Record<string, unknown>;
  sent.push({ route, who: token, body });
  const fail = (status?: number, data: unknown = {}): never => {
    const response = status ? ({ data, status, statusText: '', headers: {}, config } as AxiosResponse) : undefined;
    throw new AxiosError(status ? `Request failed with status code ${status}` : 'Network Error', status ? 'ERR_BAD_REQUEST' : 'ERR_NETWORK', config, {}, response);
  };
  if (route === 'GET /renew' && token === expired) return fail(401);
  if (route === 'GET /renew') return { data: {}, status: 200, statusText: '', headers: {}, config };
  if (route === 'GET /refused') return fail(401);
  let reply: Reply = noSignal ? 'no answer' : 'good';
  if (slow && !route.startsWith('GET ')) reply = await new Promise<Reply>((yes) => { held.push({ route, end: async (r) => { await act(async () => yes(r)); await settle(); } }); });
  if (reply === 'no answer') return fail();
  if (reply === 'refused') return fail(400, { message: 'No' });
  const [status, data] = serve(route, who, body);
  return status < 300 ? { data, status, statusText: '', headers: {}, config } : fail(status, data);
};

async function signsIn(user: CurrentUser) {
  await secureStorage.setItem('supabase_token', `jwt-${user.id}`);
  await secureStorage.setItem('supabase_refresh_token', `refresh-${user.id}`);
  await userCache.setUserCache(user);
  await act(async () => authEvents.emit());
}
const open = () => render(<ThemeProvider><QueryClientProvider client={queryClient}><RootNavigator /></QueryClientProvider></ThemeProvider>);
type View = Awaited<ReturnType<typeof open>>;
const settingsOnPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? 'null');
const writes = () => sent.filter((s) => !s.route.startsWith('GET '));
const MEAL = 'Log this meal: Soup';

let box: jest.SpyInstance;
let spoken: jest.SpyInstance;
const quiet = () => {
  box.mockClear(); spoken.mockClear(); jest.mocked(track).mockClear();
  for (const f of [Haptics.selectionAsync, Haptics.impactAsync, Haptics.notificationAsync]) jest.mocked(f).mockClear();
};
const heardOrFelt = () => ({
  boxes: box.mock.calls.length, spoken: spoken.mock.calls.length, counted: jest.mocked(track).mock.calls.length,
  felt: [Haptics.selectionAsync, Haptics.impactAsync, Haptics.notificationAsync].reduce((n, f) => n + jest.mocked(f).mock.calls.length, 0),
});
const NOTHING = { boxes: 0, spoken: 0, counted: 0, felt: 0 };

const oldAdapter = api.defaults.adapter;
beforeEach(async () => {
  jest.clearAllMocks();
  await signOut(); // whatever the case before left in memory
  await AsyncStorage.clear();
  queryClient.clear();
  for (const k of Object.keys(mockSecure)) delete mockSecure[k];
  api.defaults.adapter = adapter;
  __resetSessionFenceForTests();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: new Error('refused') }) as never);
  __setSignOutForTests(signOut);
  dunningLockoutStore.__resetForTests();
  lists = { 'client-A': [row('a1', 'Oats'), row('a2', 'Milk'), row('a3', 'Eggs')], 'client-B': [row('b1', 'Rice')] };
  [sent, held, logged, glasses, slow, noSignal, expired] = [[], [], [], [], false, false, ''];
  box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  spoken = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });
afterAll(() => { api.defaults.adapter = oldAdapter; __resetRefreshStateForTests(); });

/** The first person's morning on a slow line: three groceries, a switch, a planned meal (two requests), a glass of water. */
async function theFirstPersonActs() {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(A_SETTINGS));
  await signsIn(A);
  const view = await open();
  await view.findByTestId('nav-client');
  await view.findByText('Oats');
  await waitFor(() => expect(view.getByText('120')).toBeTruthy());
  slow = true;
  for (const name of ['Oats', 'Milk', 'Eggs']) { await fireEvent.press(view.getByLabelText(`Check ${name}`)); await settle(); }
  await fireEvent(view.getByLabelText('Summary emails'), 'valueChange', false);
  await fireEvent.press(view.getByLabelText(MEAL));
  await act(async () => { void useClientStore.getState().logWater(A.id, '', 8, true); });
  await settle(60);
  expect(held.map((h) => h.route).sort()).toEqual([
    'PATCH /lists/items/a1', 'PATCH /lists/items/a2', 'PATCH /lists/items/a3', 'PATCH /notifications/preferences', 'POST /foods', 'POST /nutrition/water',
  ]);
  slow = false; // what is on its way still waits; the sign-out's own requests are answered
  return view;
}
const LEAVE: Array<[string, () => Promise<void>]> = [
  ['signs out', () => act(async () => { await signOut(); })],
  ['is signed out by a refused session', () => act(async () => { await api.get('/refused').catch(() => undefined); })],
];
const lateAnswers = async (replies: Reply[]) => { const all = held.splice(0); for (const [i, h] of all.entries()) await h.end(replies[i % replies.length]); };

describe.each(LEAVE)('the first person %s with everything still on its way', (_way, leave) => {
  it.each<[string, Reply[]]>([['all good', ['good']], ['none answered', ['no answer']], ['all refused', ['refused']], ['mixed', ['good', 'no answer', 'refused']]])(
    'the next client sees, hears and keeps only their own, and everything of their own works; late answers: %s', async (_what, replies) => {
      const view = await theFirstPersonActs();
      await leave();
      await view.findByTestId('nav-auth');
      expect(await settingsOnPhone()).toBeNull();
      await signsIn(B);
      await view.findByText('Rice');
      await waitFor(() => expect(view.getByText('64')).toBeTruthy());
      await settle();
      sent = [];
      quiet();
      await lateAnswers(replies);
      expect(heardOrFelt()).toEqual(NOTHING);
      expect(writes()).toEqual([]); // the second request of the meal never goes out
      expect(logged).toEqual([]);
      for (const name of ['Oats', 'Milk', 'Eggs']) expect(view.queryByText(name)).toBeNull();
      expect(view.queryByText(/Added to today/)).toBeNull();
      expect(await settingsOnPhone()).toEqual({ ...DEFAULT_SETTINGS, waterGoalOz: 64 });
      expect(useClientStore.getState().loadError).toBeNull();
      expect(useClientStore.getState().waterOz).toBe(0);
      // The same glass, the same meal, a tick and the same switch by the next person: all of it works at the first try.
      const before = glasses.length;
      await act(async () => { await useClientStore.getState().logWater(B.id, '', 8, true); });
      expect(glasses.slice(before).map((g) => g.who)).toEqual(['client-B']);
      expect(useClientStore.getState().loadError).toBeNull();
      expect(useClientStore.getState().waterOz).toBe(8);
      await fireEvent.press(view.getByLabelText(MEAL));
      await view.findByText("Added to today's lunch.");
      expect(logged.map((l) => [l.who, l.food])).toEqual([['client-B', 'food-of-client-B']]);
      await fireEvent.press(view.getByLabelText('Check Rice'));
      await waitFor(() => expect(lists['client-B'][0].is_checked).toBe(true));
      await fireEvent(view.getByLabelText('Summary emails'), 'valueChange', false);
      await settle();
      expect(await settingsOnPhone()).toEqual({ ...DEFAULT_SETTINGS, waterGoalOz: 64, weeklySummary: false });
      // Closed and opened again with no signal: only what this phone kept is drawn.
      await settle(1200);
      await view.unmount();
      noSignal = true;
      const again = await open();
      await again.findByTestId('nav-client');
      await settle(100);
      expect(['Oats', 'Milk', 'Eggs'].filter((name) => again.queryByText(name))).toEqual([]);
      expect(again.queryByText('Rice')).not.toBeNull();
      expect(again.queryByText('64')).not.toBeNull();
      expect(again.queryByText('120')).toBeNull();
    });

  it.each([['the coach', COACH, 'nav-coach'], ['nobody', null, 'nav-auth']] as const)('then %s: nothing is shown, felt, spoken, counted, sent or kept', async (_who, next, page) => {
    const view = await theFirstPersonActs();
    await leave();
    await view.findByTestId('nav-auth');
    if (next) await signsIn(next);
    await view.findByTestId(page);
    await settle();
    sent = [];
    quiet();
    await lateAnswers(['no answer', 'good', 'refused']);
    expect(heardOrFelt()).toEqual(NOTHING);
    expect(writes()).toEqual([]);
    expect(logged).toEqual([]);
    expect(await settingsOnPhone()).toBeNull();
    expect(queryClient.getQueryData(['lists', 'grocery'])).toBeUndefined();
  });

  it('then the same person again, before the answers: nothing is said, what the server has is read, no button is locked', async () => {
    const view = await theFirstPersonActs();
    await leave();
    await view.findByTestId('nav-auth');
    await signsIn(A);
    await view.findByText('Oats');
    await settle();
    quiet();
    sent = [];
    await lateAnswers(['good']);
    expect(heardOrFelt()).toEqual(NOTHING);
    expect(writes()).toEqual([]);
    expect(await settingsOnPhone()).toEqual({ ...DEFAULT_SETTINGS, waterGoalOz: 120 }); // the sign-out took the rest, as on main
    await fireEvent.press(view.getByLabelText(MEAL));
    await view.findByText("Added to today's lunch.");
    expect(logged.map((l) => l.who)).toEqual(['client-A']);
  });
});

it('one person alone, a whole day on a slow line: every tick, switch, meal and glass ends as before, and no button stays locked', async () => {
  const view = await theFirstPersonActs();
  await fireEvent.press(view.getByLabelText('Decrease water goal')); // while the switch still waits
  await settle();
  // A coach code is added and the token is renewed while all of it is on its way.
  await act(async () => authEvents.emit());
  __setRefreshSessionForTests(async () => ({ data: { session: { access_token: 'jwt-client-A-renewed', refresh_token: 'refresh-2' } }, error: null }) as never);
  expired = 'client-A';
  await act(async () => { await api.get('/renew'); });
  await settle();
  expect(view.queryByTestId('nav-client')).not.toBeNull();
  sent = [];
  quiet();
  held.sort((a, b) => Number(b.route === 'POST /nutrition/water') - Number(a.route === 'POST /nutrition/water')); // the glass is stored before the meal reads the day again
  await lateAnswers(['good']);
  await view.findByText("Added to today's lunch.");
  expect(logged).toEqual([{ who: 'client-A', food: 'food-of-client-A', key: expect.any(String) }]);
  expect(writes().map((s) => [s.route, s.who])).toEqual([['POST /log/food', 'client-A-renewed']]);
  for (const name of ['Oats', 'Milk', 'Eggs']) expect(view.queryByLabelText(`Uncheck ${name}`)).not.toBeNull();
  expect(await settingsOnPhone()).toEqual({ ...A_SETTINGS, waterGoalOz: 110, weeklySummary: false });
  expect(view.queryByText('110')).not.toBeNull();
  expect(useClientStore.getState().waterOz).toBe(8);
  expect(heardOrFelt()).toMatchObject({ boxes: 0, counted: 1 });
  expect(heardOrFelt().felt).toBeGreaterThan(0);

  // The afternoon: the same things, and none of it is answered.
  await fireEvent.press(view.getByLabelText(/^Undo, remove Soup/));
  await view.findByText("Removed from today's lunch.");
  slow = true;
  await fireEvent.press(view.getByLabelText(MEAL));
  await fireEvent.press(view.getByLabelText('Uncheck Milk'));
  await fireEvent(view.getByLabelText('Summary emails'), 'valueChange', true);
  await act(async () => { void useClientStore.getState().logWater(A.id, '', 8, true); });
  await settle(60);
  slow = false;
  const waiting = held.map((h) => h.route);
  await lateAnswers(['no answer']);
  expect(waiting).toEqual(expect.arrayContaining(['POST /foods', 'PATCH /lists/items/a2', 'PATCH /notifications/preferences', 'POST /nutrition/water']));
  expect(view.queryByLabelText('Uncheck Milk')).not.toBeNull(); // rolled back
  expect((await settingsOnPhone()).weeklySummary).toBe(false);
  expect(useClientStore.getState().waterOz).toBe(8);
  expect(useClientStore.getState().loadError).toMatch(/was not saved/);

  // The evening, good again: nothing is locked, and the glass that was lost goes out with its own key.
  const lost = sent.filter((s) => s.route === 'POST /nutrition/water').at(-1)?.body.client_uuid;
  await fireEvent.press(view.getByLabelText('Uncheck Milk'));
  await fireEvent(view.getByLabelText('Summary emails'), 'valueChange', true);
  await act(async () => { await useClientStore.getState().logWater(A.id, '', 8, true); });
  await settle(60);
  expect(lists['client-A'][1].is_checked).toBe(false);
  expect(await settingsOnPhone()).toEqual({ ...A_SETTINGS, waterGoalOz: 110 });
  expect(sent.filter((s) => s.route === 'POST /nutrition/water').at(-1)?.body.client_uuid).toBe(lost);
  expect(useClientStore.getState().waterOz).toBe(16);
  expect(useClientStore.getState().loadError).toBeNull();
});

it.each<[Reply]>([['no answer'], ['refused']])('one person: "Log this meal" that fails (%s) says so and is free again; the next tap logs it once', async (reply) => {
  await signsIn(A);
  const view = await open();
  await view.findByText('Oats');
  for (const [i, route] of ['POST /foods', 'POST /log/food'].entries()) {
    slow = true;
    await fireEvent.press(view.getByLabelText(MEAL));
    await settle(60);
    if (i === 1) await held.shift()?.end('good');
    expect(held.map((h) => h.route)).toEqual([route]);
    slow = false;
    await lateAnswers([reply]);
    expect(view.queryByText(/not added|Cannot reach|connection|No$/i)).not.toBeNull();
    expect(view.getByLabelText(MEAL).props.accessibilityState).toMatchObject({ disabled: false, busy: false });
  }
  await fireEvent.press(view.getByLabelText(MEAL));
  await view.findByText("Added to today's lunch.");
  const keys = sent.filter((s) => s.route === 'POST /log/food').map((s) => s.body.client_uuid);
  expect(keys).toHaveLength(2);
  expect(keys[0] === keys[1]).toBe(reply === 'no answer');
  expect(logged).toHaveLength(1);
});
