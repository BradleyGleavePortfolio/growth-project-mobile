/**
 * TOUR-CARDS-C-M (sheet 49): Roman's tips on the real app: the real ClientNavigator, its six pages, the tour store with its
 * copy on the phone, the saved user and the reads. Only the account's answers are ours, and the pages nobody opens here are
 * stubs. What the one card does by itself is in components/tour/__tests__/tourTip.test.tsx.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, Dimensions, ScrollView, Text, type AppStateStatus } from 'react-native';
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
jest.mock('expo-notifications', () => ({ ...({
  unregisterForNotificationsAsync: jest.fn(async () => undefined),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'mock-notif-id'),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3, LOW: 2, MIN: 1 },
}), getPermissionsAsync: async () => ({ status: 'undetermined', canAskAgain: true }) }));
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
const { markSeen, restartTour, useTourStore } = require('../../tour/tourStore');
const { useMacroDisplayStore } = require('../../macros/macroDisplayStore');
require('../../screenshots/mockAdapter').installAxiosMockAdapter();
const anyRead = api.defaults.adapter;

type Tour = { skipped: boolean; seen: string[] };
type Person = { id: string; role: string; name: string; firstName: string; email: string; coach_id?: string; profile: object };
const MAYA: Person = { id: 'u1', role: 'student', name: 'Maya Hart', firstName: 'Maya', email: 'maya@example.com', coach_id: 'c1', profile: { onboardingCompleted: true } };
const ANA: Person = { ...MAYA, id: 'u2', name: 'Ana Silva', firstName: 'Ana', email: 'ana@example.com', coach_id: 'c2' };
const WORKSPACE = '00000001-0000-4000-8000-000000000000';
const SPACE = { id: '00000003-0000-4000-8000-000000000000', workspace_id: WORKSPACE, name: 'Everyone', is_default: true, kind: 'chat', member_count: 4, my_role: 'client' };

/** The server: each account's tour (the three pages are over, unless a case says otherwise), and who is signed in. `held` keeps the answer about the tour back, `routines` the one Train waits for. */
let server: { tours: Record<string, Tour>; who: Person; coach: unknown; held: Promise<void> | null; routines: Promise<void> | null; up: boolean; macros: unknown; workouts?: unknown[] };
const tour = (id = server.who.id) => (server.tours[id] ??= { skipped: false, seen: ['story'] });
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
  if (url === '/routines') await server.routines;
  if (url === '/assignments/me' && server.workouts) return answer(server.workouts);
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
/** The title of the page of Roman's story that stands over the tabs. */
const story = () => { const over = screen.queryByTestId('tour-story'); return over && within(over).getByRole('header').props.children; };
/** Next, Next, Start, each a moment after the page came up; says the titles. */
const readStory = async () => { const titles: string[] = []; for (const word of ['Next', 'Next', 'Start']) { titles.push(story()); await settle(450); await press(word); } return titles; };
const PAGES = ['Welcome, Maya. I am Roman.', 'Sam and Roman', 'One thing at a time'];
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
  server = { tours: {}, who: MAYA, coach: { id: 'c1', name: 'Sam Carter' }, held: null, routines: null, up: true, macros: null };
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


const asked = () => !!screen.queryByTestId('push-permission-card', { includeHiddenElements: true });
const front = () => act(async () => { appState.forEach((h) => h('active')); });

describe('LO: Jordan on the first day', () => {
  beforeEach(() => { server.tours.u1 = { skipped: false, seen: [] }; });

  it.each([[1000, true], [4000, false], [9000, false]] as const)('B1 the answer comes after %s ms', async (late, inTime) => {
    let answer = () => {};
    server.held = new Promise<void>((r) => { answer = r; });
    await open();
    const before = [story(), asked(), tips()];
    const then = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(then + late);
    await act(async () => answer());
    await settle(100);
    now.mockRestore();
    const first = story();
    if (inTime) {
      expect([before, first]).toEqual([[null, false, []], PAGES[0]]);
      expect(await readStory()).toEqual(PAGES);
    } else {
      const day = [first, asked(), await walk(), asked()];
      await front();
      await settle();
      day.push(story(), asked());
      expect([before, day]).toEqual([[null, false, []], [null, false, [], false, null, false]]);
      server.held = null;
      await close();
      await open();
      expect(await readStory()).toEqual(PAGES);
    }
    await settle(100);
    expect([story(), asked()]).toEqual([null, true]); // the question for notifications comes with Home
    expect(await walk()).toEqual(ALL.map((id) => SAM[id]));
  });

  it('B2 a push is tapped while page 2 stands: page 2 stays, and that chat is there after Start', async () => {
    await open();
    await settle(450);
    await press('Next');
    await act(async () => { navigation.navigate('Home', { screen: 'Messages' }); });
    await settle();
    expect(story()).toBe(PAGES[1]);
    await settle(450);
    await press('Next');
    await settle(450);
    await press('Start');
    expect([story(), navigation.getCurrentRoute()?.name, tips()]).toEqual([null, 'Messages', []]);
  });

  it('B3 the phone another client used an hour ago: own name, own coach, own tips; and the first one is asked nothing again', async () => {
    await open();
    await readStory();
    await close();
    server.coach = { id: 'c2', name: 'Noah Lind' };
    server.tours.u2 = { skipped: false, seen: [] };
    await open(ANA);
    expect(await readStory()).toEqual(['Welcome, Ana. I am Roman.', 'Noah and Roman', 'One thing at a time']);
    expect((await walk(['train']))[0]).toContain("Noah's workouts");
    await close();
    server.coach = { id: 'c1', name: 'Sam Carter' };
    await open(MAYA);
    expect([story(), await walk(['train'])]).toEqual([null, [SAM.train]]);
  });

  it('B4 without a coach: pages without one, then own tips, and the words of the question name no coach', async () => {
    server.coach = null;
    await open({ ...MAYA, coach_id: undefined });
    expect(await readStory()).toEqual([PAGES[0], 'Start on your own', PAGES[2]]);
    await settle(100);
    expect([asked(), !!screen.queryByText('Turn on notifications for reminders you set in the app.', { includeHiddenElements: true })]).toEqual([true, true]);
  });
});
