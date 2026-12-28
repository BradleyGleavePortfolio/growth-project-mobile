// Review seat LS-CHAT-PIN-M-1, #1345 round 1. Not for a merge. 260 random plays on tags with lost answers, pings and lost reads: each
// case prints its counts and expects nothing; all were 0 at 1d46589478. The played server is CHATREACTIONSSpace's own, copied.
/**
 * CHAT-REACTIONS-M (the owner's goal pictures client_3_chat and coach_4_chat, 12-27; the drawings S2_c04_react and
 * S2_d2_announce): "I hold a message, tap Strong, and everyone sees it." The tags under a message, the six tiles in its hold
 * sheet, and what a tap does with the number while the server answers, refuses or is still being read.
 * The real screen, rows, sheets and hooks. Stood in: HTTP (with the server's own rule for a tap), the theme, the drawer,
 * storage, the player.
 */
import React from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../../../utils/authEvents';
import { colors, forestPop as fp } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { sessionGeneration } from '../../../services/sessionFence';
import { secureStorage } from '../../../services/secureStorage';

const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined,
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communitySpaceChat: true, communityVoiceNotes: true } }));
const mockNavigate = jest.fn();
let mockRoutes = ['CommunityTab', 'CommunitySpaceChat'];
const mockParams = { current: { cohortId: 'c-every' } };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: mockRoutes }) }),
  useRoute: () => ({ params: mockParams.current }),
  useIsFocused: () => true,
  StackActions: { popTo: (name: string) => ({ type: 'POP_TO', payload: { name } }) },
}));
jest.mock('../../../components/community/SpaceDrawer', () => {
  const { Text } = jest.requireActual('react-native');
  return { SpaceListButton: ({ testID = 'space-list-open' }: { testID?: string }) => <Text testID={testID}>list</Text> };
});
let mockUser: { id: string; role: string; name: string; coach_id: string | null };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ readBlockList: jest.fn(async () => undefined), useBlockedUsersHydration: () => undefined }));
jest.mock('react-native-safe-area-context', () => {
  const { createContext, createElement } = require('react');
  const { View } = require('react-native');
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };
  return {
    SafeAreaView: ({ children, style, testID }: { children?: unknown; style?: unknown; testID?: string }) => createElement(View, { style, testID }, children),
    SafeAreaInsetsContext: createContext(insets), useSafeAreaInsets: () => insets,
  };
});
const mockNet = { isOnline: true };
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockNet.isOnline, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
let mockRole = 'client';
let mockSpace: object = {};
jest.mock('../../../hooks/useCommunity', () => {
  const space = (id: string, name: string, extra: object) => ({ id, workspace_id: 'ws', name, is_default: false, kind: 'chat', visibility: 'clients', posting_policy: 'all', member_count: 24, my_role: mockRole, ...extra });
  return {
    useCommunityCohorts: () => ({ data: { feature_flag_state: 'on', cohorts: [
      space('c-every', 'Everyone', { is_default: true, kind: 'default', ...mockSpace }),
      space('c-ann', 'Announcements', { kind: 'announcement', posting_policy: 'coach', ...mockSpace }),
      space('c-open', 'Open gym', { visibility: 'public' }),
      space('c-open-ann', 'Open news', { kind: 'announcement', visibility: 'public', posting_policy: 'coach' }),
    ] }, isLoading: false, isError: false, refetch: jest.fn() }),
    useCommunityMe: () => ({ dataUpdatedAt: 0 }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
jest.mock('../../../components/community/VoiceNotePlayer', () => () => null);
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(), remove: jest.fn(async () => ({ deleted: true })) } }));
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => ({ items: [], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() }) }));
jest.mock('../../../components/community/VoiceRecordSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));

const Screen = require('../CommunitySpaceChatScreen').default;
const { queryClient: appClient } = require('../../../services/queryClient') as typeof import('../../../services/queryClient');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore') as typeof import('../../../store/blockedUsersStore');

const AT = '2026-10-22T10:05:00.000Z';
const SAM = { id: 'coach-1', name: 'Sam Rivera', is_coach: true };
const BEN = { id: 'u-2', name: 'Ben Hall', is_coach: false };
const ME = { id: 'me-1', name: 'Jordan Lee', is_coach: false };
const row = (id: string, by: typeof SAM, at = AT, extra: object = {}) => ({
  id, cohort_id: 'c-every', sender_user_id: by.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at, edited: false,
  deleted: false, parent_message_id: null, voice_note: null, sender: { ...by, avatar_url: null }, ...extra,
});
type Sign = { emoji: string; count: number; reacted_by_me: boolean };
const LIKE = '\u{1F44D}', STRONG = '\u{1F4AA}', CELEBRATE = '\u{1F389}', LAUGH = '\u{1F602}';
const sign = (emoji: string, count: number, mine = false): Sign => ({ emoji, count, reacted_by_me: mine });
/** What the server holds under each message (undefined: a server that does not send the key yet). */
let held: Record<string, unknown>;
let page: ReturnType<typeof row>[];
const served = () => page.map((m) => (m.id in held ? { ...m, reactions: held[m.id] } : m));
/** The server's own rule (community-reactions.service.ts): one of each sign for each person, the answer is the whole row. */
const answerOf = (url: string, emoji: string, on: boolean) => {
  const id = /messages\/([^/]+)\/reactions$/.exec(url)![1];
  const rows = held[id] as Sign[];
  const now = rows.find((x) => x.emoji === emoji);
  held[id] = (now ? rows.map((x) => (x !== now || x.reacted_by_me === on ? x : sign(emoji, x.count + (on ? 1 : -1), on)))
    : on ? [...rows, sign(emoji, 1, true)] : rows).filter((x) => x.count > 0);
  return { data: { target_type: 'message', target_id: id, reactions: held[id] } };
};
let hold: boolean;
let client: QueryClient;
let alert: jest.SpyInstance;

beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  appClient.clear();
  useBlockedUsersStore.setState({ blocked: [], userId: 'me-1', hydrated: true } as never);
  mockUser = { id: 'me-1', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' };
  mockRole = 'client';
  mockRoutes = ['CommunityTab', 'CommunitySpaceChat'];
  mockParams.current = { cohortId: 'c-every' };
  mockNet.isOnline = true;
  mockNavigate.mockReset();
  hold = false;
  mockSpace = {};
  page = [row('mine', ME, '2026-10-22T10:30:00.000Z'), row('sam', SAM, '2026-10-22T10:20:00.000Z'), row('ben', BEN)];
  held = { mine: [], sam: [sign(STRONG, 5), sign(LIKE, 2, true)], ben: [] };
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith('/messages')) return { data: [], headers: {} };
    if (url.endsWith('/members')) return { data: { members: [{ user_id: 'coach-1', display_name: 'Sam', role: 'coach' }, { user_id: 'me-1', display_name: 'Jordan', role: 'student' }], next_cursor: null } };
    if (url.endsWith('/read')) return { data: { last_read_at: null, last_read_message_id: null } };
    if (hold) return new Promise(() => undefined);
    return { data: { messages: served(), next_before: null } };
  });
  mockApi.post.mockReset().mockImplementation(async (url: string, body?: { emoji: string }) => (url.endsWith('/reactions') ? answerOf(url, body!.emoji, true) : { data: { ok: true } }));
  mockApi.delete.mockReset().mockImplementation(async (url: string, config?: { data: { emoji: string } }) => (url.endsWith('/reactions') ? answerOf(url, config!.data.emoji, false) : { data: {} }));
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); alert.mockRestore(); });

const open = (cohortId = 'c-every') => {
  mockParams.current = { cohortId };
  return render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
};
const asCoach = () => {
  mockRole = 'coach';
  mockUser = { id: 'coach-1', role: 'coach', name: 'Sam Rivera', coach_id: null };
  mockRoutes = ['CoachCommunityHome', 'CommunitySpaceChat', 'CoachCommunityCohortDetail'];
};
type R = Awaited<ReturnType<typeof open>>;
const hidden = { includeHiddenElements: true };
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
const press = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
const tag = (r: R, id: string, kind: string) => r.queryByTestId(`space-chat-reaction-${id}-${kind}`, hidden);
/** The words of a message's tags, in the order drawn. */
const tags = (r: R, id: string) => {
  const all = r.queryByTestId(`space-chat-reactions-${id}`, hidden);
  return all ? within(all).getAllByText(/./, hidden).map((t) => t.props.children as string) : null;
};
const tapTag = async (r: R, id: string, kind: string) => { await fireEvent.press(tag(r, id, kind)!); };
const tile = (r: R, kind: string) => r.queryByTestId(`space-chat-tile-${kind}`);
/** The taps as the server got them, in order. */
const wire = () => ([['post', true], ['delete', false]] as const).flatMap(([verb, on]) => mockApi[verb].mock.calls
  .map(([u, x], i) => ({ order: mockApi[verb].mock.invocationCallOrder[i], u: String(u), on, emoji: (on ? x : x?.data)?.emoji as string })))
  .filter((w) => w.u.endsWith('/reactions')).sort((a, b) => a.order - b.order).map(({ u, on, emoji }) => ({ u, on, emoji }));
const reads = () => mockApi.get.mock.calls.filter(([u]) => /cohorts\/[^/]+\/messages$/.test(String(u))).length;
const refresh = () => act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); await new Promise((go) => setTimeout(go, 0)); });
/** A promise answered by hand, for what is on its way. */
const later = <T,>() => { let go!: (v: T) => void; let no!: (e: unknown) => void; const wait = new Promise<T>((a, b) => { go = a; no = b; }); return { wait, go, no }; };
// Every sheet closes at once on Android; on an iPhone the Modal says so (its own test, below).
const was = Platform.OS;
let os = 'android';
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }); });
afterEach(() => { os = 'android'; });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => was }); });

const mineNow = (r: R, id: string, kind: string) => { const t = tag(r, id, kind); return !!t && (css(within(t).getByTestId('reaction-tag', hidden)) as { borderColor?: string }).borderColor === fp.forest; };
const play = async (pings: boolean, badReads: boolean, runs: number, base: number) => {
  let page1 = 0, wish1 = 0; const notes: string[] = [];
  for (let run = 0; run < runs; run += 1) {
    let s = (run + base) * 7919 + 13; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    const nap = (ms: number) => new Promise((go) => setTimeout(go, rnd() * ms));
    held = { mine: [], sam: [sign(STRONG, 5), sign(LIKE, 2, true)], ben: [] };
    mockApi.get.mockClear();
    const last: Record<string, { on: boolean; ok: boolean }> = {}; const wishes: Record<string, boolean> = {};
    const log: string[] = [];
    const react1 = async (url: string, emoji: string, on: boolean) => {
      await nap(12); const kind = rnd();
      if (kind < 0.12) { last[emoji] = { on, ok: false }; log.push(`refused ${on}`); throw new Error('refused'); }
      const a = answerOf(url, emoji, on); const gone = kind < 0.42; last[emoji] = { on, ok: !gone }; log.push(`${gone ? 'lost' : 'ok'} ${on}`);
      await nap(12); if (gone) throw new Error('lost'); return a;
    };
    mockApi.post.mockImplementation((url: string, b: { emoji: string }) => react1(url, b.emoji, true));
    mockApi.delete.mockImplementation((url: string, c: { data: { emoji: string } }) => react1(url, c.data.emoji, false));
    mockApi.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/read')) return { data: { last_read_at: null, last_read_message_id: null } };
      if (url.startsWith('/messages')) return { data: [], headers: {} };
      if (badReads && reads() > 1 && rnd() < 0.3) { await nap(6); throw new Error('read lost'); }
      const before = JSON.parse(JSON.stringify(served())); await nap(10); return { data: { messages: before, next_before: null } };
    });
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    const r = await open(); await r.findByTestId('space-chat-row-sam');
    for (let i = 0; i < 5; i += 1) {
      const kind = rnd() < 0.7 ? 'like' : 'strength'; const e = kind === 'like' ? LIKE : STRONG;
      if (!tag(r, 'sam', kind)) break;
      wishes[e] = !mineNow(r, 'sam', kind); log.push(`tap ${kind} ${wishes[e]}`);
      await tapTag(r, 'sam', kind);
      await act(async () => { await nap(16); });
      if (pings && rnd() < 0.5) await act(async () => { log.push('ping'); void client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    }
    await act(async () => { await new Promise((go) => setTimeout(go, 160)); });
    badReads = badReads && true;
    const lastGet = mockApi.get.getMockImplementation()!; void lastGet;
    const server = (held.sam as Sign[]).filter((x) => x.count > 0).map((x) => `${x.emoji}${x.count}${x.reacted_by_me ? '*' : ''}`).sort().join();
    const shown = (['like', 'strength'] as const).flatMap((k) => { const t = tag(r, 'sam', k); if (!t) return []; const words = tags(r, 'sam')!.find((w) => w.startsWith(k === 'like' ? 'Like' : 'Strong'))!; return [`${k === 'like' ? LIKE : STRONG}${words.split(' ')[1]}${mineNow(r, 'sam', k) ? '*' : ''}`]; }).sort().join();
    if (server !== shown) { page1 += 1; notes.push(`run ${run} page ${shown} server ${server} | ${log.join('; ')}`); }
    for (const e of Object.keys(wishes)) if (last[e]?.ok && (held.sam as Sign[]).some((x) => x.emoji === e && x.reacted_by_me && x.count > 0) !== wishes[e]) { wish1 += 1; notes.push(`run ${run} wish ${e} ${wishes[e]} not on the server | ${log.join('; ')}`); }
    for (const e of Object.keys(wishes)) if (!last[e] && wishes[e] !== (e === LIKE)) { wish1 += 1; notes.push(`run ${run} never sent ${e}`); }
    await r.unmount(); client.clear();
  }
  return { page1, wish1, notes };
};
describe('LS C1 play', () => {
  it.each([['lost answers', false, false, 100, 1], ['lost answers and pings', true, false, 100, 500], ['lost answers and lost reads', true, true, 60, 900]] as const)('%s', async (name, pings, bad, runs, base) => {
    const out = await play(pings, bad, runs, base);
    console.log(`C1 ${name}: page wrong ${out.page1}, wish wrong ${out.wish1} of ${runs}\n${out.notes.slice(0, 8).join('\n')}`);
  }, 200_000);
});
