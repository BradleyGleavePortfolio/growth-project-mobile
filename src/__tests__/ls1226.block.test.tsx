/**
 * LS lens, round 1 of growth-project-mobile#1226. The phone and the server of blockMyCoach.test.tsx; the cases are new.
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
  homeFails: false,
  /** Set: the answer is made now and lands when this does: the read of the messages, Home's own, the block list. */
  listLate: null as null | Promise<void>,
  homeLate: null as null | Promise<void>,
  blocksLate: null as null | Promise<void>,
  /** How often each was asked. */
  listReads: 0,
  blockReads: 0,
};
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
    if (mockServer.homeFails) throw mockLost();
    const late = mockServer.homeLate;
    const at = ++mockTold.asked;
    const answer = mockThread();
    await late;
    if (!('x-conversation-closed' in answer.headers)) mockTold.openAfter = Math.max(mockTold.openAfter, at);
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
/** What the phone may know: every read of the chat by the order it was asked for, and what ended what was known. */
const mockTold = { asked: 0, floor: 0, refusal: 0, newest: 0, open: false, openAfter: 0 };
const mockLanded = (at: number, answer: { headers: object }) => {
  const isOpen = !('x-conversation-closed' in answer.headers);
  if (at > mockTold.newest) Object.assign(mockTold, { newest: at, open: isOpen });
  if (isOpen) mockTold.openAfter = Math.max(mockTold.openAfter, at);
};
const mockList = async () => {
  mockServer.listReads += 1;
  const at = ++mockTold.asked;
  await mockServer.listHeld;
  if (mockServer.listFails) throw mockLost();
  const late = mockServer.listLate;
  const answer = mockThread();
  await late;
  mockLanded(at, answer);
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
      if (mockServer.mine.has(mockPair()) || mockServer.theirs.has(mockPair())) { throw mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' }); }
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

/** Stands only with the box: counts each draw of an open chat, also one that is gone again before a test can look. */
const mockBoxDrawn = { n: 0, seen: (() => undefined) as () => void };
jest.mock('../components/messaging/ReplyComposer', () => {
  const real = jest.requireActual('../components/messaging/ReplyComposer');
  return { ...real, __esModule: true, default: (props: object) => { mockBoxDrawn.n += 1; mockBoxDrawn.seen(); return require('react').createElement(real.ReplyComposer, props); } };
});

import api, { profileApi } from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import ContactView from '../screens/messaging/ContactView';
import { featureFlags } from '../config/featureFlags';
import { useCoachChatClosed } from '../hooks/useCoachChatClosed';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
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
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  releaseOutbox();
  queryClient.clear();
  await AsyncStorage.clear();
  Object.assign(mockServer, { me: 'client-1', coach: { 'client-1': { ...COACH } }, mine: new Set(), theirs: new Set(), messages: [row('m1', 'See you Friday')], coachReads: 0, held: null, listHeld: null, coachFails: false,
    inboxFails: false, listFails: false, homeFails: false, listLate: null, homeLate: null, blocksLate: null, listReads: 0, blockReads: 0 });
  mockFlags.messaging_core_v2 = true;
  NetInfo.__reset();
  await savedAs('client-1', 'coach-9');
});
afterEach(async () => {
  release();
  await signOut();
  jest.restoreAllMocks();
});


import { messagesModerationApi } from '../api/messagesApi';
import { closedRefusals } from '../components/messaging/closedRefusal';
const PAIR = 'client-1 coach-9';
const has = () => useBlockedUsersStore.getState().blocked.some((b) => b.id === 'coach-9');
const rnd = (seed: number) => { let a = seed * 7919 + 17; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; };

describe.each([['the look of the store build', true], ['the older look', false]])('LS 1226, any order of blocks, lost reads and late answers: %s', (_look, styleB) => {
  beforeEach(() => {
    jest.replaceProperty(featureFlags, 'c3StyleB', styleB);
    Object.assign(mockTold, { asked: 0, floor: 0, refusal: 0, newest: 0, open: false, openAfter: 0 });
  });
  it.each(Array.from({ length: 30 }, (_, i) => [i + 1]))('order %i: the box and the door never stand while a block that this phone knows of stands, nor by an answer from before; at the end both are back', async (seed) => {
    const next = rnd(seed);
    const wrong: string[] = [];
    const steps: string[] = [];
    const u = await open();
    let was = has();
    const off = useBlockedUsersStore.subscribe(() => { const now = has(); if (was && !now) mockTold.floor = Math.max(mockTold.floor, mockTold.asked); was = now; });
    let refused = false; // from the moment the phone has heard the refusal
    const offRefused = closedRefusals.subscribe(() => { const now = closedRefusals.has('coach-9'); if (now && !refused) mockTold.floor = mockTold.refusal = mockTold.asked; refused = now; });
    const may = () => !has() && mockTold.open && mockTold.newest > mockTold.floor;
    mockBoxDrawn.seen = () => { if (!may()) wrong.push(`a box is drawn after ${steps.join(', ')}: ${JSON.stringify({ ...mockTold, has: has() })}`); };
    const waiting: Array<{ land: () => Promise<void> }> = [];
    const lateRead = async (which: 'listLate' | 'homeLate' | 'blocksLate', ask: () => Promise<void>) => { const l = late(which); await ask(); l.now(); waiting.push(l); };
    const homeAsksNow = async () => { await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); }); await settle(); };
    const does: Array<[string, () => Promise<unknown>]> = [
      ['my block', () => act(async () => { await messagesModerationApi.block('coach-9', { displayName: 'Sam Carter', role: 'coach' } as never).catch(() => undefined); })],
      ['my unblock', () => act(async () => { await messagesModerationApi.unblock('coach-9').catch(() => undefined); })],
      ['my unblock', () => act(async () => { await messagesModerationApi.unblock('coach-9').catch(() => undefined); })],
      ['their block', async () => { mockServer.theirs.add(PAIR); }],
      ['their unblock', async () => { mockServer.theirs.clear(); }],
      ['a block of mine on another phone', async () => { mockServer.mine.add(PAIR); }],
      ['an unblock of mine on another phone', async () => { mockServer.mine.clear(); }],
      ['reads lost', async () => { Object.assign(mockServer, { listFails: true, homeFails: true }); }],
      ['reads back', async () => { Object.assign(mockServer, { listFails: false, homeFails: false }); }],
      ['the chat reads', awayAndBack],
      ['the chat reads', awayAndBack],
      ['Home reads', homeAsks],
      ['the chat reads, late', () => lateRead('listLate', awayAndBack)],
      ['Home reads, late', () => lateRead('homeLate', homeAsksNow)],
      ['the block list is late', () => lateRead('blocksLate', homeAsksNow)],
      ['a late answer lands', async () => { await waiting.splice(Math.floor(next() * waiting.length), 1)[0]?.land(); }],
      ['a late answer lands', async () => { await waiting.splice(Math.floor(next() * waiting.length), 1)[0]?.land(); }],
      ['a send', async () => { if (u.queryByLabelText('Message text')) await send(u, 'Hi'); }],
      ['a send', async () => { if (u.queryByLabelText('Message text')) await send(u, 'Hi'); }],
      ['a send', async () => { if (u.queryByLabelText('Message text')) await send(u, 'Hi'); }],
    ];
    for (let i = 0; i < 16; i += 1) {
      const [name, go] = does[Math.floor(next() * does.length)];
      steps.push(name);
      await go();
      await settle();
      const door1 = home(u);
      if (u.queryByLabelText('Message text') && !may()) wrong.push(`the box stands after ${steps.join(', ')}`);
      if (door1 === 'Message Sam' && has()) wrong.push(`Home has the door over my own block after ${steps.join(', ')}`);
      if (door1 === 'Message Sam' && mockTold.refusal && mockTold.openAfter <= mockTold.refusal) wrong.push(`Home has the door after a refused send and no answer since: ${steps.join(', ')}`);
    }
    while (waiting.length) await waiting.pop()!.land();
    mockServer.theirs.clear();
    Object.assign(mockServer, { listFails: false, homeFails: false });
    await act(async () => { await messagesModerationApi.unblock('coach-9'); });
    await homeAsks(); await awayAndBack(); await homeAsks(); await awayAndBack();
    if (!u.queryByLabelText('Message text')) wrong.push(`no box at the end of ${steps.join(', ')}`);
    if (home(u) !== 'Message Sam') wrong.push(`Home: ${home(u)} at the end of ${steps.join(', ')}`);
    mockBoxDrawn.seen = () => undefined;
    off(); offRefused();
    expect(wrong.slice(0, 3)).toEqual([]);
  }, 60000);

  it('both blocks lifted on other phones while only Home is open: Home and the chat are back by themselves; a block list that is lost once is asked for again', async () => {
    const u = await open();
    await throughDoor(u); await andYes(u, 'Block user', 'Block');
    mockServer.theirs.add(PAIR);
    await back();
    await homeAsks();
    mockServer.theirs.clear(); mockServer.mine.clear();
    const real = jest.mocked(api.get).getMockImplementation() as unknown as (url: string) => Promise<never>;
    let lostOnce = 0;
    jest.mocked(api.get).mockImplementation((async (url: string) => { if (url === '/users/blocks' && !lostOnce++) throw mockLost(); return real(url); }) as never);
    await homeAsks();
    expect(home(u)).toBe('no door');
    await homeAsks();
    expect(home(u)).toBe('Message Sam');
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    isOpen(u);
    jest.mocked(api.get).mockImplementation(real as never);
  });

  it('two people on one phone with the same coach: the end of the first one\'s block and a late "open" for the first one lift nothing for the second, whose own block stands', async () => {
    const u = await open();
    const chat = late('listLate');
    await awayAndBack();
    chat.now();
    const door = late('homeLate');
    await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); });
    await settle();
    door.now();
    await throughDoor(u); await andYes(u, 'Block user', 'Block');
    const lift = slow('delete');
    await throughDoor(u); await andYes(u, 'Unblock user', 'Unblock');
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    mockServer.mine.add('client-2 coach-9');
    await signIn('client-2', 'coach-9');
    await settle();
    mockServer.me = 'client-1'; await lift(); mockServer.me = 'client-2';
    await chat.land(); await door.land();
    await settle();
    expect(has()).toBe(true);
    expect(home(u)).toBe('no door');
    expect(u.queryByLabelText('Message text')).toBeNull();
  });
});
