/**
 * COMMUNITY-C-M (LS-1132 C1): a message, a post or a note whose send fails after the person tapped Back is not lost without
 * a word. The person is told, wherever the app is now, and the words are back where they were written (a first message
 * also in the chat with that person) with their send-once key, until they are sent. Nothing is kept or told after a
 * sign-out, and a failure seen on the page itself behaves as before.
 * Fix round 1 (E): the words that wait stay on the phone until they are sent, cleared or changed; a first message or a post
 * that failed on the open page is kept too when the page is left; an answer closes only its own page; and "nothing yet" is
 * said only after a finished read, which is made again when its page comes back to the front.
 * Real: React Navigation, the pages, the hooks, lib/chatDrafts, lib/sendOnce. Stood in: HTTP, the theme, icons, storage,
 * realtime, the signed-in person. Fictional people.
 */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('../../../hooks/useCommunity', () => jest.requireActual('../../../hooks/useCommunity.mut4threads'));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
  coachApi: {},
}));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  const on: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(actual.featureFlags)) on[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: on };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
// A phone with a notch: 47 pt above the page.
jest.mock('react-native-safe-area-context', () => {
  const mock = require('react-native-safe-area-context/jest/mock').default;
  return { ...mock, useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) };
});
jest.mock('@expo/vector-icons', () => {
  const Icon = () => null;
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
/** What is on the phone; `slow` holds its answers back. */
const mockPhone = { rows: new Map<string, string>(), slow: undefined as Promise<void> | undefined };
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined, getStringAsync: async (k: string) => { await mockPhone.slow; return mockPhone.rows.get(k); },
    set: async (k: string, v: string) => { mockPhone.rows.set(k, v); }, delete: async (k: string) => { mockPhone.rows.delete(k); }, getAllKeys: async () => [...mockPhone.rows.keys()],
  },
  prefsStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: () => undefined },
}));
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
const mockUser = { id: '00000010-0000-4000-8000-000000000000', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: '00000020-0000-4000-8000-000000000000' };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));

import CommunityChallengeDetailScreen from '../CommunityChallengeDetailScreen';
import CommunityComposerScreen from '../CommunityComposerScreen';
import CommunityDmListScreen from '../CommunityDmListScreen';
import CommunityDmThreadScreen from '../CommunityDmThreadScreen';
import CommunityTabScreen from '../CommunityTabScreen';
import CommunityThreadScreen from '../CommunityThreadScreen';
import { CLOSED_CODES } from '../../../components/messaging/closedRefusal';
import { settleAndClearQueryCache } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';

jest.setTimeout(60_000); // the first page of a run loads every module

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const COACH = mockUser.coach_id;
const CHALLENGE = uuid(61);
const THREAD = uuid(62);
const AT = '2026-12-20T10:00:00.000Z';
const httpError = (status: number, data: object = {}) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const NO_ANSWER = Object.assign(new Error('Network Error'), { isAxiosError: true });

const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
let client: QueryClient;
let reads: Record<string, () => unknown>;
let sentOne = false; // the server holds the first message
/** The sends still out, oldest first: each is answered by hand. */
let out: { url: string; body: Record<string, unknown>; key: string; fail: (e: unknown) => void; ok: (data?: unknown) => void }[];
const mount = () => render(
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CommunityTab">{() => <Text testID="community-home">home</Text>}</Stack.Screen>
        <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
        <Stack.Screen name="CommunitySpaces" component={CommunityTabScreen} />
        <Stack.Screen name="CommunityComposer" component={CommunityComposerScreen} />
        <Stack.Screen name="CommunityDmThread" component={CommunityDmThreadScreen} />
        <Stack.Screen name="CommunityChallengeDetail" component={CommunityChallengeDetailScreen} />
        <Stack.Screen name="CommunityThread" component={CommunityThreadScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  </QueryClientProvider>,
);
type View = Awaited<ReturnType<typeof mount>>;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const go = async (name: string, params?: object) => {
  await act(async () => { nav.dispatch(CommonActions.navigate(name, params)); });
  await settle();
};
const back = async () => { await act(async () => { nav.goBack(); }); await settle(); };
const alerts = () => (Alert.alert as jest.Mock).mock.calls.map(([title, message]) => [title, message]);

const DM = { route: 'CommunityComposer', params: { mode: 'dm', recipientId: '' } };
const CHAT = { route: 'CommunityDmThread', params: { recipientId: COACH } };
const POST = { route: 'CommunityComposer', params: { mode: 'post' } };
const BODY = 'community-composer-body';
const TITLE = 'community-composer-title';
const SEND = 'community-composer-submit';
const CHAT_BOX = 'community-dmthread-composer-field';
const WORDS = 'Can we move Friday to the morning?';
const field = async (view: View, id: string) => (await view.findByTestId(id, {}, { timeout: 20_000 })).props.value as string;
const write = async (view: View, id: string, words: string) => { await view.findByTestId(id, {}, { timeout: 20_000 }); await fireEvent.changeText(view.getByTestId(id), words); };
const press = async (view: View, id: string) => { await fireEvent.press(view.getByTestId(id)); await settle(); };
const answer = async (how: (send: (typeof out)[number]) => void) => { await act(async () => { how(out[out.length - 1]); }); await settle(); };
/** Write the first message, tap Send, tap Back while it is still out. */
const sendAndLeave = async (view: View) => {
  await go(DM.route, DM.params);
  await write(view, BODY, WORDS);
  await press(view, SEND);
  await back();
  expect(view.getByTestId('community-home')).toBeTruthy();
};

/** The phone closes the app: pages and memory go without a goodbye; what was on the phone is there at the next start. */
const restart = async (view: View) => {
  const rows = new Map(mockPhone.rows);
  await view.unmount();
  authEvents.emit('login');
  await settle();
  mockPhone.rows = rows;
  return mount();
};
/** An answer held back until it is let go. */
const held = () => {
  let open: () => void = () => undefined;
  const until = new Promise<void>((resolve) => { open = resolve; });
  return { until, letGo: async () => { open(); await settle(); } };
};
const stack = () => nav.getRootState().routes.map((r) => r.name);
const POSTED = { post: { id: uuid(94), workspace_id: WS, cohort_id: null, author_user_id: mockUser.id, title: 'x', body: 'x', scope: 'hall', type: 'text', pinned: false, created_at: AT, updated_at: AT, deleted: false } };
const SENT = { message: { id: uuid(90), thread_id: `${WS}:t`, sender_user_id: mockUser.id, recipient_user_id: COACH, body: WORDS, created_at: AT, deleted: false } };

beforeEach(async () => {
  authEvents.emit('logout');
  await settle();
  mockPhone.slow = undefined;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  out = [];
  sentOne = false;
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  reads = {
    '/community/me': () => ({
      feature_flag_state: 'enabled', workspace_id: WS, former_coach_dms: [], membership: null,
      flags: { community_api: true, community_dm: true, community_realtime: true, community_push: true, community_telemetry: true },
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
    }),
    '/v1/clients/me/coach': () => ({ id: COACH, name: 'Sam Carter' }),
    [`/community/workspaces/${WS}/dms/${COACH}/messages`]: () => ({ messages: [], next_cursor: null }),
    [`/community/workspaces/${WS}/dms`]: () => ({ threads: sentOne ? [{ thread_id: `${WS}:t`, workspace_id: WS, other_user_id: COACH, created_at: AT, last_message_at: AT }] : [] }),
    [`/community/workspaces/${WS}/posts`]: () => ({ posts: [], next_before: null }),
    [`/community/posts/${THREAD}`]: () => ({ post: {
      id: THREAD, workspace_id: WS, cohort_id: null, author_user_id: COACH, title: 'Week 3', body: 'How did it go?', scope: 'hall', type: 'text', pinned: false,
      created_at: AT, updated_at: AT, deleted: false,
    } }),
    [`/community/posts/${THREAD}/comments`]: () => ({ comments: [], next_cursor: null }),
    [`/community/challenges/${CHALLENGE}`]: () => ({
      challenge: {
        id: CHALLENGE, workspace_id: WS, cohort_id: null, created_by_user_id: COACH, title: 'March steps', description: null, status: 'active', starts_at: null,
        ends_at: null, metric_key: 'steps', target_value: 100000, unit: 'steps', leaderboard_enabled: false, created_at: AT, updated_at: AT, archived: false,
      },
      participation: null,
    }),
    [`/community/challenges/${CHALLENGE}/comments`]: () => ({ comments: [], next_cursor: null }),
  };
  mockGet.mockReset().mockImplementation(async (url: string) => {
    const read = reads[url.split('?')[0]];
    if (!read) throw httpError(404);
    return { data: await read(), headers: {} };
  });
  mockPost.mockReset().mockImplementation((url: string, body: Record<string, unknown>, config?: { headers?: Record<string, string> }) =>
    new Promise((resolve, reject) => {
      out.push({ url, body, key: config?.headers?.['Idempotency-Key'] ?? '', fail: reject, ok: (data = {}) => resolve({ data }) });
    }));
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

describe('COMMUNITY-C-M D: a first message that fails after Back', () => {
  it.each<[string, unknown, string]>([
    ['no signal', NO_ANSWER, 'You appear to be offline. Check your connection, then try again.'],
    ['the server is down', httpError(503), 'The app could not send your message because of a server problem.'],
    ['too many at once', httpError(429), 'You are doing that a little too often. Wait a minute, then try again.'],
  ])('D1 %s: the person is told, and New message holds the words again; Send goes out with the same key', async (_name, why, says) => {
    const view = await mount();
    await sendAndLeave(view);
    expect(alerts()).toEqual([]);
    await answer((s) => s.fail(why));
    expect(alerts()).toEqual([['Message not sent', expect.stringContaining(says)]]);
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await press(view, SEND);
    expect(out).toHaveLength(2);
    expect([out[1].body, out[1].key]).toEqual([out[0].body, out[0].key]);
    expect(out[0].key).not.toBe('');
  });

  it('D2 the words are in the box of the chat with that person too, and leave it when they are sent', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe(WORDS);
    await press(view, 'community-dmthread-composer-send');
    expect([out[1].body, out[1].key]).toEqual([out[0].body, out[0].key]);
    await answer((s) => s.ok({ message: { id: uuid(90), thread_id: `${WS}:t`, sender_user_id: mockUser.id, recipient_user_id: COACH, body: WORDS, created_at: AT, deleted: false } }));
    expect(await field(view, CHAT_BOX)).toBe('');
    await back();
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('');
  });

  it('D3 the chat is already open when the failure comes: the words come back into its empty box', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe('');
    await answer((s) => s.fail(NO_ANSWER));
    expect(alerts()).toHaveLength(1);
    expect(await field(view, CHAT_BOX)).toBe(WORDS);
  });

  it('D4 words half typed in the chat are never lost: they stay first, the unsent ones under them', async () => {
    const view = await mount();
    await go(CHAT.route, CHAT.params);
    await write(view, CHAT_BOX, 'One more thing');
    await back();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe(`One more thing\n\n${WORDS}`);
  });

  it('D5 refused for its key (409): told, the words are back, and Send makes a new key', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(httpError(409, { code: 'IDEMPOTENCY_KEY_REUSED' })));
    expect(alerts()).toHaveLength(1);
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await press(view, SEND);
    expect(out[1].key).not.toBe(out[0].key);
    expect(out[1].key).not.toBe('');
  });

  it('D6 sent after all: no word, and nothing comes back', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.ok({ message: { id: uuid(90), thread_id: `${WS}:t`, sender_user_id: mockUser.id, recipient_user_id: COACH, body: WORDS, created_at: AT, deleted: false } }));
    expect(alerts()).toEqual([]);
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('');
  });

  it('D7 the words come back until they are sent: leaving New message again, as they are or changed, keeps them', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await back();
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await write(view, BODY, 'Can we move Friday?');
    await back();
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('Can we move Friday?');
    await press(view, SEND);
    expect(out[1].body).toEqual({ body: 'Can we move Friday?' });
    expect(out[1].key).not.toBe(out[0].key); // other words, another send
    await write(view, BODY, '');
    await back();
    await answer((s) => s.ok({ message: { id: uuid(91), thread_id: `${WS}:t`, sender_user_id: mockUser.id, recipient_user_id: COACH, body: 'x', created_at: AT, deleted: false } }));
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('');
  });

  it('D8 signed out before the answer: nobody is told and nothing is kept', async () => {
    const view = await mount();
    await sendAndLeave(view);
    authEvents.emit('logout');
    await answer((s) => s.fail(NO_ANSWER));
    expect(alerts()).toEqual([]);
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('');
  });

  it('D9 (as before) a failure seen on the page: told once, the words stay in the box', async () => {
    const view = await mount();
    await go(DM.route, DM.params);
    await write(view, BODY, WORDS);
    await press(view, SEND);
    await answer((s) => s.fail(NO_ANSWER));
    expect(alerts()).toHaveLength(1);
    expect(await field(view, BODY)).toBe(WORDS);
  });
});

describe('COMMUNITY-C-M D: a first message that is sent', () => {
  it.each([['on the page', false], ['after Back', true]])('D13 sent %s: the message list no longer says "No conversations yet"', async (_name, leave) => {
    const view = await mount();
    await go('CommunityDmList');
    expect(await view.findByText('No conversations yet', {}, { timeout: 20_000 })).toBeTruthy();
    await go(DM.route, DM.params);
    await write(view, BODY, WORDS);
    await press(view, SEND);
    if (leave) await back();
    sentOne = true;
    await answer((s) => s.ok({ message: { id: uuid(90), thread_id: `${WS}:t`, sender_user_id: mockUser.id, recipient_user_id: COACH, body: WORDS, created_at: AT, deleted: false } }));
    expect(nav.getCurrentRoute()?.name).toBe('CommunityDmList');
    expect(view.queryByText('No conversations yet')).toBeNull();
    expect(view.queryByTestId('community-dmlist-empty-action')).toBeNull();
  });
});

describe('COMMUNITY-C-M D: the same for a post, a note on a challenge and a reply', () => {
  it('D10 a post that fails after Back: told, and New post holds its title and its words again, with the same key', async () => {
    const view = await mount();
    await go(POST.route, POST.params);
    await write(view, TITLE, 'Week 3 done');
    await write(view, BODY, 'Felt strong on the long run.');
    await press(view, SEND);
    await back();
    await answer((s) => s.fail(NO_ANSWER));
    expect(alerts()).toEqual([['Post not shared', expect.any(String)]]);
    await go(POST.route, POST.params);
    expect([await field(view, TITLE), await field(view, BODY)]).toEqual(['Week 3 done', 'Felt strong on the long run.']);
    await press(view, SEND);
    expect([out[1].body, out[1].key]).toEqual([out[0].body, out[0].key]);
  });

  it.each([
    ['D11 a note on a challenge', 'CommunityChallengeDetail', { challengeId: CHALLENGE }, 'community-challenge-composer', 'Not saved'],
    ['D12 a reply to a post', 'CommunityThread', { postId: THREAD }, 'community-thread-composer', 'Reply not sent'],
  ])('%s that fails after Back: told, and the box holds the words again, with the same key', async (_name, route, params, box, title) => {
    const view = await mount();
    await go(route, params);
    await write(view, `${box}-field`, 'Proud of you.');
    await press(view, `${box}-send`);
    await back();
    await answer((s) => s.fail(NO_ANSWER));
    expect(alerts()).toEqual([[title, expect.any(String)]]);
    await go(route, params);
    expect(await field(view, `${box}-field`)).toBe('Proud of you.');
    await press(view, `${box}-send`);
    expect([out[1].body, out[1].key]).toEqual([out[0].body, out[0].key]);
  });

  it.each([
    ['two notes on a challenge', 'CommunityChallengeDetail', { challengeId: CHALLENGE }, 'community-challenge-composer-field', 'community-challenge-composer-send',
      { comment: { id: uuid(92), challenge_id: CHALLENGE, author_user_id: mockUser.id, body: 'x', created_at: AT } }],
    ['two replies to a post', 'CommunityThread', { postId: THREAD }, 'community-thread-composer-field', 'community-thread-composer-send',
      { comment: { id: uuid(93), post_id: THREAD, author_user_id: mockUser.id, body: 'x', created_at: AT } }],
    ['two posts', POST.route, POST.params, BODY, SEND, { post: { id: uuid(94), workspace_id: WS, cohort_id: null, author_user_id: mockUser.id, title: 'x', body: 'x',
      scope: 'hall', type: 'text', pinned: false, created_at: AT, updated_at: AT, deleted: false } }],
  ])('D14 %s that both fail after Back: each comes back in its turn, with its own key', async (_name, route, params, box, send, saved) => {
    const view = await mount();
    for (const words of ['Proud of you.', 'Rest day tomorrow.']) {
      await go(route, params);
      if (box === BODY) await write(view, TITLE, 'Week 3');
      await write(view, box, words);
      await press(view, send);
      await back();
    }
    await act(async () => { out[0].fail(NO_ANSWER); });
    await answer((s) => s.fail(NO_ANSWER));
    expect(alerts()).toHaveLength(2);
    for (const n of [0, 1]) {
      await go(route, params);
      expect(await field(view, box)).toBe(['Proud of you.', 'Rest day tomorrow.'][n]);
      await press(view, send);
      expect([out[2 + n].body, out[2 + n].key]).toEqual([out[n].body, out[n].key]);
      await back();
      await answer((s) => s.ok(saved));
    }
    await go(route, params);
    expect(await field(view, box)).toBe('');
  });
});

describe('COMMUNITY-C-M E: words that wait stay on the phone', () => {
  it.each([['is open', false], ['has sent them again, before the answer', true]])('E1 the phone closes the app while New message %s: the words are there at the next start, with their key', async (_name, again) => {
    let view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    if (again) await press(view, SEND);
    view = await restart(view);
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await press(view, SEND);
    expect([out[out.length - 1].body, out[out.length - 1].key]).toEqual([out[0].body, out[0].key]);
    await answer((s) => s.ok(SENT));
    expect([...mockPhone.rows]).toEqual([]);
  });

  it('E2 cleared in New message, they are gone from the phone and from the chat at once', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await write(view, BODY, '');
    await settle();
    expect([...mockPhone.rows]).toEqual([]);
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe('');
  });

  it('E3 changed, sent, and failed after Back: only the changed words wait', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    await write(view, BODY, 'Can we move Friday?');
    await press(view, SEND);
    await back();
    await answer((s) => s.fail(NO_ANSWER));
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe('Can we move Friday?');
  });

  it('E19 a post sent once more, and failed after Back again, waits once: sent, it does not come back', async () => {
    const view = await mount();
    await go(POST.route, POST.params);
    await write(view, TITLE, 'Week 3');
    await write(view, BODY, WORDS);
    for (const visit of [0, 1]) {
      expect(await field(view, BODY)).toBe(WORDS);
      await press(view, SEND);
      await back();
      await answer((s) => s.fail(NO_ANSWER));
      expect(alerts()).toHaveLength(visit + 1);
      await go(POST.route, POST.params);
    }
    await press(view, SEND);
    await answer((s) => s.ok(POSTED));
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    await go(POST.route, POST.params);
    expect(await field(view, BODY)).toBe('');
    expect([...mockPhone.rows]).toEqual([]);
  });

  it('E20 words that wait, refused for their key on the open page: the next visit does not send with the spent key', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    await press(view, SEND);
    await answer((s) => s.fail(httpError(409, { code: 'IDEMPOTENCY_KEY_REUSED' })));
    await back();
    await go(DM.route, DM.params);
    await press(view, SEND);
    expect(out[2].body).toEqual(out[0].body);
    expect(out[2].key).not.toBe(out[0].key);
  });

  it('E4 a message that failed in the open chat stays in that chat: New message does not take it', async () => {
    const view = await mount();
    await go(CHAT.route, CHAT.params);
    await write(view, CHAT_BOX, WORDS);
    await press(view, 'community-dmthread-composer-send');
    await answer((s) => s.fail(NO_ANSWER));
    expect(await field(view, CHAT_BOX)).toBe(WORDS);
    await back();
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('');
    expect([...mockPhone.rows.values()].join()).toContain(WORDS);
    await back();
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe(WORDS);
  });

  it('E5 words typed before the phone has answered are never written over; the ones that wait keep waiting', async () => {
    let view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    view = await restart(view);
    const phone = held();
    mockPhone.slow = phone.until;
    await go(DM.route, DM.params);
    await write(view, BODY, 'Good morning');
    await phone.letGo();
    expect(await field(view, BODY)).toBe('Good morning');
    await back();
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
  });

  it('E6 New message left before the phone has answered: the words are there the next time', async () => {
    let view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    view = await restart(view);
    const phone = held();
    mockPhone.slow = phone.until;
    await go(DM.route, DM.params);
    await back();
    await phone.letGo();
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
  });

  it('E7 signed out while the phone is still reading what waits there: nothing is kept', async () => {
    const view = await mount();
    await sendAndLeave(view);
    const phone = held();
    mockPhone.slow = phone.until;
    await answer((s) => s.fail(NO_ANSWER));
    authEvents.emit('logout');
    await phone.letGo();
    expect([...mockPhone.rows]).toEqual([]);
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe('');
  });
});

describe('COMMUNITY-C-M E: a note sent once more', () => {
  it('E18 fails again while a new one is being typed: the new one stays in the box, the failed one waits for the next visit', async () => {
    const view = await mount();
    const [route, params, box] = ['CommunityChallengeDetail', { challengeId: CHALLENGE }, 'community-challenge-composer'];
    await go(route, params);
    await write(view, `${box}-field`, 'Proud of you.');
    await press(view, `${box}-send`);
    await back();
    await answer((s) => s.fail(NO_ANSWER));
    await go(route, params);
    await press(view, `${box}-send`);
    await write(view, `${box}-field`, 'Rest day');
    await answer((s) => s.fail(NO_ANSWER));
    expect(await field(view, `${box}-field`)).toBe('Rest day');
    await back();
    await go(route, params);
    expect(await field(view, `${box}-field`)).toBe('Proud of you.');
  });
});

describe('COMMUNITY-C-M E: a first message or a post that fails on the open page', () => {
  it.each<[string, { route: string; params: object }, unknown, boolean]>([
    ['a first message, no signal', DM, NO_ANSWER, true], ['a first message, refused for its key', DM, httpError(409), false],
    ['a post, no signal', POST, NO_ANSWER, true], ['a post, refused for its key', POST, httpError(409), false],
  ])('E8 %s, then Back: told once, and the words are back next time', async (_name, { route, params }, why, sameKey) => {
    const view = await mount();
    await go(route, params);
    if (route === POST.route && params === POST.params) await write(view, TITLE, 'Week 3');
    await write(view, BODY, WORDS);
    await press(view, SEND);
    await answer((s) => s.fail(why));
    await back();
    expect(alerts()).toHaveLength(1);
    await go(route, params);
    expect(await field(view, BODY)).toBe(WORDS);
    if (params === POST.params) expect(await field(view, TITLE)).toBe('Week 3');
    await press(view, SEND);
    expect(out[1].body).toEqual(out[0].body);
    expect(out[1].key === out[0].key).toBe(sameKey);
  });

  it.each([['failed words on the page', false], ['words that are sent once more, and fail after it', true]])('E9 signed out with %s: nothing is kept', async (_name, again) => {
    const view = await mount();
    await go(DM.route, DM.params);
    await write(view, BODY, WORDS);
    await press(view, SEND);
    await answer((s) => s.fail(NO_ANSWER));
    if (again) {
      await back();
      await go(DM.route, DM.params);
      await press(view, SEND);
    }
    authEvents.emit('logout');
    if (again) await answer((s) => s.fail(NO_ANSWER));
    await view.unmount();
    await settle();
    expect([...mockPhone.rows]).toEqual([]);
  });
});

describe('COMMUNITY-C-M E: signed out as New message is left', () => {
  it('E21 while the phone is still reading what waits there: the failed words are not kept', async () => {
    const view = await mount();
    await go(DM.route, DM.params);
    await write(view, BODY, WORDS);
    await press(view, SEND);
    await answer((s) => s.fail(NO_ANSWER));
    const phone = held();
    mockPhone.slow = phone.until;
    await back();
    authEvents.emit('logout');
    await phone.letGo();
    expect([...mockPhone.rows]).toEqual([]);
  });
});

describe('COMMUNITY-C-M E: an answer closes only its own page, and nothing is sent twice', () => {
  it.each<[string, { route: string; params: object }, unknown]>([
    ['a first message', DM, SENT],
    ['a post', POST, POSTED],
  ])('E10 %s is sent after a notice opened a chat over its page: the chat stays, the page beneath it goes', async (_name, { route, params }, saved) => {
    const view = await mount();
    await go('CommunityDmList');
    await go(route, params);
    if (params === POST.params) await write(view, TITLE, 'Week 3');
    await write(view, BODY, WORDS);
    await press(view, SEND);
    await go(CHAT.route, CHAT.params);
    await answer((s) => s.ok(saved));
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); }); // a published post says so for 300 ms
    expect(stack()).toEqual(['CommunityTab', 'CommunityDmList', 'CommunityDmThread']);
    await back();
    expect(nav.getCurrentRoute()?.name).toBe('CommunityDmList');
  });

  it('E11 the words are sent from the chat over New message: New message beneath it lets them go', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    expect(await field(view, BODY)).toBe(WORDS);
    await go(CHAT.route, CHAT.params);
    expect(await field(view, CHAT_BOX)).toBe(WORDS);
    await press(view, 'community-dmthread-composer-send');
    await answer((s) => s.ok(SENT));
    await back();
    expect(nav.getCurrentRoute()?.name).toBe('CommunityComposer');
    expect(await field(view, BODY)).toBe('');
    expect(view.getByTestId(SEND).props.accessibilityState.disabled).toBe(true);
  });

  it('E12 New message opened again while its words are on their way: once they are sent it holds nothing to send', async () => {
    const view = await mount();
    await sendAndLeave(view);
    await answer((s) => s.fail(NO_ANSWER));
    await go(DM.route, DM.params);
    await press(view, SEND);
    await back();
    await go(DM.route, DM.params);
    await answer((s) => s.ok(SENT));
    expect(await field(view, BODY)).toBe('');
    expect(view.getByTestId(SEND).props.accessibilityState.disabled).toBe(true);
  });

  it.each([['a second tap on Post sends nothing', true], ['Back, before the page closes itself, is one page back', false]])('E13 a published post: %s', async (_name, again) => {
    const view = await mount();
    await go('CommunityDmList');
    await go(POST.route, POST.params);
    await write(view, TITLE, 'Week 3');
    await write(view, BODY, WORDS);
    await press(view, SEND);
    await answer((s) => s.ok(POSTED));
    expect(view.getByText('Post published.')).toBeTruthy();
    if (again) await press(view, SEND);
    expect(out).toHaveLength(1);
    if (!again) await back();
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    expect(stack()).toEqual(['CommunityTab', 'CommunityDmList']);
  });
});

describe('COMMUNITY-C-M E: "nothing yet" is said only after a finished read', () => {
  const LIST = `/community/workspaces/${WS}/dms`;
  const NOTES = `/community/challenges/${CHALLENGE}/comments`;
  /** How often the page says that there is nothing. */
  const nothing = (view: View) => view.queryAllByText(/No conversations yet|No messages yet|No encouragement notes yet/).length;

  it.each([['answers', true], ['fails', false]])('E14 after a first message the list says nothing until its new read ends; the read %s', async (_name, good) => {
    const view = await mount();
    await go('CommunityDmList');
    expect(await view.findByText('No conversations yet', {}, { timeout: 20_000 })).toBeTruthy();
    await go(DM.route, DM.params);
    await write(view, BODY, WORDS);
    await press(view, SEND);
    const read = held();
    const threads = reads[LIST];
    sentOne = true;
    reads[LIST] = async () => { await read.until; if (good) return threads(); throw httpError(503); };
    await answer((s) => s.ok(SENT));
    expect(nav.getCurrentRoute()?.name).toBe('CommunityDmList');
    expect(nothing(view)).toBe(0);
    await read.letGo();
    expect(nothing(view)).toBe(0);
    expect(view.queryByTestId(good ? `dm-row-${WS}:t` : 'community-dmlist-threads-retry')).toBeTruthy();
  });

  it.each<[string, string, object, string, () => void, RegExp]>([
    ['the message list', 'CommunityDmList', {}, LIST, () => { sentOne = true; }, /^Active /],
    ['the notes of a challenge', 'CommunityChallengeDetail', { challengeId: CHALLENGE }, NOTES, () => {
      reads[NOTES] = () => ({ comments: [{ id: uuid(95), challenge_id: CHALLENGE, author_user_id: COACH, body: 'Keep going.', created_at: AT }], next_cursor: null });
    }, /^Keep going\.$/],
  ])('E15 %s, opened empty: back in front it is read again, and nothing is said while it is', async (_name, route, params, url, arrive, shows) => {
    const view = await mount();
    await go(route, params);
    expect(nothing(view)).toBeGreaterThan(0);
    await go('CommunityThread', { postId: THREAD });
    arrive();
    const [read, now] = [held(), reads[url]];
    reads[url] = async () => { await read.until; return now(); };
    await back();
    expect(nothing(view)).toBe(0);
    await read.letGo();
    expect(nothing(view)).toBe(0);
    expect(view.getByText(shows)).toBeTruthy();
  });

  it('E16 back in front with no signal: the conversations and a half-typed note stay', async () => {
    sentOne = true;
    const view = await mount();
    const down = () => { throw NO_ANSWER; };
    await go('CommunityDmList');
    await go('CommunityChallengeDetail', { challengeId: CHALLENGE });
    await write(view, 'community-challenge-composer-field', 'Proud of');
    await go('CommunityThread', { postId: THREAD });
    Object.assign(reads, { [LIST]: down, [NOTES]: down });
    await back();
    expect(await field(view, 'community-challenge-composer-field')).toBe('Proud of');
    await back();
    expect(view.getByTestId(`dm-row-${WS}:t`)).toBeTruthy();
  });

  it('E17 back in front for a person who is no longer let in: the conversations go', async () => {
    sentOne = true;
    const view = await mount();
    await go('CommunityDmList');
    expect(view.getByTestId(`dm-row-${WS}:t`)).toBeTruthy();
    await go('CommunityThread', { postId: THREAD });
    reads[LIST] = () => { throw httpError(403, { code: 'community.workspace.no_access' }); };
    await back();
    expect(view.queryByTestId(`dm-row-${WS}:t`)).toBeNull();
    expect(view.getByTestId('community-dmlist-threads-retry')).toBeTruthy();
  });
});

describe.only('mut4threads COMMUNITY-C-3-M: Messages when /community/me is read again and fails', () => {
  const cases = (answers: [string, number][], stay: boolean) => ['CommunityDmList', 'CommunitySpaces'].flatMap((route) => answers.map(([code, status]) => [route, code, status, stay] as const));
  it.each([
    ...cases([['no signal', 0], ['a fault', 503], ['too many requests', 429]], true),
    ...cases([...[...CLOSED_CODES].map((code): [string, number] => [code, 403]), ['signed out', 401], ['ACCOUNT_DELETED', 403], ['not there', 404], ['gone', 410]], false),
  ])('E22 %s, %s (%i): the conversations stay %s', async (route, code, status, stay) => {
    sentOne = true;
    const view = await mount();
    await go(route);
    if (route === 'CommunitySpaces') await press(view, 'space-tab-dms'); // the part of the Community tab, which hands in its own isError
    const shown = () => [`dm-row-${WS}:t`, 'community-dmlist-prereq-retry'].map((id) => !!view.queryByTestId(id));
    await view.findByTestId(`dm-row-${WS}:t`, {}, { timeout: 20_000 });
    reads['/community/me'] = () => { throw status ? httpError(status, { code }) : NO_ANSWER; };
    await act(async () => { await client.refetchQueries({ queryKey: ['community', 'me'] }); });
    await settle();
    expect(shown()).toEqual([stay, !stay]);
    expect(view.queryByText('No conversations yet')).toBeNull();
  });

  // Fix round 2: what the server closed stays closed without a signal, and opens with its first good answer.
  const ALL = { row: true, none: false, didNotLoad: false };
  const SHUT = { row: false, none: false, didNotLoad: true };
  const RETRIES = ['community-dmlist-prereq-retry', 'community-dmlist-threads-retry'];
  const list = (view: View) => ({ row: !!view.queryByTestId(`dm-row-${WS}:t`), none: !!view.queryByText('No conversations yet'), didNotLoad: RETRIES.some((id) => view.queryByTestId(id)) });
  const tryAgain = (view: View) => press(view, RETRIES.find((id) => view.queryByTestId(id)) as string);
  const enter = async (view: View, route: string) => { await go(route); if (route === 'CommunitySpaces') await press(view, 'space-tab-dms'); };
  const again = async (what: string) => { await act(async () => { await client.refetchQueries({ queryKey: ['community', what] }); }); await settle(); };
  const DMS = `/community/workspaces/${WS}/dms`;
  const down = () => { throw NO_ANSWER; };
  const open = async (route: string) => { sentOne = true; const view = await mount(); await enter(view, route); await view.findByTestId(`dm-row-${WS}:t`, {}, { timeout: 20_000 }); return view; };
  const FORMS = ['CommunityDmList', 'CommunitySpaces'];

  it.each(FORMS.flatMap((route) => ([[401, 'signed out'], [403, 'ACCOUNT_DELETED'], [403, 'community.workspace.no_access']] as const).map(([status, code]) => [route, status, code] as const)))(
    'E23 %s, /community/me refused (%i %s), then a minute without a signal: closed, also when it is left and opened again; the first good answer opens it', async (route, status, code) => {
      const view = await open(route);
      const me = reads['/community/me'];
      reads['/community/me'] = () => { throw httpError(status, { code }); };
      await again('me');
      const seen = [list(view)];
      reads['/community/me'] = down;
      await again('me');
      seen.push(list(view));
      await back();
      await again('me'); // the minute of the page beneath
      await enter(view, route);
      seen.push(list(view));
      expect(seen).toEqual([SHUT, SHUT, SHUT]);
      reads['/community/me'] = me;
      await again('me');
      expect(list(view)).toEqual(ALL);
    });

  it.each(FORMS)('E24 %s, the list itself refused, then no signal at all: closed by Try again too, and when it is left and opened again; the first good answer opens it', async (route) => {
    const view = await open(route);
    const [me, threads] = [reads['/community/me'], reads[DMS]];
    reads[DMS] = () => { throw httpError(404, { code: 'community.dm.not_found' }); };
    await again('dms');
    const seen = [list(view)];
    reads[DMS] = down; reads['/community/me'] = down;
    await again('me');
    await tryAgain(view);
    seen.push(list(view));
    await back();
    await enter(view, route);
    seen.push(list(view));
    expect(seen).toEqual([SHUT, SHUT, SHUT]);
    reads[DMS] = threads; reads['/community/me'] = me;
    await again('me');
    await tryAgain(view);
    expect(list(view)).toEqual(ALL);
  });

  it('E25 the list refused by an answer that closes nothing (404 alone), then no signal: the conversations stay, as before', async () => {
    const view = await open('CommunityDmList');
    const seen = [];
    for (const read of [() => { throw httpError(404); }, down]) { reads[DMS] = read; await again('dms'); seen.push(list(view)); }
    expect(seen).toEqual([ALL, ALL]);
  });

  it('E26 one read of /community/me with the tries of the app: refused, then no signal: the conversations go', async () => {
    const view = await open('CommunityDmList');
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 1 } });
    let tries = 0;
    reads['/community/me'] = () => { tries += 1; throw tries < 3 ? httpError(401) : NO_ANSWER; };
    await back();
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'me'] }); });
    await enter(view, 'CommunityDmList');
    await settle();
    expect([tries, list(view)]).toEqual([3, SHUT]);
  });

  it.each(FORMS)('E27 %s, refused, and the person signs in anew: the conversations are there with the first good answer', async (route) => {
    const view = await open(route);
    const me = reads['/community/me'];
    reads['/community/me'] = () => { throw httpError(401); };
    await again('me');
    expect(list(view)).toEqual(SHUT);
    await back();
    await act(async () => { await settleAndClearQueryCache(client); });
    reads['/community/me'] = me;
    await enter(view, route);
    await settle();
    expect(list(view)).toEqual(ALL);
  });
});
