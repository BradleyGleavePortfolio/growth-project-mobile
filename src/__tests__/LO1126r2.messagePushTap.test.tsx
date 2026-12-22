/**
 * LO lens, round 2: a client who is further up in the chat (last month's advice) puts the phone away. The coach writes,
 * the phone shows the message, and the client taps that notification. The app's own tab bar, stack and pushTapRouter.
 * Green at main 24590b8e, where every message that arrives takes the page to its end.
 */
import React from 'react';
import { AppState, FlatList, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

const mockRows: Record<string, unknown>[] = [];
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } })), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
  messagesApi: {
    list: async () => ({ data: { messages: [...mockRows] } }),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: jest.fn(),
    markRead: jest.fn(async () => ({ data: {} })),
  },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));

import api from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import { attachPushNavigator, routePushTap, setPushSession } from '../services/pushTapRouter';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Blank = () => null;
const Home = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="HomeMain" component={Blank} />
    <Stack.Screen name="Messages" component={MessagesScreen} />
  </Stack.Navigator>
);
const row = (i: number) => ({ id: `m${i}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: `note ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

it('a tap on the notification of a new message shows that message, also when the chat was left further up', async () => {
  mockRows.length = 0;
  mockRows.push(...Array.from({ length: 40 }, (_, i) => row(i)));
  const nav = createNavigationContainerRef();
  const page = await render(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="Home" component={Home} />
        <Tabs.Screen name="MoreTab" component={Blank} />
      </Tabs.Navigator>
    </NavigationContainer>,
  );
  attachPushNavigator(nav as never);
  setPushSession({ kind: 'app', userId: 'client-1', role: 'student' });
  await act(async () => { nav.navigate('Home' as never, { screen: 'Messages' } as never); });
  let list = (await page.findAllByLabelText(/Message: note/))[0].parent!;
  while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
  await wait(80);

  let ended = 0;
  jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => { ended += 1; });
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { ended += 1; } } as never);
  const at = (y: number) => fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 2800 }, layoutMeasurement: { width: 360, height: 560 } } });
  await at(2240);
  await at(600); // the client reads further up
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'background' });

  mockRows.push(row(40), row(41)); // the coach writes twice
  ended = 0;
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
  await act(async () => { routePushTap('Messages', undefined, 'push-1'); }); // the client taps the notification
  await act(async () => mockPing.arrives());
  await wait(80);
  await fireEvent(list, 'contentSizeChange', 360, 2940); // the phone has drawn the two
  await wait(80);
  expect((list.props.data as { id: string }[]).map((m) => m.id)).toContain('m41');
  expect((nav.getCurrentRoute() as { name: string }).name).toBe('Messages');
  expect(ended).toBeGreaterThan(0); // the page went to the new message
  const read = (api.post as unknown as jest.Mock).mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, b]) => b.up_to_message_id);
  expect(read[read.length - 1]).toBe('m41');
});
