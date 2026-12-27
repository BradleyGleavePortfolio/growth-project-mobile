/**
 * LO-CLIENT-COMMUNITY-HOME-M-1: the client's Community home while it stands open. "I open Community [...] and see at a
 * glance what is new": the number beside Activity rises with the spaces' own numbers, and Activity shows what is new each
 * time it is opened. Edges stood in as in ClientCommunityHome.test.tsx. Names, ids and counts are made up.
 */
import React from 'react';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { AppState } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(async () => ({ data: {} })), put: jest.fn(async () => ({ data: {} })), patch: jest.fn(), delete: jest.fn() },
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
    if (modulePath.endsWith('/CommunityHomeScreen')) continue;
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
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
const { queryClient: appClient } = require('../../../services/queryClient');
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
let hold: Promise<void> | null = null;
const answer = async (url: string): Promise<{ data: unknown; headers?: Record<string, string> }> => {
  if (failing?.test(url)) throw new Error('offline');
  if (hold && url === '/community/me/activity') await hold;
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
const tabs = (view: View) => view.getAllByRole('tab').map((t) => t.props.accessibilityLabel);
const press = async (view: View, id: string) => { await act(async () => { fireEvent.press(view.getByTestId(id)); }); };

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
  mockCoachId = 'coach-sam';
  mockGet.mockImplementation((url: string) => answer(url));
  useBlockedUsersStore.setState({ blocked: [] });
  appClient.clear();
});
afterEach(async () => { await act(async () => { await open?.unmount(); }); open = null; client?.clear(); jest.restoreAllMocks(); });

/** What a live ping or the 60 s read does: only community/me is read again (useCommunityBadge). */
const ping = async () => { await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'me'] }); await new Promise((r) => setTimeout(r, 0)); }); };
/** Time goes by: every answer kept so far is ten minutes old. */
const later = async () => { await act(async () => { for (const q of client.getQueryCache().getAll()) if (q.state.data !== undefined) q.setState({ dataUpdatedAt: Date.now() - 600_000 }); }); };
const newMention = () => {
  me = { unread: { cohort_messages: 5, dm_messages: 0, mentions: 1 } };
  spaces = SPACES().map((c) => ((c as { id: string }).id === SP.all ? { ...(c as object), unread_count: 4 } : c));
  activity = { items: [activityRow(2, 'Maya', 'mention'), activityRow(1, 'Riley', 'mention')], unread_count: 4 };
};


const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const count = () => mockGet.mock.calls.filter(([u]) => u === '/community/me/activity').length;
const wheel = (view: View) => view.getByTestId('coach-activity-list').props.refreshControl?.props?.refreshing;
describe('LO round 2, client', () => {
  beforeEach(() => { hold = null; activity = { items: [activityRow(1, 'Riley', 'mention')], unread_count: 3 }; });
  it('W1 a new message while Activity is open: the pull wheel at the top does not turn by itself', async () => {
    const view = await mount();
    await press(view, 'community-home-tab-activity');
    expect(await view.findByLabelText(/^Riley mentioned you/)).toBeTruthy();
    expect(wheel(view)).toBe(false);
    let go = () => {}; hold = new Promise((r) => { go = r; });
    newMention(); await ping(); await settle();
    const during = wheel(view);
    await act(async () => { go(); hold = null; }); await settle();
    expect(view.queryByLabelText(/^Maya mentioned you/)).toBeTruthy();
    expect(during).toBe(false);
  });
  it('W2 Activity opened again ten minutes later: the wheel does not turn by itself', async () => {
    const view = await mount();
    await press(view, 'community-home-tab-activity');
    await press(view, 'community-home-tab-home');
    await later();
    let go = () => {}; hold = new Promise((r) => { go = r; });
    await press(view, 'community-home-tab-activity'); await settle();
    const during = wheel(view);
    await act(async () => { go(); hold = null; }); await settle();
    expect(during).toBe(false);
  });
  it('T1 taken out: community/me answers with no community; the spaces and tabs go', async () => {
    challenges = [];
    const view = await mount();
    me = { workspace_id: null, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } }; spaces = [];
    await ping(); await settle();
    expect(view.queryByLabelText(/^Everyone/)).toBeNull();
  });
  it('R1 three failed minutes in a row, then a good one: nothing flickers, one read when the number moved meanwhile', async () => {
    const view = await mount();
    await waitFor(() => expect(tabs(view)[1]).toBe('Activity, 3 new'));
    await press(view, 'community-home-tab-activity');
    const n = count(); failing = /./;
    for (let i = 0; i < 3; i += 1) { await ping(); await settle(); expect(view.queryByTestId('community-home-error')).toBeNull(); expect(tabs(view)[1]).toBe('Activity, 3 new'); }
    expect(count()).toBe(n);
    failing = null; newMention(); await ping(); await settle();
    await waitFor(() => expect(tabs(view)[1]).toBe('Activity, 4 new'));
    expect(count()).toBe(n + 1);
    expect(view.queryByLabelText(/^Maya mentioned you/)).toBeTruthy();
  });
  it('R2 the number moved while the read of Activity itself failed: the next return of the app heals it', async () => {
    let say: Array<(x: string) => void> = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, f: (x: string) => void) => { say.push(f); return { remove: () => { say = say.filter((l) => l !== f); } }; }) as never);
    const view = await mount();
    await waitFor(() => expect(tabs(view)[1]).toBe('Activity, 3 new'));
    failing = /activity/; newMention(); await ping(); await settle();
    expect(tabs(view)[1]).toBe('Activity, 3 new');
    failing = null;
    await act(async () => { for (const x of ['background', 'active']) [...say].forEach((f) => f(x)); }); await settle();
    await waitFor(() => expect(tabs(view)[1]).toBe('Activity, 4 new'));
  });
});
