/**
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
/** One clock for all that the phone asked, heard and did: what may stand is worked out from it, not from the app's own state. */
const mockLog = { at: 0, chat: [] as { at: number; open: boolean }[], home: [] as { at: number; open: boolean }[], refusedAt: 0, changedAt: 0, wrong: [] as string[], step: '', start: 0, homeAsked: 0, opens: [] as number[] };
const mockMay = (heard: { at: number; open: boolean }[], since: number) => {
  const newest = heard.reduce((a, b) => (b.at > a.at ? b : a), { at: 0, open: false });
  return newest.open && newest.at > since;
};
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
    if (mockServer.homeFails) { mockLog.homeAsked = ++mockLog.at; throw mockLost(); }
    const late = mockServer.homeLate;
    const [at, start] = [++mockLog.at, mockLog.start];
    mockLog.homeAsked = at; // a newer ask takes the place of this one, as the app's query client does
    const answer = mockThread();
    await late;
    const isOpenNow = !Object.keys(answer.headers).length;
    if (start === mockLog.start && mockLog.homeAsked === at) mockLog.home.push({ at, open: isOpenNow });
    if (start === mockLog.start && isOpenNow) mockLog.opens.push(at);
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
  const [at, start] = [++mockLog.at, mockLog.start];
  const answer = mockThread();
  await late;
  if (start === mockLog.start) mockLog.chat.push({ at, open: !Object.keys(answer.headers).length });
  return answer;
};
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn((url: string) => mockGet(url)),
    // src/messages-safety/messages-safety.service.ts, blockUser and unblockUser; the chat's own POST /messages
    post: jest.fn(async (url: string, body?: { body?: string; client_message_id?: string }) => {
      const other = /^\/users\/([^/]+)\/block$/.exec(url)?.[1];
      if (other) { mockLog.changedAt = ++mockLog.at; mockServer.mine.add(`${mockServer.me} ${other}`); return { data: { blockId: 'b1', blockedUserId: other } }; }
      if (url !== '/messages') return { data: {} };
      // src/messaging/messaging.service.ts, sendAsClient: a block either way
      if (mockServer.mine.has(mockPair()) || mockServer.theirs.has(mockPair())) { const at = ++mockLog.at; setTimeout(() => { mockLog.refusedAt = Math.max(at, mockLog.refusedAt); }, 25); throw mockRefusal(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' }); }
      const row = { id: `srv-${mockServer.messages.length}`, coach_id: 'coach-9', client_id: mockServer.me, sender_id: mockServer.me, body: body?.body, client_message_id: body?.client_message_id, created_at: new Date().toISOString() };
      mockServer.messages = [...mockServer.messages, row];
      return { data: row };
    }),
    delete: jest.fn(async (url: string) => {
      const other = /^\/users\/([^/]+)\/block$/.exec(url)?.[1];
      mockLog.changedAt = ++mockLog.at;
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
const mockBoxDrawn = { n: 0 };
jest.mock('../components/messaging/ReplyComposer', () => {
  const real = jest.requireActual('../components/messaging/ReplyComposer');
  return { ...real, __esModule: true, default: (props: object) => { mockBoxDrawn.n += 1;
    if (!mockMay(mockLog.chat, Math.max(mockLog.refusedAt, mockLog.changedAt))) mockLog.wrong.push(`a box at: ${mockLog.step}`); return require('react').createElement(real.ReplyComposer, props); } };
});

import api, { profileApi } from '../services/api';
import MessagesScreen from '../screens/client/MessagesScreen';
import ContactView from '../screens/messaging/ContactView';
import { messagesModerationApi } from '../api/messagesApi';
import { featureFlags } from '../config/featureFlags';
import { useCoachChatClosed } from '../hooks/useCoachChatClosed';
import { queryClient } from '../services/queryClient';
import { closedRefusals } from '../components/messaging/closedRefusal';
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

jest.setTimeout(60000);
const again = () => { Object.assign(mockLog, { at: 0, chat: [], home: [], refusedAt: 0, changedAt: 0, wrong: [], step: '', start: 0, homeAsked: 0, opens: [] }); };
const pairIs = 'client-1 coach-9';
/** A fixed run of numbers for each seed. */
const dice = (seed: number) => { let s = seed * 7919 + 17; return (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); }; };

describe.each([['the look of the store build', true], ['the older look', false]])('LO 1226, part A: %s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); again(); });

  it.each([6, 8, 12, 13, ...Array.from({ length: 24 }, (_, i) => i + 25)])('order %i: a box stands only by an answer "open" asked for after the last refusal and the last tap on Block or Unblock; when all is said, chat, Home and the list agree with the server', async (seed) => {
    const roll = dice(seed);
    let u = await open();
    const waiting: { land: () => Promise<void> }[] = [];
    const did: string[] = [];
    const lost = (on: boolean) => { Object.assign(mockServer, { listFails: on, homeFails: on }); };
    const look = () => {
      const local = useBlockedUsersStore.getState().blocked.some((b) => b.id === 'coach-9');
      const may = mockMay(mockLog.chat, Math.max(mockLog.refusedAt, mockLog.changedAt)) && !local;
      if (!may && nav.getCurrentRoute()?.name === 'Messages' && u.queryByLabelText('Message text')) mockLog.wrong.push(`a box stands after: ${mockLog.step}`);
      // Home without an answer offers the chat (its own rule); an answer "closed", or a refusal that no later "open" ended, takes the door away.
      const opened = Math.max(0, ...mockLog.opens, ...mockLog.chat.filter((h) => h.open).map((h) => h.at));
      const door = !local && mockLog.refusedAt <= opened && (!mockLog.home.length || mockMay(mockLog.home, 0));
      if (!door && home(u) === 'Message Sam') mockLog.wrong.push(`Home has a door after: ${mockLog.step}`);
    };
    const here = () => useBlockedUsersStore.getState().isBlocked('coach-9');
    const mode = (which: 'listLate' | 'homeLate' | 'blocksLate') => { const l = late(which); waiting.push(l); return l.now; };
    const steps: [string, () => Promise<void>][] = [
      ['the coach blocks', async () => { mockServer.theirs.add(pairIs); }],
      ['the coach lifts', async () => { mockServer.theirs.delete(pairIs); }],
      ['I block here', async () => { if (here()) return; await act(async () => { await messagesModerationApi.block('coach-9'); }); await settle(); }],
      ['I lift here', async () => { if (!here()) return; await act(async () => { await messagesModerationApi.unblock('coach-9'); }); await settle(); }],
      ['I block on another phone', async () => { mockServer.mine.add(pairIs); }],
      ['I lift on another phone', async () => { mockServer.mine.delete(pairIs); }],
      ['the chat reads', awayAndBack],
      ['the chat reads, late', async () => { const now = mode('listLate'); await awayAndBack(); now(); }],
      ['the chat reads, lost', async () => { mockServer.listFails = true; await awayAndBack(); mockServer.listFails = false; }],
      ['Home reads', homeAsks],
      ['Home reads, late', async () => { const now = mode('homeLate'); await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); }); await settle(); now(); }],
      ['Home reads, lost', async () => { mockServer.homeFails = true; await homeAsks(); mockServer.homeFails = false; }],
      ['the signal goes', async () => { lost(true); }],
      ['the signal is back', async () => { lost(false); }],
      ['the next list is late', async () => { const now = mode('blocksLate'); await awayAndBack(); now(); }],
      ['one late answer lands', async () => { const l = waiting.splice(roll(waiting.length || 1), 1)[0]; if (l) await l.land(); }],
      ['a send', async () => { if (u.queryByLabelText('Message text')) await send(u, 'Hello'); }],
      ['a restart', async () => { closedRefusals.clearAll(); Object.assign(mockLog, { chat: [], home: [], opens: [], refusedAt: 0, changedAt: 0, start: mockLog.start + 1 }); u = await restart(u); }],
    ];
    for (let i = 0; i < 26; i++) {
      const [name, go] = steps[roll(steps.length)];
      did.push(name);
      mockLog.step = did.join(' > ');
      await go();
      look();
    }
    expect(mockLog.wrong).toEqual([]);
    lost(false);
    for (const l of waiting) await l.land();
    const agrees = async (line: string | null, blocked: string[]) => {
      mockLog.step = `${did.join(' > ')} > the end`;
      await awayAndBack(); await homeAsks(); await awayAndBack(); await homeAsks();
      look();
      expect({ order: mockLog.step, line: line ? !!u.queryByLabelText(line) : !u.queryByTestId('messages-closed'), box: !!u.queryByLabelText('Message text'), home: home(u), list: useBlockedUsersStore.getState().blocked.map((b) => b.id), wrong: mockLog.wrong })
        .toEqual({ order: mockLog.step, line: true, box: !line, home: line ? 'no door' : 'Message Sam', list: blocked, wrong: [] });
    };
    await agrees(mockServer.mine.has(pairIs) ? MINE : mockServer.theirs.has(pairIs) ? THEIRS : null, mockServer.mine.has(pairIs) ? ['coach-9'] : []);
    mockServer.mine.clear();
    await agrees(mockServer.theirs.has(pairIs) ? THEIRS : null, []);
    mockServer.theirs.clear();
    await agrees(null, []);
  });

  it('two people on one phone, one coach: the first one blocked the coach, the coach blocked the second one: each finds the own state, and nothing opens for the second by what the first one asked for', async () => {
    const u = await open();
    await act(async () => { await messagesModerationApi.block('coach-9'); });
    await settle();
    isClosed(u, MINE);
    const [old, list] = [late('listLate'), late('blocksLate')];
    await awayAndBack();
    old.now(); list.now();
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    mockServer.theirs.add('client-2 coach-9');
    await signIn('client-2', 'coach-9');
    await settle();
    mockBoxDrawn.n = 0;
    await old.land(); await list.land(); await awayAndBack(); await homeAsks();
    expect([mockBoxDrawn.n, home(u), useBlockedUsersStore.getState().blocked]).toEqual([0, 'no door', []]);
    isClosed(u, THEIRS);
    await signOut();
    await signIn('client-1', 'coach-9');
    await awayAndBack(); await homeAsks();
    isClosed(u, MINE);
    expect(home(u)).toBe('no door');
  });

  it('LO Home: the coach has blocked and a send was refused; my own block is lifted on another phone, the chat hears that and the reads of Home are lost: Home has no door', async () => {
    const u = await open();
    await homeAsks();
    expect(home(u)).toBe('Message Sam');
    mockServer.theirs.add(pairIs);
    mockServer.homeFails = true;
    await send(u, 'Are you there');
    expect(home(u)).toBe('no door');
    await act(async () => { await messagesModerationApi.block('coach-9'); });
    await settle();
    mockServer.mine.clear();
    await awayAndBack();
    isClosed(u, THEIRS);
    expect(useBlockedUsersStore.getState().blocked).toEqual([]);
    expect(home(u)).toBe('no door');
  });

  it('LO front: my block is lifted on another phone while the chat is in front: the box is there with the same read, not a minute later', async () => {
    const u = await open();
    await act(async () => { await messagesModerationApi.block('coach-9'); });
    await settle();
    isClosed(u, MINE);
    mockServer.mine.clear();
    await signal(false); await signal(true); // the store look reads again as the signal is back
    if (!styleB) await awayAndBack();
    await settle();
    isOpen(u);
  });

  it('Unblock in Blocked users while the server refuses it: nothing changes anywhere', async () => {
    const u = await open();
    await act(async () => { await messagesModerationApi.block('coach-9'); });
    await settle();
    jest.mocked(api.delete).mockImplementationOnce(async () => { throw mockRefusal(403, { code: 'LOCKED_DUNNING' }); });
    await act(async () => { await messagesModerationApi.unblock('coach-9').catch(() => undefined); });
    await settle();
    isClosed(u, MINE);
    expect([home(u), useBlockedUsersStore.getState().blocked.map((b) => b.id)]).toEqual(['no door', ['coach-9']]);
  });
});
