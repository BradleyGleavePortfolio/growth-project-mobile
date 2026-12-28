// Review seat LS-CHAT-PIN-M-1, #1345 round 1. Not for a merge. The attacks that ran at 1d46589478: most cases print what they saw
// (console.log) and only A6, A7, A10 and A11 expect. The played server above the first describe is CHATPINSpace's own, copied.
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

const listRef = (r: R) => r.getByTestId('space-chat-list').props;
const names = (r: R, id: string) => (label(r, id).accessibilityActions ?? []).map((a: { label: string }) => a.label) as string[];
const wait = (ms: number) => act(async () => { await new Promise((go) => setTimeout(go, ms)); });
const NOPE = { isAxiosError: true, response: { status: 403, data: { error: 'forbidden', code: 'community.message.coach_only' } } };

describe('LS attacks', () => {
  it('A1 a platform owner in another coach\'s space is offered a Pin that the server always refuses', async () => {
    asCoach(); mockRole = 'owner'; mockUser = { id: 'owner-1', role: 'owner', name: 'O', coach_id: null };
    const r = await open();
    mockApi.put.mockRejectedValue(Object.assign(new Error('x'), NOPE));
    console.log('A1 owner sees', names(r, 'ben'));
    await press(r, 'ben');
    if (pinRow(r)) { await fireEvent.press(pinRow(r)!); await r.findByTestId('space-toast'); console.log('A1 words', r.getByTestId('space-toast-stack').props.children[0].props.children); }
  });

  it('A2 the failure toast: does a redraw start its 8 seconds over?', async () => {
    asCoach();
    const r = await open();
    mockApi.put.mockRejectedValueOnce(fail(500));
    await press(r, 'ben');
    await fireEvent.press(pinRow(r)!);
    await r.findByTestId('space-toast');
    await allAnswered(client);
    const spy = jest.spyOn(global, 'setTimeout');
    const eights = () => spy.mock.calls.filter(([, ms]) => ms === 8000).length;
    const pairs = r.getByTestId('space-chat-list').props;
    void pairs;
    for (let i = 0; i < 5; i += 1) {
      all = [row(`fresh${i}`, BEN, 40 + i), ...all].slice(0, 5);
      await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
      await allAnswered(client);
    }
    console.log('A2 8000 ms timers started by 5 reads of the space:', eights());
    const vp = listRef(r).viewabilityConfigCallbackPairs[0];
    const before = eights();
    for (let i = 0; i < 4; i += 1) await act(async () => { vp.onViewableItemsChanged({ viewableItems: [{ key: `fresh${i}` }] }); });
    console.log('A2 8000 ms timers started by 4 scroll steps:', eights() - before);
    spy.mockRestore();
  });

  it('A3 the way back while each page read is broken off by a ping: it still ends there, or at the oldest', async () => {
    all = [...Array.from({ length: 17 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20), ...Array.from({ length: 6 }, (_, i) => row(`o${i}`, BEN, 10 - i))];
    const r = await open();
    const serve = mockApi.get.getMockImplementation()!;
    let cut = 0;
    mockApi.get.mockImplementation(async (url: string, c?: { params?: { before?: string } }) => {
      if (/\/messages$/.test(url) && c?.params?.before && cut < 4) { cut += 1; void client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); await new Promise((go) => setTimeout(go, 30)); }
      return serve(url, c);
    });
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(toIndex).toHaveBeenCalled(), { timeout: 6000 });
    const { data } = listRef(r);
    console.log('A3 cut', cut, 'went to', data[toIndex.mock.calls[0][0].index].key, 'reads', reads().length, 'busy', !!r.queryByTestId('space-chat-pinned-busy', hidden));
  });

  it('A4 a new message comes while the list is still on its way: where does it end?', async () => {
    all = [...Array.from({ length: 21 }, (_, i) => row(`m${i}`, BEN, 40 - i)), notice(10), ...Array.from({ length: 9 }, (_, i) => row(`o${i}`, BEN, 9 - i))];
    const r = await open();
    let known = 3; let asked = 0;
    toIndex.mockReset().mockImplementation(({ index }: { index: number }) => {
      asked += 1;
      if (known >= index) return;
      listRef(r).onScrollToIndexFailed({ index, averageItemLength: 80, highestMeasuredFrameIndex: known });
      known += 2;
    });
    await fireEvent.press(line(r)!);
    await waitFor(() => expect(asked).toBeGreaterThan(3), { timeout: 5000 });
    all = [row('new1', BEN, 55), row('new2', BEN, 54), ...all];
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await wait(2500);
    const { data } = listRef(r);
    console.log('A4 last asked', data[toIndex.mock.calls.at(-1)![0].index].key, 'lit', litFar(r, 'notice'));
  });

  it('A5 a pinned voice note whose player the server left out: what does a tap do?', async () => {
    all = [row('mine', ME, 30), row('v', SAM, 20, { kind: 'voice', body: null, voice_note: null })];
    pin = 'v';
    const r = await open();
    toIndex.mockClear();
    console.log('A5 line', said(r));
    if (line(r)) await fireEvent.press(line(r)!);
    await allAnswered(client);
    console.log('A5 scrolled', toIndex.mock.calls.length, 'toast', !!r.queryByTestId('space-toast'));
  });

  it('A6 lost answer to a Pin that was done: the line, the toast, and Try again', async () => {
    asCoach();
    const r = await open();
    mockApi.put.mockImplementationOnce(async (_u: string, b: { message_id: string }) => { pin = b.message_id; throw Object.assign(new Error('timeout'), { isAxiosError: true }); });
    await press(r, 'ben');
    await fireEvent.press(pinRow(r)!);
    await r.findByTestId('space-toast');
    await allAnswered(client);
    console.log('A6 line', said(r), 'toast', r.getByTestId('space-toast-stack').props.children[0].props.children);
    await fireEvent.press(r.getByText('Try again'));
    await allAnswered(client);
    expect(said(r)).toBe('Pinned: body ben');
    expect(r.queryByTestId('space-toast')).toBeNull();
  });

  it('A7 rolling release: one read from an old server in between', async () => {
    asCoach();
    const r = await open();
    const was = pin; pin = undefined;
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await allAnswered(client);
    expect(line(r)).toBeNull(); expect(names(r, 'ben')).not.toContain('Pin to the top');
    pin = was;
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await allAnswered(client);
    expect(said(r)).toBe(`Pinned: ${TITLE}`);
  });

  it('A8 leaves the page in the middle of the way, and of a Pin: nothing breaks', async () => {
    asCoach();
    all = [...Array.from({ length: 17 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const err = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = await open();
    const slow = later<unknown>(); const serve = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation((url: string, c?: { params?: { before?: string } }) => (c?.params?.before ? slow.wait : serve(url, c)));
    const put = later<unknown>(); mockApi.put.mockImplementationOnce(() => put.wait);
    await fireEvent.press(line(r)!);
    await press(r, 'm1'); await fireEvent.press(pinRow(r)!);
    await r.unmount();
    await act(async () => { put.no(fail(500)); slow.go(readPage('m4')); await slow.wait; });
    await wait(50);
    console.log('A8 errors', err.mock.calls.map((c) => String(c[0]).slice(0, 160)));
    err.mockRestore();
  });

  it('A9 double tap on the line while it reads, and on Pin: one walk, one put each', async () => {
    all = [...Array.from({ length: 17 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    toIndex.mockClear();
    const press1 = line(r)!;
    await act(async () => { press1.props.onClick?.({ nativeEvent: {} }); press1.props.onClick?.({ nativeEvent: {} }); });
    await waitFor(() => expect(toIndex).toHaveBeenCalled());
    await allAnswered(client);
    console.log('A9 reads', reads(), 'scrolls', toIndex.mock.calls.length);
  });

  it('A10 pinned message removed by another coach device while the way is on: ends quietly', async () => {
    all = [...Array.from({ length: 17 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    const serve = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, c?: { params?: { before?: string } }) => {
      if (c?.params?.before === 'm9') { all = all.filter((m) => m.id !== 'notice'); pin = null; }
      return serve(url, c);
    });
    toIndex.mockClear();
    await fireEvent.press(line(r)!);
    await allAnswered(client);
    console.log('A10 line', said(r), 'scrolls', toIndex.mock.calls.length, 'busy', !!r.queryByTestId('space-chat-pinned-busy', hidden));
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await allAnswered(client);
    expect(line(r)).toBeNull();
  });

  it('A11 play: 60 random runs of pins, unpins, lost answers, refusals and reads; at rest the page and the server say the same', async () => {
    let bad = 0; const seedOf = (n: number) => { let s = n * 7919 + 17; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };
    for (let run = 0; run < 60; run += 1) {
      const rnd = seedOf(run + 1);
      asCoach(); all = [row('mine', ME, 30), notice(20), row('ben', BEN, 10), row('dan', BEN, 9)]; pin = 'notice';
      const done = async (to: string | null) => {
        await new Promise((go) => setTimeout(go, rnd() * 12));
        const kind = rnd();
        if (kind < 0.2) throw fail(500);
        pin = to;
        const answer = { data: pinned() };
        await new Promise((go) => setTimeout(go, rnd() * 12));
        if (kind < 0.45) throw Object.assign(new Error('lost'), { isAxiosError: true });
        return answer;
      };
      mockApi.put.mockImplementation((_u: string, b: { message_id: string }) => done(b.message_id));
      mockApi.delete.mockImplementation(() => done(null));
      const base = mockApi.get.getMockImplementation()!;
      mockApi.get.mockImplementation(async (u: string, c?: never) => { const a = await base(u, c); await new Promise((go) => setTimeout(go, rnd() * 10)); return a; });
      const r = await open();
      for (let step = 0; step < 6; step += 1) {
        const id = ['notice', 'ben', 'dan'][Math.floor(rnd() * 3)];
        const a = label(r, id).accessibilityActions.find((x: { name: string }) => x.name === 'pin');
        if (a) await act(async () => { label(r, id).onAccessibilityAction({ nativeEvent: { actionName: 'pin' } }); await new Promise((go) => setTimeout(go, rnd() * 15)); });
        if (rnd() < 0.3) await act(async () => { void client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
      }
      await wait(60); await allAnswered(client);
      const m = all.find((x) => x.id === pin);
      const want = m ? `Pinned: ${m.title ?? m.body}` : undefined;
      if (said(r) !== want) { bad += 1; console.log('A11 run', run, 'page', said(r), 'server', want); }
      mockApi.get.mockImplementation(base);
      await r.unmount(); client.clear();
    }
    console.log('A11 wrong at rest', bad, 'of 60');
    expect(bad).toBe(0);
  }, 60_000);

  it('A12 what a title and a mention say together, and a title alone on a photo', async () => {
    all = [row('ph', SAM, 40, { kind: 'image', title: 'Plates', body: '', image: { url: null, width: 4, height: 3 } }), notice(20)];
    pin = 'ph';
    const r = await open();
    console.log('A12', label(r, 'ph').accessibilityLabel, '|', said(r));
  });

  it('A13 offline: a tap on a far pin, and the coach\'s Pin', async () => {
    asCoach();
    all = [...Array.from({ length: 7 }, (_, i) => row(`m${i}`, BEN, 50 - i)), notice(20)];
    const r = await open();
    const off = async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true }); };
    mockApi.get.mockImplementation(off); mockApi.put.mockImplementation(off); mockNet.isOnline = false;
    await fireEvent.press(line(r)!);
    await r.findByTestId('space-toast', undefined, { timeout: 8000 });
    console.log('A13 way', r.getByTestId('space-toast-stack').props.children[0].props.children);
    await press(r, 'm1'); await fireEvent.press(pinRow(r)!);
    await wait(100);
    console.log('A13 pin', r.getByTestId('space-toast-stack').props.children[0].props.children, said(r));
  }, 20_000);
});
