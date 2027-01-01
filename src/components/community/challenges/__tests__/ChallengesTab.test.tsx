/**
 * CHALLENGES-TAB-M (owner 10-17: "lets have Home, Activity, then Challenges as a third tab - that opens up to the UI pages
 * from style B"; the goal picture client_7_challenges): the third tab says how far the client is, "7 of 12, 14 days left".
 * It is mounted as Community Home mounts it, `<CommunityChallengesScreen embedded />`, on the app's own hooks; only the wire
 * is stubbed.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.useFakeTimers({ now: new Date('2026-10-17T16:00:00Z'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate', 'clearImmediate',
  'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });

const mockNavigate = jest.fn();
let mockFocus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (cb: () => void) => useEffect(() => { mockFocus = cb; cb(); }, [cb]),
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: true } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ closed: false, known: true }) }));
const mockMe = { data: { workspace_id: 'ws-1' } as { workspace_id: string } | undefined, isLoading: false, isError: false, error: null as unknown, refetch: jest.fn() };
const mockCohorts = { data: undefined as { cohorts: object[] } | undefined, isLoading: false };
jest.mock('../../../../hooks/useCommunity', () => ({
  useCommunityMe: () => mockMe,
  useCommunityCohorts: () => mockCohorts,
  useMyCoachName: () => ({ name: 'Sam Rivera', settled: true }),
}));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock('../../../../api/communityChallengesApi', () => ({
  communityChallengesApi: { listChallenges: jest.fn(), getChallenge: jest.fn(), join: jest.fn(), updateProgress: jest.fn() },
  CHALLENGES_PAGE_LIMIT: 20,
}));

import wire from '../../../../services/api';
import { CommunityApiError } from '../../../../api/communityApi';
import { communityChallengesApi, type CommunityChallenge, type CommunityChallengeParticipation } from '../../../../api/communityChallengesApi';
import CommunityChallengesScreen from '../../../../screens/community/CommunityChallengesScreen';
import { forestPop as fp } from '../../../../theme/tokens';

const api = jest.mocked(communityChallengesApi);
const get = (wire as unknown as { get: jest.Mock }).get;

/** The phone's zone, as the machine reads it (process.env inside a suite is a copy). */
const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
/** A 409 as the app's own wire hands it on, with the server's code. */
const refusal = (code: string) => new CommunityApiError('conflict', 409, 'refused', { isAxiosError: true, config: {}, response: { status: 409, data: { error: 'conflict', code } } });

const mine = (progress_value: number, target_value: number | null = 12, over: Partial<CommunityChallengeParticipation> = {}): CommunityChallengeParticipation => ({
  challenge_id: 'ch-1', user_id: 'me-1', progress_value, target_value, progress_fraction: null, completed: false, completed_at: null,
  last_logged_at: null, leaderboard_opted_in: false, ...over,
});
/** "12 sessions in October", in the space "Spring 8-week program"; `my_participation` left out is the older server's answer. */
const challenge = (over: Partial<CommunityChallenge> & { my_participation?: CommunityChallengeParticipation | null } = {}): CommunityChallenge => ({
  id: 'ch-1', workspace_id: 'ws-1', cohort_id: 'co-1', created_by_user_id: 'coach-1', title: '12 sessions in October', description: null,
  status: 'active', starts_at: '2026-10-01T00:00:00Z', ends_at: '2026-10-31T23:59:59Z', metric_key: null, target_value: 12, unit: 'sessions',
  leaderboard_enabled: true, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', archived: false, ...over,
});
const SPACE = { id: 'co-1', name: 'Spring 8-week program', starts_at: '2026-10-05T00:00:00.000Z', ends_at: '2026-11-30T00:00:00.000Z' };
const answers = (...challenges: CommunityChallenge[]) => api.listChallenges.mockResolvedValue({ challenges, next_cursor: null });

let client: QueryClient;
async function openTab() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><CommunityChallengesScreen embedded /></QueryClientProvider>);
}
const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
const card = () => screen.findByTestId('community-challenge-open');

beforeEach(() => {
  jest.setSystemTime(new Date('2026-10-17T16:00:00Z'));
  mockNavigate.mockReset();
  Object.values(api).forEach((fn) => (fn as jest.Mock).mockReset());
  get.mockReset().mockResolvedValue({ data: { entries: [], viewer: { is_opted_in: false } } });
  Object.assign(mockMe, { data: { workspace_id: 'ws-1' }, isLoading: false, isError: false, error: null, refetch: jest.fn() });
  Object.assign(mockCohorts, { data: { cohorts: [SPACE] }, isLoading: false });
});

describe('joined: "7 of 12, 14 days left"', () => {
  it('draws the week, the number, twelve pieces and the button, as the goal picture has them', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await card();
    expect(screen.getByText('Spring 8-week program')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('Week 2 of 8').props.style)).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 36, lineHeight: 43 });
    expect(screen.getByText('Challenge · 14 days left')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('12 sessions in October').props.style)).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 24, lineHeight: 30 });
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getAllByTestId('challenge-piece-done')).toHaveLength(7);
    expect(screen.getAllByTestId('challenge-piece-open')).toHaveLength(5);
    expect(screen.getAllByLabelText('7 of 12 sessions')).toHaveLength(1);
    expect(style('community-challenge-card')).toMatchObject({ borderRadius: 20, borderWidth: 1, borderColor: fp.sageLine });
    expect(style('community-challenge-card').shadowOpacity ?? 0).toBe(0);
    expect(style('community-challenge-log')).toMatchObject({ minHeight: 52, borderRadius: 12, backgroundColor: fp.forest });
    expect(screen.getByText('Log a session')).toBeTruthy();
    expect(api.getChallenge).not.toHaveBeenCalled(); // the list said it
  });
  it('the head of the card opens the challenge, and a reader hears what it is', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await fireEvent.press(await card());
    expect(screen.getByTestId('community-challenge-open').props.accessibilityLabel).toBe('Challenge, 12 sessions in October, 14 days left');
    expect(mockNavigate).toHaveBeenCalledWith('CommunityChallengeDetail', { challengeId: 'ch-1' });
  });
  it('the last day reads "Ends today", not "0 days left"', async () => {
    jest.setSystemTime(new Date('2026-10-31T09:00:00Z'));
    answers(challenge({ my_participation: mine(11) }));
    await openTab();
    expect(await screen.findByText('Challenge · Ends today')).toBeTruthy();
    expect(screen.queryByText(/days? left/)).toBeNull();
  });
  it('minutes: one bar, and "Log progress"', async () => {
    answers(challenge({ title: 'Plank minutes', target_value: 300, unit: 'minutes', my_participation: mine(75, 300) }));
    await openTab();
    await card();
    expect(style('challenge-bar-fill').width).toBe('25%');
    expect(screen.queryByTestId('challenge-piece-open')).toBeNull();
    expect(screen.getByText('Log progress')).toBeTruthy();
  });
  it('a logged session goes to the server as the new total, and the number follows at once', async () => {
    answers(challenge({ my_participation: mine(7) }));
    api.updateProgress.mockImplementation(async () => { answers(challenge({ my_participation: mine(8) })); return mine(8); });
    await openTab();
    await fireEvent.press(await screen.findByTestId('community-challenge-log'));
    await fireEvent.changeText(screen.getByTestId('community-challenge-progress-input'), '8');
    await fireEvent.press(screen.getByTestId('community-challenge-progress-submit'));
    expect(await screen.findByLabelText('8 of 12 sessions')).toBeTruthy();
    expect(api.updateProgress).toHaveBeenCalledTimes(1);
    expect(api.updateProgress).toHaveBeenCalledWith('ch-1', 8);
  });
  it('LAST-MENDS-8: a wrong total goes down where the server takes it, and the number follows at once', async () => {
    answers(challenge({ my_participation: mine(25), can_correct_total: true }));
    api.updateProgress.mockImplementation(async () => { answers(challenge({ my_participation: mine(3), can_correct_total: true })); return mine(3); });
    await openTab();
    await fireEvent.press(await screen.findByTestId('community-challenge-log'));
    await fireEvent.changeText(screen.getByTestId('community-challenge-progress-input'), '3');
    await fireEvent.press(screen.getByTestId('community-challenge-progress-submit'));
    await fireEvent.press(screen.getByTestId('community-challenge-progress-ask-yes'));
    expect(await screen.findByLabelText('3 of 12 sessions')).toBeTruthy();
    expect(api.updateProgress.mock.calls).toEqual([['ch-1', 3, true]]);
  });
  it('the box lets no words out: with letters in it there is nothing to save', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await fireEvent.press(await screen.findByTestId('community-challenge-log'));
    for (const words of ['great job', '8 sessions', '  ']) {
      await fireEvent.changeText(screen.getByTestId('community-challenge-progress-input'), words);
      expect(screen.getByTestId('community-challenge-progress-submit').props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(screen.getByTestId('community-challenge-progress-submit'));
    }
    expect(api.updateProgress).not.toHaveBeenCalled();
  });
  it('is read again when the page is back in front: a session logged on the challenge\'s page shows', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await screen.findByLabelText('7 of 12 sessions');
    answers(challenge({ my_participation: mine(8) }));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByLabelText('8 of 12 sessions')).toBeTruthy();
  });
  it('shares a read that is on its way: Community Home asks for the same list when the app is back, and that is one read', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await screen.findByLabelText('7 of 12 sessions');
    const [lists, shares] = [api.listChallenges.mock.calls.length, get.mock.calls.length];
    let answer = (_page: unknown): void => undefined;
    api.listChallenges.mockReturnValue(new Promise((done) => { answer = done; }) as never);
    await act(async () => {
      void client.refetchQueries({ queryKey: ['community', 'challenges'], type: 'active' }, { cancelRefetch: false });
      mockFocus?.();
    });
    await act(async () => answer({ challenges: [challenge({ my_participation: mine(8) })], next_cursor: null }));
    expect(await screen.findByLabelText('8 of 12 sessions')).toBeTruthy();
    expect([api.listChallenges.mock.calls.length, get.mock.calls.length]).toEqual([lists + 1, shares + 1]);
  });
});

describe('not joined', () => {
  it('has no number, says what is private, and joins once on a double tap', async () => {
    answers(challenge({ my_participation: null }));
    let done: (p: CommunityChallengeParticipation) => void = () => undefined;
    api.join.mockImplementation(() => new Promise((ok) => { done = ok; }));
    await openTab();
    const join = await screen.findByTestId('community-challenge-join');
    expect(screen.getByText('Join this challenge')).toBeTruthy();
    expect(screen.getByText('Join to log your sessions. Your progress stays private unless you share it.')).toBeTruthy();
    expect(screen.queryByTestId('challenge-piece-open')).toBeNull();
    expect(screen.queryByText(/of 12/)).toBeNull();
    const tap = () => join.props.onClick({ stopPropagation: () => undefined });
    await act(async () => { tap(); tap(); }); // two taps before the page is drawn again
    await waitFor(() => expect(api.join).toHaveBeenCalledWith('ch-1'));
    answers(challenge({ my_participation: mine(0) }));
    await act(async () => { done(mine(0)); });
    expect(await screen.findByLabelText('0 of 12 sessions')).toBeTruthy(); // joined: now the nought is known
    expect(screen.getByText('Log a session')).toBeTruthy();
    expect(api.join).toHaveBeenCalledTimes(1);
  });
  it('a join the server refused says so, and can be tapped again', async () => {
    answers(challenge({ my_participation: null }));
    api.join.mockRejectedValueOnce(new CommunityApiError('network', 0, 'no answer'));
    api.join.mockResolvedValueOnce(mine(0));
    await openTab();
    await fireEvent.press(await screen.findByTestId('community-challenge-join'));
    expect((await screen.findByTestId('community-challenge-problem')).props.accessibilityRole).toBe('alert');
    await fireEvent.press(screen.getByTestId('community-challenge-join'));
    await waitFor(() => expect(api.join).toHaveBeenCalledTimes(2));
  });
});

describe('the server says it has ended', () => {
  it('Join: one sentence on its own card, which says Finished and has no button; the next one stands under it, and alone once the page is opened again', async () => {
    const ended = challenge({ id: 'first', title: 'First', ends_at: '2026-10-20T04:00:00Z', my_participation: null });
    const next = challenge({ id: 'next', title: 'Next', ends_at: '2026-10-28T04:00:00Z', my_participation: null });
    answers(ended, next);
    api.join.mockImplementation(async () => {
      answers({ ...ended, status: 'completed', ends_at: '2026-10-17T15:59:00.123Z' }, next);
      throw refusal('community.challenge.ended');
    });
    await openTab();
    await fireEvent.press(await screen.findByTestId('community-challenge-join'));
    expect(await screen.findByText('Challenge · Finished')).toBeTruthy();
    expect(screen.getAllByText(/^(First|Next)$/).map((n) => n.props.children)).toEqual(['First', 'Next']);
    expect(screen.getByTestId('community-challenge-problem')).toHaveTextContent('This challenge has ended.');
    expect(screen.queryByTestId('community-challenge-join')).toBeNull();
    await act(async () => { mockFocus?.(); });
    await waitFor(() => expect(screen.queryByText('First')).toBeNull());
    expect(screen.getByText('Next')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-problem')).toBeNull();
  });
});

describe('which one, and what stands under it', () => {
  it('every one that runs, the joined one that ends first on top; what is over is behind "All challenges"', async () => {
    answers(
      challenge({ id: 'later', title: 'Later', ends_at: '2026-11-20T00:00:00Z', my_participation: mine(1) }),
      challenge({ id: 'open', title: 'Open', ends_at: '2026-10-20T00:00:00Z', my_participation: null }),
      challenge({ id: 'first', title: 'First', ends_at: '2026-10-28T00:00:00Z', my_participation: mine(3) }),
      challenge({ id: 'over', title: 'Over', ends_at: '2026-10-01T00:00:00Z', my_participation: mine(12) }),
    );
    await openTab();
    await card();
    expect(screen.getAllByText(/^(First|Open|Later|Over)$/).map((n) => n.props.children)).toEqual(['First', 'Open', 'Later']);
    expect(screen.queryByText('Over')).toBeNull();
    await fireEvent.press(screen.getByTestId('community-challenge-open-later'));
    expect(mockNavigate).toHaveBeenCalledWith('CommunityChallengeDetail', { challengeId: 'later' });
    await fireEvent.press(screen.getByTestId('community-challenges-all'));
    expect(mockNavigate).toHaveBeenCalledWith('CommunityChallenges');
  });
  it('one the coach starts beside the one that runs: it stands there with its own Join, which joins that one', async () => {
    const runs = challenge({ my_participation: mine(7) });
    const started = challenge({ id: 'new', title: 'Walk 20 miles', unit: 'miles', target_value: 20, ends_at: '2026-10-24T00:00:00Z', my_participation: null });
    answers(started, runs);
    api.join.mockImplementation(() => new Promise(() => undefined));
    await openTab();
    await card();
    expect([screen.getByLabelText('7 of 12 sessions'), screen.getByText('Walk 20 miles')]).toHaveLength(2);
    await fireEvent.press(screen.getByTestId('community-challenge-join-new'));
    await waitFor(() => expect(api.join).toHaveBeenCalledWith('new'));
  });
  it('one that has not started says when, and there is nothing to log yet', async () => {
    answers(challenge({ starts_at: '2026-11-01T04:00:00Z', ends_at: '2026-12-01T05:00:00Z', my_participation: mine(0) }));
    await openTab();
    expect(await screen.findByText('Challenge · Starts Nov 1')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-log')).toBeNull();
  });
  it('a phone west of the coach says the coach\'s first day: Oct 1, not Sep 30', async () => {
    const was = process.env.TZ;
    zone('Pacific/Honolulu');
    try {
      jest.setSystemTime(new Date('2026-09-28T16:00:00Z'));
      answers(challenge({ starts_at: '2026-10-01T07:00:00.000Z', ends_at: '2026-11-01T07:00:00.000Z', my_participation: mine(0) }));
      await openTab();
      expect(await screen.findByText('Challenge · Starts Oct 1')).toBeTruthy();
    } finally { zone(was); }
  });
  it('the last one that ran is finished, with its number and no button', async () => {
    answers(challenge({ ends_at: '2026-10-10T00:00:00Z', my_participation: mine(12) }));
    await openTab();
    expect(await screen.findByText('Challenge · Finished')).toBeTruthy();
    expect(screen.getByLabelText('12 of 12 sessions')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-log')).toBeNull();
  });
  it('Leaderboard says "Private" while the score is not shared, and nothing once it is', async () => {
    answers(challenge({ my_participation: mine(7) }));
    const first = await openTab();
    const row = await screen.findByTestId('community-challenges-leaderboard');
    await waitFor(() => expect(row.props.accessibilityLabel).toBe('Leaderboard, Private'));
    expect(get.mock.calls.map(([path]) => path)).toContain('/me/leaderboard');
    await fireEvent.press(row);
    expect(mockNavigate).toHaveBeenCalledWith('Leaderboard');
    await first.unmount();
    get.mockResolvedValue({ data: { entries: [], viewer: { is_opted_in: true } } });
    await openTab();
    expect((await screen.findByTestId('community-challenges-leaderboard')).props.accessibilityLabel).toBe('Leaderboard');
    expect(screen.queryByText('Private')).toBeNull();
  });
  it('large letters on a small phone: "Private" goes under "Leaderboard", no word breaks and no sign shrinks', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await screen.findByText('Private');
    const words = StyleSheet.flatten(screen.getByTestId('community-challenges-leaderboard-words').props.style);
    expect(words).toMatchObject({ flex: 1, flexDirection: 'row', flexWrap: 'wrap' });
    expect(StyleSheet.flatten(screen.getByText('Leaderboard').props.style)).toMatchObject({ flexGrow: 1 });
    expect(StyleSheet.flatten(screen.getByText('Leaderboard').props.style).flex).toBeUndefined(); // its own width counts
  });
  it('draws no lesson and no Classroom: they are v1.1', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await card();
    expect(screen.queryByText(/classroom|lesson/i)).toBeNull();
  });
});

describe('a server without the new keys', () => {
  it('asks the challenge itself, and says the same', async () => {
    mockCohorts.data = { cohorts: [{ id: 'co-1', name: 'Spring 8-week program' }] };
    answers(challenge());
    api.getChallenge.mockResolvedValue({ challenge: challenge(), participation: mine(7) });
    await openTab();
    expect(await screen.findByLabelText('7 of 12 sessions')).toBeTruthy();
    expect(screen.queryByText(/^Week /)).toBeNull(); // no days of the space, so no week, and its name in the large letters
    expect(StyleSheet.flatten(screen.getByText('Spring 8-week program').props.style).fontSize).toBe(36);
  });
  it('knows nothing when that fails too: no "0 of 12", no Join, the page still opens', async () => {
    answers(challenge());
    api.getChallenge.mockRejectedValue(new CommunityApiError('server', 500, 'down'));
    await openTab();
    await card();
    expect(screen.getByText('12 sessions in October')).toBeTruthy();
    expect(screen.queryByText(/of 12/)).toBeNull();
    expect(screen.queryByTestId('community-challenge-join')).toBeNull();
    expect(screen.queryByTestId('community-challenge-log')).toBeNull();
  });
  it('a new challenge in the list does not send the open page back to waiting: it keeps its place', async () => {
    answers(challenge());
    api.getChallenge.mockResolvedValue({ challenge: challenge(), participation: mine(7) });
    await openTab();
    await screen.findByLabelText('7 of 12 sessions');
    answers(challenge(), challenge({ id: 'ch-2', title: 'Steps in November' }));
    api.getChallenge.mockImplementation((id: string) => (id === 'ch-2' ? new Promise(() => undefined) : Promise.resolve({ challenge: challenge(), participation: mine(7) })) as never);
    await act(async () => { mockFocus?.(); });
    await waitFor(() => expect(api.getChallenge).toHaveBeenCalledWith('ch-2'));
    expect(screen.queryByTestId('community-challenges-asking')).toBeNull();
    expect(screen.getByLabelText('7 of 12 sessions')).toBeTruthy();
  });
  it('a challenge for everybody has no space: "Challenges"', async () => {
    answers(challenge({ cohort_id: null, my_participation: mine(7) }));
    await openTab();
    await card();
    expect(screen.getByRole('header', { name: 'Challenges' })).toBeTruthy();
  });
});

describe('waiting, nothing, no answer, no signal', () => {
  it('waits in still shapes', async () => {
    api.listChallenges.mockReturnValue(new Promise(() => undefined));
    await openTab();
    expect(screen.getByTestId('community-challenges-loading')).toBeTruthy();
    expect(screen.getByLabelText('Loading challenges')).toBeTruthy();
  });
  it('says when there is none yet, with the coach\'s first name', async () => {
    answers();
    await openTab();
    expect(await screen.findByText('No challenges yet')).toBeTruthy();
    expect(screen.getByText('When Sam starts a challenge, it shows here.')).toBeTruthy();
  });
  it('did not load: Try again reads it again', async () => {
    api.listChallenges.mockRejectedValueOnce(new CommunityApiError('server', 500, 'down'));
    await openTab();
    expect(await screen.findByText('Challenges did not load. Check your connection, then try again.')).toBeTruthy();
    answers(challenge({ my_participation: mine(7) }));
    await fireEvent.press(screen.getByTestId('community-challenges-retry'));
    expect(await screen.findByLabelText('7 of 12 sessions')).toBeTruthy();
  });
  it('without a signal keeps what was saved, and says from when it is', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await screen.findByLabelText('7 of 12 sessions');
    api.listChallenges.mockRejectedValue(new CommunityApiError('network', 0, 'no answer'));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByText(/^Offline\. Showing what was saved at \d{1,2}:\d\d [AP]M\.$/)).toBeTruthy();
    expect(screen.getByLabelText('7 of 12 sessions')).toBeTruthy();
  });
  it('a community that is closed to the client shows none of what was saved', async () => {
    answers(challenge({ my_participation: mine(7) }));
    await openTab();
    await screen.findByLabelText('7 of 12 sessions');
    api.listChallenges.mockRejectedValue(new CommunityApiError('forbidden', 403, 'closed'));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByTestId('community-challenges-error')).toBeTruthy();
    expect(screen.queryByText('12 sessions in October')).toBeNull();
  });
});
