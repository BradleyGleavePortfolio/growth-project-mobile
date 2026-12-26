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
 *    left open; so does the Messages list's Community button (t12);
 *    everything else (Back, a link) leaves the half as it was.
 * t11 (CLIENT-MESSAGES-ROW-M, owner #203-E227) the row "Client messages", first on the spaces home: the number of the tab's
 *    own badge, from the tab's own read; it opens the list of client chats, and Back leads to the spaces home.
 * t12 (CLIENT-MESSAGES-ROW-M-2) the loading page has no row; the number is read again when the home comes to the front
 *    and on its pull; the list has an arrow, and it, the button Community, the tab and Android's Back lead to the spaces,
 *    from where Back is the tab the coach came from. Android's dispatch of its Back is the test's own.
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
import { Alert, Animated, BackHandler, Dimensions, Platform, StyleSheet, Text, View, type ScaledSize } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';
import { engine, findParts, pageLayout, type Part } from '../../testSupport/pageLayout';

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

describe('CHAT-COMMUNITY-M: the coach chat tab opens the Community spaces', () => {
  it.each([true, false])('t1 (messaging_core_v2 %s): with the store build switches a tap on the chat tab lands on the spaces home', async (v2) => {
    mockServer.v2 = v2;
    const spacesHome = fs.readFileSync(path.join(__dirname, '..', '..', 'screens', 'community', 'CoachSpacesHomeScreen.tsx'), 'utf8');
    expect(spacesHome).toContain('testID="coach-home"'); // the leaf above carries the real page's id
    const view = await mount();
    expect(focusedTab()).toBe('CommandCenter');
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    expect(view.getByTestId('coach-home')).toBeTruthy();
    expect(view.getByText('CoachSpacesHomeScreen')).toBeTruthy();
    expect(view.queryByText('CoachCommunityHomeScreen')).toBeNull();
  });

  it('t2: the chat tab keeps its name, its chat bubble and its place, and stays selected on the spaces home', async () => {
    const view = await mount();
    const tabs = barTabs(view);
    expect(tabs).toHaveLength(6);
    expect(tabs[4]).toBe(chatTab(view));
    expect(within(chatTab(view)).getByText('Messages')).toBeTruthy();
    expect(within(chatTab(view)).getAllByTestId('chatbubble-outline').length).toBeGreaterThan(0);
    expect(view.queryByRole('tab', { name: /^(Community|Chat)\b/ })).toBeNull();
    await tapChatTab(view);
    expect(chatTab(view)).toBeSelected();
    expect(within(chatTab(view)).getByText('Messages')).toBeTruthy();
    expect(barTabs(view)).toHaveLength(6);
  });

  it('t2: a second tap on the spaces home changes nothing; from a page opened there it goes back to the spaces home', async () => {
    const view = await mount();
    await tapChatTab(view);
    const opened = JSON.stringify(ref.getRootState());
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    expect(JSON.stringify(ref.getRootState())).toBe(opened);
    await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityInbox' }));
    await settle();
    await tapChatTab(view);
    expect([focusedTab(), stackOf('CommunityStack')]).toEqual(['CommunityStack', ['CoachCommunityHome']]);
    expect(chatTab(view)).toBeSelected();
    expect(stackOf('Messages')).toBeUndefined(); // the Messages list never opened
  });

  it('t3: with coachCommunity off there is no Community: the chat tab opens the Messages list as today, with no Community button', async () => {
    mockFlags.coachCommunity = false;
    const view = await mount();
    expect(ref.getRootState().routeNames).not.toContain('CommunityStack');
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['Messages', 'MessagesInbox']);
    expect(view.getByTestId('coach-inbox')).toBeTruthy();
    expect(view.queryByTestId('messages-community-entry')).toBeNull();
    expect(view.queryByTestId('coach-home')).toBeNull();
  });

  it('t3: with both spaces switches off the chat tab never opens the older Community page; it opens the Messages list', async () => {
    Object.assign(mockFlags, { communityHomeV2: false, communitySpaceChat: false });
    const view = await mount();
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['Messages', 'MessagesInbox']);
    expect(view.queryByText('CoachCommunityHomeScreen')).toBeNull();
  });

  // Main's tab, by each switch the rule reads: [switches off, the tab's route then page, Community open from the list].
  it.each([
    [['coachTabsV2'], ['Messages', 'Messages'], 'its own tab'],
    [['coachCommunity'], ['Messages', 'MessagesInbox'], 'none'],
    [['communityHomeV2', 'communitySpaceChat'], ['Messages', 'MessagesInbox'], 'the older page'],
  ] as const)('t4: %j off: the chat tab opens %j, the Messages list, as on main', async (off, list, community) => {
    for (const k of off) mockFlags[k] = false;
    const view = await mount();
    await tapAnyChatTab(view);
    expect([focusedTab(), top()]).toEqual(list);
    expect(view.queryByTestId('coach-home')).toBeNull();
    if (community === 'its own tab') {
      // The older bar: Community is its own tab and Messages is the list itself, as on main.
      expect(view.getByRole('tab', { name: 'Community, tab, 5 of 6' })).toBeTruthy();
      return;
    }
    if (community === 'none') {
      expect(ref.getRootState().routeNames).not.toContain('CommunityStack');
      return;
    }
    // COACHTABS' entry rule, as on main: Community opens from the list's button, the tab stays selected and a tap goes back.
    await fireEvent.press(view.getByTestId('messages-community-entry'));
    await settle();
    expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    expect(view.getByText('CoachCommunityHomeScreen')).toBeTruthy();
    expect(chatTab(view)).toBeSelected();
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['Messages', 'MessagesInbox']);
  });

  it.each(['communityHomeV2', 'communitySpaceChat'])('t4: %s off alone: the other still draws the spaces home, so the tab still opens it', async (off) => {
    mockFlags[off] = false;
    const view = await mount();
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    expect(view.getByTestId('coach-home')).toBeTruthy();
  });

  describe.each([true, false])('t5 (messaging_core_v2 %s): with the store build switches a client chat still opens in Messages over the list', (v2) => {
    beforeEach(() => {
      mockServer.v2 = v2;
      mockLists.inbox = [thread(DANA)];
      mockLists.roster = [rosterRow(DANA)];
    });
    /** On Dana's chat, the list right beneath; Back lands on the list; the tab from there still opens Community. */
    const endsOnDanasChat = async (view: View_) => {
      await waitFor(() => expect(where()).toEqual(DANAS_CHAT));
      expect(stackOf('Messages')).toEqual(['MessagesInbox', 'ClientMessages']);
      await act(async () => ref.goBack());
      await settle();
      expect([focusedTab(), top()]).toEqual(['Messages', 'MessagesInbox']);
      expect(view.getByTestId(v2 ? 'coach-inbox' : 'coach-messages')).toBeTruthy();
      await tapChatTab(view);
      expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    };

    it.each([
      ["the message push (Dana's id only, opened by Dana's row on the list)", { clientId: DANA.id }],
      ['a notification naming Dana (id and name)', { clientId: DANA.id, clientName: DANA.name }],
    ])('%s', async (_, params) => {
      const view = await mount();
      await tapChatTab(view); // the coach is on the spaces home when the push is tapped
      const detach = attachPushNavigator(ref);
      setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
      await act(async () => routePushTap('Messages', params, `message-${v2}-${Object.keys(params).length}`));
      await settle();
      await endsOnDanasChat(view);
      detach();
    });

    it('openInboxChat from Overview (an inbox or message row)', async () => {
      const view = await mount();
      await fireEvent.press(view.getByText('Overview probe'));
      await settle();
      await endsOnDanasChat(view);
    });

    it("openInboxChat from a client's file (its Message buttons)", async () => {
      const view = await mount();
      await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: DANA.id, clientName: DANA.name }, initial: false }));
      await settle();
      await fireEvent.press(view.getByText('Client file probe'));
      await settle();
      await endsOnDanasChat(view);
      expect(stackOf('ClientsStack')).toEqual(['ClientsList', 'ClientDetail']);
    });
  });

  it.each([true, false])('t6 (t4 at 64213a0b; messaging_core_v2 %s): the Messages list is unchanged: title, then Community, Reports, Broadcasts; Community opens the spaces home', async (v2) => {
    mockServer.v2 = v2;
    const view = await mount();
    // The list is still where every message push and Overview's inbox send the coach (navigate, not a tab tap).
    await act(async () => ref.navigate('Messages', { screen: 'MessagesInbox' }));
    await settle();
    expect([focusedTab(), top()]).toEqual(['Messages', 'MessagesInbox']);
    const list = view.getByTestId(v2 ? 'coach-inbox' : 'coach-messages');
    expect(within(list).getByText('Messages')).toBeTruthy();
    const entries = within(list).getAllByTestId(/^messages-(community|community-reports|broadcasts)-entry$/);
    expect(entries.map((e) => e.props.testID)).toEqual(ENTRIES);
    expect(entries[0].props.accessibilityLabel).toBe('Community');
    expect(within(entries[0]).getByText('Community')).toBeTruthy();
    expect(within(entries[1]).getByText('Reports')).toBeTruthy();
    expect(within(entries[2]).getByText('Broadcasts')).toBeTruthy();
    await fireEvent.press(entries[0]);
    await settle();
    expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    expect(view.getByTestId('coach-home')).toBeTruthy();
  });

  // Fix round 1. SPACES_HOME alone: nothing is left open over it.
  const SPACES_HOME = ['CommunityStack', ['CoachCommunityHome']];
  const community = () => [focusedTab(), stackOf('CommunityStack')];
  const tapTab = async (view: View_, name: string) => {
    await fireEvent.press(view.getByRole('tab', { name }));
    await settle();
  };
  /** A page opened over the spaces home, as a link or a row opens it. */
  const openIn = async (tab: string, screen: string, params?: object) => {
    await act(async () => ref.navigate(tab, { screen, params, initial: false }));
    await settle();
    expect([focusedTab(), top()]).toEqual([tab, screen]);
  };

  describe('t7: a tap always lands on the spaces home, whatever page was left open in Community', () => {
    beforeEach(() => Object.assign(mockFlags, { communityDm: true, communityEvents: true, communitySearch: true }));
    const PAGES: [string, object][] = [
      ['CommunityDmThread', { recipientId: DANA.id }], ['CoachCommunityDmList', {}], ['CoachCommunityInbox', {}],
      ['CoachCommunityModeration', {}], ['CoachCommunityEvents', {}], ['CoachCommunitySearch', {}],
      ['CoachCommunityCohortDetail', { cohortId: DANA.id }],
    ];

    it.each(PAGES)('on %s: a tap on the selected tab', async (page, params) => {
      const view = await mount();
      await openIn('CommunityStack', page, params);
      expect(chatTab(view)).toBeSelected();
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(view.getByTestId('coach-home')).toBeTruthy();
      expect(stackOf('Messages')).toBeUndefined(); // still never the Messages list
    });

    it.each(['Overview, tab, 1 of 6', 'Programs, tab, 2 of 6', 'Money, tab, 3 of 6', 'Calendar, tab, 4 of 6', 'Clients, tab, 6 of 6'])(
      'a direct message left open two pages deep, then %s, then the chat tab', async (other) => {
        const view = await mount();
        await tapChatTab(view);
        await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityDmList' }));
        await act(async () => ref.navigate('CommunityStack', { screen: 'CommunityDmThread', params: { recipientId: DANA.id } }));
        await settle();
        expect(community()).toEqual(['CommunityStack', ['CoachCommunityHome', 'CoachCommunityDmList', 'CommunityDmThread']]);
        await tapTab(view, other);
        expect(focusedTab()).not.toBe('CommunityStack');
        await tapChatTab(view);
        expect(community()).toEqual(SPACES_HOME);
        await tapChatTab(view); // and a second tap stays there
        expect(community()).toEqual(SPACES_HOME);
      },
    );

    it('a full-screen space chat left open (no bar), a client message push, then the chat tab: the spaces home with its bar', async () => {
      mockLists.inbox = [thread(DANA)];
      mockLists.roster = [rosterRow(DANA)];
      const view = await mount();
      const detach = attachPushNavigator(ref);
      setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
      await openIn('CommunityStack', 'CommunitySpaceChat', { cohortId: DANA.id });
      expect(view.queryAllByRole('tab', { name: /, tab, \d of 6$/ })).toHaveLength(0);
      await act(async () => routePushTap('Messages', { clientId: DANA.id, clientName: DANA.name }, 'space-chat-left-open'));
      await settle();
      expect(where()).toEqual(DANAS_CHAT);
      await tapChatTab(view);
      detach();
      expect(community()).toEqual(SPACES_HOME);
      expect(barTabs(view)).toHaveLength(6);
      expect(stackOf('Messages')).toEqual(['MessagesInbox', 'ClientMessages']); // the client's chat stays where it was
    });

    it('control: a tap on the selected Clients tab goes back to its first page, the rule the chat tab now follows', async () => {
      const view = await mount();
      await openIn('ClientsStack', 'ClientDetail', { clientId: DANA.id, clientName: DANA.name });
      await tapTab(view, 'Clients, tab, 6 of 6');
      expect([focusedTab(), stackOf('ClientsStack')]).toEqual(['ClientsStack', ['ClientsList']]);
    });
  });

  describe('KEYBOARD-COACH-M: New message opens a chat in its own stack, and only while its page is open', () => {
    const NEW = ['CoachCommunityHome', 'CoachCommunityDmList', 'CoachCommunityDmNew'];
    /** New message over the direct messages, a tap on Dana, and the server's answer held back. */
    const tapDana = async () => {
      Object.assign(mockFlags, { communityDm: true });
      Object.assign(mockCommunity, { '/community/me': { feature_flag_state: 'enabled', workspace_id: COACH, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
        flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } });
      mockLists.roster = [rosterRow(DANA)];
      let answer: () => void = () => undefined;
      require('../../services/api').default.post.mockImplementation(() => new Promise((done) => { answer = () => done({ data: { thread: { thread_id: 't', workspace_id: COACH, other_user_id: DANA.id, created_at: null, last_message_at: null } }, headers: {} }); }));
      const view = await mount();
      await tapChatTab(view);
      for (const page of NEW.slice(1)) await act(async () => ref.navigate('CommunityStack', { screen: page }));
      await settle();
      expect(community()).toEqual(['CommunityStack', NEW]);
      await fireEvent.press(view.getByTestId(`coach-dm-new-row-${DANA.id}`));
      return { view, answered: async () => { await act(async () => answer()); await settle(); } };
    };

    it('control: the page still in front, and the chat takes its place', async () => {
      const { answered } = await tapDana();
      await answered();
      expect(community()).toEqual(['CommunityStack', [...NEW.slice(0, 2), 'CommunityDmThread']]);
    });

    it('the page was left by a tap on its tab: a late answer opens nothing', async () => {
      const { view, answered } = await tapDana();
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      await answered();
      expect(community()).toEqual(SPACES_HOME);
      expect(view.getByTestId('coach-home')).toBeTruthy();
    });

    it("another tab is in front: the chat takes New message's place in its own stack, and that tab stays as it was", async () => {
      const { view, answered } = await tapDana();
      await tapTab(view, 'Clients, tab, 6 of 6');
      await answered();
      expect([focusedTab(), stackOf('ClientsStack')]).toEqual(['ClientsStack', ['ClientsList']]);
      expect(stackOf('CommunityStack')).toEqual([...NEW.slice(0, 2), 'CommunityDmThread']);
    });
  });

  describe("t8: nothing unsent is lost without the page's own rule", () => {
    it.each([['on the page', null], ['from another tab', 'Clients, tab, 6 of 6']])('New space, %s: its hold on Back is asked first, the entries stay', async (_, other) => {
      const view = await mount();
      await openIn('CommunityStack', 'CoachCommunityNewSpace');
      await fireEvent.changeText(view.getByTestId('new-space-name'), 'Early lifters');
      await fireEvent.press(view.getByTestId('new-space-next'));
      await settle();
      expect(view.queryByTestId('new-space-name')).toBeNull(); // step 2, who can see it: the page holds its Back
      if (other) await tapTab(view, other);
      await tapChatTab(view);
      expect(community()).toEqual(['CommunityStack', ['CoachCommunityHome', 'CoachCommunityNewSpace']]);
      expect(view.getByTestId('new-space-name').props.value).toBe('Early lifters'); // back one step, as its own Back does
      await tapChatTab(view); // step 1 holds nothing: its Close leaves too
      expect(community()).toEqual(SPACES_HOME);
    });

    it.each(['ClientsStack', 'Messages'])('an unsent broadcast open in %s stays there, and still asks before it closes', async (tab) => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const view = await mount();
      await openIn(tab, 'CoachBroadcastComposer');
      await fireEvent.changeText(view.getByTestId('composer-body'), 'Gym closed Monday');
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(alert).not.toHaveBeenCalled(); // it was left open, not closed
      await act(async () => ref.navigate(tab));
      await settle();
      expect(top()).toBe('CoachBroadcastComposer');
      expect(view.getByTestId('composer-body').props.value).toBe('Gym closed Monday');
      await act(async () => ref.goBack());
      expect(alert).toHaveBeenCalledWith('Discard this message?', expect.any(String), expect.any(Array));
      expect(top()).toBe('CoachBroadcastComposer');
      alert.mockRestore();
    });
  });

  describe.each([['the store build client list', true], ['the older client list', false]])('t9: Broadcasts on the Clients tab, %s', (_, lookup) => {
    const DOOR = 'messages-broadcasts-entry'; // BroadcastsEntry's own id, the same button as in the Messages list's header
    const openClients = async (off: string[] = []) => {
      mockClients.real = true;
      mockFlags.coachClientLookup = lookup;
      for (const k of off) mockFlags[k] = false;
      const view = await mount();
      await fireEvent.press(view.getByRole('tab', { name: /^Clients, tab, \d of 6$/ }));
      await settle();
      expect([focusedTab(), top()]).toEqual(['ClientsStack', 'ClientsList']);
      expect(view.getByTestId(lookup ? 'lookup-invite' : 'clients-invite-pill')).toBeTruthy(); // the list's own header is up
      return view;
    };

    it.each([['with one client', true], ['with no clients', false]])('%s: the same button opens Broadcasts, and Back returns to Clients', async (__, some) => {
      mockLists.roster = some ? [rosterRow(DANA)] : [];
      const view = await openClients();
      const door = view.getByTestId(DOOR);
      expect(door.props.accessibilityLabel).toBe('Open broadcasts');
      expect(within(door).getByText('Broadcasts')).toBeTruthy();
      expect(within(door).getByTestId('megaphone-outline')).toBeTruthy();
      await fireEvent.press(door);
      await settle();
      expect([focusedTab(), stackOf('ClientsStack')]).toEqual(['ClientsStack', ['ClientsList', 'CoachBroadcasts']]);
      await act(async () => ref.goBack());
      await settle();
      expect([focusedTab(), top()]).toEqual(['ClientsStack', 'ClientsList']);
    });

    it('is not there while the server has broadcasts off', async () => {
      mockServer.broadcasts = false;
      expect((await openClients()).queryByTestId(DOOR)).toBeNull();
    });

    it.each([[['coachTabsV2']], [['coachCommunity']], [['communityHomeV2', 'communitySpaceChat']]])(
      "%j off (the tab opens the Messages list): the list's header stays its only place", async (off) => {
        const view = await openClients(off);
        expect(view.queryByTestId(DOOR)).toBeNull();
        await tapAnyChatTab(view);
        expect(focusedTab()).toBe('Messages');
        expect(view.getByTestId(DOOR)).toBeTruthy();
      },
    );

    it.each(['communityHomeV2', 'communitySpaceChat'])('%s off alone: the tab still opens Community, so the door stays on Clients', async (off) => {
      expect((await openClients([off])).getByTestId(DOOR)).toBeTruthy();
    });

    // Fix round 2 (LO C1, LS C1). The Clients tab mounts with the app, so its one read is made at start-up.
    const pull = async (view: View_) => {
      await act(async () => { view.getByTestId(lookup ? 'lookup-scroll' : 'clients-list').props.refreshControl.props.onRefresh(); });
      await settle();
    };

    it('a first read that failed is read again on the pull, and only then', async () => {
      mockServer.broadcasts = 'failed';
      const view = await openClients();
      expect(view.queryByTestId(DOOR)).toBeNull();
      await pull(view); // still no answer
      expect(view.queryByTestId(DOOR)).toBeNull();
      mockServer.broadcasts = true;
      await pull(view);
      expect(view.getByTestId(DOOR)).toBeTruthy();
      expect(mockServer.broadcastReads).toBe(3);
      await pull(view); // answered: a pull asks nothing more
      expect(mockServer.broadcastReads).toBe(3);
    });

    it('a first read that failed is read again when the phone is back online', async () => {
      mockServer.broadcasts = 'failed';
      const view = await openClients();
      await act(async () => NetInfo.__setState({ isConnected: false, isInternetReachable: false }));
      await settle();
      expect(view.queryByTestId(DOOR)).toBeNull();
      mockServer.broadcasts = true;
      await act(async () => NetInfo.__setState({ isConnected: true, isInternetReachable: true }));
      await settle();
      expect(view.getByTestId(DOOR)).toBeTruthy();
    });
  });

  describe('t10: a tap shows the spaces, not the Activity half left open (the real spaces home)', () => {
    const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
    const space = { id: id(12), name: 'Everyone', kind: 'chat' };
    beforeEach(() => {
      mockSpaces.real = true;
      // One space, and one unread reply in Activity, as the server sends them (CoachActivity.test.tsx).
      Object.assign(mockCommunity, {
        '/community/me': { feature_flag_state: 'enabled', workspace_id: id(1), membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
          flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } },
        '/community/cohorts': { cohorts: [{ ...space, workspace_id: id(1), member_count: 12, is_default: true, visibility: 'clients', unread_count: 0 }] },
        '/community/me/activity': { filter: 'all', next_before: null, unread_count: 1, items: [{
          id: id(201), kind: 'reply', created_at: '2026-11-27T10:00:00.000Z', unread: true, workspace_id: id(1), space,
          message: { kind: 'text', excerpt: 'Very filling.', voice_duration_ms: null }, thread_message_id: id(401),
          actor: { id: id(301), name: 'Maya', is_coach: false, avatar_url: null },
        }] },
      });
    });
    /** What the coach looks at on the spaces home: the half picked in the switch, and what is drawn under it. */
    const half = (view: View_) => ({
      home: view.getByTestId('coach-home-tab-home').props.accessibilityState.selected,
      spaces: view.queryByTestId('coach-home-new-space') !== null,
      activity: view.queryByTestId('coach-activity-list') !== null,
    });
    const HOME = { home: true, spaces: true, activity: false };
    const ACTIVITY = { home: false, spaces: false, activity: true };
    const lookAtActivity = async () => {
      const view = await mount();
      await tapChatTab(view);
      expect(half(view)).toEqual(HOME); // the first open
      await fireEvent.press(view.getByTestId('coach-home-tab-activity'));
      await settle();
      expect(half(view)).toEqual(ACTIVITY);
      return view;
    };
    const openActivityRow = async (view: View_) => {
      await fireEvent.press(view.getByTestId(`coach-activity-row-${id(201)}`));
      await settle();
      expect(community()).toEqual(['CommunityStack', ['CoachCommunityHome', 'CommunitySpaceChat']]);
    };

    it('Activity left open, then Clients, then Messages: the spaces', async () => {
      const view = await lookAtActivity();
      await tapTab(view, 'Clients, tab, 6 of 6');
      expect(focusedTab()).toBe('ClientsStack');
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(HOME);
    });

    it('on Activity, a second tap on Messages: the spaces', async () => {
      const view = await lookAtActivity();
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(HOME);
    });

    it('a chat opened from an Activity row, left by a link, then Messages: the spaces', async () => {
      const view = await lookAtActivity();
      await openActivityRow(view);
      await act(async () => ref.navigate('ClientsStack')); // the space chat is full screen, with no bar
      await settle();
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(HOME);
    });

    it('the Inbox opened over Activity, then Messages: the spaces', async () => {
      const view = await lookAtActivity();
      await openIn('CommunityStack', 'CoachCommunityInbox');
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(HOME);
    });

    it('New space over Activity holds its typed words first; the next tap shows the spaces', async () => {
      const view = await lookAtActivity();
      await openIn('CommunityStack', 'CoachCommunityNewSpace');
      await fireEvent.changeText(view.getByTestId('new-space-name'), 'Early lifters');
      await fireEvent.press(view.getByTestId('new-space-next'));
      await settle();
      await tapChatTab(view);
      expect(top()).toBe('CoachCommunityNewSpace');
      expect(view.getByTestId('new-space-name').props.value).toBe('Early lifters');
      await tapChatTab(view);
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(HOME);
    });

    it('the page is asked only while it is mounted', async () => {
      const { onMessagesTap } = require('../coachInbox');
      const view = await mount();
      expect(onMessagesTap.size).toBe(0);
      await tapChatTab(view);
      expect(onMessagesTap.size).toBe(1);
      await view.unmount();
      expect(onMessagesTap.size).toBe(0);
    });

    it('control: Back from a chat opened out of an Activity row returns to Activity', async () => {
      const view = await lookAtActivity();
      await openActivityRow(view);
      await act(async () => ref.goBack());
      await settle();
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(ACTIVITY);
    });

    it("the Messages list's Community button shows the spaces, as the tab does (CLIENT-MESSAGES-ROW-M-2, point 5)", async () => {
      const view = await lookAtActivity();
      await act(async () => ref.navigate('Messages', { screen: 'MessagesInbox' }));
      await settle();
      await fireEvent.press(view.getByTestId('messages-community-entry'));
      await settle();
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(HOME);
    });

    it('control: a link to a space chat, then Back, leaves Activity open', async () => {
      const view = await lookAtActivity();
      await tapTab(view, 'Clients, tab, 6 of 6');
      await openIn('CommunityStack', 'CommunitySpaceChat', { cohortId: space.id });
      await act(async () => ref.goBack());
      await settle();
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(ACTIVITY);
    });
  });

  describe('t11: CLIENT-MESSAGES-ROW-M (owner #203-E227), the row "Client messages" on top of the spaces home', () => {
    const SAM = { id: '5d3c1e7a-8b2f-4a6d-9e10-7f4b2c8d9a02', name: 'Sam Ortiz' };
    const ROW = 'coach-home-client-messages';
    const WS = '00000001-0000-4000-8000-000000000000';
    const me = { feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
    const LIST = ['Messages', 'MessagesInbox'];
    beforeAll(() => { engine(); }, 120_000);
    beforeEach(() => {
      // The clock of the reads (setInterval) alone is the test's: the tab reads its number every 30 s.
      jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'Date', 'performance', 'hrtime',
        'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
      mockSpaces.real = true;
      Object.assign(mockCommunity, { '/community/me': me,
        '/community/cohorts': { cohorts: [{ id: SAM.id, name: 'Everyone', kind: 'chat', workspace_id: WS, member_count: 2, is_default: true, visibility: 'clients', unread_count: 0 }] } });
      mockLists.inbox = [thread(DANA), thread(SAM)];
      mockLists.roster = [rosterRow(DANA), rosterRow(SAM)];
    });
    afterEach(() => {
      jest.useRealTimers();
      Object.assign(mockMe, { id: COACH });
      mockTeam.role = 'head_coach';
      require('../../store/blockedUsersStore').useBlockedUsersStore.setState({ blocked: [] });
    });
    const answer = (total: number, closed: string[] = []) => ({ data: { total, by_client: {}, closed_client_ids: closed } });
    const server = (total: number, closed?: string[]) => mockUnread.mockResolvedValue(answer(total, closed));
    const noSignal = () => mockUnread.mockRejectedValue(new Error('Network Error'));
    /** Half a minute: the tab reads its number again. */
    const later = async () => {
      await act(async () => { jest.advanceTimersByTime(30_000); });
      await settle();
    };
    const tapMessages = async (view: View_) => {
      await fireEvent.press(view.getByRole('tab', { name: /^Messages\b.*, tab, 5 of 6$/ }));
      await settle();
    };
    const openHome = async () => {
      const view = await mount();
      await tapMessages(view);
      expect(community()).toEqual(SPACES_HOME);
      return view;
    };
    const back = async () => { await act(async () => ref.goBack()); await settle(); };
    const tapRow = async (view: View_) => { await fireEvent.press(view.getByTestId(ROW)); await settle(); };
    /** What the tab says, the words drawn on the row (its icons left out) and what VoiceOver says of it. */
    const shown = (view: View_) => ({
      tab: String(view.getByRole('tab', { name: /^Messages\b.*, tab, 5 of 6$/ }).props.accessibilityLabel).replace(', tab, 5 of 6', ''),
      row: within(view.getByTestId(ROW)).getAllByText(/^(?!.*-(outline|forward)$)/).map((t) => t.props.children),
      spoken: view.getByTestId(ROW).props.accessibilityLabel,
    });
    const NAME_ALONE = { tab: 'Messages', row: ['Client messages'], spoken: 'Open client messages' };
    const ALL_READ = { tab: 'Messages', row: ['Client messages', 'All read'], spoken: 'Open client messages, All read' };
    const counted = (n: number | string) => ({ tab: `Messages, ${n}`, row: ['Client messages', `${n} new`, n], spoken: `Open client messages, ${n} new` });

    it('stands first, over Reports; a client writes while the page is open, and the row counts with the badge, by one read', async () => {
      const view = await openHome();
      expect(view.getAllByTestId(/^coach-home-(client-messages|reports|inbox)$/).map((r) => r.props.testID)).toEqual([ROW, 'coach-home-reports', 'coach-home-inbox']);
      expect(shown(view)).toEqual(ALL_READ);
      const reads = mockUnread.mock.calls.length;
      server(1);
      await later();
      expect(shown(view)).toEqual(counted(1));
      expect(mockUnread).toHaveBeenCalledTimes(reads + 1);
    });

    it.each([[3, 3], [99, 99], [140, '99+']])('two clients with %i messages: "%s new"', async (total, said) => {
      server(total);
      expect(shown(await openHome())).toEqual(counted(said));
    });

    it.each([true, false])('(messaging_core_v2 %s) the row opens the list, a row there the chat; two times Back is the spaces, and what was read is gone from both', async (v2) => {
      mockServer.v2 = v2;
      server(1);
      const view = await openHome();
      await tapRow(view);
      expect(where()).toEqual(LIST);
      expect(view.getByTestId(v2 ? 'coach-inbox' : 'coach-messages')).toBeTruthy();
      await fireEvent.press(view.getByLabelText(/^Open messages with Dana Cruz/));
      await settle();
      expect(where()).toEqual(DANAS_CHAT);
      server(0);
      await back();
      expect(where()).toEqual(LIST);
      await back();
      expect(community()).toEqual(SPACES_HOME);
      expect(view.getByTestId('coach-home-tab-home').props.accessibilityState.selected).toBe(true);
      await later();
      expect(shown(view)).toEqual(ALL_READ);
    });

    it('a push opens a chat and Back is the list, as on main; left open there, the row still opens the list, and Back is the spaces', async () => {
      const view = await openHome();
      const detach = attachPushNavigator(ref);
      setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
      const push = async (id: string) => { await act(async () => routePushTap('Messages', { clientId: DANA.id }, id)); await settle(); };
      await push('row-1');
      await waitFor(() => expect(where()).toEqual(DANAS_CHAT));
      await back();
      expect(where()).toEqual(LIST);
      await push('row-2');
      await waitFor(() => expect(where()).toEqual(DANAS_CHAT));
      detach();
      await tapMessages(view);
      await tapRow(view);
      expect([focusedTab(), stackOf('Messages')]).toEqual(['Messages', ['MessagesInbox']]);
      await back();
      expect(community()).toEqual(SPACES_HOME);
    });

    it('an unsent broadcast left open over the list is asked about, never lost', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const view = await mount();
      await openIn('Messages', 'CoachBroadcastComposer');
      await fireEvent.changeText(view.getByTestId('composer-body'), 'Gym closed Monday');
      await tapMessages(view);
      await tapRow(view);
      expect(alert).toHaveBeenCalledWith('Discard this message?', expect.any(String), expect.any(Array));
      expect(view.getByTestId('composer-body').props.value).toBe('Gym closed Monday');
      alert.mockRestore();
    });

    it('no signal at the start: the name alone, and the row still opens the list; then the number, which a later failed read keeps', async () => {
      noSignal();
      mockCommunity['/community/cohorts'] = new Error('Network Error');
      const view = await openHome();
      expect(view.getByTestId('coach-home-error')).toBeTruthy();
      expect(shown(view)).toEqual(NAME_ALONE);
      await tapRow(view);
      expect(where()).toEqual(LIST);
      await back();
      server(2);
      await later();
      expect(shown(view)).toEqual(counted(2));
      noSignal();
      await later();
      expect(shown(view)).toEqual(counted(2));
    });

    it('a blocked or former client counts in the row exactly as in the badge, and a block is read again for both', async () => {
      server(2, [SAM.id]);
      const view = await openHome();
      expect(shown(view)).toEqual(counted(2));
      server(1, [SAM.id]);
      await act(async () => require('../../store/blockedUsersStore').useBlockedUsersStore.setState({ blocked: [{ id: SAM.id, name: SAM.name }] }));
      await settle();
      expect(shown(view)).toEqual(counted(1));
    });

    it('another coach signs in on the same phone: nothing of the first stands there, not even an answer that comes late', async () => {
      server(4);
      const first = await openHome();
      expect(shown(first)).toEqual(counted(4));
      let late: () => void = () => undefined;
      mockUnread.mockImplementation(() => new Promise((done) => { late = () => done(answer(4)); }));
      await later();
      const answerLate = late;
      await first.unmount(); // RootNavigator holds no navigator while the next person's saved state is restored (PersistedQueryCacheGate)
      Object.assign(mockMe, { id: SAM.id });
      const view = await openHome();
      expect(shown(view)).toEqual(NAME_ALONE);
      await act(async () => answerLate());
      await settle();
      expect(shown(view)).toEqual(NAME_ALONE);
    });

    it('an assistant coach has the row, and the clients the server gives, no more', async () => {
      mockTeam.role = 'sub_coach';
      mockLists.inbox = [thread(DANA)];
      mockLists.roster = [rosterRow(DANA)];
      server(1);
      const view = await openHome();
      expect(shown(view)).toEqual(counted(1));
      await tapRow(view);
      expect(view.getAllByTestId(/^inbox-(row|client)-/).map((r) => r.props.testID)).toEqual([`inbox-row-${DANA.id}`]);
    });

    it('a coach who has written nothing yet: the row stands first on the welcome page too', async () => {
      mockCommunity['/community/me'] = { ...me, first_run: true };
      server(1);
      const view = await openHome();
      expect(view.getAllByTestId(/^(coach-home-client-messages|coach-welcome-card|coach-home-reports)$/).map((r) => r.props.testID)).toEqual([ROW, 'coach-welcome-card', 'coach-home-reports']);
      expect(shown(view)).toEqual(counted(1));
      // The band meets the masthead as on the Home, and the card keeps its own room under it.
      const part = (tree: Part, id: string) => findParts(tree, (p) => p.props.testID === id)[0].part;
      const list = part(view.toJSON() as unknown as Part, 'coach-welcome-list');
      const at = pageLayout(list, { width: 390, height: 1600, strip: 0, text: 1 });
      const [row, card] = [ROW, 'coach-welcome-card'].map((id) => at.get(part(list, id)));
      expect({ x: row?.x, y: row?.y, width: row?.width }).toEqual({ x: 0, y: 0, width: 390 });
      expect((card?.y ?? 0) - (row?.height ?? 0)).toBe(12);
    });

    it('chatOpensSpaces() off: on the older bar Community is a tab of its own, and the row is not there', async () => {
      mockFlags.coachTabsV2 = false;
      const view = await mount();
      await act(async () => ref.navigate('CommunityStack'));
      await settle();
      expect(view.getByTestId('coach-home-reports')).toBeTruthy();
      expect(view.queryByTestId(ROW)).toBeNull();
    });

    it("the band of Direct messages; at 320 wide with text at 200 percent each word is whole beside the largest number, and it is 44 high or more", async () => {
      const { schemeCard, lightTokens } = jest.requireActual('../../theme/tokens');
      const { StyleSheet } = require('react-native');
      server(140);
      Object.assign(mockFlags, { communityDm: true });
      const view = await openHome();
      // The twin band: its words stand under each other, so the two icons are one size too.
      const inset = (id: string, icon: string) => {
        const { paddingHorizontal, gap, borderLeftWidth } = StyleSheet.flatten(view.getByTestId(id).props.style);
        return { paddingHorizontal, gap, borderLeftWidth, icon: within(view.getByTestId(id)).getByTestId(icon).props.style.width };
      };
      expect(inset(ROW, 'chatbubble-outline')).toEqual(inset('coach-dm-entry', 'chatbox-outline'));
      const line = { width: StyleSheet.hairlineWidth, color: lightTokens.border };
      expect(StyleSheet.flatten(view.getByTestId(ROW).props.style)).toEqual(expect.objectContaining({ ...schemeCard,
        borderTopWidth: line.width, borderBottomWidth: line.width, borderTopColor: line.color, borderBottomColor: line.color }));
      const row = findParts(view.toJSON() as unknown as Part, (p) => p.props.testID === ROW)[0].part;
      const icons = (p: Part): Part => (/-(outline|forward)$/.test(String(p.props.testID)) ? { type: 'View', props: { style: { width: 24, height: 24 } }, children: [] }
        : { ...p, children: (p.children ?? []).map((c) => (typeof c === 'string' ? c : icons(c))) });
      const drawn = icons(row);
      const phone = { width: 320, height: 640, strip: 0, text: 2 };
      const frames = pageLayout(drawn, phone);
      const title = findParts(drawn, (p) => p.type === 'Text' && p.children?.[0] === 'Client messages')[0].part;
      expect(title.props.numberOfLines).toBeUndefined();
      const word = { type: 'View', props: { style: { alignSelf: 'flex-start' } }, children: [{ ...title, children: ['messages'] }] };
      expect(pageLayout(word, phone).get(word)?.width).toBeLessThanOrEqual(frames.get(title)?.width ?? 0);
      expect(frames.get(drawn)?.height).toBeGreaterThanOrEqual(44);
      expect(pageLayout(drawn, { ...phone, text: 1 }).get(drawn)?.height).toBeGreaterThanOrEqual(44);
    });

    describe('t12: CLIENT-MESSAGES-ROW-M-2 (DECISION 8052437067), the loading page, the number and the way Back', () => {
      const ARROW = 'messages-back';
      const BUTTON = 'messages-community-entry';
      const NEW_SPACE = ['CoachCommunityHome', 'CoachCommunityNewSpace'];
      const realNow = Date.now.bind(Date);
      let ahead = 0;
      /** The coach takes two seconds: two calls for the number are two moments, not one. */
      const pause = () => { ahead += 2000; };
      let androidBack: (() => boolean | null | undefined)[] = [];
      const pressAndroidBack = async () => {
        await act(async () => { [...androidBack].reverse().some((take) => take()); });
        await settle();
      };
      let phoneWindow: ScaledSize;
      beforeEach(() => {
        ahead = 0;
        jest.spyOn(Date, 'now').mockImplementation(() => realNow() + ahead);
        // jest-expo runs as iOS, where BackHandler does nothing: Android's way of handing the button out runs here, newest first.
        androidBack = [];
        jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, take) => {
          androidBack.push(take);
          return { remove: () => { androidBack = androidBack.filter((f) => f !== take); } };
        });
        phoneWindow = Dimensions.get('window');
      });
      afterEach(() => {
        (Date.now as unknown as jest.SpyInstance).mockRestore();
        (BackHandler.addEventListener as unknown as jest.SpyInstance).mockRestore();
        Dimensions.set({ window: phoneWindow, screen: phoneWindow });
      });
      const press = async (view: View_, id: string) => { await fireEvent.press(view.getByTestId(id)); await settle(); };
      const pull = async (view: View_, list = 'coach-home-list') => {
        await act(async () => { view.getByTestId(list).props.refreshControl.props.onRefresh(); });
        await settle();
      };
      const openDana = async (view: View_) => {
        await fireEvent.press(view.getByLabelText(/^Open messages with Dana Cruz/));
        await settle();
        expect(where()).toEqual(DANAS_CHAT);
      };
      /** What the spaces answer, held back until the test lets it go. */
      const holdSpaces = () => {
        const real = mockCommunity['/community/cohorts'];
        let letGo: (failed: boolean) => void = () => undefined;
        const held = new Promise((done, fail) => { letGo = (failed) => (failed ? fail(new Error('Network Error')) : done({ data: real, headers: {} })); });
        mockCommunity['/community/cohorts'] = () => held;
        return async (failed = false) => { await act(async () => letGo(failed)); await settle(); };
      };

      describe('point 1', () => {
        it.each([['the spaces', false], ['an error', true]])('point 1: the first load shows the gray bars alone, spoken "Loading your community"; with %s the row stands first', async (_, failed) => {
          server(1);
          const answered = holdSpaces();
          const view = await openHome();
          expect(view.getByTestId('coach-home-loading').props).toMatchObject({ accessible: true, accessibilityLabel: 'Loading your community' });
          expect(view.queryAllByTestId(/^coach-home-(client-messages|reports|inbox)$/)).toHaveLength(0);
          await answered(failed);
          expect(view.queryByTestId('coach-home-loading')).toBeNull();
          expect(Boolean(view.queryByTestId('coach-home-error'))).toBe(failed);
          expect(view.getAllByTestId(/^coach-home-(client-messages|reports|inbox)$/)[0].props.testID).toBe(ROW);
          expect(shown(view)).toEqual(counted(1));
          await tapRow(view);
          expect(where()).toEqual(LIST);
        });
      });

      describe('point 2', () => {
        it.each([true, false])('point 2 (messaging_core_v2 %s): the last new message read, and Back: "All read" at once, with no half minute', async (v2) => {
          mockServer.v2 = v2;
          server(1);
          const view = await openHome();
          expect(shown(view)).toEqual(counted(1));
          pause();
          await tapRow(view);
          await openDana(view);
          server(0);
          await back();
          await back();
          expect(community()).toEqual(SPACES_HOME);
          expect(shown(view)).toEqual(ALL_READ);
        });

        it('point 2: the Messages tab, from a chat left open: the number is read again', async () => {
          server(1);
          const view = await openHome();
          pause();
          await tapRow(view);
          await openDana(view);
          server(0);
          await tapMessages(view);
          expect(community()).toEqual(SPACES_HOME);
          expect(shown(view)).toEqual(ALL_READ);
        });

        it.each([['the home', 'coach-home-list', false], ['the welcome page', 'coach-welcome-list', true]])('point 2: a pull on %s reads the number again', async (_, list, first_run) => {
          mockCommunity['/community/me'] = { ...me, first_run };
          server(1);
          const view = await openHome();
          expect(shown(view)).toEqual(counted(1));
          pause();
          server(3);
          await pull(view, list);
          expect(shown(view)).toEqual(counted(3));
        });
      });

      describe('point 3', () => {
        it('point 3: two calls within a second make one request, a later one makes another; the row and the badge change together', async () => {
          server(1);
          const view = await openHome();
          pause();
          const reads = mockUnread.mock.calls.length;
          server(2);
          await pull(view);
          await pull(view);
          expect(mockUnread).toHaveBeenCalledTimes(reads + 1);
          expect(shown(view)).toEqual(counted(2));
          pause();
          server(5);
          await pull(view);
          expect(mockUnread).toHaveBeenCalledTimes(reads + 2);
          expect(shown(view)).toEqual(counted(5));
          await later(); // and still one clock
          expect(mockUnread).toHaveBeenCalledTimes(reads + 3);
        });

        it('point 3: a failed read on the way in and on a pull keeps the last number', async () => {
          server(4);
          const view = await openHome();
          pause();
          noSignal();
          await pull(view);
          expect(shown(view)).toEqual(counted(4));
          pause();
          await tapRow(view);
          await back();
          expect(shown(view)).toEqual(counted(4));
        });

        it('point 3: an older answer that comes after a newer one never takes its place', async () => {
          server(1);
          const view = await openHome();
          let old: () => void = () => undefined;
          mockUnread.mockImplementationOnce(() => new Promise((done) => { old = () => done(answer(1)); }));
          await later(); // the tick asks while the message is still new, and waits
          pause();
          server(0);
          await pull(view);
          expect(shown(view)).toEqual(ALL_READ);
          await act(async () => old());
          await settle();
          expect(shown(view)).toEqual(ALL_READ);
        });

        it('point 3: a block is read at once, also within a second of a pull, and a pull after it is still one request', async () => {
          server(2);
          const view = await openHome();
          pause();
          await pull(view);
          server(1);
          await act(async () => require('../../store/blockedUsersStore').useBlockedUsersStore.setState({ blocked: [{ id: SAM.id, name: SAM.name }] }));
          await settle();
          expect(shown(view)).toEqual(counted(1));
          pause();
          const reads = mockUnread.mock.calls.length;
          await pull(view);
          expect(mockUnread).toHaveBeenCalledTimes(reads + 1);
        });
      });

      // The three ways from the list to the spaces. Android's own Back is the arrow's (point 7).
      const WAYS: [string, (view: View_) => Promise<void>][] = [
        ['the arrow', (view) => press(view, ARROW)],
        ['the button "Community"', (view) => press(view, BUTTON)],
        ['the Messages tab', (view) => tapMessages(view)],
        ["Android's Back", () => pressAndroidBack()],
      ];
      const STARTS = [['Home', null, 'CommandCenter'], ['Clients', 'Clients, tab, 6 of 6', 'ClientsStack'], ['Programs', 'Programs, tab, 2 of 6', 'Templates']] as const;

      describe('point 4', () => {
        it.each([['ios', true], ['ios', false], ['android', true], ['android', false]] as const)('point 4 (%s, messaging_core_v2 %s): the arrow stands left of the title, spoken "Back", 44 by 44', async (os, v2) => {
          mockServer.v2 = v2;
          const view = await openHome();
          await tapRow(view);
          Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
          const arrow = view.getByTestId(ARROW);
          expect(arrow.props.accessibilityLabel).toBe('Back');
          expect(arrow.props.accessibilityRole).toBe('button');
          expect(StyleSheet.flatten(arrow.props.style)).toMatchObject({ width: 44, height: 44 });
          expect(within(arrow).getByTestId('arrow-back').props.style.width).toBe(24); // the community home's own arrow
          expect(within(view.getByTestId(v2 ? 'coach-inbox' : 'coach-messages')).getAllByText(/^(arrow-back|Messages)$/).map((t) => t.props.children)).toEqual(['arrow-back', 'Messages']);
        });

        it('point 4: a page left open in Community and its Activity half: the arrow leads to the spaces', async () => {
          const view = await openHome();
          await press(view, 'coach-home-tab-activity');
          await openIn('CommunityStack', 'CoachCommunityInbox');
          await act(async () => ref.navigate('Messages', { screen: 'MessagesInbox' }));
          await settle();
          await press(view, ARROW);
          expect(community()).toEqual(SPACES_HOME);
          expect(view.getByTestId('coach-home-tab-home').props.accessibilityState.selected).toBe(true);
        });
      });

      describe.each(WAYS)('points 4, 5 and 7: from the list by %s', (_, leave) => {
        it.each(STARTS)('point 5: %s, Messages, Client messages, the way back, then the arrow of the home: ends where the coach came from', async (__, tab, start) => {
          const view = await mount();
          if (tab) await tapTab(view, tab);
          await tapMessages(view);
          await tapRow(view);
          await leave(view);
          expect(community()).toEqual(SPACES_HOME);
          await press(view, 'community-back');
          expect(focusedTab()).toBe(start);
        });

        it('point 7: a push opened a chat: Back is the list, then the home, then where the coach came from, never the list', async () => {
          const view = await mount();
          const detach = attachPushNavigator(ref);
          setPushSession({ kind: 'app', userId: COACH, role: 'coach' });
          await act(async () => routePushTap('Messages', { clientId: DANA.id }, `t12-${_}`));
          await settle();
          await waitFor(() => expect(where()).toEqual(DANAS_CHAT));
          detach();
          await pressAndroidBack();
          expect(where()).toEqual(LIST);
          await leave(view);
          expect(community()).toEqual(SPACES_HOME);
          await press(view, 'community-back');
          expect(focusedTab()).toBe('CommandCenter');
        });

        it('point 6: New space with typed words, left open in Community, still asks', async () => {
          const view = await openHome();
          await openIn('CommunityStack', 'CoachCommunityNewSpace');
          await fireEvent.changeText(view.getByTestId('new-space-name'), 'Early lifters');
          await press(view, 'new-space-next');
          await act(async () => ref.navigate('Messages', { screen: 'MessagesInbox' }));
          await settle();
          expect(where()).toEqual(LIST);
          await leave(view);
          expect(community()).toEqual(['CommunityStack', NEW_SPACE]);
          expect(view.getByTestId('new-space-name').props.value).toBe('Early lifters'); // back one step, as its own Back does
        });
      });

      it('point 5: the Messages tab with a chat left open over the list: the home, then where the coach came from', async () => {
        const view = await openHome();
        await tapRow(view);
        await openDana(view);
        await tapMessages(view);
        expect(community()).toEqual(SPACES_HOME);
        await press(view, 'community-back');
        expect(focusedTab()).toBe('CommandCenter');
      });

      it("point 7: Android's Back in a chat, on Reports and on another tab stays that page's own", async () => {
        const view = await openHome();
        await tapRow(view);
        await openDana(view);
        await pressAndroidBack();
        expect(where()).toEqual(LIST);
        await press(view, 'messages-community-reports-entry');
        expect(top()).toBe('CoachCommunityModeration');
        await pressAndroidBack();
        expect(where()).toEqual(LIST);
        await tapTab(view, 'Clients, tab, 6 of 6');
        await openIn('ClientsStack', 'ClientDetail', { clientId: DANA.id, clientName: DANA.name });
        await pressAndroidBack();
        expect([focusedTab(), stackOf('ClientsStack')]).toEqual(['ClientsStack', ['ClientsList']]);
      });

      it.each([true, false])('point 8 (messaging_core_v2 %s): with both spaces switches off there is no arrow, the old button, and the old Back', async (v2) => {
        mockServer.v2 = v2;
        Object.assign(mockFlags, { communityHomeV2: false, communitySpaceChat: false });
        const view = await mount();
        await tapMessages(view);
        expect(where()).toEqual(LIST);
        expect(view.queryByTestId(ARROW)).toBeNull();
        expect(androidBack).toHaveLength(1); // the app's own
        await press(view, BUTTON);
        expect(view.getByText('CoachCommunityHomeScreen')).toBeTruthy();
        await pressAndroidBack();
        expect(where()).toEqual(LIST); // the older page's Back is the list, as before
        await pressAndroidBack();
        expect(focusedTab()).toBe('CommandCenter');
      });

      it('point 8: on the older bar (coachTabsV2 off) the community home asks for no number', async () => {
        mockFlags.coachTabsV2 = false;
        const view = await mount();
        const reads = mockUnread.mock.calls.length;
        await act(async () => ref.navigate('CommunityStack'));
        await settle();
        await pull(view);
        expect(mockUnread).toHaveBeenCalledTimes(reads);
      });

      it.each([[true, 1.3], [true, 2], [true, 3.1], [false, 1.3], [false, 2], [false, 3.1]])('point 9 (messaging_core_v2 %s): 320 wide, text x %s: the arrow, the title and the three buttons stand clear of each other and whole', async (v2, text) => {
        mockServer.v2 = v2;
        const phone = { ...phoneWindow, width: 320, height: 640, fontScale: text };
        Dimensions.set({ window: phone, screen: phone });
        const view = await openHome();
        await tapRow(view);
        const icons = (p: Part): Part => (p.type === 'Text' && p.props.testID && p.props.testID === p.children?.[0]
          ? { type: 'View', props: { style: { width: 24, height: 24 } }, children: [] }
          : { ...p, children: (p.children ?? []).map((c) => (typeof c === 'string' ? c : icons(c))) });
        const page = icons(findParts(view.toJSON() as unknown as Part, (p) => p.props.testID === (v2 ? 'coach-inbox' : 'coach-messages'))[0].part);
        const layout = { width: 320, height: 640, strip: 0, text };
        const at = pageLayout(page, layout);
        const byId = (id: string) => findParts(page, (p) => p.props.testID === id)[0].part;
        const words = (word: string) => findParts(page, (p) => p.type === 'Text' && p.children?.[0] === word)[0].part;
        const parts: [string, Part][] = [['arrow', byId(ARROW)], ['title', words('Messages')], ...ENTRIES.map((id): [string, Part] => [id, byId(id)])];
        for (const [name, part] of parts) {
          const f = at.get(part);
          expect({ name, left: (f?.x ?? -1) >= 0, right: (f?.x ?? 999) + (f?.width ?? 999) <= 320 }).toEqual({ name, left: true, right: true });
          for (const [other, twin] of parts) {
            const g = at.get(twin);
            if (other === name || !f || !g) continue;
            const clear = f.x + f.width <= g.x || g.x + g.width <= f.x || f.y + f.height <= g.y || g.y + g.height <= f.y;
            expect({ name, other, clear }).toEqual({ name, other, clear: true });
          }
        }
        expect(at.get(byId(ARROW))).toMatchObject({ width: 44, height: 44 });
        // Each word whole: no wider by itself than the room it got.
        for (const word of ['Messages', 'Community', 'Reports', 'Broadcasts']) {
          const alone = { type: 'View', props: { style: { alignSelf: 'flex-start' } }, children: [{ ...words(word), props: { ...words(word).props, numberOfLines: undefined } }] };
          expect({ word, whole: (pageLayout(alone, { ...layout, width: 2000 }).get(alone)?.width ?? 999) <= (at.get(words(word))?.width ?? 0) + 0.5 }).toEqual({ word, whole: true });
        }
      });
    });
  });
});
