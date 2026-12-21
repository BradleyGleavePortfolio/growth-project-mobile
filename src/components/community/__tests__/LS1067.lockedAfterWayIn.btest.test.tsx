/**
 * LS-1067 B2 (LS lens, growth-project-mobile#1067 @ 431138ba; LOCKED-SECTIONS-M): a locked section says "Locked for
 * you · With {package}" and its way in is See {coach}'s packages. She buys that package and comes back to Community.
 * Home stayed mounted under the other tab and nothing reads the list again when it is back in front (no focus read; the
 * list is read again only when a space count moves, a membership ping arrives, or a space page or the drawer mounts),
 * so the row she paid to open still says "Locked for you · With {package}" and still offers See {coach}'s packages.
 * Wanted: when her Community Home is in front again, the one list is read again, so a row the server has opened leaves
 * the locked state.
 *
 * The real CommunityHomeScreen, SpaceTree and opener in real tab and stack routers; the list is the parsed answer, as
 * lockedRows.test.tsx stands it in.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: false, communitySearch: false, communityClassroom: false, communitySpaceChat: true, communityDm: false } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn(), success: jest.fn(), light: jest.fn() } }));
const mockApi = { get: jest.fn(), post: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));

let mockRows: Array<Record<string, unknown>> = [];
let mockLocked: Array<Record<string, unknown>> = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } }, isLoading: false, isError: false }),
    // The parsed list, as communityApi.getCohorts hands it on, with the app's own 60 s freshness (useCommunityCohorts).
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], staleTime: 60_000, queryFn: async () => ({ feature_flag_state: 'enabled', cohorts: mockRows.map((r) => ({ ...r })), locked: mockLocked.map((r) => ({ ...r })) }) }),
    useCommunityWorkspace: (id: string | null) => ({ data: id ? { name: "Sam's Strength Club" } : undefined }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});

const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;

const row = (id: string, name: string, parent_id: string | null, sort_order: number, extra: Record<string, unknown> = {}) => ({
  id, workspace_id: 'ws-1', name, is_default: false, kind: 'chat', member_count: 14, my_role: 'client', left_at: null, parent_id, sort_order, ...extra,
});

const Tabs = createBottomTabNavigator();
const You = createNativeStackNavigator();
const YouStack = () => (
  <You.Navigator>
    <You.Screen name="MoreIndex">{() => <Text>the You menu</Text>}</You.Screen>
    <You.Screen name="ClientPackages">{() => <Text>the packages page</Text>}</You.Screen>
  </You.Navigator>
);

let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  mockRows = [row('c-every', 'Everyone', null, 1)];
  mockLocked = [{ id: 'l-summer', name: 'Summer Cut', kind: 'section', parent_id: null, sort_order: 3, reason: { kind: 'package', packages: ['12-week cut plan'] } }];
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/messages/unread-count') return { data: { total: 0 } };
    if (url === '/messages?limit=1') return { data: [], headers: {} };
    return { data: { name: 'Sam Carter' } };
  });
});
afterEach(() => client?.clear());

describe('LS-1067 B2: a row the server has opened leaves the locked state when she is back on her Community Home', () => {
  it('she taps See Sam\'s packages, buys the package and comes back: Summer Cut is read again and is no longer "Locked for you"', async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ref = createNavigationContainerRef<Record<string, object | undefined>>();
    await render(
      <QueryClientProvider client={client}>
        <NavigationContainer ref={ref}>
          <Tabs.Navigator screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="CommunityTab" component={CommunityHomeScreen} />
            <Tabs.Screen name="MoreTab" component={YouStack} />
          </Tabs.Navigator>
        </NavigationContainer>
      </QueryClientProvider>,
    );
    const summer = await screen.findByTestId('space-section-l-summer');
    expect(within(summer).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
    await fireEvent.press(summer);
    await fireEvent.press(screen.getByTestId('locked-way-l-summer'));
    await screen.findByText('the packages page');

    // She buys the package: the server now lists Summer Cut and its space as hers, and no stub.
    mockRows = [row('c-every', 'Everyone', null, 1), row('l-summer', 'Summer Cut', null, 3, { kind: 'section', member_count: 0 }), row('c-cut-chat', 'Cut chat', 'l-summer', 0)];
    mockLocked = [];

    await act(async () => { ref.navigate('CommunityTab'); });
    await waitFor(() => expect(screen.getByTestId('space-row-c-cut-chat')).toBeTruthy());
    expect(screen.queryByText(/Locked for you/)).toBeNull();
    expect(screen.queryByTestId('locked-way-l-summer')).toBeNull();
  });
});
