/**
 * LS lens, round 3 of growth-project-mobile#1126: the paths of the last fix round, crossed. The app's own tab bar and
 * stack, pushTapRouter, useCurrentUser and the real code sheet; only the server and the phone's storage are stand-ins.
 */
import React from 'react';
import { AppState, FlatList, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import AsyncStorage from '@react-native-async-storage/async-storage';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

type Person = { id: string; email: string; role: string } | null;
const mockPhone = { person: null as Person };
jest.mock('../lib/userCache', () => ({
  ...jest.requireActual('../lib/userCache'),
  readUserCache: async () => mockPhone.person,
  readUserCacheSync: () => mockPhone.person,
  patchUserCache: async () => undefined,
}));
const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: (...a: unknown[]) => mockList(...a), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  profileApi: { get: async () => ({ data: {} }) },
  coachApi: { getClientMessages: (_id: string, ...a: unknown[]) => mockList(...a), markClientThreadRead: async () => ({ data: {} }), sendClientMessage: jest.fn() },
  authApi: { signupPolicy: async () => ({ data: {} }), getSignupPolicy: async () => ({ data: {} }) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true, coachless_home: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));

import api from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';
import { __resetPushTapRouterForTests, attachPushNavigator, routePushTap, setPushSession } from '../services/pushTapRouter';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Blank = () => null;
const settle = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const person = (id: string): Person => ({ id, email: `${id}@example.org`, role: 'student' });
const noCoach = { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } };
const T0 = Date.now() - 6 * 3600_000;
type Row = Record<string, unknown> & { id: string; body: string | null; created_at: string };
const row = (i: number, o: object = {}): Row => ({ id: `m${i}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: `note ${i}`, created_at: new Date(T0 + i * 60_000).toISOString(), ...o });
let server: Row[] = [];
const page = (ask: { before?: string; limit?: number } = {}) => {
  const all = ask.before ? server.filter((m) => m.created_at < ask.before!) : server;
  return { data: { messages: all.slice(-(ask.limit ?? 100)).map((m) => ({ ...m })) } };
};
let ended = 0;
let drawn: { whose: string | null; rows: Row[] }[] = [];
let header: { props: { onPress: () => Promise<void> } } | null = null;
/** Load older, whose answer the test holds: pressed, not waited for. */
const pressOlder = () => act(async () => { void header!.props.onPress(); });
let listeners: Array<(s: string) => void> = [];
const appIs = (state: string) => { Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: state }); listeners.forEach((l) => l(state)); };
const marks = () => (api.post as jest.Mock).mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, b]) => b.up_to_message_id);
const last = () => drawn[drawn.length - 1].rows;

beforeEach(async () => {
  jest.clearAllMocks();
  __resetPushTapRouterForTests();
  releaseOutbox();
  await AsyncStorage.clear();
  mockPhone.person = person('client-1');
  server = Array.from({ length: 40 }, (_, i) => row(i));
  mockList.mockReset();
  mockList.mockImplementation(async (ask) => page(ask));
  (api.get as jest.Mock).mockImplementation(async () => ({ data: { items: [], blocked: [], next_cursor: null, total_unread: 0 } }));
  (api.post as jest.Mock).mockImplementation(async () => ({ data: {} }));
  ended = 0;
  drawn = [];
  const draw = FlatList.prototype.render;
  jest.spyOn(FlatList.prototype, 'render').mockImplementation(function render(this: FlatList) {
    drawn.push({ whose: mockPhone.person?.id ?? null, rows: (this.props as unknown as { data: Row[] }).data });
    header = this.props.ListHeaderComponent as unknown as typeof header;
    return draw.call(this);
  });
  jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => { ended += 1; });
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { ended += 1; } } as never);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, heard) => {
    const l = heard as unknown as (s: string) => void;
    listeners.push(l);
    return { remove: () => { listeners = listeners.filter((x) => x !== l); } } as never;
  });
  appIs('active');
});
afterEach(async () => {
  await act(async () => { authEvents.emit('logout'); });
  jest.restoreAllMocks();
});

const start = async () => {
  const nav = createNavigationContainerRef();
  const Home = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="HomeMain" component={Blank} />
      <Stack.Screen name="Messages" component={MessagesScreen} />
      <Stack.Screen name="ContactView" component={Blank} />
      <Stack.Screen name="Habits" component={Blank} />
    </Stack.Navigator>
  );
  const u = await render(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="Home" component={Home} />
        <Tabs.Screen name="MoreTab" component={Blank} />
      </Tabs.Navigator>
    </NavigationContainer>,
  );
  attachPushNavigator(nav as never);
  setPushSession({ kind: 'app', userId: 'client-1', role: 'student' });
  const go = (...to: unknown[]) => act(async () => { nav.navigate(...(to as never)); });
  const list = async () => {
    let l = (await u.findAllByLabelText(/Message: note/, { includeHiddenElements: true }))[0].parent!;
    while (!/ScrollView$/.test(String(l.type))) l = l.parent!;
    return l;
  };
  const at = async (y: number, content = 2800) => fireEvent.scroll(await list(), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: content }, layoutMeasurement: { width: 360, height: 560 } } });
  const grows = async (content: number) => { await fireEvent(await list(), 'contentSizeChange', 360, content); };
  const up = async () => { await at(2240); await at(600); ended = 0; };
  return { nav, u, go, at, grows, up, list };
};
const tap = (id: string, params?: object) => act(async () => { routePushTap('Messages', params, id); });

describe.each([['Style B', true], ['the plain look', false]])('%s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB as boolean); });

  describe('Join a coach, with the real code sheet', () => {
    beforeEach(() => { mockList.mockImplementation(async () => { throw noCoach; }); });

    it('a code typed while the person, the chat and the block list are still being read stays in the box', async () => {
      const waits: Array<() => void> = [];
      mockList.mockImplementation(() => new Promise((_r, no) => { waits.push(() => no(noCoach)); }));
      const c = await start();
      await c.go('Home', { screen: 'Messages', params: { openCoachCode: true } });
      const box = c.u.getByTestId('coach-code-input');
      await fireEvent.changeText(box, 'TGP-AB');
      await settle();
      expect(c.u.getByTestId('coach-code-input').props.value).toBe('TGP-AB');
      while (waits.length) { await act(async () => waits.shift()!()); await settle(10); }
      expect(c.u.getByTestId('coach-code-input') === box).toBe(true);
      expect(c.u.getByTestId('coach-code-input').props.value).toBe('TGP-AB');
    });

    it('a join that fails keeps the sheet and the code; a second try joins with the same key, and what is then on the page is read', async () => {
      const c = await start();
      await c.go('Home', { screen: 'Messages', params: { openCoachCode: true } });
      await settle();
      const keys: string[] = [];
      let fails = true;
      (api.post as jest.Mock).mockImplementation(async (url: string, _b: unknown, cfg?: { headers?: Record<string, string> }) => {
        const coach = { id: 'coach-9', name: 'Dana Reed', photo_url: null, business_name: null, bio: null };
        if (url.endsWith('/check')) return { data: { valid: true, coach } };
        if (url.endsWith('/redeem')) {
          keys.push(cfg!.headers!['Idempotency-Key']);
          if (fails) throw Object.assign(new Error('timeout'), { isAxiosError: true });
          mockList.mockImplementation(async (ask) => page(ask));
          return { data: { status: 'attached', already_attached: false, coach, next: { featured_package: null, packages_available: 0 } } };
        }
        return { data: {} };
      });
      await fireEvent.changeText(c.u.getByTestId('coach-code-input'), 'VANITY');
      await fireEvent.press(c.u.getByTestId('coach-code-join'));
      await settle();
      expect(c.u.getByTestId('coach-code-refusal')).toBeTruthy();
      expect(c.u.getByTestId('coach-code-input').props.value).toBe('VANITY');
      // the signal, a ping and a tap on a notification meanwhile change nothing in the sheet
      await tap('push-1');
      await settle();
      expect(c.u.getByTestId('coach-code-input').props.value).toBe('VANITY');
      fails = false;
      await fireEvent.press(c.u.getByTestId('coach-code-join'));
      await settle();
      expect(keys).toHaveLength(2);
      expect(keys[1]).toBe(keys[0]);
      expect(c.u.getByTestId('coach-code-welcome')).toBeTruthy();
      expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
    });

    it.each([
      ['from another tab, the way the Train page goes', async (c: Awaited<ReturnType<typeof start>>) => { await c.go('MoreTab'); await c.go('Home', { screen: 'Messages', initial: false }); }],
      ['from another tab, plainly', async (c: Awaited<ReturnType<typeof start>>) => { await c.go('MoreTab'); await c.go('Home', { screen: 'Messages' }); }],
      ['a tab and back', async (c: Awaited<ReturnType<typeof start>>) => { await c.go('MoreTab'); await c.go('Home'); }],
      ['a page over it and back', async (c: Awaited<ReturnType<typeof start>>) => { await c.go('Home', { screen: 'ContactView' }); await act(async () => { c.nav.goBack(); }); }],
      ['a page over it, then the coach line of that page', async (c: Awaited<ReturnType<typeof start>>) => { await c.go('Home', { screen: 'Habits' }); await c.go('Home', { screen: 'Messages' }); }],
      ['the chat closed and opened again', async (c: Awaited<ReturnType<typeof start>>) => { await act(async () => { c.nav.goBack(); }); await c.go('Home', { screen: 'Messages' }); }],
      ['two taps on notifications, one with a word of its own', async (_c: Awaited<ReturnType<typeof start>>) => { await tap('push-1'); await tap('push-2', { threadId: 't1' }); }],
      ['the tab pressed twice, then Messages', async (c: Awaited<ReturnType<typeof start>>) => { await c.go('Home', { screen: 'HomeMain', pop: true }); await c.go('Home', { screen: 'Messages', initial: false }); }],
    ])('a sheet that was closed stays closed: %s', async (_n, way) => {
      const c = await start();
      await c.go('Home', { screen: 'Messages', params: { openCoachCode: true } });
      await settle();
      await fireEvent.press(c.u.getByTestId('coach-code-cancel'));
      expect(c.u.queryByTestId('coach-code-sheet')).toBeNull();
      await way(c);
      await settle();
      expect(c.u.queryByTestId('coach-code-sheet')).toBeNull();
      // and Join a coach still opens it
      await c.go('Home', { screen: 'Messages', params: { openCoachCode: true } });
      await settle();
      expect(c.u.queryAllByTestId('coach-code-sheet').length).toBeGreaterThan(0);
    });
  });

  describe('a tap on a notification, crossed', () => {
    const open = async () => {
      const c = await start();
      await c.go('Home', { screen: 'Messages' });
      await settle(80);
      return c;
    };

    it('while an older read still runs, which comes back last without the message: it stays on the page, once, and is read', async () => {
      const c = await open();
      await c.up();
      let late: () => void = () => undefined;
      const old = page();
      mockList.mockImplementationOnce(() => new Promise((r) => { late = () => r(old); }));
      await act(async () => mockPing.arrives());
      server.push(row(40), row(41));
      await tap('push-1');
      await settle();
      await c.grows(2940);
      expect(ended).toBeGreaterThan(0);
      expect(marks().slice(-1)).toEqual(['m41']);
      await act(async () => late());
      await settle();
      expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
      ended = 0;
      await c.grows(3010);
      expect(ended).toBeGreaterThan(0); // still at the newest
    });

    it('two notifications: each tap goes to the newest, also when the reader went up between them; the same one twice is one tap', async () => {
      const c = await open();
      await c.up();
      server.push(row(40));
      await tap('push-1');
      await settle();
      await c.grows(2870);
      expect(ended).toBeGreaterThan(0);
      const reads = mockList.mock.calls.length;
      await c.at(2310, 2870);
      await c.at(500, 2870);
      ended = 0;
      await tap('push-1');
      await settle();
      expect(ended).toBe(0);
      expect(mockList.mock.calls.length).toBe(reads);
      server.push(row(41));
      await tap('push-2');
      await settle();
      await c.grows(2940);
      expect(ended).toBeGreaterThan(0);
      expect(marks().slice(-1)).toEqual(['m41']);
      expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
    });

    it('two taps in the same moment: each message once', async () => {
      const c = await open();
      await c.up();
      server.push(row(40), row(41));
      await act(async () => { routePushTap('Messages', undefined, 'a'); routePushTap('NotificationCenter', undefined, 'b', 'tgp://messages'); });
      await settle();
      expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
      expect(marks().filter((m) => m === 'm41')).toHaveLength(1);
    });

    it('the read of the tap fails: the next read that works shows it at the newest and marks it', async () => {
      const c = await open();
      await c.up();
      server.push(row(40), row(41));
      mockList.mockImplementationOnce(async () => { throw Object.assign(new Error('offline'), { isAxiosError: true }); });
      await tap('push-1');
      await settle();
      expect(marks()).toEqual(['m39']);
      await act(async () => mockPing.arrives());
      await settle();
      await c.grows(2940);
      expect(ended).toBeGreaterThan(0);
      expect(marks()).toEqual(['m39', 'm41']);
    });

    it('older messages are on the page: they stay, and Load older on its way changes nothing', async () => {
      server = Array.from({ length: 250 }, (_, i) => row(i - 0));
      const c = await open();
      await fireEvent.press(c.u.getByText('Load older'));
      await settle();
      expect(last()).toHaveLength(200);
      await c.up();
      let older: () => void = () => undefined;
      mockList.mockImplementationOnce((ask) => new Promise((r) => { const a = page(ask); older = () => r(a); }));
      await pressOlder();
      server.push(row(250), row(251));
      await tap('push-1');
      await settle();
      await act(async () => older());
      await settle();
      expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
      expect(marks().slice(-1)).toEqual(['m251']);
    });

    it('another person signs in while the read of the tap runs: nothing of the first one is drawn or marked', async () => {
      const c = await open();
      await c.up();
      server.push(row(40), row(41));
      let late: () => void = () => undefined;
      const old = page();
      mockList.mockImplementationOnce(() => new Promise((r) => { late = () => r(old); }));
      await tap('push-1');
      server = Array.from({ length: 3 }, (_, i) => row(i, { id: `b${i}`, client_id: 'client-2', body: `note ${i} of b` }));
      mockPhone.person = person('client-2');
      await act(async () => { authEvents.emit('login'); });
      await settle();
      const from = marks().length;
      await act(async () => late());
      await settle();
      expect(drawn.filter((d) => d.whose === 'client-2' && d.rows.some((m) => m.id.startsWith('m')) ).length).toBe(0);
      expect(last().map((m) => m.id)).toEqual(['b0', 'b1', 'b2']);
      expect(marks().slice(from)).toEqual([]);
      expect(marks().slice(-1)).toEqual(['b2']);
    });

    it('a tap that waited is spent by the page it opened, not by the next person', async () => {
      const c = await start();
      await tap('push-1');
      await settle(80);
      ended = 0;
      mockPhone.person = person('client-2');
      await act(async () => { authEvents.emit('login'); });
      await settle();
      await c.at(2240);
      await c.at(600);
      ended = 0;
      await c.go('MoreTab');
      await c.go('Home');
      await settle();
      await c.grows(2940);
      expect(ended).toBe(0);
    });
  });
});

describe.each([
  { chat: "the client's chat", Page: MessagesScreen, me: 'client-1', other: 'coach-9' },
  { chat: "the coach's chat", Page: ClientMessagesScreen, me: 'coach-9', other: 'client-1' },
])('$chat: an action, crossed', ({ Page, me, other }) => {
  const PIN = '2026-11-02T00:00:00.000Z';
  const change = (id: string, o: object) => { server = server.map((m) => (m.id === id ? { ...m, ...o } : m)); };
  const open = async (n = 130) => {
    mockPhone.person = person(me);
    server = Array.from({ length: n }, (_, i) => row(i, { sender_id: i % 2 ? me : other }));
    (api.patch as jest.Mock).mockImplementation(async (url: string, b: { body: string }) => { const id = /messages\/(m\d+)/.exec(url)![1]; change(id, { body: b.body, edited_at: PIN }); return { data: server.find((m) => m.id === id) }; });
    (api.post as jest.Mock).mockImplementation(async (url: string) => { if (!url.endsWith('/pin')) return { data: {} }; const id = /messages\/(m\d+)/.exec(url)![1]; change(id, { pinned_at: PIN }); return { data: server.find((m) => m.id === id) }; });
    const u = await render(
      <NavigationContainer>
        <Stack.Navigator><Stack.Screen name="Chat" component={Page as never} initialParams={{ clientId: 'client-1', clientName: 'Alice Smith' }} /></Stack.Navigator>
      </NavigationContainer>,
    );
    await settle(80);
    const menu = async (i: number, what: string) => {
      await fireEvent(u.getAllByLabelText(new RegExp(`Message: note ${i}(\\D|$)`))[0], 'longPress');
      await fireEvent.press(u.getByText(what));
    };
    return { u, menu };
  };
  const get = (id: string) => last().find((m) => m.id === id) as unknown as { body: string; v2: { pinned_at: string | null; edited_at: string | null } } | undefined;

  it('an edit of a row that just left the page: it does not come back alone, nothing is lost, no failure is shown', async () => {
    const c = await open();
    await fireEvent.press(c.u.getByText('Load older'));
    await settle();
    await c.menu(5, 'Edit');
    await fireEvent.changeText(c.u.getByLabelText('Edited message text'), 'better words');
    server = [...server, ...Array.from({ length: 150 }, (_, i) => row(130 + i, { sender_id: other }))];
    await act(async () => mockPing.arrives()); // 150 came: the page stands alone
    await settle();
    expect(last()).toHaveLength(100);
    await fireEvent.press(c.u.getByLabelText('Save edit'));
    await settle();
    expect(last().map((m) => m.id)).toEqual(server.slice(-100).map((m) => m.id));
    expect(c.u.queryByLabelText('Edited message text')).toBeNull();
    await fireEvent.press(c.u.getByText('Load older'));
    await settle();
    await fireEvent.press(c.u.getByText('Load older'));
    await settle();
    expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
    expect(get('m5')?.body).toBe('better words');
  });

  it('an action while Load older is on its way: the change stays, each message once', async () => {
    const c = await open();
    let older: () => void = () => undefined;
    mockList.mockImplementationOnce((ask) => new Promise((r) => { const a = page(ask); older = () => r(a); }));
    await pressOlder();
    await c.menu(33, 'Pin');
    await settle();
    await act(async () => older());
    await settle();
    expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
    expect(get('m33')?.v2.pinned_at).toBe(PIN);
  });

  it('a read that began before the action comes back between its answer and its own read: the change is there at the end', async () => {
    const c = await open();
    let late: () => void = () => undefined;
    const old = page();
    mockList.mockImplementationOnce(() => new Promise((r) => { late = () => r(old); }));
    await act(async () => mockPing.arrives());
    let own: () => void = () => undefined;
    mockList.mockImplementationOnce((ask) => new Promise((r) => { own = () => r(page(ask)); }));
    await c.menu(34, 'Pin');
    await settle();
    expect(get('m34')?.v2.pinned_at).toBe(PIN);
    await act(async () => late());
    await settle();
    await act(async () => own());
    await settle();
    expect(get('m34')?.v2.pinned_at).toBe(PIN);
  });

  it('the action worked and the read after it fails: the row still shows the change', async () => {
    const c = await open();
    await fireEvent.press(c.u.getByText('Load older'));
    await settle();
    mockList.mockImplementationOnce(async () => { throw Object.assign(new Error('offline'), { isAxiosError: true }); });
    await c.menu(4, 'Pin');
    await settle();
    expect(get('m4')?.v2.pinned_at).toBe(PIN);
    expect(last().map((m) => m.id)).toEqual(server.map((m) => m.id));
  });
});
