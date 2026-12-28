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

describe('H1: one plain list (owner #DYN-E88: "tons of excess garbage going on specific to tgp"; #DYN-E97: "things get cramped with unnecessary text")', () => {
  it('no Back, tag, member count, second line, Rename, card or "New space" at the foot: icon, name and at most one number a row', async () => {
    serve(base({ [FLAGGED_URL]: reports(2), [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(badge(view, 'coach-home-reports')).toBeTruthy());
    for (const gone of ['community-back', 'coach-home-tag', 'coach-home-inbox', 'coach-dm-entry', 'coach-home-events', 'coach-welcome-card']) {
      expect(view.queryByTestId(gone, { includeHiddenElements: true })).toBeNull();
    }
    for (const gone of ['Clients', 'Package', 'Public', '212 members', 'Rename', 'New space', 'Inbox', 'Unread in your inbox', 'Direct messages', 'Events', 'Edit layout', '2 reports waiting']) {
      expect(view.queryByText(gone, { includeHiddenElements: true })).toBeNull();
    }
    expect(lines(view).map((r) => words(r))).toEqual([
      ['Client messages'], ['Reports', '2'], ['Spaces'], ['Announcements'], ['Everyone'], ['Morning Mobility'], ['Older group'], ['Later'],
      ['Spring 8-week plan'], ['Program chat', '2'],
    ]);
  });

  it('the coach\'s first day is the same plain list: Client messages, Spaces, Announcements, Everyone, and nothing else (no welcome card, no Rename)', async () => {
    serve(base({ '/community/me': { ...ME, first_run: true }, '/community/cohorts': { cohorts: FULL.slice(0, 2) }, [FLAGGED_URL]: reports(0) }));
    const view = await mount();
    await ready(view);
    await quiet();
    expect(lines(view).map((r) => words(r))).toEqual([['Client messages'], ['Spaces'], ['Announcements'], ['Everyone']]);
    for (const gone of [/ready/i, 'Default space', 'Rename', 'Write a welcome announcement', 'New space']) expect(view.queryByText(gone, { includeHiddenElements: true })).toBeNull();
    expect(view.queryByTestId('coach-welcome-card')).toBeNull();
  });

  it('the icon says what a space is: a speaker for announcements, a globe for a public one, # for a chat; a reader hears "Public"', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    expect([11, 12, 15, 16, 17].map((n) => iconsIn(spaceRow(view, n)))).toEqual([['speaker'], ['hash'], ['globe'], ['hash'], ['hash']]);
    expect([11, 12, 15].map((n) => spaceRow(view, n).props.accessibilityLabel)).toEqual(['Announcements', 'Everyone', 'Morning Mobility, Public']);
  });

  it('every row is the client\'s row: 46 high or more, 8 and 20 inside, icon 20, name 16.5 on 22, on one line for a space', async () => {
    serve(base({ [FLAGGED_URL]: reports(1) }));
    const view = await mount();
    await ready(view);
    await waitFor(() => view.getByTestId('coach-home-reports'));
    for (const row of lines(view)) expect(flat(row).minHeight).toBeGreaterThanOrEqual(46);
    for (const row of [view.getByTestId('coach-home-client-messages'), view.getByTestId('coach-home-reports'), spaceRow(view, 11), spaceRow(view, 14)]) {
      const st = flat(row);
      expect({ y: st.paddingVertical, left: Number(st.paddingLeft) + Number(st.borderLeftWidth ?? 0), right: st.paddingRight, gap: st.gap }).toEqual({ y: 8, left: 20, right: 20, gap: 12 });
      expect(within(row).getByTestId(/^glyph-/, { includeHiddenElements: true }).props).toMatchObject({ width: 20, height: 20 });
    }
    const name = within(spaceRow(view, 11)).getByText('Announcements', { includeHiddenElements: true });
    expect(flat(name)).toEqual(expect.objectContaining({ fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink }));
    expect(name.props.numberOfLines).toBe(1);
    expect(flat(view.getByTestId('coach-home')).backgroundColor).toBe(fp.surface);
  });

  it('a space with something new is bold with its number in a round leaf badge, and a reader hears it; none new: neither', async () => {
    serve(base({ '/community/cohorts': { cohorts: [space(11, 'Announcements', { kind: 'announcement' }), space(12, 'Everyone', { unread_count: 3 }), space(14, 'Program chat', { unread_count: 1 }), space(16, 'Older group', { unread_count: 99 })] } }));
    const view = await mount();
    await ready(view);
    const bold = (n: number, name: string) => flat(within(spaceRow(view, n)).getByText(name, { includeHiddenElements: true })).fontFamily;
    expect(bold(12, 'Everyone')).toBe('Inter_600SemiBold');
    expect(bold(11, 'Announcements')).toBe('Inter_400Regular');
    const number = (n: number) => view.queryByTestId(`coach-home-space-${uuid(n)}-badge`, { includeHiddenElements: true });
    expect(number(11)).toBeNull();
    const three = number(12) as NonNullable<ReturnType<typeof number>>;
    expect(words(three)).toEqual(['3']);
    expect(flat(three)).toEqual(expect.objectContaining({ minWidth: 24, minHeight: 24, borderRadius: 12, backgroundColor: fp.leaf, borderWidth: 1, borderColor: fp.moss }));
    // The server's count stops at 99, so 99 may be more.
    expect(words(number(16) as NonNullable<ReturnType<typeof number>>)).toEqual(['99+']);
    expect([12, 14, 16, 11].map((n) => spaceRow(view, n).props.accessibilityLabel)).toEqual(
      ['Everyone, 3 new messages', 'Program chat, 1 new message', 'Older group, 99 or more new messages', 'Announcements']);
  });

  it('"why is a create a space button always at the bottom??": the plus stands beside SPACES, 44 by 44, named New space, and opens New space', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    const plus = view.getByTestId('coach-home-new-space');
    expect(plus.props.accessibilityLabel).toBe('New space');
    expect(flat(plus)).toEqual(expect.objectContaining({ width: 44, height: 44 }));
    expect(iconsIn(plus)).toEqual(['plus']);
    const order = view.getAllByTestId(/^coach-home-(spaces|new-space|space-.+)$/).map((r) => r.props.testID);
    expect(order.slice(0, 3)).toEqual(['coach-home-spaces', 'coach-home-new-space', `coach-home-space-${uuid(11)}`]);
    await press(view, 'coach-home-new-space');
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
  });

  it('the SPACES fold: a selection tick, and its state for a screen reader; the plus and the coach\'s sections stay', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    expect(view.getByTestId('coach-home-spaces').props).toMatchObject({ accessibilityLabel: 'Spaces', accessibilityState: { expanded: true } });
    await press(view, 'coach-home-spaces');
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('coach-home-spaces').props.accessibilityState).toEqual({ expanded: false });
    expect(view.getAllByTestId(/^coach-home-space-.+0$/).map((r) => r.props.testID)).toEqual([`coach-home-space-${uuid(14)}`]);
    expect(view.getByTestId('coach-home-new-space')).toBeTruthy();
    expect(sectionRow(view, 13)).toBeTruthy();
  });

  it('a row the Home has not drawn before carries the leaf edge, gone after 2 s', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    expect(flat(spaceRow(view, 11)).borderLeftColor).toBe('transparent');
    await act(async () => { qc.setQueryData(coachCommunityKeys.cohorts(), (old: unknown[]) => [...old, { ...space(18, 'Food on the go'), member_count: 0 }]); });
    const fresh = await waitFor(() => spaceRow(view, 18));
    expect(flat(fresh)).toEqual(expect.objectContaining({ borderLeftWidth: 4, borderLeftColor: fp.leaf }));
    expect(flat(fresh).backgroundColor).toBeUndefined();
    expect(flat(spaceRow(view, 11)).borderLeftColor).toBe('transparent');
    await act(async () => { await new Promise((r) => setTimeout(r, 2100)); });
    await waitFor(() => expect(flat(spaceRow(view, 18)).borderLeftColor).toBe('transparent'));
  });
});

describe('the numbers stay true while the page stands open (a coach leaves it open all day; as the client\'s Home, SpaceTree.tsx)', () => {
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

  it('the community\'s own count moves: the list is read once and the number rises with no pull; the same count again reads nothing', async () => {
    const { view, before } = await open();
    await askCount();
    await settle();
    expect(cohortReads()).toBe(before);
    http['/community/me'] = count(34);
    http['/community/cohorts'] = withNew(34);
    await askCount();
    await waitFor(() => expect(number(view)).toEqual(['34']));
    await askCount();
    await settle();
    expect(cohortReads()).toBe(before + 1);
  });

  it.each([
    ['a page of the community', () => ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' })],
    ['another tab', () => ref.dispatch(StackActions.push('Messages'))],
  ])('back from %s: the list and the reports are read once; nothing is read while the page is not in front', async (_where, leave) => {
    const { view, before } = await open();
    const flagged = () => mockGet.mock.calls.filter(([url]) => url === FLAGGED_URL).length;
    const reportsBefore = flagged();
    await act(async () => { leave(); });
    http['/community/me'] = count(34);
    http['/community/cohorts'] = withNew(34);
    http[FLAGGED_URL] = reports(1);
    await askCount();
    await app('background', 'active');
    await settle();
    expect([cohortReads(), flagged()]).toEqual([before, reportsBefore]);
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(number(view)).toEqual(['34']));
    expect(await view.findByTestId('coach-home-reports')).toBeTruthy();
    await settle();
    expect([cohortReads(), flagged()]).toEqual([before + 1, reportsBefore + 1]);
  });

  it('the app comes back to the front: one read; a glance at the phone\'s own panels, where the app never left, reads nothing', async () => {
    const { view, before } = await open();
    await app('inactive', 'active');
    await settle();
    expect(cohortReads()).toBe(before);
    http['/community/cohorts'] = withNew(9);
    await app('inactive', 'background', 'inactive', 'active');
    await waitFor(() => expect(number(view)).toEqual(['9']));
    await settle();
    expect(cohortReads()).toBe(before + 1);
  });

  it('only a pull turns the wheel at the top: a read of the page\'s own never pushes the list down', async () => {
    const { view } = await open();
    const wheel = () => view.getByTestId('coach-home-list').props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
    let answer: (v: unknown) => void = () => undefined;
    http['/community/cohorts'] = () => new Promise((r) => { answer = r; });
    await app('background', 'active');
    await settle();
    expect(wheel().refreshing).toBe(false);
    await act(async () => { answer(withNew(6)); });
    await act(async () => { wheel().onRefresh(); });
    await waitFor(() => expect(wheel().refreshing).toBe(true));
    http['/community/cohorts'] = withNew(7);
    await act(async () => { answer(withNew(7)); });
    await waitFor(() => expect(wheel().refreshing).toBe(false));
  });

  // AUDIT LO C1 and LS C2 of #1314: the spaces rose while Inbox's number behind the name stayed.
  it.each([
    ['the community\'s own count moves', async () => { http['/community/me'] = count(34); await askCount(); }],
    ['the app comes back to the front', () => app('inactive', 'background', 'inactive', 'active')],
    ['the coach comes back from another page', async () => {
      await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' }); });
      await act(async () => { ref.goBack(); });
    }],
    ['the coach comes back from another tab', async () => {
      await act(async () => { ref.dispatch(StackActions.push('Messages')); });
      await act(async () => { ref.goBack(); });
    }],
  ])('Inbox, behind the name, is read with the spaces: %s: one read of each, and the number rises with no pull', async (_what, happens) => {
    const { view, before } = await open();
    const inboxBefore = inboxReads();
    http[INBOX_URL] = THREE;
    await happens();
    await settle();
    await press(view, 'coach-home-name');
    await waitFor(() => expect(inboxNumber(view)).toBe('3'));
    expect([cohortReads(), inboxReads()]).toEqual([before + 1, inboxBefore + 1]);
  });

  it.each([
    ['LS the count moves', async () => { http['/community/me'] = count(34); await askCount(); }, [1, 1, 1, 0, 0]],
    ['LS the app is back', () => app('inactive', 'background', 'inactive', 'active'), [1, 1, 1, 1, 0]],
    ['LS the page is back', async () => {
      await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' }); });
      await act(async () => { ref.goBack(); });
    }, [1, 1, 1, 1, 0]],
  ] as [string, () => Promise<unknown>, number[]][])('%s: one read of the spaces, Inbox and Activity', async (_what, happens, want) => {
    await open();
    await settle();
    const n = (part: RegExp) => mockGet.mock.calls.filter(([url]) => part.test(String(url))).length;
    const reads = () => [cohortReads(), inboxReads(), n(/^\/community\/me\/activity/), n(/^\/community\/moderation/), n(/^\/community\/workspaces/)];
    const before = reads();
    await happens();
    await settle();
    await settle();
    expect(reads().map((r, i) => r - before[i])).toEqual(want);
  });

  it('Inbox is not read while another page is in front, or for a glance at the phone\'s own panels', async () => {
    await open();
    const inboxBefore = inboxReads();
    await app('inactive', 'active');
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' }); });
    http['/community/me'] = count(34);
    await askCount();
    await app('background', 'active');
    await settle();
    expect(inboxReads()).toBe(inboxBefore);
  });

  it('with Activity open, a read of the page\'s own never turns the wheel at its top; a pull does', async () => {
    const ACTIVITY_URL = '/community/me/activity';
    const news = (n: number) => ({ filter: 'all', items: [], next_before: null, unread_count: n });
    const activityReads = () => mockGet.mock.calls.filter(([url]) => url === ACTIVITY_URL).length;
    serve(base({ [ACTIVITY_URL]: news(1) }));
    const view = await mount();
    await ready(view);
    await press(view, 'coach-home-tab-activity');
    await settle();
    const wheel = () => view.getByTestId('coach-activity-list').props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
    let answer: (v: unknown) => void = () => undefined;
    const before = activityReads();
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityEvents' }); });
    http[ACTIVITY_URL] = () => new Promise((r) => { answer = r; });
    await act(async () => { ref.goBack(); });
    await settle();
    expect([activityReads(), wheel().refreshing]).toEqual([before + 1, false]);
    await act(async () => { answer(news(2)); });
    await act(async () => { wheel().onRefresh(); });
    await waitFor(() => expect(wheel().refreshing).toBe(true));
    await act(async () => { answer(news(3)); });
    await waitFor(() => expect(wheel().refreshing).toBe(false));
    expect(words(view.getByTestId('coach-home-tab-activity'))).toEqual(['Activity', '3']);
  });
});

describe('the coach\'s own sections (goal picture coach_1_home)', () => {
  const TREE = [
    space(12, 'Everyone', { sort_order: 2, unread_count: 5 }),
    space(13, 'Spring 8-week program', { kind: 'section', sort_order: 3 }),
    space(21, 'Food questions', { parent_id: uuid(13), sort_order: 3 }),
    space(19, 'Weekly check-ins', { kind: 'section', parent_id: uuid(13), sort_order: 2 }),
    space(20, 'Sunday photos', { parent_id: uuid(19), sort_order: 1, unread_count: 2 }),
    space(14, 'Program chat', { parent_id: uuid(13), sort_order: 1, unread_count: 4 }),
    space(11, 'Announcements', { kind: 'announcement', sort_order: 1 }),
  ];
  const open = async (cohorts: unknown[] = TREE) => {
    serve(base({ '/community/cohorts': { cohorts } }));
    const view = await mount();
    await ready(view);
    return view;
  };
  const left = (row: { props: { style?: unknown } }) => Number(flat(row).paddingLeft) + Number(flat(row).borderLeftWidth ?? 0);

  it('spaces in no section stand under SPACES, then each section with its own, in the coach\'s order; a section inside a section steps in 18, and its rows with it', async () => {
    const view = await open();
    expect(lines(view).map((r) => [words(r)[0], left(r)])).toEqual([
      ['Client messages', 20], ['Spaces', 20], ['Announcements', 20], ['Everyone', 20],
      ['Spring 8-week program', 20], ['Program chat', 20], ['Weekly check-ins', 38], ['Sunday photos', 38], ['Food questions', 20],
    ]);
  });

  it('an account that sees two communities (the platform owner\'s): one community\'s rows stand together, the first listed first; a space not yet saved goes last', async () => {
    const other = { workspace_id: uuid(2) }; // each community counts its order from 0
    const view = await open([
      space(11, 'Announcements', { sort_order: 1 }), space(12, 'Everyone', { sort_order: 2 }),
      space(13, 'Plan', { kind: 'section', sort_order: 3 }), space(14, 'Plan chat', { parent_id: uuid(13), sort_order: 0 }),
      space(31, 'B Announcements', { ...other, sort_order: 0 }), space(32, 'B Everyone', { ...other, sort_order: 1 }),
      space(33, 'B Plan', { ...other, kind: 'section', sort_order: 2 }), space(34, 'B Plan chat', { ...other, parent_id: uuid(33), sort_order: 0 }),
    ]);
    const names = () => lines(view).map((r) => words(r)[0]).slice(2);
    const sections = ['Plan', 'Plan chat', 'B Plan', 'B Plan chat'];
    expect(names()).toEqual(['Announcements', 'Everyone', 'B Announcements', 'B Everyone', ...sections]);
    await act(async () => { qc.setQueryData(coachCommunityKeys.cohorts(), (old: unknown[]) => [{ id: 'optimistic:Food', name: 'Food', member_count: 0, unread_count: 0 }, ...old]); });
    await waitFor(() => expect(names()).toEqual(['Announcements', 'Everyone', 'B Announcements', 'B Everyone', 'Food', ...sections]));
  });

  it('three levels step in 18 and stop there: a row under the third section stands two steps in', async () => {
    const view = await open([...TREE, space(22, 'Week 3', { kind: 'section', parent_id: uuid(19), sort_order: 2 }), space(23, 'Late photos', { parent_id: uuid(22), sort_order: 1 })]);
    expect([13, 19, 22].map((n) => left(sectionRow(view, n)))).toEqual([20, 38, 56]);
    expect([14, 20, 23].map((n) => left(spaceRow(view, n)))).toEqual([20, 38, 56]);
  });

  it('a section folds with a tick and says "2 new" for what stands under it; folded from above it counts the inner ones too; again and it is open', async () => {
    const view = await open();
    expect(sectionRow(view, 19).props).toMatchObject({ accessibilityLabel: 'Weekly check-ins', accessibilityState: { expanded: true } });
    await press(view, `coach-home-section-${uuid(19)}`);
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    expect(sectionRow(view, 19).props).toMatchObject({ accessibilityLabel: 'Weekly check-ins, 2 new', accessibilityState: { expanded: false } });
    expect(words(sectionRow(view, 19))).toEqual(['Weekly check-ins', '2 new']);
    expect(iconsIn(sectionRow(view, 19))).toEqual(['right']);
    expect(view.queryByTestId(`coach-home-space-${uuid(20)}`)).toBeNull();
    await press(view, `coach-home-section-${uuid(13)}`);
    expect(words(sectionRow(view, 13))).toEqual(['Spring 8-week program', '6 new']);
    expect(view.queryByTestId(`coach-home-section-${uuid(19)}`)).toBeNull();
    await press(view, `coach-home-section-${uuid(13)}`);
    expect(words(sectionRow(view, 13))).toEqual(['Spring 8-week program']);
    expect(words(sectionRow(view, 19))).toEqual(['Weekly check-ins', '2 new']); // the inner one stays as it was left
    await press(view, 'coach-home-spaces');
    expect(words(view.getByTestId('coach-home-spaces'))).toEqual(['Spaces', '5 new']);
  });

  it('a section line as drawn: 46 high, small green capitals, a chevron of 14; it opens no page', async () => {
    const view = await open();
    const head = sectionRow(view, 13);
    expect(flat(head)).toEqual(expect.objectContaining({ minHeight: 46, paddingTop: 12, paddingBottom: 4, gap: 8 }));
    expect(flat(within(head).getByText('Spring 8-week program', { includeHiddenElements: true }))).toEqual(
      expect.objectContaining({ fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, textTransform: 'uppercase', color: brand[500] }));
    expect(within(head).getByTestId('glyph-down', { includeHiddenElements: true }).props).toMatchObject({ width: 14, height: 14 });
    await press(view, `coach-home-section-${uuid(13)}`);
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  });
});

describe('H2: a space opens its chat, or its page with the chat off', () => {
  it('communitySpaceChat on: CommunitySpaceChat { cohortId }', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    await press(view, `coach-home-space-${uuid(12)}`);
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(12) } }));
  });
  it('communitySpaceChat off (communityHomeV2 on): CoachCommunityCohortDetail { cohortId, cohortName }', async () => {
    mockFlags.communitySpaceChat = false;
    serve(base());
    const view = await mount();
    await ready(view);
    await press(view, `coach-home-space-${uuid(12)}`);
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachCommunityCohortDetail', params: { cohortId: uuid(12), cohortName: 'Everyone' } }));
  });
});

describe('a press and hold on a space: what the tags and Rename were for (goal picture coach_8_menu, the second sheet)', () => {
  const hold = async (view: View, n: number) => {
    await act(async () => { fireEvent(spaceRow(view, n), 'longPress'); });
    return waitFor(() => view.getByTestId('coach-home-held'));
  };
  const open = async () => { serve(base()); const view = await mount(); await ready(view); return view; };

  it('Space settings and Who has access for every space; a public one also offers its invite', async () => {
    const view = await open();
    await hold(view, 12);
    expect(heldKeys(view)).toEqual(['settings', 'access']);
    expect(words(view.getByTestId('coach-home-held-settings'))).toEqual(['Space settings']);
    expect(words(view.getByTestId('coach-home-held-access'))).toEqual(['Who has access']);
    expect(flat(view.getByTestId('coach-home-held-settings')).minHeight).toBeGreaterThanOrEqual(50);
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-held-scrim', { includeHiddenElements: true })); });
    await waitFor(() => expect(view.queryByTestId('coach-home-held')).toBeNull());
    await hold(view, 15);
    expect(heldKeys(view)).toEqual(['settings', 'access', 'invite']);
    expect(words(view.getByTestId('coach-home-held-invite'))).toEqual(['Invite to Morning Mobility']);
  });

  it.each([
    ['settings', 'CoachCommunityCohortDetail', { cohortId: uuid(15), cohortName: 'Morning Mobility' }],
    ['access', 'CoachSpaceAccess', { cohortId: uuid(15), cohortName: 'Morning Mobility' }],
  ])('%s opens %s for that space', async (key, name, params) => {
    const view = await open();
    await hold(view, 15);
    await press(view, `coach-home-held-${key}`);
    await waitFor(() => expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name, params })));
    expect(view.queryByTestId('coach-home-held')).toBeNull();
  });

  it('a screen reader has the same without a hold: actions on the row, and the invite only on a public one', async () => {
    const view = await open();
    expect(spaceRow(view, 12).props.accessibilityActions).toEqual([{ name: 'settings', label: 'Space settings' }, { name: 'access', label: 'Who has access' }]);
    expect(spaceRow(view, 15).props.accessibilityActions).toEqual([
      { name: 'settings', label: 'Space settings' }, { name: 'access', label: 'Who has access' }, { name: 'invite', label: 'Invite to Morning Mobility' }]);
    await act(async () => { spaceRow(view, 12).props.onAccessibilityAction({ nativeEvent: { actionName: 'access' } }); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachSpaceAccess', params: { cohortId: uuid(12), cohortName: 'Everyone' } }));
  });
});

// FIX-D10C-1 (D10C-OP1): the Reports count is the report queue's length (CommunityReportsEntry's read); the Inbox
// count is the rows of the inbox's first server page the Inbox page would draw (my blocks left out at once).
describe('H3: Reports: on the page only while one waits or the number could not be read; behind the name always (Apple 1.2)', () => {
  it('H3: none waiting: no row on the page; behind the name it stands without a number and opens the report queue', async () => {
    serve(base({ [FLAGGED_URL]: reports(0) }));
    const view = await mount();
    await ready(view);
    await quiet();
    expect(view.queryByTestId('coach-home-reports')).toBeNull();
    await openMenu(view);
    expect(words(view.getByTestId('coach-home-menu-reports'))).toEqual(['Reports']);
    await press(view, 'coach-home-menu-reports');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityModeration'));
  });
  it.each([[1, '1'], [2, '2'], [120, '99+']])('H3: %i waiting: the row under Client messages, bold, with "%s" and no second line; it opens the report queue', async (n, drawn) => {
    serve(base({ [FLAGGED_URL]: reports(n) }));
    const view = await mount();
    await ready(view);
    const row = await waitFor(() => view.getByTestId('coach-home-reports'));
    expect(lines(view).slice(0, 2).map((r) => r.props.testID)).toEqual(['coach-home-client-messages', 'coach-home-reports']);
    expect(words(row)).toEqual(['Reports', drawn]);
    expect(flat(within(row).getByText('Reports', { includeHiddenElements: true })).fontFamily).toBe('Inter_600SemiBold');
    expect(row.props.accessibilityLabel).toBe(`Open community reports, ${n} waiting for review`);
    await openMenu(view);
    expect(words(view.getByTestId('coach-home-menu-reports'))).toEqual(['Reports', drawn]);
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-menu-scrim', { includeHiddenElements: true })); });
    await waitFor(() => expect(view.queryByTestId('coach-home-menu')).toBeNull());
    await press(view, 'coach-home-reports');
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityModeration');
  });
  it('H3: a failed report read: the name alone stands on the page, and it still opens the report queue', async () => {
    serve(base({ [FLAGGED_URL]: axiosErr(503) }));
    const view = await mount();
    await ready(view);
    const row = await waitFor(() => view.getByTestId('coach-home-reports'));
    expect(words(row)).toEqual(['Reports']);
    expect(row.props.accessibilityLabel).toBe('Reports');
    await press(view, 'coach-home-reports');
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityModeration');
  });
});

describe('the sheet behind the community\'s name (goal picture coach_8_menu)', () => {
  it('the tile, the name and the small chevron are one button; it lists Inbox, Direct messages, Events and Reports, each with an icon of 22 in a row of 50', async () => {
    serve(base({ [WS_URL]: { name: NAME }, [INBOX_URL]: THREE, [FLAGGED_URL]: reports(1) }));
    const view = await mount();
    await ready(view);
    const name = await waitFor(() => view.getByRole('button', { name: `${NAME}, more` }));
    expect(name.props.testID).toBe('coach-home-name');
    expect(flat(name).minHeight).toBeGreaterThanOrEqual(44);
    expect(iconsIn(name)).toEqual(['down']);
    expect(within(name).getByTestId('glyph-down', { includeHiddenElements: true }).props).toMatchObject({ width: 16, height: 16 });
    await openMenu(view);
    // Edit layout has no page yet (COACH-EDIT-LAYOUT-M adds it): a row that leads nowhere is not drawn.
    expect(menuKeys(view)).toEqual(['inbox', 'dms', 'events', 'reports']);
    expect(view.getAllByTestId(/^coach-home-menu-(?!scrim$|window$)[a-z]+$/).map((r) => [words(r), iconsIn(r)])).toEqual([
      [['Inbox', '3'], ['mail']], [['Direct messages'], ['chat']], [['Events'], ['calendar']], [['Reports', '1'], ['flag']],
    ]);
    for (const row of view.getAllByTestId(/^coach-home-menu-(?!scrim$|window$)[a-z]+$/)) {
      expect(flat(row).minHeight).toBeGreaterThanOrEqual(50);
      expect(within(row).getByTestId(/^glyph-/, { includeHiddenElements: true }).props).toMatchObject({ width: 22, height: 22 });
    }
    expect(flat(view.getByTestId('coach-home-menu'))).toEqual(expect.objectContaining({ backgroundColor: fp.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 }));
    expect(flat(within(view.getByTestId('coach-home-menu-inbox')).getByText('Inbox', { includeHiddenElements: true })).fontFamily).toBe('Inter_600SemiBold');
    expect(flat(within(view.getByTestId('coach-home-menu-events')).getByText('Events', { includeHiddenElements: true })).fontFamily).toBe('Inter_400Regular');
  });

  it('Edit layout is the last row once the stack has its page (COACH-EDIT-LAYOUT-M)', async () => {
    const { homeMenu } = jest.requireActual('../../../components/community/coach/CoachHomeSheets');
    const all = ['CoachCommunityInbox', 'CoachCommunityDmList', 'CoachCommunityEvents', 'CoachCommunityModeration', 'CoachCommunityEditLayout'];
    expect(homeMenu(all, { inbox: 0, reports: 0 }).map((r: { words: string }) => r.words)).toEqual(['Inbox', 'Direct messages', 'Events', 'Reports', 'Edit layout']);
  });

  it.each([['inbox', 'CoachCommunityInbox'], ['dms', 'CoachCommunityDmList'], ['events', 'CoachCommunityEvents'], ['reports', 'CoachCommunityModeration']])('%s opens %s, and the sheet has gone', async (key, name) => {
    serve(base());
    const view = await mount();
    await ready(view);
    await openMenu(view);
    await press(view, `coach-home-menu-${key}`);
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe(name));
    expect(view.queryByTestId('coach-home-menu')).toBeNull();
  });

  it.each([['communityDm', 'dms'], ['communityEvents', 'events']])('%s off: no such row', async (flag, key) => {
    mockFlags[flag] = false;
    serve(base());
    const view = await mount();
    await ready(view);
    await openMenu(view);
    expect(menuKeys(view)).toEqual(['inbox', 'dms', 'events', 'reports'].filter((k) => k !== key));
  });

  it('the page beside it closes it: the scrim is a button named Close', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    await openMenu(view);
    const scrim = view.getByTestId('coach-home-menu-scrim', { includeHiddenElements: true });
    expect(scrim.props.accessibilityLabel).toBe('Close');
    await act(async () => { fireEvent.press(scrim); });
    await waitFor(() => expect(view.queryByTestId('coach-home-menu')).toBeNull());
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  });
});

describe('H4: the Inbox\'s number is what waits on its first page (D10C-OP1, R9)', () => {
  it('H4: none waiting: the name alone', async () => {
    serve(base({ [INBOX_URL]: inboxPage([]) }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(inboxReads()).toBe(1));
    await openMenu(view);
    expect(words(view.getByTestId('coach-home-menu-inbox'))).toEqual(['Inbox']);
    expect(view.getByTestId('coach-home-menu-inbox').props.accessibilityLabel).toBe('Inbox');
  });
  it('H4: three waiting: 3, "Inbox, 3 new" for a reader; the dashboard is never read', async () => {
    serve(base({ [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    await openMenu(view);
    await waitFor(() => expect(words(view.getByTestId('coach-home-menu-inbox'))).toEqual(['Inbox', '3']));
    expect(view.getByTestId('coach-home-menu-inbox').props.accessibilityLabel).toBe('Inbox, 3 new');
    expect(mockGet.mock.calls.some(([url]) => String(url).includes('dashboard'))).toBe(false);
  });
  it('H4: only the first page counts: a second page loaded through the inbox query leaves the number at 3', async () => {
    serve(base({ [INBOX_URL]: inboxPage([inboxRow(1, CLIENT_A), inboxRow(2, CLIENT_A), inboxRow(3, CLIENT_B)], 'page-2') }));
    const inner = mockGet.getMockImplementation() as (url: string, cfg?: { params?: Record<string, string> }) => unknown;
    mockGet.mockImplementation(async (url: string, cfg?: { params?: Record<string, string> }) =>
      (url === INBOX_URL && cfg?.params?.cursor === 'page-2' ? { data: inboxPage([inboxRow(4, CLIENT_B), inboxRow(5, CLIENT_B)]), headers: {} } : inner(url, cfg)));
    const view = await mount();
    await ready(view);
    await openMenu(view);
    await waitFor(() => expect(inboxNumber(view)).toBe('3'));
    const more = new InfiniteQueryObserver(qc, {
      queryKey: coachCommunityKeys.inbox(),
      queryFn: ({ pageParam }: { pageParam: string | undefined }) => coachCommunityApi.getInbox({ cursor: pageParam }),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (last: { next_cursor: string | null }) => last.next_cursor ?? undefined,
    });
    await act(async () => { await more.fetchNextPage(); });
    expect((qc.getQueryData(coachCommunityKeys.inbox()) as { pages: unknown[] }).pages).toHaveLength(2);
    await quiet();
    expect(inboxNumber(view)).toBe('3');
  });
});

describe('KT-2: the Home\'s Inbox number never counts a blocked or banned person', () => {
  it('KT-2: a client I block from another screen leaves the Inbox number on the Home at once, with no new inbox read', async () => {
    serve(base({ [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    await openMenu(view);
    await waitFor(() => expect(inboxNumber(view)).toBe('3'));
    const reads = inboxReads();
    try {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: CLIENT_A, displayName: 'Client', blockedAt: '2026-11-27T00:00:00Z' }] }); });
      expect(inboxNumber(view)).toBe('1');
      expect(view.getByTestId('coach-home-menu-inbox').props.accessibilityLabel).toBe('Inbox, 1 new');
      expect(inboxReads()).toBe(reads);
      expect(qc.getQueryState(coachCommunityKeys.inbox())?.fetchStatus).toBe('idle');
    } finally {
      await act(async () => { useBlockedUsersStore.setState({ blocked: [] }); });
    }
  });
  it('KT-2: dropAuthorFromCoachInbox (a block or a ban) drops the rows of that author from the Inbox number on the Home before any re-read answers', async () => {
    serve(base({ [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    await openMenu(view);
    await waitFor(() => expect(inboxNumber(view)).toBe('3'));
    http[INBOX_URL] = PENDING;
    const reads = inboxReads();
    await act(async () => { dropAuthorFromCoachInbox(qc, CLIENT_B); });
    await waitFor(() => expect(inboxNumber(view)).toBe('2'));
    await act(async () => { dropAuthorFromCoachInbox(qc, CLIENT_A); });
    await waitFor(() => expect(inboxNumber(view)).toBeNull());
    expect(view.getByTestId('coach-home-menu-inbox').props.accessibilityLabel).toBe('Inbox');
    // The drop's own re-read went out and is still unanswered: the number dropped from the cache alone.
    expect(inboxReads()).toBeGreaterThan(reads);
    expect(qc.getQueryState(coachCommunityKeys.inbox())?.fetchStatus).toBe('fetching');
  });
});

describe('H6 name: the community\'s name in the masthead', () => {
  const drawn = (view: View) => view.getByTestId('coach-home-name-text', { includeHiddenElements: true });
  it('H6: the community\'s name once /community/me and the workspace answer, with its monogram; a pull reads the workspace again', async () => {
    serve(base({ [WS_URL]: { name: 'Northside Strength Club' } }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(view.getByRole('button', { name: 'Northside Strength Club, more' })).toBeTruthy());
    expect(letterTiles(view)).toEqual(['N']);
    expect(view.queryByText('C', { includeHiddenElements: true })).toBeNull();
    const wsReads = () => mockGet.mock.calls.filter(([url]) => url === WS_URL).length;
    const before = wsReads();
    http[WS_URL] = { name: 'Northside Strength' };
    await act(async () => { await view.getByTestId('coach-home-list').props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(wsReads()).toBe(before + 1));
    await waitFor(() => expect(view.getByRole('button', { name: 'Northside Strength, more' })).toBeTruthy());
  });
  it.each([
    ['the name the server set up', { name: 'Community' }],
    ['a server that says so', { name: 'Coach Sam', named: false }],
  ])('no name chosen yet (%s): "Sam\'s community", with an S', async (_, workspace) => {
    serve(base({ [WS_URL]: workspace }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(view.getByRole('button', { name: "Sam's community, more" })).toBeTruthy());
    expect(letterTiles(view)).toEqual(['S']);
  });
  it('a coach who chose the very name "Community" keeps it once the server says it was chosen', async () => {
    serve(base({ [WS_URL]: { name: 'Community', named: true } }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(letterTiles(view)).toEqual(['C']));
    expect(view.getByRole('button', { name: 'Community, more' })).toBeTruthy();
  });
  it('H6: while the name loads a still bar stands in its place and the letter tile is empty (203-D70 (3)), so no name shows that then changes', async () => {
    serve(base({ [WS_URL]: PENDING }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(mockGet.mock.calls.some(([url]) => url === WS_URL)).toBe(true));
    await quiet();
    expect(view.queryByTestId('coach-home-name-text', { includeHiddenElements: true })).toBeNull();
    expect(view.getByTestId('coach-home-name-loading', { includeHiddenElements: true })).toBeTruthy();
    expect(letterTiles(view)).toEqual(['']);
    await openMenu(view); // Inbox and Reports do not wait for the name
    expect(menuKeys(view)).toEqual(['inbox', 'dms', 'events', 'reports']);
  });
  it('H6: "Community" and the letter tile with no letter when the workspace read fails (203-D70 (3))', async () => {
    serve(base({ [WS_URL]: axiosErr(503) }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(qc.getQueryState(['community', 'workspace', WS])?.status).toBe('error'));
    await waitFor(() => expect(drawn(view).props.children).toBe('Community'));
    expect(view.getByRole('button', { name: 'Community, more' })).toBeTruthy();
    expect(letterTiles(view)).toEqual(['']);
  });
  it('H6: "Community", the letter tile with no letter and no workspace read when there is no workspace (203-D70 (3))', async () => {
    serve(base({ '/community/me': { ...ME, feature_flag_state: 'disabled', workspace_id: null } }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(drawn(view).props.children).toBe('Community'));
    expect(letterTiles(view)).toEqual(['']);
    expect(mockGet.mock.calls.some(([url]) => String(url).startsWith(WS_URL) && url !== LIST_URL)).toBe(false);
  });
  it('D70 (3): the tile holds no letter while the name loads, then the name\'s own letter once it answers; never "C"', async () => {
    serve(base());
    // The workspace answers only when the case says so (the name arriving after the spaces, as on a first open).
    const inner = mockGet.getMockImplementation() as (url: string, cfg?: unknown) => unknown;
    let answer: (v: unknown) => void = () => undefined;
    const later = new Promise((r) => { answer = r; });
    mockGet.mockImplementation(async (url: string, cfg?: unknown) => (url === WS_URL ? { data: await later, headers: {} } : inner(url, cfg)));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(mockGet.mock.calls.some(([url]) => url === WS_URL)).toBe(true));
    await quiet();
    expect(letterTiles(view)).toEqual(['']);
    expect(view.queryByText('C', { includeHiddenElements: true })).toBeNull();
    await act(async () => { answer({ name: NAME }); });
    await waitFor(() => expect(view.getByRole('button', { name: `${NAME}, more` })).toBeTruthy());
    expect(letterTiles(view)).toEqual(['S']);
    expect(view.queryByText('C', { includeHiddenElements: true })).toBeNull();
  });

  describe('the name\'s letters (COMMUNITY-GOAL, Settled 1: one line, never under 22, then two lines, never dots)', () => {
    const at = async (width: number, fontScale: number, name: string) => {
      const size = { width, height: 800, scale: 2, fontScale };
      Dimensions.set({ window: size, screen: size });
      serve(base({ [WS_URL]: { name }, '/me/feature-flags': { flags: { community_search: true }, evaluated_at: '2026-12-01T12:00:00.000Z' } }));
      const view = await mount();
      await ready(view);
      const text = await waitFor(() => drawn(view));
      await waitFor(() => expect(view.getByTestId('coach-home-search')).toBeTruthy());
      const st = flat(text) as { fontSize: number; lineHeight: number; fontFamily: string; color: string };
      expect(text.props.adjustsFontSizeToFit).toBeUndefined();
      expect(text.props.maxFontSizeMultiplier).toBe(1.3);
      return { ...st, lines: text.props.numberOfLines as number | undefined, points: st.fontSize * Math.min(fontScale, 1.3) };
    };
    it.each([[412, 1], [393, 1], [360, 1], [412, 1.3], [393, 1.3], [360, 1.3]])('"Sam\'s Strength Club" at %i wide and %f text: whole on one line, 22 points or more', async (width, scale) => {
      const name = await at(width, scale, NAME);
      expect(name.lines).toBe(1);
      expect(name.points).toBeGreaterThanOrEqual(22);
      expect(name).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: fp.onDeep });
      const { fitShare } = jest.requireActual('../../../ui/text/FitText');
      // Sides 20, tile 44 and 12, chevron 6 and 16, search 12 and 44.
      expect(fitShare(width - 174, 1, [[NAME, { fontFamily: name.fontFamily, fontSize: name.points }]])).toBeGreaterThan(0.999);
    });
    it('with room it has the drawn size, 28 on 36', async () => {
      expect(await at(440, 1, 'Strength Club')).toMatchObject({ fontSize: 28, lineHeight: 36, lines: 1 });
    });
    it('a longer name than one line holds at 22 takes a second line at 22, whole', async () => {
      const name = await at(360, 1.3, "Sam's Strength Club and the Saturday Morning Run Crew");
      expect(name.lines).toBeUndefined();
      expect(name.points).toBeCloseTo(22, 3);
    });
  });
});

describe('H6 reads: a failed count or name read never blanks the page', () => {
  it('H6: a failed report, inbox or name read keeps every row, the sheet and the spaces', async () => {
    serve(base({ [FLAGGED_URL]: axiosErr(503), [INBOX_URL]: axiosErr(503), [WS_URL]: axiosErr(503) }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(view.getByTestId('coach-home-reports')).toBeTruthy());
    expect(lines(view)).toHaveLength(10);
    expect(view.getByRole('button', { name: 'Community, more' })).toBeTruthy();
    expect(view.queryByTestId('coach-home-error')).toBeNull();
    await openMenu(view);
    expect(view.getAllByTestId(/^coach-home-menu-(?!scrim$|window$)[a-z]+$/).map((r) => words(r))).toEqual([['Inbox'], ['Direct messages'], ['Events'], ['Reports']]);
  });
});

describe('E1 and P1: the new row', () => {
  it('E1: a create, then a second list change inside the 2 s with no new id: the leaf edge is gone 2 s after the create', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    await act(async () => { qc.setQueryData(coachCommunityKeys.cohorts(), (old: unknown[]) => [...old, { ...space(18, 'Food on the go'), member_count: 0 }]); });
    await waitFor(() => expect(flat(spaceRow(view, 18)).borderLeftColor).toBe(fp.leaf));
    await act(async () => { await new Promise((r) => setTimeout(r, 1000)); });
    await act(async () => {
      qc.setQueryData(coachCommunityKeys.cohorts(), (old: { id: string }[]) => old.map((c) => (c.id === uuid(12) ? { ...c, member_count: 13 } : c)));
    });
    expect(flat(spaceRow(view, 18)).borderLeftColor).toBe(fp.leaf);
    await act(async () => { await new Promise((r) => setTimeout(r, 1150)); });
    expect(flat(spaceRow(view, 18)).borderLeftColor).toBe('transparent');
  });
  it('P1: the provisional row opens nothing, by a tap or a hold, until the server\'s row replaces it, then opens its chat', async () => {
    serve(base());
    const view = await mount();
    await ready(view);
    const provisional = { id: 'optimistic:Food on the go', name: 'Food on the go', member_count: 0, unread_count: 0, kind: 'chat', visibility: 'public' };
    await act(async () => { qc.setQueryData(coachCommunityKeys.cohorts(), (old: unknown[]) => [provisional, ...old]); });
    const row = await waitFor(() => view.getByTestId('coach-home-space-optimistic:Food on the go'));
    expect(row.props.accessibilityLabel).toBe('Food on the go, Public');
    expect(row.props.accessibilityActions ?? []).toEqual([]);
    await act(async () => { fireEvent.press(row); fireEvent(row, 'longPress'); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
    expect(view.queryByTestId('coach-home-held')).toBeNull();
    await act(async () => {
      qc.setQueryData(coachCommunityKeys.cohorts(), (old: { id: string }[]) => [space(40, 'Food on the go'), ...old.filter((c) => c.id !== provisional.id)]);
    });
    await waitFor(() => spaceRow(view, 40));
    await press(view, `coach-home-space-${uuid(40)}`);
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(40) } }));
  });
});

describe('H6: loading, failed, Try again and a failed refresh', () => {
  it('the first read: the still skeleton, "Loading your community", busy, and no row beside it', async () => {
    serve(base({ '/community/cohorts': PENDING, [FLAGGED_URL]: reports(2) }));
    const view = await mount();
    const loading = await waitFor(() => view.getByTestId('coach-home-loading'));
    await quiet();
    expect(loading.props.accessibilityLabel).toBe('Loading your community');
    expect(loading.props.accessibilityState).toEqual({ busy: true });
    expect(view.queryAllByTestId(LINES)).toHaveLength(0);
    expect(view.queryByTestId('coach-home-new-space')).toBeNull();
  });

  it('a failed first read: Client messages stays above the words and Try again; Try again re-reads; a second failure ticks an error', async () => {
    serve(base({ '/community/cohorts': axiosErr(503) }));
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('coach-home-error')).toBeTruthy());
    expect(view.getByText('Your community did not load. Check your connection, then try again.')).toBeTruthy();
    expect(lines(view)[0].props.testID).toBe('coach-home-client-messages');
    expect(view.getByRole('button', { name: 'Community, more' })).toBeTruthy();
    expect(view.queryByTestId('coach-home-new-space')).toBeNull();
    const before = cohortReads();
    await press(view, 'coach-home-retry');
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    expect(cohortReads()).toBe(before + 1);
    http['/community/cohorts'] = { cohorts: FULL };
    await press(view, 'coach-home-retry');
    await ready(view);
    expect(view.queryByTestId('coach-home-error')).toBeNull();
    expect(mockHaptics.error).toHaveBeenCalledTimes(1);
  });

  it('a failed pull keeps the rows on screen; the pull re-reads the spaces, the reports and the inbox', async () => {
    serve(base({ [FLAGGED_URL]: reports(1), [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(inboxReads()).toBe(1));
    http['/community/cohorts'] = axiosErr(503);
    const reads = () => [cohortReads(), mockGet.mock.calls.filter(([url]) => url === FLAGGED_URL).length, inboxReads()];
    const before = reads();
    await act(async () => { await view.getByTestId('coach-home-list').props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(reads()).toEqual(before.map((n) => n + 1)));
    expect(view.getAllByTestId(/^coach-home-space-.+0$/)).toHaveLength(6);
    expect(view.queryByTestId('coach-home-error')).toBeNull();
  });
});

describe('H7: the strip is the masthead\'s deep green while the Home is in front', () => {
  it('the app\'s StatusBarBand reads fp.deep on the Home and gives the strip back on another page', async () => {
    serve(base({ [INBOX_URL]: THREE }));
    const view = await mount();
    await ready(view);
    expect(flat(view.getByTestId('status-bar-band')).backgroundColor).toBe(fp.deep);
    await openMenu(view);
    await press(view, 'coach-home-menu-inbox');
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityInbox'));
    // COACH-BARS-C-M (owner #DYN-E31): the Inbox has the forest bar, so its strip is the same green; New space has none.
    await waitFor(() => expect(flat(view.getByTestId('status-bar-band')).backgroundColor).toBe(fp.deep));
    await act(async () => { ref.goBack(); });
    await press(view, 'coach-home-new-space');
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
    await waitFor(() => expect(flat(view.getByTestId('status-bar-band')).backgroundColor).not.toBe(fp.deep));
  });
});
