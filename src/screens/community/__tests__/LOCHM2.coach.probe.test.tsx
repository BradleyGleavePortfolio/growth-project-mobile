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
import { AppState, StyleSheet, Text } from 'react-native';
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
    const value = typeof a === 'function' ? await (a as (c: Config) => unknown)(config) : a;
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


const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const label = (view: View) => view.getByTestId('coach-home-tab-activity').props.accessibilityLabel;
describe("LO round 2, the coach's Home at this head alone", () => {
  let n = 2, items: unknown[] = [], say: Array<(x: string) => void> = [], hold: Promise<void> | null = null;
  const start = async () => {
    n = 2; items = [MENTION_RILEY]; hold = null; say = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, f: (x: string) => void) => { say.push(f); return { remove: () => { say = say.filter((l) => l !== f); } }; }) as never);
    serve(base(async () => { if (hold) await hold; return page(items); }, { '/community/me': () => ({ ...ME, unread: { ...ME.unread, cohort_messages: n } }) }));
    const view = await mount();
    await ready(view);
    await waitFor(() => expect(label(view)).toBe('Activity, 1 new'));
    await settle();
    return view;
  };
  const ask = async () => { await act(async () => { await qc.invalidateQueries({ queryKey: ['community', 'me'] }); }); await settle(); };
  const app = async (...st: string[]) => { await act(async () => { for (const x of st) [...say].forEach((f) => f(x)); }); await settle(); };
  afterEach(() => { jest.restoreAllMocks(); });

  it('K1 up and down with the count, one read each, none when it stands still', async () => {
    const view = await start(); const r = activityReads().length;
    await ask(); expect(activityReads().length).toBe(r);
    n = 3; items = [REPLY_MAYA, MENTION_RILEY]; await ask();
    expect([label(view), activityReads().length]).toEqual(['Activity, 2 new', r + 1]);
    n = 0; items = [{ ...REPLY_MAYA, unread: false }]; await ask();
    expect([label(view), activityReads().length]).toEqual(['Activity', r + 2]);
  });
  it('K2 none behind another page; back from it one', async () => {
    const view = await start(); const r = activityReads().length;
    await act(async () => { ref.navigate('CommunityStack', { screen: 'CoachCommunityInbox' }); }); await settle();
    n = 3; items = [REPLY_MAYA, MENTION_RILEY]; await ask(); await app('background', 'active');
    expect(activityReads().length).toBe(r);
    await act(async () => { ref.goBack(); }); await settle();
    expect([label(view), activityReads().length]).toEqual(['Activity, 2 new', r + 1]);
  });
  it('K3 the app back: one read; a glance at the panels: none', async () => {
    const view = await start(); const r = activityReads().length;
    items = [REPLY_MAYA, MENTION_RILEY]; await app('inactive', 'active');
    expect(activityReads().length).toBe(r);
    await app('inactive', 'background', 'inactive', 'active');
    expect([label(view), activityReads().length]).toEqual(['Activity, 2 new', r + 1]);
  });
  it('K4 Activity open on Replies: the count moves, each list is read once', async () => {
    const view = await start(); await openActivity(view);
    await act(async () => { fireEvent.press(view.getByTestId('coach-activity-chip-replies')); }); await settle();
    const all = activityReads('all').length, rep = activityReads('replies').length;
    n = 3; items = [REPLY_MAYA, MENTION_RILEY]; await ask();
    expect([label(view), activityReads('all').length - all, activityReads('replies').length - rep]).toEqual(['Activity, 2 new', 1, 1]);
  });
  it('K5 a new message while Activity is open: the pull wheel does not turn by itself', async () => {
    const view = await start(); await openActivity(view); await settle();
    const wheel = () => view.getByTestId('coach-activity-list').props.refreshControl.props.refreshing;
    expect(wheel()).toBe(false);
    let go = () => {}; hold = new Promise((res) => { go = res; });
    n = 3; items = [REPLY_MAYA, MENTION_RILEY]; await ask();
    const during = wheel();
    await act(async () => { go(); hold = null; }); await settle();
    expect(rowIds(view).length).toBe(2);
    expect(during).toBe(false);
  });
});
