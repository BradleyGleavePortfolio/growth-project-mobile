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
import * as Notifications from 'expo-notifications';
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

/** The server: each account's tour (the three pages are over, unless a case says otherwise), and who is signed in. `held` keeps the answer about the tour back, `planned` the coach's workouts Train waits for, `routines` what stands under them. */
let server: { tours: Record<string, Tour>; who: Person; coach: unknown; held: Promise<void> | null; planned: Promise<void> | null; routines: Promise<void> | null; up: boolean; macros: unknown; workouts?: unknown[] };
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
  if (url === '/assignments/me') await server.planned;
  if (url === '/assignments/me' && server.workouts) return answer(server.workouts);
  const read = await anyRead(config);
  if (read.status === 404) throw Object.assign(new Error(`no answer for ${url}`), { isAxiosError: true, config, response: { status: 404, data: {}, headers: {} } });
  return read;
};

/** What the phone says of alerts. Home asks for them first, and its tip waits for the answer (MSG-TIME-M): the cases below are of a phone that has its yes, unless they say otherwise. */
const alerts = Notifications.getPermissionsAsync as jest.Mock;
const ASKED = { status: 'granted', canAskAgain: true };
const NEVER_ASKED = { status: 'undetermined', canAskAgain: true };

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
  train: "train: This is Train. Sam's workouts appear here, one day at a time. Start your own workout any time.",
  food: 'food: This is Food. Meals Sam plans for you appear here, ready to log. You can also search for any food.',
  calendar: 'calendar: This is Calendar. Your sessions with Sam and your workouts live here.',
  you: 'you: This is You. Your coach, your plan and Settings live here.',
  community: "community: This is Community. Sam's spaces live here. Read first, and post when you like.",
  home: "home: Ask me about your plan any time. I answer from Sam's guidance.",
};

beforeEach(async () => {
  server = { tours: {}, who: MAYA, coach: { id: 'c1', name: 'Sam Carter' }, held: null, planned: null, routines: null, up: true, macros: null };
  mockLocked = false;
  alerts.mockResolvedValue(ASKED);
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

describe('a client with a coach, new on this phone', () => {
  it('meets one tip on each of the six tabs, and none of them twice, also after the app was closed', async () => {
    await open();
    expect(tips()).toEqual([]); // Home's comes after another one
    expect(await walk()).toEqual(ALL.map((id) => SAM[id]));
    expect(tour().seen).toEqual(['story', ...ALL]);
    expect(await walk()).toEqual([]);
    await close();
    await open();
    expect(await walk()).toEqual([]);
  });

  it('a tip leaves on "Got it", on leaving the tab, and when another page is opened over it; it does not come back', async () => {
    await open();
    await go('train');
    await press('Got it');
    expect(tips()).toEqual([]);
    await go('food');
    expect(tips()).toEqual([SAM.food]);
    await go('train');
    expect(tips()).toEqual([]);
    await go('food');
    expect(tips()).toEqual([]);
    await go('you');
    expect(tips()).toEqual([SAM.you]);
    await act(async () => { navigation.navigate('MoreTab', { screen: 'NotificationSettings' }); });
    await settle();
    expect(tips()).toEqual([]);
    await act(async () => { navigation.goBack(); });
    await settle();
    expect(tips()).toEqual([]);
  });

  it('closed on a tab that still shows its tip, before the account heard of it: the tip is over', async () => {
    await open();
    server.up = false;
    await go('train');
    expect(tips()).toEqual([SAM.train]);
    await close();
    server.up = true;
    await open();
    expect(tour().seen).toEqual(['story', 'train', 'home']); // and Home, where the app opens, has its own now
    await go('train');
    expect(tips()).toEqual([]);
  });

  it('"Skip tips" on the second one: "Keep going" goes back to it, "Skip tips" ends all of them on every phone', async () => {
    await open();
    await go('train');
    await go('food');
    await press('Skip tips');
    expect(screen.getByText('Skip the tips?')).toBeTruthy();
    expect(screen.getByText('They will not come back on their own. You can see them again in Settings.')).toBeTruthy();
    await press('Keep going');
    expect(screen.queryByText('Skip the tips?')).toBeNull();
    expect(tips()).toEqual([SAM.food]);
    await press('Skip tips');
    await fireEvent.press(screen.getAllByText('Skip tips').pop()!);
    await settle();
    expect(tips()).toEqual([]);
    expect(tour()).toEqual({ skipped: true, seen: ['story', 'train', 'food'] });
    expect(await walk()).toEqual([]);
    await newPhone();
    await open();
    expect(await walk()).toEqual([]);
  });

  it('a second phone of the same account shows only the ones not met yet', async () => {
    await open();
    await walk(['train', 'food', 'calendar']);
    await newPhone();
    await open();
    expect(await walk()).toEqual([SAM.you, SAM.community, SAM.home]);
  });

  it('skipped on another phone while this one lay in the pocket: the next page has none', async () => {
    await open();
    await go('train');
    server.tours.u1 = { skipped: true, seen: ['train'] };
    await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); });
    await settle();
    expect(tips()).toEqual([SAM.train]); // the one that stands there does not jump away under a finger
    expect(await walk(['food', 'calendar', 'you'])).toEqual([]);
  });

  it('"Show the tips again" in Settings: Home with the three pages first, and then each tab has its tip once more', async () => {
    server.tours.u1 = { skipped: true, seen: ['story', ...ALL] };
    await open();
    expect(await walk()).toEqual([]);
    await act(async () => { navigation.navigate('Home', { screen: 'Messages' }); });
    await act(async () => { navigation.navigate('MoreTab', { screen: 'Settings', initial: false }); });
    await settle();
    await fireEvent.press(screen.getByLabelText('Show the tips again'));
    await settle();
    expect(navigation.getCurrentRoute()?.name).toBe('HomeMain');
    expect(navigation.getRootState().routes.find((r) => r.name === 'Home')?.state?.routes.map((r) => r.name)).toEqual(['HomeMain']); // never a second one
    expect(tips()).toEqual([]);
    expect(await readStory()).toEqual(PAGES);
    expect([story(), tips()]).toEqual([null, []]);
    await act(async () => { navigation.navigate('MoreTab', { screen: 'MoreIndex', pop: true }); });
    await settle();
    expect(tips()).toEqual([SAM.you]);
    expect(await walk(['train', 'food', 'calendar', 'community', 'home'])).toEqual([SAM.train, SAM.food, SAM.calendar, SAM.community, SAM.home]);
  });
});

describe('the three pages at the first opening', () => {
  beforeEach(() => { server.tours.u1 = { skipped: false, seen: [] }; });

  it('stand over the tabs; after Start Home is there without a tip, and the first one is on the tab opened next', async () => {
    await open();
    expect(screen.queryByTestId('home-scroll')).toBeNull(); // behind them, and out of a screen reader's reach
    expect(!!screen.queryByTestId('home-scroll', { includeHiddenElements: true })).toBe(true);
    expect(await readStory()).toEqual(PAGES);
    expect([story(), !!screen.queryByTestId('home-scroll'), tips()]).toEqual([null, true, []]);
    expect(await walk()).toEqual(ALL.map((id) => SAM[id]));
    await close();
    await open();
    expect(story()).toBeNull();
  });

  it('a push opened the app into the chat: the pages first, no tip behind them, then that chat', async () => {
    await open();
    await act(async () => { navigation.navigate('Home', { screen: 'Messages' }); });
    await settle();
    expect([await readStory(), story()]).toEqual([PAGES, null]);
    expect(navigation.getCurrentRoute()?.name).toBe('Messages');
  });

  it('opened on Train: its tip has had its turn behind the pages, and comes at the next visit', async () => {
    await open();
    await go('train');
    expect(tips()).toEqual([]);
    await readStory();
    expect(tips()).toEqual([]);
    expect(await walk(['food', 'train'])).toEqual([SAM.food, SAM.train]);
  });

  it('"Skip tips" on the first page: no page and no tip, on this phone and on the next', async () => {
    await open();
    await press('Skip');
    await press('Skip tips');
    expect([story(), tour(), await walk()]).toEqual([null, { skipped: true, seen: [] }, []]);
    await newPhone();
    await open();
    expect([story(), await walk()]).toEqual([null, []]);
  });
});

describe('Home asks for alerts: one thing at a time', () => {
  const ask = () => !!screen.queryByTestId('push-permission-card', { includeHiddenElements: true });

  it('never answered: the other five pages have their tips, Home only the ask; after "Not now" its tip comes at once, and once', async () => {
    alerts.mockResolvedValue(NEVER_ASKED);
    await open();
    expect(await walk()).toEqual([SAM.train, SAM.food, SAM.calendar, SAM.you, SAM.community]);
    expect([ask(), tour().seen.includes('home')]).toEqual([true, false]);
    expect(await walk(['train', 'home'])).toEqual([]);
    await press('Not now');
    expect([ask(), tips()]).toEqual([false, [SAM.home]]);
    expect(await walk(['train', 'home'])).toEqual([]);
  });

  it('the app opens on Home and the phone is slow to say what it knows: the tip does not come and go, and is not lost when the app is closed', async () => {
    server.tours.u1 = { skipped: false, seen: ['story', 'train'] };
    let say = (_: typeof NEVER_ASKED) => {};
    alerts.mockReturnValue(new Promise((r) => { say = r; }));
    await open();
    expect([ask(), tips()]).toEqual([false, []]);
    await act(async () => say(NEVER_ASKED));
    await settle();
    expect([ask(), tips(), tour().seen]).toEqual([true, [], ['story', 'train']]);
    await close();
    alerts.mockResolvedValue(NEVER_ASKED);
    await open();
    expect([ask(), tips()]).toEqual([true, []]);
    await press('Turn on');
    expect([ask(), tips()]).toEqual([false, [SAM.home]]);
  });
});

describe('who reads', () => {
  it('no coach: four pages speak for themselves, Community is behind "Join a coach", and Roman is quiet on Home', async () => {
    await open({ ...MAYA, coach_id: undefined });
    expect(await walk()).toEqual([
      'train: This is Train. Start your own workout any time. Your own routines live here too.',
      'food: This is Food. Search for a food, or enter it by hand.',
      'calendar: This is Calendar. Your workouts and check-ins live here, day by day.',
      'you: This is You. Join a coach from here when you are ready.',
    ]);
    expect(await walk()).toEqual([]);
  });

  it('no coach, and one later: the tips of Community and Home are still to come', async () => {
    await open({ ...MAYA, coach_id: undefined });
    await walk();
    server.who = MAYA;
    await act(async () => { await setUserCache(MAYA); });
    await settle();
    expect(await walk()).toEqual([SAM.community, SAM.home]);
  });

  it('a coach whose saved name is an address: "your coach"', async () => {
    server.coach = { id: 'c1', name: 'sam@example.com' };
    await open();
    expect(await walk()).toEqual([
      "train: This is Train. Your coach's workouts appear here, one day at a time. Start your own workout any time.",
      'food: This is Food. Meals your coach plans for you appear here, ready to log. You can also search for any food.',
      'calendar: This is Calendar. Your sessions with your coach and your workouts live here.',
      SAM.you,
      "community: This is Community. Your coach's spaces live here. Read first, and post when you like.",
      "home: Ask me about your plan any time. I answer from your coach's guidance.",
    ]);
  });

  it('two people on one phone, the app never closed in between: each has their own', async () => {
    await open();
    await walk(['train', 'food']);
    await go('home');
    await close(); // signed out: the stores are emptied, the phone's storage stays
    server.coach = { id: 'c2', name: 'Kim Lee' };
    await open(ANA);
    const kim = (id: Id) => SAM[id].replace(/Sam/g, 'Kim');
    expect(await walk(['home', 'train'])).toEqual([kim('train')]);
    await go('home');
    await close();
    server.coach = { id: 'c1', name: 'Sam Carter' };
    await open(MAYA);
    expect(await walk(['train', 'food'])).toEqual([]);
    expect(server.tours).toMatchObject({ u1: { seen: ['story', 'train', 'food', 'home'] }, u2: { seen: ['story', 'train', 'home'] } });
  });
});

describe('nothing moves under a finger', () => {
  it('the answer of the account comes after the page: no tip on this visit, but on the next one', async () => {
    let answer = () => {};
    server.held = new Promise<void>((r) => { answer = r; });
    await open();
    await go('train');
    expect(tips()).toEqual([]);
    await act(async () => answer());
    await settle();
    expect(useTourStore.getState().answered).toBe(true);
    expect(tips()).toEqual([]);
    await go('food');
    expect(tips()).toEqual([SAM.food]);
    await go('train');
    expect(tips()).toEqual([SAM.train]);
  });

  it('no connection on a new phone: nothing, and nothing is counted as met', async () => {
    server.up = false;
    await open();
    expect(await walk()).toEqual([]);
    server.up = true;
    await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); });
    await settle();
    expect(await walk(['train', 'food'])).toEqual([SAM.train, SAM.food]);
  });

  it('Calendar behind the payment lock has no tip, and has it once the page is open', async () => {
    mockLocked = true;
    await open();
    expect(await walk(['calendar'])).toEqual([]);
    expect(tour().seen).toEqual(['story']);
    await close();
    mockLocked = false;
    await open();
    expect(await walk(['calendar'])).toEqual([SAM.calendar]);
  });
});

/**
 * Audit LS round 1, B1. A tab keeps its place in the page. The tip opens at the top of a page that was left further down: it
 * stood above the screen, was counted as seen in that moment, and never came again. So the page goes to its top as the tip
 * opens (decision after round 1), and for no other reason. The first three cases are the audit's own, as they came.
 */
describe('a page that was left scrolled down', () => {
  const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;
  const leftAt = async (testID: string, y: number) => {
    await fireEvent.scroll(screen.getByTestId(testID), {
      nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 2400 }, layoutMeasurement: { width: 390, height: 780 } },
    });
    await settle();
    scrollTo.mockClear();
  };
  const toTop = () => scrollTo.mock.calls.some(([to]) => to === 0 || to?.y === 0);
  const lost = (id: Id) => tour().seen.includes(id) && !toTop();
  const AREA: Record<Id, string> = {
    train: 'workout-scroll', food: 'log-screen-scroll', calendar: 'calendar-week-scroll', you: 'you-screen-scroll', community: 'community-home-list', home: 'home-scroll',
  };
  const TOP = { y: 0, animated: false };
  /** Which of the six pages were moved, in order, and what each was told. */
  const moves = () => scrollTo.mock.calls.flatMap(([to], i) => {
    const id = ALL.find((one) => AREA[one] === (scrollTo.mock.contexts[i] as ScrollView).props.testID);
    return id ? [[id, to]] : [];
  });

  it('at its top, for comparison: Home has its tip after another one', async () => {
    await open();
    await leftAt('home-scroll', 0);
    await go('train');
    await go('home');
    expect(tips()).toEqual([SAM.home]);
  });

  it('Home, looked through before the first other tab: its tip is not counted as seen above the screen', async () => {
    await open();
    await leftAt('home-scroll', 420);
    await go('train');
    await go('home');
    expect(lost('home')).toBe(false);
  });

  it('You, whose Settings row is at the foot: "Show the tips again" brings its tip back where a person sees it', async () => {
    server.tours.u1 = { skipped: true, seen: ['story', ...ALL] };
    await open();
    await go('you');
    await leftAt('you-screen-scroll', 1500);
    await act(async () => { navigation.navigate('MoreTab', { screen: 'Settings' }); });
    await settle();
    await fireEvent.press(screen.getByLabelText('Show the tips again'));
    await settle();
    await readStory();
    await go('you');
    await act(async () => { navigation.goBack(); });
    await settle();
    expect(navigation.getCurrentRoute()?.name).toBe('MoreIndex');
    expect(lost('you')).toBe(false);
  });

  it('each of the six goes to its top at once as its tip opens, and never without one: not on a visit before it, not after "Got it", not on the next visit', async () => {
    server.tours.u1 = { skipped: false, seen: ['story', ...ALL] };
    await open();
    for (const id of ALL) { await go(id); await leftAt(AREA[id], 900); }
    expect(await walk()).toEqual([]);
    expect(moves()).toEqual([]);
    await act(async () => { restartTour(); markSeen('story'); });
    expect(await walk()).toEqual(ALL.map((id) => SAM[id]));
    const once = ALL.map((id) => [id, TOP]);
    expect(moves()).toEqual(once);
    await press('Got it');
    expect(await walk()).toEqual([]);
    expect(moves()).toEqual(once);
  });

  it('a tip that stands there already moves nothing: another day on Food, and the app back in front', async () => {
    server.tours.u1 = { skipped: false, seen: ['story', ...ALL] };
    await open();
    await go('food');
    await go('train');
    await act(async () => { restartTour(); markSeen('story'); });
    await settle(); // the coach's name is read again now
    scrollTo.mockClear();
    await go('food');
    await fireEvent.press(screen.getByLabelText('Previous day'));
    await settle();
    await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); });
    await settle();
    expect(tips()).toEqual([SAM.food]);
    expect(moves()).toEqual([['food', TOP]]);
  });

  it('Train, moved down on its grey bars while it loads: at its top as the page comes with its tip', async () => {
    let loaded = () => {};
    server.planned = server.routines = new Promise<void>((r) => { loaded = r; });
    await open();
    await go('train');
    await leftAt(AREA.train, 300);
    expect(tips()).toEqual([]);
    await act(async () => loaded());
    await settle();
    expect(tips()).toEqual([SAM.train]);
    expect(moves()).toEqual([['train', TOP]]);
  });

  // NO-SIGNAL-WORKOUT: the page is there with the coach's workouts; the routines and the history come under them.
  it('Train, moved down while the routines are still on the way: they come under the workouts, and nothing moves', async () => {
    let loaded = () => {};
    server.routines = new Promise<void>((r) => { loaded = r; });
    await open();
    await go('train');
    expect([tips(), !!screen.queryByTestId('train-day-loading'), !!screen.queryByText('My routines')]).toEqual([[SAM.train], false, false]);
    await leftAt(AREA.train, 300);
    await act(async () => loaded());
    await settle();
    expect([tips(), !!screen.queryByText('My routines')]).toEqual([[SAM.train], true]);
    expect(moves()).toEqual([]);
  });
});

/** DECISION 8075828621 on growth-project-mobile#1256: a tip opens in view, or it does not count. */
describe('a tip opens in view', () => {
  it('Food: it counts with the day the client reads, never in the first frame, which is the older food log before the account is known', async () => {
    const older: boolean[] = [];
    await open();
    const stop = useTourStore.subscribe((s: { open: string | null }) => { if (s.open === 'food') older.push(!!screen.queryByTestId('food-log-page')); });
    await go('food');
    stop();
    expect([tips(), older[0]]).toEqual([[SAM.food], false]);
  });

  it('Train with a missed day this week: between the green top and the missed-day card, and whole on a phone of 375 by 667', async () => {
    jest.useFakeTimers({
      now: new Date('2026-11-25T12:00:00'), // a Wednesday; Monday was missed
      doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'hrtime', 'performance'],
    });
    const phone = { width: 375, height: 667, scale: 2, fontScale: 1 };
    Dimensions.set({ window: phone, screen: phone });
    server.workouts = [{
      id: 'mon', workout_plan_id: 'p1', client_id: 'u1', assigned_by_coach_id: 'c1', scheduled_for: '2026-11-23T00:00:00.000Z', completed_at: null, skipped_at: null,
      post_rpe: null, post_notes: null, workout_plan: { id: 'p1', name: 'Upper body', type: 'strength', duration_estimate_minutes: 50, exercises: [] },
      exercises: [{ exercise_external_id: 'bench', order: 0, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null }],
    }];
    await open();
    await go('train');
    // The page from its top down to the lower of the two cards: what is under them has no part in this.
    const holds = (part: Part | string, id: string): boolean => typeof part !== 'string' && (part.props.testID === id || (part.children ?? []).some((one) => holds(one, id)));
    let page = screen.getByTestId('train-masthead') as unknown as Part & { parent: typeof page };
    while (!holds(page, 'missed-day-card') || !holds(page, 'tour-tip-train')) page = page.parent;
    const rows = page.children!;
    const last = rows.map((row) => holds(row, 'missed-day-card') || holds(row, 'tour-tip-train')).lastIndexOf(true);
    const laid = onPhone([{ type: page.type, props: page.props, children: rows.slice(0, last + 1) }], { width: 375, height: 667, fontScale: 1 });
    const of = (id: string) => laid.find((p) => p.part.props.testID === id)!;
    const [top, tip, missed] = [of('train-masthead'), of('tour-tip-train'), of('missed-day-card')];
    jest.useRealTimers();
    expect({ under: tip.y >= top.y + top.height, over: missed.y >= tip.y + tip.height, whole: tip.y + tip.height <= 667 - 20 - 12 - 64 }) // the status bar, the room under it, the tab bar
      .toEqual({ under: true, over: true, whole: true });
  });
});

describe('the page under the tip stays as it is', () => {
  /** What can be pressed, off or on, in the order of the page. */
  const controls = () => screen.getAllByRole('button').map((b) => `${b.props.accessibilityLabel ?? b.props.testID}${b.props.accessibilityState?.disabled ? ' (off)' : ''}`);

  it.each(ALL)('%s: every control is there with the tip, in the same order, and can be pressed', async (id) => {
    tour(MAYA.id).seen = id === 'home' ? ['story', 'train'] : ['story'];
    await open();
    if (id === 'home') await go('train');
    await go(id);
    expect(tips()).toEqual([SAM[id]]);
    const card = screen.getByTestId(`tour-tip-${id}`);
    for (let above = card; above; above = above.parent!) expect(['none', 'box-only']).not.toContain(above.props.pointerEvents);
    const withTip = controls();
    await press('Got it');
    expect(withTip.filter((c) => c !== 'Got it' && c !== 'Skip tips')).toEqual(controls());
    expect(withTip.length).toBe(controls().length + 2);
  });

  it.each(['food', 'home', 'community'] as const)('%s: on a phone of 375 by 667 the first control of the page is still in sight', async (id) => {
    const phone = { width: 375, height: 667, scale: 2, fontScale: 1 };
    Dimensions.set({ window: phone, screen: phone });
    tour(MAYA.id).seen = id === 'home' ? ['story', 'train'] : ['story'];
    if (id === 'home') alerts.mockResolvedValue(NEVER_ASKED);
    await open();
    if (id === 'home') await go('train');
    await go(id);
    /** The first control of the page under this card, whose own last control is `last`. */
    const under = (cardId: string, last: string) => {
      let page = screen.getByTestId(cardId);
      while (page.parent?.type && !/^RNSScreen/.test(page.parent.type)) page = page.parent;
      // The status bar's 20 and the tab bar's 64 are taken off the height.
      const laid = onPhone([page as unknown as Part], { width: 375, height: 667 - 84, fontScale: 1, insets: { top: 0, bottom: 0, left: 0, right: 0 } });
      const card = laid.find((p) => p.part.props.testID === cardId)!;
      const first = laid.slice(laid.findIndex((p) => p.part.props.testID === last) + 1).find((p) => p.part.props.accessibilityRole === 'button')!;
      return { cardIn: card.x >= 0 && card.x + card.width <= 375, below: first.y >= card.y + card.height, inSight: first.y + first.height <= 667 - 84 };
    };
    const whole = { cardIn: true, below: true, inSight: true };
    if (id === 'home') { // the ask for alerts alone, and after its answer the tip alone
      expect([tips(), under('push-permission-card', 'push-permission-dismiss')]).toEqual([[], whole]);
      await press('Not now');
      expect(screen.queryByTestId('push-permission-card')).toBeNull();
    }
    expect([tips(), under(`tour-tip-${id}`, 'tour-tip-skip')]).toEqual([[SAM[id]], whole]);
  });
});

it('how the numbers are shown still follows GET /me/macros/current', async () => {
  server.macros = { calories_kcal: 1789, protein_g: 150, carbs_g: 185, fats_g: 50, macro_display_mode: 'simple', simple_until: '2099-01-01' };
  await open();
  expect(useMacroDisplayStore.getState().record).toMatchObject({ mode: 'simple' });
});
