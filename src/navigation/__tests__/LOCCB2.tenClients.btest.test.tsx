/** LO round 1 of mobile#1335: a coach answers ten clients, with the real list, the real chat and the real tabs. */
import React from 'react';
import { Alert, Animated, Platform, Text, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';
import { engine, findParts, pageLayout, type Part } from '../../testSupport/pageLayout';

jest.mock('react-native-safe-area-context', () => {
  const real = require('react-native-safe-area-context/jest/mock').default;
  return real;
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../testSupport/phoneWindows').MODAL_THAT_SAYS);
// The store build's four community switches (eas.json store build env; the All switches on job turns on every one).
const BUILD = { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true };
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
const mockTeam = { role: 'head_coach' };
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: mockTeam.role, hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    semanticColors: jest.requireActual('../../theme/tokens').lightTokens,
    colors: new Proxy({}, { get: () => '#000000' }),
    tokens: jest.requireActual('../../theme/tokens'), // the client list's loading cards
  }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
  ThemeColors: {},
}));
// Both lists read empty, except in t5, which puts one client on them (the inbox rows and the roster).
const mockTalks: Record<string, object[]> = {};
const mockSent: [string, string][] = [];
const mockLists: { inbox: object[]; roster: object[] } = { inbox: [], roster: [] };
const mockCommunity: Record<string, object> = {}; // t10, t11: the server's answers for the real spaces home, by path (an Error: none; a function: when it says)
const NONE_NEW = { data: { total: 0, by_client: {}, closed_client_ids: [] as string[] } };
const mockUnread = jest.fn(async () => NONE_NEW); // GET /coach/messages/unread-count, which the tab's badge reads
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => Promise.resolve(String(url).startsWith('/coach/messages/inbox')
      ? { data: { items: mockLists.inbox, next_cursor: null, total_unread: mockLists.inbox.length, closed_client_ids: [] } }
      : typeof mockCommunity[String(url).split('?')[0]] === 'function' ? (mockCommunity[String(url).split('?')[0]] as () => Promise<unknown>)()
      : mockCommunity[String(url).split('?')[0]] instanceof Error ? Promise.reject(mockCommunity[String(url).split('?')[0]])
        : { data: mockCommunity[String(url).split('?')[0]] ?? {}, headers: {} }),
    post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn(),
  },
  coachApi: {
    getClients: async () => ({ data: mockLists.roster }),
    getUnreadCounts: () => mockUnread(),
    getClientMessages: async (id: string) => ({ data: { messages: mockTalks[id] ?? [] }, headers: {} }),
    markClientThreadRead: async () => ({ data: {} }),
  },
}));
jest.mock('../../api/messagingV2Api', () => {
  const real = jest.requireActual('../../api/messagingV2Api');
  return { ...real, messagingV2Api: { ...real.messagingV2Api, markReadUpTo: async () => undefined, listPins: async () => ({ items: [] }),
    sendMessage: async (scope: { clientId: string }, p: { body: string; clientMessageId: string }) => {
      mockSent.push([scope.clientId, p.body]);
      return { id: `sent-${mockSent.length}`, coach_id: 'c0ac4000-0000-4000-8000-0000000000c1', client_id: scope.clientId, sender_id: 'c0ac4000-0000-4000-8000-0000000000c1', sender_role: 'coach', body: p.body, created_at: new Date().toISOString(), client_message_id: p.clientMessageId };
    } } };
});
jest.mock('../../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => () => undefined }));
const mockMe = { id: 'c0ac4000-0000-4000-8000-0000000000c1', role: 'coach' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
// The server switch messaging_core_v2 picks the list: on, CoachInboxV2; off, the older list. Both draw the header.
// `broadcasts` is the server's answer the Broadcasts button waits for (FEATURE_COACH_BROADCASTS); 'failed' is no answer.
const mockServer: { v2: boolean; broadcasts: boolean | 'failed'; broadcastReads: number } = { v2: true, broadcasts: true, broadcastReads: 0 };
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockServer.v2 }, isLoading: false }) }));
// The header's other two entries are real; their reads answer so both draw (none waiting, broadcasts on).
jest.mock('../../hooks/useCoachCommunity', () => ({ ...jest.requireActual('../../hooks/useCoachCommunity'), useCoachFlagged: () => ({ data: [], refetch: async () => undefined }) }));
jest.mock('../../api/broadcastsApi', () => ({ ...jest.requireActual('../../api/broadcastsApi'), broadcastsAvailable: async () => {
  mockServer.broadcastReads += 1;
  if (mockServer.broadcasts === 'failed') throw new Error('Network Error');
  return mockServer.broadcasts;
} }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('../../screens/coach/inboxStyleB', () => ({
  ...jest.requireActual('../../screens/coach/inboxStyleB'),
  RomanDraftsHero: () => null, // the drafts card has its own tests (draftsCountM.test.tsx)
  useRomanDrafts: () => ({ total: 0, kinds: [] }),
}));
jest.mock('../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ isSuccess: false }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: true }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size }: { name: string; size?: number }) => require('react').createElement(require('react-native').Text, { testID: name, style: { width: size } }, name),
}));

// Every screen both navigators import is a label (coachTabsV2.test.tsx, D10CCoachHomeSwitch.test.tsx), except the
// coach's real Messages list; the spaces home leaf carries the real page's testID.
const leaves = (file: string, keep: string[] = []) => {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    const modulePath = match[1];
    if (keep.includes(modulePath)) continue;
    const label = modulePath.split('/').pop() as string;
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Screen() { return <Text>{label}</Text>; } }));
  }
};
leaves('CoachNavigator.tsx', ['../screens/coach/MessagesScreen', '../screens/coach/ClientMessagesScreen', '../screens/coach/broadcasts/BroadcastComposerScreen']);
leaves('CoachCommunityNavigator.tsx', ['../screens/community/CoachNewSpaceScreen', '../screens/community/coach-dm/CoachDmNewScreen']);
// The Clients tab's first page: a label, or in t9 the real one (which picks between its two lists by coachClientLookup).
const mockClients = { real: false };
jest.doMock('../../screens/coach/ClientsListScreen', () => ({
  __esModule: true,
  default: function Screen(props: object) {
    const Real = jest.requireActual('../../screens/coach/ClientsListScreen').default;
    return mockClients.real ? <Real {...props} /> : <Text>ClientsListScreen</Text>;
  },
}));
// The spaces home: a leaf, or in t10 the real page (its Activity half uses the inbox page's own time words).
const mockSpaces = { real: false };
jest.doMock('../../screens/community/CoachSpacesHomeScreen', () => ({
  __esModule: true,
  default: function Screen() {
    const Real = jest.requireActual('../../screens/community/CoachSpacesHomeScreen').default;
    return mockSpaces.real ? <Real /> : <View testID="coach-home"><Text>CoachSpacesHomeScreen</Text></View>;
  },
}));
jest.doMock('../../screens/community/CoachCommunityInboxScreen', () => ({
  ...jest.requireActual('../../screens/community/CoachCommunityInboxScreen'),
  __esModule: true,
  default: function Screen() { return <Text>CoachCommunityInboxScreen</Text>; },
}));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: function Screen() { return <Text>ProgramsStackNavigator</Text>; } }));
// Fictional client, UUID id. The inbox row and roster row as the server sends them (coachRowChatPushM.test.tsx).
const COACH = 'c0ac4000-0000-4000-8000-0000000000c1';
const DANA = { id: '0b9a2a52-6f0e-4c39-9d43-2f1f3c1f6a01', name: 'Dana Cruz' };
const thread = (p: typeof DANA) => ({
  thread_id: p.id, kind: 'coach_client', coach_id: COACH, client_id: p.id,
  counterpart: { user_id: p.id, display_name: p.name },
  last_message: { id: `m-${p.id}`, sender_id: p.id, is_mine: false, kind: 'text', preview: 'See you Monday', created_at: '2026-11-27T10:00:00.000Z', edited: false },
  unread_count: 1, muted: false, muted_until: null, pinned: false, blocked_by_me: false, closed: false,
  last_activity_at: '2026-11-27T10:00:00.000Z',
});
const rosterRow = (p: typeof DANA) => ({ id: p.id, name: p.name, role: 'student', coach_id: COACH, created_at: '2026-01-01T00:00:00.000Z' });
// Overview and a client's file are probes that open the chat by the call their screens make: openInboxChat with the
// screen's own navigation (CommandCenterScreen.tsx:101 openThread, ClientDetailScreen.tsx:248 openChat).
for (const [screen, label] of [['command-center/CommandCenterScreen', 'Overview probe'], ['ClientDetailScreen', 'Client file probe']]) {
  jest.doMock(`../../screens/coach/${screen}`, () => ({
    __esModule: true,
    default: function OpensChat() {
      const navigation = require('@react-navigation/native').useNavigation();
      return <Text onPress={() => require('../coachInbox').openInboxChat(navigation, DANA.id, DANA.name)}>{label}</Text>;
    },
  }));
}
const CoachNavigator = require('../CoachNavigator').default;
const { useCoachStore } = require('../../store/coachStore');
const NetInfo = require('@react-native-community/netinfo');
const { __resetPushTapRouterForTests, attachPushNavigator, routePushTap, setPushSession } = require('../../services/pushTapRouter');

const ref = createNavigationContainerRef<ParamListBase>();
const focusedTab = () => ref.getRootState().routes[ref.getRootState().index].name;
const top = () => ref.getCurrentRoute()?.name;
type Nav = { index: number; routes: { name: string; params?: Record<string, unknown>; state?: Nav }[] };
const stackOf = (tab: string) => (ref.getRootState() as unknown as Nav).routes.find((r) => r.name === tab)?.state?.routes.map((r) => r.name);
/** Where the coach is: the tab, the page on top and, on a chat, whose chat. */
const where = () => {
  const { clientId, clientName } = (ref.getCurrentRoute()?.params ?? {}) as { clientId?: string; clientName?: string };
  return [focusedTab(), top(), ...(clientId ? [clientId, clientName] : [])];
};
const DANAS_CHAT = ['Messages', 'ClientMessages', DANA.id, DANA.name];
const ENTRIES = ['messages-community-entry', 'messages-community-reports-entry', 'messages-broadcasts-entry'];

let qc: QueryClient;
const settle = () => act(async () => {
  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 0));
    if (i >= 6 && qc.isFetching() === 0) break;
  }
});
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <CoachNavigator />
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await settle();
  return view;
}
type View_ = Awaited<ReturnType<typeof mount>>;
// Six tabs (no Team for this coach): Overview, Programs, Money, Calendar, Messages, Clients.
const chatTab = (view: View_) => view.getByRole('tab', { name: 'Messages, tab, 5 of 6' });
const barTabs = (view: View_) => view.getAllByRole('tab', { name: /, tab, \d of 6$/ }); // not the list's All and Unread
const tapChatTab = async (view: View_) => {
  await fireEvent.press(chatTab(view));
  await settle();
};
/** The chat tab on either bar: 5 of 6 with the six tabs, 4 of 6 on the older bar (coachTabsV2 off). */
const tapAnyChatTab = async (view: View_) => {
  await fireEvent.press(view.getByRole('tab', { name: /^Messages, tab, \d of 6$/ }));
  await settle();
};

const originalOS = Platform.OS;
let timing: jest.SpyInstance;
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, { mwbPrograms: true, teamMode: true, coachBrief: true, coachBriefGate: false, romanChat: true }, BUILD);
  Object.assign(mockServer, { v2: true, broadcasts: true, broadcastReads: 0 });
  mockClients.real = false;
  mockSpaces.real = false;
  for (const k of Object.keys(mockCommunity)) delete mockCommunity[k];
  mockLists.inbox = [];
  mockLists.roster = [];
  mockUnread.mockReset().mockResolvedValue(NONE_NEW);
  __resetPushTapRouterForTests();
  useCoachStore.getState().reset();
  require('../../utils/authEvents').authEvents.emit('logout');
  timing = jest.spyOn(Animated, 'timing').mockReturnValue({
    start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }), stop: jest.fn(), reset: jest.fn(),
  } as never);
});
afterEach(() => {
  timing.mockRestore();
  qc?.clear();
});
afterAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS }));


const { StyleSheet } = require('react-native') as typeof import('react-native');
const TEN = Array.from({ length: 10 }, (_, i) => ({ id: `0b9a2a52-6f0e-4c39-9d43-2f1f3c1f6a${String(i + 10)}`, name: `Client ${'ABCDEFGHIJ'[i]} Lane` }));
const bars = (view: View_) => view.queryAllByRole('tab', { name: /, tab, \d of 6$/ }).length;
const seeTen = () => {
  mockLists.inbox = TEN.map(thread);
  mockLists.roster = TEN.map(rosterRow);
  for (const p of TEN) mockTalks[p.id] = [{ id: `m-${p.id}`, coach_id: COACH, client_id: p.id, sender_id: p.id, sender_role: 'client', body: `Hello from ${p.name}`, created_at: '2026-11-27T10:00:00.000Z' }];
  mockSent.length = 0;
};
const box = (view: View_) => view.getByLabelText('Message text');
const footOf = (view: View_) => (StyleSheet.flatten((box(view).parent as never as { props: { style: never } }).props.style) as { paddingBottom: number }).paddingBottom;

it('a coach answers ten clients one after the other: no bar in a chat, the bar and the list on every way back, each answer to its own client, and one left unsent waits', async () => {
  seeTen();
  const view = await mount();
  await act(async () => ref.navigate('Messages'));
  await settle();
  expect([where(), bars(view)]).toEqual([['Messages', 'MessagesInbox'], 6]);
  for (const [i, p] of TEN.entries()) {
    await fireEvent.press(view.getByLabelText(new RegExp(`^Open messages with ${p.name}`)));
    await settle();
    expect([where(), bars(view)]).toEqual([['Messages', 'ClientMessages', p.id, p.name], 0]);
    expect(view.getByText(`Hello from ${p.name}`)).toBeTruthy();
    expect([box(view).props.value, footOf(view)]).toEqual(['', 8]); // no home line in this rig: 8 and nothing more
    await fireEvent.changeText(box(view), `Answer ${i}`);
    if (i !== 4) {
      await fireEvent.press(view.getByLabelText('Send message'));
      await settle();
      expect([box(view).props.value, view.getByText(`Answer ${i}`) != null]).toEqual(['', true]);
    }
    await fireEvent.press(view.getByLabelText('Go back'));
    await settle();
    expect([where(), bars(view), stackOf('Messages')]).toEqual([['Messages', 'MessagesInbox'], 6, ['MessagesInbox']]);
  }
  expect(mockSent).toEqual(TEN.map((p, i) => [p.id, `Answer ${i}`]).filter((_, i) => i !== 4));
  await fireEvent.press(view.getByLabelText(new RegExp(`^Open messages with ${TEN[4].name}`)));
  await settle();
  expect(box(view).props.value).toBe('Answer 4');
});

it('a push for another client while a chat is open, then one that leads to another tab, then the way home', async () => {
  seeTen();
  const view = await mount();
  const detach = attachPushNavigator(ref);
  setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
  await act(async () => routePushTap('Messages', { clientId: TEN[0].id, clientName: TEN[0].name }, 'p1')); await settle();
  expect([where(), bars(view), stackOf('Messages')]).toEqual([['Messages', 'ClientMessages', TEN[0].id, TEN[0].name], 0, ['MessagesInbox', 'ClientMessages']]);
  await fireEvent.changeText(box(view), 'half a thought');
  await act(async () => routePushTap('Messages', { clientId: TEN[1].id, clientName: TEN[1].name }, 'p2')); await settle();
  expect([where(), bars(view), stackOf('Messages'), box(view).props.value]).toEqual([['Messages', 'ClientMessages', TEN[1].id, TEN[1].name], 0, ['MessagesInbox', 'ClientMessages'], '']);
  // only the id, as the server sends it on a lock screen push
  await act(async () => routePushTap('Messages', { clientId: TEN[2].id }, 'p3')); await settle();
  await waitFor(() => expect([where()[2], bars(view)]).toEqual([TEN[2].id, 0]));
  await act(async () => routePushTap('CoachBookingInbox', undefined, 'p4')); await settle();
  expect([focusedTab() !== 'Messages', bars(view)]).toEqual([true, 6]);
  await act(async () => ref.goBack()); await settle();
  expect(focusedTab()).toBeTruthy();
  expect(bars(view)).toBe(top() === 'ClientMessages' ? 0 : 6);
  detach();
});

it('a chat opened from Overview the first time in a session, Back twice: the list with the bar, then Overview with the bar', async () => {
  seeTen();
  mockTalks[DANA.id] = [];
  const view = await mount();
  await fireEvent.press(view.getByText('Overview probe')); await settle();
  expect([where(), bars(view)]).toEqual([DANAS_CHAT, 0]);
  await fireEvent.press(view.getByLabelText('Go back')); await settle();
  expect([where(), bars(view)]).toEqual([['Messages', 'MessagesInbox'], 6]);
  await act(async () => ref.goBack()); await settle();
  expect([focusedTab(), bars(view)]).toEqual(['CommandCenter', 6]);
});

it('the page about the client over the chat has the bar; its Messages tab leads to the spaces, and Clients to the list of clients', async () => {
  seeTen();
  const view = await mount();
  await act(async () => ref.navigate('Messages')); await settle();
  await fireEvent.press(view.getByLabelText(new RegExp(`^Open messages with ${TEN[0].name}`))); await settle();
  await fireEvent.press(view.getByLabelText(`View ${TEN[0].name} contact details`)); await settle();
  expect([top(), bars(view)]).toEqual(['ContactView', 6]);
  await fireEvent.press(view.getByRole('tab', { name: /^Clients, tab/ })); await settle();
  expect([focusedTab(), bars(view)]).toEqual(['ClientsStack', 6]);
  await act(async () => ref.goBack()); await settle();
  expect([top(), bars(view)]).toEqual(['ContactView', 6]);
  await act(async () => ref.goBack()); await settle();
  expect([top(), bars(view)]).toEqual(['ClientMessages', 0]);
});
