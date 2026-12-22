/**
 * LS lens, round 2 of growth-project-mobile#1094, finding B1. Red at 2b1c1aa7.
 *
 * #ALM-E146: "the chats button at the bottom of the app needs to open the main page of the slack system - NOT any other
 * chat pages". The PR body: Messages "always opens the Community main page (the spaces home). From another tab, on a
 * second tap, and with any other Community page left open."
 *
 * The coach's Community page has two halves, Home (the spaces) and Activity (replies and posts). The half is the page's
 * own state (CoachSpacesHomeScreen.tsx, useState), and the page stays mounted under its tab. So once Activity was looked
 * at, a tap on Messages opens Activity again and the spaces are not on the screen.
 *
 * Same harness as chatCommunityM.test.tsx, with the real CoachSpacesHomeScreen in place of its leaf, which is why that
 * suite stays green. The first case is a control and passes.
 */
import React from 'react';
import { Animated, Platform, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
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
const mockCommunity = (url: string) => {
  const u = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
  const sp = (n: number, name: string, x: object = {}) => ({ id: u(n), workspace_id: u(1), name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0, ...x });
  if (url === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: u(1), membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 }, flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } };
  if (url === '/community/cohorts') return { data: { cohorts: [sp(11, 'Announcements', { kind: 'announcement', is_default: true }), sp(12, 'Everyone', { is_default: true })] }, headers: {} };
  if (url === '/community/me/activity') return { data: { filter: 'all', next_before: null, unread_count: 1, items: [{ id: u(201), kind: 'reply', created_at: new Date().toISOString(), unread: true, workspace_id: u(1), space: { id: u(12), name: 'Everyone', kind: 'chat' }, message: { kind: 'text', excerpt: 'Words of a reply', voice_duration_ms: null }, thread_message_id: u(401), actor: { id: u(301), name: 'Maya', is_coach: false, avatar_url: null } }] }, headers: {} };
  if (url.endsWith('/dms')) return { data: { threads: [] }, headers: {} };
  return { data: {} };
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => Promise.resolve(String(url).startsWith('/coach/messages/inbox')
      ? { data: { items: mockLists.inbox, next_cursor: null, total_unread: mockLists.inbox.length, closed_client_ids: [] } }
      : mockCommunity(String(url).split('?')[0])),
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
// `broadcasts` is the server's answer the Broadcasts button waits for (FEATURE_COACH_BROADCASTS).
const mockServer = { v2: true, broadcasts: true };
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: mockServer.v2 }, isLoading: false }) }));
// The header's other two entries are real; their reads answer so both draw (none waiting, broadcasts on).
jest.mock('../../hooks/useCoachCommunity', () => ({ ...jest.requireActual('../../hooks/useCoachCommunity'), useCoachFlagged: () => ({ data: [] }) }));
jest.mock('../../api/broadcastsApi', () => ({ ...jest.requireActual('../../api/broadcastsApi'), broadcastsAvailable: async () => mockServer.broadcasts }));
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
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: () => <Text>{label}</Text> }));
  }
};
leaves('CoachNavigator.tsx', ['../screens/coach/MessagesScreen', '../screens/coach/broadcasts/BroadcastComposerScreen']);
leaves('CoachCommunityNavigator.tsx', ['../screens/community/CoachNewSpaceScreen', '../screens/community/CoachSpacesHomeScreen', '../screens/community/CoachCommunityInboxScreen']);
// The Clients tab's first page: a label, or in t9 the real one (which picks between its two lists by coachClientLookup).
const mockClients = { real: false };
jest.doMock('../../screens/coach/ClientsListScreen', () => ({
  __esModule: true,
  default: (props: object) => {
    const Real = jest.requireActual('../../screens/coach/ClientsListScreen').default;
    return mockClients.real ? <Real {...props} /> : <Text>ClientsListScreen</Text>;
  },
}));

jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => <Text>ProgramsStackNavigator</Text> }));
const DANA = { id: '0b9a2a52-6f0e-4c39-9d43-2f1f3c1f6a01', name: 'Dana Cruz' };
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
const { __resetPushTapRouterForTests } = require('../../services/pushTapRouter');

const ref = createNavigationContainerRef<ParamListBase>();
const focusedTab = () => ref.getRootState().routes[ref.getRootState().index].name;
type Nav = { index: number; routes: { name: string; params?: Record<string, unknown>; state?: Nav }[] };
const stackOf = (tab: string) => (ref.getRootState() as unknown as Nav).routes.find((r) => r.name === tab)?.state?.routes.map((r) => r.name);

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
  Object.assign(mockServer, { v2: true, broadcasts: true });
  mockClients.real = false;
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

const community = () => [focusedTab(), stackOf('CommunityStack')];
const spacesShown = (view: View_) => ({
  spaces: view.queryByTestId('coach-home-new-space') !== null,
  activity: view.queryByTestId('coach-activity-list') !== null,
});
const lookAtActivity = async (view: View_) => {
  await tapChatTab(view);
  await waitFor(() => expect(view.getByTestId('coach-home-tab-activity')).toBeTruthy());
  await fireEvent.press(view.getByTestId('coach-home-tab-activity'));
  await settle();
  expect(spacesShown(view)).toEqual({ spaces: false, activity: true });
};

describe('LS round 2 B1: Messages opens the spaces, not the Activity half left open', () => {
  it('control: the first tap shows the spaces', async () => {
    const view = await mount();
    await tapChatTab(view);
    await waitFor(() => expect(spacesShown(view)).toEqual({ spaces: true, activity: false }));
  });

  it('Activity left open, then Clients, then Messages: the spaces show', async () => {
    const view = await mount();
    await lookAtActivity(view);
    await fireEvent.press(view.getByRole('tab', { name: 'Clients, tab, 6 of 6' }));
    await settle();
    expect(focusedTab()).toBe('ClientsStack');
    await tapChatTab(view);
    expect(community()).toEqual(['CommunityStack', ['CoachCommunityHome']]);
    expect(spacesShown(view)).toEqual({ spaces: true, activity: false });
  });

  it('Activity open, a second tap on Messages: the spaces show', async () => {
    const view = await mount();
    await lookAtActivity(view);
    await tapChatTab(view);
    expect(spacesShown(view)).toEqual({ spaces: true, activity: false });
  });

  it('Activity left open under the Inbox, then Messages: the spaces show', async () => {
    const view = await mount();
    await lookAtActivity(view);
    await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityInbox' }));
    await settle();
    expect(community()).toEqual(['CommunityStack', ['CoachCommunityHome', 'CoachCommunityInbox']]);
    await tapChatTab(view);
    expect(community()).toEqual(['CommunityStack', ['CoachCommunityHome']]);
    expect(spacesShown(view)).toEqual({ spaces: true, activity: false });
  });
});
