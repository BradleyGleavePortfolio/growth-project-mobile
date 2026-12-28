/**
 * LO-CHALLENGE-PAGE-M-1 (growth-project-mobile#1334 @ 8ef2f436), round 1, B1.
 * A client logs the last session of a goal on the page of the challenge. The server takes it and says completed. The sheet
 * should close the moment: "Goal reached", with Done, until the client leaves it. It falls back to its form instead, as if
 * nothing was saved: the page now writes the number into its cache at once (useChallengeWrites), hands the sheet the new
 * participation, and the sheet begins anew whenever that number changes. The Challenges tab hands it the number it was
 * opened with; the last case is that tab, and it is green.
 */
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ params: { challengeId: 'ch-1' } }), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }), useFocusEffect: () => undefined,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', name: 'Kim', coach_id: 'coach-1' }) }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: true } }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn().mockResolvedValue({ data: { members: [], next_cursor: null } }), post: jest.fn() } }));
jest.mock('../../../services/leaderboardApi', () => ({ getLeaderboard: jest.fn().mockResolvedValue({}) }));
jest.mock('../../../hooks/useCommunity', () => ({ ...jest.requireActual('../../../hooks/useCommunity'), useCommunityCohorts: () => ({ data: { cohorts: [] }, isLoading: false }) }));
jest.mock('../../../api/communityChallengesApi', () => ({
  CHALLENGE_COMMENTS_PAGE_LIMIT: 20, CHALLENGE_LEADERBOARD_PAGE_LIMIT: 20, CHALLENGES_PAGE_LIMIT: 20,
  communityChallengesApi: { getChallenge: jest.fn(), listChallenges: jest.fn(), join: jest.fn(), updateProgress: jest.fn(), setLeaderboardOptIn: jest.fn(), getLeaderboard: jest.fn(), listComments: jest.fn(), addComment: jest.fn(), reportComment: jest.fn() },
}));

import { communityChallengesApi, type CommunityChallenge, type CommunityChallengeParticipation } from '../../../api/communityChallengesApi';
import ChallengesTab from '../../../components/community/challenges/ChallengesTab';
import CommunityChallengeDetailScreen from '../CommunityChallengeDetailScreen';

const api = communityChallengesApi as unknown as Record<string, jest.Mock>;
const day = 86_400_000;
const challenge: CommunityChallenge = {
  id: 'ch-1', workspace_id: 'ws-1', cohort_id: null, created_by_user_id: 'coach-1', title: '12 sessions', description: null, status: 'active',
  starts_at: new Date(Date.now() - 10 * day).toISOString(), ends_at: new Date(Date.now() + 10 * day).toISOString(), metric_key: null, target_value: 12, unit: 'sessions',
  leaderboard_enabled: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), archived: false,
};
let total = 11;
const mine = (): CommunityChallengeParticipation => ({
  challenge_id: 'ch-1', user_id: 'me-1', progress_value: total, target_value: 12, progress_fraction: total / 12, completed: total >= 12, completed_at: null, last_logged_at: null, leaderboard_opted_in: false,
});
beforeEach(() => {
  total = 11;
  api.getChallenge.mockImplementation(async () => ({ challenge, participation: mine() }));
  api.updateProgress.mockImplementation(async (_id: string, value: number) => { total = value; return mine(); });
  api.listComments.mockResolvedValue({ comments: [], next_cursor: null });
});
const show = (page: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{page}</QueryClientProvider>);
const log = async (door: string, sheet: string, value: string) => {
  await fireEvent.press(await screen.findByTestId(door));
  await fireEvent.changeText(await screen.findByTestId(`${sheet}-input`), value);
  await fireEvent.press(screen.getByTestId(`${sheet}-submit`));
  await act(async () => { await new Promise((r) => setTimeout(r, 150)); }); // the page has read itself again
  expect(api.updateProgress).toHaveBeenLastCalledWith('ch-1', Number(value));
};

it('B1: the log that reaches the goal, on the page of the challenge: "Goal reached" stays until Done', async () => {
  await show(<CommunityChallengeDetailScreen />);
  await log('community-challenge-primary-action', 'community-challenge-progress-sheet', '12');
  expect(screen.getByText('Goal reached — progress saved.')).toBeTruthy();
  expect(screen.queryByTestId('community-challenge-progress-sheet-input')).toBeNull();
  await fireEvent.press(screen.getByTestId('community-challenge-progress-sheet-done'));
  expect(screen.queryByTestId('community-challenge-progress-sheet-done')).toBeNull();
});
it('a log below the goal closes the sheet (green)', async () => {
  total = 7;
  await show(<CommunityChallengeDetailScreen />);
  await log('community-challenge-primary-action', 'community-challenge-progress-sheet', '8');
  expect(screen.queryByTestId('community-challenge-progress-sheet-input')).toBeNull();
});
it('the same log on the Challenges tab: "Goal reached" stays (green)', async () => {
  await show(<ChallengesTab challenges={[challenge]} onRead={async () => undefined} saved={null} />);
  await log('community-challenge-log', 'community-challenge-progress', '12');
  expect(screen.getByText('Goal reached — progress saved.')).toBeTruthy();
});
