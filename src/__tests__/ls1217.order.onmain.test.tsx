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

describe.each([['store look', true], ['older look', false]])('LS 1217: %s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });

  /** Any order: answers are made when they are asked for and land, or are lost, later and in any order. */
  describe('T13 any order of reads, refusals, blocks and their ends', () => {
    type Out = { kind: string; at: number; closed: boolean; land: () => void; lose: () => void };
    const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 12)); });
    const play = async (seed: number, both: boolean) => {
      let x = seed * 7919 + 17;
      const dice = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
      const u = await open();
      const log: string[] = [];
      let clock = 0;
      let out: Out[] = [];
      Object.assign(mockAsk, { lists: both, refused: () => { clock += 1; refusedAt = clock; heard = { at: clock, closed: true }; log.push(`refused@${clock}`); }, of: (kind: string, answer: { headers?: Record<string, string> }) => new Promise((res, rej) => {
        clock += 1;
        out.push({ kind, at: clock, closed: !!answer.headers?.['x-conversation-closed'], land: () => res(answer), lose: () => rej(mockLost()) });
      }) });
      let heard = { at: 0, closed: false }; // the newest thing the chat was told
      let refusedAt = 0;
      let openAt = 0;
      let iBlock = false; // my last own deed was a Block, and no other phone did anything since
      const take = (i: number, lose: boolean) => {
        const [o] = out.splice(i, 1);
        log.push(`${lose ? 'lose' : 'land'} ${o.kind}@${o.at} ${o.closed ? 'closed' : 'open'}`);
        if (lose) { o.lose(); return; }
        if (o.kind === 'chat' && o.at > heard.at) heard = { at: o.at, closed: o.closed };
        if (o.kind !== 'list' && !o.closed) openAt = Math.max(openAt, o.at);
        o.land();
      };
      const check = () => {
        const why = `seed ${seed}: ${log.join(' | ')}`;
        const box = u.queryByLabelText('Message text', { includeHiddenElements: true }) !== null;
        if (!both && heard.closed) expect([why, box]).toEqual([why, false]);
        if (!both && refusedAt > openAt) expect([why, home(u)]).toEqual([why, 'no door']);
        if (both && (iBlock || useBlockedUsersStore.getState().isBlocked('coach-9'))) expect([why, box, home(u)]).toEqual([why, false, 'no door']);
      };
      for (let step = 0; step < 45; step++) {
        const what = dice(both ? 13 : 9);
        if (what === 0) { mockServer.theirs.add('client-1 coach-9'); log.push('they block'); }
        else if (what === 1) { mockServer.theirs.clear(); log.push('they lift'); }
        else if (what === 2) { log.push('ask chat'); await act(async () => { mockPing.cb(); }); }
        else if (what === 3) { log.push('ask home'); await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); }); }
        else if (what <= 5 && out.length) { const i = dice(out.length); const lose = dice(4) === 0; await act(async () => { take(i, lose); }); }
        else if (what <= 7 && u.queryByLabelText('Message text')) {
          const again = u.queryAllByLabelText('Not sent. Tap to send again')[0];
          log.push(again ? 'send again' : 'send');
          if (again) await fireEvent.press(again);
          else {
            await fireEvent.changeText(u.getByLabelText('Message text'), `n${step}`);
            await fireEvent.press(u.getByLabelText('Send message'));
          }
          await tick();
        } else if (what === 8) {
          log.push('leave and open');
          await act(async () => { nav.goBack(); });
          await act(async () => { nav.navigate('Messages'); });
        } else if (what === 9) { log.push('I block'); iBlock = true; await act(async () => { await messagesModerationApi.block('coach-9'); mockPing.cb(); }); }
        else if (what === 10) { log.push('I lift'); iBlock = false; await act(async () => { await messagesModerationApi.unblock('coach-9'); mockPing.cb(); }); }
        else if (what === 11) { log.push('other phone blocks'); iBlock = false; mockServer.mine.add('client-1 coach-9'); }
        else if (what === 12) { log.push('other phone lifts'); iBlock = false; mockServer.mine.clear(); }
        await tick();
        check();
      }
      // The end: everything lands, then one read of each that comes through.
      const landAll = async () => { for (let n = 0; out.length && n < 60; n++) { await act(async () => { take(dice(out.length), false); }); await tick(); if (!both) check(); } };
      await landAll();
      log.push('last reads');
      await act(async () => { mockPing.cb(); void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); });
      await tick();
      await landAll();
      const shut = mockServer.theirs.size > 0 || mockServer.mine.size > 0;
      const why = `seed ${seed}, end: ${log.join(' | ')}`;
      expect([why, u.queryByLabelText('Message text') !== null, home(u)]).toEqual([why, !shut, shut ? 'no door' : 'Message Sam']);
      if (both) expect([why, useBlockedUsersStore.getState().isBlocked('coach-9')]).toEqual([why, mockServer.mine.size > 0]);
      out = [];
      mockAsk.of = null;
    };
    it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('the coach blocks and lifts, seed %d', async (seed) => { await play(seed, false); }, 60_000);
    it.each([21, 22, 23, 24, 25, 26, 27, 28, 29, 30])('either side, and another phone, seed %d', async (seed) => { await play(seed, true); }, 60_000);
  });
});
