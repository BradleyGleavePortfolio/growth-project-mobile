/**
 * Both one-to-one chats, one rule: the reader keeps the place, never loses a message that was on the page, and a message
 * counts as read when it was on the screen. The server below answers as the real one does: the newest `limit` rows, or
 * those before a time (strictly), so a page that is not full holds the whole chat.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, AppState, FlatList, Platform } from 'react-native';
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
/** What the phone kept, for a build whose storage answers at once. */
const mockCold = new Map<string, string>();
jest.mock('../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async (k: string) => mockCold.get(k), set: async (k: string, v: string) => { mockStored.set(k, v); }, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
type Ask = { before?: string; limit: number };
type Row = { id: string; coach_id: string; client_id: string; sender_id: string; body: string; created_at: string };
type Drawn = { data: Array<Row & { v2?: { deleted?: boolean; pinned_at?: string | null; edited_at?: string | null; reply_to?: { preview: string } | null } }> };
/** What the list was last given, an empty chat too. */
const drawn = { last: {} as Drawn };
const listRender = FlatList.prototype.render;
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
/** Every part of the page that asked about its focus, as the real one tells them all: the chat, and its green bar for the clock. */
const mockAsked = new Set<{ leave: () => void; back: () => void }>();
const mockFocus = { leave: () => mockAsked.forEach((one) => one.leave()), back: () => mockAsked.forEach((one) => one.back()) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'chat', name: 'Chat', params: { ...mockParams } }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
  usePreventRemove: jest.fn(),
  useFocusEffect: (cb: () => void | (() => void)) => { // as the real one: a page may have two, and one may hand back nothing
    jest.requireActual('react').useEffect(() => {
      let off = cb();
      const one = { leave: () => off?.(), back: () => { off = cb(); } };
      mockAsked.add(one);
      return () => { mockAsked.delete(one); off?.(); };
    }, [cb]);
  },
}));

import MessagesScreen from '../screens/client/MessagesScreen';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { releaseOutbox } from '../services/messageOutbox';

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
    (api.get as jest.Mock).mockImplementation(async (url: string) => ({ data: url === '/v1/clients/me/coach' ? { id: 'coach-9', name: 'Coach Nine' } : { items: [], next_cursor: null, total_unread: 0 } }));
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

  describe('what was on the page stays', () => {
    it('older messages are loaded and another one arrives: the ones being read stay, and Load older is not offered again', async () => {
      const c = await open(130);
      await c.older();
      expect(c.ids()).toHaveLength(130);
      expect(c.u.queryByText('Load older')).toBeNull();
      await arrive(row(130));
      expect(c.ids()).toEqual(rows(131).map((m) => m.id));
      expect(c.u.queryByText('Load older')).toBeNull();
      await act(async () => { mockFocus.leave(); mockFocus.back(); });
      await settle();
      expect(c.ids()).toHaveLength(131);
      expect(c.u.queryByText('Load older')).toBeNull();
    });

    it('a message the server no longer sends goes and an edited one shows its new words; the older ones stay', async () => {
      const c = await open(130);
      await c.older();
      threads[thread] = threads[thread].filter((m) => m.id !== 'n80').map((m) => (m.id === 'n90' ? { ...m, body: 'new words' } : m));
      await arrive(row(130), row(131));
      expect(c.ids()).toEqual(rows(132).map((m) => m.id).filter((id) => id !== 'n80'));
      expect(c.shown().find((m) => m.id === 'n90')?.body).toBe('new words');
    });

    it('a short chat whose first message is gone from the server: it goes from the page too', async () => {
      const c = await open(5);
      threads[thread] = threads[thread].slice(1);
      await arrive(row(5));
      expect(c.ids()).toEqual(['n1', 'n2', 'n3', 'n4', 'n5']);
    });

    it('99, 100 and 101 messages: from a full page on the list holds its place, and nothing falls off the page', async () => {
      const c = await open(99);
      expect(c.list.props.maintainVisibleContentPosition).toBeUndefined();
      expect(c.u.queryByText('Load older')).toBeNull();
      await arrive(row(99));
      expect(c.list.props.maintainVisibleContentPosition).toMatchObject({ minIndexForVisible: expect.any(Number) });
      expect(c.u.queryByText('Load older')).toBeNull(); // all of it is on the page
      await arrive(row(100));
      expect(c.ids()).toEqual(rows(101).map((m) => m.id));
      expect(c.u.queryByText('Load older')).toBeNull();
    });

    it('exactly one page: Load older is offered once, and not again when a message arrives', async () => {
      const c = await open(100);
      await c.older();
      expect(c.u.queryByText('Load older')).toBeNull();
      await arrive(row(100));
      expect(c.ids()).toHaveLength(101);
      expect(c.u.queryByText('Load older')).toBeNull();
    });

    it('two messages of the same millisecond at the edge of the page: both stay', async () => {
      const c = await open(100);
      threads[thread][1] = { ...threads[thread][1], created_at: threads[thread][0].created_at };
      await act(async () => mockPing.arrives());
      await arrive(row(100));
      expect([...c.ids()].sort()).toEqual(rows(101).map((m) => m.id).sort());
    });

    it('back on the page after 150 new messages: every one of them can still be reached with Load older', async () => {
      const c = await open(150);
      await c.older();
      await act(async () => mockFocus.leave());
      threads[thread] = rows(300);
      await act(async () => mockFocus.back());
      await settle();
      expect(c.ids()).toContain('n299');
      for (let i = 0; i < 4 && c.u.queryByText('Load older'); i += 1) await c.older();
      expect(c.ids()).toEqual(rows(300).map((m) => m.id));
    });

    it('older messages asked for before 150 new ones came: they do not go under a page they no longer join', async () => {
      const c = await open(150);
      let late: () => void = () => undefined;
      mockRead.mockImplementationOnce((ask: Ask, id: string) => new Promise((r) => { late = () => r(answer(ask, id)); }));
      await act(async () => { c.u.getByLabelText('Load older messages').props.onClick({}); }); // a tap that is not waited for
      await arrive(...rows(300).slice(150));
      await act(async () => late());
      await settle();
      expect(c.ids()).toEqual(rows(300).slice(200).map((m) => m.id));
      for (let i = 0; i < 4 && c.u.queryByText('Load older'); i += 1) await c.older();
      expect(c.ids()).toEqual(rows(300).map((m) => m.id));
    });

    it('a message sent while a read is on its way stays when the read comes back without it', async () => {
      const c = await open(5);
      await c.u.findByLabelText('Message text');
      const early = answer({ limit: 100 }, thread);
      let comes: () => void = () => undefined;
      mockRead.mockImplementationOnce(() => new Promise((r) => { comes = () => r(early); }));
      await act(async () => mockPing.arrives());
      mockRead.mockImplementation(() => new Promise(() => undefined)); // no later read helps
      await fireEvent.changeText(c.u.getByLabelText('Message text'), 'on my way');
      await fireEvent.press(c.u.getByLabelText('Send message'));
      await waitFor(() => expect(c.shown().filter((m) => !m.pending).map((m) => m.body)).toContain('on my way'));
      await act(async () => comes());
      await settle();
      expect(c.shown().map((m) => m.body)).toContain('on my way');
    });

    // PHONE-FINDS-3-M: the page is read at its opening, at every ping and every minute, so two reads can be out at once.
    it('two reads are out and the one asked first answers last, or fails: the page stays as the newer answer made it', async () => {
      const c = await open(5);
      const out: Array<{ comes: () => void; fails: () => void }> = [];
      mockRead.mockImplementation((ask: Ask, id: string) => {
        const then = answer(ask, id); // what the server holds as it is asked
        return new Promise((r, no) => { out.push({ comes: () => r(then), fails: () => no(new Error('down')) }); });
      });
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      await act(async () => mockPing.arrives()); // asked first
      await act(async () => mockPing.arrives());
      threads[thread] = threads[thread].map((m) => (m.id === 'n4' ? { ...m, body: 'new words' } : m));
      await act(async () => mockPing.arrives()); // asked last
      await act(async () => out[2].comes());
      await settle();
      expect(c.shown().find((m) => m.id === 'n4')?.body).toBe('new words');
      await act(async () => out[1].comes());
      await act(async () => out[0].fails());
      await settle();
      expect(c.shown().find((m) => m.id === 'n4')?.body).toBe('new words');
      expect(c.u.queryByText(/could not be loaded|Could not load messages/i)).toBeNull();
    });

    if (!isCoach) {
      it('a message still waiting to be sent stays through every read', async () => {
        const c = await open(130);
        await c.older();
        send.mockRejectedValue(Object.assign(new Error('offline'), { isAxiosError: true }));
        await fireEvent.changeText(await c.u.findByLabelText('Message text'), 'on my way');
        await fireEvent.press(c.u.getByLabelText('Send message'));
        await waitFor(() => expect(c.shown().filter((m) => m.pending).map((m) => m.body)).toEqual(['on my way']));
        await arrive(row(130));
        expect(c.ids()).toHaveLength(132);
        threads[thread] = rows(300);
        await arrive();
        expect(c.shown().filter((m) => m.pending).map((m) => m.body)).toEqual(['on my way']);
      });

      it('the copy kept on the phone for the next start is the newest page, however many are on the page', async () => {
        const kept = () => (JSON.parse(mockStored.get('messages_thread_client_client-1') ?? '[]') as Row[]).map((m) => m.id);
        const c = await open(130);
        await c.older();
        await arrive(row(130));
        expect(c.ids()).toHaveLength(131);
        expect(kept()).toEqual(rows(131).slice(-100).map((m) => m.id));
        await fireEvent.changeText(await c.u.findByLabelText('Message text'), 'on my way');
        await fireEvent.press(c.u.getByLabelText('Send message'));
        await waitFor(() => expect(kept()).toContain('sent'));
        expect(kept()).toHaveLength(100);
      });

      it('another coach: nothing of the old chat stays', async () => {
        const c = await open(130);
        await c.older();
        threads[thread] = [row(500, { id: 'other', sender_id: 'coach-2', body: 'welcome' })];
        await arrive();
        expect(c.ids()).toEqual(['other']);
      });
    }

    it('another person in the same page: the old chat is gone at once, and a late answer of it does not come back', async () => {
      const c = await open(130);
      let late: () => void = () => undefined;
      const old = answer({ before: row(30).created_at, limit: 100 }, thread);
      mockRead.mockImplementationOnce(() => new Promise((r) => { late = () => r(old); }));
      await act(async () => { c.u.getByLabelText('Load older messages').props.onClick({}); }); // a tap that is not waited for
      const next = [row(500, { id: 'other', body: 'number of someone else' })];
      threads['client-2'] = next;
      threads.me = isCoach ? [] : next;
      let first: () => void = () => undefined;
      mockRead.mockImplementationOnce((ask: Ask, id: string) => new Promise((r) => { first = () => r(answer(ask, id)); }));
      if (isCoach) mockParams.clientId = 'client-2'; else mockUser.id = 'client-2';
      await c.u.rerender(<Page />);
      expect(Boolean(c.u.queryAllByLabelText(/Message: number \d/).length)).toBe(false);
      await act(async () => first());
      await c.u.findByLabelText(/Message: number of someone else/);
      await act(async () => late());
      await settle();
      expect(Boolean(c.u.queryAllByLabelText(/Message: number \d/).length)).toBe(false);
    });
  });

  describe('any length of chat: what is on the page after Load older and another read', () => {
    it.each([0, 1, 29, 30, 31, 100, 101, 200, 600].flatMap((n) => [0, 1, 2, 5].map((taps) => [n, taps] as const)))('%i messages, %i taps', async (n, taps) => {
      threads[thread] = rows(n);
      const u = await render(<Page />);
      await settle();
      const shown = () => drawn.last.data;
      let on = Math.min(n, 100);
      for (let i = 0; i < taps; i += 1) {
        if (!u.queryByText('Load older')) break;
        await fireEvent.press(u.getByText('Load older'));
        await settle();
        on = Math.min(n, on + 100);
      }
      expect(shown().map((m) => m.id)).toEqual(rows(n).slice(n - on).map((m) => m.id));
      if (n > 1) threads[thread] = threads[thread].map((m) => (m.id === `n${n - 1}` ? { ...m, body: 'new words' } : m.id === `n${n - 2}` ? ({ ...m, body: null, deleted: true } as never) : m));
      await arrive(row(n), row(n + 1, { created_at: row(n).created_at }));
      expect(shown().map((m) => m.id)).toEqual(rows(n + 2).slice(n - on).map((m) => m.id));
      if (n > 1) {
        expect(shown().find((m) => m.id === `n${n - 1}`)?.body).toBe('new words');
        expect(shown().find((m) => m.id === `n${n - 2}`)?.v2?.deleted).toBe(true);
      }
      expect(Boolean(u.queryByText('Load older'))).toBe(on < n || (n % 100 === 0 && n > 0 && on === n && taps === n / 100 - 1));
      await act(async () => { mockFocus.leave(); mockFocus.back(); });
      await settle();
      expect(shown()).toHaveLength(on + 2);
    });
  });

  describe('a message shows its own change, also one older than the newest page', () => {
    const PIN = '2026-11-02T00:00:00.000Z';
    const change = (id: string, o: object) => { threads[thread] = threads[thread].map((m) => (m.id === id ? ({ ...m, ...o } as Row) : m)); };
    /** As the server answers an action: the row with its change, without the words of the message it replies to. */
    const said = (id: string) => ({ ...threads[thread].find((m) => m.id === id)!, reply_to: { id: 'n1', sender_id: null, kind: 'unavailable', preview: '' } });
    const serve = () => {
      (api.get as jest.Mock).mockImplementation(async (url: string) => ({ data: { items: String(url).endsWith('/pins') ? threads[thread].filter((m) => (m as never as { pinned_at?: string }).pinned_at) : [], next_cursor: null, total_unread: 0 } }));
      const idOf = (url: string) => /messages\/(n\d+)/.exec(url)![1];
      (api.post as jest.Mock).mockImplementation(async (url: string) => { if (!url.endsWith('/pin')) return { data: {} }; change(idOf(url), { pinned_at: PIN }); return { data: said(idOf(url)) }; });
      (api.patch as jest.Mock).mockImplementation(async (url: string, b: { body: string }) => { change(idOf(url), { body: b.body, edited_at: PIN }); return { data: said(idOf(url)) }; });
      (api.delete as jest.Mock).mockImplementation(async (url: string) => { change(idOf(url), url.endsWith('/pin') ? { pinned_at: null } : { body: null, deleted: true, pinned_at: null }); return { data: said(idOf(url)) }; });
    };
    /** 130 messages of the last hours, all on the page; n5 is mine, a reply, and not in the newest 100. */
    const openAll = async (o: object = {}) => {
      threads[thread] = rows(130).map((m, i) => ({ ...m, created_at: new Date(Date.now() - (130 - i) * 60000).toISOString() }));
      change('n5', { sender_id: me, reply_to_id: 'n1', reply_to: { id: 'n1', sender_id: other, kind: 'text', preview: 'what was asked' }, ...o });
      serve();
      const u = await render(<Page />);
      await settle();
      await fireEvent.press(u.getByText('Load older'));
      await settle();
      const n5 = () => drawn.last.data.find((m) => m.id === 'n5')!;
      const menu = async () => { await fireEvent(u.getAllByLabelText(/Message: number 5(\D|$)/)[0], 'longPress'); };
      const choose = async (what: string) => { await menu(); await fireEvent.press(u.getByText(what)); await settle(); };
      return { u, n5, menu, choose };
    };

    it('Unpin: the row, the bar and the menu agree', async () => {
      const c = await openAll({ pinned_at: PIN });
      expect(c.n5().v2?.pinned_at).toBe(PIN);
      expect(c.u.queryByTestId('thread-pinned-bar')).toBeTruthy();
      await c.choose('Unpin');
      expect(api.delete).toHaveBeenCalledTimes(1);
      expect(c.n5().v2?.pinned_at ?? null).toBeNull();
      expect(c.u.queryByTestId('thread-pinned-bar')).toBeNull();
      await c.menu();
      expect(c.u.queryByText('Pin')).toBeTruthy();
    });

    it('Pin: the row, the bar and the menu agree, and the reply keeps its quote', async () => {
      const c = await openAll();
      await c.choose('Pin');
      expect(c.n5().v2?.pinned_at).toBe(PIN);
      expect(c.n5().v2?.reply_to?.preview).toBe('what was asked');
      expect(c.u.queryByTestId('thread-pinned-bar')).toBeTruthy();
      await c.menu();
      expect(c.u.queryByText('Unpin')).toBeTruthy();
      expect(drawn.last.data.map((m) => m.id)).toEqual(rows(130).map((m) => m.id));
    });

    it('Edit: the new words are there', async () => {
      const c = await openAll();
      await c.choose('Edit');
      await fireEvent.changeText(c.u.getByLabelText('Edited message text'), 'better words');
      await fireEvent.press(c.u.getByLabelText('Save edit'));
      await settle();
      expect(c.n5().body).toBe('better words');
      expect(c.n5().v2?.edited_at).toBe(PIN);
      expect(c.n5().v2?.reply_to?.preview).toBe('what was asked');
    });

    it('Delete for everyone: the words are gone', async () => {
      const c = await openAll({ pinned_at: PIN });
      jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Delete')?.onPress?.());
      await c.choose('Delete for everyone');
      expect(c.n5().v2?.deleted).toBe(true);
      expect(c.n5().body).toBe('');
      expect(c.u.queryByTestId('thread-pinned-bar')).toBeNull();
    });

    it.each([['Unpin', 'delete', { pinned_at: PIN }], ['Pin', 'post', {}], ['Delete for everyone', 'delete', {}]] as const)('%s that fails leaves the row as it was', async (what, way, o) => {
      const c = await openAll(o);
      jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Delete')?.onPress?.());
      (api[way] as jest.Mock).mockImplementation(async () => { throw Object.assign(new Error('down'), { isAxiosError: true, response: { status: 500, data: {} } }); });
      const before = c.n5();
      await c.choose(what);
      expect(api[way]).toHaveBeenCalled();
      expect(c.n5()).toEqual(before);
    });
  });

  if (!isCoach) {
    it("a new coach who has not written yet: nothing of the last coach's chat stays, on the page or on the phone", async () => {
      mockCold.set('messages_thread_client_client-1', JSON.stringify(rows(3).map((m) => ({ ...m, sender_role: 'coach' }))));
      threads[thread] = [];
      await render(<Page />);
      await settle();
      expect(drawn.last.data).toEqual([]);
      expect(JSON.parse(mockStored.get('messages_thread_client_client-1')!)).toEqual([]);
    });

    it('opens from the copy on the phone, then the page joins it', async () => {
      mockCold.set('messages_thread_client_client-1', JSON.stringify(rows(100).map((m) => ({ ...m, sender_role: 'coach' }))));
      threads[thread] = rows(107);
      await render(<Page />);
      await settle();
      expect(drawn.last.data.map((m) => m.id)).toEqual(rows(107).map((m) => m.id));
      expect(JSON.parse(mockStored.get('messages_thread_client_client-1')!)).toHaveLength(100);
    });
  }

  describe.each([['up to a message', true], ['the old way', false]])('read when it was on the screen, %s', (_way, v2) => {
    beforeEach(() => { mockFlags.messaging_core_v2 = v2; });
    const upTo = (id: string) => (v2 ? id : 'everything');

    it('opening the chat marks once; a message that arrives at the newest is marked once, however often the page is read', async () => {
      const c = await open(5);
      expect(marks()).toEqual([upTo('n4')]);
      await c.at(840);
      await arrive(row(5));
      expect(marks()).toEqual([upTo('n4'), upTo('n5')]);
      await arrive();
      await c.at(845);
      expect(marks()).toHaveLength(2);
    });

    it('two arrive while the reader is further up: not read until the reader comes down, then once', async () => {
      const c = await open(5);
      await c.up();
      await arrive(row(5));
      await arrive(row(6));
      expect(marks()).toEqual([upTo('n4')]);
      await c.at(500);
      expect(marks()).toHaveLength(1);
      await c.at(838);
      await c.at(840);
      await settle();
      expect(marks()).toEqual([upTo('n4'), upTo('n6')]);
      await c.at(300);
      await c.at(840);
      expect(marks()).toHaveLength(2);
    });

    it('the reader is further up and the whole chat then fits on the screen: what arrives is read', async () => {
      const c = await open(5);
      await c.up();
      await fireEvent(c.list, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 1500 } } });
      await arrive(row(5));
      expect(marks()).toEqual([upTo('n4'), upTo('n5')]);
    });

    it('the app is in the background: not read until it is in front again', async () => {
      await open(5);
      appIs('background');
      await arrive(row(5));
      expect(marks()).toEqual([upTo('n4')]);
      await act(async () => appIs('active'));
      expect(marks()).toEqual([upTo('n4'), upTo('n5')]);
    });

    it('another page is in front when the answer comes: not read until the chat is back', async () => {
      await open(5);
      threads[thread] = rows(6);
      let comes: () => void = () => undefined;
      mockRead.mockImplementationOnce((ask: Ask, id: string) => new Promise((r) => { comes = () => r(answer(ask, id)); }));
      await act(async () => mockPing.arrives());
      await act(async () => mockFocus.leave());
      await act(async () => comes());
      await settle();
      expect(marks()).toEqual([upTo('n4')]);
      await act(async () => mockFocus.back());
      await settle();
      expect(marks()).toEqual([upTo('n4'), upTo('n5')]);
    });

    it('the first read fails and a tap tries again: what is then on the screen is read', async () => {
      threads[thread] = rows(5);
      mockRead.mockImplementationOnce(async () => { throw Object.assign(new Error('offline'), { isAxiosError: true }); });
      const u = await render(<Page />);
      await settle();
      expect(marks()).toEqual([]);
      await fireEvent.press(u.getByText(/could not be loaded|Could not load messages/i));
      await settle();
      expect(drawn.last.data).toHaveLength(5);
      expect(marks()).toEqual([upTo('n4')]);
    });

    if (!isCoach && styleB) {
      it('the signal comes back: what is then on the screen is read', async () => {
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
        expect(marks()).toEqual([upTo('n4')]);
      });
    }

    it('the phone is locked (an iPhone says inactive first): not read until it is open again', async () => {
      await open(5);
      appIs('inactive');
      await arrive(row(5));
      appIs('background');
      appIs('inactive');
      expect(marks()).toEqual([upTo('n4')]);
      await act(async () => appIs('active'));
      expect(marks()).toEqual([upTo('n4'), upTo('n5')]);
    });

    if (v2) {
      it('the page reads again after an action of the reader: what came with it is read', async () => {
        const c = await open(5);
        (api.post as jest.Mock).mockImplementation(async (url: string) => ({ data: url.endsWith('/pin') ? { ...row(2), pinned_at: row(9).created_at } : {} }));
        threads[thread] = rows(6);
        await fireEvent(c.u.getAllByLabelText(/Message: number 2/)[0], 'longPress');
        await fireEvent.press(c.u.getByText('Pin'));
        await settle();
        expect(c.ids()).toContain('n5');
        expect(marks()).toEqual(['n4', 'n5']);
      });
    }

    it('a mark that did not reach the server is sent again with the next read', async () => {
      await open(5);
      const down = async () => { throw Object.assign(new Error('offline'), { isAxiosError: true }); };
      if (v2) (api.post as jest.Mock).mockImplementationOnce(down); else mockLegacyRead.mockImplementationOnce(down);
      await arrive(row(5));
      await arrive();
      expect(marks()).toEqual([upTo('n4'), upTo('n5'), upTo('n5')]);
    });
  });
});
