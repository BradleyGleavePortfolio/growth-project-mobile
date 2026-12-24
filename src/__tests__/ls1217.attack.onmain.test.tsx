/**
 * LS lens, round 1 of growth-project-mobile#1217: attack cases on the stand-in server of blockMyCoach.test.tsx (never merge).
 * BLOCK-MY-COACH-M: a client reaches the page with Block by a tap on the coach's name in the chat, and Unblock the same
 * way. The real chat, contact page, block list, saved user and stack navigation. The server below answers what
 * growth-project-backend sends; each answer names the file it was taken from (server main 6ada78c1).
 */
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
  /** Set: the answer is made now and lands when this does: the read of the messages, Home's own, the block list. */
  listLate: null as null | Promise<void>,
  homeLate: null as null | Promise<void>,
  blocksLate: null as null | Promise<void>,
  /** How often each was asked. */
  listReads: 0,
  blockReads: 0,
};
/** Set: every answer is made now and lands, or is lost, when the case says so. */
const mockAsk = { of: null as null | ((kind: 'chat' | 'home' | 'list', answer: object) => Promise<object>), lists: false, refused: (): void => undefined };
/** The signal of a new message, which reads the chat again. */
const mockPing = { cb: () => undefined as unknown };
const mockFlags = { messaging_core_v2: true, coachless_home: true };
const mockLost = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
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
    mockServer.blockReads += 1;
    const late = mockServer.blocksLate;
    const answer = { data: [...mockServer.mine].filter((row) => row.startsWith(`${mockServer.me} `)).map((row) => ({ blockedId: row.split(' ')[1], displayName: 'Sam Carter', blockedAt: '2026-11-02T10:00:00.000Z' })) };
    if (mockAsk.of && mockAsk.lists) return mockAsk.of('list', answer);
    await late;
    return answer;
  }
  // src/messaging/messaging-inbox.service.ts, inboxForClient: no row without a coach, and none in a block either way
  if (url === '/messages/inbox') {
    if (mockServer.inboxFails) throw mockRefusal(500, {});
    const row = coach && !mockServer.mine.has(mockPair()) && !mockServer.theirs.has(mockPair())
      ? [{ thread_id: 't', kind: 'coach_client', coach_id: coach.id, client_id: mockServer.me, last_message: null, counterpart: { user_id: coach.id, display_name: coach.name }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, closed: false, last_activity_at: '2026-11-01T10:00:00.000Z' }]
      : [];
    return { data: { items: row, next_cursor: null, total_unread: 0 } };
  }
  // src/messaging/client-messaging.controller.ts, listThread, as Home's gate asks it (useCoachChatClosed)
  if (url === '/messages?limit=1') {
    if (mockAsk.of) return mockAsk.of('home', mockThread());
    const late = mockServer.homeLate;
    const answer = mockThread();
    await late;
    return answer;
  }
  return { data: { items: [] } };
};
// src/messaging/client-messaging.controller.ts, listThread: 409 with no coach; in a block `[]` and x-conversation-closed (block-pair.ts)
const mockThread = () => {
  const coach = mockServer.coach[mockServer.me];
  if (!coach) throw mockRefusal(409, { error: 'NO_COACH_ASSIGNED' });
  const side = mockServer.mine.has(mockPair()) ? 'blocked_by_you' : mockServer.theirs.has(mockPair()) ? 'blocked_by_them' : null;
  return { data: side ? [] : mockServer.messages, headers: side ? { 'x-conversation-closed': side } : {} };
};
const mockList = async () => {
  mockServer.listReads += 1;
  await mockServer.listHeld;
  if (mockServer.listFails) throw mockLost();
  if (mockAsk.of) return mockAsk.of('chat', mockThread());
  const late = mockServer.listLate;
  const answer = mockThread();
  await late;
  return answer;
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
      if (mockServer.mine.has(mockPair()) || mockServer.theirs.has(mockPair())) { mockAsk.refused(); throw mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' }); }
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
  messagesApi: { list: () => mockList(), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: (body: string) => require('../services/api').default.post('/messages', { body }), markRead: async () => ({ data: {} }) },
  // src/profile/profile.service.ts, getProfile: the health profile's own row, with no coach in it
  profileApi: { get: jest.fn(async () => ({ data: { user_id: mockServer.me, height_cm: 170, sex: 'female', avatar_url: null, dietary_restrictions: [] } })) },
}));
jest.mock('../services/realtime', () => ({ ...jest.requireActual('../services/realtime'), subscribeToMessages: (_id: string, cb: () => unknown) => { mockPing.cb = cb; return () => undefined; } }));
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

jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreen_lsmain'));
jest.mock('../components/messaging/ConversationClosed', () => jest.requireActual('../components/messaging/ConversationClosed_lsmain'));
jest.mock('../components/messaging/closedRefusal', () => jest.requireActual('../components/messaging/closedRefusal_lsmain'));
jest.mock('../hooks/useCoachChatClosed', () => jest.requireActual('../hooks/useCoachChatClosed_lsmain'));
jest.mock('../screens/messaging/ContactView', () => jest.requireActual('../screens/messaging/ContactView_lsmain'));
import api, { profileApi } from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import ContactView from '../screens/messaging/ContactView';
import { featureFlags } from '../config/featureFlags';
import { useCoachChatClosed } from '../hooks/useCoachChatClosed';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { messagesModerationApi } from '../api/messagesApi';
import { clearUserCache, patchUserCache, setUserCache } from '../lib/userCache';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../testSupport/phoneLayout';

const NetInfo = jest.requireMock('@react-native-community/netinfo');
const Stack = createNativeStackNavigator();
/** What Home, the Messages list, You, Train and Community ask before they offer the coach's chat. */
const HomePage = () => {
  const { closed, known } = useCoachChatClosed('coach-9');
  return <Text testID="home">{!known ? 'not known yet' : closed ? 'no door' : 'Message Sam'}</Text>;
};
const nav = createNavigationContainerRef<{ Home: undefined; Messages: undefined; ContactView: object }>();
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const row = (id: string, body: string) => ({ id, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body, created_at: OPEN_AT });
const savedAs = (id: string, coach: string | null) => setUserCache({ id, email: `${id}@example.org`, role: 'student', ...(coach ? { coach_id: coach } : {}) });
const open = async () => {
  const u = await render(
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={HomePage} />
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
/** The next answers of one read are made when they are asked for and land when the function it gives is called. */
const late = (which: 'listLate' | 'homeLate' | 'blocksLate') => {
  let land: () => void = () => undefined;
  mockServer[which] = new Promise((r) => { land = r; });
  return { now: () => { mockServer[which] = null; }, land: async () => { await act(async () => land()); await settle(); } };
};
/** Another page over the chat, which stays open under it. */
const away = async () => { await act(async () => { nav.navigate('ContactView', { contactId: 'x', displayName: 'X' }); }); await settle(); };
const awayAndBack = async () => { await away(); await back(); };
const openAgain = async () => { await back(); expect(nav.getCurrentRoute()?.name).toBe('Home'); await act(async () => { nav.navigate('Messages'); }); await settle(); };
const send = async (u: View, text: string) => {
  await fireEvent.changeText(u.getByLabelText('Message text'), text);
  await fireEvent.press(u.getByLabelText('Send message'));
  await settle();
};
const home = (u: View) => u.getByTestId('home', { includeHiddenElements: true }).props.children;
/** Home asks again, as it does every 30 seconds. */
const homeAsks = async () => { await act(async () => { await queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); }); await settle(); };
const signal = async (on: boolean) => { await act(async () => { NetInfo.__setState({ isConnected: on, isInternetReachable: on }); }); await settle(); };
const isOpen = (u: View) => { expect(u.queryByTestId('messages-closed')).toBeNull(); expect(u.getByLabelText('Message text')).toBeTruthy(); };
const isClosed = (u: View, line: string) => { expect(u.getByLabelText(line)).toBeTruthy(); expect(u.queryByLabelText('Message text')).toBeNull(); };
const MINE = 'You blocked them. Unblock in Settings';
const THEIRS = 'Sam Carter has blocked you';
/** The next press on Block or Unblock reaches the server when the function it gives is called. */
const slow = (method: 'post' | 'delete') => {
  let go: () => void = () => undefined;
  const real = jest.mocked(api[method]).getMockImplementation() as unknown as (url: string) => Promise<never>;
  jest.mocked(api[method]).mockImplementationOnce(async (url: string) => { await new Promise<void>((r) => { go = r; }); return real(url); });
  return async () => { await act(async () => go()); await settle(); };
};

beforeEach(async () => {
  Object.assign(mockAsk, { of: null, lists: false, refused: () => undefined });
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  releaseOutbox();
  queryClient.clear();
  await AsyncStorage.clear();
  Object.assign(mockServer, { me: 'client-1', coach: { 'client-1': { ...COACH } }, mine: new Set(), theirs: new Set(), messages: [row('m1', 'See you Friday')], coachReads: 0, held: null, listHeld: null, coachFails: false,
    inboxFails: false, listFails: false, listLate: null, homeLate: null, blocksLate: null, listReads: 0, blockReads: 0 });
  mockFlags.messaging_core_v2 = true;
  NetInfo.__reset();
  await savedAs('client-1', 'coach-9');
});
afterEach(async () => {
  release();
  await signOut();
  jest.restoreAllMocks();
});

const TEXT = /Message: See you Friday/;
const noBox = (u: View) => expect(u.queryByLabelText('Message text')).toBeNull();
const theyBlock = () => { mockServer.theirs.add('client-1 coach-9'); };

describe.each([['store look', true], ['older look', false]])('LS 1217: %s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });

  it('T1 the saved coach goes to another and back while the read of the other one fails: the name comes again', async () => {
    const u = await open();
    expect(door(u)).toBeTruthy();
    mockServer.coachFails = true;
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await settle();
    expect(door(u)).toBeNull();
    mockServer.coachFails = false;
    await act(async () => { await patchUserCache({ coach_id: 'coach-9' }); });
    await settle();
    await awayAndBack();
    expect(door(u)).toBeTruthy();
  });

  it.each([['the chat is read again', false], ['that read of the chat fails', true]])('T2 the block list asked for when the chat opened lands after a Block made here (%s): the chat stays closed', async (_how, fails) => {
    if (!styleB) return; // the older look has no name at the top until that list is there
    const list = late('blocksLate');
    const u = await open();
    list.now();
    await throughDoor(u);
    mockServer.listFails = fails;
    await andYes(u, 'Block user', 'Block');
    expect(nav.getCurrentRoute()?.name).toBe('Messages');
    noBox(u);
    await list.land();
    noBox(u);
    await back();
    expect(home(u)).toBe('no door');
  });

  it.each([['fail', true], ['hang', false]])('T3 a send was refused, then I block and lift my own block while the reads of the chat %s: the coach still blocks, no box', async (_how, fails) => {
    const u = await open();
    theyBlock();
    if (fails) mockServer.listFails = true;
    else mockServer.listHeld = new Promise(() => undefined);
    await send(u, 'Are you there');
    isClosed(u, THEIRS);
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    isClosed(u, MINE);
    await throughDoor(u);
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    noBox(u);
  });

  it.each([['control: no older answer', false], ['an older answer "open" lands last', true]])('T4 no message text while the coach blocks, nor after a restart without a signal (%s)', async (_how, older) => {
    let u = await open();
    const old = late('listLate');
    if (older) await awayAndBack();
    old.now();
    theyBlock();
    await awayAndBack();
    isClosed(u, THEIRS);
    await old.land();
    isClosed(u, THEIRS);
    expect(u.queryByLabelText(TEXT)).toBeNull();
    Object.assign(mockServer, { listFails: true, inboxFails: true });
    u = await restart(u);
    noBox(u);
    expect(u.queryByLabelText(TEXT)).toBeNull();
  });

  it('T5 a send of one person is refused after another signed in on this phone: the chat of the second stays open', async () => {
    const u = await open();
    let no: () => void = () => undefined;
    jest.mocked(api.post).mockImplementationOnce(async () => { await new Promise<void>((r) => { no = r; }); throw mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' }); });
    await send(u, 'Are you there');
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    isOpen(u);
    await act(async () => no());
    await settle();
    isOpen(u);
    expect(home(u)).toBe('Message Sam');
  });

  it('T6 a send is refused before the name of the coach is known: Home offers no chat', async () => {
    hold();
    const u = await open();
    theyBlock();
    await send(u, 'Are you there');
    noBox(u);
    await back();
    expect(home(u)).toBe('no door');
  });

  it('T7 the signal is lost for a moment while the first read of the coach is out, and that read still lands: the name is there', async () => {
    hold();
    const u = await open();
    const first = release;
    mockServer.held = null;
    mockServer.coachFails = true;
    await signal(false);
    mockServer.coachFails = false;
    await act(async () => first());
    await settle();
    expect(door(u)).toBeTruthy();
  });

  it('T8 Home heard "closed" itself, the coach lifts the block, the chat hears it: Home offers the chat at once', async () => {
    const u = await open();
    theyBlock();
    await homeAsks();
    await awayAndBack();
    isClosed(u, THEIRS);
    mockServer.theirs.clear();
    await awayAndBack();
    isOpen(u);
    await back();
    expect(home(u)).toBe('Message Sam');
  });

  it('T9 I blocked the old coach, a new one comes while the chat is open: it opens, Block names the new one, the old one stays blocked', async () => {
    const u = await open();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    isClosed(u, MINE);
    mockServer.coach['client-1'] = { ...OTHER };
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await settle();
    isOpen(u);
    await throughDoor(u, 'Alex Rivera');
    expect(u.getByText('Block Alex')).toBeTruthy();
    expect(useBlockedUsersStore.getState().isBlocked('coach-9')).toBe(true);
    expect(useBlockedUsersStore.getState().isBlocked('coach-4')).toBe(false);
  });

  it('T10 a send is refused and the coach lifts the block before the chat is read again: open, one read more, and the text goes once', async () => {
    const u = await open();
    theyBlock();
    const real = jest.mocked(api.post).getMockImplementation()!;
    jest.mocked(api.post).mockImplementationOnce(async (...a: Parameters<typeof api.post>) => { try { return await real(...a); } finally { mockServer.theirs.clear(); } });
    const reads = mockServer.listReads;
    await send(u, 'Are you there');
    isOpen(u);
    expect(mockServer.listReads - reads).toBe(1);
    if (styleB) await fireEvent.press(u.getByLabelText(/Tap to send again/));
    else { expect(u.getByLabelText('Message text').props.value).toBe('Are you there'); await fireEvent.press(u.getByLabelText('Send message')); }
    await settle();
    expect(mockServer.messages.map((m) => m.body)).toEqual(['See you Friday', 'Are you there']);
    isOpen(u);
  });

  it('T11 a coach without a name blocks and lifts the block: the plain line, then open', async () => {
    mockServer.coach['client-1'] = { id: 'coach-9', name: 'coach.sam@example.org' };
    const u = await open();
    theyBlock();
    await send(u, 'Are you there');
    isClosed(u, 'This conversation is closed');
    expect(u.queryByText(/example\.org/)).toBeNull();
    mockServer.theirs.clear();
    await awayAndBack();
    isOpen(u);
  });

  it('T12 Block of the server went through but its answer was lost: "Could not block", and back on the chat it is closed and offers Unblock', async () => {
    const u = await open();
    await throughDoor(u);
    const real = jest.mocked(api.post).getMockImplementation()!;
    jest.mocked(api.post).mockImplementationOnce(async (...a: Parameters<typeof api.post>) => { await real(...a); throw mockLost(); });
    await andYes(u, 'Block user', 'Block');
    expect(jest.mocked(Alert.alert).mock.calls.pop()![0]).toBe('Could not block');
    await back();
    isClosed(u, MINE);
    await throughDoor(u);
    expect(u.getByText('Unblock Sam')).toBeTruthy();
  });
});
