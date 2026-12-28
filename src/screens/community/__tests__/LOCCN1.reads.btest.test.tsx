/**
 * The coach's Community Home, drawn by the real coach Community stack with every switch on ([R27]); the cases flip one
 * switch at a time. COACH-COMMUNITY-HOME-M (owner #DYN-E88: "slack looks sleek and amazing - this has tons of excess
 * garbage going on specific to tgp - and why is a create a space button always at the bottom??"; goal pictures
 * coach_1_home, coach_2_first_day and coach_8_menu, #ALM-E202): one plain list. The cases of the page before it that
 * held what the owner asked to take away (Back, the tags, Rename, the first day's card, New space at the foot, the rows
 * with a second line) are written anew here, with those words in their names.
 *
 * Only the HTTP edge (services/api), the theme, icons (a host element carrying its props), the device store, the
 * signed-in coach, haptics, the one-time terms gate and the stack's other pages (labelled leaves) are stubbed. The
 * app's own StatusBarBand is drawn beside the stack so the strip's colour is read. Ids, names and counts are made up.
 */
import React from 'react';
import { AppState, Dimensions, StyleSheet, Text } from 'react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { InfiniteQueryObserver, QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  for (const [k, v] of Object.entries(actual.featureFlags)) mockFlags[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => mockTheme(),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
// A phone with a 47 pt status bar, so the app's strip (StatusBarBand) draws.
jest.mock('react-native-safe-area-context', () => ({
  ...require('react-native-safe-area-context/jest/mock').default,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const Icon = (p: Record<string, unknown>) => R.createElement('Icon', p);
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
jest.mock('../../../storage/mmkv', () => {
  const disk = new Map<string, string>();
  return {
    cacheStorage: {
      getString: (k: string) => disk.get(k), getStringAsync: async (k: string) => disk.get(k),
      set: async (k: string, v: string) => { disk.set(k, v); }, delete: async (k: string) => { disk.delete(k); },
      getAllKeys: async () => [...disk.keys()],
    },
    prefsStorage: { getString: () => undefined },
  };
});
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: 'coach-sam', role: 'coach', name: 'Sam Rivera', firstName: 'Sam', coach_id: null }),
}));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
// Every other page of the stack is a labelled leaf (read from the navigator's own import lines).
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CoachCommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (modulePath.endsWith('/CoachSpacesHomeScreen')) continue;
    const label = modulePath.split('/').pop() as string;
    // The inbox page's shared helpers (membersLabel, alertCoachFailure) stay real; only its page is a leaf.
    const keep = modulePath.endsWith('/CoachCommunityInboxScreen') ? `../../../${modulePath}` : null;
    jest.doMock(`../../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: function Screen() { return require('react').createElement(require('react-native').Text, null, label); },
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const { StatusBarBand } = require('../../../components/StatusBarBand');
const { coachCommunityKeys, dropAuthorFromCoachInbox } = require('../../../hooks/useCoachCommunity');
const { communityKeys } = require('../../../hooks/useCommunity');
const { coachCommunityApi } = require('../../../api/coachCommunityApi');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
const { brand, forestPop: fp } = require('../../../theme/tokens');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const LIST_URL = `/community/workspaces/${WS}/dms`;
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const space = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0, ...extra,
});
/** As main's list, with Program chat inside its section. */
const FULL = [
  space(11, 'Announcements', { kind: 'announcement', visibility: 'clients', is_default: true }),
  space(12, 'Everyone', { is_default: true }),
  space(13, 'Spring 8-week plan', { kind: 'section', visibility: 'package' }),
  space(14, 'Program chat', { visibility: 'package', parent_id: uuid(13), unread_count: 2 }),
  space(15, 'Morning Mobility', { visibility: 'public', member_count: 212 }),
  space(16, 'Older group', { visibility: 'members' }),
  space(17, 'Later', { visibility: 'future_kind' }),
];
const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const PENDING = Symbol('pending');
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
function serve(answers: Record<string, Answer>) {
  http = answers;
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = await (typeof a === 'function' ? (a as () => unknown)() : a);
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const base = (extra: Record<string, Answer> = {}) => ({
  '/community/me': ME, [LIST_URL]: { threads: [] }, '/community/cohorts': { cohorts: FULL }, [FLAGGED_URL]: { items: [] }, [INBOX_URL]: { items: [], next_cursor: null }, ...extra,
});
const FLAGGED_URL = '/community/moderation/flagged';
const INBOX_URL = '/community/me/coach-inbox';
const WS_URL = `/community/workspaces/${WS}`;
const report = (n: number) => ({
  id: uuid(200 + n), target_type: 'post', target_id: uuid(300 + n), content: 'A reported post', author_name: 'Member',
  cohort_name: 'Everyone', reason: 'spam', author_user_id: uuid(400 + n), created_at: '2026-11-27T00:00:00.000Z',
});
const reports = (count: number) => ({ items: Array.from({ length: count }, (_, i) => report(i + 1)) });
const CLIENT_A = uuid(31);
const CLIENT_B = uuid(32);
const inboxRow = (n: number, author: string) => ({
  id: uuid(500 + n), type: 'post', cohort_id: uuid(12), cohort_name: 'Everyone', author_user_id: author,
  author_display_name: 'Client', preview: 'Morning check-in', created_at: '2026-11-27T00:00:00.000Z',
});
const inboxPage = (rows: unknown[], next: string | null = null) => ({ items: rows, next_cursor: next });
const THREE = inboxPage([inboxRow(1, CLIENT_A), inboxRow(2, CLIENT_A), inboxRow(3, CLIENT_B)]);
const inboxReads = () => mockGet.mock.calls.filter(([url]) => url === INBOX_URL).length;
const badge = (view: Awaited<ReturnType<typeof mount>>, row: string) => view.queryByTestId(`${row}-badge`, { includeHiddenElements: true });
const inboxNumber = (view: Awaited<ReturnType<typeof mount>>) => { const b = badge(view, 'coach-home-menu-inbox'); return b ? words(b)[0] : null; };
const cohortReads = () => mockGet.mock.calls.filter(([url]) => url === '/community/cohorts').length;

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
let qc: QueryClient;
const Probe = ({ label }: { label: string }) => <Text>{label}</Text>;
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity } } });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen name="Messages">{() => <Probe label="messages-tab" />}</Root.Screen>
          <Root.Screen name="CommunityStack" component={CoachCommunityNavigator} />
        </Root.Navigator>
      </NavigationContainer>
      <StatusBarBand />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ref.isReady()).toBe(true));
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityHome' }); });
  return view;
}
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
/** The line icons drawn inside a rendered element, in order (SpaceGlyph names each one). */
const iconsIn = (scope: Parameters<typeof within>[0]) => within(scope).queryAllByTestId(/^glyph-/, { includeHiddenElements: true }).map((g) => String(g.props.testID).slice(6));
/** 203-D70 (3): each letter tile drawn (SpaceTree's Monogram: a 44 pt forest tile with a thin green edge) and the letter in it. */
function letterTiles(view: { toJSON: () => unknown }): string[] {
  const out: string[] = [];
  const textOf = (n: unknown): string => (typeof n === 'string' ? n
    : n && typeof n === 'object' && !Array.isArray(n) ? ((n as { children?: unknown[] | null }).children ?? []).map(textOf).join('')
      : Array.isArray(n) ? n.map(textOf).join('') : '');
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const node = n as { type?: string; props?: { style?: unknown }; children?: unknown[] | null } | null;
    if (!node || typeof node !== 'object') return;
    const st = (StyleSheet.flatten(node.props?.style as never) ?? {}) as Record<string, unknown>;
    if (node.type === 'View' && st.backgroundColor === fp.forest && [fp.brand400, brand[500]].includes(st.borderColor) && st.width === 44) { out.push(textOf(node)); return; }
    (node.children ?? []).forEach(walk);
  };
  walk(view.toJSON());
  return out;
}
const ready = async (view: Awaited<ReturnType<typeof mount>>) => waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());

type View = Awaited<ReturnType<typeof mount>>;
const spaceRow = (view: View, n: number) => view.getByTestId(`coach-home-space-${uuid(n)}`);
const sectionRow = (view: View, n: number) => view.getByTestId(`coach-home-section-${uuid(n)}`);
const press = (view: View, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
/** What stands behind the community's name: the sheet, opened by a tap on the name. */
async function openMenu(view: View) {
  await press(view, 'coach-home-name');
  return waitFor(() => view.getByTestId('coach-home-menu'));
}
const menuKeys = (view: View) => view.getAllByTestId(/^coach-home-menu-(?!scrim$|window$)[a-z]+$/).map((r) => String(r.props.testID).replace('coach-home-menu-', ''));
const heldKeys = (view: View) => view.getAllByTestId(/^coach-home-held-(?!scrim$|window$)[a-z]+$/).map((r) => String(r.props.testID).replace('coach-home-held-', ''));
const quiet = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
/** Every row and line of the page, top to bottom. */
const LINES = /^coach-home-(client-messages|reports|spaces|space-.+|section-.+)$/;
const lines = (view: View) => view.getAllByTestId(LINES).filter((r) => !/-badge$/.test(r.props.testID));
const words = (row: Parameters<typeof within>[0]) => within(row).getAllByText(/./, { includeHiddenElements: true }).map((t) => String(t.props.children));
const NAME = "Sam's Strength Club";

const windowBefore = Dimensions.get('window');
afterEach(() => { Dimensions.set({ window: windowBefore, screen: windowBefore }); });
beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
});

const ACTIVITY_URL = '/community/me/activity';
const all = () => [cohortReads(), inboxReads(), mockGet.mock.calls.filter(([url]: [string]) => url.split('?')[0] === ACTIVITY_URL).length, mockGet.mock.calls.filter(([url]: [string]) => url === FLAGGED_URL).length];
const since = (was: number[]) => all().map((n, i) => n - was[i]);
describe('LO, how often each number is asked for', () => {
  const withNew = (n: number) => ({ cohorts: FULL.map((c) => (c.id === uuid(12) ? { ...c, unread_count: n } : c)) });
  const count = (n: number) => ({ ...ME, unread: { ...ME.unread, cohort_messages: n } });
  const number = (view: View) => words(spaceRow(view, 12)).slice(1);
  /** The community's own count as the minute's poll or a live ping reads it. */
  const askCount = () => act(async () => { await qc.invalidateQueries({ queryKey: communityKeys.me() }); });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  let appSays: ((state: string) => void)[] = [];
  beforeEach(() => {
    appSays = [];
    AppState.addEventListener = ((_type: string, say: (state: string) => void) => {
      appSays.push(say);
      return { remove: () => { appSays = appSays.filter((l) => l !== say); } };
    }) as never;
  });
  const quiet = AppState.addEventListener;
  afterEach(() => { AppState.addEventListener = quiet; });
  const app = (...states: string[]) => act(async () => { for (const state of states) [...appSays].forEach((say) => say(state)); });
  const open = async () => {
    serve(base({ '/community/me': count(5), '/community/cohorts': withNew(5) }));
    const view = await mount();
    await ready(view);
    await settle();
    expect(number(view)).toEqual(['5']);
    return { view, before: cohortReads() };
  };


  it('counts of every cause (spaces, Inbox, Activity, Reports)', async () => {
    const { view } = await open();
    http[ACTIVITY_URL] = { filter: 'all', items: [], next_before: null, unread_count: 1 };
    const out: Record<string, number[]> = {};
    const measure = async (name: string, run: () => Promise<unknown>) => { const was = all(); await run(); await settle(); await settle(); out[name] = since(was); };
    await measure('count moves', async () => { http['/community/me'] = count(9); await askCount(); });
    await measure('same count', () => askCount());
    await measure('app back', () => app('inactive', 'background', 'inactive', 'active'));
    await measure('glance at the panel', () => app('inactive', 'active'));
    await measure('another page and back', async () => {
      await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' }); });
      await act(async () => { ref.goBack(); });
    });
    await measure('Inbox page and back', async () => {
      await press(view, 'coach-home-name'); await settle();
      await press(view, 'coach-home-menu-inbox'); await settle();
      await act(async () => { ref.goBack(); });
    });
    await measure('app back, then the count has moved too', async () => {
      await app('background', 'active');
      http['/community/me'] = count(12);
      await askCount();
    });
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' }); });
    await settle();
    await measure('behind another page: count, app back', async () => { http['/community/me'] = count(20); await askCount(); await app('background', 'active'); });
    await measure('and the way back', async () => { await act(async () => { ref.goBack(); }); });
    console.log('READS ' + JSON.stringify(out));
    expect(out['count moves'].slice(0, 2)).toEqual([1, 1]);
    expect(out['app back'].slice(0, 2)).toEqual([1, 1]);
    expect(out['another page and back'].slice(0, 2)).toEqual([1, 1]);
    expect(out['behind another page: count, app back']).toEqual([0, 0, 0, 0]);
    expect(out['and the way back'].slice(0, 2)).toEqual([1, 1]);
    expect(out['same count']).toEqual([0, 0, 0, 0]);
  });

  it('a failed read of Inbox leaves the number it had and turns no wheel', async () => {
    serve(base({ '/community/me': count(5), '/community/cohorts': withNew(5), [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    await settle();
    http[INBOX_URL] = () => axiosErr(500);
    http['/community/me'] = count(6);
    await askCount();
    await settle();
    expect(view.getByTestId('coach-home-list').props.refreshControl.props.refreshing).toBe(false);
    await press(view, 'coach-home-name');
    expect(inboxNumber(view)).toBe('3');
  });

  it('a pull on Activity while the filter is changed under it: the wheel ends', async () => {
    const news = (n: number) => ({ filter: 'all', items: [], next_before: null, unread_count: n });
    serve(base({ [ACTIVITY_URL]: news(1) }));
    const view = await mount();
    await ready(view);
    await press(view, 'coach-home-tab-activity');
    await settle();
    const wheel = () => view.getByTestId('coach-activity-list').props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
    await act(async () => { wheel().onRefresh(); });
    await press(view, 'coach-activity-chip-replies');
    await settle();
    await waitFor(() => expect(wheel().refreshing).toBe(false));
    http[ACTIVITY_URL] = () => axiosErr(500);
    await act(async () => { wheel().onRefresh(); });
    await settle();
    await waitFor(() => expect(wheel().refreshing).toBe(false));
  });
});
