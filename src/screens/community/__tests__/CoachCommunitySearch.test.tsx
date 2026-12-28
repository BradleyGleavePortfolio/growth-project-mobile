/**
 * COACH-COMMUNITY-SEARCH-M (203-D62, #203-E124; drawings S2_k01_home's search button and S2_c10_search): the search
 * button in the coach's Community masthead opens Search across his community. Drawn by the real coach Community stack
 * with every switch on ([R27]); the cases flip one switch at a time.
 *
 * The server half is COMMUNITY-SEARCH-BE (b#1273: GET /community/workspaces/:id/search?view=groups answers version 2,
 * the three groups the page draws). These cases serve the version 2 shape its spec pins at 6f16117b (PLAN 7326094216);
 * when its CONTRACT comment lands the fixtures follow it and the PR says what changed.
 *
 * Only the HTTP edge (services/api), the theme, icons (a host element carrying its props), the device store, the signed-in
 * coach, haptics, the one-time terms gate and the stack's other pages (labelled leaves) are stubbed. Ids, names and words
 * are made up.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RemovablePost } from '../../../api/communityRemovedRows';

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
// The server's switches are this file's own GET /me/feature-flags answer (FLAGS below) in every job. The "All switches
// on" job answers that read all on unless a test file mocks featureFlagsApi itself (.github/all-switches-on/
// switchesOn.setup.js, ownMockWins.check.js), and the server switch-off case needs its own answer to be read.
jest.mock('../../../api/featureFlagsApi', () => jest.requireActual('../../../api/featureFlagsApi'));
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
    if (modulePath.endsWith('/CoachSpacesHomeScreen') || modulePath.endsWith('/CoachCommunitySearchScreen')) continue;
    const label = modulePath.split('/').pop() as string;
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
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
const { forestPop: fp } = require('../../../theme/tokens');
const { SERVER_FEATURE_FLAG_KEYS } = require('../../../api/featureFlagsApi');
const { refreshPostQueries, settleRemovedPost } = require('../../../hooks/useCommunity');
const { communitySearchKeys } = require('../../../hooks/useCommunitySearch');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const SEARCH_URL = `/community/workspaces/${WS}/search`;
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
// Every server switch the phone reads is on ([R27]); a case turns community_search off.
const FLAGS = (on: boolean) => ({
  flags: { ...Object.fromEntries((SERVER_FEATURE_FLAG_KEYS as readonly string[]).map((k) => [k, true])), community_search: on },
  evaluated_at: '2026-12-01T12:00:00.000Z',
});
const AVERY = uuid(31);
const SAM = 'coach-sam';
// The phone's clock is pinned in the cases that read times: Tuesday 1 December 2026, 14:00 in the phone's zone.
const TODAY_0802 = new Date(2026, 11, 1, 8, 2).toISOString();
const LAST_MONDAY = new Date(2026, 10, 30, 17, 40).toISOString();
const RESULT = {
  version: 2,
  query: 'breakfast',
  spaces: [{ id: uuid(21), name: 'Food questions', kind: 'chat', visibility: 'package', memberCount: 18 }],
  people: [{ id: AVERY, name: 'Avery', isCoach: false, spaceId: uuid(22), spaceName: 'Everyone' }],
  messages: [
    { id: uuid(41), spaceId: uuid(22), spaceName: 'Everyone', kind: 'text', author: { id: AVERY, name: 'Avery', isCoach: false },
      text: 'Does anyone have a high-protein breakfast that is not eggs?', highlights: [[32, 41]], parentMessageId: null, createdAt: TODAY_0802 },
    { id: uuid(42), spaceId: uuid(23), spaceName: 'Announcements', kind: 'text', author: { id: SAM, name: 'Sam', isCoach: true },
      text: 'Aim for about 30 g of protein at breakfast.', highlights: [[33, 42]], parentMessageId: null, createdAt: LAST_MONDAY },
  ],
  nextCursor: null,
  tookMs: 12,
};
const NONE = { ...RESULT, spaces: [], people: [], messages: [] };
// The community is off for this coach: /community/me answers, with no workspace (LS C3, LO N4).
const ME_OFF = { ...ME, feature_flag_state: 'disabled', workspace_id: null };
// A Hall post a coach removed (REMOVED-BY-M3's placeholder), for main's settleRemovedPost (LS C2).
const REMOVED_POST = {
  id: uuid(51), workspace_id: WS, cohort_id: null, author_user_id: AVERY, author_name: 'Avery', title: null, body: null,
  scope: 'hall', type: 'text', pinned: false, created_at: TODAY_0802, updated_at: TODAY_0802, deleted: true, reactions: [],
  removed_at: TODAY_0802, removed_by: { role: 'coach', user_id: SAM, name: 'Sam' },
} as unknown as RemovablePost;

const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const PENDING = Symbol('pending');
type Answer = unknown | ((params?: Record<string, string>) => unknown);
let http: Record<string, Answer> = {};
function serve(answers: Record<string, Answer>) {
  http = answers;
  mockGet.mockImplementation(async (url: string, config?: { params?: Record<string, string> }) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = typeof a === 'function' ? (a as (p?: Record<string, string>) => unknown)(config?.params) : a;
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const base = (extra: Record<string, Answer> = {}) => ({
  '/community/me': ME, '/me/feature-flags': FLAGS(true), [`/community/workspaces/${WS}/dms`]: { threads: [] },
  '/community/cohorts': { cohorts: [] }, ...extra,
});
const searchCalls = () => mockGet.mock.calls.filter(([url]) => url === SEARCH_URL);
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
/** The coach's cached search reads, found by what they hold (a version 2 page), whatever their key. */
const coachPages = () => qc.getQueryCache().getAll()
  .filter((q) => (q.state.data as { pages?: Array<{ version?: unknown }> } | undefined)?.pages?.[0]?.version === 2);
type Node = ReturnType<View['getByTestId']>;
const isHost = (n: Node) => typeof n.type === 'string';
const hostKids = (n: Node): Node[] => n.children.flatMap((c) => (typeof c === 'string' ? [] : isHost(c) ? [c] : hostKids(c)));
/** LO N2: the button sits at the right end of its masthead row: the row's own child that holds it has marginLeft
 * 'auto', or a child before it grows (flex). Read on the drawn (host) tree, so it holds for a spacer or a margin. */
function heldRight(button: Node): boolean {
  let row: Node | null = button.parent;
  while (row && !(isHost(row) && flat(row).flexDirection === 'row')) row = row.parent;
  if (!row) return false;
  const kids = hostKids(row);
  const holds = (k: Node) => { for (let n: Node | null = button; n; n = n.parent) if (n === k) return true; return false; };
  const at = kids.findIndex(holds);
  if (at < 0) return false;
  if (flat(kids[at]).marginLeft === 'auto') return true;
  return kids.slice(0, at).some((k) => Number(flat(k).flex ?? 0) > 0 || Number(flat(k).flexGrow ?? 0) > 0);
}
/** LO N2 at 320 pt (the renders' finding): the masthead row's children that cannot give way, with the row's gaps, fit
 * inside the row (the screen less the masthead's side padding), so the button is never pushed past the right edge.
 * A child gives way with flex or flexShrink; a width in % is of the row; a child with no width of its own (the
 * pressable's outer view) counts the first width drawn inside it. */
function fitsRow(button: Node, screen: number): boolean {
  let row: Node | null = button.parent;
  while (row && !(isHost(row) && flat(row).flexDirection === 'row')) row = row.parent;
  if (!row) return false;
  let pad = 0;
  for (let n: Node | null = row.parent; n; n = n.parent) if (isHost(n) && flat(n).paddingHorizontal != null) { pad = Number(flat(n).paddingHorizontal); break; }
  const inner = screen - 2 * pad;
  const widthOf = (k: Node): number => {
    const w = flat(k).width;
    if (typeof w === 'string' && w.endsWith('%')) return (inner * parseFloat(w)) / 100;
    if (typeof w === 'number') return w;
    for (const c of hostKids(k)) { const cw = widthOf(c); if (cw) return cw; }
    return 0;
  };
  const kids = hostKids(row);
  let sum = Number(flat(row).gap ?? 0) * (kids.length - 1);
  for (const k of kids) {
    const st = flat(k);
    if (Number(st.flex ?? 0) > 0 || Number(st.flexShrink ?? 0) > 0) continue;
    sum += widthOf(k);
  }
  return sum <= inner;
}
/** Opens Search from the masthead and types a word (past the 300 ms wait). */
async function openAndType(view: View, word = 'breakfast') {
  const button = await waitFor(() => view.getByTestId('coach-home-search'));
  await act(async () => { fireEvent.press(button); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunitySearch'));
  await act(async () => { fireEvent.changeText(view.getByTestId('coach-search-input'), word); });
  await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
}

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  useBlockedUsersStore.setState({ blocked: [] });
});

describe('S1: the search button in the masthead opens Search', () => {
  it('k01: a 44 pt button named Search on the deep band; c10: Back, the title, the field and Cancel', async () => {
    serve(base());
    const view = await mount();
    const button = await waitFor(() => view.getByTestId('coach-home-search'));
    expect(button.props.accessibilityLabel).toBe('Search');
    expect(button.props.accessibilityRole).toBe('button');
    expect(flat(button)).toEqual(expect.objectContaining({ width: 44, height: 44, borderRadius: 12, backgroundColor: fp.forest })); // goal picture coach_1_home
    await act(async () => { fireEvent.press(button); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CoachCommunitySearch'));
    expect(view.getByText('Search')).toBeTruthy();
    expect(view.getByTestId('coach-search-back').props.accessibilityLabel).toBe('Back');
    expect(view.getByTestId('coach-search-input').props.accessibilityLabel).toBe('Search');
    expect(view.getByText('Cancel')).toBeTruthy();
    // Nothing is read and nothing is drawn under the field until a word is typed.
    expect(searchCalls()).toHaveLength(0);
    expect(view.queryByText('Spaces')).toBeNull();
    await act(async () => { fireEvent.press(view.getByTestId('coach-search-cancel')); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
  });

  it('the server\'s search switch off: no button on the masthead', async () => {
    serve(base({ '/me/feature-flags': FLAGS(false) }));
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());
    expect(view.queryByTestId('coach-home-search')).toBeNull();
  });

  it('the app\'s search switch off: no button on the masthead and no Search page in the stack', async () => {
    mockFlags.communitySearch = false;
    serve(base());
    const view = await mount();
    await waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());
    expect(view.queryByTestId('coach-home-search')).toBeNull();
    expect(ref.getRootState().routes.find((r) => r.name === 'CommunityStack')?.state?.routeNames).not.toContain('CoachCommunitySearch');
  });
});

describe('S2: the three groups, the word marked', () => {
  it('one read for the typed word (view groups), then SPACES, PEOPLE and MESSAGES as c10 draws them', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view, 'breakf');
    await act(async () => { fireEvent.changeText(view.getByTestId('coach-search-input'), 'breakfast'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
    expect(searchCalls().map(([, cfg]) => cfg.params)).toEqual([
      expect.objectContaining({ q: 'breakf', view: 'groups' }),
      expect.objectContaining({ q: 'breakfast', view: 'groups' }),
    ]);
    expect(view.getAllByRole('header').map((h) => h.props.children)).toEqual(expect.arrayContaining(['Spaces', 'People', 'Messages']));
    const space = view.getByTestId(`coach-search-space-${uuid(21)}`);
    expect(space.props.accessibilityLabel).toBe('Food questions, 18 members');
    expect(within(space).getByText('18 members')).toBeTruthy();
    const person = view.getByTestId(`coach-search-person-${AVERY}`);
    expect(person.props.accessibilityLabel).toBe('Avery, Everyone');
    const avery = view.getByTestId(`coach-search-message-${uuid(41)}`);
    expect(avery.props.accessibilityLabel).toContain('Avery, Everyone');
    expect(avery.props.accessibilityLabel).toContain('Does anyone have a high-protein breakfast that is not eggs?');
    const coach = view.getByTestId(`coach-search-message-${uuid(42)}`);
    expect(within(coach).getByText('Coach', { includeHiddenElements: true })).toBeTruthy();
    expect(coach.props.accessibilityLabel).toContain('Sam, Coach, Announcements');
    // The server's ranges are marked in each message: the word itself, bold on the pale green fill.
    const marks = view.getAllByTestId('coach-search-mark');
    expect(marks.map((m) => m.props.children)).toEqual(['breakfast', 'breakfast']);
    expect(flat(marks[0])).toEqual(expect.objectContaining({ backgroundColor: fp.sage }));
  });

  it('a message from today shows its time, one from this week its day', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 1, 14, 0), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask'] });
    try {
      serve(base({ [SEARCH_URL]: RESULT }));
      const view = await mount();
      await openAndType(view);
      await waitFor(() => expect(view.getByTestId(`coach-search-message-${uuid(41)}`)).toBeTruthy());
      expect(within(view.getByTestId(`coach-search-message-${uuid(41)}`)).getByText('Everyone · 8:02')).toBeTruthy();
      expect(within(view.getByTestId(`coach-search-message-${uuid(42)}`)).getByText('Announcements · Mon')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('the server\'s ranges mark the words (a longer form too); a range past the end or out of order hides no word', async () => {
    const odd = { ...RESULT.messages[0], id: uuid(45), text: 'Breakfasts and breakfast', highlights: [[15, 24], [0, 10], [30, 40]] };
    serve(base({ [SEARCH_URL]: { ...RESULT, messages: [odd] } }));
    const view = await mount();
    await openAndType(view);
    const row = await waitFor(() => view.getByTestId(`coach-search-message-${uuid(45)}`));
    expect(within(row).getAllByTestId('coach-search-mark').map((m) => m.props.children)).toEqual(['Breakfasts', 'breakfast']);
    expect(row.props.accessibilityLabel).toContain('Breakfasts and breakfast');
  });
});

describe('S3: every row opens its place', () => {
  it('a space opens its chat; a message opens its space chat at the message; a reply at its own row (LS C1)', async () => {
    const reply = { ...RESULT.messages[0], id: uuid(43), parentMessageId: uuid(40) };
    serve(base({ [SEARCH_URL]: { ...RESULT, messages: [...RESULT.messages, reply] } }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`coach-search-space-${uuid(21)}`)).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByTestId(`coach-search-space-${uuid(21)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(21) } }));
    await act(async () => { ref.goBack(); });
    await act(async () => { fireEvent.press(view.getByTestId(`coach-search-message-${uuid(41)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(22), messageId: uuid(41) } }));
    await act(async () => { ref.goBack(); });
    await act(async () => { fireEvent.press(view.getByTestId(`coach-search-message-${uuid(43)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(22), messageId: uuid(43) } }));
  });

  it('a person opens my DM with her (the brief\'s rule)', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`coach-search-person-${AVERY}`)).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByTestId(`coach-search-person-${AVERY}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunityDmThread', params: { recipientId: AVERY, name: 'Avery' } }));
  });

  it('with the space chat off a space opens its page and no message is shown (their Report is in the chat); with DMs off a person is not a button (no dead tap)', async () => {
    mockFlags.communitySpaceChat = false;
    mockFlags.communityDm = false;
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`coach-search-space-${uuid(21)}`)).toBeTruthy());
    expect(view.queryByText('Messages')).toBeNull();
    expect(view.queryAllByTestId(/^coach-search-message-/)).toHaveLength(0);
    await act(async () => { fireEvent.press(view.getByTestId(`coach-search-space-${uuid(21)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachCommunityCohortDetail', params: { cohortId: uuid(21), cohortName: 'Food questions' } }));
    await act(async () => { ref.goBack(); });
    const person = view.getByTestId(`coach-search-person-${AVERY}`);
    expect(person.props.accessibilityRole).not.toBe('button');
    expect(person.props.onPress).toBeUndefined();
  });
});

describe('S4: loading, nothing found, failed', () => {
  it('loading: the skeleton, spoken as Searching, and no words', async () => {
    serve(base({ [SEARCH_URL]: PENDING }));
    const view = await mount();
    await openAndType(view);
    const sk = await waitFor(() => view.getByTestId('coach-search-loading'));
    expect(sk.props.accessibilityLabel).toBe('Searching');
    expect(sk.props.accessibilityState).toEqual({ busy: true });
    expect(view.queryByText('Spaces')).toBeNull();
  });

  it('nothing found: No matches, with the word', async () => {
    serve(base({ [SEARCH_URL]: NONE }));
    const view = await mount();
    await openAndType(view, 'kale');
    await waitFor(() => expect(view.getByText('No matches')).toBeTruthy());
    expect(view.getByText('Nothing matched “kale”. Try a different word.')).toBeTruthy();
    expect(view.queryByText('Spaces')).toBeNull();
  });

  it('failed: the words and Try again; Try again reads again; a failed retry ticks the error haptic', async () => {
    let fail = true;
    serve(base({ [SEARCH_URL]: () => (fail ? axiosErr(503) : RESULT) }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByText('Search failed. Please try again.')).toBeTruthy());
    const before = searchCalls().length;
    await act(async () => { fireEvent.press(view.getByTestId('coach-search-retry')); });
    await waitFor(() => expect(searchCalls().length).toBe(before + 1));
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    fail = false;
    await act(async () => { fireEvent.press(view.getByTestId('coach-search-retry')); });
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
    expect(mockHaptics.error).toHaveBeenCalledTimes(1);
  });

  it('my community read failed: the same failed words; Try again reads it again, then searches', async () => {
    let fail = true;
    serve(base({ '/community/me': () => (fail ? axiosErr(503) : ME), [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByText('Search failed. Please try again.')).toBeTruthy());
    expect(searchCalls()).toHaveLength(0);
    fail = false;
    await act(async () => { fireEvent.press(view.getByTestId('coach-search-retry')); });
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
  });
});

describe('S5: KT-2, KT-10, KT-13', () => {
  it('KT-2: a person I block from another screen leaves PEOPLE and MESSAGES at once, with no new read', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`coach-search-person-${AVERY}`)).toBeTruthy());
    const reads = searchCalls().length;
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: AVERY, displayName: 'Avery', blockedAt: '2026-12-01T12:00:00.000Z' }] }); });
    expect(view.queryByTestId(`coach-search-person-${AVERY}`)).toBeNull();
    expect(view.queryByTestId(`coach-search-message-${uuid(41)}`)).toBeNull();
    expect(view.queryByText('Does anyone have a high-protein')).toBeNull();
    expect(view.getByTestId(`coach-search-message-${uuid(42)}`)).toBeTruthy();
    // PEOPLE has nobody left, so its header goes too.
    expect(view.queryByText('People')).toBeNull();
    expect(searchCalls().length).toBe(reads);
  });

  it('KT-10: more messages load at the end of the list (the server\'s cursor), none twice', async () => {
    const page2 = { ...NONE, messages: [{ ...RESULT.messages[0], id: uuid(44), text: 'A breakfast burrito works.', highlights: [[2, 11]] }, RESULT.messages[1]], nextCursor: null };
    serve(base({ [SEARCH_URL]: (p?: Record<string, string>) => (p?.cursor === 'c2' ? page2 : { ...RESULT, nextCursor: 'c2' }) }));
    const view = await mount();
    await openAndType(view);
    const list = await waitFor(() => view.getByTestId('coach-search-list'));
    await act(async () => { list.props.onEndReached?.({ distanceFromEnd: 0 }); });
    await waitFor(() => expect(view.getByTestId(`coach-search-message-${uuid(44)}`)).toBeTruthy());
    expect(searchCalls().map(([, cfg]) => cfg.params.cursor)).toEqual([undefined, 'c2']);
    expect(view.getAllByTestId(`coach-search-message-${uuid(42)}`)).toHaveLength(1);
  });

  it('KT-13: search results are never saved to the phone', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
    const saved = coachPages();
    expect(saved.length).toBeGreaterThan(0);
    for (const q of saved) expect(q.meta?.persist).toBe(false);
  });
});

describe('S6: fix round 1 (OPERATOR RULING 7361035778)', () => {
  it('LS C2 (class-first): with a cached coach search for "post", settleRemovedPost does not throw and leaves the coach page as it was; Find\'s helpers never touch it', async () => {
    serve(base({ [SEARCH_URL]: { ...RESULT, query: 'post' } }));
    const view = await mount();
    await openAndType(view, 'post');
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
    const pages = coachPages();
    expect(pages).toHaveLength(1);
    const before = pages[0].state.data;
    const reads = searchCalls().length;
    // Main's Find helpers match Find's key root by prefix; the coach's read is never under it.
    expect(() => settleRemovedPost(qc, REMOVED_POST)).not.toThrow();
    await act(async () => { await refreshPostQueries(qc); });
    expect(coachPages()).toHaveLength(1);
    expect(coachPages()[0].state.data).toBe(before);
    expect(searchCalls()).toHaveLength(reads);
    expect(qc.getQueryCache().findAll({ queryKey: communitySearchKeys.all })).toHaveLength(0);
    expect(view.getByText('Food questions')).toBeTruthy();
  });

  it('LS C3 / LO N4: community off for this coach (/community/me answered, no workspace): a typed word shows main\'s failed words, never No matches; Try again reads /community/me again', async () => {
    let off = true;
    serve(base({ '/community/me': () => (off ? ME_OFF : ME), [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view, 'kale');
    await waitFor(() => expect(view.getByText('Search failed. Please try again.')).toBeTruthy());
    expect(view.queryByText('No matches')).toBeNull();
    expect(view.queryByTestId('coach-search-none')).toBeNull();
    expect(searchCalls()).toHaveLength(0);
    // Still off on the next read: the same failed words, the error tick, and no search read.
    const before = meReads();
    await act(async () => { fireEvent.press(view.getByTestId('coach-search-retry')); });
    await waitFor(() => expect(meReads()).toBeGreaterThan(before));
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    expect(view.getByText('Search failed. Please try again.')).toBeTruthy();
    expect(searchCalls()).toHaveLength(0);
    // On once more: Try again reads /community/me, then searches.
    off = false;
    await act(async () => { fireEvent.press(view.getByTestId('coach-search-retry')); });
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
    expect(searchCalls()).toHaveLength(1);
  });

  it('LO N2: while Home loads, the search button holds its place on the right (and stays there once the name lands)', async () => {
    serve(base({ '/community/cohorts': PENDING }));
    const loading = await mount();
    const button = await waitFor(() => loading.getByTestId('coach-home-search'));
    expect(loading.queryByTestId('coach-home-new-space')).toBeNull();
    expect(heldRight(button)).toBe(true);
    expect(fitsRow(button, 320)).toBe(true); // the loading name bar gives way, so the button stays on screen at 320 pt
    loading.unmount();
    serve(base());
    const loaded = await mount();
    await waitFor(() => expect(loaded.getByTestId('coach-home-new-space')).toBeTruthy());
    expect(heldRight(loaded.getByTestId('coach-home-search'))).toBe(true);
    expect(fitsRow(loaded.getByTestId('coach-home-search'), 320)).toBe(true);
  });
});
