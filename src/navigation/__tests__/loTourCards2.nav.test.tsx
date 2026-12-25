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
const { restartTour, useTourStore } = require('../../tour/tourStore');
const { useMacroDisplayStore } = require('../../macros/macroDisplayStore');
require('../../screenshots/mockAdapter').installAxiosMockAdapter();
const anyRead = api.defaults.adapter;

type Tour = { skipped: boolean; seen: string[] };
type Person = { id: string; role: string; name: string; firstName: string; email: string; coach_id?: string; profile: object };
const MAYA: Person = { id: 'u1', role: 'student', name: 'Maya Hart', firstName: 'Maya', email: 'maya@example.com', coach_id: 'c1', profile: { onboardingCompleted: true } };
const ANA: Person = { ...MAYA, id: 'u2', name: 'Ana Silva', firstName: 'Ana', email: 'ana@example.com', coach_id: 'c2' };
const WORKSPACE = '00000001-0000-4000-8000-000000000000';
const SPACE = { id: '00000003-0000-4000-8000-000000000000', workspace_id: WORKSPACE, name: 'Everyone', is_default: true, kind: 'chat', member_count: 4, my_role: 'client' };

/** The server: each account's tour, and who is signed in. `held` keeps the answer about the tour back, `routines` the one Train waits for. */
let server: { tours: Record<string, Tour>; who: Person; coach: unknown; held: Promise<void> | null; routines: Promise<void> | null; up: boolean; macros: unknown };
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
  if (url === '/routines') await server.routines;
  if (/meal/.test(url)) await heldPlan;
  const read = await anyRead(config);
  if (read.status === 404) throw Object.assign(new Error(`no answer for ${url}`), { isAxiosError: true, config, response: { status: 404, data: {}, headers: {} } });
  return read;
};

let heldPlan: Promise<void> | null = null;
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

/** Second look of audit LO: attacks, not for the pull request. */
const AREA: Record<Id, string> = {
  train: 'workout-scroll', food: 'log-screen-scroll', calendar: 'calendar-week-scroll', you: 'you-screen-scroll', community: 'community-home-list', home: 'home-scroll',
};
const TOP = { y: 0, animated: false };
const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;
const leftAt = async (id: Id, y: number) => {
  await fireEvent.scroll(screen.getByTestId(AREA[id]), {
    nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 2400 }, layoutMeasurement: { width: 390, height: 780 } },
  });
  await settle();
  scrollTo.mockClear();
};
const moves = () => scrollTo.mock.calls.flatMap(([to], i) => {
  const id = ALL.find((one) => AREA[one] === (scrollTo.mock.contexts[i] as ScrollView).props.testID);
  return id ? [[id, to]] : [];
});
const front = async () => { await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); }); await settle(); };
const say = (line: string) => process.stdout.write(`LO2| ${line}\n`);

describe('where the card stands at the top of its page', () => {
  const ways: [string, Person, readonly Id[]][] = [
    ['coached', MAYA, ALL],
    ['alone', { ...MAYA, coach_id: undefined }, ['train', 'food', 'calendar', 'you']],
  ];
  for (const fontScale of [1, 1.3, 2]) for (const [name, who, ids] of ways) {
    it.each(ids)(`${name} at ${fontScale}: %s, on a phone of 375 by 667`, async (id) => {
      const phone = { width: 375, height: 667, scale: 2, fontScale };
      Dimensions.set({ window: phone, screen: phone });
      tour(who.id).seen = id === 'home' ? ['train'] : [];
      await open(who);
      if (id === 'home') await go('train');
      await go(id);
      let page = screen.getByTestId(`tour-tip-${id}`);
      while (page.parent?.type && !/^RNSScreen/.test(page.parent.type)) page = page.parent;
      const laid = onPhone([page as unknown as Part], { width: 375, height: 667 - 84, fontScale, insets: { top: 0, bottom: 0, left: 0, right: 0 } });
      const at = (testID: string) => laid.find((p) => p.part.props.testID === testID)!;
      const card = at(`tour-tip-${id}`); const room = at(AREA[id]); const ok = at('tour-tip-ok');
      const foot = room.y + room.height;
      say(`${name} ${fontScale} ${id}: card ${Math.round(card.y)} to ${Math.round(card.y + card.height)}, "Got it" ends ${Math.round(ok.y + ok.height)}, room ${Math.round(room.y)} to ${Math.round(foot)}, in sight ${Math.round(Math.min(foot, card.y + card.height) - card.y)} of ${Math.round(card.height)}`);
      if (fontScale <= 1.3) expect({ begins: card.y >= room.y, seen: Math.min(foot, card.y + card.height) - card.y >= 80 }).toEqual({ begins: true, seen: true });
    });
  }
});

describe('when a page moves', () => {
  it('Food, moved down on its grey bars while the plan loads: at its top as the day comes with its tip', async () => {
    let loaded = () => {};
    heldPlan = new Promise<void>((r) => { loaded = r; });
    await open();
    await go('food');
    expect(tips()).toEqual([]);
    await leftAt('food', 300);
    await act(async () => loaded());
    heldPlan = null;
    await settle();
    expect([tips(), moves()]).toEqual([[SAM.food], [['food', TOP]]]);
  });

  it('the tips come back from another phone while a page stands scrolled: nothing until it is opened again', async () => {
    server.tours.u1 = { skipped: false, seen: ALL.filter((id) => id !== 'home') };
    await open();
    await go('train');
    await leftAt('train', 700);
    server.tours.u1 = { skipped: false, seen: [] };
    await front();
    expect([tips(), moves()]).toEqual([[], []]);
    await go('home');
    await go('train');
    expect([tips(), moves()]).toEqual([[SAM.train], [['train', TOP]]]);
  });

  it('the coach comes, and the name after it, while Home stands scrolled: no tip and no move under the finger, the next visit has it', async () => {
    server.tours.u1 = { skipped: false, seen: ['train', 'food', 'calendar', 'you'] };
    await open({ ...MAYA, coach_id: undefined });
    await leftAt('home', 500);
    server.who = MAYA;
    await act(async () => { await setUserCache(MAYA); });
    await settle();
    await act(async () => { await setUserCache({ ...MAYA, firstName: 'May' }); });
    await settle();
    await front();
    expect([tips(), moves()]).toEqual([[], []]);
    await go('train');
    await go('home');
    expect([tips(), moves()]).toEqual([[SAM.home], [['home', TOP]]]);
  });

  it('a page opened over You and closed again, with its tip done: You stays where it was', async () => {
    await open();
    await go('you');
    await press('Got it');
    await leftAt('you', 900);
    await act(async () => { navigation.navigate('MoreTab', { screen: 'Settings' }); });
    await settle();
    await act(async () => { navigation.goBack(); });
    await settle();
    await front();
    expect([navigation.getCurrentRoute()?.name, tips(), moves()]).toEqual(['MoreIndex', [], []]);
  });

  it('skipped, or seen on the other phone since: a scrolled page stays where it was', async () => {
    await open();
    await go('train');
    await go('food');
    await leftAt('food', 400);
    await go('train');
    server.tours.u1 = { skipped: true, seen: ['train', 'food'] };
    await front();
    scrollTo.mockClear();
    expect(await walk()).toEqual([]);
    expect(moves()).toEqual([]);
  });
});
