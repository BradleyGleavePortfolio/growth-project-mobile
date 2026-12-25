/**
 * CHAT-COMMUNITY-M (owner #ALM-E132 on ALM-D112: "coach community button can stay name chat but needs to open the
 * slack system"). D112 asked about the paused job COMMUNITY-ONLY-M, the owner's #203-E164: "coaches still have a
 * separate Messages tab, and Community hides behind a button inside it - it should be a community button -> straight
 * to the slack like system". The button is the coach's chat tab on the bar (label Messages, the chat bubble). It keeps
 * its name and opens the Community spaces home (CoachSpacesHomeScreen), with the switches the store build sets:
 * coachTabsV2, coachCommunity, communityHomeV2 and communitySpaceChat on, server messaging_core_v2 on.
 *
 * t1 a tap on the tab lands on CommunityStack > CoachCommunityHome, the spaces home (testID coach-home).
 * t2 the tab keeps its name, its chat bubble and its place, and stays selected on the spaces home; a second tap there
 *    changes nothing, and from a page opened in Community it goes back to the spaces home (never the Messages list).
 * t3 with coachCommunity off there is no Community: the tab opens the Messages list as today, with no Community
 *    button; with both spaces switches off the tab never opens the older Community page.
 * t4 each switch off in turn: coachTabsV2, coachCommunity, or both spaces switches, and the tab is main's (the
 *    Messages list; with Community open from the list, a tap goes back to the list). One spaces switch alone still
 *    draws the spaces home (CoachCommunityNavigator's own rule), so the tab still opens it.
 * t5 with the store build switches a client's chat still opens in Messages over the list, Back lands on the list:
 *    a message push (the id only, through the list's row; or the id and name) and openInboxChat from Overview and
 *    from a client's file, the calls CommandCenterScreen.tsx:101 and ClientDetailScreen.tsx:248 make.
 * t6 (t4 at 64213a0b) the Messages list itself is unchanged, on both lists: its title, then Community, Reports and
 *    Broadcasts, in that order, and its Community button still opens the spaces home.
 * t7 (fix round 1; owner #ALM-E146: "the chats button at the bottom of the app needs to open the main page of the slack
 *    system - NOT any other chat pages") whatever page was left open in Community, a tap lands on the spaces home: from
 *    another tab, on the page itself, and after a push covered a full-screen space chat (no bar there).
 * t8 a page that holds its Back is asked first (New space steps back with its entries kept), and an unsent broadcast
 *    stays open under its own tab and still asks before it closes.
 * t9 Broadcasts has a door on the Clients tab, on both client lists, exactly while the tab opens Community. A first read
 *    that failed is read again on the list's pull and when the phone is back online (fix round 2).
 * t10 (fix round 2) the spaces home has two halves, Home (the spaces) and Activity. A tap shows Home, whatever half was
 *    left open; everything else (Back, a link, the Messages list's Community button) leaves the half as it was.
 * t11 (CLIENT-MESSAGES-ROW-M, owner #203-E227) the row "Client messages", first on the spaces home: the number of the tab's
 *    own badge, from the tab's own read; it opens the list of client chats, and Back leads to the spaces home.
 *
 * Real: CoachNavigator, CoachCommunityNavigator, the coach's MessagesScreen with both lists and its three header
 * entries, the push router and coachInbox. Stand-ins: HTTP, realtime, the signed-in coach, the server switches, the
 * theme, icons, the terms gate, the drafts card, and every other screen (labels, as coachTabsV2.test.tsx does; Overview
 * and the client's file are probes that make their screen's openInboxChat call). The spaces home is a leaf with the
 * real page's testID, checked against CoachSpacesHomeScreen.tsx in t1, and the real page in t10. New space and the
 * broadcast composer are real, and so are both client lists in t9. In t11 the server's unread answer, the clock of the
 * tab's read (30 s) and the signed-in coach are the test's own.
 */
import React from 'react';
import { Alert, Animated, Platform, Text, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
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
const mockLists: { inbox: object[]; roster: object[] } = { inbox: [], roster: [] };
const mockCommunity: Record<string, object> = {}; // t10, t11: the server's answers for the real spaces home, by path (an Error: none)
const NONE_NEW = { data: { total: 0, by_client: {}, closed_client_ids: [] as string[] } };
const mockUnread = jest.fn(async () => NONE_NEW); // GET /coach/messages/unread-count, which the tab's badge reads
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => Promise.resolve(String(url).startsWith('/coach/messages/inbox')
      ? { data: { items: mockLists.inbox, next_cursor: null, total_unread: mockLists.inbox.length, closed_client_ids: [] } }
      : mockCommunity[String(url).split('?')[0]] instanceof Error ? Promise.reject(mockCommunity[String(url).split('?')[0]])
        : { data: mockCommunity[String(url).split('?')[0]] ?? {}, headers: {} }),
    post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn(),
  },
  coachApi: {
    getClients: async () => ({ data: mockLists.roster }),
    getUnreadCounts: () => mockUnread(),
  },
}));
jest.mock('../../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => () => undefined }));
const mockMe = { id: 'c0ac4000-0000-4000-8000-0000000000c1', role: 'coach' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
// The server switch messaging_core_v2 picks the list: on, CoachInboxV2; off, the older list. Both draw the header.
// `broadcasts` is the server's answer the Broadcasts button waits for (FEATURE_COACH_BROADCASTS); 'failed' is no answer.
const mockServer: { v2: boolean; broadcasts: boolean | 'failed'; broadcastReads: number } = { v2: true, broadcasts: true, broadcastReads: 0 };
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockServer.v2 }, isLoading: false }) }));
// The header's other two entries are real; their reads answer so both draw (none waiting, broadcasts on).
jest.mock('../../hooks/useCoachCommunity', () => ({ ...jest.requireActual('../../hooks/useCoachCommunity'), useCoachFlagged: () => ({ data: [] }) }));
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
leaves('CoachNavigator.tsx', ['../screens/coach/MessagesScreen', '../screens/coach/broadcasts/BroadcastComposerScreen']);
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
const mockSeen: string[] = [];
jest.doMock('../../screens/coach/ClientMessagesScreen', () => ({
  __esModule: true,
  default: function Chat({ route }: { route: { params: { clientId: string } } }) {
    const { clientId } = route.params;
    require('@react-navigation/native').useFocusEffect(require('react').useCallback(() => { mockSeen.push(clientId); }, [clientId]));
    return <Text>ClientMessagesScreen</Text>;
  },
}));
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

describe('LS attack on CLIENT-MESSAGES-ROW-M: row, badge, list and way back', () => {
  const SPACES_HOME = ['CommunityStack', ['CoachCommunityHome']];
  const community = () => [focusedTab(), stackOf('CommunityStack')];
  const openIn = async (tab: string, screen: string, params?: object) => {
    await act(async () => ref.navigate(tab, { screen, params, initial: false }));
    await settle();
    expect([focusedTab(), top()]).toEqual([tab, screen]);
  };
  const SAM = { id: '5d3c1e7a-8b2f-4a6d-9e10-7f4b2c8d9a02', name: 'Sam Ortiz' };
  const ROW = 'coach-home-client-messages';
  const WS = '00000001-0000-4000-8000-000000000000';
  const me = { feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
  const LIST = ['Messages', 'MessagesInbox'];
  const http = require('../../services/api').default;
  const get = http.get;
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'Date', 'performance', 'hrtime',
      'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
    mockSpaces.real = true;
    mockSeen.length = 0;
    http.get = get;
    Object.assign(mockCommunity, { '/community/me': me,
      '/community/cohorts': { cohorts: [{ id: SAM.id, name: 'Everyone', kind: 'chat', workspace_id: WS, member_count: 2, is_default: true, visibility: 'clients', unread_count: 0 }] } });
    mockLists.inbox = [thread(DANA), thread(SAM)];
    mockLists.roster = [rosterRow(DANA), rosterRow(SAM)];
  });
  afterEach(() => { jest.useRealTimers(); http.get = get; });
  const answer = (total: number, by: object = {}) => ({ data: { total, by_client: by, closed_client_ids: [] as string[] } });
  const server = (total: number, by?: object) => mockUnread.mockResolvedValue(answer(total, by) as never);
  const later = async () => { await act(async () => { jest.advanceTimersByTime(30_000); }); await settle(); };
  const tab = (view: View_) => view.getByRole('tab', { name: /^Messages\b.*, tab, 5 of 6$/ });
  const tapMessages = async (view: View_) => { await fireEvent.press(tab(view)); await settle(); };
  const openHome = async () => { const view = await mount(); await tapMessages(view); expect(community()).toEqual(SPACES_HOME); return view; };
  const back = async () => { await act(async () => ref.goBack()); await settle(); };
  const tapRow = async (view: View_) => { await fireEvent.press(view.getByTestId(ROW)); await settle(); };
  const said = (view: View_) => view.getByTestId(ROW).props.accessibilityLabel;
  const badge = (view: View_) => String(tab(view).props.accessibilityLabel).replace(', tab, 5 of 6', '');
  const openDana = async (view: View_) => {
    await fireEvent.press(view.getByLabelText(/^Open messages with Dana Cruz/));
    await settle();
    expect(where()).toEqual(DANAS_CHAT);
  };

  it.each([true, false])('a1 (v2 %s): an old chat left open over the list never comes in front by the row (nothing in it is marked read)', async (v2) => {
    mockServer.v2 = v2;
    const view = await openHome();
    await tapRow(view);
    await openDana(view);
    expect(mockSeen).toEqual([DANA.id]);
    await tapMessages(view);
    server(1, { [DANA.id]: 1 });
    await later();
    expect([said(view), badge(view)]).toEqual(['Open client messages, 1 new', 'Messages, 1']);
    mockSeen.length = 0;
    await tapRow(view);
    expect(where()).toEqual(LIST);
    expect(stackOf('Messages')).toEqual(['MessagesInbox']);
    expect(mockSeen).toEqual([]);
  });

  it.each([true, false])('a2 (v2 %s): a list read before the client wrote is read again when the row opens it', async (v2) => {
    mockServer.v2 = v2;
    mockLists.inbox = [{ ...thread(DANA), unread_count: 0 }];
    mockLists.roster = [rosterRow(DANA)];
    const view = await openHome();
    await tapRow(view);
    expect(view.queryByLabelText(/Dana Cruz, 1 unread/)).toBeNull();
    await back();
    mockLists.inbox = [thread(DANA)];
    server(1, { [DANA.id]: 1 });
    await later();
    expect(said(view)).toBe('Open client messages, 1 new');
    await tapRow(view);
    expect(view.getByLabelText(/Dana Cruz, 1 unread/)).toBeTruthy();
  });

  it.each([false, true])('a3 (old chat left open: %s): two fast taps open the list once; Back is the spaces, then Overview', async (chat) => {
    const view = await openHome();
    if (chat) { await tapRow(view); await openDana(view); await tapMessages(view); }
    const row = view.getByTestId(ROW);
    const press = row.props.onClick as (e: object) => void;
    await act(async () => { press({ stopPropagation: () => undefined }); press({ stopPropagation: () => undefined }); });
    await settle();
    expect(where()).toEqual(LIST);
    expect(stackOf('Messages')).toEqual(['MessagesInbox']);
    await back();
    expect(community()).toEqual(SPACES_HOME);
    if (!chat) { await back(); expect(focusedTab()).toBe('CommandCenter'); }
  });

  it('a4: an unsent broadcast: one question; Keep stays on it, Discard is the list, and Back the spaces', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = await mount();
    await openIn('Messages', 'CoachBroadcastComposer');
    await fireEvent.changeText(view.getByTestId('composer-body'), 'Gym closed Monday');
    await tapMessages(view);
    await tapRow(view);
    expect(alert).toHaveBeenCalledTimes(1);
    expect([focusedTab(), top()]).toEqual(['Messages', 'CoachBroadcastComposer']);
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.text === 'Discard')?.onPress?.());
    await settle();
    expect(where()).toEqual(LIST);
    expect(stackOf('Messages')).toEqual(['MessagesInbox']);
    await back();
    expect(community()).toEqual(SPACES_HOME);
    alert.mockRestore();
  });

  it.each([['its button Community', 'messages-community-entry'], ['a tap on Messages', null]])('a5: from the list by %s, the arrow of Community leads to the tab the coach came from', async (_, id) => {
    const view = await openHome();
    await tapRow(view);
    if (id) { await fireEvent.press(view.getByTestId(id)); await settle(); } else await tapMessages(view);
    expect(community()).toEqual(SPACES_HOME);
    await fireEvent.press(view.getByTestId('community-back'));
    await settle();
    expect(focusedTab()).toBe('CommandCenter');
  });

  it('a6: a notice still looking for its client when the coach goes on to the row opens no chat later', async () => {
    mockLists.inbox = [];
    mockLists.roster = [];
    const view = await openHome();
    const detach = attachPushNavigator(ref);
    setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
    let go: () => void = () => undefined;
    const held = new Promise<void>((r) => { go = r; });
    let asked = 0;
    http.get = async (url: string) => { if (String(url).startsWith('/coach/messages/inbox')) { asked += 1; await held; } return get(url); };
    await act(async () => routePushTap('Messages', { clientId: DANA.id }, 'late-1'));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(where().slice(0, 2)).toEqual(LIST);
    expect(asked).toBeGreaterThan(0);
    await act(async () => { fireEvent.press(tab(view)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(community()).toEqual(SPACES_HOME);
    await act(async () => { fireEvent.press(view.getByTestId(ROW)); });
    mockLists.inbox = [thread(DANA)];
    mockLists.roster = [rosterRow(DANA)];
    await act(async () => { go(); });
    await settle();
    expect(where()).toEqual(LIST);
    detach();
  });

  it('a7: right after the chat was read and the coach is back on Community, the row says so (no half minute)', async () => {
    server(1, { [DANA.id]: 1 });
    const view = await openHome();
    await tapRow(view);
    await openDana(view);
    server(0);
    mockLists.inbox = [{ ...thread(DANA), unread_count: 0 }];
    await back();
    expect(view.queryByLabelText(/Dana Cruz, 1 unread/)).toBeNull();
    await back();
    expect([said(view), badge(view)]).toEqual(['Open client messages, All read', 'Messages']);
  });

  it.each([[true, false, true], [false, true, true], [false, false, false]])('a9 (communityHomeV2 %s, communitySpaceChat %s): row on the page: %s', async (home, chat, there) => {
    Object.assign(mockFlags, { communityHomeV2: home, communitySpaceChat: chat });
    const view = await mount();
    await tapMessages(view);
    if (there) { expect(community()).toEqual(SPACES_HOME); await tapRow(view); expect(where()).toEqual(LIST); return; }
    expect(where()).toEqual(LIST);
    await act(async () => ref.navigate('CommunityStack'));
    await settle();
    expect(view.queryByTestId(ROW)).toBeNull();
  });

  it('a9b: coachCommunity off: the tab opens the list, as before', async () => {
    mockFlags.coachCommunity = false;
    const view = await mount();
    await tapMessages(view);
    expect(where()).toEqual(LIST);
  });

  it('a10: while the spaces are still being read, the row stands there already (it needs none of them)', async () => {
    server(1);
    http.get = (url: string) => (String(url).startsWith('/community/cohorts') ? new Promise(() => undefined) : get(url));
    const view = await mount();
    await fireEvent.press(tab(view));
    await act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); });
    expect(view.getByTestId('coach-home-loading')).toBeTruthy();
    expect(badge(view)).toBe('Messages, 1');
    expect(view.queryByTestId(ROW)).toBeTruthy();
  });

  it('a11: Activity left open, a notice opens a chat; Back, Back leaves Activity as it was; the next tap shows the row', async () => {
    const view = await openHome();
    await fireEvent.press(view.getByTestId('coach-home-tab-activity'));
    await settle();
    const detach = attachPushNavigator(ref);
    setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
    await act(async () => routePushTap('Messages', { clientId: DANA.id, clientName: DANA.name }, 'act-1'));
    await settle();
    await waitFor(() => expect(where()).toEqual(DANAS_CHAT));
    await back(); await back();
    expect(community()).toEqual(SPACES_HOME);
    expect(view.queryByTestId(ROW)).toBeNull();
    await tapMessages(view);
    expect(view.getByTestId(ROW)).toBeTruthy();
    detach();
  });

  it('a14: an older answer that comes after a newer one: row and badge stay one number', async () => {
    const view = await openHome();
    const waiting: ((n: number) => void)[] = [];
    mockUnread.mockImplementation(() => new Promise((done) => { waiting.push((n) => done(answer(n) as never)); }) as never);
    await act(async () => { jest.advanceTimersByTime(30_000); });
    await act(async () => { jest.advanceTimersByTime(30_000); });
    expect(waiting).toHaveLength(2);
    await act(async () => waiting[1](2));
    expect([said(view), badge(view)]).toEqual(['Open client messages, 2 new', 'Messages, 2']);
    await act(async () => waiting[0](5));
    expect([said(view), badge(view)]).toEqual(['Open client messages, 5 new', 'Messages, 5']);
  });

  it('a15: Reports opened from the list and left open is closed by the row', async () => {
    const view = await openHome();
    await tapRow(view);
    await openIn('Messages', 'CoachCommunityModeration');
    await tapMessages(view);
    await tapRow(view);
    expect(where()).toEqual(LIST);
    expect(stackOf('Messages')).toEqual(['MessagesInbox']);
  });

  it('a16: a chat opened from Overview, then the row twice with Community between: the list each time, never the old chat', async () => {
    const view = await mount();
    await fireEvent.press(view.getByText('Overview probe'));
    await settle();
    expect(where()).toEqual(DANAS_CHAT);
    mockSeen.length = 0;
    for (let i = 0; i < 2; i += 1) {
      await tapMessages(view);
      await tapRow(view);
      expect(where()).toEqual(LIST);
      expect(stackOf('Messages')).toEqual(['MessagesInbox']);
      expect(ref.getRootState().routes.find((r) => r.name === 'Messages')?.params).toBeUndefined();
    }
    expect(mockSeen).toEqual([]);
    await back();
    expect(community()).toEqual(SPACES_HOME);
  });

  it('a18: a chat read by a client who is no longer on the list: the row falls back to All read with the badge; an answer without a total is none new', async () => {
    server(1);
    const view = await openHome();
    mockUnread.mockResolvedValue({ data: {} } as never);
    await later();
    expect([said(view), badge(view)]).toEqual(['Open client messages, All read', 'Messages']);
  });

  it.each([['the id alone', {}], ['id and name', { clientName: SAM.name }]])('a19: the list is open by the row, an old chat was over it before; a notice for Sam (%s) opens Sam; Back the list, Back the spaces, Back Overview', async (_, more) => {
    const view = await openHome();
    await tapRow(view);
    await openDana(view);
    await tapMessages(view);
    await tapRow(view);
    expect(where()).toEqual(LIST);
    const detach = attachPushNavigator(ref);
    setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
    await act(async () => routePushTap('Messages', { clientId: SAM.id, ...more }, `sam-${Object.keys(more).length}`));
    await settle();
    await waitFor(() => expect(where().slice(0, 3)).toEqual(['Messages', 'ClientMessages', SAM.id]));
    expect(stackOf('Messages')).toEqual(['MessagesInbox', 'ClientMessages']);
    await back();
    expect(where()).toEqual(LIST);
    await back();
    expect(community()).toEqual(SPACES_HOME);
    await back();
    expect(focusedTab()).toBe('CommandCenter');
    detach();
  });

  it('a20: the coach leaves by the row while the answer of the count is out, reads the chat, and an answer from before the reading comes late: row and badge agree, and the next read mends both', async () => {
    server(1, { [DANA.id]: 1 });
    const view = await openHome();
    let late: () => void = () => undefined;
    mockUnread.mockImplementationOnce((() => new Promise((done) => { late = () => done(answer(1) as never); })) as never);
    await act(async () => { jest.advanceTimersByTime(30_000); });
    await tapRow(view);
    await openDana(view);
    server(0);
    await back(); await back();
    await later();
    expect([said(view), badge(view)]).toEqual(['Open client messages, All read', 'Messages']);
    await act(async () => late());
    expect([said(view), badge(view)]).toEqual(['Open client messages, 1 new', 'Messages, 1']);
    await later();
    expect([said(view), badge(view)]).toEqual(['Open client messages, All read', 'Messages']);
  });
});
