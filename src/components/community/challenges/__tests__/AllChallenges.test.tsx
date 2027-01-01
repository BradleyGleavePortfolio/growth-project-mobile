/**
 * CHALLENGES-TAB-M, part 2 (owner 10-17: "opens up to the UI pages from style B"): "All challenges" in the three groups of the
 * board, "You are in", "Open to join" and "Finished". Mounted as its route mounts it, `<CommunityChallengesScreen />`, on the
 * app's own hooks; only the wire is stubbed.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.useFakeTimers({ now: new Date('2026-10-17T16:00:00Z'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate', 'clearImmediate',
  'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockFocus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (cb: () => void) => useEffect(() => { mockFocus = cb; cb(); }, [cb]),
    useIsFocused: () => true,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../../screens/community/communityBack', () => ({ communityBack: () => mockGoBack() }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: true } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ closed: false, known: true }) }));
jest.mock('../../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ data: { workspace_id: 'ws-1' }, isLoading: false, isError: false, error: null, refetch: jest.fn() }),
  useCommunityCohorts: () => ({ data: { cohorts: [] }, isLoading: false }),
  useMyCoachName: () => ({ name: 'Sam Rivera', settled: true }),
}));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../../../../api/communityChallengesApi', () => ({
  communityChallengesApi: { listChallenges: jest.fn(), getChallenge: jest.fn(), join: jest.fn(), updateProgress: jest.fn() },
  CHALLENGES_PAGE_LIMIT: 20,
}));

import { CommunityApiError } from '../../../../api/communityApi';
import { communityChallengesApi, type CommunityChallenge, type CommunityChallengeParticipation } from '../../../../api/communityChallengesApi';
import CommunityChallengesScreen from '../../../../screens/community/CommunityChallengesScreen';
import { forestPop as fp, neutral } from '../../../../theme/tokens';

const api = jest.mocked(communityChallengesApi);
const mine = (challenge_id: string, progress_value: number, target_value: number, completed_at: string | null = null): CommunityChallengeParticipation => ({
  challenge_id, user_id: 'me-1', progress_value, target_value, progress_fraction: null, completed: !!completed_at, completed_at, last_logged_at: null, leaderboard_opted_in: false,
});
const PROGRAM = { id: 'co-1', name: 'Spring 8-week program' };
const challenge = (id: string, title: string, target_value: number, unit: string, starts_at: string, ends_at: string, over: Partial<CommunityChallenge> = {}): CommunityChallenge => ({
  id, workspace_id: 'ws-1', cohort_id: 'co-1', created_by_user_id: 'coach-1', title, description: null, status: 'active', starts_at, ends_at, metric_key: null, target_value, unit,
  leaderboard_enabled: true, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', archived: false, space: PROGRAM, ...over,
});
const october = (over: Partial<CommunityChallenge> = {}) => challenge('oct', '12 sessions in October', 12, 'sessions', '2026-10-01T04:00:00Z', '2026-10-31T22:00:00Z', { my_participation: mine('oct', 7, 12), ...over });
const walking = (over: Partial<CommunityChallenge> = {}) => challenge('km', '100 km walking month', 100, 'km', '2026-10-10T04:00:00Z', '2026-11-09T22:00:00Z', { my_participation: null, ...over });
const winter = (over: Partial<CommunityChallenge> = {}) => challenge('win', 'Winter base: 20 mobility sessions', 20, 'sessions', '2026-11-01T04:00:00Z', '2026-12-20T22:00:00Z', { my_participation: null, ...over });
const plank = (over: Partial<CommunityChallenge> = {}) => challenge('sep', 'September plank minutes', 300, 'minutes', '2026-09-01T04:00:00Z', '2026-09-30T22:00:00Z', { my_participation: mine('sep', 300, 300, '2026-09-28T18:00:00Z'), ...over });
const answers = (...challenges: CommunityChallenge[]) => api.listChallenges.mockResolvedValue({ challenges, next_cursor: null });
async function openList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={client}><CommunityChallengesScreen /></QueryClientProvider>);
  await screen.findByTestId('community-challenges-list');
}
const item = (id: string) => within(screen.getByTestId(`community-challenge-listitem-${id}`));
const order = () => screen.getAllByTestId(/^community-challenge-listitem-/).map((n) => String(n.props.testID).split('-').pop());

beforeEach(() => {
  mockNavigate.mockReset(); mockGoBack.mockReset();
  Object.values(api).forEach((fn) => (fn as jest.Mock).mockReset());
});

describe('the three groups of the board', () => {
  it('stand in their order, whatever order the server sends', async () => {
    answers(plank(), winter(), walking(), october());
    await openList();
    expect(order()).toEqual(['oct', 'km', 'win', 'sep']);
    expect(screen.getAllByText('You are in')).toHaveLength(1);
    expect(screen.getByRole('header', { name: 'Open to join' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Finished' })).toBeTruthy();
    expect(screen.queryByText(/^active$/i)).toBeNull();
    expect(screen.queryByText(/classroom|lesson/i)).toBeNull();
  });
  it('a group with nothing in it is not drawn', async () => {
    answers(walking());
    await openList();
    expect(screen.queryByText('You are in')).toBeNull();
    expect(screen.queryByText('Finished')).toBeNull();
    expect(screen.getByText('Open to join')).toBeTruthy();
  });
  it('has the bar of the board: the title, the space under it, and Back', async () => {
    answers(october(), walking());
    await openList();
    expect(screen.getByRole('header', { name: 'Challenges' })).toBeTruthy();
    expect(screen.getByText('Spring 8-week program')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('community-challenges-header-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
  it('names no space when they belong to more than one', async () => {
    answers(october(), walking({ space: { id: 'co-2', name: 'Kettlebell club' } }));
    await openList();
    expect(screen.queryByText('Spring 8-week program')).toBeNull();
    expect(screen.queryByText('Kettlebell club')).toBeNull();
  });
});

describe('you are in', () => {
  it('is a deep card: the number, leaf pieces and outlined open ones, "5 to go · ends Oct 31", read aloud as one', async () => {
    answers(october());
    await openList();
    const card = screen.getByTestId('community-challenge-card-oct');
    expect(StyleSheet.flatten(screen.getByTestId('community-challenge-listitem-oct').props.style)).toMatchObject({ backgroundColor: fp.deep, borderRadius: 20 });
    expect(item('oct').getAllByTestId('challenge-piece-done')).toHaveLength(7);
    expect(item('oct').getAllByTestId('challenge-piece-open')).toHaveLength(5);
    expect(StyleSheet.flatten(item('oct').getAllByTestId('challenge-piece-done')[0].props.style)).toMatchObject({ backgroundColor: fp.leaf, height: 10 });
    expect(StyleSheet.flatten(item('oct').getAllByTestId('challenge-piece-open')[0].props.style)).toMatchObject({ backgroundColor: 'transparent', borderWidth: 1 });
    expect(item('oct').getByText('5 to go · ends Oct 31')).toBeTruthy();
    expect(card.props.accessibilityLabel).toBe('You are in, 12 sessions in October, 7 of 12 sessions, 14 days left');
    await fireEvent.press(card);
    expect(mockNavigate).toHaveBeenCalledWith('CommunityChallengeDetail', { challengeId: 'oct' });
  });
  it('one bar for a hundred kilometres, and the goal once it is reached', async () => {
    answers(walking({ my_participation: mine('km', 100, 100, '2026-10-16T18:00:00Z') }));
    await openList();
    expect(StyleSheet.flatten(screen.getByTestId('challenge-bar-fill').props.style)).toMatchObject({ width: '100%', backgroundColor: fp.leaf });
    expect(screen.getByText('Goal reached Oct 16 · ends Nov 9')).toBeTruthy();
    expect(screen.queryByText(/to go/)).toBeNull();
  });
  it('is read again when the page is back in front: a challenge joined on its own page has moved', async () => {
    answers(walking());
    await openList();
    answers(walking({ my_participation: mine('km', 5, 100) }));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByText('95 to go · ends Nov 9')).toBeTruthy();
    expect(screen.queryByText('Open to join')).toBeNull();
  });
  it('one that has not started has no number yet', async () => {
    answers(winter({ my_participation: mine('win', 0, 20) }));
    await openList();
    expect(screen.getByText('You are in')).toBeTruthy();
    expect(screen.getByText('Starts Nov 1 · 20 sessions goal')).toBeTruthy();
    expect(screen.queryByText(/of 20/)).toBeNull();
  });
});

describe('open to join', () => {
  it('is a white card with its days and its goal, and an outlined Join of 44 or more', async () => {
    answers(walking(), winter());
    await openList();
    expect(item('km').getByText('Oct 10 to Nov 9 · 100 km goal')).toBeTruthy();
    expect(item('win').getByText('Starts Nov 1 · 20 sessions goal')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('community-challenge-listitem-km').props.style)).toMatchObject({ backgroundColor: neutral[0], borderColor: fp.sageLine, borderRadius: 20 });
    // Measured on the board: a white card's title is 21, the deep card's 24; a card with Join is 152 high.
    expect(StyleSheet.flatten(screen.getByText('100 km walking month').props.style)).toMatchObject({ fontSize: 21, lineHeight: 27, marginTop: 0 });
    expect(StyleSheet.flatten(screen.getByText('Open to join').props.style)).toMatchObject({ marginTop: 0, marginBottom: 13 }); // the first on the page; under a card 6 more
    const join = StyleSheet.flatten(screen.getByTestId('community-challenge-join-km').props.style);
    expect(join).toMatchObject({ borderWidth: 1, borderColor: fp.forest, borderRadius: 12 });
    expect(join.minHeight).toBeGreaterThanOrEqual(44);
    expect(join.backgroundColor).toBeUndefined();
    expect(screen.getByLabelText('Join 100 km walking month')).toBeTruthy();
    expect(screen.queryByText(/ of 100/)).toBeNull();
  });
  it('joins once on a double tap, and the card goes to "You are in"', async () => {
    answers(walking());
    api.join.mockImplementation(async () => { answers(walking({ my_participation: mine('km', 0, 100) })); return mine('km', 0, 100); });
    await openList();
    const tap = screen.getByTestId('community-challenge-join-km').props.onClick as () => void;
    await act(async () => { tap(); tap(); });
    expect(await screen.findByText('You are in')).toBeTruthy();
    expect(api.join).toHaveBeenCalledTimes(1);
    expect(api.join).toHaveBeenCalledWith('km');
    expect(screen.queryByText('Open to join')).toBeNull();
    expect(screen.getByText('100 to go · ends Nov 9')).toBeTruthy();
  });
  it('a join that does not go through is said on its own card', async () => {
    answers(walking(), winter());
    api.join.mockRejectedValue(new CommunityApiError('network', 0, 'no answer'));
    await openList();
    await fireEvent.press(screen.getByTestId('community-challenge-join-win'));
    expect(await item('win').findByTestId('community-challenge-problem')).toBeTruthy();
    expect(item('km').queryByTestId('community-challenge-problem')).toBeNull();
  });
  it('a join of one that has ended: its card stays in place with one sentence and no Join, the others keep theirs', async () => {
    answers(walking(), winter());
    api.join.mockImplementation(async () => {
      answers(walking({ status: 'completed', ends_at: '2026-10-17T15:59:00.123Z' }), winter());
      throw new CommunityApiError('conflict', 409, 'refused', { isAxiosError: true, config: {}, response: { status: 409, data: { code: 'community.challenge.ended' } } });
    });
    await openList();
    await fireEvent.press(screen.getByTestId('community-challenge-join-km'));
    await waitFor(() => expect(screen.queryByTestId('community-challenge-join-km')).toBeNull());
    expect(item('km').getByTestId('community-challenge-problem')).toHaveTextContent('This challenge has ended.');
    expect(order()).toEqual(['km', 'win']);
    expect(screen.getByTestId('community-challenge-join-win')).toBeTruthy();
  });
});

describe('finished', () => {
  it('a goal that was reached has the leaf tick, its day and its total', async () => {
    answers(plank());
    await openList();
    expect(StyleSheet.flatten(screen.getByTestId('community-challenge-reached-sep').props.style)).toMatchObject({ width: 28, height: 28, backgroundColor: fp.leaf, borderColor: fp.moss });
    expect(screen.getByText('Goal reached Sep 28 · 300 of 300 minutes')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('September plank minutes').props.style)).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 16 });
    expect(StyleSheet.flatten(screen.getByTestId('community-challenge-listitem-sep').props.style)).toMatchObject({ paddingVertical: 19, paddingHorizontal: 15 }); // the drawn 20 and 16, with its line
  });
  it('one that ended before the goal has its days and the total, without a tick or a word of blame', async () => {
    answers(plank({ my_participation: mine('sep', 120, 300) }));
    await openList();
    expect(screen.queryByTestId('community-challenge-reached-sep')).toBeNull();
    expect(screen.getByText('Sep 1 to Sep 30 · 120 of 300 minutes')).toBeTruthy();
  });
  it('can not be joined any more', async () => {
    answers(plank({ my_participation: null }));
    await openList();
    expect(screen.queryByText('Join')).toBeNull();
    expect(screen.getByText('Sep 1 to Sep 30')).toBeTruthy();
  });
});

describe('a server without the new keys', () => {
  const unsaid = { my_participation: undefined, space: undefined };
  it('up to five cards ask for their own progress', async () => {
    answers(october(unsaid), walking(unsaid));
    api.getChallenge.mockImplementation(async (id) => (id === 'oct' ? { challenge: october(unsaid), participation: mine('oct', 7, 12) } : { challenge: walking(unsaid), participation: null }));
    await openList();
    expect(await screen.findByText('5 to go · ends Oct 31')).toBeTruthy();
    expect(screen.getByLabelText('Join 100 km walking month')).toBeTruthy();
    expect(api.getChallenge).toHaveBeenCalledTimes(2);
  });
  it('more than five: nobody is asked, no number, no "0 of", and no Join for one the client may be in', async () => {
    answers(...[1, 2, 3, 4, 5, 6].map((n) => ({ ...october(unsaid), id: `c${n}` })));
    await openList();
    expect(api.getChallenge).not.toHaveBeenCalled();
    expect(screen.getAllByText('Oct 1 to Oct 31 · 12 sessions goal')).toHaveLength(6);
    expect(screen.queryByText(/ of 12/)).toBeNull();
    expect(screen.queryByText('Join')).toBeNull();
    expect(screen.queryByText('Open to join')).toBeNull();
  });
});
