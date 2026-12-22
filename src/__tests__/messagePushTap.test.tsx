/**
 * A client taps the notification of a new message: the chat shows that message, also when it was left further up. The
 * app's own tab bar, stack, in-app banner and pushTapRouter. A tap on anything else moves nothing in the chat.
 */
import React from 'react';
import { AppState, FlatList, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

const mockRows: Record<string, unknown>[] = [];
const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } })), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
  messagesApi: {
    list: () => mockList(),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: jest.fn(),
    markRead: jest.fn(async () => ({ data: {} })),
  },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));

import api from '../services/api';
import ForegroundNotificationBanner from '../components/ForegroundNotificationBanner';
import MessagesScreen from '../screens/client/MessagesScreen';
import { foregroundBannerStore } from '../store/foregroundBannerStore';
import { __resetPushTapRouterForTests, attachPushNavigator, flushPendingPushTap, routeInAppNotification, routePushTap, setPushSession } from '../services/pushTapRouter';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Blank = () => null;
const Home = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="HomeMain" component={Blank} />
    <Stack.Screen name="Messages" component={MessagesScreen} />
    <Stack.Screen name="ContactView" component={Blank} />
    <Stack.Screen name="Habits" component={Blank} />
  </Stack.Navigator>
);
const row = (i: number) => ({ id: `m${i}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: `note ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
const appIs = (state: string) => { Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: state }); listeners.forEach((l) => l(state)); };
let listeners: Array<(state: string) => void> = [];
/** How often a page went to its end, by the page's own way or the list's. */
let ended = 0;
const read = () => (api.post as unknown as jest.Mock).mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, b]) => b.up_to_message_id);

const start = async (signedIn = true) => {
  const nav = createNavigationContainerRef();
  const page = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 0, left: 0, right: 0 } }}>
      <NavigationContainer ref={nav}>
        <Tabs.Navigator screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="Home" component={Home} />
          <Tabs.Screen name="MoreTab" component={Blank} />
        </Tabs.Navigator>
        <ForegroundNotificationBanner />
      </NavigationContainer>
    </SafeAreaProvider>,
  );
  attachPushNavigator(nav as never);
  if (signedIn) setPushSession({ kind: 'app', userId: 'client-1', role: 'student' });
  const go = (...to: unknown[]) => act(async () => { nav.navigate(...(to as never)); });
  const lists = async () => {
    const found = new Set<ReturnType<typeof page.getByText>>();
    for (const m of await page.findAllByLabelText(/Message: note/, { includeHiddenElements: true })) {
      let list = m.parent!;
      while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
      found.add(list);
    }
    return [...found];
  };
  const ids = async () => ((await lists()).slice(-1)[0].props.data as { id: string }[]).map((m) => m.id);
  const at = async (y: number) => fireEvent.scroll((await lists())[0], { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 2800 }, layoutMeasurement: { width: 360, height: 560 } } });
  const front = () => (nav.getCurrentRoute() as unknown as { name: string }).name;
  /** The chat is open and the client reads further up. */
  const furtherUp = async () => {
    await go('Home', { screen: 'Messages' });
    await settle();
    await at(2240);
    await at(600);
    ended = 0;
  };
  return { nav, page, go, lists, ids, front, furtherUp };
};
/** The phone has drawn the two that came. */
const drawn = async (c: Awaited<ReturnType<typeof start>>) => { await fireEvent((await c.lists()).slice(-1)[0], 'contentSizeChange', 360, 2940); await settle(); };
const shows = async (c: Awaited<ReturnType<typeof start>>) => {
  expect(await c.ids()).toContain('m41');
  expect(c.front()).toBe('Messages');
  expect(ended).toBeGreaterThan(0);
  expect(read().slice(-1)).toEqual(['m41']);
};

beforeEach(() => {
  jest.clearAllMocks();
  __resetPushTapRouterForTests();
  foregroundBannerStore.getState().dismissBanner();
  mockRows.length = 0;
  mockRows.push(...Array.from({ length: 40 }, (_, i) => row(i)));
  mockList.mockImplementation(async () => ({ data: { messages: [...mockRows] } }));
  ended = 0;
  jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => { ended += 1; });
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { ended += 1; } } as never);
  listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, heard) => {
    const l = heard as unknown as (state: string) => void;
    listeners.push(l);
    return { remove: () => { listeners = listeners.filter((x) => x !== l); } } as never;
  });
  appIs('active');
});
afterEach(() => { jest.restoreAllMocks(); });

const tap = (id: string) => act(async () => { routePushTap('Messages', undefined, id); });

it('the chat was left further up and the app put away: the tap shows the new message', async () => {
  const c = await start();
  await c.furtherUp();
  appIs('background');
  mockRows.push(row(40), row(41));
  appIs('active');
  await tap('push-1');
  await act(async () => mockPing.arrives());
  await settle();
  await drawn(c);
  await shows(c);
});

it('no other word of the message reached the phone: the tap itself reads the chat', async () => {
  const c = await start();
  await c.furtherUp();
  mockRows.push(row(40), row(41));
  await tap('push-1');
  await settle();
  await drawn(c);
  await shows(c);
});

it('the tap is heard before the app says it is in front: read only then', async () => {
  const c = await start();
  await c.furtherUp();
  appIs('background');
  mockRows.push(row(40), row(41));
  await tap('push-1');
  await settle();
  await drawn(c);
  expect(ended).toBeGreaterThan(0);
  expect(read()).toEqual(['m39']);
  await act(async () => appIs('active'));
  expect(read()).toEqual(['m39', 'm41']);
});

it('the messages were on the page already, below: the tap goes to them at once', async () => {
  const c = await start();
  await c.furtherUp();
  mockRows.push(row(40), row(41));
  await act(async () => mockPing.arrives());
  await settle();
  expect(ended).toBe(0);
  expect(read()).toEqual(['m39']);
  await tap('push-1');
  await settle();
  await shows(c);
});

it('the chat is open further up under another tab', async () => {
  const c = await start();
  await c.furtherUp();
  await c.go('MoreTab');
  mockRows.push(row(40), row(41));
  await tap('push-1');
  await settle();
  await drawn(c);
  await shows(c);
  expect(await c.lists()).toHaveLength(1);
});

it('another page lies over the chat: the tap opens the chat anew at the newest, and Back finds the old place', async () => {
  const c = await start();
  await c.furtherUp();
  await c.go('ContactView');
  mockRows.push(row(40), row(41));
  await tap('push-1');
  await settle();
  await drawn(c);
  await shows(c);
  await act(async () => { c.nav.goBack(); });
  await act(async () => { c.nav.goBack(); });
  await settle();
  ended = 0;
  await drawn(c);
  expect(c.front()).toBe('Messages');
  expect(ended).toBe(0);
});

it('the chat is not open yet: it opens at the newest, and the tap is spent', async () => {
  const c = await start();
  mockRows.push(row(40), row(41));
  await tap('push-1');
  await settle();
  await drawn(c);
  await shows(c);
  await c.furtherUp();
  await c.go('MoreTab');
  await c.go('Home');
  await settle();
  await drawn(c);
  expect(ended).toBe(0);
});

it('the tap starts the app: the chat opens at the newest once the client is known', async () => {
  const c = await start(false);
  mockRows.push(row(40), row(41));
  await tap('push-1');
  expect(c.front()).toBe('HomeMain');
  await act(async () => { setPushSession({ kind: 'app', userId: 'client-1', role: 'student' }); flushPendingPushTap(); });
  await settle();
  await drawn(c);
  await shows(c);
});

it('a push that comes by its link does the same', async () => {
  const c = await start();
  await c.furtherUp();
  mockRows.push(row(40), row(41));
  await act(async () => { routePushTap('NotificationCenter', undefined, 'push-1', 'tgp://messages'); });
  await settle();
  await drawn(c);
  await shows(c);
});

it('the row in the notification list does the same', async () => {
  const c = await start();
  await c.furtherUp();
  await c.go('MoreTab');
  mockRows.push(row(40), row(41));
  await act(async () => { routeInAppNotification('Messages'); });
  await settle();
  await drawn(c);
  await shows(c);
});

it('the banner inside the app does the same', async () => {
  const c = await start();
  await c.furtherUp();
  await c.go('MoreTab');
  mockRows.push(row(40), row(41));
  await act(async () => { foregroundBannerStore.getState().showBanner({ title: 'New message', body: 'From the coach', notificationId: 'push-1', kind: 'message_received', actionScreen: 'Messages' }); });
  await fireEvent.press(c.page.getByLabelText('New message. From the coach. Tap to view.'));
  await act(async () => { await new Promise((r) => setTimeout(r, 400)); }); // the banner slides away first
  await settle();
  await drawn(c);
  await shows(c);
});

it('a tap while the first read still runs: the chat opens at the newest', async () => {
  let comes: () => void = () => undefined;
  mockList.mockImplementationOnce(() => new Promise((r) => { comes = () => r({ data: { messages: mockRows.slice(0, 40) } }); }));
  const c = await start();
  await c.go('Home', { screen: 'Messages' });
  mockRows.push(row(40), row(41));
  await tap('push-1');
  await settle();
  await act(async () => comes());
  await act(async () => mockPing.arrives());
  await settle();
  await drawn(c);
  await shows(c);
});

it('a tap on another notification moves nothing in the chat, then or later', async () => {
  const c = await start();
  await c.furtherUp();
  await act(async () => { routePushTap('Habits', undefined, 'push-1'); });
  expect(c.front()).toBe('Habits');
  await act(async () => { c.nav.goBack(); });
  await settle();
  await drawn(c);
  expect(c.front()).toBe('Messages');
  expect(ended).toBe(0);
});
