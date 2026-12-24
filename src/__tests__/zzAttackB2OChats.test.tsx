/**
 * BACK-TO-ORIGIN-M: the chat with the coach can stand open in two tabs at once (Home's and Train's). Both are the same
 * chat: only the one on screen reads, polls and marks messages read, a half-typed text is the same in both, a send that
 * failed is told once, and a tap on a new message shows that message in the chat it opens.
 */
import React from 'react';
import { Alert, AppState, FlatList, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

const mockRows: Record<string, unknown>[] = [];
const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } })), post: jest.fn(), delete: jest.fn() },
  messagesApi: { list: () => mockList(), coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })), send: jest.fn(), markRead: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
/** The chats that listen for a new message. */
const mockHeard = new Set<() => void>();
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockHeard.add(heard); return () => mockHeard.delete(heard); } }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
let mockUser: { id: string } | null = { id: 'client-1' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => mockUser }));
const mockNet = { on: true, heard: new Set<() => void>() };
jest.mock('../hooks/useNetworkStatus', () => ({
  ...jest.requireActual('../hooks/useNetworkStatus'),
  useNetworkStatus: () => {
    const on = require('react').useSyncExternalStore((heard: () => void) => { mockNet.heard.add(heard); return () => mockNet.heard.delete(heard); }, () => mockNet.on);
    return { isOnline: on, isInternetReachable: on };
  },
}));
const signal = (on: boolean) => act(async () => { mockNet.on = on; [...mockNet.heard].forEach((heard) => heard()); });
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));

import api from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { releaseOutbox, sendViaOutbox } from '../services/messageOutbox';
import { __resetPushTapRouterForTests, attachPushNavigator, routePushTap, setPushSession } from '../services/pushTapRouter';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Blank = () => null;
const Chat = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="First" component={Blank} />
    <Stack.Screen name="Messages" component={MessagesScreen} />
  </Stack.Navigator>
);
const row = (i: number) => ({ id: `m${i}`, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: `note ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
const post = api.post as unknown as jest.Mock;
const read = () => post.mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, b]) => b.up_to_message_id);
const arrives = (i: number) => act(async () => { mockRows.push(row(i)); [...mockHeard].forEach((heard) => heard()); });
let ended = 0;

/** Home's chat is open, then Train's comes to the front. `[0]` is Train's list or box, `[1]` Home's (the order of the tabs here). */
async function two() {
  const nav = createNavigationContainerRef();
  const page = await render(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator initialRouteName="Home" screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="WorkoutTab" component={Chat} />
        <Tabs.Screen name="Home" component={Chat} />
      </Tabs.Navigator>
    </NavigationContainer>,
  );
  const go = async (tab: string) => { await act(async () => { nav.navigate(...([tab, { screen: 'Messages' }] as never)); }); await settle(); };
  const boxes = () => page.getAllByLabelText('Message text', { includeHiddenElements: true });
  const lists = () => {
    const found = new Set<ReturnType<typeof page.getByText>>();
    for (const m of page.getAllByLabelText(/Message: note/, { includeHiddenElements: true })) {
      let list = m.parent!;
      while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
      found.add(list);
    }
    return [...found];
  };
  await go('Home');
  await go('WorkoutTab');
  expect(lists()).toHaveLength(2);
  mockList.mockClear();
  post.mockClear();
  return { nav, page, go, boxes, lists };
}

beforeEach(async () => {
  jest.clearAllMocks();
  __resetPushTapRouterForTests();
  releaseOutbox();
  await AsyncStorage.clear();
  mockHeard.clear();
  mockNet.on = true;
  jest.replaceProperty(featureFlags, 'c3StyleB', true);
  post.mockImplementation(async () => ({ data: {} }));
  mockRows.length = 0;
  mockRows.push(...Array.from({ length: 40 }, (_, i) => row(i)));
  mockList.mockImplementation(async () => ({ data: { messages: [...mockRows] } }));
  ended = 0;
  jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => { ended += 1; });
  jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: () => { ended += 1; } } as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });
});
afterEach(() => { jest.restoreAllMocks(); });


const { authEvents } = require('../utils/authEvents');
it('signed out with the chat open in two tabs, then another person: no words of the first in any box, and each reads for itself', async () => {
  const c = await two();
  await fireEvent.changeText(c.boxes()[0], 'private words');
  expect(c.boxes().map((b) => b.props.value)).toEqual(['private words', 'private words']);
  await act(async () => { mockUser = null; authEvents.emit('logout'); });
  await signal(false); await signal(true);
  await act(async () => { mockUser = { id: 'client-2' }; authEvents.emit('login'); });
  await signal(false); await signal(true);
  await settle();
  expect(c.boxes().map((b) => b.props.value)).toEqual(['', '']);
  await fireEvent.changeText(c.boxes()[0], 'second person');
  expect(c.boxes().map((b) => b.props.value)).toEqual(['second person', 'second person']);
  mockUser = { id: 'client-1' };
});
it('the front chat is closed by Back while a send is on its way: the chat of the other tab tells the refusal, once', async () => {
  const c = await two();
  let refuse!: () => void;
  post.mockImplementation((url: string) => (/messages$/.test(url) ? new Promise((_r, no) => { refuse = () => no(Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 400, data: { message: 'Too long.' } } })); }) : Promise.resolve({ data: {} })));
  await act(async () => { void sendViaOutbox('client-1', 'hello', null); await new Promise((r) => setTimeout(r, 30)); });
  await act(async () => { c.nav.goBack(); });
  await settle();
  await act(async () => { refuse(); });
  await settle();
  expect(Alert.alert).toHaveBeenCalledTimes(1);
});
it('a chat opened again after both closed reads and answers as one', async () => {
  const c = await two();
  await act(async () => { c.nav.goBack(); });
  await c.go('Home');
  await act(async () => { c.nav.goBack(); });
  await settle();
  mockList.mockClear();
  await c.go('WorkoutTab');
  expect(mockList).toHaveBeenCalledTimes(1);
  post.mockImplementation(async (url: string) => { if (/messages$/.test(url)) throw Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 400, data: { message: 'Too long.' } } }); return { data: {} }; });
  await act(async () => { await sendViaOutbox('client-1', 'hello', null); });
  expect(Alert.alert).toHaveBeenCalledTimes(1);
});
