/** LS-CHALLENGES-TAB-M-1, round 1: attacks on the tab and the page "All challenges". */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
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
    useIsFocused: () => true,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../../screens/community/communityBack', () => ({ communityBack: jest.fn() }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: true } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ closed: false, known: true }) }));
jest.mock('../../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ data: { workspace_id: 'ws-1' }, isLoading: false, isError: false, error: null, refetch: jest.fn() }),
  useCommunityCohorts: () => ({ data: { cohorts: [] }, isLoading: false }),
  useMyCoachName: () => ({ name: 'Sam Rivera', settled: true }),
}));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { entries: [], viewer: { is_opted_in: false } } })) } }));
jest.mock('../../../../api/communityChallengesApi', () => ({
  communityChallengesApi: { listChallenges: jest.fn(), getChallenge: jest.fn(), join: jest.fn(), updateProgress: jest.fn() },
  CHALLENGES_PAGE_LIMIT: 20,
}));

import { CommunityApiError } from '../../../../api/communityApi';
import { communityChallengesApi, type CommunityChallenge, type CommunityChallengeParticipation } from '../../../../api/communityChallengesApi';
import CommunityChallengesScreen from '../../../../screens/community/CommunityChallengesScreen';

const api = jest.mocked(communityChallengesApi);
const mine = (challenge_id: string, progress_value: number, target_value = 12): CommunityChallengeParticipation => ({
  challenge_id, user_id: 'me-1', progress_value, target_value, progress_fraction: null, completed: false, completed_at: null, last_logged_at: null, leaderboard_opted_in: false,
});
const PROGRAM = { id: 'co-1', name: 'Spring 8-week program' };
const ch = (id: string, title: string, over: Partial<CommunityChallenge> = {}): CommunityChallenge => ({
  id, workspace_id: 'ws-1', cohort_id: 'co-1', created_by_user_id: 'coach-1', title, description: null, status: 'active', starts_at: '2026-10-01T12:00:00Z', ends_at: '2026-10-31T22:00:00Z',
  metric_key: null, target_value: 12, unit: 'sessions', leaderboard_enabled: true, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', archived: false, space: PROGRAM,
  my_participation: null, ...over,
});
const answers = (...challenges: CommunityChallenge[]) => api.listChallenges.mockResolvedValue({ challenges, next_cursor: null });
const axios = (status: number, data?: object) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data, headers: {} } });
const refusal = (status: number, code?: string) => new CommunityApiError(status === 403 ? 'forbidden' : 'unknown', status, 'no', axios(status, code ? { error: 'not_found', code } : undefined));
const offline = () => new CommunityApiError('network', 0, 'no answer', Object.assign(new Error('x'), { isAxiosError: true }));
const open = async (embedded: boolean) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={client}><CommunityChallengesScreen embedded={embedded} /></QueryClientProvider>);
  return client;
};
beforeEach(() => { jest.setSystemTime(new Date('2026-10-17T16:00:00Z')); Object.values(api).forEach((fn) => (fn as jest.Mock).mockReset()); });

describe('the tab', () => {
  it('A1 the coach took the challenge away while its Join was tapped: the next challenge does not carry the words of the first', async () => {
    answers(ch('a', 'October steps', { ends_at: '2026-10-25T22:00:00Z' }), ch('b', 'Winter base'));
    await open(true);
    expect(await screen.findByText('October steps')).toBeTruthy();
    api.join.mockImplementation(async () => { answers(ch('b', 'Winter base')); throw refusal(404, 'community.challenge.not_found'); });
    await fireEvent.press(screen.getByTestId('community-challenge-join'));
    expect(await screen.findByText('Winter base')).toBeTruthy();
    expect(screen.queryByText('October steps')).toBeNull();
    const said = screen.queryByTestId('community-challenge-problem');
    expect(said ? said.props.children : null).toBeNull();
  });
  it('A2 closed to the client, then no signal: nothing of what was saved comes back', async () => {
    answers(ch('a', 'October steps', { my_participation: mine('a', 7) }));
    await open(true);
    await screen.findByLabelText('7 of 12 sessions');
    api.listChallenges.mockRejectedValue(refusal(404));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByTestId('community-challenges-error')).toBeTruthy();
    api.listChallenges.mockRejectedValue(offline());
    await fireEvent.press(screen.getByTestId('community-challenges-retry'));
    await waitFor(() => expect(api.listChallenges).toHaveBeenCalledTimes(3));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 100)); });
    expect(screen.queryByText('October steps')).toBeNull();
  });
  it('A3 the answer of a join is lost but it went through: the number shows, no words of failure, and one join', async () => {
    answers(ch('a', 'October steps'));
    await open(true);
    api.join.mockImplementation(async () => { answers(ch('a', 'October steps', { my_participation: mine('a', 0) })); throw offline(); });
    await fireEvent.press(await screen.findByTestId('community-challenge-join'));
    expect(await screen.findByLabelText('0 of 12 sessions')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-problem')).toBeNull();
    expect(api.join).toHaveBeenCalledTimes(1);
  });
  it('A4 the answer of a log is lost but it went through: the box says so, the page has the number, sending again keeps it', async () => {
    answers(ch('a', 'October steps', { my_participation: mine('a', 7) }));
    await open(true);
    api.updateProgress.mockImplementationOnce(async () => { answers(ch('a', 'October steps', { my_participation: mine('a', 8) })); throw offline(); });
    api.updateProgress.mockImplementation(async () => mine('a', 8));
    await fireEvent.press(await screen.findByTestId('community-challenge-log'));
    await fireEvent.changeText(screen.getByTestId('community-challenge-progress-input'), '8');
    await fireEvent.press(screen.getByTestId('community-challenge-progress-submit'));
    expect(await screen.findByTestId('community-challenge-progress-error')).toBeTruthy();
    expect(screen.getByTestId('community-challenge-progress-input').props.value).toBe('8');
    expect(await screen.findByLabelText('8 of 12 sessions', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('community-challenge-progress-submit'));
    await waitFor(() => expect(api.updateProgress).toHaveBeenCalledTimes(2));
    expect(api.updateProgress).toHaveBeenLastCalledWith('a', 8);
  });
  it('A5 the offline words go when a fresh answer came', async () => {
    answers(ch('a', 'October steps', { my_participation: mine('a', 7) }));
    await open(true);
    await screen.findByLabelText('7 of 12 sessions');
    api.listChallenges.mockRejectedValue(offline());
    await act(async () => { mockFocus?.(); });
    await screen.findByText(/^Offline\./);
    answers(ch('a', 'October steps', { my_participation: mine('a', 9) }));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByLabelText('9 of 12 sessions')).toBeTruthy();
    expect(screen.queryByText(/Showing what was saved/)).toBeNull();
  });
  it('A6 offline, then a pull that is on its way: the saved line keeps the clock of the last good read', async () => {
    answers(ch('a', 'October steps', { my_participation: mine('a', 7) }));
    await open(true);
    await screen.findByLabelText('7 of 12 sessions');
    const read = Date.now();
    api.listChallenges.mockImplementation(async () => { throw offline(); });
    jest.setSystemTime(new Date(read + 3 * 3_600_000));
    await act(async () => { mockFocus?.(); });
    const line = await screen.findByText(/^Offline\./);
    const at = new Date(read).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ');
    expect(line.props.children).toBe(`Offline. Showing what was saved at ${at}.`);
    jest.setSystemTime(new Date(read + 27 * 3_600_000));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByText(`Offline. Showing what was saved on October 17 at ${at}.`)).toBeTruthy();
  });
  it('A7 a server that answers a join while the older list is still on its way: the place stays', async () => {
    answers(ch('a', 'October steps'));
    await open(true);
    await screen.findByTestId('community-challenge-join');
    let late: (v: unknown) => void = () => undefined;
    api.listChallenges.mockReturnValueOnce(new Promise((ok) => { late = ok; }) as never);
    await act(async () => { mockFocus?.(); });
    api.join.mockImplementation(async () => { answers(ch('a', 'October steps', { my_participation: mine('a', 0) })); return mine('a', 0); });
    await fireEvent.press(screen.getByTestId('community-challenge-join'));
    expect(await screen.findByLabelText('0 of 12 sessions')).toBeTruthy();
    await act(async () => late({ challenges: [ch('a', 'October steps')], next_cursor: null }));
    expect(screen.getByLabelText('0 of 12 sessions')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-join')).toBeNull();
  });
  it('A8 a space whose name the server could not find leaves no empty head', async () => {
    answers(ch('a', 'October steps', { my_participation: mine('a', 7), space: { id: 'co-1', name: '' } }));
    await open(true);
    await screen.findByLabelText('7 of 12 sessions');
    expect(screen.getAllByRole('header').map((h) => h.props.children)).toEqual(['Challenges']);
  });
});

describe('All challenges', () => {
  it('B1 closed to the client: the bar names no space of it either', async () => {
    answers(ch('a', 'October steps', { my_participation: mine('a', 7) }));
    await open(false);
    await screen.findByText('Spring 8-week program');
    api.listChallenges.mockRejectedValue(refusal(404));
    await act(async () => { mockFocus?.(); });
    expect(await screen.findByTestId('community-challenges-error')).toBeTruthy();
    expect(screen.queryByText('October steps')).toBeNull();
    expect(screen.queryByText('Spring 8-week program')).toBeNull();
  });
  it('B2 one that is over and has no first day does not read "Ends"', async () => {
    answers(ch('a', 'October steps', { starts_at: null, ends_at: '2026-10-10T22:00:00Z' }));
    await open(false);
    expect(await screen.findByText('Finished')).toBeTruthy();
    expect(screen.queryByText(/^Ends /)).toBeNull();
  });
  it('B3 a lost answer of a join that went through: the card is in, one join, no words of failure', async () => {
    answers(ch('a', 'October steps'));
    await open(false);
    api.join.mockImplementation(async () => { answers(ch('a', 'October steps', { my_participation: mine('a', 0) })); throw offline(); });
    await fireEvent.press(await screen.findByTestId('community-challenge-join-a'));
    expect(await screen.findByText('You are in')).toBeTruthy();
    expect(screen.queryByTestId('community-challenge-problem')).toBeNull();
  });
  it('B4 the second Join while the first is on its way sends nothing, and works after it', async () => {
    answers(ch('a', 'October steps'), ch('b', 'Winter base'));
    await open(false);
    let done: (p: CommunityChallengeParticipation) => void = () => undefined;
    api.join.mockImplementationOnce(() => new Promise((ok) => { done = ok; }));
    await fireEvent.press(await screen.findByTestId('community-challenge-join-a'));
    await fireEvent.press(screen.getByTestId('community-challenge-join-b'));
    expect(api.join).toHaveBeenCalledTimes(1);
    answers(ch('a', 'October steps', { my_participation: mine('a', 0) }), ch('b', 'Winter base'));
    await act(async () => done(mine('a', 0)));
    api.join.mockResolvedValueOnce(mine('b', 0));
    await fireEvent.press(await screen.findByTestId('community-challenge-join-b'));
    await waitFor(() => expect(api.join).toHaveBeenLastCalledWith('b'));
  });
  it('B5 the challenge was taken away while its Join was tapped: somebody says why', async () => {
    answers(ch('a', 'October steps'), ch('b', 'Winter base'));
    await open(false);
    api.join.mockImplementation(async () => { answers(ch('b', 'Winter base')); throw refusal(404, 'community.challenge.not_found'); });
    await fireEvent.press(await screen.findByTestId('community-challenge-join-a'));
    await waitFor(() => expect(screen.queryByText('October steps')).toBeNull());
    expect(within(screen.getByTestId('community-challenge-listitem-b')).queryByTestId('community-challenge-problem')).toBeNull();
    expect(screen.queryByTestId('community-challenge-problem')).toBeTruthy();
  });
});
