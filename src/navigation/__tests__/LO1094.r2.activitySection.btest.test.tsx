/**
 * B-TEST, LO round 2 on m#1094 (CHAT-COMMUNITY-M). Owner #ALM-E146: "the chats button at the bottom of the app needs to
 * open the main page of the slack system - NOT any other chat pages". The Community page holds two sections under one
 * route, Home (the spaces) and Activity (replies and mentions); "Home first, every time" (m#1050's body), "Home stays the
 * section shown first on every open" (ctx#559 7931723617, S6).
 *
 * The section is the page's own state and the page stays mounted under its tab, so the pop to the stack's first page does
 * not touch it: with Activity left open the Messages button opens Activity, and a second tap changes nothing.
 *
 * Red at 2b1c1aa7: a1, a2, a3. Green there: the control. The page, its switch and its Activity section are real.
 * Harness: LO1094.r1.chatButtonMainPage.btest.test.tsx, with the server's answers for the spaces home.
 */
import React from 'react';
import { Animated, Platform, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// The store build's switches the rule reads, and communityDm for the direct message page.
const BUILD = { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true, communityDm: true, communityEvents: true };
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
  ThemeColors: {},
}));
const WS = '00000001-0000-4000-8000-000000000000';
const SPACE = '00000012-0000-4000-8000-000000000000';
const MAYA = '00000301-0000-4000-8000-000000000000';
// The server's answers the spaces home reads (CoachActivity.test.tsx): its spaces, one unread reply in Activity.
const mockHttp: Record<string, unknown> = {
  '/community/me': { feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } },
  [`/community/workspaces/${WS}/dms`]: { threads: [] },
  '/community/cohorts': { cohorts: [{ id: SPACE, workspace_id: WS, name: 'Everyone', member_count: 12, is_default: true, kind: 'chat', visibility: 'clients', unread_count: 0 }] },
  '/community/me/activity': { filter: 'all', next_before: null, unread_count: 1, items: [{ id: '00000201-0000-4000-8000-000000000000', kind: 'reply',
    created_at: '2026-11-27T10:00:00.000Z', unread: true, workspace_id: WS, space: { id: SPACE, name: 'Everyone', kind: 'chat' },
    message: { kind: 'text', excerpt: 'Very filling.', voice_duration_ms: null }, thread_message_id: '00000401-0000-4000-8000-000000000000',
    actor: { id: MAYA, name: 'Maya', is_coach: false, avatar_url: null } }] },
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => ({ data: mockHttp[String(url).split('?')[0]] ?? {}, headers: {} }),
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
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), success: jest.fn(), error: jest.fn() } }));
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
leaves('CoachCommunityNavigator.tsx', ['../screens/community/CoachSpacesHomeScreen', '../screens/community/CoachCommunityInboxScreen']);
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: () => <Text>ProgramsStackNavigator</Text> }));
const CoachNavigator = require('../CoachNavigator').default;
const { useCoachStore } = require('../../store/coachStore');

const ref = createNavigationContainerRef<ParamListBase>();
const focusedTab = () => ref.getRootState().routes[ref.getRootState().index].name;
const top = () => ref.getCurrentRoute()?.name;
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

/** What the coach looks at on the Community page: the section picked in the switch, and whether the spaces show. */
const section = (view: View_) => ({
  home: view.getByTestId('coach-home-tab-home').props.accessibilityState.selected,
  spaces: view.queryByTestId('coach-home-new-space') != null,
});
const MAIN_PAGE = { home: true, spaces: true };
const openActivity = async (view: View_) => {
  await tapChatTab(view);
  expect(top()).toBe('CoachCommunityHome');
  expect(section(view)).toEqual(MAIN_PAGE); // the first open: Home, with the spaces
  await fireEvent.press(view.getByTestId('coach-home-tab-activity'));
  await settle();
  expect(view.getByTestId('coach-activity-list')).toBeTruthy();
  expect(section(view)).toEqual({ home: false, spaces: false });
};
const tapClients = async (view: View_) => {
  await fireEvent.press(view.getByRole('tab', { name: 'Clients, tab, 6 of 6' }));
  await settle();
  expect(focusedTab()).toBe('ClientsStack');
};

describe('LO-1094 r2 B1: the chat button opens Home, the main page of the spaces, not the Activity list left open', () => {
  it('a1: with Activity left open, then Clients, a tap opens Home', async () => {
    const view = await mount();
    await openActivity(view);
    await tapClients(view);
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(['CommunityStack', 'CoachCommunityHome']);
    expect(section(view)).toEqual(MAIN_PAGE);
  });

  it('a2: on Activity, a tap on the selected button opens Home', async () => {
    const view = await mount();
    await openActivity(view);
    await tapChatTab(view);
    expect(section(view)).toEqual(MAIN_PAGE);
  });

  it('a3: a chat opened from an Activity row, then Clients, a tap opens Home', async () => {
    const view = await mount();
    await openActivity(view);
    await fireEvent.press(view.getByTestId(/^coach-activity-row-/));
    await settle();
    expect(stackOf('CommunityStack')).toEqual(['CoachCommunityHome', 'CommunitySpaceChat']);
    await act(async () => ref.navigate('ClientsStack')); // the space chat has no bar: a push or a link takes the coach away
    await settle();
    await tapChatTab(view);
    expect([focusedTab(), stackOf('CommunityStack')]).toEqual(['CommunityStack', ['CoachCommunityHome']]);
    expect(section(view)).toEqual(MAIN_PAGE);
  });

  it('control: Back from a chat opened from an Activity row returns to Activity, where the coach was', async () => {
    const view = await mount();
    await openActivity(view);
    await fireEvent.press(view.getByTestId(/^coach-activity-row-/));
    await settle();
    await act(async () => ref.goBack());
    await settle();
    expect(top()).toBe('CoachCommunityHome');
    expect(section(view)).toEqual({ home: false, spaces: false });
  });
});
