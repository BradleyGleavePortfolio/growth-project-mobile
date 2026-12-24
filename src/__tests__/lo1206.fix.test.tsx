/**
 * LO lens, round 1, attacks on growth-project-mobile#1206. The stand-in server is the one of blockMyCoach.test.tsx.
 * BLOCK-MY-COACH-M: a client reaches the page with Block by a tap on the coach's name in the chat, and Unblock the same
 * way. The real chat, contact page, block list, saved user and stack navigation. The server below answers what
 * growth-project-backend sends; each answer names the file it was taken from (server main 6ada78c1).
 */
import React from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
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
};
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
    const row = coach && !mockServer.mine.has(mockPair()) && !mockServer.theirs.has(mockPair())
      ? [{ thread_id: 't', kind: 'coach_client', coach_id: coach.id, client_id: mockServer.me, last_message: null, counterpart: { user_id: coach.id, display_name: coach.name }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, closed: false, last_activity_at: '2026-11-01T10:00:00.000Z' }]
      : [];
    return { data: { items: row, next_cursor: null, total_unread: 0 } };
  }
  // src/messaging/client-messaging.controller.ts, listThread, as Home's gate asks it (useCoachChatClosed)
  if (url === '/messages?limit=1') return mockList();
  return { data: { items: [] } };
};
// src/messaging/client-messaging.controller.ts, listThread: 409 with no coach; in a block `[]` and x-conversation-closed (block-pair.ts)
const mockList = async () => {
  await mockServer.listHeld;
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
      // src/messaging/messaging.service.ts, sendAsClient: a block either way
      if (mockServer.mine.has(mockPair()) || mockServer.theirs.has(mockPair())) throw mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' });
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
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true, coachless_home: true }; return { useFeatureFlags: () => ({ flags }) }; });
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
import MessagesScreen from '../screens/client/MessagesScreenLoFix';
import ContactView from '../screens/messaging/ContactView';
import { featureFlags } from '../config/featureFlags';
import { queryClient } from '../services/queryClient';
import { useCoachChatClosed } from '../hooks/useCoachChatClosedLoFix';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { clearUserCache, patchUserCache, setUserCache } from '../lib/userCache';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../testSupport/phoneLayout';

const Stack = createNativeStackNavigator();
/** What Home, the Messages list, You and Train ask before they offer the coach's chat. */
const HomeDoor = () => {
  const { closed, known } = useCoachChatClosed('coach-9');
  return <Text testID="home-door">{!known ? 'unknown' : closed ? 'no door' : 'Message Sam'}</Text>;
};
const nav = createNavigationContainerRef<{ Home: undefined; Messages: undefined; ContactView: object }>();
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const row = (id: string, body: string) => ({ id, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body, created_at: OPEN_AT });
const savedAs = (id: string, coach: string | null) => setUserCache({ id, email: `${id}@example.org`, role: 'student', ...(coach ? { coach_id: coach } : {}) });
const open = async () => {
  const u = await render(
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={HomeDoor} />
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
  Object.assign(mockServer, { me: 'client-1', coach: { 'client-1': { ...COACH } }, mine: new Set(), theirs: new Set(), messages: [row('m1', 'See you Friday')], coachReads: 0, held: null, listHeld: null, coachFails: false });
  await savedAs('client-1', 'coach-9');
});
afterEach(async () => {
  release();
  await signOut();
  jest.restoreAllMocks();
});


const NetInfo = jest.requireMock('@react-native-community/netinfo');
const homeDoor = (u: View) => u.getByTestId('home-door', { includeHiddenElements: true }).props.children;
/** Home's gate asks again (every 30 seconds in the app). */
const homeAsks = async () => { await act(async () => { await queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); }); await settle(); };

describe.each([['the look of the store build', true], ['the older look', false]])('%s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); NetInfo.__setState({ isConnected: true, isInternetReachable: true }); });

  describe.each([['the name is known (this change)', false], ['the name is not known (as on main)', true]])('%s', (_known, fails) => {
    it('A1: the coach blocks, a send is refused, the coach lifts the block: Home offers the chat again', async () => {
      mockServer.coachFails = fails;
      const u = await open();
      mockServer.theirs.add('client-1 coach-9');
      await fireEvent.changeText(u.getByLabelText('Message text'), 'Are you there');
      await fireEvent.press(u.getByLabelText('Send message'));
      await settle();
      expect(u.getByTestId('messages-closed')).toBeTruthy();
      await back();
      await homeAsks();
      expect(homeDoor(u)).toBe('no door');
      mockServer.theirs.clear();
      await homeAsks();
      expect(homeDoor(u)).toBe('Message Sam');
    });
  });

  it('A1b: the same, and the chat is opened another way: it is open, and Home offers it again', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    await fireEvent.changeText(u.getByLabelText('Message text'), 'Are you there');
    await fireEvent.press(u.getByLabelText('Send message'));
    await settle();
    await back();
    mockServer.theirs.clear();
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    expect(u.getByLabelText('Message text')).toBeTruthy();
    await back();
    await homeAsks();
    expect(homeDoor(u)).toBe('Message Sam');
  });

  it('A2: opened without a signal, the signal comes back while the chat stays open: the name is there', async () => {
    NetInfo.__setState({ isConnected: false, isInternetReachable: false });
    mockServer.coachFails = true;
    const u = await open();
    expect(door(u)).toBeNull();
    mockServer.coachFails = false;
    await act(async () => { NetInfo.__setState({ isConnected: true, isInternetReachable: true }); });
    await settle();
    expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
    expect(door(u)).toBeTruthy();
  });

  it('A3: I block on another phone and send from this one: the line does not say the coach blocked me', async () => {
    const u = await open();
    mockServer.mine.add('client-1 coach-9');
    await fireEvent.changeText(u.getByLabelText('Message text'), 'Are you there');
    await fireEvent.press(u.getByLabelText('Send message'));
    await settle();
    expect(u.getByTestId('messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Sam Carter has blocked you')).toBeNull();
  });

  it('A4: Home after Block, after a restart, and after Unblock', async () => {
    let u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    await back();
    expect(homeDoor(u)).toBe('no door');
    u = await restart(u);
    await back();
    expect(homeDoor(u)).toBe('no door');
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    await throughDoor(u);
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    await back();
    await homeAsks();
    expect(homeDoor(u)).toBe('Message Sam');
  });

  it('A5: Block fails: the page says so, nothing is blocked and the chat is open', async () => {
    const u = await open();
    await throughDoor(u);
    jest.mocked(api.post).mockRejectedValueOnce(new Error('Network Error'));
    await andYes(u, 'Block user', 'Block');
    expect(jest.mocked(Alert.alert).mock.calls.pop()![0]).toBe('Could not block');
    expect(nav.getCurrentRoute()?.name).toBe('ContactView');
    expect(u.getByText('Block Sam')).toBeTruthy();
    await back();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('A6: the block list read for one person lands after another person signed in: it writes nothing there', async () => {
    const u = await open();
    await throughDoor(u);
    mockServer.mine.add('client-1 coach-9');
    let late: () => void = () => undefined;
    const real = jest.mocked(api.get).getMockImplementation()!;
    let hang = true;
    jest.mocked(api.get).mockImplementation(async (url: string, ...rest: unknown[]) => {
      if (url === '/users/blocks' && hang) {
        const was = await (real as (u: string) => Promise<unknown>)(url);
        await new Promise<void>((r) => { late = r; });
        return was as never;
      }
      return (real as (u: string, ...a: unknown[]) => Promise<never>)(url, ...rest);
    });
    await back(); // the read of the chat says "me"; the new read of the list hangs
    hang = false;
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    await act(async () => late());
    await settle();
    expect(useBlockedUsersStore.getState().blocked).toEqual([]);
    expect(u.getByLabelText('Message text')).toBeTruthy();
    jest.mocked(api.get).mockImplementation(real);
  });

  it('A10: Back while the Unblock is still under way: the chat does not go on saying that I blocked them', async () => {
    mockServer.mine.add('client-1 coach-9');
    const u = await open();
    await throughDoor(u);
    const real = jest.mocked(api.delete).getMockImplementation()!;
    let yes: () => void = () => undefined;
    jest.mocked(api.delete).mockImplementationOnce(async (url: string) => { await new Promise<void>((r) => { yes = r; }); return (real as (u: string) => Promise<never>)(url); });
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    await act(async () => yes());
    await settle();
    expect(u.queryByLabelText('You blocked them. Unblock in Settings')).toBeNull();
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('A11: Back while the Block is still under way: the client stays in the chat, which closes', async () => {
    const u = await open();
    await throughDoor(u);
    const real = jest.mocked(api.post).getMockImplementation()!;
    let yes: () => void = () => undefined;
    jest.mocked(api.post).mockImplementationOnce(async (url: string) => { await new Promise<void>((r) => { yes = r; }); return (real as (u: string) => Promise<never>)(url); });
    await andYes(u, 'Block user', 'Block');
    await back();
    expect(nav.getCurrentRoute()?.name).toBe('Messages');
    await act(async () => yes());
    await settle();
    expect(nav.getCurrentRoute()?.name).toBe('Messages');
    expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
  });

  it('A7: the spoken top, off and on', async () => {
    hold();
    const u = await open();
    const off = u.getByLabelText('Your Coach');
    expect([off.props.accessibilityRole, off.props.accessibilityState?.disabled]).toEqual([undefined, true]);
    await act(async () => release());
    await settle();
    const on = u.getByLabelText('View Sam Carter contact details');
    expect([on.props.accessibilityRole, on.props.accessibilityState?.disabled]).toEqual(['button', false]);
  });

  it('A8: an older chat of a client with no saved coach id on this phone: name and Block are there', async () => {
    await savedAs('client-1', null);
    const u = await open();
    await throughDoor(u);
    expect(u.getByText('Block Sam')).toBeTruthy();
  });

  describe('A9: 61 letters at 320 wide', () => {
    beforeAll(buildPhoneLayout, 120_000);
    afterAll(removePhoneLayout);
    const LONG = 'Maximiliana Alexandrovna Konstantinopolska van der Westhuizen';
    it.each([1, 2])('the closed line and, in the store look, the first card stay inside the page at %d times the text', async (size) => {
      mockServer.coach['client-1'] = { id: 'coach-9', name: LONG };
      mockServer.theirs.add('client-1 coach-9');
      let u = await open();
      const inside = (part: { parent: unknown }, words: unknown) => {
        const twin = new Map<unknown, Part>();
        const plain = (p: Part): Part => {
          const { textTransform: _t, ...style } = (StyleSheet.flatten(p.props.style as never) ?? {}) as Record<string, unknown>;
          const copy = { type: p.type, props: { ...p.props, style }, children: p.children.map((c) => (typeof c === 'string' ? c : plain(c as Part))) };
          twin.set(p, copy);
          return copy;
        };
        const frames = phoneLayout(plain(part as unknown as Part), size, undefined, { width: 320, height: -1 });
        const f = frames.get(twin.get(words)) as Frame;
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x + f.width).toBeLessThanOrEqual(320.5);
        return f;
      };
      const line = u.getByTestId('messages-closed');
      const f = inside(line as never, u.getByText(`${LONG} has blocked you`));
      expect(f.height).toBeGreaterThan(20); // more than one line, not cut
      if (!styleB) return;
      mockServer.theirs.clear();
      mockServer.messages = [];
      u = await restart(u);
      inside(u.getByTestId('c3b-first') as never, u.getByText(`Say hello to ${LONG}`));
    });
  });
});
