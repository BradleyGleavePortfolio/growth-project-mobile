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
  return { ...real, __esModule: true, default: (props: object) => { mockBoxDrawn.n += 1; return require('react').createElement(real.ReplyComposer, props); } };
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

describe.each([['the look of the store build', true], ['the older look', false]])('%s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });

  describe("the coach's name is at the top and leads to the page with Block", () => {
    it.each<[string, (u: View) => Promise<View>]>([
      ['on the first opening', async (u) => u],
      ['after a restart', restart],
      ['after a new sign-in', async (u) => { await signOut(); await signIn('client-1', 'coach-9'); return u; }],
    ])('%s', async (_when, then) => {
      const u = await then(await open());
      expect(u.getByText('Sam Carter')).toBeTruthy();
      await throughDoor(u);
      expect(nav.getCurrentRoute()?.params).toEqual({ contactId: 'coach-9', displayName: 'Sam Carter', role: 'coach' });
      expect(u.getByText('Block Sam')).toBeTruthy();
      await back();
      expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
    });

    it('it is read once, not again on every return, and the health profile is not asked at all', async () => {
      const u = await open();
      await throughDoor(u);
      await back();
      expect([mockServer.coachReads, jest.mocked(profileApi.get).mock.calls.length]).toEqual([1, 0]);
    });

    it.each([
      ['no name (the server says "Your coach")', null],
      ['an empty name', ''],
      ['an address as name', 'coach.sam@example.org'],
    ])('a coach with %s reads "Your Coach" and can be tapped', async (_what, name) => {
      mockServer.coach['client-1'] = { id: 'coach-9', name };
      const u = await open();
      expect(u.getByText('Your Coach')).toBeTruthy();
      expect(u.queryByText('Your coach')).toBeNull(); // not a name with "Your coach" under it
      await throughDoor(u, 'coach');
      expect(nav.getCurrentRoute()?.params).toEqual({ contactId: 'coach-9', displayName: 'Your Coach', role: 'coach' });
      expect(u.getByText('Block your coach')).toBeTruthy();
    });
  });

  it('Block closes the chat, the name still leads to the page, also after a restart, and Unblock opens the chat again', async () => {
    let u = await open();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'half a tho');
    await throughDoor(u);
    expect(await andYes(u, 'Block user', 'Block')).toBe('Block Sam Carter?');
    const closed = () => {
      expect(nav.getCurrentRoute()?.name).toBe('Messages');
      expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
      expect(u.queryByLabelText('Message text')).toBeNull();
      expect(u.queryByLabelText(/Message: See you Friday/)).toBeNull();
    };
    closed();
    await throughDoor(u);
    expect(u.getByText('Unblock Sam')).toBeTruthy();
    u = await restart(u);
    closed();
    await throughDoor(u);
    expect(await andYes(u, 'Unblock user', 'Unblock')).toBe('Unblock Sam Carter?');
    await back();
    expect(u.queryByTestId('messages-closed')).toBeNull();
    expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
    expect(u.getByLabelText('Message text').props.value).toBe('half a tho'); // the draft was kept
    await fireEvent.press(u.getByLabelText('Send message'));
    await settle();
    expect(u.getAllByLabelText(/Message: half a tho/)).toHaveLength(1);
    expect(mockServer.messages.map((m) => m.body)).toEqual(['See you Friday', 'half a tho']);
  });

  it('while the answer is on its way the header is off, and no message, draft or send waits for it', async () => {
    hold();
    const u = await open();
    expect(u.getByText('Your Coach')).toBeTruthy();
    expect(door(u, 'coach')).toBeNull();
    expect(u.getByLabelText(/Message: See you Friday/)).toBeTruthy();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'On my way');
    await fireEvent.press(u.getByLabelText('Send message'));
    await settle();
    await fireEvent.changeText(u.getByLabelText('Message text'), 'half a tho');
    const box = u.getByLabelText('Message text');
    await act(async () => release());
    await settle();
    expect(door(u)).toBeTruthy();
    expect(u.getByLabelText('Message text') === box).toBe(true);
    expect(box.props.value).toBe('half a tho');
    expect(u.getAllByLabelText(/Message: On my way/)).toHaveLength(1);
    expect(u.queryByTestId('messages-closed')).toBeNull();
  });

  it('when it fails the header stays off, and it is asked again when the page comes back to the front', async () => {
    mockServer.coachFails = true;
    const u = await open();
    expect(u.getByText('Your Coach')).toBeTruthy();
    expect(door(u, 'coach')).toBeNull();
    mockServer.coachFails = false;
    await act(async () => { nav.navigate('ContactView', { contactId: 'x', displayName: 'X' }); });
    await back();
    expect(door(u)).toBeTruthy();
    expect(mockServer.coachReads).toBe(2);
  });

  it('no coach (404): the page without a coach, as today', async () => {
    mockServer.coach['client-1'] = null;
    await savedAs('client-1', null);
    const u = await open();
    expect(u.getByText('No coach connected')).toBeTruthy();
    expect(u.queryByText('Your Coach')).toBeNull();
  });

  it('joining with a code on the page: the name is there at once, and stays when the read after it fails', async () => {
    mockServer.coach['client-1'] = null;
    await savedAs('client-1', null);
    const u = await open();
    await fireEvent.press(u.getByTestId('messages-no-coach-code'));
    mockServer.coachFails = true;
    await fireEvent.press(u.getByTestId('join'));
    await settle();
    expect(mockServer.coachReads).toBe(2);
    await throughDoor(u, 'Alex Rivera');
    expect(nav.getCurrentRoute()?.params).toMatchObject({ contactId: 'coach-4' });
  });

  describe("never an earlier coach's name or id", () => {
    /** Every name the header was drawn with. */
    const drawn = (u: View) => u.queryAllByText(/^(Sam Carter|Alex Rivera|Your Coach)$/).map((t) => t.props.children);

    it('another person on the same phone: an answer that comes late for the first one is dropped', async () => {
      hold();
      const u = await open();
      const late = release;
      await signOut();
      mockServer.held = null;
      mockServer.coach['client-2'] = { ...OTHER };
      await signIn('client-2', 'coach-4');
      expect(drawn(u)).toEqual(['Alex Rivera']);
      await act(async () => late());
      await settle();
      expect(drawn(u)).toEqual(['Alex Rivera']);
      await throughDoor(u, 'Alex Rivera');
      expect(nav.getCurrentRoute()?.params).toMatchObject({ contactId: 'coach-4', displayName: 'Alex Rivera' });
    });

    it('another person with no name for the coach yet: the first one\'s is gone at once', async () => {
      const u = await open();
      expect(drawn(u)).toEqual(['Sam Carter']);
      await signOut();
      hold();
      mockServer.coach['client-2'] = { ...OTHER };
      await signIn('client-2', 'coach-4');
      expect(drawn(u)).toEqual(['Your Coach']);
      expect(door(u, 'coach')).toBeNull();
    });

    it('a new coach while the chat is open: the old name goes at once, a late answer about the old one is dropped', async () => {
      hold();
      const u = await open();
      const late = release;
      mockServer.held = null;
      mockServer.coach['client-1'] = { ...OTHER };
      await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
      await settle();
      expect(drawn(u)).toEqual(['Alex Rivera']);
      await act(async () => late());
      await settle();
      expect(drawn(u)).toEqual(['Alex Rivera']);
      hold();
      mockServer.coach['client-1'] = { ...COACH };
      await act(async () => { await patchUserCache({ coach_id: 'coach-9' }); });
      expect(drawn(u)).toEqual(['Your Coach']);
    });
  });

  describe('the page with a real name in it', () => {
    it('the coach has blocked the client: the line has the name, Block is offered, and after an Unblock the line says it again', async () => {
      mockServer.theirs.add('client-1 coach-9');
      const u = await open();
      expect(u.getByLabelText('Sam Carter has blocked you')).toBeTruthy();
      expect(u.queryByLabelText('Message text')).toBeNull();
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
      await throughDoor(u);
      await andYes(u, 'Unblock user', 'Unblock');
      await back();
      expect(u.getByLabelText('Sam Carter has blocked you')).toBeTruthy();
      expect(u.queryByLabelText('Message text')).toBeNull();
    });

    it('a block made on another phone while the chat is open: the line and the page behind the name say the same', async () => {
      const u = await open();
      await throughDoor(u);
      mockServer.mine.add('client-1 coach-9');
      await back();
      expect(u.getByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
      await throughDoor(u);
      expect(u.getByText('Unblock Sam')).toBeTruthy();
      await andYes(u, 'Unblock user', 'Unblock');
      await back();
      expect(u.getByLabelText('Message text')).toBeTruthy();
    });

    it('the 404 comes while the chat still loads, and a coach later: the name is asked for again', async () => {
      let chat: () => void = () => undefined;
      mockServer.listHeld = new Promise((r) => { chat = () => { mockServer.listHeld = null; r(); }; });
      mockServer.coach['client-1'] = null;
      const u = await open();
      expect(door(u, 'coach')).toBeNull();
      await act(async () => chat());
      await settle();
      expect(u.getByText('No coach connected')).toBeTruthy();
      mockServer.coach['client-1'] = { ...OTHER };
      await act(async () => { nav.navigate('ContactView', { contactId: 'x', displayName: 'X' }); });
      await back();
      expect(door(u, 'Alex Rivera')).toBeTruthy();
    });

    it('the coach leaves while the chat is open and another comes: the first one is not named again', async () => {
      const u = await open();
      mockServer.coach['client-1'] = null;
      const away = async () => { await act(async () => { nav.navigate('ContactView', { contactId: 'x', displayName: 'X' }); }); };
      await away();
      await back();
      expect(u.getByText('No coach connected')).toBeTruthy();
      hold();
      mockServer.coach['client-1'] = { ...OTHER };
      await away();
      await back();
      expect(u.queryByText('Sam Carter')).toBeNull();
      expect(u.getByText('Your Coach')).toBeTruthy();
      await act(async () => release());
      await settle();
      expect(door(u, 'Alex Rivera')).toBeTruthy();
    });

    describe('at 320 wide with the largest name', () => {
      beforeAll(buildPhoneLayout, 120_000);
      afterAll(removePhoneLayout);
      const LONG = 'Maximiliana Alexandrovna Konstantinopolska van der Westhuizen'; // 61 letters with its spaces
      it.each([1, 2])('at %d times the normal text size it stays on one line, and Back, the name and the bell keep their place', async (size) => {
        mockServer.coach['client-1'] = { id: 'coach-9', name: LONG };
        const u = await open();
        const name = door(u, LONG)!;
        const header = name.parent!;
        const frames = phoneLayout(header as unknown as Part, size, undefined, { width: 320, height: -1 });
        const at = (part: unknown) => frames.get(part) as Frame;
        const [left, middle, bell] = [u.getByLabelText('Go back'), name, u.getByTestId('thread-mute-button')].map(at);
        expect(at(u.getByText(LONG)).needs).toBeGreaterThan(at(u.getByText(LONG)).width); // cut, not pushed out
        expect(left.x).toBeGreaterThanOrEqual(0);
        expect(middle.x).toBeGreaterThanOrEqual(left.x + left.width);
        expect(bell.x).toBeGreaterThanOrEqual(middle.x + middle.width);
        expect(bell.x + bell.width).toBeLessThanOrEqual(320);
        expect(middle.height).toBeGreaterThanOrEqual(44);
        expect(middle.width).toBeGreaterThanOrEqual(120);
        expect(u.getByText(LONG).props.numberOfLines).toBe(1);
      });
    });
  });
});

/** BLOCK-MY-COACH-M-2: a block, its end and the way back are told truly, also without a signal and with a second phone. */
describe.each([['the look of the store build', true], ['the older look', false]])('a block and its end are told truly: %s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });

  describe('the name, when the signal comes back while the chat is open', () => {
    it('is there, and once it is there no later signal asks again', async () => {
      Object.assign(mockServer, { coachFails: true, listFails: true });
      NetInfo.__setState({ isConnected: false, isInternetReachable: false });
      const u = await open();
      expect(door(u)).toBeNull();
      Object.assign(mockServer, { coachFails: false, listFails: false });
      await signal(true);
      expect(door(u)).toBeTruthy();
      const reads = mockServer.coachReads;
      await signal(false);
      await signal(true);
      await awayAndBack();
      expect(door(u)).toBeTruthy();
      expect(mockServer.coachReads).toBe(reads);
    });

    it('does not wait for a read that still hangs from before', async () => {
      NetInfo.__setState({ isConnected: false, isInternetReachable: false });
      hold();
      const u = await open();
      mockServer.held = null;
      await signal(true);
      expect(door(u)).toBeTruthy();
    });
  });

  describe('the coach blocks, a send is refused, the coach lifts the block', () => {
    const refused = async (u: View) => {
      mockServer.theirs.add('client-1 coach-9');
      await send(u, 'Are you there');
      isClosed(u, THEIRS);
    };

    it('Home offers no chat while the block stands, and offers it again after', async () => {
      const u = await open();
      await refused(u);
      await back();
      expect(home(u)).toBe('no door');
      await homeAsks();
      expect(home(u)).toBe('no door');
      mockServer.theirs.clear();
      await homeAsks();
      expect(home(u)).toBe('Message Sam');
    });

    describe.each<[string, () => void]>([
      ['the inbox answers', () => undefined],
      ['the read of the inbox fails', () => { mockServer.inboxFails = true; }],
      ['messaging v2 is off', () => { mockFlags.messaging_core_v2 = false; }],
    ])('%s', (_when, set) => {
      it.each([['opened anew', openAgain], ['never left', awayAndBack]])('the chat, %s, is closed while the block stands and open after it', async (_how, again) => {
        set();
        const u = await open();
        await refused(u);
        await again();
        isClosed(u, THEIRS);
        mockServer.theirs.clear();
        await again();
        isOpen(u);
        await back();
        expect(home(u)).toBe('Message Sam'); // at once: what the chat heard counts there too
      });
    });

    it('the box does not go and come back when the name arrives', async () => {
      const u = await open();
      await refused(u);
      mockServer.theirs.clear();
      await back();
      hold();
      await act(async () => { nav.navigate('Messages'); });
      await settle();
      const box = u.getByLabelText('Message text');
      await act(async () => release());
      await settle();
      expect(door(u)).toBeTruthy();
      expect(u.getByLabelText('Message text') === box).toBe(true);
    });
  });

  describe('a block that stands stays closed', () => {
    it('an answer "open" that was asked for before the refusal and lands after it opens neither the chat nor Home', async () => {
      const u = await open();
      const [chat, gate] = [late('listLate'), late('homeLate')];
      await awayAndBack(); // the chat reads again
      await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); });
      chat.now();
      gate.now();
      mockServer.theirs.add('client-1 coach-9');
      mockServer.listFails = true; // the read after the refusal does not come through
      await send(u, 'Are you there');
      expect(u.getByTestId('messages-closed')).toBeTruthy();
      await chat.land();
      await gate.land();
      expect(u.getByTestId('messages-closed')).toBeTruthy();
      expect(u.queryByLabelText('Message text')).toBeNull();
      await back();
      expect(home(u)).toBe('no door');
    });

    it('nor does an older answer that lands after a newer one', async () => {
      const u = await open();
      const old = late('listLate');
      await awayAndBack();
      old.now();
      mockServer.theirs.add('client-1 coach-9');
      await awayAndBack();
      isClosed(u, THEIRS);
      await old.land();
      isClosed(u, THEIRS);
    });

    it('nor does what the phone still has in memory from before it', async () => {
      const u = await open();
      mockServer.theirs.add('client-1 coach-9');
      await send(u, 'Are you there');
      Object.assign(mockServer, { listFails: true, inboxFails: true });
      await openAgain();
      expect(u.queryByLabelText('Message text')).toBeNull();
      await back();
      expect(home(u)).toBe('no door');
    });

    it('nor does the same chat in another tab, which heard "open" before the refusal', async () => {
      const u = await render(
        <NavigationContainer ref={nav}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Home" component={HomePage} />
            <Stack.Screen name="Messages" component={MessagesScreen} />
            <Stack.Screen name="Other" component={MessagesScreen} />
          </Stack.Navigator>
        </NavigationContainer>,
      );
      for (const chat of ['Messages', 'Other']) {
        await act(async () => { (nav.navigate as (name: string) => void)(chat); });
        await settle();
        isOpen(u);
      }
      mockServer.theirs.add('client-1 coach-9');
      await send(u, 'Are you there');
      isClosed(u, THEIRS);
      mockServer.listFails = true; // the first chat hears nothing new
      await back();
      expect(nav.getCurrentRoute()?.name).toBe('Messages');
      isClosed(u, THEIRS);
    });

    it('for two people on one phone: an answer for the first says nothing about the second, and each has the own line', async () => {
      const u = await open();
      const gate = late('homeLate');
      await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); });
      gate.now();
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      isClosed(u, MINE);
      const reads = mockServer.listReads;
      await signOut();
      expect(mockServer.listReads - reads).toBe(1); // as before; the emptied list of the one who left is no block that was lifted
      mockServer.coach['client-2'] = { ...COACH };
      await signIn('client-2', 'coach-9');
      isOpen(u);
      await homeAsks();
      expect(home(u)).toBe('Message Sam');
      mockServer.theirs.add('client-2 coach-9');
      await send(u, 'Are you there');
      isClosed(u, THEIRS);
      await gate.land();
      expect(home(u)).toBe('no door');
      await signOut();
      await signIn('client-1', 'coach-9');
      isClosed(u, MINE);
    });
  });

  describe('a second phone, and Back in the middle', () => {
    it.each([['messaging v2', true], ['no messaging v2', false]])('blocked on another phone, then a send from here: the line says who did it, and the page behind the name offers Unblock (%s)', async (_v, v2) => {
      mockFlags.messaging_core_v2 = v2;
      const u = await open();
      mockServer.mine.add('client-1 coach-9');
      await send(u, 'Are you there');
      isClosed(u, MINE);
      await throughDoor(u);
      expect(u.getByText('Unblock Sam')).toBeTruthy();
    });

    it('blocked here and unblocked on another phone: back on the chat it is open, and the page behind the name offers Block', async () => {
      const u = await open();
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      isClosed(u, MINE);
      mockServer.mine.clear();
      await awayAndBack();
      isOpen(u);
      await throughDoor(u);
      expect(u.getByText('Block Sam')).toBeTruthy();
    });

    it('a block list asked for before a block made here does not take that block away', async () => {
      const u = await open();
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      const list = late('blocksLate');
      mockServer.mine.clear(); // lifted on another phone
      await awayAndBack();
      list.now();
      await throughDoor(u);
      await andYes(u, 'Unblock user', 'Unblock');
      mockServer.listFails = true; // the chat hears nothing new
      await andYes(u, 'Block user', 'Block');
      await list.land();
      isClosed(u, MINE);
    });

    it.each([['', false], [', and the next read of the chat fails', true]])('Back while the Unblock is still under way: the chat no longer says that I blocked them%s', async (_more, fails) => {
      const u = await open();
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      await throughDoor(u);
      const answer = slow('delete');
      await andYes(u, 'Unblock user', 'Unblock');
      await back();
      isClosed(u, MINE);
      mockServer.listFails = fails;
      await answer();
      expect(u.queryByLabelText(MINE)).toBeNull();
      if (fails) expect(u.queryByLabelText('Message text')).toBeNull(); // the coach may have blocked too: the server says it first
      else isOpen(u);
    });

    it('Back while the Block is still under way: the client stays in the chat, which closes', async () => {
      const u = await open();
      await throughDoor(u);
      const answer = slow('post');
      await andYes(u, 'Block user', 'Block');
      await back();
      expect(nav.getCurrentRoute()?.name).toBe('Messages');
      await answer();
      expect(nav.getCurrentRoute()?.name).toBe('Messages');
      isClosed(u, MINE);
    });

    it('a refused Block or Unblock says it did not happen, and nothing has changed', async () => {
      const locked = () => mockRefusal(403, { code: 'LOCKED_DUNNING', message: 'Your account is locked pending a billing matter. Update your payment to restore access.' });
      const u = await open();
      await throughDoor(u);
      jest.mocked(api.post).mockRejectedValueOnce(locked());
      await andYes(u, 'Block user', 'Block');
      expect(jest.mocked(Alert.alert).mock.calls.pop()![0]).toBe('Could not block');
      expect(nav.getCurrentRoute()?.name).toBe('ContactView');
      expect(u.getByText('Block Sam')).toBeTruthy();
      await back();
      isOpen(u);
      await throughDoor(u);
      await andYes(u, 'Block user', 'Block');
      await throughDoor(u);
      jest.mocked(api.delete).mockRejectedValueOnce(locked());
      await andYes(u, 'Unblock user', 'Unblock');
      expect(jest.mocked(Alert.alert).mock.calls.pop()![0]).toBe('Could not unblock');
      expect(u.getByText('Unblock Sam')).toBeTruthy();
      await back();
      isClosed(u, MINE);
    });
  });

  describe('late answers', () => {
    const names = (u: View) => u.queryAllByText(/^(Sam Carter|Alex Rivera|Your Coach)$/).map((t) => t.props.children);

    it('the first read of the coach lands after the coach left, with no other read since: the old one is not named, and the new one is asked for', async () => {
      hold();
      let chat: () => void = () => undefined;
      mockServer.listHeld = new Promise((r) => { chat = () => { mockServer.listHeld = null; r(); }; });
      const u = await open();
      mockServer.coach['client-1'] = null;
      await act(async () => chat());
      await settle();
      expect(u.getByText('No coach connected')).toBeTruthy();
      await act(async () => release());
      await settle();
      mockServer.coach['client-1'] = { ...OTHER };
      await awayAndBack();
      expect(names(u)).toEqual(['Alex Rivera']);
    });

    it('it lands after the new one was named: the old one is not named again', async () => {
      hold();
      const u = await open();
      const first = release;
      mockServer.held = null;
      mockServer.coach['client-1'] = null;
      await awayAndBack();
      expect(u.getByText('No coach connected')).toBeTruthy();
      mockServer.coach['client-1'] = { ...OTHER };
      await awayAndBack();
      expect(names(u)).toEqual(['Alex Rivera']);
      await act(async () => first());
      await settle();
      expect(names(u)).toEqual(['Alex Rivera']);
    });

    it('it lands while another page is in front, after a new coach was saved: back on the chat the old one is not named', async () => {
      hold();
      const u = await open();
      const first = release;
      await away();
      await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
      await act(async () => first());
      await settle();
      hold();
      mockServer.coach['client-1'] = { ...OTHER };
      await back();
      expect(names(u)).toEqual(['Your Coach']);
      await act(async () => release());
      await settle();
      expect(names(u)).toEqual(['Alex Rivera']);
    });

    it('the block list read for one person lands after another person signed in: it writes nothing there', async () => {
      const u = await open();
      const list = late('blocksLate');
      mockServer.mine.add('client-1 coach-9');
      await awayAndBack();
      isClosed(u, MINE);
      list.now();
      await signOut();
      mockServer.coach['client-2'] = { ...COACH };
      await signIn('client-2', 'coach-9');
      await list.land();
      expect(useBlockedUsersStore.getState().blocked).toEqual([]);
      isOpen(u);
    });

    it('the block list is read once, and once more only when the chat and the list do not agree about my block', async () => {
      const u = await open();
      await awayAndBack();
      expect(mockServer.blockReads).toBe(1);
      mockServer.theirs.add('client-1 coach-9'); // the coach's block is not in my list, and does not belong there
      await awayAndBack();
      isClosed(u, THEIRS);
      expect(mockServer.blockReads).toBe(1);
      mockServer.mine.add('client-1 coach-9');
      await awayAndBack();
      isClosed(u, MINE);
      expect(mockServer.blockReads).toBe(2);
      await awayAndBack();
      expect(mockServer.blockReads).toBe(2);
    });
  });
});

/** SMALL-TRUTHS-4-M: the end of my own block says nothing about the coach's; my list of blocks follows the server, and an older answer never undoes a tap. */
describe.each([['the look of the store build', true], ['the older look', false]])('my own block and the one of the coach: %s', (_look, styleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', styleB); });
  const lost = (on: boolean) => { Object.assign(mockServer, { listFails: on, homeFails: on }); };
  const block = async (u: View) => { await throughDoor(u); await andYes(u, 'Block user', 'Block'); };
  const unblock = async (u: View) => { await throughDoor(u); mockBoxDrawn.n = 0; await andYes(u, 'Unblock user', 'Unblock'); };
  const noBox = (u: View) => expect({ draws: mockBoxDrawn.n, box: !!u.queryByLabelText('Message text') }).toEqual({ draws: 0, box: false });

  it('both have blocked and every read since the refusal was lost: lifting mine opens neither the chat nor Home for one single draw; the next answers do, once the coach has lifted the other one', async () => {
    const u = await open();
    mockServer.theirs.add('client-1 coach-9');
    lost(true);
    await send(u, 'Are you there');
    await block(u);
    isClosed(u, MINE);
    await unblock(u);
    expect(home(u)).toBe('no door');
    await back();
    noBox(u);
    lost(false);
    await awayAndBack();
    await homeAsks();
    isClosed(u, THEIRS);
    expect(home(u)).toBe('no door');
    mockServer.theirs.clear();
    await awayAndBack();
    isOpen(u);
    await homeAsks();
    expect(home(u)).toBe('Message Sam');
  });

  it('an answer "open" that was asked for before my Block and lands after the Unblock opens nothing', async () => {
    const u = await open();
    const old = late('listLate');
    await awayAndBack();
    old.now();
    mockServer.theirs.add('client-1 coach-9');
    lost(true);
    await block(u);
    await unblock(u);
    await back();
    await old.land();
    noBox(u);
  });

  it('lifted on another phone, and only Home is open: Home offers the chat at its next read, also after a restart; not while the coach\'s block stands', async () => {
    const u = await open();
    await block(u);
    await back();
    expect(home(u)).toBe('no door');
    mockServer.mine.clear();
    mockServer.theirs.add('client-1 coach-9');
    await homeAsks();
    expect(home(u)).toBe('no door');
    mockServer.theirs.clear();
    await homeAsks();
    expect(home(u)).toBe('Message Sam');
    mockServer.mine.add('client-1 coach-9');
    await act(async () => { nav.navigate('Messages'); });
    await settle();
    isClosed(u, MINE);
    await u.unmount();
    mockServer.mine.clear();
    queryClient.clear();
    useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null });
    const next = await render(<HomePage />);
    await settle();
    await homeAsks();
    expect(next.getByTestId('home').props.children).toBe('Message Sam');
  });

  it('Home\'s older answer "open" lands after my Block: the block stays on Home, in the chat and in my list, and so does one made elsewhere in the app meanwhile', async () => {
    const u = await open();
    const gate = late('homeLate');
    await act(async () => { void queryClient.refetchQueries({ queryKey: ['messaging', 'coach-chat-closed'] }); });
    gate.now();
    await block(u);
    const list = late('blocksLate');
    await gate.land();
    list.now();
    mockServer.mine.add('client-1 member-2');
    await act(async () => { await useBlockedUsersStore.getState().block({ id: 'member-2', displayName: 'Jo Park' }); });
    await list.land();
    isClosed(u, MINE);
    await back();
    expect([home(u), useBlockedUsersStore.getState().blocked.map((b) => b.id).sort()]).toEqual(['no door', ['coach-9', 'member-2']]);
  });

  it('two people on one phone: the list Home asked for lands after the next person signed in, and writes nothing', async () => {
    const u = await open();
    await block(u);
    mockServer.mine.clear();
    const list = late('blocksLate');
    await homeAsks();
    list.now();
    await signOut();
    mockServer.coach['client-2'] = { ...COACH };
    await signIn('client-2', 'coach-9');
    mockServer.theirs.add('client-2 coach-9');
    await awayAndBack();
    await list.land();
    expect(useBlockedUsersStore.getState().blocked).toEqual([]);
    isClosed(u, THEIRS);
  });

  it('the saved coach goes to another one and back while the read of the other one fails: the name, and with it Block, is there again', async () => {
    const u = await open();
    mockServer.coachFails = true;
    await act(async () => { await patchUserCache({ coach_id: 'coach-4' }); });
    await settle();
    expect(door(u)).toBeNull();
    mockServer.coachFails = false;
    await act(async () => { await patchUserCache({ coach_id: 'coach-9' }); });
    await settle();
    await block(u);
    isClosed(u, MINE);
  });

  if (!styleB) return; // the older look has no name at the top before the first list is there
  it('the list asked for as the chat opened lands after my Block, and the reads of the chat are lost: closed, Unblock is offered, and Home has no door', async () => {
    const list = late('blocksLate');
    const u = await open();
    list.now();
    await throughDoor(u);
    lost(true);
    await andYes(u, 'Block user', 'Block');
    mockBoxDrawn.n = 0;
    await list.land();
    noBox(u);
    isClosed(u, MINE);
    expect(home(u)).toBe('no door');
    await throughDoor(u);
    expect(u.getByText('Unblock Sam')).toBeTruthy();
  });

  it('the same after an Unblock: the older list does not bring the block back', async () => {
    let u = await open();
    await block(u);
    const list = late('blocksLate');
    u = await restart(u);
    list.now();
    await unblock(u);
    await back();
    await list.land();
    isOpen(u);
    expect(home(u)).toBe('Message Sam');
  });
});

const Below = () => <Text>Below</Text>;
describe.each(['coach', 'client'])('the page with Block of a %s goes back only while it is in front', (role) => {
  it.each([['still in front: to the page below it', false], ['Back was pressed already: no further', true]])('%s', async (_when, pressed) => {
    const u = await render(
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Home" component={HomePage} />
          <Stack.Screen name="Below" component={Below} />
          <Stack.Screen name="ContactView" component={ContactView as never} />
        </Stack.Navigator>
      </NavigationContainer>,
    );
    await act(async () => { (nav.navigate as (name: string) => void)('Below'); });
    await act(async () => { nav.navigate('ContactView', { contactId: 'p-1', displayName: 'Jo Park', role }); });
    await settle();
    const answer = slow('post');
    await andYes(u, 'Block user', 'Block');
    if (pressed) await back();
    await answer();
    expect(nav.getCurrentRoute()?.name).toBe('Below');
    expect(useBlockedUsersStore.getState().isBlocked('p-1')).toBe(true);
  });
});

describe('the first card of an empty chat, in the look of the store build', () => {
  beforeEach(() => {
    jest.replaceProperty(featureFlags, 'c3StyleB', true);
    mockServer.messages = [];
  });

  it('comes once, with the name: nothing stands in its place before that jumps away', async () => {
    hold();
    const u = await open();
    expect(u.getByLabelText('Message text')).toBeTruthy(); // the box does not wait
    expect(u.queryByText('Start a conversation with your coach')).toBeNull();
    await act(async () => release());
    await settle();
    expect(u.getByText('Say hello to Sam Carter')).toBeTruthy();
    expect(u.getAllByText('Start a conversation with your coach')).toHaveLength(1);
  });

  it.each([['the coach has no name', () => { mockServer.coach['client-1'] = { id: 'coach-9', name: null }; }], ['the read failed', () => { mockServer.coachFails = true; }]])('is the plain invitation when %s', async (_why, set) => {
    set();
    const u = await open();
    expect(u.getByText('Start a conversation with your coach')).toBeTruthy();
    expect(u.queryByTestId('c3b-first')).toBeNull();
  });
});
