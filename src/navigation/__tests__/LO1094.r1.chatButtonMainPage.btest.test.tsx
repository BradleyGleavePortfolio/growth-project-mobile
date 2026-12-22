/**
 * B-TEST, LO round 1 on m#1094 (CHAT-COMMUNITY-M). Owner #ALM-E146: "the chats button at the bottom of the app needs to
 * open the main page of the slack system - NOT any other chat pages".
 *
 * With the store build switches the button opens Community on whatever page was left open there: a direct message, the
 * inbox, Reports. A second tap does nothing, so no number of taps reaches the main page (the spaces home). Every other
 * tab that is a stack goes back to its first page on a tap while it is selected (native-stack's own tabPress rule; the
 * control below shows it on Clients). On main the button always came back to its own first page from these states.
 *
 * Red at 991dabee: b1, b2, b3. Green there: the control. Harness: chatCommunityM.test.tsx, shortened.
 */
import React from 'react';
import { Animated, Platform, Text, View } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// The store build's switches the rule reads, and communityDm for the direct message page.
const BUILD = { coachTabsV2: true, coachCommunity: true, communityHomeV2: true, communitySpaceChat: true, communityDm: true };
const mockFlags: Record<string, boolean> = {};
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
  ThemeColors: {},
}));
const mockLists: { inbox: object[]; roster: object[] } = { inbox: [], roster: [] };
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => Promise.resolve(String(url).startsWith('/coach/messages/inbox')
      ? { data: { items: mockLists.inbox, next_cursor: null, total_unread: mockLists.inbox.length, closed_client_ids: [] } }
      : { data: {} }),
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
// Fictional client, UUID id.
const DANA = { id: '0b9a2a52-6f0e-4c39-9d43-2f1f3c1f6a01', name: 'Dana Cruz' };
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

/** A direct message with a client, opened as a message link opens it (incomingLinks.ts: the spaces home beneath). */
const openDm = async () => {
  await act(async () => ref.navigate('CommunityStack', { screen: 'CommunityDmThread', params: { recipientId: DANA.id }, initial: false }));
  await settle();
  expect([focusedTab(), stackOf('CommunityStack')]).toEqual(['CommunityStack', ['CoachCommunityHome', 'CommunityDmThread']]);
};
const MAIN_PAGE = ['CommunityStack', 'CoachCommunityHome'];

describe('LO-1094 r1 B1: the chat button opens the main page of the spaces, not another chat page', () => {
  it('b1: from another tab, with a direct message left open, a tap opens the spaces home', async () => {
    const view = await mount();
    await openDm();
    await fireEvent.press(view.getByRole('tab', { name: 'Clients, tab, 6 of 6' }));
    await settle();
    expect(focusedTab()).toBe('ClientsStack');
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(MAIN_PAGE);
  });

  it('b2: on a direct message, a tap on the selected button opens the spaces home', async () => {
    const view = await mount();
    await openDm();
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(MAIN_PAGE);
  });

  it('b3: on the community inbox opened from the spaces home, a tap on the selected button goes back to the spaces home', async () => {
    const view = await mount();
    await tapChatTab(view);
    await act(async () => ref.navigate('CommunityStack', { screen: 'CoachCommunityInbox' }));
    await settle();
    expect(top()).toBe('CoachCommunityInbox');
    await tapChatTab(view);
    expect([focusedTab(), top()]).toEqual(MAIN_PAGE);
    expect(stackOf('Messages')).toBeUndefined(); // still never the Messages list
  });

  it('control: with a client file open, a tap on the selected Clients tab goes back to the client list', async () => {
    const view = await mount();
    await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: DANA.id, clientName: DANA.name }, initial: false }));
    await settle();
    expect([focusedTab(), top()]).toEqual(['ClientsStack', 'ClientDetail']);
    await fireEvent.press(view.getByRole('tab', { name: 'Clients, tab, 6 of 6' }));
    await settle();
    expect([focusedTab(), top()]).toEqual(['ClientsStack', 'ClientsList']);
  });
});
