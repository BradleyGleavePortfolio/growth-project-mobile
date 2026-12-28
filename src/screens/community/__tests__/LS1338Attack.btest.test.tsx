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

const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((go) => setTimeout(go, 0)); });
const lost = { isAxiosError: true, message: 'Network Error' };
const MSGS = /cohorts\/[^/]+\/messages$/;
/** The next read of the space, answered by hand with what the server held when it ARRIVED (`arrive`). */
const slowRead = () => {
  const go = later<{ data: unknown }>(); const normal = mockApi.get.getMockImplementation()!; let snap: unknown;
  mockApi.get.mockImplementation((url: string, ...rest: unknown[]) => (MSGS.test(url) ? go.wait : normal(url, ...rest)));
  return { arrive: () => { snap = { messages: JSON.parse(JSON.stringify(served())), next_before: null }; mockApi.get.mockImplementation(normal); }, answer: () => go.go({ data: snap }) };
};

describe('LS #1338', () => {
  it('A1 a Like whose answer is lost, taken back meanwhile: what stands, what was sent, a tick', async () => {
    const tick = jest.spyOn(HapticService, 'error');
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    held.ben = [sign(LIKE, 1)]; await refresh();
    const first = later<never>();
    mockApi.post.mockImplementationOnce((url: string, b: { emoji: string }) => { answerOf(url, b.emoji, true); return first.wait; });
    await tapTag(r, 'ben', 'like'); await tapTag(r, 'ben', 'like');
    const wish = tags(r, 'ben');
    await act(async () => { first.no(lost); }); await settle();
    console.log('A1', JSON.stringify({ wish, page: tags(r, 'ben'), server: held.ben, wire: wire().map((w) => w.on), ticks: tick.mock.calls.length }));
    tick.mockRestore();
  });
  it('A2 on, then off with a lost answer, a read on its way', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    held.ben = [sign(LIKE, 1)]; await refresh();
    const one = later<{ data: unknown }>(); const two = later<never>();
    mockApi.post.mockImplementationOnce(() => one.wait);
    mockApi.delete.mockImplementationOnce((url: string, c: { data: { emoji: string } }) => { answerOf(url, c.data.emoji, false); return two.wait; });
    const read = slowRead();
    await act(async () => { void client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await tapTag(r, 'ben', 'like'); await tapTag(r, 'ben', 'like');
    await act(async () => { one.go(answerOf('/community/messages/ben/reactions', LIKE, true)); }); await settle();
    read.arrive();
    await act(async () => { two.no(lost); }); await settle(); await act(async () => { read.answer(); }); await settle();
    const after = tags(r, 'ben');
    await refresh(); await settle();
    console.log('A2', JSON.stringify({ after, server: held.ben, nextRead: tags(r, 'ben'), wire: wire().map((w) => w.on) }));
  });
  it('A3 a rolling release: a read by an old server (no key) while a tap is on its way', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const first = later<{ data: unknown }>(); mockApi.post.mockImplementationOnce(() => first.wait);
    await tapTag(r, 'sam', 'strength');
    const keep = held; held = {}; await refresh();
    expect(tags(r, 'sam')).toBeNull();
    held = keep;
    await act(async () => { first.go(answerOf('/community/messages/sam/reactions', STRONG, true)); }); await settle();
    expect(tags(r, 'sam')).toBeNull();
    await refresh(); await settle();
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
    await tapTag(r, 'sam', 'strength'); await settle();
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
  });
  it('A4 a tile pressed twice before the sheet is gone (Android): one request or a pair', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    const t = tile(r, 'fire')!;
    await act(async () => { t.props.onClick?.({ stopPropagation() {}, nativeEvent: {} }); t.props.onClick?.({ stopPropagation() {}, nativeEvent: {} }); }); await settle();
    console.log('A4', JSON.stringify({ page: tags(r, 'ben'), wire: wire().map((w) => w.on), sheet: !!r.queryByTestId('space-chat-sheet') }));
  });
  it('A5 the page is left while a tap is on its way; opened again at once, then refused', async () => {
    const tick = jest.spyOn(HapticService, 'error');
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const first = later<{ data: unknown }>(); mockApi.post.mockImplementationOnce(() => first.wait);
    await press(r, 'ben'); await fireEvent.press(tile(r, 'love')!);
    await r.unmount();
    const again = await open(); await again.findByTestId('space-chat-row-ben');
    await act(async () => { first.go(answerOf('/community/messages/ben/reactions', '\u2764\uFE0F', true)); }); await settle();
    expect(tags(again, 'ben')).toEqual(['Love 1']);
    const second = later<never>(); mockApi.delete.mockImplementationOnce(() => second.wait);
    await tapTag(again, 'ben', 'love');
    await again.unmount();
    await act(async () => { second.no(lost); }); await settle();
    const third = await open(); await third.findByTestId('space-chat-row-ben'); await settle();
    expect(tags(third, 'ben')).toEqual(['Love 1']);
    console.log('A5 ticks after the page was left', tick.mock.calls.length);
    tick.mockRestore();
  });
  it('A6 the space cannot be read just now (500), a tap lands: the count stands and the page is not closed or failed', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const normal = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, ...rest: unknown[]) => { if (MSGS.test(url)) throw { isAxiosError: true, response: { status: 500 } }; return normal(url, ...rest); });
    await refresh(); await settle();
    await tapTag(r, 'sam', 'strength'); await settle();
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
    expect(r.queryByTestId('space-chat-no-access')).toBeNull();
  });
  it('A7 older rows are loading when the answer comes: the tag stays, one of each row', async () => {
    const old = [row('old', BEN, '2026-10-20T10:00:00.000Z')]; held.old = [sign(LIKE, 1)];
    const more = later<{ data: unknown }>();
    const normal = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, cfg?: { params?: { before?: string } }) => {
      if (!MSGS.test(url)) return normal(url, cfg);
      return cfg?.params?.before ? more.wait : { data: { messages: served(), next_before: '2026-10-22T10:05:00.000Z' } };
    });
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await fireEvent(r.getByTestId('space-chat-list'), 'endReached', { distanceFromEnd: 0 });
    await press(r, 'ben'); await fireEvent.press(tile(r, 'clap')!); await settle();
    expect(tags(r, 'ben')).toEqual(['Clap 1']);
    await act(async () => { more.go({ data: { messages: old.map((m) => ({ ...m, reactions: held.old })), next_before: null } }); }); await settle();
    expect(tags(r, 'ben')).toEqual(['Clap 1']);
    expect(mockApi.get.mock.calls.some(([, c]) => (c as { params?: { before?: string } })?.params?.before)).toBe(true);
    expect(tags(r, 'old')).toEqual(['Like 1']);
    await tapTag(r, 'old', 'like'); await settle();
    expect(tags(r, 'old')).toEqual(['Like 2']);
  });
  it('A8 a tag, then a block of the person who wrote the message: nothing more is sent, no row comes back', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const first = later<{ data: unknown }>(); mockApi.post.mockImplementationOnce(() => first.wait);
    await press(r, 'ben'); await fireEvent.press(tile(r, 'love')!);
    await press(r, 'ben'); await fireEvent.press(tile(r, 'fire')!);
    page = page.filter((m) => m.id !== 'ben'); await refresh();
    await act(async () => { first.no({ isAxiosError: true, response: { status: 404 } }); }); await settle();
    expect(wire()).toHaveLength(1);
    expect(r.queryByTestId('space-chat-row-ben')).toBeNull();
  });
  it('A9 a voice note this person reported: no tags, no React; Block stays one hold away', async () => {
    page = [row('note', BEN, AT, { kind: 'voice', body: null, voice_note: { id: 'v-9', duration_ms: 9000, waveform_peaks: [0.2] } })]; held = { note: [sign(LIKE, 4)] };
    const { markVoiceNoteReported } = require('../../../components/community/voiceReportedStore') as { markVoiceNoteReported: (id: string) => void };
    const r = await open(); await r.findByTestId('space-chat-row-note');
    expect(tags(r, 'note')).toEqual(['Like 4']);
    await act(async () => { markVoiceNoteReported('v-9'); });
    expect(tags(r, 'note')).toBeNull();
    await press(r, 'note');
    expect(tile(r, 'like')).toBeNull();
    expect(r.getByLabelText('Block Ben Hall')).toBeTruthy();
  });
  it('A10 a tap with no signal: back with one tick, nothing kept to send later', async () => {
    const tick = jest.spyOn(HapticService, 'error');
    mockNet.isOnline = false;
    const r = await open(); await r.findByTestId('space-chat-row-sam');
    mockApi.post.mockImplementationOnce(async () => { throw lost; });
    await tapTag(r, 'sam', 'strength'); await settle();
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    expect(tick).toHaveBeenCalledTimes(1); expect(wire()).toHaveLength(1);
    mockNet.isOnline = true; await refresh(); await settle(); expect(wire()).toHaveLength(1);
    tick.mockRestore();
  });
  it('A11 two phones of one person: a stale tag here, taken back there; a tap here asks for off and shows the server count', async () => {
    const r = await open(); await r.findByTestId('space-chat-row-sam');
    held.sam = [sign(STRONG, 5), sign(LIKE, 1, false)];
    await tapTag(r, 'sam', 'like'); await settle();
    expect(wire().map((w) => w.on)).toEqual([false]);
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 1']);
    held.sam = [sign(STRONG, 6, true), sign(LIKE, 1)];
    await tapTag(r, 'sam', 'strength');
    await settle();
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 1']);
  });
  it('A12 a message removed for everyone by the coach has no tags at once and no React', async () => {
    asCoach();
    const r = await open(); await r.findByTestId('space-chat-row-ben');
    page = page.map((m) => (m.id === 'sam' ? { ...m, deleted: true, body: null as never, removed_at: AT, removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam' } } : m)) as never;
    await refresh(); await settle();
    expect(tags(r, 'sam')).toBeNull();
    const acts = r.getAllByLabelText(/removed/).flatMap((e) => (e.props.accessibilityActions ?? []) as { name: string }[]).map((a) => a.name);
    expect(acts).not.toContain('react');
  });
});
