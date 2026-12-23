/**
 * COMMUNITY-C-M (LS-1132 C1): a message, a post or a note whose send fails after the person tapped Back is not lost without
 * a word. The person is told, wherever the app is now, and the words are back where they were written (a first message
 * also in the chat with that person) with their send-once key, until they are sent. Nothing is kept or told after a
 * sign-out, and a failure seen on the page itself behaves as before.
 * Real: React Navigation, the pages, the hooks, lib/chatDrafts, lib/sendOnce. Stood in: HTTP, the theme, icons, storage,
 * realtime, the signed-in person. Fictional people.
 */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CommonActions, createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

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
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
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
import CommunityThreadScreen from '../CommunityThreadScreen';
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

beforeEach(async () => {
  authEvents.emit('logout');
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
