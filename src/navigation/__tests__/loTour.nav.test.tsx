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
let locked = false;
const asked: string[] = [];
const tour = (id = server.who.id) => (server.tours[id] ??= { skipped: false, seen: [] });
api.defaults.adapter = async (config: { url?: string; method?: string; data?: string }) => {
  const url = String(config.url).split('?')[0];
  const answer = (data: unknown) => ({ data, status: 200, statusText: 'OK', headers: {}, config });
  const { who } = server;
  if (!server.up) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', config });
  if (url === '/users/me/preferences') {
    asked.push(String(config.method).toLowerCase());
    if (locked) throw Object.assign(new Error('locked'), { isAxiosError: true, config, response: { status: 403, data: {}, headers: {} } });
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
  locked = false;
  asked.length = 0;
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


const front = async () => { await act(async () => { appState.forEach((heard) => { heard('background'); heard('active'); }); }); await settle(); };
const ALONE = { ...MAYA, coach_id: undefined };

describe('LO attack', () => {
  it('the payment lock refuses the settings: no tip; the first return to the front after it opens brings them', async () => {
    locked = true;
    await open();
    expect(await walk(['train', 'food', 'home'])).toEqual([]);
    locked = false;
    await front();
    expect(tips()).toEqual([]);
    expect(await walk(['train', 'food', 'home'])).toEqual([SAM.train, SAM.food, SAM.home]);
  });

  it('"Show the tips again" without a connection, then the app is closed and opened without one: what was met stays met, the rest comes', async () => {
    server.tours.u1 = { skipped: true, seen: ['train', 'food'] };
    await open();
    server.up = false;
    await act(async () => { navigation.navigate('MoreTab', { screen: 'Settings', initial: false }); });
    await settle();
    await fireEvent.press(screen.getByLabelText('Show the tips again'));
    await settle();
    expect(await walk(['train'])).toEqual([SAM.train]);
    await close();
    await open();
    expect(await walk(['train', 'food'])).toEqual([expect.stringMatching(/^food: This is Food\./)]);
    server.up = true;
    await front();
    expect(tour()).toEqual({ skipped: false, seen: ['train', 'food'] });
  });

  it('skipped without a connection, app closed, opened on another day with one: nothing, and the account knows', async () => {
    await open();
    await go('train');
    server.up = false;
    await press('Skip tips');
    await fireEvent.press(within(screen.getByText('Skip the tips?').parent!).getByText('Skip tips'));
    await settle();
    expect(await walk()).toEqual([]);
    await close();
    server.up = true;
    await open();
    expect(await walk()).toEqual([]);
    expect(tour().skipped).toBe(true);
  });

  it('a push opens a page inside You first: no tip under it, and it comes when Back leads to You', async () => {
    await open();
    await act(async () => { navigation.navigate('MoreTab', { screen: 'NotificationSettings', initial: false }); });
    await settle();
    expect([tips(), tour().seen]).toEqual([[], []]);
    await act(async () => { navigation.goBack(); });
    await settle();
    expect(tips()).toEqual([SAM.you]);
  });

  it('quick taps through the tabs: each page that was in front counts once, one card at the end', async () => {
    await open();
    await act(async () => { navigation.navigate('WorkoutTab'); navigation.navigate('Log'); navigation.navigate('MoreTab'); });
    await settle(200);
    expect(tips()).toEqual([SAM.you]);
    const { open: at, visit, seen } = useTourStore.getState();
    expect({ at, visit }).toEqual({ at: 'you', visit: 'you' });
    console.log('LO seen after quick taps', JSON.stringify(seen)); // eslint-disable-line no-console
    await act(async () => { navigation.navigate('WorkoutTab'); });
    await act(async () => { navigation.navigate('Log'); });
    await settle(200);
    console.log('LO after two more quick taps', JSON.stringify([useTourStore.getState().seen, tips()])); // eslint-disable-line no-console
  });

  it('another day on Food keeps the card; after Got it no day has one', async () => {
    await open();
    await go('food');
    await fireEvent.press(screen.getByLabelText('Previous day'));
    await settle(200);
    expect(tips()).toEqual([SAM.food]);
    await press('Got it');
    await fireEvent.press(screen.getByLabelText('Next day'));
    await settle(200);
    expect(tips()).toEqual([]);
  });

  it('a client without a coach who met all that is there: how often the account is asked at a return to the front', async () => {
    await open(ALONE);
    await walk();
    await go('home');
    asked.length = 0;
    await front(); await front(); await front();
    console.log('LO questions after three returns, no coach, four tips met', JSON.stringify(asked)); // eslint-disable-line no-console
  });

  it('Month and back to Week on Calendar: the card stays until Got it', async () => {
    await open();
    await go('calendar');
    await press('Month');
    expect(tips()).toEqual([SAM.calendar]);
    await press('Got it');
    await press('Week');
    expect(tips()).toEqual([]);
  });

  it('the first frame in which Home is in front again has the card (nothing comes in later)', async () => {
    tour(MAYA.id).seen = ['train'];
    await open();
    await go('train');
    const seenAt: boolean[] = [];
    const stop = navigation.addListener('state', () => { seenAt.push(tips().length > 0); });
    await act(async () => { navigation.navigate('Home'); });
    stop();
    expect(tips()).toEqual([SAM.home]);
  });
});

describe('LO sizes', () => {
  const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
  it('the sheet and the card on small phones and with the largest text', async () => {
    const { StyleCSheet } = require('../../ui/layout/StyleCPage');
    const { ThemeProvider } = require('../../theme/ThemeProvider');
    const rows: string[] = [];
    for (const [width, height] of [[320, 568], [375, 667], [390, 844]]) for (const fontScale of [1, 1.3, 2, 3.1]) {
      const phone = { width, height, scale: 2, fontScale };
      Dimensions.set({ window: phone, screen: phone });
      const view = await render(<ThemeProvider><StyleCSheet visible icon="compass-outline" title="Skip the tips?"
        body="They will not come back on their own. You can see them again in Settings." action="Skip tips" onAction={() => {}} link="Keep going" onClose={() => {}} /></ThemeProvider>);
      const laid = onPhone(view.container.children as unknown as Part[], { width, height, fontScale, insets: { top: 20, bottom: 0, left: 0, right: 0 } });
      const text = (t: string) => laid.find((p) => p.part.type === 'Text' && say(p.part) === t)!;
      const [title, action, link] = ['Skip the tips?', 'Skip tips', 'Keep going'].map(text);
      const icon = laid.find((p) => p.part.props.testID === 'stylec-thumb')!;
      rows.push(`${width}x${height} at ${fontScale}: icon top ${Math.round(icon.y)}, title ${Math.round(title.y)} to ${Math.round(title.y + title.height)}, action ${Math.round(action.y)} to ${Math.round(action.y + action.height)}, link to ${Math.round(link.y + link.height)}`);
      await view.unmount();
    }
    console.log('LO sheet\n' + rows.join('\n')); // eslint-disable-line no-console
  });

  it('the card with the largest text', async () => {
    const TourTip = require('../../components/tour/TourTip');
    const { ThemeProvider } = require('../../theme/ThemeProvider');
    const rows: string[] = [];
    for (const width of [320, 375, 390]) for (const fontScale of [2, 2.35, 3.1]) {
      const phone = { width, height: 844, scale: 2, fontScale };
      Dimensions.set({ window: phone, screen: phone });
      useTourStore.setState({ ...useTourStore.getInitialState(), userId: 'u1', known: true, answered: true }, true);
      const view = await render(<ThemeProvider><NavigationContainer><TourTip.TipReaderContext.Provider value={{ coached: true, coachFirst: 'Christopher' }}>
        <TourTip.default id="food" style={{ marginHorizontal: 24 }} /></TourTip.TipReaderContext.Provider></NavigationContainer></ThemeProvider>);
      const laid = onPhone(view.container.children as unknown as Part[], { width, height: 844, fontScale, insets: { top: 0, bottom: 0, left: 0, right: 0 } });
      const by = (id: string) => laid.find((p) => p.part.props.testID === id)!;
      const [card, ok, skip] = ['tour-tip-food', 'tour-tip-ok', 'tour-tip-skip'].map(by);
      const texts = laid.filter((p) => p.part.type === 'Text').map((p) => `${say(p.part).slice(0, 12)} ${Math.round(p.x)}..${Math.round(p.x + p.width)} h${Math.round(p.height)}`);
      rows.push(`${width} at ${fontScale}: card ${card.x}..${card.x + card.width} h${Math.round(card.height)}; ok ${Math.round(ok.x)}..${Math.round(ok.x + ok.width)} y${Math.round(ok.y)} h${Math.round(ok.height)}; skip ${Math.round(skip.x)}..${Math.round(skip.x + skip.width)} y${Math.round(skip.y)} h${Math.round(skip.height)}; ${texts.join(' | ')}`);
      await view.unmount();
    }
    console.log('LO card\n' + rows.join('\n')); // eslint-disable-line no-console
  });
});
