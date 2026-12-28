/**
 * CLIENT-COMMUNITY-HOME-M. The owner, of today's page: "This doesnt look like slacks homepage NOR the coach's version"
 * (#DYN-E90), and of its head: "lets have Home, Activity, then Challenges as a third tab" (10-17). The client's Community
 * home as the goal picture draws it (client_1_home, client_2_activity, client_5_drawer): the coach's own name whole on
 * top, three tabs with Activity's number, the drawn rows, and a space list whose first row is Home.
 *
 * Drawn by the real client Community stack with every switch on; a case flips one. Only the HTTP edge (services/api),
 * the window, icons, the device store, the signed-in client, haptics, the terms gate and the stack's other pages
 * (labelled leaves; Challenges is the real one, the space's page keeps the real space list button) are stood in. Names, ids and counts are made up.
 */
import React from 'react';
import { AppState, BackHandler, StyleSheet } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), put: (...a: unknown[]) => mockPut(...a), patch: jest.fn(), delete: jest.fn() },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme(), LightTheme: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-safe-area-context', () => ({
  ...require('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => ({ top: 36, bottom: 24, left: 0, right: 0 }),
}));
jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const Icon = (p: Record<string, unknown>) => R.createElement('Icon', p);
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
jest.mock('../../../storage/mmkv', () => {
  const disk = new Map<string, string>();
  const store = {
    getString: (k: string) => disk.get(k), getStringAsync: async (k: string) => disk.get(k),
    set: async (k: string, v: string) => { disk.set(k, v); }, delete: async (k: string) => { disk.delete(k); },
    getAllKeys: async () => [...disk.keys()],
  };
  return { cacheStorage: store, prefsStorage: store };
});
let mockCoachId: string | null = 'coach-sam';
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'me-1', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: mockCoachId }),
}));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../components/community/space-chat/spaceChatOutbox', () => ({ startSpaceOutbox: jest.fn() }));
const mockPass = () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children });
jest.mock('../../../components/community/CommunityTermsGate', () => mockPass());
jest.mock('../../../components/coachless/JoinCoachState', () => ({ CoachOnlyGate: ({ children }: { children: React.ReactNode }) => children, COMMUNITY_LOCK_BODY: '', COMMUNITY_LOCK_TITLE: '' }));
jest.mock('../../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (C: unknown) => C }));
// Every other page of the stack is a labelled leaf (read from the navigator's own import lines).
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (/\/Community(Home|Challenges|ChallengeDetail)Screen$/.test(modulePath)) continue;
    const label = modulePath.split('/').pop() as string;
    jest.doMock(`../../../${modulePath}`, () => ({
      __esModule: true,
      default: () => {
        const R = require('react');
        const { SpaceListButton } = require('../../../components/community/SpaceDrawer');
        return R.createElement(R.Fragment, null, R.createElement(require('react-native').Text, null, label),
          label === 'CommunitySpaceChatScreen' ? R.createElement(SpaceListButton) : null);
      },
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CommunityNavigator = require('../../../navigation/CommunityNavigator').default;
const { communityChallengesApi } = require('../../../api/communityChallengesApi');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
const { queryClient: appClient } = require('../../../services/queryClient');
const { forestPop: fp, brand } = require('../../../theme/tokens');
const { lineWidth } = require('../../../ui/text/FitText');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const NAME = "Sam's Strength Club";
const SP = { ann: uuid(11), all: uuid(12), prog: uuid(13), food: uuid(14), mob: uuid(15), secP: uuid(20), secO: uuid(21) };
const space = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, workspace_id: WS, name, member_count: 12, is_default: false, my_role: 'client', kind: 'chat', visibility: 'clients', unread_count: 0, parent_id: null, ...extra,
});
/** The goal picture's Home, as the server lists it. */
const SPACES = () => [
  space(SP.ann, 'Announcements', { kind: 'announcement', unread_count: 1, sort_order: 0 }), space(SP.all, 'Everyone', { unread_count: 3, sort_order: 1 }),
  space(SP.secP, 'Spring 8-week program', { kind: 'section', sort_order: 2 }), space(SP.prog, 'Program chat', { parent_id: SP.secP, sort_order: 0 }),
  space(SP.secO, 'Open to all', { kind: 'section', sort_order: 3 }), space(SP.mob, 'Morning Mobility', { parent_id: SP.secO, visibility: 'public' }),
];
const CHALLENGE = {
  id: uuid(8), workspace_id: WS, cohort_id: SP.prog as string | null, created_by_user_id: uuid(2), title: '12 sessions in October', description: null, status: 'active', starts_at: null,
  ends_at: null as string | null, metric_key: 'workouts', target_value: 12, unit: 'sessions', leaderboard_enabled: true, created_at: '2026-12-20T09:00:00.000Z', updated_at: '2026-12-20T09:00:00.000Z', archived: false,
};
const did = (done: number, of: number | null) => ({ challenge_id: uuid(8), user_id: uuid(3), progress_value: done, target_value: of });
const activityRow = (n: number, name: string, kind: string, unread = true) => ({
  id: uuid(600 + n), kind, created_at: '2026-12-27T09:31:00.000Z', unread, space: { id: SP.all, name: 'Everyone' }, message: { excerpt: 'What did you add to the oats?' }, actor: { id: uuid(300 + n), name },
});

let spaces: unknown[];
let workspace: Record<string, unknown>;
let coach: unknown;
let challenges: unknown[];
let activity: { items: unknown[]; unread_count: number };
let sharing: unknown;
let me: Record<string, unknown>;
let failing: RegExp | null;
/** What the server itself says no to. */
let refused: RegExp | null;
const answer = async (url: string): Promise<{ data: unknown; headers?: Record<string, string> }> => {
  if (failing?.test(url)) throw new Error('offline');
  if (refused?.test(url)) throw Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 403, data: { code: 'community.membership.required' } } });
  if (url === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 4, dm_messages: 0, mentions: 0 },
    flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false }, ...me } };
  if (url.startsWith('/community/cohorts')) return { data: { feature_flag_state: 'enabled', cohorts: spaces, locked: [] } };
  if (url === `/community/workspaces/${WS}/challenges`) return { data: { challenges, next_cursor: null } };
  if (url === `/community/workspaces/${WS}`) return { data: workspace };
  if (url === '/community/me/activity') return { data: { filter: 'all', next_before: null, mentions: true, ...activity } };
  if (url === '/me/leaderboard') return { data: sharing };
  if (url === '/messages/unread-count') return { data: { total: 0 } };
  if (url === '/messages?limit=1') return { data: [], headers: {} };
  if (url === '/v1/clients/me/coach') return { data: { name: coach } };
  return { data: {} };
};

const ref = createNavigationContainerRef<ParamListBase>();
let client: QueryClient;
let open: { unmount: () => Promise<void> | void } | null = null;
/** The client's Community stack; `routes` stands for a page opened by a push. */
const mount = async (routes?: Array<{ name: string; params?: object }>) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={ref} initialState={routes ? { routes } : undefined}><CommunityNavigator /></NavigationContainer>
    </QueryClientProvider>,
  );
  open = view;
  if (!routes) await waitFor(() => expect(view.queryByTestId('community-home-list')).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return view;
};
type View = Awaited<ReturnType<typeof mount>>;
const stack = () => (ref.getRootState().routes as Array<{ name: string; params?: object }>).map(({ name, params }) => (params ? [name, params] : [name]));
const css = (view: View, id: string) => StyleSheet.flatten(view.getByTestId(id).props.style) as Record<string, number | string>;
const tabs = (view: View) => view.getAllByRole('tab').map((t) => t.props.accessibilityLabel);
const chosen = (view: View) => view.getAllByRole('tab').filter((t) => t.props.accessibilityState.selected).map((t) => t.props.accessibilityLabel);
const press = async (view: View, id: string) => { await act(async () => { fireEvent.press(view.getByTestId(id)); }); };
const rows = (view: View) => view.queryAllByTestId(/^space-(row|section)-/).map((n) => String(n.props.testID)).filter((k) => !k.endsWith('-badge'));

beforeEach(() => {
  jest.clearAllMocks();
  const { featureFlags } = jest.requireActual('../../../config/featureFlags');
  for (const [k, v] of Object.entries(featureFlags)) mockFlags[k] = typeof v === 'boolean' ? true : v;
  Object.assign(mockFlags, { learnHub: false, learnCourses: false }); // v1.1, off in the store build
  Object.assign(mockWindow, { width: 412, height: 915, fontScale: 1 });
  spaces = SPACES();
  workspace = { name: NAME };
  coach = 'Sam Rivera';
  challenges = [];
  activity = { items: [], unread_count: 0 };
  sharing = { entries: [], selfRank: null, viewer: { is_opted_in: false, rank: null, score: null } };
  me = {};
  failing = null;
  refused = null;
  mockCoachId = 'coach-sam';
  mockGet.mockImplementation((url: string) => answer(url));
  useBlockedUsersStore.setState({ blocked: [] });
  appClient.clear();
});
afterEach(async () => { await act(async () => { await open?.unmount(); }); open = null; client?.clear(); jest.restoreAllMocks(); });


jest.setTimeout(180_000);
const isoDay = (d: number) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d).toISOString(); };
const C = (over: Record<string, unknown> = {}) => ({ ...CHALLENGE, starts_at: isoDay(-10), ends_at: isoDay(15), ...over });
/** One server with the client's rows; `newer`: answers the header (backend#1468). */
let newer = true; let part: Record<string, Record<string, unknown> | null> = {}; let list: Array<Record<string, unknown>> = []; let lose: 'before' | 'after' | null = null;
const axios0 = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const row = (id: string, v: number, done: string | null = null) => ({ challenge_id: id, user_id: uuid(3), progress_value: v, target_value: 12, progress_fraction: v / 12, completed: !!done, completed_at: done, last_logged_at: null, leaderboard_opted_in: false });
const sent = (c: Record<string, unknown>, headers?: Record<string, string>) => (newer && headers?.['x-client-challenge-view'] === '2'
  ? { ...c, my_participation: part[c.id as string] ?? null, created_by: { first_name: 'Sam', is_coach: true }, space: { id: SP.prog, name: 'Program chat' }, something_new: 1 } : c);
const server = async (url: string, config?: { headers?: Record<string, string> }) => {
  if (failing?.test(url)) throw axios0();
  if (refused?.test(url)) throw Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 404, data: { code: 'community.workspace.not_found' } } });
  if (url === `/community/workspaces/${WS}/challenges`) return { data: { challenges: list.map((c) => sent(c, config?.headers)), next_cursor: null } };
  const m = /^\/community\/challenges\/([^/]+)$/.exec(url);
  if (m) { const c = list.find((x) => x.id === m[1])!; const s = sent(c, config?.headers) as Record<string, unknown>; delete s.my_participation; return { data: { challenge: newer ? { ...s, sharing_count: 4 } : s, participation: part[m[1]] ?? null } }; }
  if (/\/comments$/.test(url)) return { data: { comments: [], next_cursor: null } };
  return answer(url);
};
const words = (view: View) => { const out: string[] = []; const walk = (n: any): void => { if (n == null) return; if (typeof n === 'string') { out.push(n); return; } if (Array.isArray(n)) { n.forEach(walk); return; } walk(n.children); }; walk(view.toJSON()); return out.join(' | '); };
beforeEach(() => {
  newer = true; part = {}; list = [C()]; lose = null;
  mockGet.mockImplementation((url: string, config?: never) => server(url, config));
  mockPost.mockImplementation(async (url: string) => {
    if (lose === 'before') throw axios0();
    const id = url.split('/')[3]; part[id] = part[id] ?? row(id, 0);
    if (lose === 'after') throw axios0();
    return { data: { participation: part[id] } };
  });
  mockPut.mockImplementation(async (url: string, body: { progress_value: number }) => {
    if (lose === 'before') throw axios0();
    const id = url.split('/')[3]; const v = Math.max(Number(part[id]?.progress_value ?? 0), body.progress_value);
    part[id] = row(id, v, v >= 12 ? new Date().toISOString() : null);
    if (lose === 'after') throw axios0();
    return { data: { participation: part[id] } };
  });
});
const WAIT = { timeout: 30_000 };
describe.each([['newer', true], ['older', false]] as const)('a client\'s month on the %s server', (_n, on) => {
  beforeEach(() => { newer = on; });
  it('joins on the tab, logs, sees it on the list, logs on the challenge\'s page, and every page follows', async () => {
    const view = await mount();
    await waitFor(() => expect(tabs(view)).toContain('Challenges'), WAIT);
    await press(view, 'community-home-tab-challenges');
    await view.findByTestId('community-challenge-join', {}, WAIT);
    expect(view.getByText('Join to log your sessions. Your progress stays private unless you share it.')).toBeTruthy();
    expect(view.queryByText(/of 12/)).toBeNull();
    await press(view, 'community-challenge-join');
    expect(await view.findByLabelText('0 of 12 sessions', {}, WAIT)).toBeTruthy();
    await press(view, 'community-challenge-log');
    await act(async () => { fireEvent.changeText(view.getByTestId('community-challenge-progress-input'), '1'); });
    await press(view, 'community-challenge-progress-submit');
    expect(await view.findByLabelText('1 of 12 sessions', {}, WAIT)).toBeTruthy();
    await press(view, 'community-challenges-all');
    expect(await view.findByText(/^11 to go · ends /, {}, WAIT)).toBeTruthy();
    expect(view.queryByText('Open to join')).toBeNull();
    await press(view, `community-challenge-card-${CHALLENGE.id}`);
    expect(stack().pop()?.[0]).toBe('CommunityChallengeDetail');
    part[CHALLENGE.id] = row(CHALLENGE.id, 2); // logged on that page
    await act(async () => { ref.goBack(); });
    expect(await view.findByText(/^10 to go · ends /, {}, WAIT)).toBeTruthy();
    await act(async () => { ref.goBack(); });
    expect(await view.findByLabelText('2 of 12 sessions', {}, WAIT)).toBeTruthy();
    if (on) await waitFor(() => expect(view.queryByTestId('space-note-challenges', { includeHiddenElements: true })?.props.children).toBe('2 of 12'), WAIT);
    expect([mockPost.mock.calls.filter(([u]) => /join$/.test(u)).length, mockPut.mock.calls.length]).toEqual([1, 1]);
  });
  it('the answer to the join and to the log is lost: the page asks again and says what is true', async () => {
    const view = await mount();
    await waitFor(() => expect(tabs(view)).toContain('Challenges'), WAIT);
    await press(view, 'community-home-tab-challenges');
    await view.findByTestId('community-challenge-join', {}, WAIT);
    lose = 'after';
    await press(view, 'community-challenge-join');
    expect(await view.findByLabelText('0 of 12 sessions', {}, WAIT)).toBeTruthy();
    expect(view.queryByTestId('community-challenge-problem')).toBeNull();
    await press(view, 'community-challenge-log');
    await act(async () => { fireEvent.changeText(view.getByTestId('community-challenge-progress-input'), '1'); });
    await press(view, 'community-challenge-progress-submit');
    expect(await view.findByTestId('community-challenge-progress-error', {}, WAIT)).toBeTruthy();
    lose = null;
    await press(view, 'community-challenge-progress-submit');
    expect(await view.findByLabelText('1 of 12 sessions', {}, WAIT)).toBeTruthy();
    expect(part[CHALLENGE.id]?.progress_value).toBe(1);
  });
});
describe('the server goes back a step while the page stands (rolling release)', () => {
  it('the number stays, never a nought and never Join', async () => {
    part[CHALLENGE.id] = row(CHALLENGE.id, 7);
    const view = await mount();
    await waitFor(() => expect(tabs(view)).toContain('Challenges'), WAIT);
    await press(view, 'community-home-tab-challenges');
    await view.findByLabelText('7 of 12 sessions', {}, WAIT);
    newer = false;
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'challenges'] }); });
    await view.findByLabelText('7 of 12 sessions', {}, WAIT);
    expect(view.queryByTestId('community-challenge-join')).toBeNull();
  });
});
describe('the list is refused, then the signal goes', () => {
  it('PROBE what the page All challenges says', async () => {
    part[CHALLENGE.id] = row(CHALLENGE.id, 7);
    const view = await mount([{ name: 'CommunityTab' }, { name: 'CommunityChallenges' }]);
    await view.findByText(/^5 to go/, {}, WAIT);
    refused = /challenges$/;
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'challenges'] }); });
    await view.findByTestId('community-challenges-error', {}, WAIT);
    const said = words(view);
    refused = null; failing = /challenges/;
    await act(async () => { fireEvent.press(view.getByTestId('community-challenges-retry')); });
    await act(async () => { await new Promise((r) => setTimeout(r, 1500)); });
    console.log('REFUSED: ' + said.slice(-160) + '\nTHEN NO SIGNAL: ' + words(view).slice(-260));
  });
});
