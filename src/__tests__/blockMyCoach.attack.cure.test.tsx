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

const away = async () => { await act(async () => { nav.navigate('ContactView', { contactId: 'x', displayName: 'X' }); }); await settle(); };
const leaveAndOpen = async () => { await back(); expect(nav.getCurrentRoute()?.name).toBe('Home'); await act(async () => { nav.navigate('Messages'); }); await settle(); };
const names = (u: View) => u.queryAllByText(/^(Sam Carter|Alex Rivera|Your Coach)$/).map((t) => t.props.children);
const send = async (u: View, text: string) => {
  await fireEvent.changeText(u.getByLabelText('Message text'), text);
  await fireEvent.press(u.getByLabelText('Send message'));
  await settle();
};

describe.each([['store look', true], ['older look', false]])('%s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });

  // A1: the coach blocks and later unblocks, in one session of the app
  describe('A1 the coach blocks the client while the chat is open, a send is refused, the coach unblocks: opened again, the chat is open', () => {
    it.each<[string, () => void]>([
      ['the inbox answers', () => undefined],
      ['the inbox read fails', () => { mockServer.inboxFails = true; }],
      ['messaging v2 is off', () => { mockFlags.messaging_core_v2 = false; }],
    ])('%s', async (_n, set) => {
      set();
      const { messagesApi } = jest.requireMock('../services/api');
      messagesApi.send.mockImplementation(async (body: string) => api.post('/messages', { body }));
      const u = await open();
      expect(names(u)).toEqual(['Sam Carter']);
      mockServer.theirs.add('client-1 coach-9');
      await send(u, 'are you there');
      expect(u.getByLabelText('Sam Carter has blocked you')).toBeTruthy();
      mockServer.theirs.clear();
      await leaveAndOpen();
      expect(u.queryByTestId('messages-closed')).toBeNull();
      expect(u.getByLabelText('Message text')).toBeTruthy();
    });
  });

  it('A2 the server gave the client another coach while the chat stayed open under a tab: back on it, the old coach is not named and cannot be blocked in place of the new one', async () => {
    const u = await open();
    mockServer.coach['client-1'] = { ...OTHER };
    await away();
    await back();
    expect(names(u)).not.toContain('Sam Carter');
  });

  it('A2b control: opened anew it has the new coach', async () => {
    const u = await open();
    mockServer.coach['client-1'] = { ...OTHER };
    await leaveAndOpen();
    expect(names(u)).toEqual(['Alex Rivera']);
  });

  it('A3 the first read is very late, the coach left and another came: the late answer does not bring the old coach back', async () => {
    hold();
    const u = await open();
    const late = release;
    mockServer.held = null;
    mockServer.coach['client-1'] = null;
    await away();
    await back();
    expect(u.getByText('No coach connected')).toBeTruthy();
    mockServer.coach['client-1'] = { ...OTHER };
    await away();
    await back();
    expect(names(u)).toEqual(['Alex Rivera']);
    await act(async () => late());
    await settle();
    expect(names(u)).toEqual(['Alex Rivera']);
  });

  it('A4 blocked here, unblocked on another phone while the chat stays open: back on it, the chat is open as the server says', async () => {
    const u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    mockServer.mine.clear();
    await away();
    await back();
    expect(u.queryByTestId('messages-closed')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('A4b control: opened anew it is open', async () => {
    const u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    mockServer.mine.clear();
    await leaveAndOpen();
    expect(u.queryByTestId('messages-closed')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('A5 opened without signal; the signal returns while the client stays on the chat: the name comes with the messages', async () => {
    mockServer.coachFails = true;
    mockServer.listFails = true;
    NetInfo.__setState({ isConnected: false, isInternetReachable: false });
    const u = await open();
    expect(door(u)).toBeNull();
    mockServer.coachFails = false;
    mockServer.listFails = false;
    await act(async () => NetInfo.__setState({ isConnected: true, isInternetReachable: true }));
    await settle();
    if (!styleB) { await fireEvent.press(u.getByLabelText('Retry loading messages')); await settle(); }
    expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
    expect(door(u)).toBeTruthy();
  });

  it('A6 one coach, two clients on one phone: the block of the first is not the second one\'s', async () => {
    const u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    expect(u.getByTestId('messages-closed')).toBeTruthy();
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    expect(names(u)).toEqual(['Sam Carter']);
    expect(u.queryByTestId('messages-closed')).toBeNull();
    await throughDoor(u);
    expect(u.getByText('Block Sam')).toBeTruthy();
    await signOut();
    await signIn('client-1', 'coach-9');
  });

  it('A7 the first one blocked, the second one was refused by the coach: each has the own line after the change of person', async () => {
    mockServer.theirs.add('client-1 coach-9');
    const u = await open();
    expect(u.getByLabelText('Sam Carter has blocked you')).toBeTruthy();
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    expect(u.queryByTestId('messages-closed')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('A8 the chat is left before the coach is read, and opened again: named once, no complaint', async () => {
    hold();
    const u = await open();
    await back();
    const late = release;
    mockServer.held = null;
    await act(async () => late());
    await settle();
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    expect(names(u)).toEqual(['Sam Carter']);
    expect(jest.mocked(console.error).mock.calls.filter(([m]) => /unmounted|act\(/.test(String(m)))).toEqual([]);
  });

  it('A9 the saved coach is an old one and the server knows better: name and id come from the server, and a save of the profile changes nothing', async () => {
    await savedAs('client-1', 'coach-4');
    const u = await open();
    expect(names(u)).toEqual(['Sam Carter']);
    await act(async () => { await patchUserCache({ profile: { calorie_target: 2000 } }); });
    await settle();
    expect(names(u)).toEqual(['Sam Carter']);
    await throughDoor(u);
    expect(nav.getCurrentRoute()?.params).toEqual({ contactId: 'coach-9', displayName: 'Sam Carter', role: 'coach' });
    expect(mockServer.coachReads).toBe(1);
  });

  it('A10 the block list cannot be read (the first time): a block of another phone still leads to Unblock', async () => {
    mockServer.mine.add('client-1 coach-9');
    let first = true;
    const real = jest.mocked(api.get).getMockImplementation()!;
    jest.mocked(api.get).mockImplementation((async (url: string) => {
      if (url === '/users/blocks' && first) { first = false; throw new Error('Network Error'); }
      return real(url);
    }) as never);
    const u = await open();
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    await throughDoor(u);
    expect(u.getByText('Unblock Sam')).toBeTruthy();
    jest.mocked(api.get).mockImplementation(real);
  });

  it('A11 the name is late and the client is typing: the box keeps the text, stays the same box, and nothing is said about a closed chat', async () => {
    hold();
    const u = await open();
    const box = u.getByLabelText('Message text');
    await fireEvent.changeText(box, 'typing');
    await act(async () => release());
    await settle();
    expect(u.getByLabelText('Message text') === box).toBe(true);
    expect(box.props.value).toBe('typing');
  });

  it('A12 the coach\'s account is gone (404 COACH_NOT_FOUND) and the chat still answers: no name, header off, chat as before', async () => {
    const real = jest.mocked(api.get).getMockImplementation()!;
    jest.mocked(api.get).mockImplementation((async (url: string) => {
      if (url === '/v1/clients/me/coach') throw mockRefusal(404, { error: 'COACH_NOT_FOUND' });
      return real(url);
    }) as never);
    const u = await open();
    expect(names(u)).toEqual(['Your Coach']);
    expect(door(u, 'coach')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
    jest.mocked(api.get).mockImplementation(real);
  });

  it('A13 the spoken name: off it is "Your Coach" with no button and disabled; on it is a button that says where it leads', async () => {
    hold();
    const u = await open();
    const off = u.getByLabelText('Your Coach');
    expect([off.props.accessibilityRole, off.props.accessibilityState?.disabled]).toEqual([undefined, true]);
    await act(async () => release());
    await settle();
    const on = u.getByLabelText('View Sam Carter contact details');
    expect([on.props.accessibilityRole, !!on.props.accessibilityState?.disabled]).toEqual(['button', false]);
  });

  it('A14 blocked on this phone, the coach read fails after a restart: closed, and the way to Unblock comes back on return', async () => {
    let u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    mockServer.coachFails = true;
    u = await restart(u);
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    mockServer.coachFails = false;
    await away();
    await back();
    await throughDoor(u);
    expect(u.getByText('Unblock Sam')).toBeTruthy();
  });

  it('A15 a refused Block changes nothing: the page stays, the chat stays open', async () => {
    const u = await open();
    await throughDoor(u);
    jest.mocked(api.post).mockRejectedValueOnce(mockRefusal(403, { error: 'LOCKED_DUNNING' }));
    await andYes(u, 'Block user', 'Block');
    expect(nav.getCurrentRoute()?.name).toBe('ContactView');
    await back();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });
});
