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
  default: { get: jest.fn(async (url: string) => ({ data: url === '/v1/clients/me/coach' ? { id: 'coach-9', name: 'Coach Nine' } : { items: [], next_cursor: null, total_unread: 0 } })), post: jest.fn(), delete: jest.fn() },
  messagesApi: { list: () => mockList(), coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })), send: jest.fn(), markRead: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
/** The chats that listen for a new message. */
const mockHeard = new Set<() => void>();
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockHeard.add(heard); return () => mockHeard.delete(heard); } }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
const mockUser = { id: 'client-1' };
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

it('a message that comes is read once, by the chat on screen, and marked read once; the other reads when it is back in front', async () => {
  const started = jest.spyOn(global, 'setInterval');
  const stopped = jest.spyOn(global, 'clearInterval');
  const c = await two();
  const polls = started.mock.calls.flatMap(([, every], i) => (every === 60_000 ? [started.mock.results[i].value] : []));
  expect(polls.filter((p) => !stopped.mock.calls.some(([id]) => id === p))).toHaveLength(1);
  expect(mockHeard.size).toBe(1);
  await arrives(40);
  await settle();
  expect(mockList).toHaveBeenCalledTimes(1);
  expect(read()).toEqual(['m40']);
  await c.go('Home');
  expect(mockList).toHaveBeenCalledTimes(2);
  expect(mockHeard.size).toBe(1);
  expect((c.lists()[1].props.data as { id: string }[]).map((m) => m.id)).toContain('m40');
});

it('the signal comes back: only the chat on screen reads', async () => {
  await two();
  await signal(false);
  expect(mockList).not.toHaveBeenCalled();
  await signal(true);
  await settle();
  expect(mockList).toHaveBeenCalledTimes(1);
});

it('a half-typed text, and a text cleared, is the same in both', async () => {
  const c = await two();
  await fireEvent.changeText(c.boxes()[0], 'Hey, loved th');
  expect(c.boxes().map((b) => b.props.value)).toEqual(['Hey, loved th', 'Hey, loved th']);
  await c.go('Home');
  await fireEvent.changeText(c.boxes()[1], '');
  expect(c.boxes().map((b) => b.props.value)).toEqual(['', '']);
});

it('a send the server refused is told once; one it took and this build cannot read is read by the chat on screen alone', async () => {
  await two();
  post.mockImplementation(async (url: string) => {
    if (/messages$/.test(url)) throw Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 400, data: { message: 'Too long.' } } });
    return { data: {} };
  });
  await act(async () => { await sendViaOutbox('client-1', 'hello', null); });
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  post.mockImplementation(async () => ({ data: {} }));
  mockList.mockClear();
  await act(async () => { await sendViaOutbox('client-1', 'hello again', null); });
  await settle();
  expect(mockList).toHaveBeenCalledTimes(1);
});

it("a tap on a new message with Train's chat in front: Home's chat, left further up, shows that message", async () => {
  const c = await two();
  attachPushNavigator(c.nav as never);
  setPushSession({ kind: 'app', userId: 'client-1', role: 'student' });
  await c.go('Home');
  const at = async (y: number) => fireEvent.scroll(c.lists()[1], { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 2800 }, layoutMeasurement: { width: 360, height: 560 } } });
  await at(2240);
  await at(600);
  await c.go('WorkoutTab');
  mockRows.push(row(40), row(41));
  post.mockClear();
  await act(async () => { routePushTap('Messages', undefined, 'push-1'); });
  ended = 0;
  await settle();
  await fireEvent(c.lists()[1], 'contentSizeChange', 360, 2940);
  await settle();
  expect((c.nav.getRootState() as unknown as { index: number }).index).toBe(1);
  expect((c.lists()[1].props.data as { id: string }[]).map((m) => m.id)).toContain('m41');
  expect(ended).toBeGreaterThan(0);
  expect(read()).toEqual(['m41']);
});

// BACK-TO-ORIGIN-M-2: "Replying to" stands over the words it goes with.
describe('a reply begun in the chat of one tab', () => {
  const strips = (page: Awaited<ReturnType<typeof render>>) => page.queryAllByLabelText(/^Replying to /, { includeHiddenElements: true }).length;
  const reply = async (words: string) => {
    const c = await two();
    await c.go('Home');
    await act(async () => { fireEvent(c.page.getAllByLabelText(/Message: note/, { includeHiddenElements: true }).at(-1)!, 'longPress'); });
    await act(async () => { fireEvent.press(c.page.getByLabelText('Reply')); });
    expect(strips(c.page)).toBe(1);
    await fireEvent.changeText(c.boxes()[1], words);
    return c;
  };

  it('is over once its words were sent from the other tab: no strip is left over an empty box', async () => {
    const c = await reply('Yes, both');
    await c.go('WorkoutTab');
    expect(c.boxes().map((b) => b.props.value)).toEqual(['Yes, both', 'Yes, both']);
    await act(async () => { fireEvent.press(c.page.getByLabelText('Send message')); });
    await settle();
    expect(post.mock.calls.filter(([url]) => /messages$/.test(String(url)))).toHaveLength(1);
    expect([c.boxes().map((b) => b.props.value), strips(c.page)]).toEqual([['', ''], 0]);
    await c.go('Home');
    expect(strips(c.page)).toBe(0);
  });

  it('is still there after a look at the other tab, and after its own words were taken out by hand', async () => {
    const c = await reply('Yes, both');
    await c.go('WorkoutTab');
    await c.go('Home');
    expect(strips(c.page)).toBe(1);
    await fireEvent.changeText(c.boxes()[1], '');
    expect(strips(c.page)).toBe(1);
  });
});
