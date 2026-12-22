/**
 * LS-SWITCH-ON-M-1 B-TEST (m#1085): the Messages door on Community home opens CommunityDmList as a stack route
 * (navigate('CommunityDmList'), no params). The route renders CommunityDmListScreen with no props, so its
 * workspaceId is undefined and useDmThreads(undefined) never reads the member's threads: a member who has
 * conversations sees "No conversations yet". The production build sets EXPO_PUBLIC_FF_COMMUNITY_DM,
 * EXPO_PUBLIC_FF_COMMUNITY_HOME_V2 and EXPO_PUBLIC_FF_COMMUNITY_SPACE_CHAT, so the door shows on the Home every
 * member opens. This test mounts the list the way the route mounts it, with the real hooks and the API mocked.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: () => undefined, // the page's bar paints the status band while in front
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'me-1', firstName: 'Dana', name: 'Dana', coach_id: 'coach-1' }),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { name: 'Sam Rivera' } })) },
}));

import { communityApi } from '../../../api/communityApi';
import CommunityDmListScreen from '../CommunityDmListScreen';

// The wire shape (communityApi.ts CommunityDmThreadSchema): a peer in the member's own workspace, not the coach.
const peerThread = {
  thread_id: 't-peer',
  workspace_id: '11111111-1111-4111-8111-111111111111',
  other_user_id: '22222222-2222-4222-8222-222222222222',
  created_at: '2026-12-19T10:00:00.000Z',
  last_message_at: '2026-12-20T10:00:00.000Z',
};

beforeEach(() => {
  jest.spyOn(communityApi, 'getMe').mockResolvedValue({
    feature_flag_state: 'enabled',
    workspace_id: 'ws-1',
    unread: { cohort_messages: 0, dm_messages: 1, mentions: 0 },
  } as never);
  jest.spyOn(communityApi, 'listDmThreads').mockResolvedValue([peerThread] as never);
});

afterEach(() => jest.restoreAllMocks());

describe('LS-1085 B1: the Messages door opens a list that reads the member threads', () => {
  it('B1 the routed CommunityDmList (no props, as the Messages door opens it) lists the member threads', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await render(
      <QueryClientProvider client={client}>
        <CommunityDmListScreen />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(communityApi.getMe).toHaveBeenCalled());
    await waitFor(() => expect(communityApi.listDmThreads).toHaveBeenCalledWith('ws-1', expect.anything()), { timeout: 3000 });
    expect(await screen.findByTestId('dm-row-t-peer')).toBeTruthy();
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });
});
