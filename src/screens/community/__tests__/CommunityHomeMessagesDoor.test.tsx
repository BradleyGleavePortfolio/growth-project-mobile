/**
 * SWITCH-ON-M (F): a door from Community home to the peer message list. The built list (CommunityDmListScreen,
 * DM-LIST-MOCK Style 1) had no opener on the new Home; the only one was the old Today page, which nothing opens.
 * D1 with communityDm on, a Messages button sits in the masthead beside Search; D2 with communityDm off there is no
 * button; D3 a press opens CommunityDmList.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, replace: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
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
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async (url: string) => {
      if (url === '/messages/unread-count') return { data: { total: 0 } };
      if (url === '/messages?limit=1') return { data: [], headers: {} };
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

import CommunityHomeScreen from '../CommunityHomeScreen';

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CommunityHomeScreen />
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockFlags, { communityChallenges: false, communitySearch: true, communityClassroom: false, communityDm: true });
  mockMe = query({ feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } });
});

describe('SWITCH-ON-M (F): the Messages door on Community home', () => {
  it('D1 with communityDm on, a Messages button sits in the masthead beside Search', async () => {
    await mount();
    const door = screen.getByTestId('community-home-messages');
    expect(door.props.accessibilityRole).toBe('button');
    expect(screen.getByLabelText('Messages')).toBeTruthy();
    expect(screen.getByLabelText('Search messages and spaces')).toBeTruthy();
    // The door also shows when Search is off: it does not ride on the search switch.
    mockFlags.communitySearch = false;
    await mount();
    expect(screen.getAllByTestId('community-home-messages').length).toBeGreaterThan(0);
  });

  it('D2 with communityDm off there is no Messages button', async () => {
    mockFlags.communityDm = false;
    await mount();
    expect(screen.queryByTestId('community-home-messages')).toBeNull();
    expect(screen.queryByLabelText('Messages')).toBeNull();
    expect(screen.getByLabelText('Search messages and spaces')).toBeTruthy();
  });

  it('D3 a press opens the message list', async () => {
    await mount();
    await fireEvent.press(screen.getByTestId('community-home-messages'));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenLastCalledWith('CommunityDmList');
  });
});
