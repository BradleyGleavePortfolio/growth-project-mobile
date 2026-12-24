/**
 * LO lens, round 1 of #1217: attack cases, on the stand-in server of blockMyCoach.test.tsx.
 * BLOCK-MY-COACH-M: a client reaches the page with Block by a tap on the coach's name in the chat, and Unblock the same
 * way. The real chat, contact page, block list, saved user and stack navigation. The server below answers what
 * growth-project-backend sends; each answer names the file it was taken from (server main 6ada78c1).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Text } from 'react-native';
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
  /** The payment lock: src/checkout/dunning-v2/dunning-lockout.guard.ts lets GET and POST /messages through, and not these. */
  locked: false,
};
const mockFlags = { messaging_core_v2: true, coachless_home: true };
const mockLost = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const mockRefusal = (status: number, data: object) => Object.assign(new Error('request failed'), { isAxiosError: true, response: { status, data } });
const mockLock = () => mockRefusal(403, { code: 'LOCKED_DUNNING', message: 'Your account is locked pending a billing matter. Update your payment to restore access.' });
const mockPair = () => `${mockServer.me} ${mockServer.coach[mockServer.me]?.id}`;
const mockGet = async (url: string) => {
  const coach = mockServer.coach[mockServer.me];
  if (mockServer.locked && !url.startsWith('/messages?')) { if (url === '/users/blocks') mockServer.blockReads += 1; if (url.endsWith('/me/coach')) mockServer.coachReads += 1; throw mockLock(); }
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
      if (other && mockServer.locked) throw mockLock();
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
      if (mockServer.locked) throw mockLock();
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

/** Drawn only with the box: counts each draw of an open chat, also one that is gone again before a test can look. */
const mockBoxDrawn = { n: 0 };
jest.mock('../components/messaging/ReplyComposer', () => ({ __esModule: true, default: () => { mockBoxDrawn.n += 1; return null; } }));

import api from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import ContactView from '../screens/messaging/ContactView';
import { featureFlags } from '../config/featureFlags';
import { useCoachChatClosed } from '../hooks/useCoachChatClosed';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { clearUserCache, patchUserCache, setUserCache } from '../lib/userCache';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';

const NetInfo = jest.requireMock('@react-native-community/netinfo');
const Stack = createNativeStackNavigator();
/** What Home, the Messages list, You, Train and Community ask before they offer the coach's chat. */
const homeDrawn: string[] = [];
const HomePage = () => {
  const { closed, known } = useCoachChatClosed('coach-9');
  const word = !known ? 'not known yet' : closed ? 'no door' : 'Message Sam';
  homeDrawn.push(word);
  return <Text testID="home">{word}</Text>;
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
    inboxFails: false, listFails: false, listLate: null, homeLate: null, blocksLate: null, listReads: 0, blockReads: 0, locked: false });
  mockFlags.messaging_core_v2 = true;
  NetInfo.__reset();
  await savedAs('client-1', 'coach-9');
});
afterEach(async () => {
  release();
  await signOut();
  jest.restoreAllMocks();
});

/** The next send is refused now, and the refusal lands when the function it gives is called. */
const lateRefusal = () => {
  let go: () => void = () => undefined;
  jest.mocked(api.post).mockImplementationOnce(async () => {
    const err = mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' });
    await new Promise<void>((r) => { go = r; });
    throw err;
  });
  return async () => { await act(async () => go()); await settle(); };
};
const sendLate = async (u: View, text: string) => {
  await fireEvent.changeText(u.getByLabelText('Message text'), text);
  const press = u.getByLabelText('Send message').props as { onPress?: () => void; onClick?: (e: object) => void };
  await act(async () => { if (press.onPress) press.onPress(); else press.onClick?.({ stopPropagation: () => undefined }); });
  await settle();
};
const noBox = () => { homeDrawn.length = 0; mockBoxDrawn.n = 0; };
const block = async (u: View) => { await throughDoor(u); await andYes(u, 'Block user', 'Block'); isClosed(u, MINE); };

describe.each([['store look', true], ['older look', false]])('%s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); noBox(); });

  it('L1 a refusal that lands after the end of the block, with the read after it lost: the next read opens the chat and Home', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    const land = lateRefusal();
    await sendLate(u, 'Are you there');
    mockServer.theirs.clear();
    await awayAndBack();
    mockServer.listFails = true;
    await land();
    expect(u.queryByLabelText('Message text')).toBeNull();
    mockServer.listFails = false;
    await awayAndBack();
    isOpen(u);
    await back();
    await homeAsks();
    expect(home(u)).toBe('Message Sam');
  });

  it('L2 a refused send reads the chat once, not in a circle; and a lifted block reads it once more', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    let was = mockServer.listReads;
    await send(u, 'Are you there');
    await settle(); await settle(); await settle();
    expect(mockServer.listReads - was).toBe(1);
    mockServer.theirs.clear();
    await awayAndBack();
    await block(u);
    await throughDoor(u);
    was = mockServer.listReads;
    const lists = mockServer.blockReads;
    await andYes(u, 'Unblock user', 'Unblock');
    await settle(); await settle();
    expect([mockServer.listReads - was, mockServer.blockReads - lists]).toEqual([1, 0]);
  });

  it('L3 Home had heard "closed" itself; the chat hears "open": back on Home the door is there at once', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    await send(u, 'Are you there');
    await homeAsks();
    mockServer.theirs.clear();
    await awayAndBack();
    isOpen(u);
    await back();
    expect(home(u)).toBe('Message Sam');
  });

  it('L4 blocked here, lifted on another phone, and the client is on Home: Home asks the server and offers the chat', async () => {
    const u = await open();
    await block(u);
    await back();
    expect(home(u)).toBe('no door');
    mockServer.mine.clear();
    await homeAsks();
    await homeAsks();
    expect(home(u)).toBe('Message Sam');
  });

  it('L5 both have blocked: lifting mine opens nothing for one single draw, in the chat or on Home', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    await send(u, 'Are you there');
    await block(u);
    await throughDoor(u);
    noBox();
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    isClosed(u, THEIRS);
    expect(mockBoxDrawn.n).toBe(0);
    expect(homeDrawn).not.toContain('Message Sam');
  });

  it('L6 both have blocked and every read of the chat since then was lost: lifting mine does not bring the box', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    mockServer.listFails = true;
    await send(u, 'Are you there');
    expect(u.queryByLabelText('Message text')).toBeNull();
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    await throughDoor(u);
    noBox();
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    expect([mockBoxDrawn.n, u.queryByLabelText('Message text')]).toEqual([0, null]);
  });

  it('L7 the read after my Block was lost, the coach blocks too: after Unblock nothing opens before the server has answered', async () => {
    const u = await open();
    await throughDoor(u);
    mockServer.listFails = true;
    await andYes(u, 'Block user', 'Block');
    mockServer.listFails = false;
    mockServer.theirs.add('client-1 coach-9');
    await throughDoor(u);
    noBox();
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    isClosed(u, THEIRS);
    expect(mockBoxDrawn.n).toBe(0);
  });

  it('L8 the first block list of the chat hangs, a Block is made meanwhile, and the list lands without it: closed, and the page offers Unblock', async () => {
    const list = late('blocksLate');
    const u = await open();
    list.now();
    if (!door(u)) return void (await list.land()); // the older look has no name before that list
    await throughDoor(u);
    await andYes(u, 'Block user', 'Block');
    noBox();
    await list.land();
    isClosed(u, MINE);
    expect(mockBoxDrawn.n).toBe(0);
    expect(homeDrawn).not.toContain('Message Sam');
    await throughDoor(u);
    expect(u.getByText('Unblock Sam')).toBeTruthy();
  });

  it('L9 a refusal for the first person lands after another person with the same coach signed in: the second one is not told of a block', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    const land = lateRefusal();
    await sendLate(u, 'Are you there');
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    isOpen(u);
    await land();
    isOpen(u);
    expect(home(u)).toBe('Message Sam');
  });

  it.each(['the read from before lands last', 'the read from before lands first'])('L10 a read asked before the Unblock went through says "closed" late (%s): the chat is open at the end', async (which) => {
    const u = await open();
    await block(u);
    await throughDoor(u);
    const lifted = slow('delete');
    await andYes(u, 'Unblock user', 'Unblock');
    const before = late('listLate');
    await back();
    before.now();
    if (which.endsWith('last')) {
      await lifted();
      isOpen(u);
      await before.land();
    } else {
      const after = late('listLate');
      await lifted();
      after.now();
      await before.land();
      expect(u.queryByLabelText('Message text')).toBeNull();
      await after.land();
    }
    isOpen(u);
    expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
    await throughDoor(u);
    expect(u.getByText('Block Sam')).toBeTruthy();
  });

  it.each([['mine', MINE], ['theirs', THEIRS]] as const)('L11 after a restart a block that stands (%s) shows no door and no box for one single draw', async (whose, line) => {
    let u = await open();
    if (whose === 'mine') await block(u);
    else { mockServer.theirs.add('client-1 coach-9'); await send(u, 'Are you there'); }
    noBox();
    u = await restart(u);
    isClosed(u, line);
    expect(mockBoxDrawn.n).toBe(0);
    expect(homeDrawn).not.toContain('Message Sam');
    expect(u.queryByLabelText(/Message: See you Friday/)).toBeNull();
  });

  it('L12 I blocked on another phone and send from here: no moment says, or speaks, that the coach blocked me', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const u = await open();
    mockServer.mine.add('client-1 coach-9');
    const answer = late('listLate');
    await send(u, 'Are you there');
    const first = u.queryByLabelText(THEIRS) ? THEIRS : 'nothing about the coach';
    answer.now();
    await answer.land();
    isClosed(u, MINE);
    expect([first, ...said.mock.calls.map((c) => c[0])]).not.toContain(THEIRS);
  });

  it('L13 a new coach is saved while the old coach\'s block stands on the page: the new one is not said to have blocked', async () => {
    mockServer.theirs.add('client-1 coach-9');
    const u = await open();
    isClosed(u, THEIRS);
    mockServer.coach['client-1'] = { ...OTHER };
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await settle();
    expect(u.queryByLabelText('Alex Rivera has blocked you')).toBeNull();
  });

  it('L14 I blocked the old coach, a new one is saved: the chat with the new one is open, and the old block stays in the list', async () => {
    const u = await open();
    await block(u);
    mockServer.coach['client-1'] = { ...OTHER };
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await awayAndBack();
    isOpen(u);
    await throughDoor(u, 'Alex Rivera');
    expect(u.getByText('Block Alex')).toBeTruthy();
    expect(useBlockedUsersStore.getState().isBlocked('coach-9')).toBe(true);
  });

  it('L15 opened without a signal: the coach is asked for at most three times, and the way to Block works once it is back', async () => {
    Object.assign(mockServer, { coachFails: true, listFails: true });
    NetInfo.__setState({ isConnected: false, isInternetReachable: false });
    const u = await open();
    Object.assign(mockServer, { coachFails: false, listFails: false });
    await signal(true);
    expect(mockServer.coachReads).toBeLessThanOrEqual(3);
    await block(u);
  });

  it('L16 the whole way: chat, name, Block, closed chat, no door on Home, app closed and opened, name, Unblock, open, a message goes', async () => {
    let u = await open();
    await block(u);
    await back();
    expect(home(u)).toBe('no door');
    u = await restart(u);
    isClosed(u, MINE);
    await throughDoor(u);
    await andYes(u, 'Unblock user', 'Unblock');
    await back();
    isOpen(u);
    await send(u, 'I am back');
    expect(mockServer.messages.map((m) => m.body)).toContain('I am back');
    await back();
    expect(home(u)).toBe('Message Sam');
  });

  it('L17 the same as L4 on the next day: the app is closed and opened, Home alone', async () => {
    const u = await open();
    await block(u);
    mockServer.mine.clear();
    await u.unmount();
    queryClient.clear();
    useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null });
    const again = await render(<NavigationContainer ref={nav}><Stack.Navigator><Stack.Screen name="Home" component={HomePage} /></Stack.Navigator></NavigationContainer>);
    await settle();
    await homeAsks();
    expect(home(again)).toBe('Message Sam');
  });

  describe('the payment lock, while the server still refuses the name, Block, Unblock and the list', () => {
    it('L18 opened under the lock: the chat is whole, the name is off, a message goes, nothing speaks of a block', async () => {
      mockServer.locked = true;
      const u = await open();
      expect(u.getByText('Your Coach')).toBeTruthy();
      expect(door(u, 'coach')).toBeNull();
      expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
      await send(u, 'I will pay on Monday');
      expect(mockServer.messages.map((m) => m.body)).toContain('I will pay on Monday');
      expect(u.queryByTestId('messages-closed')).toBeNull();
      mockServer.locked = false;
      await awayAndBack();
      await block(u);
    });

    it('L19 the name was read before the lock came: Block says it did not happen, the chat and Home stay as they were; after the lock it works', async () => {
      const u = await open();
      mockServer.locked = true;
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      const [title, words] = jest.mocked(Alert.alert).mock.calls.pop()!;
      expect([title, words]).toEqual(['Could not block', 'Something went wrong. Please try again in a moment.']);
      expect([nav.getCurrentRoute()?.name, useBlockedUsersStore.getState().blocked.length]).toEqual(['ContactView', 0]);
      await back();
      isOpen(u);
      mockServer.locked = false;
      await block(u);
    });

    it('L20 the coach is blocked already and the lock comes: the chat stays closed with my line, after a restart too, and Unblock refused changes nothing', async () => {
      let u = await open();
      await block(u);
      mockServer.locked = true;
      await throughDoor(u);
      await andYes(u, 'Unblock user', 'Unblock');
      expect(jest.mocked(Alert.alert).mock.calls.pop()![0]).toBe('Could not unblock');
      await back();
      isClosed(u, MINE);
      noBox();
      u = await restart(u);
      isClosed(u, MINE);
      expect(mockBoxDrawn.n).toBe(0);
      expect(homeDrawn).not.toContain('Message Sam');
      const lists = mockServer.blockReads;
      await awayAndBack();
      await awayAndBack();
      expect(mockServer.blockReads - lists).toBeLessThanOrEqual(2);
    });
  });
});
