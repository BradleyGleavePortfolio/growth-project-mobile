/**
 * CHAT-PIN-M (the owner's goal pictures client_3_chat and coach_4_chat, 12-27; the drawing S2_d2_announce): "Sam's notice
 * stays on top until I have read it." The pinned line under the bar and where a tap on it goes, the title over a notice's
 * text, and the coach's "Pin to the top" and "Unpin" in the hold sheet.
 * The real screen, rows, sheets and hooks. Stood in: HTTP (with the server's own rules, growth-project-backend#1467: the
 * pin comes with the first page only, a new pin replaces the old one, a pin goes with its message), the theme, the
 * drawer, storage, the player.
 */
import React from 'react';
import { Alert, FlatList, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../../../utils/authEvents';
import { forestPop as fp, voiceShades } from '../../../theme/tokens';
import { sessionGeneration } from '../../../services/sessionFence';
import { allAnswered } from '../../../testSupport/answers';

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
    ] }, isLoading: false, isError: false, refetch: jest.fn() }),
    useCommunityMe: () => ({ dataUpdatedAt: 0 }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
jest.mock('../../../components/community/VoiceNotePlayer', () => () => null);
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(), remove: jest.fn(async () => ({ deleted: true })) } }));
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => ({ items: [], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() }) }));
jest.mock('../../../components/community/VoiceRecordSheet', () => ({ __esModule: true, default: () => null }));
const mockCopy = jest.fn(async (_: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (t: string) => mockCopy(t) }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));

const Screen = require('../CommunitySpaceChatScreen').default;
const { queryClient: appClient } = require('../../../services/queryClient') as typeof import('../../../services/queryClient');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore') as typeof import('../../../store/blockedUsersStore');

const SAM = { id: 'coach-1', name: 'Sam Rivera', is_coach: true };
const BEN = { id: 'u-2', name: 'Ben Hall', is_coach: false };
const ME = { id: 'me-1', name: 'Jordan Lee', is_coach: false };
type Row = { id: string; body: string | null; title?: string | null; kind: string; deleted: boolean; parent_message_id: string | null; sender_user_id: string } & Record<string, unknown>;
const at = (minute: number) => new Date(Date.UTC(2026, 9, 22, 10, minute)).toISOString();
const row = (id: string, by: typeof SAM, minute: number, extra: Partial<Row> = {}): Row => ({
  id, cohort_id: 'c-every', sender_user_id: by.id, body: `body ${id}`, kind: 'text', created_at: at(minute), updated_at: at(minute), edited: false,
  deleted: false, parent_message_id: null, voice_note: null, sender: { ...by, avatar_url: null }, title: null, ...extra,
});
const TITLE = 'Week 3 starts Monday';
const WORDS = 'New block starts Monday. Open your plan.';
const notice = (minute: number) => row('notice', SAM, minute, { title: TITLE, body: WORDS });
/** What the server holds: every message newest first, and the pinned one's id (undefined: a server that sends no pin yet). */
let all: Row[];
let pin: string | null | undefined;
const PAGE = 5;
const pinned = () => {
  if (pin === undefined) return {};
  const m = all.find((x) => x.id === pin && !x.deleted);
  return { pinned: m ? { message_id: m.id, title: m.title ?? null, excerpt: m.kind === 'voice' ? null : m.body, kind: m.kind, pinned_at: at(59) } : null };
};
const readPage = (before?: string) => {
  const from = before ? all.findIndex((x) => x.id === before) + 1 : 0;
  const messages = all.slice(from, from + PAGE);
  return { data: { messages, next_before: from + PAGE < all.length ? messages[messages.length - 1].id : null, ...(before ? {} : pinned()) } };
};
let client: QueryClient;
let alert: jest.SpyInstance;
let toIndex: jest.SpyInstance;

beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  appClient.clear();
  useBlockedUsersStore.setState({ blocked: [], userId: 'me-1', hydrated: true } as never);
  mockUser = { id: 'me-1', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' };
  mockRole = 'client';
  mockRoutes = ['CommunityTab', 'CommunitySpaceChat'];
  mockNet.isOnline = true;
  mockSpace = {};
  mockCopy.mockClear();
  all = [row('mine', ME, 30), notice(20), row('ben', BEN, 10)];
  pin = 'notice';
  mockApi.get.mockReset().mockImplementation(async (url: string, config?: { params?: { before?: string } }) => {
    if (url.startsWith('/messages')) return { data: [], headers: {} };
    if (url.endsWith('/members')) return { data: { members: [], next_cursor: null } };
    if (url.endsWith('/read')) return { data: { last_read_at: null, last_read_message_id: null } };
    return readPage(config?.params?.before);
  });
  mockApi.post.mockReset().mockImplementation(async (url: string, body?: { user_id: string }) => (url === '/community/blocks'
    ? { data: { blocked_user_id: body!.user_id, blocked: true } } : { data: { ok: true } }));
  mockApi.put.mockReset().mockImplementation(async (_url: string, body: { message_id: string }) => { pin = body.message_id; return { data: pinned() }; });
  mockApi.delete.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/pin')) { pin = null; return { data: { pinned: null } }; }
    const id = url.split('/').pop();
    all = all.map((m) => (m.id === id ? { ...m, body: null, title: null, deleted: true, removed_at: at(50), removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam Rivera' } } : m));
    if (pin === id) pin = null;
    return { data: {} };
  });
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); alert.mockRestore(); toIndex.mockRestore(); });
const was = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => was }); });

const open = async (cohortId = 'c-every') => {
  mockParams.current = { cohortId };
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await r.findByTestId('space-chat-list');
  return r;
};
const asCoach = () => {
  mockRole = 'coach';
  mockUser = { id: 'coach-1', role: 'coach', name: 'Sam Rivera', coach_id: null };
  mockRoutes = ['CoachCommunityHome', 'CommunitySpaceChat', 'CoachCommunityCohortDetail'];
};
type R = Awaited<ReturnType<typeof open>>;
const hidden = { includeHiddenElements: true };
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
const line = (r: R) => r.queryByTestId('space-chat-pinned');
const said = (r: R) => line(r)?.props.accessibilityLabel as string | undefined;
const press = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
const pinRow = (r: R) => r.queryByTestId('space-chat-sheet-pin');
const label = (r: R, id: string) => within(r.getByTestId(`space-chat-row-${id}`)).getByLabelText(/, (Coach, )?\d+:\d\d [ap]m/).props;
const lit = (r: R, id: string) => css(r.getByTestId(`space-chat-row-${id}`)).backgroundColor === voiceShades.leafWash;
/** The same for a row the list has not drawn (far up): what the page would draw for it now. */
const litFar = (r: R, id: string) => {
  const { data, renderItem } = r.getByTestId('space-chat-list').props;
  return renderItem({ item: data.find((x: { key: string }) => x.key === id) }).props.held as boolean;
};
const reads = () => mockApi.get.mock.calls.filter(([u]) => /cohorts\/[^/]+\/messages$/.test(String(u))).map(([, c]) => c?.params?.before as string | undefined);
/** A promise answered by hand, for what is on its way. */
const later = <T,>() => { let go!: (v: T) => void; let no!: (e: unknown) => void; const wait = new Promise<T>((a, b) => { go = a; no = b; }); return { wait, go, no }; };
const fail = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });

describe('the pinned line', () => {
  it('stands under the bar with the notice\'s title: sage, 44, one line that begins with "Pinned"', async () => {
    const r = await open();
    expect(said(r)).toBe(`Pinned: ${TITLE}`);
    expect(line(r)!.props.accessibilityRole).toBe('button');
    expect(css(line(r)!)).toMatchObject({ backgroundColor: fp.sage, minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, gap: 10 });
    const words = within(line(r)!).getByTestId('space-chat-pinned-words', hidden);
    expect(words.props.numberOfLines).toBe(1);
    expect(css(words)).toMatchObject({ fontSize: 14, lineHeight: 19, color: fp.ink });
    expect(css(within(words).getByText('Pinned', hidden)).fontWeight).toBe('600');
    expect(words).toHaveTextContent(`Pinned \u00B7 ${TITLE}`);
  });

  it.each([
    ['no title: the first line of its words', { title: null, body: '\nBring a towel.\nAnd water.' }, 'Bring a towel.'],
    ['a photo without words', { title: null, body: '', kind: 'image', image: { url: null, width: 4, height: 3 } }, 'Photo'],
    ['a voice note', { title: null, body: null, kind: 'voice', voice_note: { id: 'v-1', duration_ms: 21_000, waveform_peaks: [] } }, 'Voice note'],
  ])('%s', async (_, extra, words) => {
    all = [row('mine', ME, 30), row('notice', SAM, 20, extra as Partial<Row>)];
    const r = await open();
    expect(said(r)).toBe(`Pinned: ${words}`);
  });

  it.each([['nothing is pinned', null], ['an older server sends no pin', undefined]])('%s: no line, no error', async (_, none) => {
    pin = none;
    const r = await open();
    expect(line(r)).toBeNull();
    expect(r.queryByTestId('space-chat-error')).toBeNull();
    expect(r.queryByText('Pinned', hidden)).toBeNull();
  });

  it('a pin this build cannot read is none, never a failed page', async () => {
    mockApi.get.mockImplementation(async (url: string) => (url.endsWith('/read') ? { data: { last_read_at: null, last_read_message_id: null } }
      : { data: { messages: all, next_before: null, pinned: { message: 'notice' } } }));
    const r = await open();
    expect(r.getByTestId('space-chat-row-notice')).toBeTruthy();
    expect(line(r)).toBeNull();
  });

  it('the pinned message says so by its time: a small pin and "Pinned", and in its label', async () => {
    const r = await open();
    const mark = within(r.getByTestId('space-chat-row-notice')).getByText('Pinned', hidden);
    expect(css(mark)).toMatchObject({ fontSize: 12 });
    expect(within(r.getByTestId('space-chat-row-notice')).getByTestId('pin-glyph', hidden)).toBeTruthy();
    expect(label(r, 'notice').accessibilityLabel).toMatch(/ Pinned\.$/);
    expect(within(r.getByTestId('space-chat-row-ben')).queryByText('Pinned', hidden)).toBeNull();
  });
});

describe('a tap on the line', () => {
  const at0 = (r: R) => r.getByTestId('space-chat-list').props.data.findIndex((i: { key: string }) => i.key === 'notice') as number;

  it('goes to the message and lights it', async () => {
    const r = await open();
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    expect(toIndex).toHaveBeenCalledWith(expect.objectContaining({ index: at0(r) }));
    expect(lit(r, 'notice')).toBe(true);
  });

  it('three pages back: the older pages are read first, then it goes there', async () => {
    all = [...Array.from({ length: 17 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20), row('old', BEN, 10), row('older', BEN, 9), row('oldest', BEN, 8), row('first', BEN, 7)];
    const r = await open();
    expect(reads()).toEqual([undefined]);
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex).toHaveBeenCalled());
    expect(reads()).toEqual([undefined, 'm4', 'm9', 'm14']);
    expect(toIndex.mock.calls[0][0].index).toBe(at0(r));
    expect(at0(r)).toBeGreaterThan(16);
  });

  it('an older page that cannot be read: it says so with Try again, which goes on from there', async () => {
    all = [...Array.from({ length: 7 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    const serve = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, c?: { params?: { before?: string } }) => { if (c?.params?.before) throw fail(500); return serve(url, c); });
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    await r.findByTestId('space-toast');
    expect(toIndex).not.toHaveBeenCalled();
    mockApi.get.mockImplementation(serve);
    await fireEvent.press(r.getByText('Try again'));
    await waitFor(() => expect(toIndex).toHaveBeenCalled());
    expect(r.queryByTestId('space-toast')).toBeNull();
  });

  it('further back than ten pages: the oldest row read so far, and the next tap reads on', async () => {
    all = [...Array.from({ length: 60 }, (_, i) => row(`m${i}`, BEN, 100 - i)), notice(20)];
    const r = await open();
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex).toHaveBeenCalledTimes(1));
    expect(reads()).toHaveLength(11);
    const rows = r.getByTestId('space-chat-list').props.data as { key: string }[];
    expect(toIndex.mock.calls[0][0].index).toBe(rows.length - 1);
    expect(rows.some((x) => x.key === 'notice')).toBe(false);
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex).toHaveBeenCalledWith(expect.objectContaining({ index: at0(r) })));
    expect(litFar(r, 'notice')).toBe(true);
  });

  // The list knows a row's place only once it has drawn the rows before it: until then a scroll to it fails, and the page
  // scrolls as far as it can and asks again.
  const drawnTo = (r: R, start: number, more: number) => {
    let known = start;
    toIndex.mockReset().mockImplementation(({ index }: { index: number }) => {
      if (known >= index) return;
      r.getByTestId('space-chat-list').props.onScrollToIndexFailed({ index, averageItemLength: 80, highestMeasuredFrameIndex: known });
      known += more;
    });
  };

  it('many rows not drawn yet: it goes on until it is there, and lights the message then', async () => {
    all = [...Array.from({ length: 24 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    drawnTo(r, 3, 3);
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex.mock.calls.length).toBeGreaterThan(7), { timeout: 5000 });
    const calls = toIndex.mock.calls.length;
    await act(async () => { await new Promise((go) => setTimeout(go, 300)); });
    expect(toIndex).toHaveBeenCalledTimes(calls);
    expect(toIndex.mock.calls.at(-1)![0].index).toBe(at0(r));
    expect(litFar(r, 'notice')).toBe(true);
  });

  it('a list that gets no nearer: it stops asking; a finger on the list stops it at once', async () => {
    all = [...Array.from({ length: 24 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    drawnTo(r, 3, 0);
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex.mock.calls.length).toBeGreaterThan(3), { timeout: 5000 });
    await act(async () => { await new Promise((go) => setTimeout(go, 1200)); });
    const calls = toIndex.mock.calls.length;
    expect(calls).toBeLessThan(10);
    await act(async () => { await new Promise((go) => setTimeout(go, 300)); });
    expect(toIndex).toHaveBeenCalledTimes(calls);
    drawnTo(r, 3, 1);
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex.mock.calls.length).toBeGreaterThan(1));
    await fireEvent(r.getByTestId('space-chat-list'), 'scrollBeginDrag');
    const then = toIndex.mock.calls.length;
    await act(async () => { await new Promise((go) => setTimeout(go, 300)); });
    expect(toIndex).toHaveBeenCalledTimes(then);
  });

  it('a finger on the list while it reads: the person goes on, the page stays where it is', async () => {
    all = [...Array.from({ length: 7 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    const serve = mockApi.get.getMockImplementation()!;
    const slow = later<unknown>();
    mockApi.get.mockImplementation((url: string, c?: { params?: { before?: string } }) => (c?.params?.before ? slow.wait : serve(url, c)));
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    await fireEvent(r.getByTestId('space-chat-list'), 'scrollBeginDrag');
    await act(async () => { slow.go(readPage('m4')); await slow.wait; });
    await allAnswered(client);
    expect(toIndex).not.toHaveBeenCalled();
  });
});

describe('KT-2: the line goes with its message', () => {
  it('the coach removes it for everyone: the line and the title are gone at once', async () => {
    asCoach();
    all = [row('mine', ME, 30, { title: null }), row('ben', BEN, 10, { body: 'A long story' })];
    pin = 'ben';
    const r = await open();
    expect(said(r)).toBe('Pinned: A long story');
    const serve = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation((url: string, c?: { params?: { before?: string } }) => (/\/messages$/.test(url) ? new Promise(() => undefined) : serve(url, c)));
    await press(r, 'ben');
    await fireEvent.press(r.getByTestId('space-chat-sheet-remove'));
    await fireEvent.press(await r.findByTestId('space-chat-report-ben-remove-confirm'));
    await waitFor(() => expect(line(r)).toBeNull());
    expect(mockApi.delete).toHaveBeenCalledTimes(1);
  });

  it('its author deletes it: the line goes at once', async () => {
    asCoach();
    const r = await open();
    await press(r, 'notice');
    await fireEvent.press(r.getByTestId('space-chat-sheet-delete'));
    const [, , buttons] = alert.mock.calls.at(-1)!;
    await act(async () => { buttons.find((b: { style?: string }) => b.style === 'destructive').onPress(); });
    await waitFor(() => expect(line(r)).toBeNull());
    expect(r.queryByText(TITLE, hidden)).toBeNull();
  });

  it('its author is blocked: the line goes at once, also while the read after the block still holds it', async () => {
    all = [row('mine', ME, 30), row('ben', BEN, 10, { body: 'A long story' })];
    pin = 'ben';
    const r = await open();
    expect(said(r)).toBe('Pinned: A long story');
    await press(r, 'ben');
    await fireEvent.press(r.getByTestId('space-chat-sheet-block'));
    const [, , buttons] = alert.mock.calls.at(-1)!;
    await act(async () => { buttons.find((b: { style?: string }) => b.style === 'destructive').onPress(); });
    await waitFor(() => expect(line(r)).toBeNull());
    expect(r.queryByText(/A long story/, hidden)).toBeNull();
  });

  it('a block also takes the pin of a message the phone never held, until the next read says whose it was', async () => {
    all = [...Array.from({ length: 5 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    expect(said(r)).toBe(`Pinned: ${TITLE}`);
    await press(r, 'm0');
    await fireEvent.press(r.getByTestId('space-chat-sheet-block'));
    const [, , buttons] = alert.mock.calls.at(-1)!;
    await act(async () => { buttons.find((b: { style?: string }) => b.style === 'destructive').onPress(); });
    await waitFor(() => expect(line(r)).toBeNull());
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await waitFor(() => expect(said(r)).toBe(`Pinned: ${TITLE}`));
  });

  it('the server closes the space: no line', async () => {
    const r = await open();
    expect(line(r)).toBeTruthy();
    mockApi.get.mockImplementation(async () => { throw fail(403); });
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await r.findByTestId('space-chat-closed-note');
    expect(line(r)).toBeNull();
  });
});

describe('a title over the text', () => {
  it('stands over the words at 15.5 / 600, and is said before them', async () => {
    const r = await open();
    const content = within(r.getByTestId('space-chat-content-notice'));
    const title = content.getByTestId('space-chat-title-notice', hidden);
    expect(title).toHaveTextContent(TITLE);
    expect(css(title)).toMatchObject({ fontSize: 15.5, fontWeight: '600', color: fp.ink });
    expect(content.getByText(WORDS, hidden)).toBeTruthy();
    expect(label(r, 'notice').accessibilityLabel).toContain(`am. ${TITLE}. ${WORDS}`);
  });

  it.each([['null', { title: null }], ['no key (an older server)', { title: undefined }], ['a shape this build cannot read', { title: 7 as never }]])('%s: the message looks and reads as today', async (_, extra) => {
    all = [row('ben', BEN, 10, extra)];
    pin = null;
    const r = await open();
    expect(r.queryByTestId('space-chat-title-ben', hidden)).toBeNull();
    expect(label(r, 'ben').accessibilityLabel).toMatch(/^Ben Hall, \d+:\d\d [ap]m\. body ben$/);
  });

  it('a reply\'s quote names the notice by its title, on the page and in the box while one answers it', async () => {
    all = [row('answer', BEN, 40, { parent_message_id: 'notice', parent: { id: 'notice', gone: false, kind: 'text', sender_name: 'Sam Rivera', snippet: WORDS } }), notice(20)];
    const r = await open();
    const quote = r.getByTestId('space-chat-quote-answer', hidden);
    expect(within(quote).getByText(TITLE, hidden)).toBeTruthy();
    expect(within(quote).queryByText(WORDS, hidden)).toBeNull();
    expect(label(r, 'answer').accessibilityLabel).toMatch(new RegExp(`^Replying to Sam Rivera: ${TITLE}\\. `));
    const said = r.getAllByText(TITLE, hidden).length;
    await press(r, 'notice');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    expect(r.getAllByText(TITLE, hidden)).toHaveLength(said + 1);
  });

  it.each([
    ['by its title, where the server says it (growth-project-backend#1475)', { title: TITLE }, TITLE],
    ['by its first words from a server that does not say it', {}, WORDS],
    ['by its first words when it has no title', { title: null }, WORDS],
    ['by its first words when this build cannot read the title', { title: 7 }, WORDS],
  ])('a notice that is not on the phone is quoted %s', async (_how, more, words) => {
    all = [row('answer', BEN, 40, { parent_message_id: 'gone-by', parent: { id: 'gone-by', gone: false, kind: 'text', sender_name: 'Sam Rivera', snippet: WORDS, ...more } })];
    pin = null;
    const r = await open();
    const quote = within(r.getByTestId('space-chat-quote-answer', hidden));
    expect([TITLE, WORDS].filter((w) => quote.queryByText(w, hidden))).toEqual([words]);
    expect(label(r, 'answer').accessibilityLabel).toMatch(new RegExp(`^Replying to Sam Rivera: ${words}`));
  });

  it('"Copy text" takes the title, then the text', async () => {
    const r = await open();
    await press(r, 'notice');
    await fireEvent.press(r.getByTestId('space-chat-sheet-copy'));
    expect(mockCopy).toHaveBeenCalledWith(`${TITLE}\n${WORDS}`);
  });
});

describe('the coach pins', () => {
  it('a client has no such row, on the pinned message or another', async () => {
    const r = await open();
    await press(r, 'ben');
    expect(r.getByTestId('space-chat-sheet')).toBeTruthy();
    expect(pinRow(r)).toBeNull();
    expect(label(r, 'ben').accessibilityActions.map((a: { label: string }) => a.label)).not.toContain('Pin to the top');
  });

  it('"Pin to the top" puts it in the place of the last one, without asking', async () => {
    asCoach();
    const r = await open();
    await press(r, 'ben');
    expect(within(pinRow(r)!).getByText('Pin to the top')).toBeTruthy();
    await fireEvent.press(pinRow(r)!);
    await waitFor(() => expect(said(r)).toBe('Pinned: body ben'));
    expect(alert).not.toHaveBeenCalled();
    expect(mockApi.put.mock.calls).toEqual([['/community/cohorts/c-every/pin', { message_id: 'ben' }, { _sessionGeneration: sessionGeneration() }]]);
    expect(label(r, 'ben').accessibilityLabel).toMatch(/ Pinned\.$/);
    expect(label(r, 'notice').accessibilityLabel).not.toMatch(/ Pinned\.$/);
  });

  it('"Unpin" on the pinned one takes the line down', async () => {
    asCoach();
    const r = await open();
    await press(r, 'notice');
    expect(within(pinRow(r)!).getByText('Unpin')).toBeTruthy();
    await fireEvent.press(pinRow(r)!);
    await waitFor(() => expect(line(r)).toBeNull());
    expect(mockApi.delete.mock.calls).toEqual([['/community/cohorts/c-every/pin', { _sessionGeneration: sessionGeneration() }]]);
  });

  it('the same two are actions on the message for a screen reader', async () => {
    asCoach();
    const r = await open();
    const names = (id: string) => label(r, id).accessibilityActions.map((a: { label: string }) => a.label) as string[];
    expect(names('ben')).toContain('Pin to the top');
    expect(names('notice')).toContain('Unpin');
    const act1 = label(r, 'ben').accessibilityActions.find((a: { label: string }) => a.label === 'Pin to the top');
    await act(async () => { label(r, 'ben').onAccessibilityAction({ nativeEvent: { actionName: act1.name } }); });
    await waitFor(() => expect(said(r)).toBe('Pinned: body ben'));
  });

  it('none on a reply, and none anywhere while the server sends no pin', async () => {
    asCoach();
    all = [row('answer', BEN, 40, { parent_message_id: 'notice', parent: { id: 'notice', gone: false, kind: 'text', sender_name: 'Sam Rivera', snippet: WORDS } }), notice(20)];
    const r = await open();
    await press(r, 'answer');
    expect(r.getByTestId('space-chat-sheet')).toBeTruthy();
    expect(pinRow(r)).toBeNull();
    await r.unmount();
    client.clear();
    pin = undefined;
    const older = await open();
    await press(older, 'notice');
    expect(older.getByTestId('space-chat-sheet')).toBeTruthy();
    expect(pinRow(older)).toBeNull();
  });

  it('refused: the line stays as it was, the page says so, and Try again asks once more', async () => {
    asCoach();
    const r = await open();
    mockApi.put.mockRejectedValueOnce(fail(500));
    await press(r, 'ben');
    await fireEvent.press(pinRow(r)!);
    await r.findByTestId('space-toast');
    expect(said(r)).toBe(`Pinned: ${TITLE}`);
    await fireEvent.press(r.getByText('Try again'));
    await waitFor(() => expect(said(r)).toBe('Pinned: body ben'));
    expect(mockApi.put).toHaveBeenCalledTimes(2);
    expect(r.queryByTestId('space-toast')).toBeNull();
  });

  it('a read that began before the answer does not bring the last pin back', async () => {
    asCoach();
    const r = await open();
    const serve = mockApi.get.getMockImplementation()!;
    const old = later<unknown>();
    const before = readPage();
    mockApi.get.mockImplementationOnce(() => old.wait);
    await act(async () => { void client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    mockApi.get.mockImplementation(serve);
    await press(r, 'ben');
    await fireEvent.press(pinRow(r)!);
    await waitFor(() => expect(said(r)).toBe('Pinned: body ben'));
    await act(async () => { old.go(before); await old.wait; });
    await allAnswered(client);
    expect(said(r)).toBe('Pinned: body ben');
  });

  it('KT-2: an answer that comes after the space closed opens nothing', async () => {
    asCoach();
    const r = await open();
    const slow = later<unknown>();
    mockApi.put.mockImplementationOnce(() => slow.wait);
    await press(r, 'ben');
    await fireEvent.press(pinRow(r)!);
    mockApi.get.mockImplementation(async () => { throw fail(403); });
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await r.findByTestId('space-chat-closed-note');
    await act(async () => { slow.go({ data: { pinned: { message_id: 'ben', title: null, excerpt: 'body ben', kind: 'text', pinned_at: at(59) } } }); await slow.wait; });
    await allAnswered(client);
    expect(r.getByTestId('space-chat-closed-note')).toBeTruthy();
    expect(line(r)).toBeNull();
    expect(r.queryByTestId('space-toast')).toBeNull();
  });
});
