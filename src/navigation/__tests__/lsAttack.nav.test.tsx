/**
 * TOUR-CARDS-C-M (sheet 49): Roman's tips on the real app: the real ClientNavigator, its six pages, the tour store with its
 * copy on the phone, the saved user and the reads. Only the account's answers are ours, and the pages nobody opens here are
 * stubs. What the one card does by itself is in components/tour/__tests__/tourTip.test.tsx.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, Dimensions, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { onPhone, type Part } from '../../testSupport/phoneScreen';

process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1'; // the store pictures' answers stand in for every read this file does not name

jest.mock('../../config/featureFlags', () => ({
  featureFlags: {
    ...jest.requireActual('../../config/featureFlags').featureFlags,
    clientTutorial: true, consultationOnboarding: true, romanChat: true, clientHomeRings: true, clientTrainV2: true, foodPlanChecklist: true,
    clientCalendar: true, clientCalendarV2: true, youTabV2: true, communityTab: true, communityHomeV2: true, communityDm: false,
  },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('@sentry/react-native', () => ({
  init: jest.fn(), wrap: <T,>(c: T): T => c, setUser: jest.fn(), captureException: jest.fn(), captureMessage: jest.fn(),
  setTag: jest.fn(), setTags: jest.fn(), setContext: jest.fn(), addBreadcrumb: jest.fn(), withScope: jest.fn(),
}));
jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Automatic: 'automatic', Compatible: 'compatible', Current: 'current' },
  requestCameraPermissionsAsync: jest.fn(), requestMediaLibraryPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(),
}));
jest.mock('../../services/realtime', () => require('../../screenshots/realtimeStub'));
jest.mock('../../api/communityRealtime', () => require('../../screenshots/realtimeStub'));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useMessageOutbox', () => ({ useMessageOutboxDrain: () => {} }));
jest.mock('../../hooks/useServerCoachRefresh', () => ({ useServerCoachRefresh: () => {} }));
jest.mock('../../components/join/JoinPackageHost', () => () => null);
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children, withCommunityTerms: (page: unknown) => page,
}));
/** The payment lock stands in front of the pages it guards. */
let mockLocked = false;
jest.mock('../../entitlements/withProtectedScreen', () => ({
  withProtectedScreen: (Page: React.ComponentType) => function Guarded(props: object) { return mockLocked ? null : <Page {...props} />; },
}));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
const mockHaptic = jest.fn();
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => mockHaptic }) }));

/** The six pages, and Home's two layouts, are real. Settings is its one row that brings the tips back. */
const REAL = ['/client/HomeScreen', '/client/WorkoutScreen', '/client/LogScreen', '/calendar/CalendarWeekScreen', '/client/YouScreen', '/community/CommunityHomeScreen'];
for (const nav of ['ClientNavigator.tsx', 'CommunityNavigator.tsx']) {
  for (const [, page] of fs.readFileSync(path.join(__dirname, '..', nav), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    if (REAL.some((name) => page.endsWith(name))) continue;
    jest.doMock(`../${page}`, () => ({
      ...(page.endsWith('/MoreScreen') ? jest.requireActual(`../${page}`) as object : {}), // You draws its rows
      __esModule: true,
      default: page.endsWith('/client/SettingsScreen')
        ? function Settings() { const Row = require('../../screens/client/settings/ClientTutorialSetting').default; return <Row />; }
        : function Stub() { return <Text>{page}</Text>; },
    }));
  }
}

const api = require('../../services/api').default;
const ClientNavigator = require('../ClientNavigator').default;
const { setUserCache } = require('../../lib/userCache');
const { resetUserScopedStores } = require('../../services/authActions');
const { useTourStore } = require('../../tour/tourStore');
const { useMacroDisplayStore } = require('../../macros/macroDisplayStore');
require('../../screenshots/mockAdapter').installAxiosMockAdapter();
const anyRead = api.defaults.adapter;

type Tour = { skipped: boolean; seen: string[] };
type Person = { id: string; role: string; name: string; firstName: string; email: string; coach_id?: string; profile: object };
const MAYA: Person = { id: 'u1', role: 'student', name: 'Maya Hart', firstName: 'Maya', email: 'maya@example.com', coach_id: 'c1', profile: { onboardingCompleted: true } };
const ANA: Person = { ...MAYA, id: 'u2', name: 'Ana Silva', firstName: 'Ana', email: 'ana@example.com', coach_id: 'c2' };
const WORKSPACE = '00000001-0000-4000-8000-000000000000';
const SPACE = { id: '00000003-0000-4000-8000-000000000000', workspace_id: WORKSPACE, name: 'Everyone', is_default: true, kind: 'chat', member_count: 4, my_role: 'client' };

/** The server: each account's tour, and who is signed in. `held` keeps the answer about the tour back. */
let server: { tours: Record<string, Tour>; who: Person; coach: unknown; held: Promise<void> | null; up: boolean; macros: unknown };
const tour = (id = server.who.id) => (server.tours[id] ??= { skipped: false, seen: [] });
api.defaults.adapter = async (config: { url?: string; method?: string; data?: string }) => {
  const url = String(config.url).split('?')[0];
  const answer = (data: unknown) => ({ data, status: 200, statusText: 'OK', headers: {}, config });
  const { who } = server;
  if (!server.up) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', config });
  if (url === '/users/me/preferences') {
    if (String(config.method).toLowerCase() === 'patch') {
      const sent = JSON.parse(String(config.data)).tour as Partial<Tour> & { restart?: true };
      const before = sent.restart ? { skipped: false, seen: [] } : tour(who.id);
      server.tours[who.id] = { skipped: before.skipped || sent.skipped === true, seen: [...new Set([...before.seen, ...(sent.seen ?? [])])] };
    } else await server.held;
    return answer({ units: 'imperial', tour: { ...tour(who.id) } });
  }
  if (url === '/v1/clients/me/coach') return answer(server.coach);
  if (url === '/me/macros/current') return answer(server.macros);
  if (url === '/community/me') {
    return answer({
      feature_flag_state: 'enabled', workspace_id: WORKSPACE, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: false, community_realtime: false, community_push: false, community_telemetry: false },
    });
  }
  if (url === '/community/cohorts') return answer({ feature_flag_state: 'enabled', cohorts: who.coach_id ? [SPACE] : [] });
  if (url === `/community/workspaces/${WORKSPACE}`) return answer({ id: WORKSPACE, name: "Sam's Strength Club" });
  if (/\/challenges$/.test(url)) return answer({ challenges: [], next_cursor: null });
  const read = await anyRead(config);
  if (read.status === 404) throw Object.assign(new Error(`no answer for ${url}`), { isAxiosError: true, config, response: { status: 404, data: {}, headers: {} } });
  return read;
};

const appState = new Set<(state: AppStateStatus) => void>();
const navigation = createNavigationContainerRef<ParamListBase>();
const settle = (ms = 40) => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, ms / 4)); });
let client: QueryClient;
jest.setTimeout(90000); // six real pages are drawn, some of them twice

/** The app is opened on Home by this person. */
async function open(who: Person = MAYA): Promise<void> {
  server.who = who;
  await setUserCache(who);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer></QueryClientProvider>);
  await settle();
}
/** The app is closed: memory is gone, the phone's storage stays. */
async function close(): Promise<void> {
  await cleanup();
  client?.clear();
  resetUserScopedStores();
}
/** Another phone: nothing of this one is on it. */
const newPhone = async () => { await close(); await AsyncStorage.clear(); };
const TABS = { train: 'WorkoutTab', food: 'Log', calendar: 'CalendarTab', you: 'MoreTab', community: 'CommunityTab', home: 'Home' } as const;
type Id = keyof typeof TABS;
const ALL = Object.keys(TABS) as Id[];
const go = async (id: Id) => { await act(async () => { navigation.navigate(TABS[id]); }); await settle(); };
/** Every tip in the app, drawn or hidden, as "id: sentence". */
const tips = () => ALL.flatMap((id) => screen.queryAllByTestId(`tour-tip-${id}`, { includeHiddenElements: true })
  .map((card) => `${id}: ${within(card).getByText(/^(This is|Ask me) .*\.$/, { includeHiddenElements: true }).props.children}`));
const press = async (label: string) => { await fireEvent.press(screen.getByText(label)); await settle(); };
/** Opens the tabs in this order and says which tips stood there. */
const walk = async (order: Id[] = ALL) => { const met: string[] = []; for (const id of order) { await go(id); met.push(...tips()); } return met; };

const SAM = {
  train: "train: This is Train. Sam's workouts appear here, one day at a time. Quick workout works any time.",
  food: 'food: This is Food. Meals Sam plans for you appear here, ready to log. You can also search for any food.',
  calendar: 'calendar: This is Calendar. Your sessions with Sam and your workouts live here.',
  you: 'you: This is You. Your coach, your plan and Settings live here.',
  community: "community: This is Community. Sam's spaces live here. Read first, and post when you like.",
  home: "home: Ask me about your plan any time. I answer from Sam's guidance.",
};

beforeEach(async () => {
  server = { tours: {}, who: MAYA, coach: { id: 'c1', name: 'Sam Carter' }, held: null, up: true, macros: null };
  mockLocked = false;
  appState.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: (state: AppStateStatus) => void) => {
    appState.add(handler);
    return { remove: () => appState.delete(handler) };
  }) as never);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined); // the pictures' answers name each read they lack
  await AsyncStorage.clear();
  resetUserScopedStores();
});
afterEach(async () => { await close(); jest.restoreAllMocks(); });

describe('LS attack', () => {
  const back = async () => { await act(async () => { navigation.goBack(); }); await settle(); };
  const push = async (tab: string, screenName: string) => { await act(async () => { navigation.navigate(tab, { screen: screenName, initial: false }); }); await settle(); };
  const front = async () => { await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); }); await settle(); };

  it('A1 a notification opens a pushed page of a tab never opened: no tip over it, one on Back, none after', async () => {
    await open();
    await push('MoreTab', 'NotificationSettings');
    expect(tips()).toEqual([]);
    expect(tour().seen).toEqual([]);
    await back();
    expect(tips()).toEqual([SAM.you]);
    await push('MoreTab', 'NotificationSettings');
    await back();
    expect(tips()).toEqual([]);
    expect(tour().seen).toEqual(['you']);
  });

  it('A2 six tabs tapped one after another without a pause: never two at once, none twice', async () => {
    await open();
    const most: number[] = [];
    for (const id of ALL) { await act(async () => { navigation.navigate(TABS[id]); }); most.push(tips().length); }
    await settle();
    expect(Math.max(...most)).toBeLessThanOrEqual(1);
    const met = tour().seen.slice();
    const again = (await walk()).map((t) => t.split(':')[0]);
    expect(again.filter((id) => met.includes(id) && id !== 'home')).toEqual([]);
    expect(new Set(tour().seen)).toEqual(new Set(ALL));
    expect(await walk()).toEqual([]);
  });

  it('A3 the app goes to the back and comes again while the Skip sheet is open: the sheet stays, and Skip works', async () => {
    await open();
    await go('train');
    await press('Skip tips');
    await front();
    expect(!!screen.queryByText('Skip the tips?')).toBe(true);
    await fireEvent.press(within(screen.getByText('Skip the tips?').parent!).getByText('Skip tips'));
    await settle();
    expect(tour().skipped).toBe(true);
    expect(await walk()).toEqual([]);
  });

  it('A4 Skip with no connection, the app closed twice: no tip, and the account hears of it once there is one', async () => {
    await open();
    await go('train');
    server.up = false;
    await press('Skip tips');
    await fireEvent.press(within(screen.getByText('Skip the tips?').parent!).getByText('Skip tips'));
    await settle();
    await close();
    await open();
    expect(await walk()).toEqual([]);
    await close();
    server.up = true;
    await open();
    expect(tour().skipped).toBe(true);
    expect(await walk()).toEqual([]);
  });

  it('A5 the session ends by itself while a card stands, then another person signs in: the card is gone, the next has own tips', async () => {
    await open();
    await go('train');
    expect(tips()).toEqual([SAM.train]);
    await act(async () => { resetUserScopedStores(); });
    await settle();
    expect(tips()).toEqual([]);
    await cleanup();
    client.clear();
    server.coach = { id: 'c2', name: 'Kim Lee' };
    await open(ANA);
    expect((await walk(['train', 'food'])).map((t) => t.split(':')[0])).toEqual(['train', 'food']);
    expect(server.tours).toMatchObject({ u1: { seen: ['train'], skipped: false }, u2: { skipped: false } });
  });

  it('A6 "Show the tips again" twice, with no connection in between, then Skip: Skip is the last word', async () => {
    server.tours.u1 = { skipped: true, seen: [...ALL] };
    await open();
    server.up = false;
    for (let i = 0; i < 2; i++) {
      await act(async () => { navigation.navigate('MoreTab', { screen: 'Settings', initial: false }); });
      await settle();
      await fireEvent.press(screen.getByLabelText('Show the tips again'));
      await settle();
    }
    await go('food');
    expect(tips().map((t) => t.split(':')[0])).toEqual(['food']);
    await press('Skip tips');
    await fireEvent.press(within(screen.getByText('Skip the tips?').parent!).getByText('Skip tips'));
    await settle();
    server.up = true;
    await front();
    expect(tour()).toMatchObject({ skipped: true });
    expect(await walk()).toEqual([]);
  });

  it('A7 Community: the Home half left and entered again while its card stands, then Got it: not again', async () => {
    await open();
    await go('community');
    expect(tips()).toEqual([SAM.community]);
    await press('Got it');
    await go('train');
    await go('community');
    expect(tips()).toEqual([]);
  });

  it('A8 two taps on Got it in one moment do nothing else', async () => {
    await open();
    await go('calendar');
    const ok = screen.getByTestId('tour-tip-ok');
    await act(async () => { ok.props.onClick?.({ stopPropagation() {}, preventDefault() {} }); ok.props.onClick?.({ stopPropagation() {}, preventDefault() {} }); });
    await settle();
    expect(tips()).toEqual([]);
    expect(navigation.getCurrentRoute()?.name).toBe('CalendarHome');
  });

  it('A9 the answer comes on the second page: Train gets its tip only on its next visit, none is lost', async () => {
    let answer = () => {};
    server.held = new Promise<void>((r) => { answer = r; });
    await open();
    await go('train');
    await push('WorkoutTab', 'ExerciseLibrary').catch(() => undefined);
    await act(async () => answer());
    await settle();
    await go('food');
    expect(tips()).toEqual([SAM.food]);
    expect(tour().seen).toEqual(['food']);
  });
});
