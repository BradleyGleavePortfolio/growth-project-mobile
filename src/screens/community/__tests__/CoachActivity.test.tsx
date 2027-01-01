/**
 * COACH-COMMUNITY-ACTIVITY-M (203-D62, #203-E124): the Home and Activity switch in the coach's Community masthead
 * (C6CHAT-S-V2 k01), the Activity tab (c11, drawn for a client; the coach page uses the same layout) and its still
 * skeleton (s01). Drawn by the real coach Community stack with every switch on ([R27]); a case flips one switch.
 *
 * Only the HTTP edge (services/api), the theme, icons (a host element carrying its props), the device store, the
 * signed-in coach, haptics, the one-time terms gate and the stack's other pages (labelled leaves) are stubbed. The
 * server answers at COMMUNITY-ACTIVITY-BE's shape (b#1276 PLAN and community-activity.dto.ts: GET /community/me/activity
 * { filter, items, next_before, unread_count }, a row { id (the message), kind, created_at, unread, workspace_id,
 * space, message, thread_message_id, actor }; POST /community/me/activity/read).
 * Ids, names, words in the rows and counts are made up.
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
// FIX-CCAM-1 (the race case only): the space chat's leaf also marks the space read the way CommunitySpaceChatScreen
// does, through the real useSpaceChat markRead once its read cursor has answered.
const mockChatReads = { on: false };
function mockChatLeaf(label: string) {
  const R = require('react');
  const { Text: Label } = require('react-native');
  const Marker = ({ cohortId, messageId }: { cohortId: string; messageId: string }) => {
    const { useSpaceChat } = require('../../../components/community/space-chat/useSpaceChat');
    const chat = useSpaceChat(cohortId, 'coach-sam', true, true);
    const sent = R.useRef(false);
    R.useEffect(() => {
      if (sent.current || !chat.readCursor) return;
      sent.current = true;
      void chat.markRead(messageId);
    }, [chat, messageId]);
    return null;
  };
  return ({ route }: { route: { params: { cohortId: string; messageId?: string } } }) => R.createElement(R.Fragment, null,
    R.createElement(Label, null, label),
    mockChatReads.on && route.params.messageId ? R.createElement(Marker, { cohortId: route.params.cohortId, messageId: route.params.messageId }) : null);
}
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
    const chat = modulePath.endsWith('/CommunitySpaceChatScreen');
    jest.doMock(`../../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: chat ? mockChatLeaf(label) : () => require('react').createElement(require('react-native').Text, null, label),
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator = require('../../../navigation/CoachCommunityNavigator').default;
const { inboxRowTime } = require('../CoachCommunityInboxScreen');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore');
const { forestPop: fp } = require('../../../theme/tokens');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const ME = { feature_flag_state: 'enabled', workspace_id: WS, membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } };
const space = (n: number, name: string, extra: Record<string, unknown> = {}) => ({
  id: uuid(n), workspace_id: WS, name, member_count: 12, is_default: false, kind: 'chat', visibility: 'clients', unread_count: 0, ...extra,
});
const SPACES = [space(11, 'Announcements', { kind: 'announcement', is_default: true }), space(12, 'Everyone', { is_default: true })];
const ACTIVITY = '/community/me/activity';
const READ_ALL = '/community/me/activity/read';
const MAYA = uuid(301);
const RILEY = uuid(302);
const NOAH = uuid(303);
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
// A row as the server sends it; `cohort_id`, `cohort_name` and `excerpt` in extra fill its space and message.
const row = (n: number, kind: string, actor: { id: string; name: string; is_coach?: boolean }, extra: Record<string, unknown> = {}) => {
  const { cohort_id = uuid(12), cohort_name = 'Everyone', excerpt = `Words of row ${n}`, voice, ...rest } = extra;
  return {
    id: uuid(200 + n), kind, created_at: minutesAgo(n * 7), unread: true, workspace_id: WS,
    space: { id: cohort_id, name: cohort_name, kind: cohort_name === 'Announcements' ? 'announcement' : 'chat' },
    message: voice ? { kind: 'voice', excerpt: null, voice_duration_ms: 12_000 } : { kind: 'text', excerpt, voice_duration_ms: null },
    thread_message_id: kind === 'reply' ? uuid(400 + n) : null,
    actor: { is_coach: false, avatar_url: null, ...actor }, ...rest,
  };
};
const REPLY_MAYA = row(1, 'reply', { id: MAYA, name: 'Maya' }, { excerpt: 'Cottage cheese with fruit. Very filling.' });
const REPLY_NOAH = row(2, 'reply', { id: NOAH, name: 'Noah' }, { unread: false, created_at: new Date(Date.now() - 3 * 86_400_000).toISOString() });
const MENTION_RILEY = row(3, 'mention', { id: RILEY, name: 'Riley' }, { excerpt: 'What did you add to the oats?' });
/** A row's time as drawn: without "am" and "pm". */
const drawnTime = (iso: string): string => inboxRowTime(iso).replace(/ [ap]m$/, '');
const POST_SAM = row(4, 'announcement', { id: 'coach-sam', name: 'Sam', is_coach: true }, { cohort_id: uuid(11), cohort_name: 'Announcements', excerpt: 'Week 3 starts Monday' });
const page = (items: unknown[], extra: Record<string, unknown> = {}) => ({ filter: 'all', items, next_before: null, unread_count: items.filter((i) => (i as { unread: boolean }).unread).length, ...extra });

const axiosErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const PENDING = Symbol('pending');
type Config = { params?: Record<string, string> } | undefined;
type Answer = unknown | ((config: Config) => unknown);
let http: Record<string, Answer> = {};
function serve(answers: Record<string, Answer>) {
  http = answers;
  mockGet.mockImplementation(async (url: string, config?: Config) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = await (typeof a === 'function' ? (a as (c: Config) => unknown)(config) : a);
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const base = (activity: Answer, extra: Record<string, Answer> = {}) => ({
  '/community/me': ME, [`/community/workspaces/${WS}/dms`]: { threads: [] }, '/community/cohorts': { cohorts: SPACES },
  [ACTIVITY]: activity, ...extra,
});
const activityReads = (filter?: string) => mockGet.mock.calls.filter(([url, config]) => url === ACTIVITY && (!filter || (config as Config)?.params?.filter === filter));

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
const ready = async (view: View) => waitFor(() => expect(view.getByTestId('coach-home-new-space')).toBeTruthy());
const openActivity = async (view: View) => {
  await ready(view);
  await act(async () => { fireEvent.press(view.getByTestId('coach-home-tab-activity')); });
  return waitFor(() => view.getByTestId('coach-activity-list'));
};
const rowIds = (view: View) => view.queryAllByTestId(/^coach-activity-row-/).map((r) => r.props.testID.replace('coach-activity-row-', ''));

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) if (typeof mockFlags[k] === 'boolean') mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  useBlockedUsersStore.setState({ blocked: [] });
  mockChatReads.on = false;
});

describe('A1: the Home and Activity switch in the masthead (k01)', () => {
  it('a tab list on the deep band: Home first and selected on open, Activity beside it; the spaces show', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await ready(view);
    const list = view.getByTestId('coach-home-switch');
    expect(list.props.accessibilityRole).toBe('tablist');
    const home = view.getByTestId('coach-home-tab-home');
    const activity = view.getByTestId('coach-home-tab-activity');
    expect(home.props.accessibilityRole).toBe('tab');
    expect(home.props.accessibilityState).toEqual({ selected: true });
    expect(activity.props.accessibilityState).toEqual({ selected: false });
    expect(within(home).getByText('Home')).toBeTruthy();
    expect(within(activity).getByText('Activity')).toBeTruthy();
    // The track is the forest band and the selected pill is leaf; the selected word is ink, the other light.
    expect(flat(list).backgroundColor).toBe(fp.forest);
    expect(flat(view.getByTestId('coach-home-switch-pill')).backgroundColor).toBe(fp.leaf);
    expect(flat(within(home).getByText('Home')).color).toBe(fp.ink);
    expect(flat(within(activity).getByText('Activity')).color).toBe(fp.onDeepMuted);
    expect(view.getByTestId('coach-home-reports')).toBeTruthy();
  });

  it('Activity: a selection tick, Activity selected, the Activity tab in place of the spaces; Home brings the spaces back', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await openActivity(view);
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityState).toEqual({ selected: true });
    expect(view.queryByTestId('coach-home-new-space')).toBeNull();
    expect(view.queryByTestId('coach-home-reports')).toBeNull();
    // A tap on the tab that is already selected does nothing.
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-tab-activity')); });
    expect(mockHaptics.selection).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-tab-home')); });
    expect(mockHaptics.selection).toHaveBeenCalledTimes(2);
    await ready(view);
    expect(view.queryByTestId('coach-activity-list')).toBeNull();
  });
});

describe('A2: the count on the Activity segment', () => {
  it('the server\'s unread count in a leaf badge, and "Activity, 3 new" for a screen reader; no badge at none', async () => {
    serve(base(page([REPLY_MAYA, MENTION_RILEY, POST_SAM, REPLY_NOAH])));
    const view = await mount();
    await ready(view);
    const badge = await waitFor(() => view.getByTestId('coach-home-tab-activity-count'));
    expect(within(badge).getByText('3')).toBeTruthy();
    expect(flat(badge).backgroundColor).toBe(fp.leaf);
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 3 new');
    expect(view.getByTestId('coach-home-tab-home').props.accessibilityLabel).toBe('Home');
  });

  it('none unread: no badge and "Activity"; over 99: "99+"', async () => {
    serve(base(page([REPLY_NOAH])));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(activityReads('all').length).toBeGreaterThan(0));
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity');
    http[ACTIVITY] = page([REPLY_MAYA], { unread_count: 140 });
    await act(async () => { await view.getByTestId('coach-home-list').props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('99+')).toBeTruthy());
    // FIX-CCAM-1 (LO C3, ruling 7361380502): from 99 up the number is "99 or more" (the server caps its count at 99).
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 99 or more new');
  });

  it('a failed Activity read leaves only the number out: the switch, the rows and the spaces stay', async () => {
    serve(base(axiosErr(503)));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(activityReads().length).toBeGreaterThan(0));
    expect(view.getByTestId('coach-home-switch')).toBeTruthy();
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    expect(view.getByTestId('coach-home-reports')).toBeTruthy();
    expect(view.getAllByTestId(/^coach-home-space-/)).toHaveLength(2);
  });
});

describe('A3: the rows (c11)', () => {
  it('the server\'s order; who did what where, the letter, the excerpt and the time; a leaf dot only on an unread row', async () => {
    serve(base(page([MENTION_RILEY, POST_SAM, REPLY_MAYA, REPLY_NOAH])));
    const view = await mount();
    await openActivity(view);
    expect(rowIds(view)).toEqual([MENTION_RILEY.id, POST_SAM.id, REPLY_MAYA.id, REPLY_NOAH.id]);
    const r = (it: { id: string }) => view.getByTestId(`coach-activity-row-${it.id}`);
    expect(within(r(MENTION_RILEY)).getByText('Riley mentioned you in Everyone')).toBeTruthy();
    expect(within(r(POST_SAM)).getByText('Sam posted in Announcements')).toBeTruthy();
    expect(within(r(REPLY_MAYA)).getByText('Maya replied in a thread you are in')).toBeTruthy();
    expect(within(r(REPLY_NOAH)).getByText('Noah replied in a thread you are in')).toBeTruthy();
    expect(within(r(REPLY_MAYA)).getByText('Cottage cheese with fruit. Very filling.')).toBeTruthy();
    expect(within(r(REPLY_MAYA)).getByText('M', { includeHiddenElements: true })).toBeTruthy();
    expect(within(r(MENTION_RILEY)).getByText('R', { includeHiddenElements: true })).toBeTruthy();
    expect(within(r(REPLY_MAYA)).getByText(drawnTime(REPLY_MAYA.created_at))).toBeTruthy();
    expect(within(r(REPLY_NOAH)).getByText(drawnTime(REPLY_NOAH.created_at))).toBeTruthy();
    for (const it of [MENTION_RILEY, POST_SAM, REPLY_MAYA]) {
      const dot = within(r(it)).getByTestId(`coach-activity-dot-${it.id}`, { includeHiddenElements: true });
      expect(flat(dot)).toEqual(expect.objectContaining({ backgroundColor: fp.leaf, borderColor: fp.moss }));
    }
    expect(within(r(REPLY_NOAH)).queryByTestId(`coach-activity-dot-${REPLY_NOAH.id}`, { includeHiddenElements: true })).toBeNull();
    // A screen reader hears the row once: what happened, the excerpt, the time, and "new" while unread.
    expect(r(REPLY_MAYA).props.accessibilityRole).toBe('button');
    expect(r(REPLY_MAYA).props.accessibilityLabel).toBe(
      `Maya replied in a thread you are in, Cottage cheese with fruit. Very filling., ${inboxRowTime(REPLY_MAYA.created_at, new Date(), true)}, new`);
    expect(r(REPLY_NOAH).props.accessibilityLabel).toBe(
      `Noah replied in a thread you are in, Words of row 2, ${inboxRowTime(REPLY_NOAH.created_at, new Date(), true)}`);
  });

  it('a kind this build does not know, or a row without its space or person, is not drawn; the page still shows', async () => {
    serve(base(page([REPLY_MAYA, row(5, 'reaction', { id: RILEY, name: 'Riley' }), row(6, 'reply', { id: NOAH, name: 'Noah' }, { cohort_id: null }), { id: uuid(107), kind: 'reply' }, row(8, 'reply', { id: NOAH, name: ' ' })])));
    const view = await mount();
    await openActivity(view);
    expect(rowIds(view)).toEqual([REPLY_MAYA.id]);
  });

  it('a voice message has no excerpt: the row says who and where, and the time, with no second line', async () => {
    const VOICE = row(7, 'reply', { id: RILEY, name: 'Riley' }, { voice: true });
    serve(base(page([VOICE])));
    const view = await mount();
    await openActivity(view);
    const r = view.getByTestId(`coach-activity-row-${VOICE.id}`);
    expect(r.props.accessibilityLabel).toBe(`Riley replied in a thread you are in, ${inboxRowTime(VOICE.created_at, new Date(), true)}, new`);
    expect(within(r).queryByText(/Words of row/)).toBeNull();
  });
});

describe('A3b: as the goal picture coach_3_activity draws them (COMMUNITY-GOAL, Settled 11; today a read row is as heavy as a new one)', () => {
  it('a new row is bold and a read one is not; line 15 on 20, excerpt 14 on 20, time 13 on 18, tile 36, dot 10 in its edge, the time at the right', async () => {
    serve(base(page([MENTION_RILEY, REPLY_NOAH])));
    const view = await mount();
    await openActivity(view);
    const title = (it: { id: string }, text: string) => flat(within(view.getByTestId(`coach-activity-row-${it.id}`)).getByText(text));
    expect(title(MENTION_RILEY, 'Riley mentioned you in Everyone')).toEqual(expect.objectContaining({ fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 }));
    expect(title(REPLY_NOAH, 'Noah replied in a thread you are in')).toEqual(expect.objectContaining({ fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20 }));
    const said = within(view.getByTestId(`coach-activity-row-${MENTION_RILEY.id}`)).getByText('\u201cWhat did you add to the oats?\u201d');
    expect(flat(said)).toEqual(expect.objectContaining({ fontSize: 14, lineHeight: 20, color: fp.n700 }));
    expect(said.props.numberOfLines).toBe(2);
    expect(title(REPLY_NOAH, 'Words of row 2').fontSize).toBe(14); // only a mention is quoted
    expect(title(REPLY_NOAH, drawnTime(REPLY_NOAH.created_at))).toEqual(expect.objectContaining({ fontSize: 13, lineHeight: 18 }));
    const row = view.getByTestId(`coach-activity-row-${MENTION_RILEY.id}`);
    expect(flat(row)).toEqual(expect.objectContaining({ paddingVertical: 10, paddingHorizontal: 20, gap: 10 }));
    expect(flat(within(row).getByTestId(`coach-activity-dot-${MENTION_RILEY.id}`, { includeHiddenElements: true }))).toEqual(expect.objectContaining({ width: 12, height: 12, borderWidth: 1 })); // 10 inside the edge, as drawn
    expect(flat(within(row).getByText('R', { includeHiddenElements: true })).fontSize).toBe(15);
    // The time closes the row; it is no line of the words beside it.
    const parts = row.children as { props: { children?: unknown } }[];
    expect(parts[parts.length - 1].props.children).toBe(drawnTime(MENTION_RILEY.created_at));
  });

  it('a time of today reads "9:20" and "7:05", as drawn; a screen reader hears "9:20 am" and "7:05 pm"', async () => {
    const today = (h: number, m: number) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
    serve(base(page([{ ...MENTION_RILEY, created_at: today(19, 5) }, { ...REPLY_NOAH, created_at: today(9, 20) }])));
    const view = await mount();
    await openActivity(view);
    const riley = view.getByTestId(`coach-activity-row-${MENTION_RILEY.id}`);
    const noah = view.getByTestId(`coach-activity-row-${REPLY_NOAH.id}`);
    expect(within(riley).getByText('7:05')).toBeTruthy();
    expect(riley.props.accessibilityLabel).toMatch(/, 7:05 pm, new$/);
    expect(within(noah).getByText('9:20')).toBeTruthy();
    expect(noah.props.accessibilityLabel).toMatch(/, 9:20 am$/);
  });

  it('the chips are 34 high in a target of 44, 14 at 600, white with a thin line until picked', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await openActivity(view);
    expect(flat(view.getByTestId('coach-activity-chip-replies')).minHeight).toBeGreaterThanOrEqual(44);
    expect(flat(view.getByTestId('coach-activity-chip-replies-pill'))).toEqual(expect.objectContaining({ minHeight: 34, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1, backgroundColor: '#FFFFFF' }));
    expect(flat(within(view.getByTestId('coach-activity-chip-replies')).getByText('Replies'))).toEqual(expect.objectContaining({ fontFamily: 'Inter_600SemiBold', fontSize: 14 }));
  });

  it('nothing in it: "Nothing new", and no button', async () => {
    serve(base(page([])));
    const view = await mount();
    await openActivity(view);
    expect(view.getByText('Nothing new')).toBeTruthy();
    expect(view.queryByTestId('coach-activity-mark-all')).toBeNull();
    http[ACTIVITY] = page([REPLY_MAYA]);
    await act(async () => { await view.getByTestId('coach-activity-list').props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(rowIds(view)).toEqual([REPLY_MAYA.id]));
    expect(view.queryByText('Nothing new')).toBeNull();
  });

  it('the two tabs as drawn: words of 14 on 19, 44 high, the number 24 round 6 after the word', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await ready(view);
    const count = await waitFor(() => view.getByTestId('coach-home-tab-activity-count'));
    expect(flat(count)).toEqual(expect.objectContaining({ minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 6 }));
    expect(flat(view.getByTestId('coach-home-tab-activity'))).toEqual(expect.objectContaining({ minHeight: 44, gap: 6 }));
    expect(flat(within(view.getByTestId('coach-home-tab-activity')).getByText('Activity'))).toEqual(expect.objectContaining({ fontSize: 14, lineHeight: 19 }));
  });
});

describe('A4: the chips', () => {
  it('All activity first and selected; Replies reads the replies filter; Mentions stays hidden until mentions ship', async () => {
    const replies = page([REPLY_MAYA, REPLY_NOAH]);
    serve(base((c: Config) => (c?.params?.filter === 'replies' ? replies : page([MENTION_RILEY, REPLY_MAYA, REPLY_NOAH]))));
    const view = await mount();
    await openActivity(view);
    const all = view.getByTestId('coach-activity-chip-all');
    expect(within(all).getByText('All activity')).toBeTruthy();
    expect(all.props.accessibilityState).toEqual({ selected: true });
    expect(flat(view.getByTestId('coach-activity-chip-all-pill'))).toEqual(expect.objectContaining({ backgroundColor: fp.forest }));
    expect(view.queryByTestId('coach-activity-chip-mentions')).toBeNull();
    expect(view.queryByText('Mentions')).toBeNull();
    const repliesChip = view.getByTestId('coach-activity-chip-replies');
    expect(within(repliesChip).getByText('Replies')).toBeTruthy();
    expect(flat(view.getByTestId('coach-activity-chip-replies-pill'))).toEqual(expect.objectContaining({ borderColor: fp.sageLine }));
    expect(activityReads('all').length).toBeGreaterThan(0);
    await act(async () => { fireEvent.press(repliesChip); });
    expect(mockHaptics.selection).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(rowIds(view)).toEqual([REPLY_MAYA.id, REPLY_NOAH.id]));
    expect(activityReads('replies')).toHaveLength(1);
    expect(view.getByTestId('coach-activity-chip-replies').props.accessibilityState).toEqual({ selected: true });
    // The count on the segment stays the all-activity count.
    expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('2')).toBeTruthy();
  });

  it('a server that serves mentions (mentions: true) shows the Mentions chip between them, which reads the mentions filter', async () => {
    serve(base((c: Config) => (c?.params?.filter === 'mentions' ? page([MENTION_RILEY], { mentions: true }) : page([MENTION_RILEY, REPLY_MAYA], { mentions: true }))));
    const view = await mount();
    await openActivity(view);
    const chips = view.getAllByTestId(/^coach-activity-chip-[a-z]+$/).map((c) => c.props.testID);
    expect(chips).toEqual(['coach-activity-chip-all', 'coach-activity-chip-mentions', 'coach-activity-chip-replies']);
    await act(async () => { fireEvent.press(view.getByTestId('coach-activity-chip-mentions')); });
    await waitFor(() => expect(rowIds(view)).toEqual([MENTION_RILEY.id]));
    expect(activityReads('mentions')).toHaveLength(1);
  });
});

describe('A5: a tap opens the space chat at the message', () => {
  it('communitySpaceChat on: CommunitySpaceChat { cohortId, messageId }', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await openActivity(view);
    await act(async () => { fireEvent.press(view.getByTestId(`coach-activity-row-${REPLY_MAYA.id}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(12), messageId: REPLY_MAYA.id } }));
  });

  it('communitySpaceChat off (communityHomeV2 on): the space\'s page, CoachCommunityCohortDetail { cohortId, cohortName }', async () => {
    mockFlags.communitySpaceChat = false;
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await openActivity(view);
    await act(async () => { fireEvent.press(view.getByTestId(`coach-activity-row-${REPLY_MAYA.id}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CoachCommunityCohortDetail', params: { cohortId: uuid(12), cohortName: 'Everyone' } }));
  });
});

describe('A5b: a row about a reply opens the thread it is in (point 6 of the order; the server names the thread, thread_message_id)', () => {
  it('while the stack has no page for a thread: the space at the message, as before', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await openActivity(view);
    expect(ref.getRootState().routes.find((r) => r.name === 'CommunityStack')?.state?.routeNames).not.toContain('CommunitySpaceThread');
    await act(async () => { fireEvent.press(view.getByTestId(`coach-activity-row-${REPLY_MAYA.id}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(12), messageId: REPLY_MAYA.id } }));
  });

  it.each([
    ['a reply: the thread at that reply', REPLY_MAYA, 'CommunitySpaceThread', { cohortId: uuid(12), threadId: uuid(401), messageId: uuid(201) }],
    ['a mention outside a thread: the space at the message', MENTION_RILEY, 'CommunitySpaceChat', { cohortId: uuid(12), messageId: uuid(203) }],
  ])('once it has one (CHAT-THREAD-M): %s', async (_, item, name, params) => {
    serve(base(page([item])));
    qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity } } });
    const Tab = require('../CoachActivityTab').default;
    const view = await render(
      <QueryClientProvider client={qc}>
        <NavigationContainer ref={ref}>
          <Root.Navigator screenOptions={{ headerShown: false }}>
            <Root.Screen name="Home" component={Tab} />
            <Root.Screen name="CommunitySpaceChat">{() => <Probe label="the space" />}</Root.Screen>
            <Root.Screen name="CommunitySpaceThread">{() => <Probe label="the thread" />}</Root.Screen>
          </Root.Navigator>
        </NavigationContainer>
      </QueryClientProvider>,
    );
    const row = await waitFor(() => view.getByTestId(`coach-activity-row-${item.id}`));
    await act(async () => { fireEvent.press(row); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name, params }));
  });
});

describe('A6: Mark all as read', () => {
  it('under the rows while any is unread: a selection tick, one POST, and every dot and the count go at once', async () => {
    serve(base(page([MENTION_RILEY, REPLY_MAYA, REPLY_NOAH])));
    let answer: (v: unknown) => void = () => undefined;
    mockPost.mockImplementation(() => new Promise((r) => { answer = r; }));
    const view = await mount();
    await openActivity(view);
    const mark = view.getByTestId('coach-activity-mark-all');
    expect(within(mark).getByText('Mark all as read')).toBeTruthy();
    expect(mark.props.accessibilityRole).toBe('button');
    await act(async () => { fireEvent.press(mark); });
    expect(mockHaptics.selection).toHaveBeenCalledTimes(2);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0][0]).toBe(READ_ALL);
    // The POST has no answer yet. react-query draws a cache change on its next timer (notifyManager's setTimeout 0),
    // which act() can return before: wait for the page, still before any answer.
    await waitFor(() => expect(view.queryAllByTestId(/^coach-activity-dot-/, { includeHiddenElements: true })).toHaveLength(0));
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    expect(view.queryByTestId('coach-activity-mark-all')).toBeNull();
    expect(mockPost).toHaveBeenCalledTimes(1);
    http[ACTIVITY] = page([{ ...MENTION_RILEY, unread: false }, { ...REPLY_MAYA, unread: false }, REPLY_NOAH]);
    await act(async () => { answer({ data: { unread_count: 0 }, headers: {} }); });
    await waitFor(() => expect(view.queryAllByTestId(/^coach-activity-dot-/, { includeHiddenElements: true })).toHaveLength(0));
  });

  it('a failed mark puts the dots and the count back and ticks an error', async () => {
    serve(base(page([MENTION_RILEY, REPLY_MAYA])));
    mockPost.mockRejectedValue(axiosErr(503));
    const view = await mount();
    await openActivity(view);
    // The read after the refusal never answers, so only the phone's own copy can bring the dots back.
    http[ACTIVITY] = PENDING;
    await act(async () => { fireEvent.press(view.getByTestId('coach-activity-mark-all')); });
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(view.queryAllByTestId(/^coach-activity-dot-/, { includeHiddenElements: true })).toHaveLength(2));
    expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('2')).toBeTruthy();
    expect(view.getByTestId('coach-activity-mark-all')).toBeTruthy();
  });

  it('nothing unread: no Mark all as read', async () => {
    serve(base(page([REPLY_NOAH])));
    const view = await mount();
    await openActivity(view);
    expect(rowIds(view)).toEqual([REPLY_NOAH.id]);
    expect(view.queryByTestId('coach-activity-mark-all')).toBeNull();
  });
});

describe('A7: loading is the still skeleton (s01)', () => {
  it('the masthead while the spaces load: the tile, the name bar and the switch\'s track, still; no switch to press', async () => {
    serve(base(page([]), { '/community/cohorts': PENDING }));
    const view = await mount();
    await waitFor(() => view.getByTestId('coach-home-loading'));
    const track = view.getByTestId('coach-home-switch-loading');
    expect(flat(track)).toEqual(expect.objectContaining({ backgroundColor: fp.forest }));
    expect(view.queryByTestId('coach-home-switch')).toBeNull();
  });

  it('the Activity tab\'s first read: skeleton rows, "Loading your community", busy', async () => {
    serve(base(PENDING));
    const view = await mount();
    await ready(view);
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-tab-activity')); });
    const loading = await waitFor(() => view.getByTestId('coach-activity-loading'));
    expect(loading.props.accessibilityLabel).toBe('Loading your community');
    expect(loading.props.accessibilityState).toEqual({ busy: true });
    expect(view.queryByTestId('coach-activity-mark-all')).toBeNull();
  });
});

describe('A8: a failed read says so, with Try again', () => {
  it('the s03 words and Try again; Try again reads again; a second failure ticks an error; then the rows', async () => {
    serve(base(axiosErr(503)));
    const view = await mount();
    await ready(view);
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-tab-activity')); });
    await waitFor(() => view.getByTestId('coach-activity-error'));
    expect(view.getByText('Your community did not load. Check your connection, then try again.')).toBeTruthy();
    const before = activityReads('all').length;
    await act(async () => { fireEvent.press(view.getByTestId('coach-activity-retry')); });
    await waitFor(() => expect(mockHaptics.error).toHaveBeenCalledTimes(1));
    expect(activityReads('all').length).toBe(before + 1);
    http[ACTIVITY] = page([REPLY_MAYA]);
    await act(async () => { fireEvent.press(view.getByTestId('coach-activity-retry')); });
    await waitFor(() => expect(rowIds(view)).toEqual([REPLY_MAYA.id]));
    expect(view.queryByTestId('coach-activity-error')).toBeNull();
    expect(mockHaptics.error).toHaveBeenCalledTimes(1);
  });

  it('a pull reads the Activity again and keeps the rows when it fails', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    const list = await openActivity(view);
    http[ACTIVITY] = axiosErr(503);
    const before = activityReads('all').length;
    await act(async () => { await list.props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(activityReads('all').length).toBe(before + 1));
    expect(rowIds(view)).toEqual([REPLY_MAYA.id]);
    expect(view.queryByTestId('coach-activity-error')).toBeNull();
  });
});

describe('A9: page two', () => {
  it('the end of the list reads the next page with its cursor once; its rows follow; the count stays the server\'s', async () => {
    const second = page([REPLY_NOAH], { unread_count: 1 });
    serve(base((c: Config) => (c?.params?.before === 'c2' ? second : page([REPLY_MAYA], { next_before: 'c2' }))));
    const view = await mount();
    const list = await openActivity(view);
    await act(async () => { list.props.onEndReached?.(); });
    await waitFor(() => expect(rowIds(view)).toEqual([REPLY_MAYA.id, REPLY_NOAH.id]));
    expect(activityReads().filter(([, c]) => (c as Config)?.params?.before === 'c2')).toHaveLength(1);
    await act(async () => { list.props.onEndReached?.(); });
    expect(activityReads().filter(([, c]) => (c as Config)?.params?.before === 'c2')).toHaveLength(1);
    expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('1')).toBeTruthy();
  });

  it('the read asks for the filter and a page size, and never saves the Activity to the phone', async () => {
    serve(base(page([REPLY_MAYA])));
    const view = await mount();
    await openActivity(view);
    const [url, config] = activityReads('all')[0];
    expect(url).toBe(ACTIVITY);
    // Only keys the server reads: it answers 400 community.activity.invalid_query to any other (b#1276 spec).
    expect((config as Config)?.params).toEqual({ filter: 'all', limit: '20' });
    const queries = qc.getQueryCache().findAll().filter((q) => JSON.stringify(q.queryKey).includes('activity'));
    expect(queries.length).toBeGreaterThan(0);
    for (const q of queries) expect(q.meta).toEqual(expect.objectContaining({ persist: false }));
  });
});

describe('KT-2: Activity never shows or counts a person I block', () => {
  it('KT-2: a member I block from another screen leaves the Activity rows and the count at once, with no new read', async () => {
    serve(base(page([MENTION_RILEY, REPLY_MAYA, REPLY_NOAH])));
    const view = await mount();
    await openActivity(view);
    expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('2')).toBeTruthy();
    const reads = activityReads().length;
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: MAYA, displayName: 'Maya', blockedAt: '2026-12-01T00:00:00Z' }] }); });
    expect(rowIds(view)).toEqual([MENTION_RILEY.id, REPLY_NOAH.id]);
    expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('1')).toBeTruthy();
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 1 new');
    expect(activityReads().length).toBe(reads);
  });

  it('KT-2: on the Home tab too, a block drops the unread rows of that person from the number before any re-read', async () => {
    serve(base(page([MENTION_RILEY, REPLY_MAYA])));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('2')).toBeTruthy());
    await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: RILEY, displayName: 'Riley', blockedAt: '2026-12-01T00:00:00Z' }, { id: MAYA, displayName: 'Maya', blockedAt: '2026-12-01T00:00:00Z' }] }); });
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity');
  });
});

describe('LS-B1 (LS-COACH-COMMUNITY-ACTIVITY-M-1): back from a row it opened, the Activity reads again', () => {
  it('LS-B1: a row opened and read in its space chat loses its dot and the count on the way back, with no pull', async () => {
    // b#1276: a row is unread while it is newer than the person's read line in its space, so reading the space chat
    // reads its Activity rows. The fake server says so once the coach has opened the chat.
    let readInChat = false;
    serve(base(() => page([{ ...REPLY_MAYA, unread: !readInChat }, REPLY_NOAH])));
    const view = await mount();
    await openActivity(view);
    await waitFor(() => expect(view.getByTestId(`coach-activity-dot-${REPLY_MAYA.id}`)).toBeTruthy());
    expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('1')).toBeTruthy();
    await act(async () => { fireEvent.press(view.getByTestId(`coach-activity-row-${REPLY_MAYA.id}`)); });
    expect(ref.getCurrentRoute()?.name).toBe('CommunitySpaceChat');
    readInChat = true;
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
    await waitFor(() => expect(view.queryByTestId(`coach-activity-dot-${REPLY_MAYA.id}`)).toBeNull());
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity');
  });
});

describe('FIX-CCAM-1 (a) (LS-B1, ruling 7361380502): the Home switch\'s number reads again on the way back too', () => {
  it('a space opened from Home and read there takes its rows out of the number on the way back, with no pull', async () => {
    let readInChat = false;
    serve(base(() => page([{ ...MENTION_RILEY, unread: !readInChat }, { ...REPLY_MAYA, unread: !readInChat }, REPLY_NOAH])));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('2')).toBeTruthy());
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 2 new');
    const reads = activityReads('all').length;
    await act(async () => { fireEvent.press(view.getByTestId(`coach-home-space-${uuid(12)}`)); });
    expect(ref.getCurrentRoute()).toEqual(expect.objectContaining({ name: 'CommunitySpaceChat', params: { cohortId: uuid(12) } }));
    // Opening the page is not a read of the Activity: only coming back is.
    expect(activityReads('all').length).toBe(reads);
    readInChat = true;
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
    await waitFor(() => expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull());
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity');
    expect(activityReads('all').length).toBe(reads + 1);
  });
});

describe('FIX-CCAM-1 (b) (LO C2, ruling 7361380502): Mark all as read shows while the number is above 0 or any loaded row is unread', () => {
  it('only rows of a Mute-all space are unread (the server counts 0): no number, the dot, and Mark all as read reads them', async () => {
    // b#1276: a space on Mute all keeps its rows unread but leaves them out of unread_count.
    serve(base(page([MENTION_RILEY, REPLY_NOAH], { unread_count: 0 })));
    mockPost.mockResolvedValue({ data: { unread_count: 0 }, headers: {} });
    const view = await mount();
    await openActivity(view);
    expect(rowIds(view)).toEqual([MENTION_RILEY.id, REPLY_NOAH.id]);
    expect(view.getByTestId(`coach-activity-dot-${MENTION_RILEY.id}`, { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    const mark = view.getByTestId('coach-activity-mark-all');
    expect(within(mark).getByText('Mark all as read')).toBeTruthy();
    http[ACTIVITY] = page([{ ...MENTION_RILEY, unread: false }, REPLY_NOAH], { unread_count: 0 });
    await act(async () => { fireEvent.press(mark); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0][0]).toBe(READ_ALL);
    await waitFor(() => expect(view.queryAllByTestId(/^coach-activity-dot-/, { includeHiddenElements: true })).toHaveLength(0));
    expect(view.queryByTestId('coach-activity-mark-all')).toBeNull();
  });

  it('the number\'s read failed: on Replies with an unread row loaded, Mark all as read shows', async () => {
    serve(base((c: Config) => (c?.params?.filter === 'replies' ? page([REPLY_MAYA, REPLY_NOAH], { filter: 'replies' }) : axiosErr(503))));
    const view = await mount();
    await ready(view);
    await act(async () => { fireEvent.press(view.getByTestId('coach-home-tab-activity')); });
    await waitFor(() => view.getByTestId('coach-activity-error'));
    await act(async () => { fireEvent.press(view.getByTestId('coach-activity-chip-replies')); });
    await waitFor(() => expect(rowIds(view)).toEqual([REPLY_MAYA.id, REPLY_NOAH.id]));
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
    expect(view.getByTestId('coach-activity-mark-all')).toBeTruthy();
  });
});

describe('FIX-CCAM-1 (c) (LO C3, ruling 7361380502): the server caps its count at 99, so 99 is "99+"', () => {
  it('99: the badge draws "99+" and reads "Activity, 99 or more new"; 98: "98" and "Activity, 98 new"', async () => {
    serve(base(page([REPLY_MAYA], { unread_count: 99 })));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('99+')).toBeTruthy());
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 99 or more new');
    http[ACTIVITY] = page([REPLY_MAYA], { unread_count: 98 });
    await act(async () => { await view.getByTestId('coach-home-list').props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(within(view.getByTestId('coach-home-tab-activity-count')).getByText('98')).toBeTruthy());
    expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 98 new');
  });
});

describe('FIX-CCAM-1 race: Back while the space chat\'s read mark is still on its way', () => {
  it('the focus re-read answers before the server takes the read; the read mark settling reads the Activity again', async () => {
    const CHAT = uuid(12);
    let readInChat = false;
    serve(base(() => page([{ ...REPLY_MAYA, unread: !readInChat }, REPLY_NOAH]), {
      [`/community/cohorts/${CHAT}/messages`]: { messages: [], next_before: null },
      [`/community/cohorts/${CHAT}/read`]: { last_read_at: null, last_read_message_id: null },
    }));
    let land: () => void = () => undefined;
    mockPost.mockImplementation((url: string) => (url === `/community/cohorts/${CHAT}/read`
      ? new Promise((r) => { land = () => { readInChat = true; r({ data: {}, headers: {} }); }; })
      : Promise.resolve({ data: {}, headers: {} })));
    mockChatReads.on = true;
    const view = await mount();
    await openActivity(view);
    await act(async () => { fireEvent.press(view.getByTestId(`coach-activity-row-${REPLY_MAYA.id}`)); });
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(`/community/cohorts/${CHAT}/read`, { message_id: REPLY_MAYA.id }));
    const before = activityReads('all').length;
    await act(async () => { ref.goBack(); });
    expect(ref.getCurrentRoute()?.name).toBe('CoachCommunityHome');
    // The page reads again on focus and that read answers first: the server has not taken the read, so the dot stays.
    await waitFor(() => expect(activityReads('all').length).toBeGreaterThan(before));
    await waitFor(() => expect(qc.isFetching({ queryKey: ['community', 'activity'] })).toBe(0));
    expect(view.getByTestId(`coach-activity-dot-${REPLY_MAYA.id}`, { includeHiddenElements: true })).toBeTruthy();
    const afterFocus = activityReads('all').length;
    await act(async () => { land(); });
    await waitFor(() => expect(view.queryByTestId(`coach-activity-dot-${REPLY_MAYA.id}`, { includeHiddenElements: true })).toBeNull());
    expect(activityReads('all').length).toBeGreaterThan(afterFocus);
    expect(view.queryByTestId('coach-home-tab-activity-count')).toBeNull();
  });
});

describe('CLIENT-COMMUNITY-HOME-M: the coach\'s Activity follows what is new while the page stands open, by the client\'s rule', () => {
  it('a message in any space: the number and the rows rise with one read, and the wheel turns for a pull alone', async () => {
    const count = (n: number) => ({ ...ME, unread: { cohort_messages: n, dm_messages: 0, mentions: 0 } });
    serve(base(page([REPLY_MAYA]), { '/community/me': count(1) }));
    const view = await mount();
    await openActivity(view);
    await waitFor(() => expect(qc.isFetching({ queryKey: ['community'] })).toBe(0));
    const reads = activityReads().length;
    let answer: (v: unknown) => void = () => undefined;
    const slow = (items: unknown[]) => () => new Promise((r) => { answer = () => r(page(items)); });
    const wheel = () => view.getByTestId('coach-activity-list').props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
    http['/community/me'] = count(2);
    http[ACTIVITY] = slow([MENTION_RILEY, REPLY_MAYA]);
    await act(async () => { await qc.invalidateQueries({ queryKey: ['community', 'me'] }); });
    await waitFor(() => expect(activityReads().length).toBe(reads + 1));
    expect(wheel().refreshing).toBe(false);
    await act(async () => { answer(null); });
    await waitFor(() => expect(view.getByTestId('coach-home-tab-activity').props.accessibilityLabel).toBe('Activity, 2 new'));
    expect(rowIds(view)).toEqual([MENTION_RILEY.id, REPLY_MAYA.id]);
    await act(async () => { wheel().onRefresh(); });
    await waitFor(() => expect(wheel().refreshing).toBe(true));
    await act(async () => { answer(null); });
    await waitFor(() => expect(wheel().refreshing).toBe(false));
    expect(activityReads().length).toBe(reads + 2);
  });
});
