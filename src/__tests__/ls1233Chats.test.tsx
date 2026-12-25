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

const strips = (page: Awaited<ReturnType<typeof render>>) => page.queryAllByLabelText(/^Replying to /, { includeHiddenElements: true }).length;
const begin = async (c: Awaited<ReturnType<typeof two>>, tab: string) => {
  await c.go(tab);
  await act(async () => { fireEvent(c.page.getAllByLabelText(/Message: note/, { includeHiddenElements: true }).at(tab === 'Home' ? -1 : 0)!, 'longPress'); });
  await act(async () => { fireEvent.press(c.page.getByLabelText('Reply')); });
  expect(strips(c.page)).toBe(1);
};
const bodies = () => post.mock.calls.filter(([url]) => /messages$/.test(String(url))).map(([, b]) => b as { body: string; reply_to_id?: string | null });
const sendHere = async (c: Awaited<ReturnType<typeof two>>) => { await act(async () => { fireEvent.press(c.page.getByLabelText('Send message')); }); await settle(); };

describe.each([['Home', 'WorkoutTab', 1, 0], ['WorkoutTab', 'Home', 0, 1]] as const)('LS: a reply begun in %s, the words sent in %s', (here, there, mine, twin) => {
  it('G1 the strip goes, one message goes out, and the next one typed here goes without a quote', async () => {
    const c = await two();
    await begin(c, here);
    await fireEvent.changeText(c.boxes()[mine], 'Yes, both');
    await c.go(there);
    await sendHere(c);
    expect([bodies().length, strips(c.page)]).toEqual([1, 0]);
    await c.go(here);
    await fireEvent.changeText(c.boxes()[mine], 'And one more');
    await sendHere(c);
    expect(bodies()).toHaveLength(2);
    expect(JSON.stringify(bodies()[1])).not.toMatch(/m\d+/);
  });
  it('G2 the server refuses the message: it is offered back, the words come into both boxes, no strip hangs', async () => {
    const c = await two();
    await begin(c, here);
    await fireEvent.changeText(c.boxes()[mine], 'Yes, both');
    await c.go(there);
    post.mockImplementation(async (url: string) => {
      if (/messages$/.test(url)) throw Object.assign(new Error('refused'), { isAxiosError: true, response: { status: 400, data: { message: 'Too long.' } } });
      return { data: {} };
    });
    await sendHere(c);
    const waiting = () => c.lists().map((l) => (l.props.data as { body: string; outbox?: string; parent_message_id?: string | null }[]).filter((m) => m.body === 'Yes, both').map((m) => m.outbox));
    process.stderr.write(`LSG2 ${here}: boxes ${JSON.stringify(c.boxes().map((b) => b.props.value))} rows ${JSON.stringify(waiting())} strips ${strips(c.page)}\n`);
    expect(strips(c.page)).toBe(0);
    expect(waiting()).toEqual([['failed'], ['failed']]);
    const { readOutbox, takeBackRefused } = jest.requireActual('../services/messageOutbox');
    expect(readOutbox('client-1')).toHaveLength(1);
    expect(takeBackRefused('client-1', readOutbox('client-1')[0].key).body).toBe('Yes, both');
  });
  it('G3 with no signal: the message waits, both boxes are empty, no strip', async () => {
    const c = await two();
    await begin(c, here);
    await fireEvent.changeText(c.boxes()[mine], 'Yes, both');
    await c.go(there);
    await signal(false);
    await sendHere(c);
    expect([c.boxes().map((b) => b.props.value), strips(c.page)]).toEqual([['', ''], 0]);
  });
  it('G4 a reply in each: the one here goes with its message, the other strip is over', async () => {
    const c = await two();
    await begin(c, here);
    await c.go(there);
    await act(async () => { fireEvent(c.page.getAllByLabelText(/Message: note/, { includeHiddenElements: true }).at(twin === 0 ? 0 : -1)!, 'longPress'); });
    await act(async () => { fireEvent.press(c.page.getByLabelText('Reply')); });
    expect(strips(c.page)).toBe(2);
    await fireEvent.changeText(c.boxes()[twin], 'This one');
    await sendHere(c);
    expect([bodies().length, strips(c.page)]).toEqual([1, 0]);
    expect(JSON.stringify(bodies()[0])).toMatch(/m\d+/);
  });
});
it('LS G5 (style B off, not the store build): the client is back in the first chat before the answer comes', async () => {
  jest.replaceProperty(featureFlags, 'c3StyleB', false);
  const c = await two();
  await begin(c, 'Home');
  await fireEvent.changeText(c.boxes()[1], 'Yes, both');
  await c.go('WorkoutTab');
  let answer: () => void = () => undefined;
  post.mockImplementation((url: string) => (/messages$/.test(url) ? new Promise((done) => { answer = () => done({ data: { ...row(50), sender_id: 'client-1', body: 'Yes, both' } }); }) : Promise.resolve({ data: {} })));
  await act(async () => { fireEvent.press(c.page.getByLabelText('Send message')); });
  await c.go('Home');
  await act(async () => answer()); await settle();
  expect([c.boxes().map((b) => b.props.value), strips(c.page)]).toEqual([['', ''], 0]);
});
