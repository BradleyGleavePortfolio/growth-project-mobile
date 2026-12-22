/**
 * Both one-to-one chats, one rule: the reader keeps the place, never loses a message that was on the page, and a message
 * counts as read when it was on the screen. The server below answers as the real one does: the newest `limit` rows, or
 * those before a time (strictly), so a page that is not full holds the whole chat.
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
jest.mock('../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async (k: string, v: string) => { mockStored.set(k, v); }, delete: async () => undefined };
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
