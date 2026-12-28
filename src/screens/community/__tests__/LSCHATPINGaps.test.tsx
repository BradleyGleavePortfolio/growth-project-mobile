// Review seat LS-CHAT-PIN-M-1, #1345 round 1. Not for a merge. NEVER RUN TO AN END: stopped before a result. Meant: G1 and G2 green at
// 1d46589478 (two guards that no case of CHATPINSpace holds), G3 red (finding C1, the failure toast). Check that before you trust them.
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

describe('LS gaps', () => {
  it('G1 a late answer never opens a closed space, not for a moment either', async () => {
    asCoach();
    const r = await open();
    const slow = later<unknown>();
    mockApi.put.mockImplementationOnce(() => slow.wait);
    await press(r, 'ben');
    await fireEvent.press(pinRow(r)!);
    mockApi.get.mockImplementation(async () => { throw fail(403); });
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await r.findByTestId('space-chat-closed-note');
    mockApi.get.mockImplementation(() => new Promise(() => undefined)); // the read after it is still out
    await act(async () => { slow.go({ data: { pinned: { message_id: 'ben', title: null, excerpt: 'body ben', kind: 'text', pinned_at: at(59) } } }); await slow.wait; await new Promise((go) => setTimeout(go, 20)); });
    expect(r.queryByTestId('space-chat-closed-note')).toBeTruthy();
    expect(line(r)).toBeNull();
  });
  it('G2 two pins, the first one\'s answer comes last: the line keeps the second', async () => {
    asCoach();
    all = [row('mine', ME, 30), notice(20), row('ben', BEN, 10), row('dan', BEN, 9)];
    const r = await open();
    const serve = mockApi.get.getMockImplementation()!;
    const slow = later<unknown>();
    mockApi.put.mockImplementationOnce(() => slow.wait);
    await press(r, 'ben'); await fireEvent.press(pinRow(r)!);
    await press(r, 'dan'); await fireEvent.press(pinRow(r)!);
    await waitFor(() => expect(said(r)).toBe('Pinned: body dan'));
    await allAnswered(client);
    mockApi.get.mockImplementation((u: string, c?: never) => (/\/messages$/.test(u) ? new Promise(() => undefined) : serve(u, c))); // the read after it is still out
    await act(async () => { slow.go({ data: { pinned: { message_id: 'ben', title: null, excerpt: 'body ben', kind: 'text', pinned_at: at(59) } } }); await slow.wait; await new Promise((go) => setTimeout(go, 20)); });
    expect(said(r)).toBe('Pinned: body dan');
  });
  it('G3 the failure toast goes after its time in a space where people write', async () => {
    asCoach();
    const r = await open();
    mockApi.put.mockRejectedValueOnce(fail(500));
    await press(r, 'ben'); await fireEvent.press(pinRow(r)!);
    await r.findByTestId('space-toast');
    await allAnswered(client);
    const spy = jest.spyOn(global, 'setTimeout');
    for (let i = 0; i < 3; i += 1) {
      all = [row(`fresh${i}`, BEN, 40 + i), ...all].slice(0, 5);
      await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
      await allAnswered(client);
    }
    const again = spy.mock.calls.filter(([, ms]) => ms === 8000).length;
    spy.mockRestore();
    expect(again).toBe(0);
  });
});
