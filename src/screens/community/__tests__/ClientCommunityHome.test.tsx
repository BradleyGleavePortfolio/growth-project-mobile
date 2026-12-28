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
    if (/\/Community(Home|Challenges)Screen$/.test(modulePath)) continue;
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

describe('"Home, Activity, then Challenges as a third tab" (owner, 10-17)', () => {
  it('without a challenge Home and Activity stand, Home first; one challenge brings the third tab, last', async () => {
    const view = await mount();
    expect(tabs(view)).toEqual(['Home', 'Activity']);
    expect(chosen(view)).toEqual(['Home']);
    await act(async () => { await open?.unmount(); });
    challenges = [CHALLENGE];
    const three = await mount();
    await waitFor(() => expect(tabs(three)).toEqual(['Home', 'Activity', 'Challenges']));
    await press(three, 'community-home-tab-challenges');
    expect(await three.findByTestId('community-challenges-tab')).toBeTruthy();
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
  });

  it('three new: the tab says so and shows the number, also while Activity is chosen; a tap opens that space at that message in the client\'s stack, and Back finds Activity', async () => {
    activity = { items: [activityRow(1, 'Riley', 'mention'), activityRow(2, 'Maya', 'reply')], unread_count: 3 };
    const view = await mount();
    await waitFor(() => expect(tabs(view)).toEqual(['Home', 'Activity, 3 new']));
    await press(view, 'community-home-tab-activity');
    expect(chosen(view)).toEqual(['Activity, 3 new']);
    expect(within(view.getByTestId('community-home-tab-activity-count')).getByText('3')).toBeTruthy();
    fireEvent.press(await view.findByLabelText(/^Riley mentioned you in Everyone/));
    await waitFor(() => expect(stack()).toEqual([['CommunityTab'], ['CommunitySpaceChat', { cohortId: SP.all, messageId: uuid(601) }]]));
    await act(async () => { ref.goBack(); });
    expect(chosen(view)).toEqual(['Activity, 3 new']);
  });

  it('the page once seen stays: Activity is not drawn again, and is hidden from a reader while Home stands', async () => {
    activity = { items: [activityRow(1, 'Riley', 'mention')], unread_count: 1 };
    const view = await mount();
    expect(view.queryByTestId('coach-activity-list', { includeHiddenElements: true })).toBeNull(); // not before it is asked for
    await press(view, 'community-home-tab-activity');
    const list = await view.findByTestId('coach-activity-list');
    expect(view.queryByTestId('community-home-list')).toBeNull();
    await press(view, 'community-home-tab-home');
    expect(view.getByTestId('community-home-list')).toBeTruthy();
    expect(view.queryByTestId('coach-activity-list')).toBeNull();
    expect(view.getByTestId('coach-activity-list', { includeHiddenElements: true })).toBe(list);
  });

  it('nothing new: one line; a person I blocked leaves it empty too', async () => {
    const view = await mount();
    await press(view, 'community-home-tab-activity');
    expect(await view.findByText('Nothing new')).toBeTruthy();
    activity = { items: [activityRow(1, 'Riley', 'mention')], unread_count: 1 };
    await act(async () => { await client.refetchQueries({ queryKey: ['community', 'activity'] }); });
    expect(await view.findByLabelText(/^Riley mentioned you/)).toBeTruthy();
    expect(view.queryByText('Nothing new')).toBeNull();
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: uuid(301), displayName: 'Riley', role: 'student', blockedAt: '2026-12-27T09:00:00Z' }] }); });
    expect(view.getByText('Nothing new')).toBeTruthy();
    expect(tabs(view)[1]).toBe('Activity');
  });

  it('Android Back on Activity goes to Home, on Home it is left to the phone; the next start opens Home', async () => {
    const taps: Array<() => boolean | null | undefined> = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h) => { taps.push(h); return { remove: () => { taps.splice(taps.indexOf(h), 1); } }; });
    const back = async () => { let used = false; await act(async () => { used = [...taps].reverse().some((h) => h()); }); return used; };
    const view = await mount();
    expect(await back()).toBe(false);
    await press(view, 'community-home-tab-activity');
    expect(await back()).toBe(true);
    expect(chosen(view)).toEqual(['Home']);
    expect(await back()).toBe(false);
    await press(view, 'community-home-tab-activity');
    await act(async () => { await open?.unmount(); });
    expect(chosen(await mount())).toEqual(['Home']);
  });

  it.each([[412, 1], [440, 1], [393, 1.3], [360, 1.3]])('%i wide at %d text, 99 or more new: no word is cut and the tabs fill the track', async (width, fontScale) => {
    Object.assign(mockWindow, { width, fontScale });
    challenges = [CHALLENGE];
    activity = { items: [activityRow(1, 'Riley', 'mention')], unread_count: 99 };
    const view = await mount();
    await waitFor(() => expect(tabs(view)).toEqual(['Home', 'Activity, 99 or more new', 'Challenges']));
    const inner = width - 2 * 20 - 2 * 4;
    const label = { fontFamily: 'Inter_600SemiBold', fontSize: 14 * fontScale };
    const badge = 6 + 2 * 6 + lineWidth([['99+', { fontFamily: 'Inter_600SemiBold', fontSize: 13 * Math.min(fontScale, 1.15) }]]);
    const widths = (['home', 'activity', 'challenges'] as const).map((t) => css(view, `community-home-tab-${t}`).width as number);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(inner, 3);
    ['Home', 'Activity', 'Challenges'].forEach((word, i) => expect(widths[i]).toBeGreaterThanOrEqual(lineWidth([[word, label]]) + (i === 1 ? badge : 0)));
    if (width >= 412) for (const w of widths) expect(w).toBeCloseTo(inner / 3, 3); // equal while all fit
    await press(view, 'community-home-tab-activity');
    const pill = css(view, 'community-home-tabs-pill');
    expect(pill.width).toBeCloseTo(widths[1], 3);
  });
});

describe('the name on top: the coach\'s own, and whole', () => {
  it.each([412, 393, 360].flatMap((w) => [[w, 1], [w, 1.3]] as const))('%i wide at %d text: "Sam\'s Strength Club" on one line, never under 22', async (width, fontScale) => {
    Object.assign(mockWindow, { width, fontScale });
    const view = await mount();
    const name = view.getByTestId('community-home-name');
    const style = css(view, 'community-home-name');
    const size = (style.fontSize as number) * Math.min(fontScale, name.props.maxFontSizeMultiplier as number);
    expect(size).toBeGreaterThanOrEqual(22);
    expect(size).toBeLessThanOrEqual(28 * fontScale);
    expect(style.fontFamily).toBe('CormorantGaramond_400Regular');
    expect(lineWidth([[NAME, { fontFamily: 'CormorantGaramond_400Regular', fontSize: size }]])).toBeLessThanOrEqual(width - 2 * 20 - 2 * 44 - 2 * 12);
    expect(name.props.accessibilityRole).toBe('header');
  });

  it('a name of 60 letters stands whole at 22, on more lines, with no dots', async () => {
    workspace = { name: 'The Saturday Morning Strength and Mobility Club of Riverside' };
    const view = await mount();
    expect(view.getByText(workspace.name as string).props.numberOfLines).toBeUndefined();
    expect(css(view, 'community-home-name').fontSize).toBe(22);
  });

  it.each<[string, Record<string, unknown>, unknown, string]>([
    ['the server says the name is still the one from set-up', { name: 'Community', named: false, coach: { first_name: 'Sam' } }, 'Sam Rivera', "Sam's community"],
    ['an older server: the set-up name itself', { name: 'Community' }, 'Sam Rivera', "Sam's community"],
    ['a coach who chose this very word', { name: 'Community', named: true }, 'Sam Rivera', 'Community'],
    ['no name chosen and no coach\'s name', { name: 'Community', named: false, coach: { first_name: null } }, null, 'Community'],
    ['a name from set-up of another shape', { name: 'My group', named: false }, 'Sam Rivera', "Sam's community"],
    // growth-project-backend#1460: once the server says who the coach is, that is the whole answer.
    ['the server says the coach has no name saved, whatever the older read says', { name: 'Community', named: false, coach: { first_name: null } }, 'Sam Rivera', 'Community'],
    ['the server names no coach at all (a block, either way)', { name: 'Community', named: false, coach: null }, 'Sam Rivera', 'Community'],
    ['an address in place of a first name', { name: 'Community', named: false, coach: { first_name: 'sam.rivera@example.com' } }, 'Sam Rivera', 'Community'],
    ['anything with an @ in it', { name: 'Community', named: false, coach: { first_name: 'sam@gym' } }, null, 'Community'],
    ['the server\'s own word for no name', { name: 'Community', named: false, coach: { first_name: 'Member' } }, null, 'Community'],
    ['an older server with an address saved as the coach\'s name', { name: 'Community' }, 'sam@gym', 'Community'],
  ])('%s', async (_case, given, name, drawn) => {
    workspace = given;
    coach = name;
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('community-home-name').props.children).toBe(drawn));
    expect(view.getAllByText(drawn.charAt(0), { includeHiddenElements: true }).length).toBeGreaterThan(0); // the tile's letter
  });

  it('no name chosen: "Community" never shows first and then goes, and a coach I blocked is not named', async () => {
    workspace = { name: 'Community', named: false };
    let tell: (v: unknown) => void = () => undefined;
    mockGet.mockImplementation((url: string) => (url === '/v1/clients/me/coach' ? new Promise((r) => { tell = r; }) : answer(url)));
    const view = await mount();
    expect(view.queryByTestId('community-home-name')).toBeNull();
    expect(view.queryByText('Community')).toBeNull();
    await act(async () => { tell({ data: { name: 'Sam Rivera' } }); });
    await waitFor(() => expect(view.getByTestId('community-home-name').props.children).toBe("Sam's community"));
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: 'coach-sam', displayName: 'Sam', role: 'coach', blockedAt: '2026-12-27T09:00:00Z' }] }); });
    await waitFor(() => expect(view.getByTestId('community-home-name').props.children).toBe('Community'));
    expect(view.queryByText(/Sam/)).toBeNull();
  });
});

describe('the name stays true', () => {
  it('a name the coach saved meanwhile stands there when the page is back in front, read once for each return', async () => {
    workspace = { name: 'Community', named: false, coach: { first_name: 'Sam' } };
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('community-home-name').props.children).toBe("Sam's community"));
    const reads = () => mockGet.mock.calls.filter(([url]) => url === `/community/workspaces/${WS}`).length;
    expect(reads()).toBe(1);
    await press(view, 'space-row-leaderboard');
    workspace = { name: NAME, named: true, coach: { first_name: 'Sam' } };
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(view.getByTestId('community-home-name').props.children).toBe(NAME));
    expect(reads()).toBe(2);
  });

  it('the tile takes a whole first character, not half an emoji', async () => {
    workspace = { name: '\u{1F33F} Green Room' };
    const view = await mount();
    expect(view.getByText('\u{1F33F}', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('the page stays true while it stands open (LS B1, LO B1; the coach\'s Home by the same rule, useReadAgain)', () => {
  const ACTIVITY = '/community/me/activity', CHALLENGES = `/community/workspaces/${WS}/challenges`;
  const reads = (url: string) => mockGet.mock.calls.filter(([u]) => u === url).length;
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  /** What a live ping, or the minute's read of community/me, does. */
  const askCount = async () => { await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'me'] }); }); await settle(); };
  const now = (count: number, unread: number, ...people: string[]) => {
    me = { unread: { cohort_messages: count, dm_messages: 0, mentions: 0 } };
    activity = { items: people.map((name, i) => activityRow(i + 1, name, 'mention')), unread_count: unread };
  };
  /** Every answer in memory is this many seconds old. */
  const aged = (seconds: number) => act(async () => {
    for (const q of client.getQueryCache().getAll()) if (q.state.data !== undefined) q.setState({ dataUpdatedAt: Date.now() - seconds * 1000 });
  });
  let appSays: Array<(state: string) => void>;
  const app = async (...states: string[]) => { await act(async () => { for (const state of states) [...appSays].forEach((say) => say(state)); }); await settle(); };
  beforeEach(() => {
    appSays = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, say: (state: string) => void) => {
      appSays.push(say);
      return { remove: () => { appSays = appSays.filter((l) => l !== say); } };
    }) as never);
    now(4, 3, 'Riley');
  });
  /** Activity's tab comes to say this, after so many reads in all and no more. */
  const says = async (view: View, words: string, inAll: number) => {
    await waitFor(() => expect(tabs(view)[1]).toBe(words));
    await settle();
    expect(reads(ACTIVITY)).toBe(inAll);
  };
  const start = async () => {
    const view = await mount();
    await says(view, 'Activity, 3 new', 1);
    return view;
  };

  it('the community\'s own count moves, up or down (read on another phone): the number beside Activity follows, one read each; the same count again reads nothing', async () => {
    const view = await start();
    await askCount();
    expect(reads(ACTIVITY)).toBe(1);
    now(5, 4, 'Riley', 'Maya');
    await askCount();
    await says(view, 'Activity, 4 new', 2);
    now(0, 0, 'Riley', 'Maya');
    await askCount();
    await says(view, 'Activity', 3);
    await askCount();
    expect(reads(ACTIVITY)).toBe(3);
  });

  it('while Activity itself is in front, a new mention comes into its list, one read', async () => {
    const view = await start();
    await press(view, 'community-home-tab-activity');
    expect(await view.findByLabelText(/^Riley mentioned you/)).toBeTruthy();
    now(5, 4, 'Riley', 'Maya');
    await askCount();
    expect(await view.findByLabelText(/^Maya mentioned you/)).toBeTruthy();
    await says(view, 'Activity, 4 new', 2);
  });

  it('nothing is read while another page is in front; back from it, one read', async () => {
    const view = await start();
    await press(view, 'community-home-search');
    now(5, 4, 'Riley', 'Maya');
    await askCount();
    await app('background', 'active');
    expect(reads(ACTIVITY)).toBe(1);
    await act(async () => { ref.goBack(); });
    await says(view, 'Activity, 4 new', 2);
  });

  it('the app comes back to the front: one read; a glance at the phone\'s own panels, where the app never left, reads nothing', async () => {
    const view = await start();
    now(4, 4, 'Riley', 'Maya');
    await app('inactive', 'active');
    expect(reads(ACTIVITY)).toBe(1);
    await app('inactive', 'background', 'inactive', 'active');
    await says(view, 'Activity, 4 new', 2);
  });

  it('Activity opened again: after more than 30 seconds it is read once more, before that it is not', async () => {
    const view = await start();
    await press(view, 'community-home-tab-activity');
    await press(view, 'community-home-tab-home');
    now(4, 4, 'Riley', 'Maya');
    await aged(25);
    await press(view, 'community-home-tab-activity');
    await settle();
    expect(reads(ACTIVITY)).toBe(1);
    await press(view, 'community-home-tab-home');
    await aged(31);
    await settle();
    expect(reads(ACTIVITY)).toBe(1); // Home chosen reads nothing, and no time passing does
    await press(view, 'community-home-tab-activity');
    expect(await view.findByLabelText(/^Maya mentioned you/)).toBeTruthy();
    await says(view, 'Activity, 4 new', 2);
  });

  /** Every read of Activity from here on waits, with the server's answer of the moment it was asked, until `go`. */
  const hold = () => {
    const waiting: Array<{ before?: string; go: () => void }> = [];
    let held = true;
    mockGet.mockImplementation(async (url: string, config?: { params?: { before?: string } }) => {
      const then = await answer(url);
      if (url !== ACTIVITY || !held) return then;
      return new Promise((ok, no) => { waiting.push({ before: config?.params?.before, go: () => (failing?.test(url) ? no(new Error('offline')) : ok(then)) }); });
    });
    const go = async () => { await act(async () => { waiting.splice(0).forEach((w) => w.go()); }); await settle(); };
    return { waiting, go, open: async () => { held = false; await go(); } };
  };
  const list = (view: View, id: string) => view.getByTestId(id).props as { onEndReached: () => void; refreshControl: { props: { refreshing: boolean; onRefresh: () => void } } };
  const wheel = (view: View, id: string) => list(view, id).refreshControl.props;
  const openActivity = async (id: string) => {
    const view = await mount();
    await settle();
    await press(view, 'community-home-tab-activity');
    await view.findByTestId(id);
    return view;
  };

  it.each([['its rows', 'coach-activity-list', ['Riley']], ['"Nothing new"', 'community-home-activity-empty', []]].flatMap(([what, id, people]) => [
    [what, 'ends', id, people, null], [what, 'fails', id, people, /activity$/],
  ]) as Array<[string, string, string, string[], RegExp | null]>)('a pull on %s turns the wheel until its read %s; opening Activity again after more than 30 seconds does not turn it', async (_what, _how, id, people, down) => {
    now(4, people.length, ...people);
    const view = await openActivity(id);
    const held = hold();
    await press(view, 'community-home-tab-home');
    await aged(31);
    await press(view, 'community-home-tab-activity');
    await settle();
    expect([held.waiting.length, wheel(view, id).refreshing]).toEqual([1, false]);
    await held.go();
    await act(async () => { wheel(view, id).onRefresh(); });
    await settle();
    expect([held.waiting.length, wheel(view, id).refreshing]).toEqual([1, true]);
    failing = down;
    await held.go();
    await waitFor(() => expect(wheel(view, id).refreshing).toBe(false));
    expect(held.waiting).toHaveLength(0);
  });

  it.each<[string, (view: View) => Promise<void>, (view: View) => Promise<void>]>([
    ['while the next page of the list is on its way', async (view) => { await act(async () => { list(view, 'coach-activity-list').onEndReached(); }); }, async () => undefined],
    ['and the end of the list is reached before its read has answered', async () => undefined, async (view) => { await act(async () => { list(view, 'coach-activity-list').onEndReached(); }); }],
    ['while an older one is still being read', async () => { now(5, 4, 'Riley', 'Maya'); await askCount(); }, async () => undefined],
  ])('a mention is counted, and not only with the next one, when it comes %s (LS C1)', async (_when, first, after) => {
    Object.assign(activity, { next_before: 'cursor-1' });
    const view = await openActivity('coach-activity-list');
    const held = hold();
    await first(view);
    await settle();
    now(6, 5, 'Riley', 'Maya', 'Noah');
    await askCount();
    await after(view);
    await settle();
    await held.open();
    await waitFor(() => expect(tabs(view)[1]).toBe('Activity, 5 new'));
    expect(view.getByLabelText(/^Noah mentioned you/)).toBeTruthy();
    const inAll = reads(ACTIVITY);
    await settle();
    expect([reads(ACTIVITY), client.isFetching({ queryKey: ['community', 'activity'] })]).toEqual([inAll, 0]); // once more, and no further
  });

  it('Challenges by the same rule: opened again after more than 30 seconds, and when the app is back; a read that fails keeps the list, in its place', async () => {
    challenges = [CHALLENGE];
    const view = await start();
    await press(view, 'community-home-tab-challenges');
    expect(await view.findByText('12 sessions in October')).toBeTruthy();
    const list = view.getByTestId('community-challenges-tab');
    await press(view, 'community-home-tab-home');
    const before = reads(CHALLENGES);
    const second = { ...CHALLENGE, id: uuid(9), title: 'Steps in November', ends_at: '2999-12-01T00:00:00.000Z' }; // the tab shows the one that ends first
    challenges = [CHALLENGE, second];
    await aged(25);
    await press(view, 'community-home-tab-challenges');
    await settle();
    expect([reads(CHALLENGES), view.queryByText('Steps in November')]).toEqual([before, null]);
    await press(view, 'community-home-tab-home');
    await aged(31);
    await press(view, 'community-home-tab-challenges');
    expect(await view.findByText('Steps in November')).toBeTruthy();
    expect(reads(CHALLENGES)).toBe(before + 1);
    challenges = [second];
    await aged(31);
    await app('background', 'active');
    await waitFor(() => expect(view.queryByText('12 sessions in October')).toBeNull());
    expect(reads(CHALLENGES)).toBe(before + 2);
    failing = /challenges|community\/me$/;
    await aged(31);
    await app('background', 'active');
    await askCount();
    await waitFor(() => expect([['me'], ['challenges', WS]].map((k) => client.getQueryCache().find({ queryKey: ['community', ...k], exact: false })?.state.status)).toEqual(['error', 'error']));
    expect(reads(CHALLENGES)).toBe(before + 3);
    expect(view.getByText('Steps in November')).toBeTruthy();
    expect(view.getByTestId('community-challenges-tab')).toBe(list);
  });

  it.each<[string, RegExp, string]>([
    ['community/me', /^\/community\/me$/, 'me'],
    ['the spaces', /^\/community\/cohorts/, 'cohorts'],
  ])('a later read of %s that fails leaves the drawn page, its tabs and the open one', async (_what, down, key) => {
    challenges = [CHALLENGE];
    const view = await start();
    const drawn = rows(view);
    await press(view, 'community-home-tab-activity');
    failing = down;
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', key] }); });
    await waitFor(() => expect(client.getQueryState(['community', key])?.status).toBe('error'));
    await settle();
    expect(tabs(view)).toEqual(['Home', 'Activity, 3 new', 'Challenges']);
    expect(chosen(view)).toEqual(['Activity, 3 new']);
    expect(view.getByTestId('community-home-name').props.children).toBe(NAME);
    await press(view, 'community-home-tab-home');
    expect(view.queryByTestId('community-home-error')).toBeNull();
    expect(rows(view)).toEqual(drawn);
  });

  it('a first read that fails is the error page, and Try again brings the page', async () => {
    failing = /^\/community\/me$/;
    const view = await mount([{ name: 'CommunityTab' }]);
    expect(await view.findByTestId('community-home-error')).toBeTruthy();
    expect(view.queryAllByRole('tab')).toEqual([]);
    failing = null;
    await press(view, 'community-home-retry');
    expect(await view.findByTestId('community-home-list')).toBeTruthy();
  });

  it.each<[string, RegExp, string]>([
    ['community/me', /^\/community\/me$/, 'me'],
    ['the spaces', /^\/community\/cohorts/, 'cohorts'],
  ])('taken out of the community: the server\'s own no to %s takes the drawn page away, and a lost signal after it brings nothing back', async (_what, no, key) => {
    const view = await start();
    const again = async () => { await act(async () => { await client.invalidateQueries({ queryKey: ['community', key] }); }); await settle(); };
    refused = no;
    await again();
    expect(await view.findByTestId('community-home-error')).toBeTruthy();
    failing = no;
    await again();
    expect(view.getByTestId('community-home-error')).toBeTruthy();
    expect([view.queryAllByRole('tab'), rows(view)]).toEqual([[], []]);
  });
});

describe('the drawn rows (client_1_home)', () => {
  it('the goal\'s Home, row by row: names, order, icons, sizes', async () => {
    challenges = [CHALLENGE];
    const view = await mount();
    await waitFor(() => expect(rows(view)).toEqual([
      'space-section-spaces', `space-row-${SP.ann}`, `space-row-${SP.all}`, 'space-row-leaderboard',
      `space-section-${SP.secP}`, `space-row-${SP.prog}`, 'space-row-challenges',
      `space-section-${SP.secO}`, `space-row-${SP.mob}`,
      'space-section-dms', 'space-row-coach', 'space-row-all-messages',
    ]));
    const drawn: Array<[string, string, number]> = [[SP.ann, 'speaker', 600], [SP.all, 'hash', 600], ['leaderboard', 'bars', 400], [SP.prog, 'hash', 400], ['challenges', 'flag', 400], [SP.mob, 'globe', 400], ['coach', 'chat', 400], ['all-messages', 'people', 400]];
    for (const [key, icon, weight] of drawn) {
      const row = within(view.getByTestId(`space-row-${key}`));
      expect(row.getByTestId(`glyph-${icon}`, { includeHiddenElements: true }).props.width).toBe(20);
      expect(css(view, `space-row-${key}`)).toMatchObject({ minHeight: 46, paddingLeft: 20, paddingRight: 20, paddingVertical: 8, gap: 12 });
      expect(StyleSheet.flatten(row.getByTestId(`space-name-${key}`).props.style)).toMatchObject({ fontFamily: weight === 600 ? 'Inter_600SemiBold' : 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink });
    }
    expect(css(view, 'space-section-spaces')).toMatchObject({ minHeight: 46, paddingLeft: 20, paddingTop: 12, paddingBottom: 4, gap: 8 });
    expect(StyleSheet.flatten(view.getByText('Spaces').props.style)).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: brand[500] });
    const list = view.getByTestId('community-home-list');
    expect(within(list).getByTestId('community-home-safety')).toBeTruthy();
  });

  it('no Messages button beside Search; "All messages" ends Direct messages and opens the list; the former coach is still there above it', async () => {
    me = { former_coach_dms: [{ coach_user_id: uuid(77), coach_display_name: 'Casey Lane', workspace_id: WS, last_message_at: '2026-12-01T09:00:00.000Z' }] };
    const view = await mount();
    expect(view.queryByLabelText('Messages')).toBeNull();
    expect(view.getByLabelText('Search messages and spaces')).toBeTruthy();
    await press(view, 'space-row-all-messages');
    expect(stack().pop()).toEqual(['CommunityDmList']);
    await act(async () => { await open?.unmount(); });
    mockFlags.communityDm = false;
    expect((await mount()).queryByTestId('space-row-all-messages')).toBeNull();
  });

  it.each<[string, unknown, boolean]>([
    ['a client who keeps the score private has the tag', { entries: [], selfRank: null, viewer: { is_opted_in: false } }, true],
    ['a client who shares has none', { entries: [], selfRank: 2, viewer: { is_opted_in: true } }, false],
    ['an answer without it has none', { entries: [], selfRank: null }, false],
  ])('Leaderboard: %s', async (_case, given, tag) => {
    sharing = given;
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('space-row-leaderboard').props.accessibilityLabel).toBe(tag ? 'Leaderboard, Private' : 'Leaderboard'));
    expect(view.queryByText('Private') !== null).toBe(tag);
    if (tag) expect(css(view, 'space-tag-leaderboard')).toMatchObject({ borderWidth: 1, borderColor: fp.sageLine, minHeight: 26, borderRadius: 13 });
  });

  it('Leaderboard: a client back from sharing the score is not called private any more', async () => {
    const view = await mount();
    await view.findByText('Private');
    await press(view, 'space-row-leaderboard');
    expect(stack().pop()).toEqual(['Leaderboard']);
    sharing = { entries: [], selfRank: 1, viewer: { is_opted_in: true } };
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(view.queryByText('Private')).toBeNull());
  });

  const listed = (rowsOf: unknown[]) => jest.spyOn(communityChallengesApi, 'listChallenges').mockResolvedValue({ challenges: rowsOf, next_cursor: null } as never);
  const note = (view: View) => view.queryByTestId('space-note-challenges')?.props.children ?? null;
  it('Challenges stands under its space with "7 of 12", and opens the challenges', async () => {
    listed([{ ...CHALLENGE, my_participation: did(7, 12) }]);
    const view = await mount();
    await waitFor(() => expect(note(view)).toBe('7 of 12'));
    expect(view.getByLabelText('Challenges, 7 of 12')).toBeTruthy();
    expect(rows(view).indexOf('space-row-challenges')).toBe(rows(view).indexOf(`space-row-${SP.prog}`) + 1);
    await press(view, 'space-row-challenges');
    expect(stack().pop()).toEqual(['CommunityChallenges']);
  });

  it.each<[string, unknown[], string | null]>([
    ['an older server sends no progress', [CHALLENGE], null],
    ['not joined yet', [{ ...CHALLENGE, my_participation: null }], null],
    ['joined, nothing logged: the real nought', [{ ...CHALLENGE, my_participation: did(0, 12) }], '0 of 12'],
    ['no goal set', [{ ...CHALLENGE, my_participation: did(3, null) }], null],
    ['the joined one that ends first speaks', [
      { ...CHALLENGE, id: uuid(81), ends_at: '2999-01-01T00:00:00.000Z' }, { ...CHALLENGE, id: uuid(82), ends_at: '2999-03-01T00:00:00.000Z', my_participation: did(1, 9) },
      { ...CHALLENGE, id: uuid(83), ends_at: '2999-02-01T00:00:00.000Z', my_participation: did(1200, 20000) }, { ...CHALLENGE, id: uuid(84), ends_at: '2020-02-01T00:00:00.000Z', my_participation: did(5, 5) },
    ], '1,200 of 20,000'],
  ])('Challenges: %s', async (_case, given, text) => {
    listed(given);
    const view = await mount();
    await view.findByTestId('space-row-challenges');
    expect(note(view)).toBe(text);
    if (text === null) expect(view.queryByText(/ of \d/)).toBeNull();
  });

  it('Challenges for everybody, or of a space not in this list, stands under Leaderboard; without a challenge there is no row', async () => {
    challenges = [{ ...CHALLENGE, cohort_id: null }];
    const view = await mount();
    await view.findByTestId('space-row-challenges');
    expect(rows(view).indexOf('space-row-challenges')).toBe(rows(view).indexOf('space-row-leaderboard') + 1);
    await act(async () => { await open?.unmount(); });
    challenges = [{ ...CHALLENGE, cohort_id: uuid(99) }];
    const other = await mount();
    await other.findByTestId('space-row-challenges');
    expect(rows(other).indexOf('space-row-challenges')).toBe(rows(other).indexOf('space-row-leaderboard') + 1);
    await act(async () => { await open?.unmount(); });
    challenges = [];
    expect((await mount()).queryByTestId('space-row-challenges')).toBeNull();
  });

  it('a space on Mute all is quiet: grey name, a crossed bell, a pale number, spoken "muted"; no key from the server, no such look', async () => {
    const food = (extra: object) => [...SPACES(), space(SP.food, 'Food questions', { parent_id: SP.secP, sort_order: 1, unread_count: 2, ...extra })];
    spaces = food({ notify_mode: 'mute_all' });
    const view = await mount();
    const row = `space-row-${SP.food}`;
    expect(view.getByLabelText('Food questions, muted, 2 new')).toBeTruthy();
    expect(view.getByTestId(`space-muted-${SP.food}`, { includeHiddenElements: true })).toBeTruthy();
    expect(StyleSheet.flatten(view.getByTestId(`space-name-${SP.food}`).props.style)).toMatchObject({ fontFamily: 'Inter_400Regular', color: fp.n700 });
    expect(css(view, `${row}-badge`)).toMatchObject({ backgroundColor: fp.sage });
    await press(view, `space-section-${SP.secP}`); // folded, a muted space calls nobody
    expect(view.queryByText('2 new')).toBeNull();
    await act(async () => { await open?.unmount(); });
    for (const extra of [{}, { notify_mode: 'mute_low' }, { notify_mode: 'all' }]) {
      spaces = food(extra);
      const plain = await mount();
      expect(plain.getByLabelText('Food questions, 2 new')).toBeTruthy();
      expect(plain.queryByTestId(`space-muted-${SP.food}`, { includeHiddenElements: true })).toBeNull();
      expect(css(plain, `${row}-badge`)).toMatchObject({ backgroundColor: fp.leaf });
      await act(async () => { await open?.unmount(); });
    }
  });

  it('an older server and every small read down: the page stands, without an error, a number or a tag', async () => {
    failing = /leaderboard|challenges|activity|unread-count/;
    const view = await mount();
    expect(tabs(view)).toEqual(['Home', 'Activity']);
    expect(view.getByLabelText('Leaderboard')).toBeTruthy();
    expect(view.queryByTestId('community-home-error')).toBeNull();
    expect(view.queryByText(/ of \d|^0$/)).toBeNull();
  });
});

describe('the space list (client_5_drawer)', () => {
  const CHAT = { name: 'CommunitySpaceChat', params: { cohortId: SP.all } };
  it('its first row is Home, then Home\'s own list under the same name; the open space is marked', async () => {
    workspace = { name: 'Community', named: false, coach: { first_name: 'Sam' } };
    const view = await mount([CHAT]);
    fireEvent.press(view.getByTestId('space-list-open'));
    const list = await view.findByTestId('space-list');
    expect(within(list).getAllByRole('button').map((b) => b.props.accessibilityLabel)[0]).toBe('Home');
    await waitFor(() => expect(within(list).getByText("Sam's community")).toBeTruthy());
    const open1 = css(view, `space-row-${SP.all}`);
    expect(open1).toMatchObject({ backgroundColor: fp.forest, paddingLeft: 16, minHeight: 46 });
    expect(view.queryByTestId('space-row-all-messages')).toBeNull(); // the drawing has no such row here
    fireEvent.changeText(view.getByTestId('space-list-jump'), 'every');
    await waitFor(() => expect(view.queryByTestId('space-list-home')).toBeNull()); // while words are typed only what they find
  });

  it('the words of its field stand whole beside their icon on a narrow phone at 130% text', async () => {
    Object.assign(mockWindow, { width: 360, fontScale: 1.3 });
    const view = await mount([CHAT]);
    fireEvent.press(view.getByTestId('space-list-open'));
    const field = await view.findByTestId('space-list-jump');
    const { fontFamily, fontSize } = StyleSheet.flatten(field.props.style) as { fontFamily: string; fontSize: number };
    expect(lineWidth([[field.props.placeholder as string, { fontFamily, fontSize }]]) * 1.3).toBeLessThanOrEqual(360 * 0.86 - 90);
    expect(fontSize * 1.3).toBeGreaterThanOrEqual(15); // never under its size at 100%
  });

  it('Home leads to Home from a space opened by a push', async () => {
    const view = await mount([CHAT]);
    fireEvent.press(view.getByTestId('space-list-open'));
    fireEvent.press(await view.findByTestId('space-list-home'));
    await waitFor(() => expect(stack().map(([n]) => n)).toEqual(['CommunityTab']));
    await waitFor(() => expect(chosen(view)).toEqual(['Home']));
    expect(view.queryByTestId('space-list')).toBeNull();
  });

  it('Home leads to the Home tab, not to the Activity it was opened from', async () => {
    activity = { items: [activityRow(1, 'Riley', 'mention')], unread_count: 1 };
    const view = await mount();
    for (let visit = 0; visit < 2; visit += 1) {
      await press(view, 'community-home-tab-activity');
      fireEvent.press(await view.findByLabelText(/^Riley mentioned you/));
      fireEvent.press(await view.findByTestId('space-list-open'));
      fireEvent.press(await view.findByTestId('space-list-home'));
      await waitFor(() => expect(stack().map(([n]) => n)).toEqual(['CommunityTab']));
      await waitFor(() => expect(chosen(view)).toEqual(['Home']));
    }
  });
});
