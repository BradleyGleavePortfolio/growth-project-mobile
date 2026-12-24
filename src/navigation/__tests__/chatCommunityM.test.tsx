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
 *
 * Real: CoachNavigator, CoachCommunityNavigator, the coach's MessagesScreen with both lists and its three header
 * entries, the push router and coachInbox. Stand-ins: HTTP, realtime, the signed-in coach, the server switches, the
 * theme, icons, the terms gate, the drafts card, and every other screen (labels, as coachTabsV2.test.tsx does; Overview
 * and the client's file are probes that make their screen's openInboxChat call). The spaces home is a leaf with the
 * real page's testID, checked against CoachSpacesHomeScreen.tsx in t1, and the real page in t10. New space and the
 * broadcast composer are real, and so are both client lists in t9.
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
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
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
const mockCommunity: Record<string, object> = {}; // t10: the server's answers for the real spaces home, by path
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => Promise.resolve(String(url).startsWith('/coach/messages/inbox')
      ? { data: { items: mockLists.inbox, next_cursor: null, total_unread: mockLists.inbox.length, closed_client_ids: [] } }
      : { data: mockCommunity[String(url).split('?')[0]] ?? {}, headers: {} }),
    post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn(),
  },
  coachApi: {
    getClients: async () => ({ data: mockLists.roster }),
    getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }),
  },
}));
jest.mock('../../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => () => undefined }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c0ac4000-0000-4000-8000-0000000000c1', role: 'coach' }) }));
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
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: name }, name),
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

    it("control: the Messages list's Community button opens the half that was left open, as before", async () => {
      const view = await lookAtActivity();
      await act(async () => ref.navigate('Messages', { screen: 'MessagesInbox' }));
      await settle();
      await fireEvent.press(view.getByTestId('messages-community-entry'));
      await settle();
      expect(community()).toEqual(SPACES_HOME);
      expect(half(view)).toEqual(ACTIVITY);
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
});
