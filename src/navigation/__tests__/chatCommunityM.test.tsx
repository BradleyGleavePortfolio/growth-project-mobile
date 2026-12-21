/**
 * CHAT-COMMUNITY-M (owner #ALM-E132 on ALM-D112: "coach community button can stay name chat but needs to open the
 * slack system"). D112 asked about the paused job COMMUNITY-ONLY-M, the owner's #203-E164: "coaches still have a
 * separate Messages tab, and Community hides behind a button inside it - it should be a community button -> straight
 * to the slack like system". The button is the coach's chat tab on the bar (label Messages, the chat bubble). It keeps
 * its name and opens the Community spaces home (CoachSpacesHomeScreen), with the switches the store build sets:
 * coachTabsV2, coachCommunity, communityHomeV2 and communitySpaceChat on, server messaging_core_v2 on.
 *
 * t1 a tap on the tab lands on CommunityStack > CoachCommunityHome, the spaces home (testID coach-home).
 * t2 the tab keeps its name, its chat bubble and its place, and stays selected on the spaces home.
 * t3 with coachCommunity off there is no Community: the tab opens the Messages list as today, with no Community
 *    button; with both spaces switches off the tab never opens the older Community page.
 * t4 the Messages list itself is unchanged, on both lists: its title, then Community, Reports and Broadcasts, in that
 *    order, and its Community button still opens the spaces home.
 *
 * Real: CoachNavigator, CoachCommunityNavigator, the coach's MessagesScreen with both lists and its three header
 * entries. Stand-ins: HTTP, realtime, the signed-in coach, the server switches, the theme, icons, the terms gate, the
 * drafts card, and every other screen (labels, as coachTabsV2.test.tsx does). The spaces home is a leaf with the real
 * page's testID, checked against CoachSpacesHomeScreen.tsx in t1.
 */
import React from 'react';
import { Animated, Platform, Text, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// The store build's four community switches (eas.json store build env; the All switches on job turns on every one).
const BUILD = { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true };
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
  ThemeColors: {},
}));
const EMPTY_INBOX = { data: { items: [], next_cursor: null, total_unread: 0, closed_client_ids: [] } };
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => Promise.resolve(String(url).startsWith('/coach/messages/inbox') ? EMPTY_INBOX : { data: {} }),
    post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn(),
  },
  coachApi: {
    getClients: async () => ({ data: [] }),
    getUnreadCounts: async () => ({ data: { total: 0, by_client: {}, closed_client_ids: [] } }),
  },
}));
jest.mock('../../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => () => undefined }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c0ac4000-0000-4000-8000-0000000000c1', role: 'coach' }) }));
// The server switch messaging_core_v2 picks the list: on, CoachInboxV2; off, the older list. Both draw the header.
const mockServer = { v2: true };
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockServer.v2 }, isLoading: false }) }));
// The header's other two entries are real; their reads answer so both draw (none waiting, broadcasts on).
jest.mock('../../hooks/useCoachCommunity', () => ({ ...jest.requireActual('../../hooks/useCoachCommunity'), useCoachFlagged: () => ({ data: [] }) }));
jest.mock('../../api/broadcastsApi', () => ({ ...jest.requireActual('../../api/broadcastsApi'), broadcastsAvailable: async () => true }));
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
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: () => <Text>{label}</Text> }));
  }
};
leaves('CoachNavigator.tsx', ['../screens/coach/MessagesScreen']);
leaves('CoachCommunityNavigator.tsx');
jest.doMock('../../screens/community/CoachSpacesHomeScreen', () => ({
  __esModule: true,
  default: () => <View testID="coach-home"><Text>CoachSpacesHomeScreen</Text></View>,
}));
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => <Text>ProgramsStackNavigator</Text> }));
const CoachNavigator = require('../CoachNavigator').default;
const { useCoachStore } = require('../../store/coachStore');

const ref = createNavigationContainerRef<ParamListBase>();
const focusedTab = () => ref.getRootState().routes[ref.getRootState().index].name;
const top = () => ref.getCurrentRoute()?.name;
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

const originalOS = Platform.OS;
let timing: jest.SpyInstance;
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  Object.assign(mockFlags, { mwbPrograms: true, teamMode: true, coachBrief: true, coachBriefGate: false, romanChat: true }, BUILD);
  mockServer.v2 = true;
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

  it.each([true, false])('t4 (messaging_core_v2 %s): the Messages list is unchanged: title, then Community, Reports, Broadcasts; Community opens the spaces home', async (v2) => {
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
});
