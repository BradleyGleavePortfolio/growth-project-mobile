/**
 * B-TEST of seat LS, growth-project-mobile#1334 round 1, B1: a client logs the session that reaches the goal. The server
 * has taken it, so the sheet says "Goal reached — progress saved." and stays so until Done, as it does on the
 * Challenges tab. At 8ef2f436 the words never come: the log form stands there as if nothing was saved.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { challengeId: 'ch-1' } }),
  useFocusEffect: () => undefined,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'me-1', firstName: 'Dana', name: 'Dana', coach_id: 'coach-1' }),
}));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: true } }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../../api/communityChallengesApi', () => ({
  communityChallengesApi: {
    getChallenge: jest.fn(), listComments: jest.fn(), getLeaderboard: jest.fn(), join: jest.fn(), updateProgress: jest.fn(),
    setLeaderboardOptIn: jest.fn(), addComment: jest.fn(), reportComment: jest.fn(),
  },
  CHALLENGE_COMMENTS_PAGE_LIMIT: 20,
  CHALLENGE_LEADERBOARD_PAGE_LIMIT: 20,
}));

import {
  communityChallengesApi,
  type CommunityChallenge,
  type CommunityChallengeParticipation,
} from '../../../api/communityChallengesApi';
import CommunityChallengeDetailScreen from '../CommunityChallengeDetailScreen';

const api = jest.mocked(communityChallengesApi);
const challenge: CommunityChallenge = {
  id: 'ch-1', workspace_id: 'ws-1', cohort_id: 'co-1', created_by_user_id: 'coach-1', title: '12 sessions this month', description: null,
  status: 'active', starts_at: null, ends_at: null, metric_key: null, target_value: 12, unit: 'sessions', leaderboard_enabled: false,
  created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z', archived: false,
};
const mine = (over: Partial<CommunityChallengeParticipation>): CommunityChallengeParticipation => ({
  challenge_id: 'ch-1', user_id: 'me-1', progress_value: 11, target_value: 12, progress_fraction: 11 / 12, completed: false,
  completed_at: null, last_logged_at: '2026-10-05T00:00:00Z', leaderboard_opted_in: false, ...over,
});
const reached = mine({ progress_value: 12, progress_fraction: 1, completed: true, completed_at: '2026-10-17T16:00:00Z' });
const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const wait = (ms: number) => act(async () => { await later(ms); });

it('the log that reaches the goal: the sheet says it is saved, and keeps saying so after the page is read again', async () => {
  api.listComments.mockResolvedValue({ comments: [], next_cursor: null });
  api.getChallenge.mockResolvedValueOnce({ challenge, participation: mine({}) });
  api.getChallenge.mockImplementation(async () => { await later(200); return { challenge, participation: reached }; });
  api.updateProgress.mockImplementation(async () => { await later(20); return reached; });
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CommunityChallengeDetailScreen />
    </QueryClientProvider>,
  );
  await fireEvent.press(await screen.findByTestId('community-challenge-primary-action'));
  await fireEvent.changeText(screen.getByTestId('community-challenge-progress-sheet-input'), '12');
  await fireEvent.press(screen.getByTestId('community-challenge-progress-sheet-submit'));
  await wait(100);
  expect(api.updateProgress).toHaveBeenCalledWith('ch-1', 12);
  expect(screen.getByTestId('community-challenge-progress-sheet-celebrate')).toBeTruthy(); // the server has taken it
  await wait(300);
  expect(api.getChallenge).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('community-challenge-progress-sheet-celebrate')).toBeTruthy(); // and after the page was read again
  await fireEvent.press(screen.getByTestId('community-challenge-progress-sheet-done'));
  expect(screen.queryByTestId('community-challenge-progress-sheet-celebrate')).toBeNull();
});
