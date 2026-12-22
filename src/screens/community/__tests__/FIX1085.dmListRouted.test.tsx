/**
 * FIX-1085-1 (m#1085, LS AUDIT B1): the Messages door opens CommunityDmList as a stack route with no props. The routed
 * list resolves the member's workspace from its own `/community/me` read, with that read's loading and error states, as
 * CommunityChallengesScreen and CommunityClassroomScreen do. The B-TEST (LS1085.messagesDoorList.btest) covers a member
 * with a coach; this file covers the same root for a member with no coach, the read still loading, the read failing
 * then Try again, a member with no workspace, and the embedded tab's explicit prop still winning. Real hooks, API mocked.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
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
let mockUser: { id: string; firstName: string; name: string; coach_id: string | null } = {
  id: 'me-1',
  firstName: 'Dana',
  name: 'Dana',
  coach_id: 'coach-1',
};
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => mockUser,
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { name: 'Sam Rivera' } })) },
}));

import { communityApi } from '../../../api/communityApi';
import CommunityDmListScreen from '../CommunityDmListScreen';

const peerThread = {
  thread_id: 't-peer',
  workspace_id: '11111111-1111-4111-8111-111111111111',
  other_user_id: '22222222-2222-4222-8222-222222222222',
  created_at: '2026-12-19T10:00:00.000Z',
  last_message_at: '2026-12-20T10:00:00.000Z',
};
const meIn = (workspace_id: string | null) =>
  ({ feature_flag_state: 'enabled', workspace_id, unread: { cohort_messages: 0, dm_messages: 1, mentions: 0 } }) as never;

let client: QueryClient;
const mount = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockUser = { id: 'me-1', firstName: 'Dana', name: 'Dana', coach_id: 'coach-1' };
  jest.spyOn(communityApi, 'listDmThreads').mockResolvedValue([peerThread] as never);
});

afterEach(() => {
  client.clear();
  jest.restoreAllMocks();
});

describe('FIX-1085-1: the routed DM list (no props) reads its own workspace', () => {
  it.each([
    ['a member with a coach', 'coach-1'],
    ['a member with no coach', null],
  ])('R1 %s: the routed list reads the threads of the member workspace and lists the peer', async (_label, coachId) => {
    mockUser = { ...mockUser, coach_id: coachId };
    jest.spyOn(communityApi, 'getMe').mockResolvedValue(meIn('ws-1'));
    await mount(<CommunityDmListScreen />);
    await waitFor(() => expect(communityApi.listDmThreads).toHaveBeenCalledWith('ws-1', expect.anything()));
    expect(await screen.findByTestId('dm-row-t-peer')).toBeTruthy();
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });

  it('R2 while the community read is still loading: the loading state, no empty inbox, no threads read', async () => {
    jest.spyOn(communityApi, 'getMe').mockReturnValue(new Promise(() => {}) as never);
    await mount(<CommunityDmListScreen />);
    expect(await screen.findByTestId('community-dmlist-prereq-loading')).toBeTruthy();
    expect(screen.queryByTestId('community-dmlist-empty')).toBeNull();
    expect(screen.queryByText('No conversations yet')).toBeNull();
    expect(communityApi.listDmThreads).not.toHaveBeenCalled();
  });

  it('R3 the community read fails: the calm retryable error, and Try again reads it again and lists the threads', async () => {
    const getMe = jest
      .spyOn(communityApi, 'getMe')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(meIn('ws-1'));
    await mount(<CommunityDmListScreen />);
    expect(await screen.findByTestId('community-dmlist-prereq-error')).toBeTruthy();
    expect(screen.queryByText('No conversations yet')).toBeNull();
    expect(communityApi.listDmThreads).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('community-dmlist-prereq-retry'));
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(communityApi.listDmThreads).toHaveBeenCalledWith('ws-1', expect.anything()));
    expect(await screen.findByTestId('dm-row-t-peer')).toBeTruthy();
    expect(screen.queryByTestId('community-dmlist-prereq-error')).toBeNull();
  });

  it('R4 a member with no workspace (workspace_id null, read succeeded): the calm empty inbox, not an error', async () => {
    mockUser = { ...mockUser, coach_id: null };
    jest.spyOn(communityApi, 'getMe').mockResolvedValue(meIn(null));
    await mount(<CommunityDmListScreen />);
    expect(await screen.findByTestId('community-dmlist-empty')).toBeTruthy();
    expect(screen.queryByTestId('community-dmlist-prereq-error')).toBeNull();
    expect(screen.queryByTestId('community-dmlist-prereq-loading')).toBeNull();
    expect(communityApi.listDmThreads).not.toHaveBeenCalled();
  });

  it('R5 embedded, the tab passes the workspace: the explicit prop wins over the list own read', async () => {
    jest.spyOn(communityApi, 'getMe').mockResolvedValue(meIn('ws-1'));
    await mount(
      <CommunityDmListScreen embedded workspaceId="ws-tab" prerequisiteLoading={false} prerequisiteError={false} />,
    );
    await waitFor(() => expect(communityApi.listDmThreads).toHaveBeenCalledWith('ws-tab', expect.anything()));
    expect(await screen.findByTestId('dm-row-t-peer')).toBeTruthy();
    expect(communityApi.listDmThreads).not.toHaveBeenCalledWith('ws-1', expect.anything());
  });
});
