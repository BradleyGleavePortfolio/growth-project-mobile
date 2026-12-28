/** LO-CHAT-REACTIONS-M-1: a client and a coach walk through a lively space (stand-ins as in CHATREACTIONSSpace). */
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

const names = (r: R) => within(r.getByTestId('space-chat-sheet')).getAllByRole('button').map((b) => b.props.accessibilityLabel);
const label = (r: R, id: string) => within(r.getByTestId(`space-chat-row-${id}`)).getAllByLabelText(new RegExp(`body ${id}|Photo|voice`, 'i'))[0].props.accessibilityLabel as string;

describe('LO: a client', () => {
  it('taps Like and goes back at once: it is sent, and it stands when the space is opened again from what the phone kept', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const slow = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => slow.wait);
    await press(r, 'ben');
    await fireEvent.press(tile(r, 'like')!);
    expect(tags(r, 'ben')).toEqual(['Like 1']);
    await r.unmount();
    await act(async () => { slow.go(answerOf('/community/messages/ben/reactions', LIKE, true)); });
    expect(wire()).toHaveLength(1);
    hold = true; // no new answer yet: only what was kept
    const again = await open();
    await again.findByTestId('space-chat-row-ben');
    expect(tags(again, 'ben')).toEqual(['Like 1']);
  });

  it('a number another person changes comes with the next read, in the row and in the open sheet', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    await press(r, 'sam');
    expect(tile(r, 'like')!.props.accessibilityState.selected).toBe(true);
    held.sam = [sign(STRONG, 6), sign(CELEBRATE, 1)]; // my other phone took Like back
    await refresh();
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Celebrate 1']);
    expect(tile(r, 'like')!.props.accessibilityState.selected).toBe(false);
  });

  it('a read that already holds my tap comes before the tap\'s own answer: counted once', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    const slow = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => slow.wait);
    await tapTag(r, 'sam', 'strength');
    const answer = answerOf('/community/messages/sam/reactions', STRONG, true);
    await refresh();
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
    await act(async () => { slow.go(answer); });
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
    await refresh();
    expect(tags(r, 'sam')).toEqual(['Strong 6', 'Like 2']);
  });

  it('no signal: the tag goes back with a tick, the message and the box stay, the next tap with signal works', async () => {
    const tick = jest.spyOn(HapticService, 'error');
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    mockApi.post.mockImplementationOnce(async () => { throw { isAxiosError: true, message: 'Network Error' }; });
    await press(r, 'ben');
    await fireEvent.press(tile(r, 'fire')!);
    await waitFor(() => expect(tags(r, 'ben')).toBeNull());
    expect(tick).toHaveBeenCalledTimes(1);
    tick.mockRestore();
    expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
    await press(r, 'ben');
    await fireEvent.press(tile(r, 'fire')!);
    await waitFor(() => expect(tags(r, 'ben')).toEqual(['Fire 1']));
  });

  it('six different signs of one person on one message: all six are theirs, and each can be taken back', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    for (const k of ['like', 'strength', 'clap', 'fire', 'love', 'celebrate']) { await press(r, 'ben'); await fireEvent.press(tile(r, k)!); }
    await waitFor(() => expect(held.ben as Sign[]).toHaveLength(6));
    expect(tags(r, 'ben')).toEqual(['Like 1', 'Strong 1', 'Clap 1', 'Fire 1', 'Love 1', 'Celebrate 1']);
    expect(label(r, 'ben')).toMatch(/yours: Like, Strong, Clap, Fire, Love, Celebrate$/);
    for (const k of ['like', 'strength', 'clap', 'fire', 'love', 'celebrate']) await tapTag(r, 'ben', k);
    await waitFor(() => expect(held.ben).toEqual([]));
    expect(tags(r, 'ben')).toBeNull();
  });

  it('a message of a person they blocked goes with its tags; a person the coach removed: the row turns into the removal, with no tags', async () => {
    held.ben = [sign(LIKE, 3)];
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    page = page.map((m) => (m.id === 'ben' ? { ...m, deleted: true, body: null as unknown as string, removed_at: AT, removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam' } } : m));
    await refresh();
    expect(tags(r, 'ben')).toBeNull();
    expect(r.getByTestId('space-chat-row-ben')).toBeTruthy();
    page = page.filter((m) => m.id !== 'ben');
    await refresh();
    expect(r.queryByTestId('space-chat-row-ben')).toBeNull();
  });

  it('during a release one answer comes from the older server: tags and tiles rest, nothing breaks, and they come back', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-sam');
    await press(r, 'sam');
    const kept = held;
    held = {};
    await refresh();
    expect(tags(r, 'sam')).toBeNull();
    expect(tile(r, 'like')).toBeNull();
    expect(names(r)[0]).toBe('Reply in thread');
    held = kept;
    await refresh();
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    expect(tile(r, 'like')).toBeTruthy();
  });

  it('Announcements before the first post: the line promises nothing; a photo and a voice note there can be reacted to', async () => {
    const all = page; page = [];
    const r = await open('c-ann');
    expect(within(await r.findByTestId('space-chat-hint')).getByText('Only your coach posts here.')).toBeTruthy();
    page = [row('pic', SAM, '2026-10-22T10:25:00.000Z', { kind: 'image', body: null, image: { url: 'https://x.test/a.jpg', width: 4, height: 3 } }), ...all.filter((m) => m.id === 'sam')];
    held = { pic: [], sam: [] };
    await refresh();
    await r.findByTestId('space-chat-row-pic');
    expect(within(r.getByTestId('space-chat-hint')).getByText('Only your coach posts here. React, or reply in a thread.')).toBeTruthy();
    await press(r, 'pic');
    await fireEvent.press(tile(r, 'love')!);
    expect(tags(r, 'pic')).toEqual(['Love 1']);
  });
});

describe('LO: a coach', () => {
  it('in the coach\'s own Announcements: the box, the tags, the tiles on the coach\'s own message', async () => {
    asCoach();
    const r = await open('c-ann');
    await r.findByTestId('space-chat-row-sam');
    expect(r.queryByTestId('space-chat-hint')).toBeNull();
    expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
    expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2']);
    await press(r, 'sam');
    expect(names(r)).toEqual(['Like', 'Strong', 'Clap', 'Fire', 'Love', 'Celebrate', 'Reply in thread', 'Copy text', 'Mute thread', 'Leave thread', 'Delete this message', 'Cancel']);
    await fireEvent.press(tile(r, 'celebrate')!);
    await waitFor(() => expect(tags(r, 'sam')).toEqual(['Strong 5', 'Like 2', 'Celebrate 1']));
  });

  it('Remove for everyone on a message with tags: the row stays as the removal, the tags go, and a tap still waiting sends nothing more', async () => {
    asCoach();
    held.ben = [sign(LIKE, 3)];
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const slow = later<{ data: unknown }>();
    mockApi.post.mockImplementationOnce(() => slow.wait);
    await tapTag(r, 'ben', 'like');
    await press(r, 'ben');
    await fireEvent.press(tile(r, 'clap')!);
    page = page.map((m) => (m.id === 'ben' ? { ...m, deleted: true, body: null as unknown as string, removed_at: AT, removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam' } } : m));
    await refresh();
    await act(async () => { slow.go({ data: { reactions: [sign(LIKE, 4, true)] } }); });
    expect(tags(r, 'ben')).toBeNull();
    expect(wire()).toHaveLength(1);
  });

  it('a voice note the coach reported is folded: no tags, no tiles, no React', async () => {
    asCoach();
    page = [row('note', BEN, '2026-10-22T10:24:00.000Z', { kind: 'voice', body: null, voice_note: { id: 'v-1', duration_ms: 9000, waveform_peaks: [0.2] } })];
    held = { note: [sign(LIKE, 4)] };
    const r = await open();
    await r.findByTestId('space-chat-row-note');
    expect(tags(r, 'note')).toEqual(['Like 4']);
    const { markVoiceNoteReported } = require('../../../components/community/VoiceReportedFold') as typeof import('../../../components/community/VoiceReportedFold');
    await act(async () => { markVoiceNoteReported('v-1'); });
    expect(tags(r, 'note')).toBeNull();
    await press(r, 'note');
    expect(tile(r, 'like')).toBeNull();
  });
});
