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

describe('the tags under a message', () => {
  it('the server\'s signs in its order, in words; mine is sage with a 1.5 forest edge, another\'s has the thin sage line', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    expect(css(within(tag(r, 'sam', 'like')!).getByTestId('reaction-tag', hidden))).toMatchObject({ backgroundColor: fp.sage, borderWidth: 1.5, borderColor: fp.forest });
    expect(css(within(tag(r, 'sam', 'strength')!).getByTestId('reaction-tag', hidden))).toMatchObject({ backgroundColor: fp.surface, borderWidth: 1, borderColor: fp.sageLine });
    expect(tags(r, 'ben')).toBeNull(); // nobody reacted: no empty line under the words
  });

  it('two Likes, one of them mine: a tap takes mine back, "Like 1" without the edge, before the server answers', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const slow = later<{ data: unknown }>();
    mockApi.delete.mockImplementationOnce(() => slow.wait);
    await tapTag(r, 'sam', 'like');
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 1']);
    expect(css(within(tag(r, 'sam', 'like')!).getByTestId('reaction-tag', hidden))).toMatchObject({ backgroundColor: fp.surface, borderWidth: 1 });
    expect(wire()).toEqual([{ u: '/community/messages/sam/reactions', on: false, emoji: LIKE }]);
    await act(async () => { slow.go(answerOf('/community/messages/sam/reactions', LIKE, false)); });
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 1']);
  });

  it('the answer holds the counts: someone else\'s Strong that came meanwhile is there with it', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    held.sam = [sign(STRONG, 7), sign(LIKE, 2, true)];
    await tapTag(r, 'sam', 'strength');
    await waitFor(() => expect(tags(r, 'sam')).toEqual(['Strong 8', 'Like 2']));
  });

  it('the last one taken back: the tag goes, and the line with it', async () => {
    held.ben = [sign(CELEBRATE, 1, true)];
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await tapTag(r, 'ben', 'celebrate');
    expect(tags(r, 'ben')).toBeNull();
  });

  it('an older sign that is not one of the six stands by its own word, with no picture sign; one nobody knows is left out', async () => {
    held.ben = [sign(LAUGH, 1), sign('\u{1F984}', 3), sign(LIKE, 1204)];
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    expect(tags(r, 'ben')).toEqual(['Laugh 1', 'Like 1,204']);
    expect(within(tag(r, 'ben', 'laugh')!).queryByTestId(/^reaction-glyph/, hidden)).toBeNull();
    expect(within(tag(r, 'ben', 'like')!).getByTestId('reaction-glyph-like', hidden)).toBeTruthy();
    expect(r.queryAllByText(/[\u{1F300}-\u{1FAFF}]/u, hidden)).toHaveLength(0);
  });

  it('a photo and a voice note have them too; a removed message and a text still on the phone have none', async () => {
    mockNet.isOnline = false;
    const own = { reactions: [sign(LIKE, 4)] };
    page = [
      row('pic', BEN, '2026-10-22T10:25:00.000Z', { kind: 'image', body: null, image: { url: 'https://x.test/a.jpg', width: 4, height: 3 }, ...own }),
      row('note', BEN, '2026-10-22T10:24:00.000Z', { kind: 'voice', body: null, voice_note: { id: 'v-1', duration_ms: 9000, waveform_peaks: [0.2] }, ...own }),
      row('gone', BEN, '2026-10-22T10:23:00.000Z', { deleted: true, body: null, removed_at: AT, removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam' }, ...own }),
    ];
    held = {};
    const r = await open();
    await r.findByTestId('space-chat-row-pic');
    expect(tags(r, 'pic')).toEqual(['Like 4']);
    expect(tags(r, 'note')).toEqual(['Like 4']);
    expect(tags(r, 'gone')).toBeNull();
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'On the train');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await r.findByLabelText(/Waiting to send\. On the train$/);
    expect(r.queryAllByTestId(/^space-chat-reactions-/, hidden)).toHaveLength(2);
  });

  it('a hold on a tag is a hold on the message', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    await fireEvent(tag(r, 'sam', 'strength')!, 'longPress');
    expect(r.getByTestId('space-chat-sheet')).toBeTruthy();
    expect(wire()).toEqual([]);
  });
});

describe('the six tiles', () => {
  it('hold, Strong: the sheet closes and "Strong 1" stands, mine; it is there again after closing and opening the space', async () => {
    const pick = jest.spyOn(HapticService, 'selection');
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    const sheet = r.getByTestId('space-chat-sheet');
    expect(within(sheet).getAllByRole('button').slice(0, 6).map((b) => [b.props.accessibilityLabel, b.props.accessibilityState.selected]))
      .toEqual(['Like', 'Strong', 'Clap', 'Fire', 'Love', 'Celebrate'].map((w) => [w, false]));
    await fireEvent.press(tile(r, 'strength')!);
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    expect(tags(r, 'ben')).toEqual(['Strong 1']);
    expect(css(within(tag(r, 'ben', 'strength')!).getByTestId('reaction-tag', hidden)).borderColor).toBe(fp.forest);
    expect(pick).toHaveBeenCalledTimes(1);
    pick.mockRestore();
    expect(wire()).toEqual([{ u: '/community/messages/ben/reactions', on: true, emoji: STRONG }]);
    await r.unmount();
    client.clear();
    const again = await open();
    await again.findByTestId('space-chat-row-ben');
    expect(tags(again, 'ben')).toEqual(['Strong 1']);
  });

  it('the chosen one is forest with light words; a tap on it takes it back', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    await press(r, 'sam');
    expect(tile(r, 'like')!.props.accessibilityState).toMatchObject({ selected: true });
    expect(css(tile(r, 'like')!).backgroundColor).toBe(fp.forest);
    expect(css(within(tile(r, 'like')!).getByText('Like')).color).toBe(fp.onDeep);
    expect(css(tile(r, 'strength')!).backgroundColor).toBe(fp.sage);
    await fireEvent.press(tile(r, 'like')!);
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 1']);
    expect(wire().map((w) => w.on)).toEqual([false]);
  });

  it('the six stand 16 from the edge and are whole there: the list that scrolls in the sheet reaches as far out as they do', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    const list = r.getByTestId('space-chat-sheet-rows');
    const six = r.getByTestId('space-chat-sheet-react');
    const out = (style: Record<string, unknown>) => Number(style.marginHorizontal ?? 0);
    const listEdge = 20 + out(css(list)); // the sheet has 20 at its sides
    const inside = Number((StyleSheet.flatten(list.props.contentContainerStyle) as Record<string, unknown> | undefined)?.paddingHorizontal ?? 0);
    expect(listEdge + inside + out(css(six))).toBe(16);
    expect(listEdge).toBeLessThanOrEqual(16);
    expect(listEdge + inside).toBe(20); // the rows under them stay where they were
  });

  it('one\'s own message has them, above its rows; the coach has them on a client\'s message', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-mine');
    await press(r, 'mine');
    const names = () => within(r.getByTestId('space-chat-sheet')).getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(names()).toEqual(['Like', 'Strong', 'Clap', 'Fire', 'Love', 'Celebrate', 'Reply in thread', 'Copy text', 'Mute thread', 'Leave thread', 'Delete this message', 'Cancel']);
    await r.unmount();
    asCoach();
    const c = await open();
    await c.findByTestId('space-chat-row-ben');
    await press(c, 'ben');
    expect(within(c.getByTestId('space-chat-sheet')).getAllByRole('button').map((b) => b.props.accessibilityLabel))
      .toEqual(['Like', 'Strong', 'Clap', 'Fire', 'Love', 'Celebrate', 'Reply in thread', 'Copy text', 'Mute thread', 'Leave thread', 'Report this content', 'Block Ben Hall', 'Remove for everyone', 'Cancel']);
    await fireEvent.press(tile(c, 'clap')!);
    expect(tags(c, 'ben')).toEqual(['Clap 1']);
  });

  it('the rows read as drawn: "Reply in thread", "Copy text", "Report this content"', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    const sheet = within(r.getByTestId('space-chat-sheet'));
    for (const words of ['Reply in thread', 'Copy text', 'Report this content']) expect(sheet.getByText(words)).toBeTruthy();
    for (const old of ['Reply', 'Copy', 'Report']) expect(sheet.queryByText(old)).toBeNull();
  });

  it('on an iPhone the message is reacted to once the sheet has gone', async () => {
    os = 'ios';
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    let node = r.getByTestId('space-chat-sheet') as unknown as { props: Record<string, unknown>; parent: unknown } | null;
    while (node && typeof node.props.onDismiss !== 'function') node = node.parent as typeof node;
    const dismiss = node!.props.onDismiss as () => void;
    await fireEvent.press(tile(r, 'fire')!);
    expect(wire()).toEqual([]);
    await act(async () => { dismiss(); });
    expect(tags(r, 'ben')).toEqual(['Fire 1']);
    expect(wire()).toHaveLength(1);
  });
});

describe('what a tap does while the server is asked', () => {
  it('refused: the number goes back with one error tick, no alert and no page error; the space is read again', async () => {
    const tick = jest.spyOn(HapticService, 'error');
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const slow = later<never>();
    mockApi.post.mockImplementationOnce(() => slow.wait);
    await tapTag(r, 'sam', 'strength');
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
    const before = reads();
    await act(async () => { slow.no({ response: { status: 500 } }); });
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    expect(tick).toHaveBeenCalledTimes(1);
    tick.mockRestore();
    expect(alert).not.toHaveBeenCalled();
    expect(r.queryByTestId('space-chat-error')).toBeNull();
    expect(r.queryByTestId('space-chat-no-access')).toBeNull();
    await waitFor(() => expect(reads()).toBe(before + 1));
  });

  it('two quick taps never send the same thing twice: the second waits, then only what is still wanted goes', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    held.ben = [sign(LIKE, 1)];
    await refresh();
    const first = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => first.wait);
    await tapTag(r, 'ben', 'like');
    await tapTag(r, 'ben', 'like');
    expect(tags(r, 'ben')).toEqual(['Like 1']);
    expect(wire()).toHaveLength(1);
    await act(async () => { first.go(answerOf('/community/messages/ben/reactions', LIKE, true)); });
    await waitFor(() => expect(wire().map((w) => w.on)).toEqual([true, false]));
    expect(tags(r, 'ben')).toEqual(['Like 1']);
    expect(held.ben).toEqual([sign(LIKE, 1)]);
    // On, off, on: one request.
    const again = later<{ data: unknown }>();
    mockApi.post.mockClear().mockImplementationOnce(() => again.wait);
    mockApi.delete.mockClear();
    for (let i = 0; i < 3; i += 1) await tapTag(r, 'ben', 'like');
    await act(async () => { again.go(answerOf('/community/messages/ben/reactions', LIKE, true)); });
    expect(wire().map((w) => w.on)).toEqual([true]);
    expect(tags(r, 'ben')).toEqual(['Like 2']);
  });

  it('a tag given and taken back before the answer, and that answer is lost: the space is read, and then it is taken back there too', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const first = later<never>();
    mockApi.post.mockImplementationOnce((url: string, body: { emoji: string }) => { answerOf(url, body.emoji, true); return first.wait; });
    await tapTag(r, 'sam', 'strength');
    await tapTag(r, 'sam', 'strength');
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    await act(async () => { first.no(new Error('no answer')); });
    await waitFor(() => expect(wire().map((w) => w.on)).toEqual([true, false]));
    await waitFor(() => expect(held.sam).toEqual([sign(STRONG, 5), sign(LIKE, 2, true)]));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
  });

  it('the second of two quick taps is done but its answer is lost: the space\'s next read stands, not the first tap', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const serve = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementationOnce(() => new Promise(() => undefined)); // a read on its way all the while
    await act(async () => { void client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    mockApi.get.mockImplementation(serve);
    const first = later<unknown>();
    mockApi.delete.mockImplementationOnce(() => first.wait);
    mockApi.post.mockImplementationOnce(async (url: string, body: { emoji: string }) => { answerOf(url, body.emoji, true); throw new Error('no answer'); });
    await tapTag(r, 'sam', 'like'); // takes mine back
    await tapTag(r, 'sam', 'like'); // and wants it again
    const before = reads();
    await act(async () => { first.go(answerOf('/community/messages/sam/reactions', LIKE, false)); await first.wait; });
    await waitFor(() => expect(reads()).toBe(before + 1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(wire().map((w) => w.on)).toEqual([false, true]);
    expect(held.sam).toEqual([sign(STRONG, 5), sign(LIKE, 2, true)]);
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    expect(css(within(tag(r, 'sam', 'like')!).getByTestId('reaction-tag', hidden))).toMatchObject({ borderColor: fp.forest });
  });

  it('two different signs on one message go one after the other, so the first answer never takes the second away', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    held.sam = [sign(STRONG, 5), sign(LIKE, 2), sign(CELEBRATE, 1)];
    await refresh();
    const first = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => first.wait);
    await tapTag(r, 'sam', 'strength');
    await tapTag(r, 'sam', 'celebrate');
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2', 'Celebrate 2']);
    expect(wire()).toHaveLength(1);
    await act(async () => { first.go(answerOf('/community/messages/sam/reactions', STRONG, true)); });
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2', 'Celebrate 2']);
    await waitFor(() => expect(wire().map((w) => w.emoji)).toEqual([STRONG, CELEBRATE]));
    await waitFor(() => expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2', 'Celebrate 2']));
  });

  it('one sign refused leaves the other', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const first = later<never>();
    mockApi.post.mockImplementationOnce(() => first.wait);
    held.sam = [sign(STRONG, 5), sign(CELEBRATE, 1)];
    await refresh();
    await tapTag(r, 'sam', 'strength');
    await tapTag(r, 'sam', 'celebrate');
    await act(async () => { first.no({ response: { status: 429 } }); });
    await waitFor(() => expect(tags(r, 'sam')).toEqual(['Strong 5', 'Celebrate 2']));
    expect(held.sam).toEqual([sign(STRONG, 5), sign(CELEBRATE, 2, true)]);
  });

  it('a read that began before the answer does not take the tag away; the next read counts', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const old = served();
    const slow = later<{ data: unknown }>();
    const normal = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation((url: string, ...rest: unknown[]) => (/cohorts\/[^/]+\/messages$/.test(url) ? slow.wait : normal(url, ...rest)));
    let read!: Promise<void>;
    await act(async () => { read = client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await press(r, 'ben');
    await fireEvent.press(tile(r, 'love')!);
    await waitFor(() => expect(held.ben).toHaveLength(1));
    mockApi.get.mockImplementation(normal);
    await act(async () => { slow.go({ data: { messages: old, next_before: null } }); await read; });
    expect(tags(r, 'ben')).toEqual(['Love 1']);
    held.ben = [];
    await refresh();
    expect(tags(r, 'ben')).toBeNull();
  });

  it.each(['the message went', 'the space refused this person'])('KT-2: a tap still waiting is never sent once its message or its space is gone: %s', async (how) => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const first = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => first.wait);
    await tapTag(r, 'sam', 'strength');
    await tapTag(r, 'sam', 'like');
    const reaction = answerOf('/community/messages/sam/reactions', STRONG, true);
    if (how === 'the message went') page = page.filter((m) => m.id !== 'sam');
    else {
      const normal = mockApi.get.getMockImplementation()!;
      mockApi.get.mockImplementation(async (url: string, ...rest: unknown[]) => { if (/cohorts\/[^/]+\/messages$/.test(url)) throw { isAxiosError: true, response: { status: 403 } }; return normal(url, ...rest); });
    }
    await refresh();
    await waitFor(() => expect(r.queryByTestId('space-chat-row-sam')).toBeNull());
    await act(async () => { first.go(reaction); });
    expect(wire()).toHaveLength(1);
    expect(r.queryByTestId('space-chat-row-sam')).toBeNull();
  });

  it('a request goes out only for the sign-in it was tapped in: after another sign-in on this phone nothing more is sent', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const tick = jest.spyOn(HapticService, 'error');
    const first = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => first.wait);
    const session = sessionGeneration();
    await tapTag(r, 'sam', 'strength');
    await tapTag(r, 'sam', 'like');
    expect(mockApi.post.mock.calls.find(([u]) => String(u).endsWith('/reactions'))![2]).toMatchObject({ _sessionGeneration: session });
    await act(async () => { await secureStorage.setItem('supabase_token', 'tok-other'); });
    expect(sessionGeneration()).not.toBe(session);
    await act(async () => { first.go(answerOf('/community/messages/sam/reactions', STRONG, true)); });
    expect(wire()).toHaveLength(1);
    expect(tick).not.toHaveBeenCalled();
    tick.mockRestore();
  });
});

describe('a server that does not send them yet', () => {
  it('no key: no tag, no tile, no action, and the line of a coach-only space as before', async () => {
    held = {};
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    expect(r.queryAllByTestId(/^space-chat-reactions-/, hidden)).toHaveLength(0);
    const spoken = within(r.getByTestId('space-chat-row-ben')).getByLabelText(/body ben$/);
    expect((spoken.props.accessibilityActions as { name: string }[]).map((a) => a.name)).not.toContain('react');
    await press(r, 'ben');
    expect(r.queryAllByTestId(/^space-chat-tile-(like|strength|clap|fire|love|celebrate)$/)).toHaveLength(0);
    expect(within(r.getByTestId('space-chat-sheet')).getAllByRole('button')[0].props.accessibilityLabel).toBe('Reply in thread');
    await r.unmount();
    const ann = await open('c-ann');
    expect(within(await ann.findByTestId('space-chat-hint')).getByText('Only your coach posts here.')).toBeTruthy();
  });

  it.each([['not a list', 'x'], ['a count that is a word', [{ emoji: LIKE, count: 'two', reacted_by_me: false }]], ['null', null]])(
    'a shape this build cannot read is none, never a failed page: %s', async (_n, shape) => {
      held = { sam: shape, ben: [sign(LIKE, 1)] };
      page = page.map((m) => ({ ...m, reply_count: 'many', last_reply_at: 7 }));
      const r = await open();
      await r.findByTestId('space-chat-row-sam');
      expect(tags(r, 'sam')).toBeNull();
      expect(tags(r, 'ben')).toEqual(['Like 1']);
      await press(r, 'sam');
      expect(tile(r, 'like')).toBeNull();
    });
});

describe('who may react', () => {
  it('in Announcements a client can, and the line says so: "Only Sam posts here. React, or reply in a thread."', async () => {
    client.setQueryData(['community', 'home', 'coach-name', 'coach-1'], 'Sam Rivera');
    page = [row('sam', SAM)];
    const r = await open('c-ann');
    const band = await r.findByTestId('space-chat-hint');
    expect(await within(band).findByText('Only Sam posts here. React, or reply in a thread.')).toBeTruthy();
    expect(band.props.accessibilityLabel).toBe('Only Sam posts here. React, or reply in a thread.');
    await tapTag(r, 'sam', 'strength');
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
    await press(r, 'sam');
    expect(tile(r, 'strength')!.props.accessibilityState.selected).toBe(true);
  });

  it('replies are off there: the line does not promise a thread', async () => {
    mockSpace = { replies_enabled: false };
    const r = await open('c-ann');
    expect(within(await r.findByTestId('space-chat-hint')).getByText('Only your coach posts here.')).toBeTruthy();
  });

  it('KT-2: a space this person left: the tags are read, nothing is sent and the sheet has no tiles', async () => {
    mockSpace = { kind: 'chat', left_at: '2026-10-20T10:00:00.000Z' };
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    await tapTag(r, 'sam', 'strength');
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    expect(wire()).toEqual([]);
    await press(r, 'sam');
    expect(tile(r, 'like')).toBeNull();
    expect(r.getByLabelText('Report this content')).toBeTruthy();
  });
});

describe('what a screen reader hears', () => {
  it('the tags once, in the message\'s own label, after its words; the tags themselves are not read', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    expect(r.getByLabelText(/^Sam Rivera, Coach, \d{1,2}:20 (am|pm)\. body sam\. Strong 5, Like 2, yours: Like$/)).toBeTruthy();
    expect(r.queryByTestId('space-chat-reaction-sam-like')).toBeNull(); // hidden from it
    expect(r.getByLabelText(/^Ben Hall, .*\. body ben$/)).toBeTruthy();
  });

  it('"React" on the message opens the same sheet with the six', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const spoken = within(r.getByTestId('space-chat-row-ben')).getByLabelText(/body ben/);
    expect((spoken.props.accessibilityActions as { label: string }[]).map((a) => a.label)).toEqual(['React', 'Reply', 'Copy', 'Report this content', 'Block Ben Hall']);
    await fireEvent(spoken, 'accessibilityAction', { nativeEvent: { actionName: 'react' } });
    expect(tile(r, 'love')).toBeTruthy();
  });
});

it('the words and colors are the page\'s own', () => {
  expect([fp.surface, fp.sage, fp.sageLine, fp.forest, colors.charcoal]).toEqual(['#FFFDF8', '#E0EBE4', '#C9D8CD', '#2C4A36', '#3D3D3A']);
});
