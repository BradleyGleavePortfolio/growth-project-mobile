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
import MessagesScreen from '../screens/client/MessagesScreenMut10';
import ContactView from '../screens/messaging/ContactView';
import { featureFlags } from '../config/featureFlags';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { clearUserCache, patchUserCache, setUserCache } from '../lib/userCache';
import { releaseOutbox } from '../services/messageOutbox';
import { authEvents } from '../utils/authEvents';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../testSupport/phoneLayout';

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
  Object.assign(mockServer, { me: 'client-1', coach: { 'client-1': { ...COACH } }, mine: new Set(), theirs: new Set(), messages: [row('m1', 'See you Friday')], coachReads: 0, held: null, listHeld: null, coachFails: false });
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

    describe.skip('at 320 wide with the largest name', () => {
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
