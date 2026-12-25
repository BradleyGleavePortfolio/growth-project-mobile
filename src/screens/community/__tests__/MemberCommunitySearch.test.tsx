/**
 * MEMBER-SEARCH-V2-M (#203-E145, OPERATOR RULING OR-1210-19; drawing S2_c10_search): a member's Community search opens
 * the c10 page coaches have, on search version 2 (COMMUNITY-SEARCH-BE, b#1273: GET /community/workspaces/:id/search
 * with view=groups), with SPACES, PEOPLE and MESSAGES for her word as the server sends them. Drawn by the real member
 * Community stack (CommunityNavigator) with every switch on ([R27]); the cases flip one switch at a time.
 *
 * Only the HTTP edge (services/api), the theme, icons (a host element carrying its props), the device store, the
 * signed-in member (with her coach), haptics, the one-time terms gate and the stack's other pages (labelled leaves)
 * are stubbed. Home and the CommunityFind route's own page are real. Ids, names and words are made up.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type NavigationContainerRefWithCurrent, type ParamListBase } from '@react-navigation/native';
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
// The signed-in member, Dana, whose coach is Kim (uuid 20).
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => ({ id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Dana Cruz', firstName: 'Dana', coach_id: '00000020-0000-4000-8000-000000000000' }),
}));
const mockHaptics = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), lightImpact: jest.fn() };
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: mockHaptics }));
jest.mock('../../../components/community/CommunityTermsGate', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
// Every other page of the stack is a labelled leaf (read from the navigator's own import lines). Home and the page the
// CommunityFind route draws stay real: version 1's CommunityFindScreen at the base, MemberCommunitySearchScreen after.
{
  const fs = jest.requireActual('fs');
  const path = jest.requireActual('path');
  const source: string = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'navigation', 'CommunityNavigator.tsx'), 'utf8');
  for (const match of source.matchAll(/^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm)) {
    const modulePath = match[1] as string;
    if (['/CommunityHomeScreen', '/CommunityFindScreen', '/MemberCommunitySearchScreen'].some((keep) => modulePath.endsWith(keep))) continue;
    const label = modulePath.split('/').pop() as string;
    jest.doMock(`../../../${modulePath}`, () => ({
      __esModule: true,
      default: function Screen() { return require('react').createElement(require('react-native').Text, null, label); },
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CommunityNavigator = require('../../../navigation/CommunityNavigator').default;
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
const { forestPop: fp } = require('../../../theme/tokens');
const { SERVER_FEATURE_FLAG_KEYS } = require('../../../api/featureFlagsApi');
const { refreshPostQueries, settleRemovedPost } = require('../../../hooks/useCommunity');
const { refreshVoiceQueries } = require('../../../hooks/voiceQueryKeys');
const { communitySearchKeys, purgeSavedVoiceSearches } = require('../../../hooks/useCommunitySearch');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const COHORT = uuid(2);
const DANA = uuid(10);
const KIM = uuid(20);
const AVERY = uuid(31);
const JO = uuid(32);
const CREATED = '2026-11-08T17:00:00.000Z';
const SEARCH_URL = `/community/workspaces/${WS}/search`;
/** GET /community/me for a member (community-me.dto.ts): DMs on unless a case turns the server's switch off. */
const ME = {
  feature_flag_state: 'enabled', workspace_id: WS,
  membership: { id: uuid(30), role: 'client', notify_level: 'live', dm_enabled_effective: true, last_read_message_at: null, joined_at: CREATED },
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false },
};
const ME_DM_OFF = { ...ME, flags: { ...ME.flags, community_dm: false } };
// The community is off for her: /community/me answers, with no workspace.
const ME_OFF = { ...ME, feature_flag_state: 'disabled', workspace_id: null, membership: null };
// Every server switch the phone reads is on ([R27]); a case turns community_search off.
const FLAGS = (on: boolean) => ({
  flags: { ...Object.fromEntries((SERVER_FEATURE_FLAG_KEYS as readonly string[]).map((k) => [k, true])), community_search: on },
  evaluated_at: '2026-12-01T12:00:00.000Z',
});
/** Her Home (SpaceTree's reads): one space, and her coach. */
const HOME = {
  '/community/cohorts': { feature_flag_state: 'enabled', cohorts: [{ id: COHORT, workspace_id: WS, name: 'Everyone', is_default: true, kind: 'chat',
    posting_policy: 'all', visibility: 'clients', description: null, member_count: 18, my_role: 'client', unread_count: 0 }] },
  '/v1/clients/me/coach': { id: KIM, name: 'Kim Lee' },
  '/messages/unread-count': { total: 0 },
  '/messages': {},
};
// The phone's clock is pinned in the cases that read times: Tuesday 1 December 2026, 14:00 in the phone's zone.
const TODAY_0802 = new Date(2026, 11, 1, 8, 2).toISOString();
const LAST_MONDAY = new Date(2026, 10, 30, 17, 40).toISOString();
/** Version 2 as the server sends it to a member: names by its full-name rule (a first name here), her coach in PEOPLE. */
const RESULT = {
  version: 2,
  query: 'breakfast',
  spaces: [{ id: uuid(21), name: 'Food questions', kind: 'chat', visibility: 'package', memberCount: 18 }],
  people: [
    { id: AVERY, name: 'Avery', isCoach: false, spaceId: uuid(22), spaceName: 'Everyone' },
    { id: KIM, name: 'Kim', isCoach: true, spaceId: uuid(22), spaceName: 'Everyone' },
  ],
  messages: [
    { id: uuid(41), spaceId: uuid(22), spaceName: 'Everyone', kind: 'text', author: { id: AVERY, name: 'Avery', isCoach: false },
      text: 'Does anyone have a high-protein breakfast that is not eggs?', highlights: [[32, 41]], parentMessageId: null, createdAt: TODAY_0802 },
    { id: uuid(42), spaceId: uuid(23), spaceName: 'Announcements', kind: 'text', author: { id: KIM, name: 'Kim', isCoach: true },
      text: 'Aim for about 30 g of protein at breakfast.', highlights: [[33, 42]], parentMessageId: null, createdAt: LAST_MONDAY },
  ],
  nextCursor: null,
  tookMs: 12,
};
const NONE = { ...RESULT, spaces: [], people: [], messages: [] };
// A Hall post a coach removed (REMOVED-BY-M3's placeholder), for main's settleRemovedPost.
const REMOVED_POST = {
  id: uuid(51), workspace_id: WS, cohort_id: null, author_user_id: AVERY, author_name: 'Avery', title: null, body: null,
  scope: 'hall', type: 'text', pinned: false, created_at: TODAY_0802, updated_at: TODAY_0802, deleted: true, reactions: [],
  removed_at: TODAY_0802, removed_by: { role: 'coach', user_id: KIM, name: 'Kim' },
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
  '/community/me': ME, '/me/feature-flags': FLAGS(true), [`/community/workspaces/${WS}/dms`]: { threads: [] }, ...HOME, ...extra,
});
const searchCalls = () => mockGet.mock.calls.filter(([url]) => url === SEARCH_URL);
const meReads = () => mockGet.mock.calls.filter(([url]) => url === '/community/me').length;

const Root = createNativeStackNavigator();
// A fresh container ref per mount: a case that draws the stack twice never reads the first container.
let ref: NavigationContainerRefWithCurrent<ParamListBase> = createNavigationContainerRef<ParamListBase>();
let qc: QueryClient;
const Probe = ({ label }: { label: string }) => <Text>{label}</Text>;
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity } } });
  ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen name="Messages">{() => <Probe label="messages-tab" />}</Root.Screen>
          <Root.Screen name="CommunityStack" component={CommunityNavigator} />
        </Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ref.isReady()).toBe(true));
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CommunityTab' }); });
  return view;
}
type View = Awaited<ReturnType<typeof mount>>;
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
/** Her cached search reads, found by what they hold (a version 2 page), whatever their key. */
const memberPages = () => qc.getQueryCache().getAll()
  .filter((q) => (q.state.data as { pages?: Array<{ version?: unknown }> } | undefined)?.pages?.[0]?.version === 2);
/** Types a word into the field the route draws (past the 300 ms wait): the version 2 page's field, or version 1's at
 * the base, so a red case shows the read that page made. */
async function typeWord(view: View, word: string) {
  const field = await waitFor(() => view.queryByTestId('member-search-input') ?? view.getByTestId('community-search-input'));
  await act(async () => { fireEvent.changeText(field, word); });
  await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
}
/** Opens Search from her Home's search button and types a word. */
async function openAndType(view: View, word = 'breakfast') {
  const button = await waitFor(() => view.getByTestId('community-home-search'));
  await act(async () => { fireEvent.press(button); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CommunityFind'));
  await typeWord(view, word);
}
/** Opens the CommunityFind route itself (as a link would), for the cases where her Home has no button to tap. */
async function openRoute(view: View, word: string) {
  await act(async () => { ref.navigate('CommunityStack', { screen: 'CommunityFind' }); });
  await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CommunityFind'));
  await typeWord(view, word);
}
/** Her Search page only (her Home stays drawn under it, with its own Spaces and names). */
const page = (view: View) => within(view.getByTestId('member-search'));
/** A person row that is not a button: no role, no tap, nothing opened. */
function notAButton(view: View, id: string) {
  const person = view.getByTestId(`member-search-person-${id}`);
  expect(person.props.accessibilityRole).not.toBe('button');
  expect(person.props.onPress).toBeUndefined();
  expect(person.props.onClick).toBeUndefined();
}

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  useBlockedUsersStore.setState({ blocked: [] });
});

describe('M1: her Home search button opens search version 2', () => {
  it('M1a the Home search button opens the version 2 page: one GET .../search with view groups for the typed word, never a version 1 read', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(searchCalls().length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(searchCalls().map(([, cfg]) => cfg?.params)).toEqual([{ q: 'breakfast', view: 'groups' }]);
    await waitFor(() => expect(view.getByTestId(`member-search-space-${uuid(21)}`)).toBeTruthy());
    expect(view.getByTestId('member-search-back').props.accessibilityLabel).toBe('Back');
    expect(view.getByTestId('member-search-input').props.accessibilityLabel).toBe('Search');
    expect(page(view).getByText('Cancel')).toBeTruthy();
    expect(searchCalls().every(([, cfg]) => cfg?.params?.view === 'groups')).toBe(true);
    await act(async () => { fireEvent.press(view.getByTestId('member-search-cancel')); });
    expect(ref.getCurrentRoute()?.name).toBe('CommunityTab');
  });

  it('M1b the server\'s search switch off: Search is not available right now., and no search read', async () => {
    serve(base({ '/me/feature-flags': FLAGS(false), [SEARCH_URL]: RESULT }));
    const view = await mount();
    const button = await waitFor(() => view.getByTestId('community-home-search'));
    await act(async () => { fireEvent.press(button); });
    await waitFor(() => expect(ref.getCurrentRoute()?.name).toBe('CommunityFind'));
    await waitFor(() => expect(mockGet.mock.calls.some(([url]) => url === '/me/feature-flags')).toBe(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(view.getByText('Search is not available right now.')).toBeTruthy();
    expect(view.getAllByText('Search').length).toBeGreaterThan(0);
    // A field that is drawn anyway is typed into: still no search read.
    const field = view.queryByTestId('member-search-input') ?? view.queryByTestId('community-search-input');
    if (field) {
      await act(async () => { fireEvent.changeText(field, 'breakfast'); });
      await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    }
    expect(view.getByText('Search is not available right now.')).toBeTruthy();
    expect(searchCalls()).toHaveLength(0);
  });

  it('M1c the app\'s search switch off: no Home button and no CommunityFind in the stack', async () => {
    mockFlags.communitySearch = false;
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await waitFor(() => expect(view.getByTestId(`space-row-${COHORT}`)).toBeTruthy());
    expect(view.queryByTestId('community-home-search')).toBeNull();
    expect(ref.getRootState().routes.find((r) => r.name === 'CommunityStack')?.state?.routeNames).not.toContain('CommunityFind');
    expect(searchCalls()).toHaveLength(0);
  });
});

describe('M2: the three groups, the word marked', () => {
  it('M2a SPACES, PEOPLE and MESSAGES as c10 draws them for a member; each name exactly as the server sent it (a first name stays a first name)', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`member-search-space-${uuid(21)}`)).toBeTruthy());
    expect(page(view).getAllByRole('header').map((h) => h.props.children)).toEqual(expect.arrayContaining(['Spaces', 'People', 'Messages']));
    const space = view.getByTestId(`member-search-space-${uuid(21)}`);
    expect(space.props.accessibilityLabel).toBe('Food questions, 18 members');
    expect(within(space).getByText('18 members')).toBeTruthy();
    expect(flat(space)).toEqual(expect.objectContaining({ minHeight: 56, paddingHorizontal: 16 }));
    // A person: the name as sent, never a name the phone made up (a first name stays a first name).
    const avery = view.getByTestId(`member-search-person-${AVERY}`);
    expect(avery.props.accessibilityLabel).toBe('Avery, Everyone');
    expect(within(avery).getByText('Avery')).toBeTruthy();
    expect(within(avery).getByText('A', { includeHiddenElements: true })).toBeTruthy();
    // Her coach is in PEOPLE: the coach's tile and the Coach word, spoken.
    const kim = view.getByTestId(`member-search-person-${KIM}`);
    expect(kim.props.accessibilityLabel).toBe('Kim, Coach, Everyone');
    expect(within(kim).getByText('Kim')).toBeTruthy();
    const said = view.getByTestId(`member-search-message-${uuid(41)}`);
    expect(said.props.accessibilityLabel).toContain('Avery, Everyone');
    expect(said.props.accessibilityLabel).toContain('Does anyone have a high-protein breakfast that is not eggs?');
    const coachSaid = view.getByTestId(`member-search-message-${uuid(42)}`);
    expect(within(coachSaid).getByText('Coach', { includeHiddenElements: true })).toBeTruthy();
    expect(coachSaid.props.accessibilityLabel).toContain('Kim, Coach, Announcements');
    const marks = view.getAllByTestId('member-search-mark');
    expect(marks.map((m) => m.props.children)).toEqual(['breakfast', 'breakfast']);
    expect(flat(marks[0])).toEqual(expect.objectContaining({ backgroundColor: fp.sage }));
    // No coach page id on her page.
    expect(view.queryAllByTestId(/^coach-search/)).toHaveLength(0);
  });

  it('M2b the server\'s ranges mark the words; a range past the end or out of order hides no word', async () => {
    const odd = { ...RESULT.messages[0], id: uuid(45), text: 'Breakfasts and breakfast', highlights: [[15, 24], [0, 10], [30, 40]] };
    serve(base({ [SEARCH_URL]: { ...RESULT, messages: [odd] } }));
    const view = await mount();
    await openAndType(view);
    const row = await waitFor(() => view.getByTestId(`member-search-message-${uuid(45)}`));
    expect(within(row).getAllByTestId('member-search-mark').map((m) => m.props.children)).toEqual(['Breakfasts', 'breakfast']);
    expect(row.props.accessibilityLabel).toContain('Breakfasts and breakfast');
  });
});

// Class-first ([R24]): how the member page differs from the coach page (each row's target, when a row is a button),
// one table: a space and a message (M3a), a person (M3b), her own coach (M3c), the off switches (M3d).
const M3: Array<[string, () => Promise<void>]> = [
  ['M3a a space opens its chat; a message opens its space chat at that message; a reply at its own row', async () => {
    const reply = { ...RESULT.messages[0], id: uuid(43), parentMessageId: uuid(40) };
    serve(base({ [SEARCH_URL]: { ...RESULT, messages: [...RESULT.messages, reply] } }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`member-search-space-${uuid(21)}`)).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByTestId(`member-search-space-${uuid(21)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(21) } }));
    await act(async () => { ref.goBack(); });
    await act(async () => { fireEvent.press(view.getByTestId(`member-search-message-${uuid(41)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(22), messageId: uuid(41) } }));
    await act(async () => { ref.goBack(); });
    await act(async () => { fireEvent.press(view.getByTestId(`member-search-message-${uuid(43)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(22), messageId: uuid(43) } }));
  }],
  ['M3b with DMs on, a person opens my plain text chat with her, her name on the thread (participantLabel)', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    const avery = await waitFor(() => view.getByTestId(`member-search-person-${AVERY}`));
    expect(avery.props.accessibilityRole).toBe('button');
    await act(async () => { fireEvent.press(avery); });
    expect(ref.getCurrentRoute()?.name).toBe('CommunityDmThread');
    expect(ref.getCurrentRoute()?.params).toStrictEqual({ recipientId: AVERY, participantLabel: 'Avery' });
  }],
  ['M3c my own coach opens my coach\'s thread with no label (the thread names my coach, as the DM list does)', async () => {
    // Jo is a coach too, but not hers: matched by id, never by isCoach.
    const jo = { id: JO, name: 'Jo', isCoach: true, spaceId: uuid(22), spaceName: 'Everyone' };
    serve(base({ [SEARCH_URL]: { ...RESULT, people: [...RESULT.people, jo] } }));
    const view = await mount();
    await openAndType(view);
    const kim = await waitFor(() => view.getByTestId(`member-search-person-${KIM}`));
    await act(async () => { fireEvent.press(kim); });
    expect(ref.getCurrentRoute()?.name).toBe('CommunityDmThread');
    expect(ref.getCurrentRoute()?.params).toStrictEqual({ recipientId: KIM });
    await act(async () => { ref.goBack(); });
    await act(async () => { fireEvent.press(view.getByTestId(`member-search-person-${JO}`)); });
    expect(ref.getCurrentRoute()?.params).toStrictEqual({ recipientId: JO, participantLabel: 'Jo' });
  }],
  ['M3d space chat off: a space opens its page and no message shows; DMs off (the app\'s switch, or the server\'s community_dm false in /community/me): a person is not a button', async () => {
    // Space chat off: the space opens through her Home's own opener (its page), and MESSAGES is not drawn.
    mockFlags.communitySpaceChat = false;
    serve(base({ [SEARCH_URL]: RESULT }));
    let view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`member-search-space-${uuid(21)}`)).toBeTruthy());
    expect(page(view).queryByText('Messages')).toBeNull();
    expect(view.queryAllByTestId(/^member-search-message-/)).toHaveLength(0);
    await act(async () => { fireEvent.press(view.getByTestId(`member-search-space-${uuid(21)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpace', params: { space: 'cohort', cohortId: uuid(21) } }));
    await view.unmount();
    mockFlags.communitySpaceChat = true;
    // DMs off by either switch: the row is drawn, never a button, and nothing opens.
    for (const off of ['app', 'server'] as const) {
      if (off === 'app') mockFlags.communityDm = false;
      serve(base({ '/community/me': off === 'server' ? ME_DM_OFF : ME, [SEARCH_URL]: RESULT }));
      view = await mount();
      await openAndType(view);
      await waitFor(() => expect(view.getByTestId(`member-search-person-${AVERY}`)).toBeTruthy());
      notAButton(view, AVERY);
      notAButton(view, KIM);
      expect(view.getByTestId(`member-search-person-${AVERY}`).props.accessibilityLabel).toBe('Avery, Everyone');
      await act(async () => { fireEvent.press(view.getByTestId(`member-search-person-${AVERY}`)); });
      expect(ref.getCurrentRoute()?.name).toBe('CommunityFind');
      await view.unmount();
      mockFlags.communityDm = true;
    }
  }],
];
describe('M3: every row opens its place (class-first: the member page\'s openers, one table)', () => {
  it.each(M3)('%s', async (_title, run) => { await run(); });
});

describe('M4: loading, nothing found, failed', () => {
  it('M4a loading: the skeleton spoken as Searching', async () => {
    serve(base({ [SEARCH_URL]: PENDING }));
    const view = await mount();
    await openAndType(view);
    const sk = await waitFor(() => view.getByTestId('member-search-loading'));
    expect(sk.props.accessibilityLabel).toBe('Searching');
    expect(sk.props.accessibilityState).toEqual({ busy: true });
    expect(page(view).queryByText('Spaces')).toBeNull();
  });

  it('M4b nothing found: No matches with the word', async () => {
    serve(base({ [SEARCH_URL]: NONE }));
    const view = await mount();
    await openAndType(view, 'kale');
    await waitFor(() => expect(view.getByTestId('member-search-none')).toBeTruthy());
    expect(page(view).getByText('No matches')).toBeTruthy();
    expect(page(view).getByText('Nothing matched “kale”. Try a different word.')).toBeTruthy();
    expect(page(view).queryByText('Spaces')).toBeNull();
  });

  it('M4c failed: the words and Try again; a failed retry ticks the error haptic', async () => {
    let fail = true;
    serve(base({ [SEARCH_URL]: () => (fail ? axiosErr(503) : RESULT) }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId('member-search-error')).toBeTruthy());
    expect(view.getByText('Search failed. Please try again.')).toBeTruthy();
    const before = searchCalls().length;
    await act(async () => { fireEvent.press(view.getByTestId('member-search-retry')); });
    await waitFor(() => expect(searchCalls().length).toBe(before + 1));
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    fail = false;
    await act(async () => { fireEvent.press(view.getByTestId('member-search-retry')); });
    await waitFor(() => expect(page(view).getByText('Food questions')).toBeTruthy());
    expect(mockHaptics.error).toHaveBeenCalledTimes(1);
  });

  it('M4d a 404 (no community she may search) shows the failed words, never No matches', async () => {
    serve(base({ [SEARCH_URL]: axiosErr(404) }));
    const view = await mount();
    await openAndType(view, 'kale');
    await waitFor(() => expect(view.getByTestId('member-search-error')).toBeTruthy());
    expect(view.getByText('Search failed. Please try again.')).toBeTruthy();
    expect(view.getByTestId('member-search-retry')).toBeTruthy();
    expect(view.queryByText('No matches')).toBeNull();
    expect(view.queryByTestId('member-search-none')).toBeNull();
    expect(searchCalls().length).toBeGreaterThan(0);
  });

  it('M4e a reply with a field the phone schema does not name fails closed to the failed words', async () => {
    const leaky = { ...RESULT, people: [{ ...RESULT.people[0], role: 'client' }] };
    serve(base({ [SEARCH_URL]: leaky }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId('member-search-error')).toBeTruthy());
    expect(view.getByText('Search failed. Please try again.')).toBeTruthy();
    expect(page(view).queryByText('Avery')).toBeNull();
    expect(page(view).queryByText('Food questions')).toBeNull();
  });

  it('M4f my community read failed, or answered with no community: a typed word shows the failed words, never No matches; Try again reads /community/me again', async () => {
    // Her community read fails: the failed words, no search read; Try again reads it again, then searches.
    let failing = true;
    serve(base({ '/community/me': () => (failing ? axiosErr(503) : ME), [SEARCH_URL]: RESULT }));
    let view = await mount();
    await openRoute(view, 'breakfast');
    await waitFor(() => expect(view.getByTestId('member-search-error')).toBeTruthy());
    expect(view.getByText('Search failed. Please try again.')).toBeTruthy();
    expect(view.queryByText('No matches')).toBeNull();
    expect(searchCalls()).toHaveLength(0);
    failing = false;
    let before = meReads();
    await act(async () => { fireEvent.press(view.getByTestId('member-search-retry')); });
    await waitFor(() => expect(view.getByText('Food questions')).toBeTruthy());
    expect(meReads()).toBeGreaterThan(before);
    await view.unmount();
    // It answers with no community: the same failed words and no search read; still off on the next read: the error
    // tick; on once more: Try again reads /community/me, then searches.
    let off = true;
    mockGet.mockClear();
    serve(base({ '/community/me': () => (off ? ME_OFF : ME), [SEARCH_URL]: RESULT }));
    view = await mount();
    await openRoute(view, 'kale');
    await waitFor(() => expect(view.getByTestId('member-search-error')).toBeTruthy());
    expect(view.queryByText('No matches')).toBeNull();
    expect(view.queryByTestId('member-search-none')).toBeNull();
    expect(searchCalls()).toHaveLength(0);
    before = meReads();
    await act(async () => { fireEvent.press(view.getByTestId('member-search-retry')); });
    await waitFor(() => expect(meReads()).toBeGreaterThan(before));
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    expect(view.getByText('Search failed. Please try again.')).toBeTruthy();
    expect(searchCalls()).toHaveLength(0);
    off = false;
    await act(async () => { fireEvent.press(view.getByTestId('member-search-retry')); });
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(searchCalls()[0][1]?.params).toEqual({ q: 'kale', view: 'groups' });
  });
});

describe('M5: KT-2, KT-10, KT-13', () => {
  it('KT-2: a person I block from another screen leaves PEOPLE and MESSAGES at once, with no new read', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`member-search-person-${AVERY}`)).toBeTruthy());
    const reads = searchCalls().length;
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: AVERY, displayName: 'Avery', blockedAt: '2026-12-01T12:00:00.000Z' }] }); });
    expect(view.queryByTestId(`member-search-person-${AVERY}`)).toBeNull();
    expect(view.queryByTestId(`member-search-message-${uuid(41)}`)).toBeNull();
    expect(page(view).queryByText('Does anyone have a high-protein', { exact: false })).toBeNull();
    expect(view.getByTestId(`member-search-message-${uuid(42)}`)).toBeTruthy();
    expect(view.getByTestId(`member-search-person-${KIM}`)).toBeTruthy();
    expect(searchCalls().length).toBe(reads);
  });

  it('M5b KT-10: more messages load at the end of the list, none twice', async () => {
    const page2 = { ...NONE, messages: [{ ...RESULT.messages[0], id: uuid(44), text: 'A breakfast burrito works.', highlights: [[2, 11]] }, RESULT.messages[1]], nextCursor: null };
    serve(base({ [SEARCH_URL]: (p?: Record<string, string>) => (p?.cursor === 'c2' ? page2 : { ...RESULT, nextCursor: 'c2' }) }));
    const view = await mount();
    await openAndType(view);
    const list = await waitFor(() => view.getByTestId('member-search-list'));
    await act(async () => { list.props.onEndReached?.({ distanceFromEnd: 0 }); });
    await waitFor(() => expect(view.getByTestId(`member-search-message-${uuid(44)}`)).toBeTruthy());
    expect(searchCalls().map(([, cfg]) => cfg.params.cursor)).toEqual([undefined, 'c2']);
    expect(searchCalls().every(([, cfg]) => cfg.params.view === 'groups')).toBe(true);
    expect(view.getAllByTestId(`member-search-message-${uuid(42)}`)).toHaveLength(1);
  });

  it('M5c KT-13: search results are never saved to the phone', async () => {
    serve(base({ [SEARCH_URL]: RESULT }));
    const view = await mount();
    await openAndType(view);
    await waitFor(() => expect(view.getByTestId(`member-search-space-${uuid(21)}`)).toBeTruthy());
    const saved = memberPages();
    expect(saved.length).toBeGreaterThan(0);
    for (const q of saved) expect(q.meta?.persist).toBe(false);
  });
});

describe('M6: her own key root', () => {
  it('M6 the member\'s results sit under their own key root, never Find\'s [\'community\',\'search\']: isPostSearchKey, isVoiceSearchKey and purgeSavedVoiceSearches never touch them', async () => {
    serve(base({ [SEARCH_URL]: { ...RESULT, query: 'post' } }));
    const view = await mount();
    await openAndType(view, 'post');
    await waitFor(() => expect(view.getByTestId(`member-search-space-${uuid(21)}`)).toBeTruthy());
    const pages = memberPages();
    expect(pages).toHaveLength(1);
    expect(pages[0].queryKey.slice(0, 2)).toEqual(['community', 'memberSearch']);
    expect(pages[0].queryKey).toEqual(['community', 'memberSearch', WS, 'post']);
    const before = pages[0].state.data;
    const reads = searchCalls().length;
    // Main's Find helpers match Find's key root by prefix; her read is never under it.
    expect(qc.getQueryCache().findAll({ queryKey: communitySearchKeys.all })).toHaveLength(0);
    expect(() => settleRemovedPost(qc, REMOVED_POST)).not.toThrow();
    await act(async () => { await refreshPostQueries(qc); });
    await act(async () => { await refreshVoiceQueries(qc); });
    expect(purgeSavedVoiceSearches(qc)).toBe(0);
    expect(memberPages()).toHaveLength(1);
    expect(memberPages()[0].state.data).toBe(before);
    expect(searchCalls()).toHaveLength(reads);
    expect(view.getByText('Food questions')).toBeTruthy();
  });
});
