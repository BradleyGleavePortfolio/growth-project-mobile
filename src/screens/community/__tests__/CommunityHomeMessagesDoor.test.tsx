/**
 * SWITCH-ON-M (F): a door from Community home to the peer message list. CLIENT-COMMUNITY-HOME-M moves it: the owner said
 * of the page with a Messages button beside Search "This doesnt look like slacks homepage NOR the coach's version"
 * (#DYN-E90), and the picked drawing has Search alone there. The door is now the last row of Direct messages.
 * D1 with communityDm on, "All messages" ends Direct messages and Search stands alone; D2 with communityDm off there is
 * no such row; D3 a press opens CommunityDmList; D4 it stands also without the coach's row, so no one loses their messages.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, replace: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
  useFocusEffect: () => undefined, // the Activity tab's number reads again on a later focus
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

const mockFlags = { communityChallenges: false, communitySearch: true, communityClassroom: false, communityDm: true };
jest.mock('../../../config/featureFlags', () => ({
  get featureFlags() {
    return mockFlags;
  },
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn() },
}));
let mockClosed = false;
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async (url: string) => {
      if (url === '/messages/unread-count') return { data: { total: 0 } };
      if (url === '/messages?limit=1') return { data: [], headers: mockClosed ? { 'x-conversation-closed': 'blocked_by_them' } : {} };
      return { data: { name: 'Sam Rivera' } };
    }),
  },
}));

const query = <T,>(data: T) => ({ data, isLoading: false, isError: false, refetch: jest.fn(async () => ({ isError: false })) });
let mockMe = query<unknown>({ feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } });
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityMe: () => mockMe,
  useCommunityCohorts: () => query({ cohorts: [{ id: 'c-everyone', name: 'Everyone', kind: 'chat' }] }),
  useCommunityWorkspace: (id: string | null) => ({ data: id ? { name: "Sam's Strength Club" } : undefined }),
  communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
jest.mock('../CommunityChallengesScreen', () => () => null);

// After the stubs above: the Activity tab's page reads a switch as it loads.
const CommunityHomeScreen = require('../CommunityHomeScreen').default as React.ComponentType;

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CommunityHomeScreen />
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockClosed = false;
  jest.requireActual('../../../services/queryClient').queryClient.clear();
  Object.assign(mockFlags, { communityChallenges: false, communitySearch: true, communityClassroom: false, communityDm: true });
  mockMe = query({ feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } });
});

describe('"This doesnt look like slacks homepage NOR the coach\'s version" (#DYN-E90): the door to all messages is a row, not a button on top', () => {
  it('D1 with communityDm on, Search stands alone on top and "All messages" is the last row of Direct messages', async () => {
    await mount();
    expect(await screen.findByTestId('space-row-coach')).toBeTruthy();
    expect(screen.queryByTestId('community-home-messages')).toBeNull();
    expect(screen.queryByLabelText('Messages')).toBeNull();
    expect(screen.getByLabelText('Search messages and spaces')).toBeTruthy();
    const keys = screen.getAllByTestId(/^space-(row|section)-/).map((n) => n.props.testID);
    expect(keys.slice(keys.indexOf('space-section-dms'))).toEqual(['space-section-dms', 'space-row-coach', 'space-row-all-messages']);
    const door = screen.getByLabelText('All messages');
    expect(door.props.accessibilityRole).toBe('button');
    // It folds with its section.
    await fireEvent.press(screen.getByTestId('space-section-dms'));
    expect(screen.queryByLabelText('All messages')).toBeNull();
  });

  it('D2 with communityDm off there is no such row', async () => {
    mockFlags.communityDm = false;
    await mount();
    expect(await screen.findByTestId('space-row-coach')).toBeTruthy();
    expect(screen.queryByLabelText('All messages')).toBeNull();
    expect(screen.queryByLabelText('Messages')).toBeNull();
  });

  it('D3 a press opens the message list', async () => {
    await mount();
    await fireEvent.press(screen.getByLabelText('All messages'));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenLastCalledWith('CommunityDmList');
  });

  it('D4 with the coach\'s chat closed the row still stands under Direct messages', async () => {
    mockClosed = true;
    await mount();
    await waitFor(() => expect(screen.queryByTestId('space-row-coach')).toBeNull());
    expect(screen.getByTestId('space-section-dms')).toBeTruthy();
    expect(screen.getByLabelText('All messages')).toBeTruthy();
  });
});
