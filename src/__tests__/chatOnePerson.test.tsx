/**
 * Whose chat is on the page, both one-to-one chats, with the app's own useCurrentUser: it answers null on the first draw
 * and the person a moment later. The first person known keeps the page as it is (an open code sheet, a half typed text);
 * another person starts from nothing. Real navigation; the server below answers per signed-in person.
 */
import React from 'react';
import { FlatList, Pressable, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import AsyncStorage from '@react-native-async-storage/async-storage';

type Person = { id: string; email: string; role: string } | null;
const mockPhone = { person: null as Person, held: null as null | Promise<void> };
jest.mock('../lib/userCache', () => ({
  ...jest.requireActual('../lib/userCache'),
  readUserCache: async () => { await mockPhone.held; return mockPhone.person; },
  readUserCacheSync: () => mockPhone.person,
}));
const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
  messagesApi: { list: (...a: unknown[]) => mockList(...a), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  // The health profile's row alone, with no coach in it (backend src/profile/profile.service.ts, getProfile).
  profileApi: { get: jest.fn(async () => ({ data: { user_id: 'client-1' } })) },
  coachApi: { getClientMessages: (...a: unknown[]) => mockList(...a), markClientThreadRead: async () => ({ data: {} }), sendClientMessage: jest.fn() },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true, coachless_home: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../components/coachless/CoachCodeSheet', () => {
  const RN = jest.requireActual('react-native');
  return ({ visible, onClose }: { visible: boolean; onClose: () => void }) => (visible ? <RN.Text testID="code-sheet" onPress={onClose}>Coach code sheet</RN.Text> : null);
});

import api, { profileApi } from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Blank = () => null;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const person = (id: string): Person => ({ id, email: `${id}@example.org`, role: 'student' });
const noCoach = { response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } };

beforeEach(async () => {
  jest.clearAllMocks();
  releaseOutbox();
  await AsyncStorage.clear();
  mockPhone.person = person('client-1');
  mockPhone.held = null;
  (api.get as jest.Mock).mockResolvedValue({ data: { items: [], next_cursor: null, total_unread: 0 } });
});
afterEach(async () => {
  await act(async () => { authEvents.emit('logout'); });
  jest.restoreAllMocks();
});

describe('Join a coach opens Messages with the code sheet, and it stays once the person is known', () => {
  const nav = createNavigationContainerRef();
  // Two calls lead there: RootNavigator openCoachThread (through EntitlementProvider messageCoach) and ClientPackagesScreen.
  const target = () => ['Home', { screen: 'Messages', params: { openCoachCode: true } }] as const; // new at every press, as there
  const fromRoot = () => nav.navigate(...(target() as unknown as never));
  const Way = () => <Pressable accessibilityLabel="Join" onPress={fromRoot}><Text>page</Text></Pressable>;
  const Packages = ({ navigation }: { navigation: { getParent: () => { navigate: (...a: unknown[]) => void } } }) => (
    <Pressable accessibilityLabel="Join" onPress={() => navigation.getParent().navigate(...target())}><Text>plans</Text></Pressable>
  );
  const Home = () => <Stack.Navigator><Stack.Screen name="HomeMain" component={Way} /><Stack.Screen name="Messages" component={MessagesScreen} /></Stack.Navigator>;
  const More = () => (
    <Stack.Navigator>
      <Stack.Screen name="MoreIndex" component={Way} />
      <Stack.Screen name="ClientPackages" component={Packages as never} />
      <Stack.Screen name="RomanChat" component={Way} />
    </Stack.Navigator>
  );
  const open = () => render(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator>
        <Tabs.Screen name="Home" component={Home} />
        <Tabs.Screen name="Log" component={Way} />
        <Tabs.Screen name="CommunityTab" component={Way} />
        <Tabs.Screen name="MoreTab" component={More} />
      </Tabs.Navigator>
    </NavigationContainer>,
  );
  const ways: Array<[string, string, string | null]> = [
    ['Home', 'Home', 'HomeMain'], ['the Food tab', 'Log', null], ['the Community lock', 'CommunityTab', null],
    ['Packages', 'MoreTab', 'ClientPackages'], ['Roman', 'MoreTab', 'RomanChat'], ['the upgrade sheet over You', 'MoreTab', 'MoreIndex'],
  ];
  beforeEach(() => { mockList.mockRejectedValue(noCoach); });

  it.each(ways)('from %s', async (_way, tab, screen) => {
    const u = await open();
    await act(async () => { nav.navigate(...([tab, screen ? { screen } : undefined] as unknown as never)); });
    await fireEvent.press(u.getByLabelText('Join'));
    await settle();
    expect(u.getByText('No coach connected')).toBeTruthy();
    expect(u.queryByTestId('code-sheet')).toBeTruthy();
  });

  it.each(ways)('from %s a second time, once the sheet was closed', async (_way, tab, screen) => {
    const u = await open();
    const go = () => act(async () => { nav.navigate(...([tab, screen ? { screen } : undefined] as unknown as never)); });
    const join = () => fireEvent.press(u.getAllByLabelText('Join').slice(-1)[0]);
    await go();
    await join();
    await settle();
    await fireEvent.press(u.getByTestId('code-sheet'));
    expect(u.queryByTestId('code-sheet')).toBeNull();
    await go();
    await settle();
    await join();
    await settle();
    expect(u.queryByTestId('code-sheet')).toBeTruthy();
  });

  it('from a page of the same stack', async () => {
    const u = await render(
      <NavigationContainer ref={nav}>
        <Stack.Navigator><Stack.Screen name="HomeMain" component={Blank} /><Stack.Screen name="Messages" component={MessagesScreen} /></Stack.Navigator>
      </NavigationContainer>,
    );
    await act(async () => { nav.navigate(...(['Messages', { openCoachCode: true }] as unknown as never)); });
    await settle();
    expect(u.getByText('No coach connected')).toBeTruthy();
    expect(u.queryByTestId('code-sheet')).toBeTruthy();
  });

  it('in the plain look', async () => {
    jest.replaceProperty(featureFlags, 'c3StyleB', false);
    const u = await open();
    await fireEvent.press(u.getByLabelText('Join'));
    await settle();
    expect(u.queryByTestId('code-sheet')).toBeTruthy();
  });

  it('with Messages already open under another tab', async () => {
    const u = await open();
    await act(async () => { nav.navigate(...(['Home', { screen: 'Messages' }] as unknown as never)); });
    await settle();
    expect(u.queryByTestId('code-sheet')).toBeNull();
    await act(async () => { nav.navigate(...(['Log'] as unknown as never)); });
    await fireEvent.press(u.getAllByLabelText('Join').slice(-1)[0]);
    await settle();
    expect(u.queryByTestId('code-sheet')).toBeTruthy();
  });
});

const chats = [
  { chat: "the client's chat", Page: MessagesScreen, styleB: true, a: 'client-1', b: 'client-2', reads: { chat: 1, pins: 1, coach: 1, profile: 0 } },
  { chat: "the client's chat, the plain look", Page: MessagesScreen, styleB: false, a: 'client-1', b: 'client-2', reads: { chat: 1, pins: 1, coach: 1, profile: 0 } },
  { chat: "the coach's chat", Page: ClientMessagesScreen, styleB: true, a: 'coach-1', b: 'coach-2', reads: { chat: 2, pins: 1, coach: 0, profile: 0 } },
];
describe.each(chats)('$chat', ({ Page, styleB, a, b, reads }) => {
  /** Every list the page drew: whose phone it was then, and the messages in it. */
  let draws: Array<{ whose: string | null; bodies: string[] }> = [];
  beforeEach(() => {
    jest.replaceProperty(featureFlags, 'c3StyleB', styleB);
    mockPhone.person = person(a);
    // A full page each: rows of the last person could stay beside it.
    mockList.mockImplementation(async () => {
      const id = mockPhone.person?.id;
      if (!id) throw Object.assign(new Error('signed out'), { response: { status: 401 } });
      return { data: { messages: Array.from({ length: 100 }, (_x, i) => ({ id: `${id}-m${i}`, sender_id: 'other', body: `note ${i} of ${id}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() })) } };
    });
    draws = [];
    const draw = FlatList.prototype.render;
    jest.spyOn(FlatList.prototype, 'render').mockImplementation(function render(this: FlatList) {
      const data = (this.props as unknown as { data: Array<{ body: string }> }).data;
      draws.push({ whose: mockPhone.person?.id ?? null, bodies: data.map((m) => m.body) });
      return draw.call(this);
    });
    jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  const open = () => render(
    <NavigationContainer>
      <Stack.Navigator><Stack.Screen name="Chat" component={Page as never} initialParams={{ clientId: 'client-9', clientName: 'Alice Smith' }} /></Stack.Navigator>
    </NavigationContainer>,
  );
  const last = () => draws[draws.length - 1].bodies;
  const signOut = async () => { mockPhone.person = null; await act(async () => { authEvents.emit('logout'); }); await settle(); };
  const signIn = async (id: string) => { mockPhone.person = person(id); await act(async () => { authEvents.emit('login'); }); await settle(); };

  it('each opening reads the pins and the coach once, and the chat once the person is known (the coach\'s page before that too)', async () => {
    await open();
    await settle();
    const asked = (end: string) => (api.get as jest.Mock).mock.calls.filter(([url]) => String(url).endsWith(end)).length;
    expect({ chat: mockList.mock.calls.length, pins: asked('/pins'), coach: asked('/v1/clients/me/coach'), profile: jest.mocked(profileApi.get).mock.calls.length }).toEqual(reads);
  });

  // The client's page opens its box only for a known person: whose messages are whose is not known before.
  if (Page === ClientMessagesScreen) it('nobody, then the first person: the page and a half typed text stay', async () => {
    let known: () => void = () => undefined;
    mockPhone.held = new Promise((r) => { known = r; });
    const u = await open();
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'Hey, loved th');
    const box = u.getByLabelText('Message text');
    await act(async () => known());
    await settle();
    expect(u.getByLabelText('Message text') === box).toBe(true); // the same box, not a new page
    expect(u.getByLabelText('Message text').props.value).toBe('Hey, loved th');
    expect(last()).toHaveLength(100);
  });

  it.each([['after a sign-out', true], ['with no sign-out heard', false]])('another person on the same phone, %s: nothing of the last one stays, not for one draw', async (_how, out) => {
    const u = await open();
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'Hey, loved th');
    expect(last()[99]).toBe(`note 99 of ${a}`);
    if (out) await signOut();
    await signIn(b);
    expect(last()).toHaveLength(100);
    expect(draws.filter((d) => d.whose === b && d.bodies.some((t) => t.endsWith(` of ${a}`)))).toEqual([]);
    expect(u.getByLabelText('Message text').props.value).toBe('');
  });

  it('the same person signs in again: the chat is there, each message once', async () => {
    const u = await open();
    await settle();
    const box = u.getByLabelText('Message text');
    await signOut();
    await signIn(a);
    expect(u.getByLabelText('Message text') === box).toBe(true);
    expect(last()).toEqual(Array.from({ length: 100 }, (_x, i) => `note ${i} of ${a}`));
  });
});

// PHONE-FINDS-3-M: once, right after signing in, all of the client's own messages stood on the coach's side.
describe.each([['', true], [', the plain look', false]])("the client's chat right after signing in%s", (_look, styleB) => {
  const mine = ['c-1', 'c-3', 'c-5'];
  const rows = Array.from({ length: 6 }, (_x, i) => ({ id: `c-${i}`, sender_id: i % 2 ? 'client-1' : 'coach-9', body: `note ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() }));
  let drawn: Array<{ id: string; sender_role: string }> = [];
  beforeEach(() => {
    jest.replaceProperty(featureFlags, 'c3StyleB', styleB);
    const draw = FlatList.prototype.render;
    jest.spyOn(FlatList.prototype, 'render').mockImplementation(function render(this: FlatList) {
      drawn = (this.props as unknown as { data: typeof drawn }).data;
      return draw.call(this);
    });
    jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
  });
  const open = () => render(<NavigationContainer><Stack.Navigator><Stack.Screen name="Chat" component={MessagesScreen} /></Stack.Navigator></NavigationContainer>);

  it('the chat is read only when the phone knows who is signed in, and the own messages stand on the own side whichever answer comes last', async () => {
    let known: () => void = () => undefined;
    mockPhone.held = new Promise((r) => { known = r; });
    const answers: Array<() => void> = [];
    mockList.mockImplementation(() => new Promise((r) => { answers.push(() => r({ data: { messages: rows } })); }));
    await open();
    await settle();
    const early = mockList.mock.calls.length;
    await act(async () => known());
    await settle();
    for (const answer of answers.reverse()) await act(async () => answer());
    await settle();
    expect(drawn).toHaveLength(6);
    expect(drawn.filter((m) => m.sender_role === 'client').map((m) => m.id)).toEqual(mine);
    expect(early).toBe(0);
  });
});
