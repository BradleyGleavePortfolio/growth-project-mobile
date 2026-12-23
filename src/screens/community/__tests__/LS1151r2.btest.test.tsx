/**
 * LS-1151-r2 (review of growth-project-mobile#1151 at 13c715ac): three failing cases, one per finding.
 * C1. A first message is still out when the person writes one more in the open chat, and both fail: the chat's own words
 *     are gone (main gives them back).
 * C2. A note fails with large text and the keyboard up: the answer over the list is as tall as its words, so the note box
 *     and Send end behind the keyboard. The heights of the answer are those of the phone's own layout engine
 *     (react-native/ReactCommon/yoga, compiled and run on this page's drawn styles).
 * N1. A screen reader hears that there are no notes while the notes are still being read again.
 * Real: React Navigation, the pages, the hooks, lib/chatDrafts, lib/sendOnce. Stood in: HTTP, the theme, icons, storage,
 * realtime, the signed-in person. Fictional people.
 */
import React from 'react';
import { AccessibilityInfo, Alert, StyleSheet, Text } from 'react-native';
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

const CHAT_SEND = 'community-dmthread-composer-send';
const NOTES = `/community/challenges/${CHALLENGE}/comments`;
const NOTE = 'community-challenge-composer';

describe('C1: two messages to the same person that are out together and both fail', () => {
  it.each([['the first one fails first', [0, 1]], ['the second one fails first', [1, 0]]] as [string, number[]][])('a first message, Back, one more from the open chat, %s: the box holds both', async (_name, order) => {
    const view = await mount();
    await sendAndLeave(view);
    await go(CHAT.route, CHAT.params);
    await write(view, CHAT_BOX, 'And Monday too?');
    await press(view, CHAT_SEND);
    expect(out).toHaveLength(2);
    for (const n of order) { await act(async () => { out[n].fail(NO_ANSWER); }); await settle(); }
    expect(alerts()).toHaveLength(2);
    const box = await field(view, CHAT_BOX);
    expect(box).toContain(WORDS);
    expect(box).toContain('And Monday too?');
  });
});

describe('C2: a note that failed, the keyboard up: the box and Send stay above it', () => {
  // [phone, window height, top inset, keyboard, text size, the bar, the answer's own height for its words]
  const PHONES: [string, number, number, number, number, number, number, unknown][] = [
    ['360 by 640, text at 200, server problem', 640, 24, 252, 2, 66, 305, httpError(503)],
    ['375 by 667, text at 200, server problem', 667, 20, 260, 2, 66, 305, httpError(503)],
    ['390 by 844, text at 200, server problem', 844, 47, 336, 2, 66, 305, httpError(503)],
    ['360 by 640, text at 130, words refused with the 911 / 988 line', 640, 24, 252, 1.3, 60, 180, httpError(422, { code: 'community.content.rejected', crisis_flag: true })],
    ['360 by 640, text at 130, no signal (holds today)', 640, 24, 252, 1.3, 60, 63, NO_ANSWER],
  ];
  it.each(PHONES)('%s', async (_name, height, top, keyboard, _text, bar, words, why) => {
    const view = await mount();
    await go('CommunityChallengeDetail', { challengeId: CHALLENGE });
    await write(view, `${NOTE}-field`, 'A long note, so the box is at its greatest height.');
    await press(view, `${NOTE}-send`);
    await answer((s) => s.fail(why));
    // Nothing between the bar and the keyboard gives way but the list, so the rest has to fit: the bar, the answer
    // (as tall as its words, or as its own greatest height) and the box at its greatest height with its bar.
    let node: ReturnType<View['getByTestId']> | null = view.getByTestId('community-challenge-action-error');
    const page = view.getByTestId('community-challenge-detail-screen');
    let most = Infinity;
    while (node && node !== page) {
      const { maxHeight } = (StyleSheet.flatten(node.props.style) ?? {}) as { maxHeight?: number };
      if (typeof maxHeight === 'number') most = Math.min(most, (maxHeight * height) / 1334); // the test window is 1334 high
      node = node.parent;
    }
    const box = StyleSheet.flatten(view.getByTestId(`${NOTE}-field`).props.style) as { maxHeight: number };
    const dock = StyleSheet.flatten(view.getByTestId(NOTE).props.style) as { paddingVertical: number };
    const ends = top + bar + 8 + Math.min(words, most) + box.maxHeight + 2 * dock.paddingVertical;
    expect(ends).toBeLessThanOrEqual(height - keyboard);
  });
});

describe('N1: nothing yet is not said to a screen reader while the notes are read again', () => {
  it('a challenge opened again with an old empty read on the phone', async () => {
    const said: string[] = [];
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation((words: string) => { said.push(words); });
    const view = await mount();
    await go('CommunityChallengeDetail', { challengeId: CHALLENGE });
    await back();
    said.length = 0;
    const read = held();
    reads[NOTES] = async () => { await read.until; return { comments: [{ id: uuid(95), challenge_id: CHALLENGE, author_user_id: COACH, body: 'Keep going.', created_at: AT }], next_cursor: null }; };
    await go('CommunityChallengeDetail', { challengeId: CHALLENGE });
    expect(said).toEqual([]);
    await read.letGo();
    expect(view.getByText('Keep going.')).toBeTruthy();
    expect(said).toEqual(['Encouragement notes loaded, 1 item']);
  });
});
