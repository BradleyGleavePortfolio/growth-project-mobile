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
    useIsFocused: () => true,
    useFocusEffect: (cb: () => void) => useEffect(() => { mockFocus = cb; cb(); }, [cb]),
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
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


import { inGroups } from '../ChallengeRow';
import { amountWords, daysLeftWords, spanWords, toGoWords, weekWords } from '../ChallengeParts';
async function openList(c?: QueryClient) {
  client = c ?? new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><CommunityChallengesScreen /></QueryClientProvider>);
}
const texts = () => { const out: string[] = []; const walk = (n: any): void => { if (n == null) return; if (typeof n === 'string') { out.push(n); return; } if (Array.isArray(n)) { n.forEach(walk); return; } walk(n.children); }; walk(screen.toJSON()); return out.join(' | '); };
jest.setTimeout(180_000);
const flush = async () => { let was = ''; for (let i = 0; i < 40; i += 1) { await act(async () => { await new Promise((r) => setTimeout(r, 60)); }); const now = texts(); if (i > 4 && now === was && !screen.queryByLabelText('Loading challenges')) return; was = now; } };

describe('PROBE month walk', () => {
  it('coach in this zone: sends 0:00 first day to 0:00 after the last day', () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const from = '2026-10-01T07:00:00.000Z'; const to = '2026-11-01T07:00:00.000Z'; // a coach in Los Angeles
    const c = { status: 'active' as const, starts_at: from, ends_at: to };
    const rows = ['2026-09-30T19:00:00Z','2026-10-17T19:00:00Z','2026-10-31T19:00:00Z','2026-11-01T06:59:00Z','2026-11-01T07:00:00Z'].map((t) => `${t}: ${spanWords(c, Date.parse(t))} / ${daysLeftWords(to, Date.parse(t))}`);
    console.log(zone + '\n' + rows.join('\n') + '\nweek ' + weekWords('2026-10-05T07:00:00Z', '2026-11-30T08:00:00Z', Date.parse('2026-10-17T19:00:00Z')));
  });
  it('rounding', () => {
    console.log([[99.96, 100, 'km'], [99.94, 100, 'km'], [41.25, 100, 'km'], [0.04, 5, 'km'], [14, 12, 'sessions'], [0, 1, 'sessions']].map(([v, t, unit]) => `${v}: ${amountWords(v as number, { target_value: t as number, unit: unit as string })} / ${toGoWords(v as number, { target_value: t as number, unit: unit as string })}`).join('\n'));
  });
});
describe('PROBE refused then no signal', () => {
  for (const [name, open] of [['tab', openTab], ['list', () => openList()]] as const) {
    it(name, async () => {
      answers(challenge({ my_participation: mine(7) }));
      await open(); await flush();
      api.listChallenges.mockRejectedValue(new CommunityApiError('unknown', 404, 'gone'));
      await act(async () => { mockFocus?.(); }); await flush();
      const a = texts();
      api.listChallenges.mockRejectedValue(new CommunityApiError('network', 0, 'no answer'));
      await act(async () => { mockFocus?.(); });
      if (screen.queryByTestId('community-challenges-retry')) await fireEvent.press(screen.getByTestId('community-challenges-retry'));
      await flush();
      console.log(name, '\nREFUSED:', a, '\nTHEN NO SIGNAL:', texts());
    });
  }
});
describe('PROBE edge states', () => {
  const show = async (label: string, open: () => Promise<unknown>, ...cs: CommunityChallenge[]) => { answers(...cs); await open(); await flush(); console.log(label + ' => ' + texts()); };
  it('tab: no goal, no end', () => show('no goal no end', openTab, challenge({ target_value: null, ends_at: null, starts_at: null, unit: null, my_participation: mine(3, null) })));
  it('list: no goal, no end', () => show('no goal no end', openList, challenge({ target_value: null, ends_at: null, starts_at: null, unit: null, my_participation: mine(3, null) })));
  it('list: open, nothing set', () => show('open nothing', openList, challenge({ target_value: null, ends_at: null, starts_at: null, unit: null, my_participation: null })));
  it('list: over, null all', () => show('coach ended', openList, challenge({ status: 'completed', target_value: null, ends_at: null, starts_at: null, unit: null, my_participation: null })));
  it('tab: joined soon beside a running one not joined', () => show('soon+running', openTab, challenge({ id: 'a', title: 'Joined soon', starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-11-30T00:00:00Z', my_participation: mine(0) }), challenge({ id: 'b', title: 'Not joined running', my_participation: null })));
  it('tab: goal reached early', () => show('reached', openTab, challenge({ my_participation: mine(12, 12, { completed: true, completed_at: '2026-10-16T10:00:00Z' }) })));
  it('tab: over and never joined', () => show('over', openTab, challenge({ status: 'completed', my_participation: null })));
  it('tab: older server, 6 running, the sixth joined', async () => {
    const cs = [1,2,3,4,5,6].map((n) => challenge({ id: `c${n}`, title: `C${n}`, ends_at: `2026-10-2${n}T00:00:00Z` }));
    api.getChallenge.mockImplementation(async (id: string) => ({ challenge: cs.find((c) => c.id === id)!, participation: id === 'c6' ? mine(7) : null }) as never);
    await show('six', openTab, ...cs);
  });
  it('list: 404 on join (taken out of the space)', async () => {
    answers(challenge({ my_participation: null })); 
    const ax = Object.assign(new Error('x'), { isAxiosError: true, response: { status: 404, data: { code: 'community.challenge.not_found' } } });
    api.join.mockRejectedValue(new CommunityApiError('unknown', 404, 'x', ax));
    await openTab(); await flush();
    answers();
    await fireEvent.press(screen.getByTestId('community-challenge-join')); await flush();
    console.log('taken out => ' + texts());
  });
  it('list: 404 on join, another still there', async () => {
    answers(challenge({ my_participation: null }), challenge({ id: 'z', title: 'Other', my_participation: null }));
    const ax = Object.assign(new Error('x'), { isAxiosError: true, response: { status: 404, data: { code: 'community.challenge.not_found' } } });
    api.join.mockRejectedValue(new CommunityApiError('unknown', 404, 'x', ax));
    await openTab(); await flush();
    answers(challenge({ id: 'z', title: 'Other', my_participation: null }));
    await fireEvent.press(screen.getByTestId('community-challenge-join')); await flush();
    console.log('taken out, other left => ' + texts());
  });
  it('order of groups with no end and no start', () => {
    const rows = [challenge({ id: 'noend', ends_at: null }), challenge({ id: 'ends' }), challenge({ id: 'soon', starts_at: '2026-11-01T00:00:00Z', ends_at: null }), challenge({ id: 'soon2', starts_at: '2026-10-25T00:00:00Z', ends_at: null })].map((c) => ({ challenge: c, mine: null }));
    console.log(inGroups(rows, Date.now()).map((c) => c.challenge.id).join(' '));
  });
});
