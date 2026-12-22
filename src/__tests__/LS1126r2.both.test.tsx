/**
 * LS-1126 round 2, both one-to-one chats, against a server that answers as the real one does (the newest 100, or the 100
 * before a time). The harness is that of chatKeepsPlace. Red at 5d6b7c22 by intent, in the order of the AUDIT:
 *   C1 "a first read that fails" and "the signal comes back"; C2 "a pin taken off an older message";
 *   N1 "two reads cross"; N2 "a new coach who has not written yet". The rest is green: the table and the cases around it.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, FlatList, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import api from '../services/api';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
const mockStored = new Map<string, string>();
const mockCold = new Map<string, string>();
jest.mock('../storage/mmkv', () => {
  const store = { getString: (k: string) => mockCold.get(k), getStringAsync: async () => undefined, set: async (k: string, v: string) => { mockStored.set(k, v); }, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
type Ask = { before?: string; limit: number };
type Row = { id: string; coach_id: string; client_id: string; sender_id: string; body: string; created_at: string };
const mockRead = jest.fn();
const mockLegacyRead = jest.fn(async (..._a: unknown[]) => ({ data: {} }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: (ask: unknown) => mockRead(ask, 'me'), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: () => mockLegacyRead() },
  profileApi: { get: async () => ({ data: {} }) },
  coachApi: { getClientMessages: (id: string, ask: unknown) => mockRead(ask, id), markClientThreadRead: () => mockLegacyRead(), sendClientMessage: jest.fn() },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
const mockFlags = { messaging_core_v2: true };
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: mockFlags }) }));
const mockUser = { id: '' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ ...mockUser }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => ({ ...mockUser }) }));
const mockNet = { isOnline: true, isInternetReachable: true };
jest.mock('../hooks/useNetworkStatus', () => ({ ...jest.requireActual('../hooks/useNetworkStatus'), useNetworkStatus: () => ({ ...mockNet }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
const mockParams = { clientId: 'client-1', clientName: 'Alice Smith' };
const mockFocus = { leave: () => undefined as void, back: () => undefined as void };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'chat', name: 'Chat', params: { ...mockParams } }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
  usePreventRemove: jest.fn(),
  useFocusEffect: (cb: () => () => void) => {
    jest.requireActual('react').useEffect(() => {
      let off = cb();
      mockFocus.leave = () => off();
      mockFocus.back = () => { off = cb(); };
      return () => off();
    }, [cb]);
  },
}));

import MessagesScreen from '../screens/client/MessagesScreen';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { releaseOutbox } from '../services/messageOutbox';

type Drawn = { data: Array<Row & { v2?: { deleted?: boolean; pinned_at?: string | null } }>; renderItem: (a: object) => React.ReactElement };
/** What the list was last given. */
const drawn = { last: {} as Drawn };
const listRender = FlatList.prototype.render;
/** What the server keeps for each chat, oldest first. */
const threads: Record<string, Row[]> = {};
const answer = ({ before, limit }: Ask, id: string) => ({ data: { messages: threads[id].filter((m) => !before || m.created_at < before).slice(-limit) } });
const chats = [
  { chat: "the client's chat", Page: MessagesScreen, me: 'client-1', other: 'coach-9', thread: 'me', styleB: true },
  { chat: "the client's chat, the plain look", Page: MessagesScreen, me: 'client-1', other: 'coach-9', thread: 'me', styleB: false },
  { chat: "the coach's chat", Page: ClientMessagesScreen, me: 'coach-9', other: 'client-1', thread: 'client-1', styleB: true },
];

describe.each(chats)('$chat', ({ Page, me, other, thread, styleB }) => {
  const isCoach = me === 'coach-9';
  const row = (i: number, o: Partial<Row> = {}): Row => ({ id: `n${i}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: other, body: `number ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(), ...o });
  const rows = (n: number) => Array.from({ length: n }, (_x, i) => row(i));
  const send = jest.fn();
  let listeners: Array<() => void> = [];
  const appIs = (state: string) => { Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: state }); listeners.forEach((l) => l()); };

  beforeEach(async () => {
    jest.clearAllMocks();
    releaseOutbox();
    await AsyncStorage.clear();
    jest.replaceProperty(featureFlags, 'c3StyleB', styleB);
    mockStored.clear();
    mockCold.clear();
    mockNet.isOnline = true;
    mockFlags.messaging_core_v2 = true;
    mockUser.id = me;
    mockParams.clientId = 'client-1';
    mockRead.mockImplementation(async (ask: Ask, id: string) => answer(ask, id));
    (api.get as jest.Mock).mockResolvedValue({ data: { items: [], next_cursor: null, total_unread: 0 } });
    send.mockImplementation(async (body: { body: string; client_message_id: string }) => {
      const sent = { ...row(900), id: 'sent', sender_id: me, body: body.body, client_message_id: body.client_message_id };
      threads[thread] = [...threads[thread], sent];
      return { data: sent };
    });
    (api.post as jest.Mock).mockImplementation(async (url: string, body: never) => (/messages$/.test(url) ? send(body) : { data: {} }));
    jest.spyOn(FlatList.prototype, 'render').mockImplementation(function render(this: FlatList) { drawn.last = this.props as unknown as Drawn; return listRender.call(this); });
    jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    listeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, heard) => {
      const l = heard as unknown as () => void;
      listeners.push(l);
      return { remove: () => { listeners = listeners.filter((x) => x !== l); } } as never;
    });
    appIs('active');
  });
  afterEach(() => { jest.restoreAllMocks(); });

  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const open = async (n: number) => {
    threads[thread] = rows(n);
    const u = await render(<Page />);
    let list = (await u.findAllByLabelText(/Message: number/))[0].parent!;
    while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
    await settle();
    const shown = () => list.props.data as Array<Row & { pending?: boolean }>;
    /** The page is `y` down 1,400 of messages in a list 560 tall. */
    const at = (y: number, content = 1400) => fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: content }, layoutMeasurement: { width: 360, height: 560 } } });
    return {
      u, list, at, shown,
      ids: () => shown().map((m) => m.id),
      older: async () => { await fireEvent.press(u.getByText('Load older')); await settle(); },
      up: async () => { await at(840); await at(300); },
    };
  };
  const arrive = async (...more: Row[]) => { threads[thread] = [...threads[thread], ...more]; await act(async () => mockPing.arrives()); await settle(); };
  /** What was marked as read so far: up to which message, or everything (the old way). */
  const marks = () => [
    ...(api.post as jest.Mock).mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, body]) => (body as { up_to_message_id: string }).up_to_message_id),
    ...mockLegacyRead.mock.calls.map(() => 'everything'),
  ];


  const THREADS = [0, 1, 29, 30, 31, 100, 101, 200, 600];
  describe('table: what is on the page after Load older and another read', () => {
    it.each(THREADS.flatMap((n) => [0, 1, 2, 5].map((taps) => [n, taps] as const)))('%i messages, %i taps', async (n, taps) => {
      threads[thread] = rows(n);
      const u = await render(<Page />);
      await settle();
      const flat = () => drawn.last;
      let on = Math.min(n, 100);
      for (let i = 0; i < taps; i += 1) {
        if (!u.queryByText('Load older')) break;
        await fireEvent.press(u.getByText('Load older'));
        await settle();
        on = Math.min(n, on + 100);
      }
      expect(flat().data.map((m) => m.id)).toEqual(rows(n).slice(n - on).map((m) => m.id));
      if (n > 1) threads[thread] = threads[thread].map((m) => (m.id === `n${n - 1}` ? { ...m, body: 'new words' } : m.id === `n${n - 2}` ? ({ ...m, body: null, deleted: true } as never) : m));
      await arrive(row(n), row(n + 1, { created_at: row(n).created_at }));
      expect(flat().data.map((m) => m.id)).toEqual(rows(n + 2).slice(n - on).map((m) => m.id));
      if (n > 1) {
        expect(flat().data.find((m) => m.id === `n${n - 1}`)?.body).toBe('new words');
        expect(flat().data.find((m) => m.id === `n${n - 2}`)?.v2?.deleted).toBe(true);
      }
      expect(Boolean(u.queryByText('Load older'))).toBe(on < n || (n % 100 === 0 && n > 0 && on === n && taps === n / 100 - 1));
      await act(async () => { mockFocus.leave(); mockFocus.back(); });
      await settle();
      expect(flat().data).toHaveLength(on + 2);
      await u.unmount();
    });
  });

  it('C2 a pin taken off an older message: the row says so', async () => {
    const pinned = (o: string | null) => threads[thread].map((m) => (m.id === 'n5' ? ({ ...m, pinned_at: o } as never) : m));
    threads[thread] = rows(130);
    threads[thread] = pinned('2026-11-02T00:00:00.000Z');
    const u = await render(<Page />);
    await settle();
    (api.delete as jest.Mock).mockImplementation(async (url: string) => { if (/n5\/pin$/.test(url)) threads[thread] = pinned(null); return { data: threads[thread][5] }; });
    await fireEvent.press(u.getByText('Load older'));
    await settle();
    const flat = () => drawn.last;
    expect(flat().data.find((m) => m.id === 'n5')?.v2?.pinned_at).toBeTruthy();
    await fireEvent(u.getAllByLabelText(/Message: number 5(\D|$)/)[0], 'longPress');
    await fireEvent.press(await u.findByText('Unpin'));
    await settle();
    expect(api.delete).toHaveBeenCalled();
    expect(flat().data.find((m) => m.id === 'n5')?.v2?.pinned_at ?? null).toBeNull();
  });

  it('C1 a first read that fails and a tap to try again: what is then on the screen counts as read', async () => {
    threads[thread] = rows(5);
    mockRead.mockImplementationOnce(async () => { throw Object.assign(new Error('offline'), { isAxiosError: true }); });
    const u = await render(<Page />);
    await settle();
    await fireEvent.press(u.getByText(/could not be loaded|Could not load messages/i));
    await settle();
    expect(drawn.last.data).toHaveLength(5);
    expect(marks()).toEqual(['n4']);
  });

  it('the screen is locked (iPhone says inactive first): not read until it is open again', async () => {
    await open(5);
    appIs('inactive');
    await arrive(row(5));
    appIs('background');
    expect(marks()).toEqual(['n4']);
    appIs('inactive');
    expect(marks()).toEqual(['n4']);
    await act(async () => appIs('active'));
    expect(marks()).toEqual(['n4', 'n5']);
  });

  it('N1 two reads cross and the older answer comes last: the newest message is marked when the reader comes down to it', async () => {
    const c = await open(5);
    await c.up();
    let slow: () => void = () => undefined;
    mockRead.mockImplementationOnce((ask: Ask, id: string) => { const was = answer(ask, id); return new Promise((r) => { slow = () => r(was); }); });
    await act(async () => mockPing.arrives());
    await arrive(row(5));
    await act(async () => slow());
    await settle();
    expect(c.ids()).toEqual(rows(6).map((m) => m.id));
    await c.at(840);
    await settle();
    expect(marks()).toEqual(['n4', 'n5']);
  });

  if (!isCoach) {
    if (styleB) {
      it('C1 the signal comes back: what is then on the screen counts as read', async () => {
        threads[thread] = rows(5);
        mockNet.isOnline = false;
        mockRead.mockImplementation(async () => { throw Object.assign(new Error('offline'), { isAxiosError: true }); });
        const u = await render(<Page />);
        await settle();
        mockRead.mockImplementation(async (ask: Ask, id: string) => answer(ask, id));
        mockNet.isOnline = true;
        await u.rerender(<Page />);
        await settle();
        expect(drawn.last.data).toHaveLength(5);
        expect(marks()).toEqual(['n4']);
      });
    }

    it('N2 a new coach who has not written yet: nothing of the last coach\'s chat stays', async () => {
      const old = rows(3).map((m) => ({ ...m, sender_role: 'coach' }));
      mockCold.set('messages_thread_client_client-1', JSON.stringify(old));
      threads[thread] = [];
      const u = await render(<Page />);
      await settle();
      expect(drawn.last.data).toEqual([]);
    });

    it('opens from the copy on the phone, then the page joins it', async () => {
      const old = rows(100).map((m) => ({ ...m, sender_role: 'coach' }));
      mockCold.set('messages_thread_client_client-1', JSON.stringify(old));
      threads[thread] = rows(107);
      const u = await render(<Page />);
      await settle();
      expect(drawn.last.data.map((m) => m.id)).toEqual(rows(107).map((m) => m.id));
      expect(JSON.parse(mockStored.get('messages_thread_client_client-1')!)).toHaveLength(100);
    });
  }
});
