/** Attack on the coach's name in the chat (LS lens, round 1). Same stand-in server as blockMyCoach.test.tsx, with a few more switches. */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';

const COACH = { id: 'coach-9', name: 'Sam Carter' as string | null };
const OTHER = { id: 'coach-4', name: 'Alex Rivera' as string | null };
const OPEN_AT = '2026-11-01T10:00:00.000Z';
/** The server's rows, for the one who is signed in (`me`). */
const mockServer = {
  me: 'client-1',
  coach: {} as Record<string, { id: string; name: string | null } | null>,
  mine: new Set<string>(), // blocks set by a client: `${client} ${coach}`
  theirs: new Set<string>(), // and by a coach
  messages: [] as Array<Record<string, unknown>>,
  coachReads: 0,
  /** Set: the read of the coach waits here before it answers (or fails) for the one who asked. */
  held: null as null | Promise<void>,
  /** The same for the read of the messages. */
  listHeld: null as null | Promise<void>,
  coachFails: false,
  inboxFails: false,
  listFails: false,
};
const mockFlags = { messaging_core_v2: true, coachless_home: true };
const mockRefusal = (status: number, data: object) => Object.assign(new Error('request failed'), { isAxiosError: true, response: { status, data } });
const mockPair = () => `${mockServer.me} ${mockServer.coach[mockServer.me]?.id}`;
const mockGet = async (url: string) => {
  const coach = mockServer.coach[mockServer.me];
  // src/packages/packages.controller.ts, coachProfile
  if (url === '/v1/clients/me/coach') {
    mockServer.coachReads += 1;
    const fails = mockServer.coachFails;
    await mockServer.held;
    if (fails) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    if (!coach) throw mockRefusal(404, { error: 'COACH_NOT_ASSIGNED', message: 'No coach assigned to this client' });
    return { data: { id: coach.id, name: coach.name ?? 'Your coach', avatar_url: null } };
  }
  // src/messages-safety/messages-safety.service.ts, listBlocks
  if (url === '/users/blocks') {
    return { data: [...mockServer.mine].filter((row) => row.startsWith(`${mockServer.me} `)).map((row) => ({ blockedId: row.split(' ')[1], displayName: 'Sam Carter', blockedAt: '2026-11-02T10:00:00.000Z' })) };
  }
  // src/messaging/messaging-inbox.service.ts, inboxForClient: no row without a coach, and none in a block either way
  if (url === '/messages/inbox') {
    if (mockServer.inboxFails) throw mockRefusal(500, {});
    const row = coach && !mockServer.mine.has(mockPair()) && !mockServer.theirs.has(mockPair())
      ? [{ thread_id: 't', kind: 'coach_client', coach_id: coach.id, client_id: mockServer.me, last_message: null, counterpart: { user_id: coach.id, display_name: coach.name }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, closed: false, last_activity_at: '2026-11-01T10:00:00.000Z' }]
      : [];
    return { data: { items: row, next_cursor: null, total_unread: 0 } };
  }
  return { data: { items: [] } };
};
// src/messaging/client-messaging.controller.ts, listThread: 409 with no coach; in a block `[]` and x-conversation-closed (block-pair.ts)
const mockList = async () => {
  await mockServer.listHeld;
  if (mockServer.listFails) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
  const coach = mockServer.coach[mockServer.me];
  if (!coach) throw mockRefusal(409, { error: 'NO_COACH_ASSIGNED' });
  const side = mockServer.mine.has(mockPair()) ? 'blocked_by_you' : mockServer.theirs.has(mockPair()) ? 'blocked_by_them' : null;
  return { data: side ? [] : mockServer.messages, headers: side ? { 'x-conversation-closed': side } : {} };
};
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn((url: string) => mockGet(url)),
    // src/messages-safety/messages-safety.service.ts, blockUser and unblockUser; the chat's own POST /messages
    post: jest.fn(async (url: string, body?: { body?: string; client_message_id?: string }) => {
      const other = /^\/users\/([^/]+)\/block$/.exec(url)?.[1];
      if (other) { mockServer.mine.add(`${mockServer.me} ${other}`); return { data: { blockId: 'b1', blockedUserId: other } }; }
      if (url !== '/messages') return { data: {} };
      // src/messaging/messaging.service.ts, sendAsClient
      if (mockServer.theirs.has(mockPair()) || mockServer.mine.has(mockPair())) throw mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' });
      const row = { id: `srv-${mockServer.messages.length}`, coach_id: 'coach-9', client_id: mockServer.me, sender_id: mockServer.me, body: body?.body, client_message_id: body?.client_message_id, created_at: new Date().toISOString() };
      mockServer.messages = [...mockServer.messages, row];
      return { data: row };
    }),
    delete: jest.fn(async (url: string) => {
      const other = /^\/users\/([^/]+)\/block$/.exec(url)?.[1];
      mockServer.mine.delete(`${mockServer.me} ${other}`);
      return { data: { blockedUserId: other, unblocked: true } };
    }),
  },
  messagesApi: { list: () => mockList(), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  // src/profile/profile.service.ts, getProfile: the health profile's own row, with no coach in it
  profileApi: { get: jest.fn(async () => ({ data: { user_id: mockServer.me, height_cm: 170, sex: 'female', avatar_url: null, dietary_restrictions: [] } })) },
}));
jest.mock('../services/realtime', () => ({ ...jest.requireActual('../services/realtime'), subscribeToMessages: () => () => undefined }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: mockFlags }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size }: { name: string; size?: number }) =>
  require('react').createElement(require('react-native').View, { testID: `icon-${name}`, style: { width: size, height: size } }) }));
/** The code sheet, at the tap that joins the coach: the saved user first, then `onAttached`, as in its own `join`. */
jest.mock('../components/coachless/CoachCodeSheet', () => {
  const RN = jest.requireActual('react-native');
  return ({ onAttached }: { onAttached: (result: object) => void }) => (
    <RN.Text testID="join" onPress={async () => {
      mockServer.coach[mockServer.me] = { id: 'coach-4', name: 'Alex Rivera' };
      await require('../lib/userCache').patchUserCache({ coach_id: 'coach-4' });
      onAttached({ coach: { id: 'coach-4', name: 'Alex Rivera' } });
    }}>Join</RN.Text>
  );
});

import api, { profileApi } from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreenCure';
import ContactView from '../screens/messaging/ContactView';
import { featureFlags } from '../config/featureFlags';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { clearUserCache, patchUserCache, setUserCache } from '../lib/userCache';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';
import { onPhone, type Part as Drawn } from '../testSupport/phoneScreen';

const NetInfo = jest.requireMock('@react-native-community/netinfo');
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<{ Home: undefined; Messages: undefined; ContactView: object }>();
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const row = (id: string, body: string) => ({ id, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body, created_at: OPEN_AT });
const savedAs = (id: string, coach: string | null) => setUserCache({ id, email: `${id}@example.org`, role: 'student', ...(coach ? { coach_id: coach } : {}) });
const open = async () => {
  const u = await render(
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={() => <Text>Home page</Text>} />
        <Stack.Screen name="Messages" component={MessagesScreen} />
        <Stack.Screen name="ContactView" component={ContactView as never} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => { nav.navigate('Messages'); });
  await settle();
  return u;
};
type View = Awaited<ReturnType<typeof open>>;
const back = async () => { await act(async () => { nav.goBack(); }); await settle(); };
/** The name at the top of the chat, once it is a button. */
const door = (u: View, name = 'Sam Carter') => u.queryByRole('button', { name: `View ${name} contact details` });
const throughDoor = async (u: View, name?: string) => { await fireEvent.press(door(u, name)!); await settle(); expect(nav.getCurrentRoute()?.name).toBe('ContactView'); };
/** Taps the page's button and says yes to its question. */
const andYes = async (u: View, button: string, yes: string) => {
  await fireEvent.press(u.getByLabelText(button));
  const asked = jest.mocked(Alert.alert).mock.calls.pop()!;
  await act(async () => { asked[2]!.find((b) => b.text === yes)!.onPress!(); });
  await settle();
  return asked[0];
};
const signOut = async () => { await act(async () => { await clearUserCache(); useBlockedUsersStore.getState().retire(); authEvents.emit('logout'); }); await settle(); };
const signIn = async (id: string, coach: string | null) => { mockServer.me = id; await act(async () => { await savedAs(id, coach); authEvents.emit('login'); }); await settle(); };
/** What a closed and opened app has: the storage, and nothing in memory. */
const restart = async (u: View) => {
  await u.unmount();
  queryClient.clear();
  useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null });
  return open();
};
let release: () => void = () => undefined;
const hold = () => { mockServer.held = new Promise((r) => { release = () => { mockServer.held = null; r(); }; }); };

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  releaseOutbox();
  queryClient.clear();
  await AsyncStorage.clear();
  Object.assign(mockServer, { me: 'client-1', coach: { 'client-1': { ...COACH } }, mine: new Set(), theirs: new Set(), messages: [row('m1', 'See you Friday')], coachReads: 0, held: null, listHeld: null, coachFails: false, inboxFails: false, listFails: false });
  mockFlags.messaging_core_v2 = true;
  NetInfo.__reset();
  await savedAs('client-1', 'coach-9');
});
afterEach(async () => {
  release();
  await signOut();
  jest.restoreAllMocks();
});


jest.setTimeout(300000);
const away = async () => { await act(async () => { nav.navigate('ContactView', { contactId: 'x', displayName: 'X' }); }); await settle(); };
const names = (u: View) => u.queryAllByText(/^(Sam Carter|Alex Rivera|Your Coach)$/).map((t) => t.props.children);
/** The drawn parts as plain objects, each with the part it was made from. */
type Host = { type: string; props: Record<string, unknown>; children: Array<Host | string> };
const plain = (e: Host): Drawn => ({ type: e.type, props: { ...e.props }, children: e.children.map((c) => (typeof c === 'string' ? c : plain(c))), host: e } as never);
const LONG = 'Maximiliana Alexandrovna Konstantinopolska van der Westhuizen';

describe.each([['store look', true], ['older look', false]])('%s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });

  it('B1 the chat is open in two tabs: a block in one closes both, an unblock in the other opens both', async () => {
    const u = await render(
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Home" component={() => <Text>Home page</Text>} />
          <Stack.Screen name="Messages" component={MessagesScreen} />
          <Stack.Screen name="Other" component={MessagesScreen} />
          <Stack.Screen name="ContactView" component={ContactView as never} />
        </Stack.Navigator>
      </NavigationContainer>,
    );
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    await act(async () => { (nav.navigate as (n: string) => void)('Other'); });
    await settle();
    const lastDoor = () => u.getAllByRole('button', { name: 'View Sam Carter contact details' }).pop()!;
    await fireEvent.press(lastDoor());
    await settle();
    await fireEvent.press(u.getByLabelText('Block user'));
    await act(async () => { jest.mocked(Alert.alert).mock.calls.pop()![2]!.find((b) => b.text === 'Block')!.onPress!(); });
    await settle();
    expect(nav.getCurrentRoute()?.name).toBe('Other');
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    await back(); // the first chat
    expect(nav.getCurrentRoute()?.name).toBe('Messages');
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    await throughDoor(u);
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    expect(u.queryByTestId('messages-closed')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('B5 a coach without a name has blocked the client: the line without a name, and the page behind the name works', async () => {
    mockServer.coach['client-1'] = { id: 'coach-9', name: null };
    mockServer.theirs.add('client-1 coach-9');
    const u = await open();
    expect(u.getByLabelText('This conversation is closed')).toBeTruthy();
    await throughDoor(u, 'coach');
    expect(await andYes(u, 'Block user', 'Block')).toBe('Block Your Coach?');
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
  });

  it('B6 the coach changes while the old one\'s page is open: a Block there is the old one\'s, and the chat with the new coach stays open and named', async () => {
    const u = await open();
    await throughDoor(u);
    mockServer.coach['client-1'] = { ...OTHER };
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await settle();
    expect(await andYes(u, 'Block user', 'Block')).toBe('Block Sam Carter?');
    expect([...mockServer.mine]).toEqual(['client-1 coach-9']);
    expect(names(u)).toEqual(['Alex Rivera']);
    expect(u.queryByTestId('messages-closed')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('B8 the old coach was blocked, a new one comes: the chat with the new one is open', async () => {
    const u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    await away();
    mockServer.coach['client-1'] = { ...OTHER };
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await back();
    expect(names(u)).toEqual(['Alex Rivera']);
    expect(u.queryByTestId('messages-closed')).toBeNull();
    await throughDoor(u, 'Alex Rivera');
    expect(u.getByText('Block Alex')).toBeTruthy();
  });

  it('B9 refused once and unblocked by the coach, opened again with a late name: the box the client types in is not taken away when the name comes', async () => {
    const { messagesApi } = jest.requireMock('../services/api');
    messagesApi.send.mockImplementation(async (body: string) => api.post('/messages', { body }));
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    await fireEvent.changeText(u.getByLabelText('Message text'), 'are you there');
    await fireEvent.press(u.getByLabelText('Send message'));
    await settle();
    expect(u.getByLabelText('Sam Carter has blocked you')).toBeTruthy();
    mockServer.theirs.clear();
    await back();
    hold();
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    const box = u.getByLabelText('Message text');
    await act(async () => release());
    await settle();
    expect(names(u)).toEqual(['Sam Carter']);
    expect(u.getByLabelText('Message text') === box).toBe(true);
  });

  it('B10 the block list of the first person, asked for after a block on another phone, does not land in the second one\'s', async () => {
    const u = await open();
    const real = jest.mocked(api.get).getMockImplementation()!;
    let late: () => void = () => undefined;
    jest.mocked(api.get).mockImplementation((async (url: string) => {
      if (url !== '/users/blocks' || mockServer.me !== 'client-1') return real(url);
      const answer = await real(url);
      await new Promise<void>((r) => { late = r; });
      return answer;
    }) as never);
    await throughDoor(u);
    mockServer.mine.add('client-1 coach-9');
    await back();
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    await act(async () => late());
    await settle();
    expect(useBlockedUsersStore.getState().blocked).toEqual([]);
    expect(u.queryByTestId('messages-closed')).toBeNull();
    jest.mocked(api.get).mockImplementation(real);
  });

  describe.each([[320, 568], [360, 640], [390, 844]])('L on a phone %d by %d', (width, height) => {
    it.each([1, 1.3, 2])('with 61 letters, text times %d: Back, name and bell in place, the box and Send in sight', async (fontScale) => {
      mockServer.coach['client-1'] = { id: 'coach-9', name: LONG };
      mockServer.messages = [];
      const u = await open();
      const page = door(u, LONG)!.parent!.parent!;
      const placed = onPhone([plain(page as unknown as Host)], { width, height: height - 60, fontScale });
      const at = (part: unknown) => placed.find((p) => (p.part as unknown as { host?: unknown }).host === part)!;
      const by = (label: string) => at(u.getByLabelText(label));
      const [left, name, bell] = [by('Go back'), at(door(u, LONG)), at(u.getByTestId('thread-mute-button'))];
      const whole = (p: { x: number; y: number; width: number; height: number }) => p.x >= 0 && p.x + p.width <= width + 0.5 && p.y >= 0 && p.y + p.height <= height - 60 + 0.5;
      expect([whole(left), whole(name), whole(bell)]).toEqual([true, true, true]);
      expect(name.x).toBeGreaterThanOrEqual(left.x + left.width - 0.5);
      expect(bell.x).toBeGreaterThanOrEqual(name.x + name.width - 0.5);
      expect([name.height >= 44, name.width >= 120]).toEqual([true, true]);
      expect([whole(by('Message text')), whole(by('Send message'))]).toEqual([true, true]);
      if (styleB) {
        const title = at(u.getByText(`Say hello to ${LONG}`));
        expect([title.x >= 0, title.x + title.width <= width + 0.5]).toEqual([true, true]);
      }
    });

    it.each([1, 2])('L2 "%d": the closed line with 61 letters is whole', async (fontScale) => {
      mockServer.coach['client-1'] = { id: 'coach-9', name: LONG };
      mockServer.theirs.add('client-1 coach-9');
      const u = await open();
      const page = door(u, LONG)!.parent!.parent!;
      const placed = onPhone([plain(page as unknown as Host)], { width, height: height - 60, fontScale });
      const line = placed.find((p) => (p.part as unknown as { host?: unknown }).host === u.getByText(`${LONG} has blocked you`))!;
      expect([line.x >= 0, line.x + line.width <= width + 0.5, line.y + line.height <= height - 60 + 0.5]).toEqual([true, true, true]);
    });
  });
});
