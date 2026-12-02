/**
 * LO-COACH-SPACE-LAYERS-M-1 B1 (m#1053 @ 54b787e8): a Section the coach makes in New space shows on the coach's
 * space list (CoachCommunityCohortsScreen, the page every space chat's "Open space list" and "Back to spaces" open on
 * the coach stack), and a tap there opens it as a chat. A section takes no messages (assertCanPost: 403
 * community.space.read_only), so the coach gets a composer whose first send closes the page. The section must open no
 * chat from this list.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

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

const SPACE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECTION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const mockCohorts = {
  data: [
    { id: SECTION, name: 'Programs', member_count: 0, unread_count: 0, kind: 'section', visibility: 'clients', parent_id: null, sort_order: 0 },
    { id: SPACE, name: 'Spring block', member_count: 3, unread_count: 0, kind: 'chat', visibility: 'clients', parent_id: SECTION, sort_order: 0 },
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
    useCoachEmptyStatePayload: (surfaceKey: string) => ({
      status: 'ready',
      payload: { text: 'TEST_EMPTY_COPY', avatar_crop: 'neutral', surface_key: surfaceKey, voice_variant: 'roman_v2' },
    }),
    useCreateCohort: () => ({ mutate: jest.fn(), isPending: false }),
  };
});

jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communitySpaceChat: true, communityHomeV2: true } };
});

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ getQueryData: () => undefined, setQueryData: () => undefined }),
  useQuery: () => ({ isLoading: true, isError: false, data: undefined, isRefetching: false, refetch: () => undefined }),
}));

import CoachCommunityCohortsScreen from '../CoachCommunityCohortsScreen';

beforeEach(() => mockNavigate.mockReset());

it('LO-CSLM-1 B1: a section on the coach space list opens no chat', async () => {
  const screen = await render(<CoachCommunityCohortsScreen />);
  // The switch is on: an ordinary space on the same list opens its chat.
  await fireEvent.press(screen.getByTestId(`coach-community-cohort-row-${SPACE}`));
  expect(mockNavigate).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: SPACE });
  mockNavigate.mockReset();
  const section = screen.queryByTestId(`coach-community-cohort-row-${SECTION}`);
  if (section) await fireEvent.press(section);
  expect(mockNavigate).not.toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: SECTION });
});
