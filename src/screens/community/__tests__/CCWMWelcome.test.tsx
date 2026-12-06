/**
 * COACH-COMMUNITY-WELCOME-M W1 to W10: the coach's first-open Community Home (C6CHAT-S-V2 S2_d1_first; 203-D62,
 * #203-E124), drawn by the real coach Community stack with every switch on ([R27]); cases flip one switch at a time.
 *
 * The server is mocked at COACH-SPACE-SETTINGS-BE's CONTRACT (b#1275, comment 7360258456): GET /community/me carries
 * `first_run: true` only while the coach's community holds its two default spaces and he has written nothing; absent
 * means false. The spaces are built with spaceSettings.ts's DEFAULT_SPACE_FIELD (the one place the phone names the
 * server's default-space field), so FIX-CSSM-1's alignment to the CONTRACT's name carries these cases with it.
 *
 * Only the HTTP edge (services/api), the theme, icons (a host element carrying its props), the device store, the
 * signed-in coach, haptics, the one-time terms gate and the stack's other pages (labelled leaves) are stubbed. Ids,
 * names and counts are made up.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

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
    const keep = modulePath.endsWith('/CoachCommunityInboxScreen') ? `../../../${modulePath}` : null;
    jest.doMock(`../../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: () => require('react').createElement(require('react-native').Text, null, label),
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const { coachCommunityKeys } = require('../../../hooks/useCoachCommunity');
const { forestPop: fp } = require('../../../theme/tokens');
const { DEFAULT_SPACE_FIELD, REPLIES_FIELD } = require('../spaceSettings');
const { featureFlagsKeys } = require('../../../hooks/useFeatureFlags');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const WS_URL = `/community/workspaces/${WS}`;
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const FIRST = { ...ME, first_run: true };
const space = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', posting_policy: 'all',
  visibility: 'clients', unread_count: 0, ...extra,
});
// b#1275's setup spaces (DEFAULT_SPACES): Announcements (announcement, coach posts) and Everyone (chat, all post).
const ANN = space(11, 'Announcements', { kind: 'announcement', posting_policy: 'coach', is_default: true, [DEFAULT_SPACE_FIELD]: true });
const ALL = space(12, 'Everyone', { [DEFAULT_SPACE_FIELD]: true });
const TWO = [ANN, ALL];
const ONLY_YOU = 'Only you post. Members react and reply in threads.';
const EVERYONE = 'Everyone in the space can post.';
const CARD = 'Two spaces are made for you. Every client starts in both. Rename them any time.';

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
    const value = typeof a === 'function' ? (a as () => unknown)() : a;
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const base = (extra: Record<string, Answer> = {}) => ({
  '/community/me': FIRST, [`${WS_URL}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: TWO },
  [WS_URL]: { name: 'Sam’s Strength Club' }, ...extra,
});
const meReads = () => mockGet.mock.calls.filter(([url]) => url === '/community/me').length;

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
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ref.isReady()).toBe(true));
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityHome' }); });
  return view;
}
type View = Awaited<ReturnType<typeof mount>>;
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const welcome = async (view: View) => waitFor(() => expect(view.getByTestId('coach-welcome-card')).toBeTruthy());
const homeList = async (view: View) => waitFor(() => expect(view.getByTestId('coach-home-spaces')).toBeTruthy());
/** The icons drawn inside a rendered element, in order (the mock draws a host element named Icon). */
function iconsIn(scope: unknown, out: unknown[] = []): unknown[] {
  const node = scope as { type?: unknown; props?: Record<string, unknown>; children?: unknown[] } | null;
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'Icon') out.push(node.props?.name);
  for (const child of node.children ?? []) iconsIn(child, out);
  return out;
}
/** HapticPressable's animated wrapper (the nearest ancestor carrying the press transform): the box the row lays out. */
function pressWrapper(node: unknown): Record<string, unknown> {
  for (let p = (node as { parent?: unknown } | null)?.parent as { props?: { style?: unknown }; parent?: unknown } | null; p; p = p.parent as typeof p) {
    const f = StyleSheet.flatten(p.props?.style as never) as Record<string, unknown> | undefined;
    if (f && 'transform' in f) return f;
  }
  throw new Error('no animated wrapper');
}
/** Is `node` inside the element with this testID? */
function inside(node: unknown, testID: string): boolean {
  for (let p = (node as { parent?: unknown } | null)?.parent as { props?: { testID?: string }; parent?: unknown } | null; p; p = p.parent as typeof p) {
    if (p.props?.testID === testID) return true;
  }
  return false;
}

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
});

describe('W1: while the server says first_run, the Home is d1', () => {
  it('the card, the two default spaces with their tag, line and Rename, then the footer; no SPACES fold, no Clients tag', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    const card = view.getByTestId('coach-welcome-card');
    expect(within(card).getByText('Your community is ready')).toBeTruthy();
    expect(within(card).getByText(CARD)).toBeTruthy();
    expect(view.queryByTestId('coach-home-spaces')).toBeNull();
    expect(view.queryByTestId('coach-home-new-space')).toBeNull();
    expect(view.queryAllByTestId('coach-home-tag', { includeHiddenElements: true })).toHaveLength(0);
    const rows = view.getAllByTestId(/^coach-welcome-space-[^-]+-0000-4000-8000-000000000000$/);
    expect(rows.map((r) => r.props.testID)).toEqual([`coach-welcome-space-${uuid(11)}`, `coach-welcome-space-${uuid(12)}`]);
    const ann = view.getByTestId(`coach-welcome-space-${uuid(11)}`);
    expect(within(ann).getByText('Announcements')).toBeTruthy();
    expect(within(ann).getByText('Default space')).toBeTruthy();
    expect(within(ann).getByText(ONLY_YOU)).toBeTruthy();
    expect(within(ann).getByText('Rename')).toBeTruthy();
    expect(iconsIn(ann)).toEqual(['megaphone-outline']);
    const all = view.getByTestId(`coach-welcome-space-${uuid(12)}`);
    expect(within(all).getByText('Everyone')).toBeTruthy();
    expect(within(all).getByText('Default space')).toBeTruthy();
    expect(within(all).getByText(EVERYONE)).toBeTruthy();
    expect(within(all).getByText('#', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByTestId('coach-welcome-write')).toBeTruthy();
    expect(within(view.getByTestId('coach-welcome-write')).getByText('Write a welcome announcement')).toBeTruthy();
    expect(within(view.getByTestId('coach-welcome-new-space')).getByText('New space')).toBeTruthy();
    expect(iconsIn(view.getByTestId('coach-welcome-new-space'))).toEqual(['add']);
    // The masthead is the Home's own: the community's name.
    await waitFor(() => expect(view.getByRole('header', { name: 'Sam’s Strength Club' })).toBeTruthy());
  });

  it('R1: Reports, Direct messages and Inbox stay on the page, below the spaces', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    for (const id of ['coach-home-reports', 'coach-home-inbox', 'coach-home-events']) {
      expect(inside(view.getByTestId(id), 'coach-welcome-list')).toBe(true);
    }
    const ids = view.getAllByTestId(/^(coach-welcome-space-|coach-home-reports$|coach-home-inbox$)/).map((n) => n.props.testID as string);
    expect(ids.slice(0, 2)).toEqual([`coach-welcome-space-${uuid(11)}`, `coach-welcome-space-${uuid(12)}`]);
    expect(ids.slice(2)).toEqual(['coach-home-reports', 'coach-home-inbox']);
  });

  it('the drawing: a deep card with gold words over light words, a sage tag, the footer pinned outside the scroll', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    expect(flat(view.getByTestId('coach-welcome-card')).backgroundColor).toBe(fp.deep);
    expect(flat(view.getByText('Your community is ready'))).toEqual(expect.objectContaining({ color: fp.gold, textTransform: 'uppercase' }));
    expect(flat(view.getByText(CARD)).color).toBe(fp.onDeep);
    const tag = within(view.getByTestId(`coach-welcome-space-${uuid(11)}`)).getByTestId('coach-welcome-tag');
    expect(flat(tag).backgroundColor).toBe(fp.sage);
    expect(flat(within(tag).getByText('Default space')).color).toBe(fp.forest);
    expect(flat(view.getByText(ONLY_YOU)).color).toBe(fp.n700);
    const footer = view.getByTestId('coach-welcome-footer');
    expect(inside(footer, 'coach-welcome-list')).toBe(false);
    expect(inside(view.getByTestId('coach-welcome-write'), 'coach-welcome-footer')).toBe(true);
    expect(inside(view.getByTestId('coach-welcome-new-space'), 'coach-welcome-footer')).toBe(true);
    expect(flat(view.getByTestId('coach-welcome-new-space'))).toEqual(expect.objectContaining({ borderColor: fp.forest }));
    expect(Number(flat(view.getByTestId('coach-welcome-new-space')).minHeight)).toBeGreaterThanOrEqual(44);
  });

  it('each space\'s open part takes the row\'s room beside Rename, so a long line wraps and Rename stays on screen (320 and 390 pt)', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    for (const id of [uuid(11), uuid(12)]) {
      // The press wrapper is the row's child: it must flex, or it grows to the line's full width and pushes Rename off.
      expect(pressWrapper(view.getByTestId(`coach-welcome-open-${id}`)).flex).toBe(1);
      // Rename keeps its own width.
      expect(pressWrapper(view.getByTestId(`coach-welcome-rename-${id}`)).flex).toBeUndefined();
    }
  });
});

describe('W2: no first_run, no card', () => {
  it.each([
    ['absent', ME],
    ['false', { ...ME, first_run: false }],
    ['the string "true"', { ...ME, first_run: 'true' }],
  ])('first_run %s: the Home draws its own list', async (_what, me) => {
    serve(base({ '/community/me': me }));
    const view = await mount();
    await homeList(view);
    expect(view.queryByTestId('coach-welcome-card')).toBeNull();
    expect(view.queryByText('Your community is ready')).toBeNull();
    expect(view.getByTestId('coach-home-new-space')).toBeTruthy();
  });

  it('a failed spaces read shows the Home\'s error and Try again, never the card', async () => {
    serve(base({ '/community/cohorts': axiosErr(500) }));
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('coach-home-error')).toBeTruthy());
    expect(view.queryByTestId('coach-welcome-card')).toBeNull();
  });

  it('while the spaces load, the Home\'s still skeleton, never the card', async () => {
    serve(base({ '/community/cohorts': PENDING }));
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('coach-home-loading')).toBeTruthy());
    expect(view.queryByTestId('coach-welcome-card')).toBeNull();
  });
});

describe('W3: Rename opens Space settings', () => {
  it.each([[11, 'Announcements'], [12, 'Everyone']])('space %s: CoachCommunityCohortDetail { cohortId, cohortName }', async (n, name) => {
    serve(base());
    const view = await mount();
    await welcome(view);
    const rename = view.getByTestId(`coach-welcome-rename-${uuid(n)}`);
    expect(rename.props.accessibilityLabel).toBe(`Rename ${name}`);
    expect(rename.props.accessibilityRole).toBe('button');
    await act(async () => { fireEvent.press(rename); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachCommunityCohortDetail', params: { cohortId: uuid(n), cohortName: name } }));
    expect(view.getByText('CoachSpaceSettingsScreen')).toBeTruthy();
  });
});

describe('W4: Write a welcome announcement opens the announcement space\'s chat', () => {
  it('communitySpaceChat on: CommunitySpaceChat for the announcement space, wherever the server lists it', async () => {
    serve(base({ '/community/cohorts': { cohorts: [ALL, ANN] } }));
    const view = await mount();
    await welcome(view);
    await act(async () => { fireEvent.press(view.getByTestId('coach-welcome-write')); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(11) } }));
  });

  it('R3: communitySpaceChat off: no welcome button (no chat to write in); New space stays', async () => {
    mockFlags.communitySpaceChat = false;
    serve(base());
    const view = await mount();
    await welcome(view);
    expect(view.queryByTestId('coach-welcome-write')).toBeNull();
    expect(view.queryByText('Write a welcome announcement')).toBeNull();
    expect(view.getByTestId('coach-welcome-new-space')).toBeTruthy();
  });
});

describe('W5: New space and the spaces open as on the Home', () => {
  it('+ New space opens New space', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    const button = view.getByTestId('coach-welcome-new-space');
    expect(button.props.accessibilityLabel).toBe('New space');
    expect(button.props.accessibilityRole).toBe('button');
    await act(async () => { fireEvent.press(button); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityNewSpace');
  });

  // One mount per case: a second mount inside one case leaves the first navigation container behind for the next case.
  it.each([
    ['on: its chat', true, { name: 'CommunitySpaceChat', params: { cohortId: uuid(12) } }],
    ['off: its page', false, { name: 'CoachCommunityCohortDetail', params: { cohortId: uuid(12), cohortName: 'Everyone' } }],
  ])('R5: a space\'s name opens as on the Home, communitySpaceChat %s', async (_what, chat, route) => {
    mockFlags.communitySpaceChat = chat;
    serve(base());
    const view = await mount();
    await welcome(view);
    await act(async () => { fireEvent.press(view.getByTestId(`coach-welcome-open-${uuid(12)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining(route));
  });
});

describe('W6: R4, each line follows the chat\'s own posting rule (kind announcement or coach posting: only you)', () => {
  it.each([
    ['an announcement space where all may post (the kind wins)', { kind: 'announcement', posting_policy: 'all' }, ONLY_YOU],
    ['a chat space where only the coach posts', { kind: 'chat', posting_policy: 'coach' }, ONLY_YOU],
    ['a chat space where all post', { kind: 'chat', posting_policy: 'all' }, EVERYONE],
    ['a chat space with no posting value', { kind: 'chat', posting_policy: undefined }, EVERYONE],
  ])('%s', async (_what, extra, line) => {
    serve(base({ '/community/cohorts': { cohorts: [space(21, 'Renamed', { ...extra, [DEFAULT_SPACE_FIELD]: true }), ALL] } }));
    const view = await mount();
    await welcome(view);
    const row = view.getByTestId(`coach-welcome-space-${uuid(21)}`);
    expect(within(row).getByText(line)).toBeTruthy();
    expect(within(row).queryByText(line === ONLY_YOU ? EVERYONE : ONLY_YOU)).toBeNull();
  });
});

describe('W7: the tag reads the server\'s default-space field; the list is the Home\'s', () => {
  it('no tag where the field is not true; a section is not listed; a provisional row has no Rename', async () => {
    const plain = space(22, 'Plain', { [DEFAULT_SPACE_FIELD]: false });
    const section = space(23, 'A section', { kind: 'section' });
    serve(base({ '/community/cohorts': { cohorts: [ANN, plain, section] } }));
    const view = await mount();
    await welcome(view);
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(11)}`)).getByText('Default space')).toBeTruthy();
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(22)}`)).queryByText('Default space')).toBeNull();
    expect(view.queryByText('A section')).toBeNull();
    await act(async () => {
      qc.setQueryData(coachCommunityKeys.cohorts(), (old: unknown[]) => [{ ...space(0, 'Food'), id: 'optimistic:Food' }, ...old]);
    });
    const pending = await waitFor(() => view.getByTestId('coach-welcome-space-optimistic:Food'));
    expect(within(pending).queryByText('Rename')).toBeNull();
    await act(async () => { fireEvent.press(view.getByTestId('coach-welcome-open-optimistic:Food')); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  });
});

describe('W8: R2, a return to the Home re-reads /community/me, so the card ends once the server says so', () => {
  it('the first open reads /me once; back from Space settings reads it again; without first_run the Home draws its list', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const first = meReads();
    expect(first).toBe(1);
    await act(async () => { fireEvent.press(view.getByTestId(`coach-welcome-rename-${uuid(12)}`)); });
    expect(meReads()).toBe(first);
    http['/community/me'] = ME;
    await act(async () => { ref.goBack(); });
    await waitFor(() => expect(meReads()).toBe(first + 1));
    await homeList(view);
    expect(view.queryByTestId('coach-welcome-card')).toBeNull();
  });

  it('a pull re-reads /me with the rest of the page', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const before = meReads();
    const scroll = view.getByTestId('coach-welcome-list');
    await act(async () => { scroll.props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(meReads()).toBe(before + 1));
  });
});

describe('W9: VoiceOver reads the page in the drawing\'s order, with the drawing\'s words', () => {
  it('card words, then each space (name, tag, line) and its Rename, then the rows, then the footer', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    expect(view.getByText('Your community is ready').props.accessibilityRole).toBe('header');
    const open = view.getByTestId(`coach-welcome-open-${uuid(11)}`);
    expect(open.props.accessibilityRole).toBe('button');
    expect(open.props.accessibilityLabel).toBe(`Announcements, Default space, ${ONLY_YOU}`);
    expect(view.getByTestId(`coach-welcome-open-${uuid(12)}`).props.accessibilityLabel).toBe(`Everyone, Default space, ${EVERYONE}`);
    // B2: main's masthead Search button (CoachSearchButton) reads first, only while it draws: the app's switch and the
    // server's community_search, read from the flags query once it settles (off in the normal run, on under All switches on).
    await waitFor(() => expect(['success', 'error']).toContain(qc.getQueryState(featureFlagsKeys.all)?.status));
    const flags = (qc.getQueryData(featureFlagsKeys.all) as { flags?: Record<string, unknown> } | undefined)?.flags;
    const search = mockFlags.communitySearch === true && flags?.community_search === true;
    const order = () => view.getAllByRole('button').map((b) => b.props.testID as string).filter((id) => /^coach-(welcome|home)-/.test(id));
    await waitFor(() => expect(order()).toEqual([
      ...(search ? ['coach-home-search'] : []),
      `coach-welcome-open-${uuid(11)}`, `coach-welcome-rename-${uuid(11)}`,
      `coach-welcome-open-${uuid(12)}`, `coach-welcome-rename-${uuid(12)}`,
      'coach-home-reports', 'coach-home-inbox', 'coach-home-events',
      'coach-welcome-write', 'coach-welcome-new-space',
    ]));
  });

  it('every target is at least 44 pt tall', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    for (const id of [`coach-welcome-rename-${uuid(11)}`, `coach-welcome-open-${uuid(11)}`, 'coach-welcome-new-space']) {
      expect(Number(flat(view.getByTestId(id)).minHeight)).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('W10: the masthead stays the Home\'s', () => {
  it('first_run with no workspace answer still draws only what the reads give (the name falls back to Community)', async () => {
    serve(base({ [WS_URL]: axiosErr(500) }));
    const view = await mount();
    await welcome(view);
    await waitFor(() => expect(view.getByRole('header', { name: 'Community' })).toBeTruthy());
  });
});

describe('W11: B1, a coach-only space\'s line, drawn and spoken, follows Replies in threads (203-D72 op 1)', () => {
  // The server sends replies_enabled on every list row; the phone keeps it untyped (CoachCohort is a passthrough), so
  // the line reads it as Posting does: only the boolean false is off; true, null, another value or no field read as on.
  const SHORT = 'Only you post. Members react.';
  const ANN_ID = uuid(11);
  const CHAT_ID = uuid(21);
  const COACH_CHAT = space(21, 'Coach notes', { posting_policy: 'coach', [DEFAULT_SPACE_FIELD]: true });
  it.each([
    ['announcements, replies off', ANN_ID, { [REPLIES_FIELD]: false }, SHORT],
    ['a chat where only the coach posts, replies off', CHAT_ID, { [REPLIES_FIELD]: false }, SHORT],
    ['announcements, replies on', ANN_ID, { [REPLIES_FIELD]: true }, ONLY_YOU],
    ['announcements, replies null', ANN_ID, { [REPLIES_FIELD]: null }, ONLY_YOU],
    ['announcements, no replies field', ANN_ID, {}, ONLY_YOU],
    ['announcements, replies the string "false"', ANN_ID, { [REPLIES_FIELD]: 'false' }, ONLY_YOU],
    ['a chat where all post, replies off', uuid(12), { [REPLIES_FIELD]: false }, EVERYONE],
    ['a chat where all post, replies on', uuid(12), { [REPLIES_FIELD]: true }, EVERYONE],
  ])('%s', async (_what, id, replies, line) => {
    const rows = [ANN, COACH_CHAT, ALL].map((c) => (c.id === id ? { ...c, ...replies } : c));
    serve(base({ '/community/cohorts': { cohorts: rows } }));
    const view = await mount();
    await welcome(view);
    const row = view.getByTestId(`coach-welcome-space-${id}`);
    expect(within(row).getByText(line)).toBeTruthy();
    for (const other of [SHORT, ONLY_YOU, EVERYONE].filter((l) => l !== line)) expect(within(row).queryByText(other)).toBeNull();
    const name = rows.find((c) => c.id === id)?.name;
    expect(view.getByTestId(`coach-welcome-open-${id}`).props.accessibilityLabel).toBe(`${name}, Default space, ${line}`);
  });

  it('a Replies-off save re-reads the list: the card stays up and the line and its label follow', async () => {
    serve(base({ '/community/cohorts': { cohorts: [{ ...ANN, [REPLIES_FIELD]: true }, ALL] } }));
    const view = await mount();
    await welcome(view);
    expect(within(view.getByTestId(`coach-welcome-space-${ANN_ID}`)).getByText(ONLY_YOU)).toBeTruthy();
    // What the save does (useCoachSpaceSettings.ts useSaveSpace): the server now says off; the coach's list reads again.
    http['/community/cohorts'] = { cohorts: [{ ...ANN, [REPLIES_FIELD]: false }, ALL] };
    await act(async () => { await qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); });
    await waitFor(() => expect(within(view.getByTestId(`coach-welcome-space-${ANN_ID}`)).getByText(SHORT)).toBeTruthy());
    expect(within(view.getByTestId(`coach-welcome-space-${ANN_ID}`)).queryByText(ONLY_YOU)).toBeNull();
    expect(view.getByTestId(`coach-welcome-open-${ANN_ID}`).props.accessibilityLabel).toBe(`Announcements, Default space, ${SHORT}`);
    expect(view.getByTestId('coach-welcome-card')).toBeTruthy();
  });
});

describe('LS-CCWM-2 probe: the card\'s line follows Who can post (203-D71 op 1), as the space chat on main does', () => {
  const SHORT = 'Only you post. Members react.';
  it.each([
    ['replies on', { posting_policy: 'all', [REPLIES_FIELD]: true }],
    ['replies off', { posting_policy: 'all', [REPLIES_FIELD]: false }],
  ])('an Announcements space set to All members, %s: "Everyone in the space can post.", drawn and spoken', async (_what, extra) => {
    serve(base({ '/community/cohorts': { cohorts: [{ ...ANN, ...extra }, ALL] } }));
    const view = await mount();
    await welcome(view);
    const row = view.getByTestId(`coach-welcome-space-${uuid(11)}`);
    expect(within(row).queryByText(ONLY_YOU)).toBeNull();
    expect(within(row).queryByText(SHORT)).toBeNull();
    expect(within(row).getByText(EVERYONE)).toBeTruthy();
    expect(view.getByTestId(`coach-welcome-open-${uuid(11)}`).props.accessibilityLabel).toBe(`Announcements, Default space, ${EVERYONE}`);
  });

  it.each([
    ['set to Only you', { posting_policy: 'coach' }],
    ['with no posting value (the kind\'s rule)', { posting_policy: undefined }],
  ])('control, an Announcements space %s keeps "Only you post."', async (_what, extra) => {
    serve(base({ '/community/cohorts': { cohorts: [{ ...ANN, ...extra }, ALL] } }));
    const view = await mount();
    await welcome(view);
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(11)}`)).getByText(ONLY_YOU)).toBeTruthy();
  });

  it('an All members save re-reads the list: the card stays up and the line follows', async () => {
    serve(base());
    const view = await mount();
    await welcome(view);
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(11)}`)).getByText(ONLY_YOU)).toBeTruthy();
    http['/community/cohorts'] = { cohorts: [{ ...ANN, posting_policy: 'all' }, ALL] };
    await act(async () => { await qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }); });
    await waitFor(() => expect(mockGet.mock.calls.filter(([url]) => url === '/community/cohorts').length).toBeGreaterThanOrEqual(2));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(view.getByTestId('coach-welcome-card')).toBeTruthy();
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(11)}`)).queryByText(ONLY_YOU)).toBeNull();
    expect(within(view.getByTestId(`coach-welcome-space-${uuid(11)}`)).getByText(EVERYONE)).toBeTruthy();
  });
});
