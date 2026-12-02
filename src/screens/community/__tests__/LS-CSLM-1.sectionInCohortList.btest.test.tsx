/**
 * B-TEST LS-COACH-SPACE-LAYERS-M-1 B1 (m#1053 @ 54b787e8): a section the coach makes on New space (Section, "A space
 * that holds spaces. It has no chat of its own.") is listed on the Cohorts list, the page a coach space chat's
 * "Open space list" and "Back to spaces" open (CommunitySpaceChatScreen.tsx:387, :397). Tapping it opens the section
 * as a chat with a box; the server refuses every message in a section (403 community.space.read_only,
 * community-access.service.ts assertCanPost), so the text is Not sent and the page says "This conversation is closed".
 * The client's tree leaves sections out (SpaceTree.tsx:80); the coach's Cohorts list must too.
 * Red at 54b787e8: CoachCommunityCohortsScreen.tsx:81 lists every row the server sends.
 */
import React from 'react';
import { render, configure } from '@testing-library/react-native';

jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('react-native-safe-area-context', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, style }: { children: React.ReactNode; style?: object }) =>
      ReactLocal.createElement(View, { style }, children),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useRoute: () => ({ params: {} }),
}));

const SECTION = '11111111-1111-4111-8111-111111111111';
const CHAT = '22222222-2222-4222-8222-222222222222';
const mockCohorts = {
  data: [
    { id: SECTION, name: 'Strength', member_count: 0, unread_count: 0, kind: 'section', visibility: 'all_clients', parent_id: null, sort_order: 0 },
    { id: CHAT, name: 'Lifting', member_count: 3, unread_count: 0, kind: 'chat', visibility: 'all_clients', parent_id: SECTION, sort_order: 0 },
  ],
  isLoading: false,
  isError: false,
  isRefetching: false,
  refetch: jest.fn(),
};
jest.mock('../../../hooks/useCoachCommunity', () => {
  const actual = jest.requireActual('../../../hooks/useCoachCommunity');
  return {
    coachCommunityKeys: actual.coachCommunityKeys,
    useCoachCohorts: () => mockCohorts,
    useCoachOwnedCohortIds: () => null,
    useCoachEmptyStatePayload: () => ({ status: 'loading' }),
    useCreateCohort: () => ({ mutate: jest.fn(), isPending: false }),
  };
});
jest.mock('../../../hooks/useCoachAckActions', () => ({
  useCoachAckActions: () => ({
    markSeen: { mutate: jest.fn(), isPending: false, error: null },
    markAcked: { mutate: jest.fn(), isPending: false, error: null },
    markReplied: { mutate: jest.fn(), isPending: false, error: null },
  }),
  isIllegalAckTransition: () => false,
}));
// All switches on: a row opens the space chat (CoachCommunityCohortsScreen.tsx:108-109).
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communitySpaceChat: true, communityAcks: true } };
});
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ getQueryData: () => undefined, setQueryData: () => undefined }),
  useQuery: () => ({ isLoading: true, isError: false, data: undefined, isRefetching: false, refetch: () => undefined }),
}));

import CoachCommunityCohortsScreen from '../CoachCommunityCohortsScreen';

configure({ defaultIncludeHiddenElements: true });

it('B1: the Cohorts list (Open space list) never offers a section as a space to open', async () => {
  const { queryByTestId, getByTestId } = await render(<CoachCommunityCohortsScreen />);
  // The space inside the section is still listed.
  expect(getByTestId(`coach-community-cohort-row-${CHAT}`)).toBeTruthy();
  // The section is not: it has no chat of its own.
  expect(queryByTestId(`coach-community-cohort-row-${SECTION}`)).toBeNull();
});
