/**
 * REFINE-988 (agent 203, fix round 1 on m#988): the reopened room's focus and scroll, as this round decided them
 * (notes handoffs/op-203/notes/REFINE-988.md on op203/notes-refine-988). No behaviour changes: these pin main's rules.
 * - Focus (decision a, REC "no focus on reopen"): a reopened room that brings "Replying to Roman" back over the kept
 *   words leaves the box unfocused (no autoFocus, nothing focused), so the keyboard does not rise on every reopen; the
 *   person taps the box, as in the approved Q1.
 * - Scroll (decision b, REC "keep main's rule"): the reopened thread goes to its newest turn by main's scrollToLatest
 *   (RomanChatScreen.tsx:273-288, :647); the restore adds no scroll of its own (no scroll to the quoted answer).
 * Setup copied from RomanQuoteKeyReopen.test.tsx (the real screen, hook and sendMessage; fetch and the session reads
 * stubbed; the fake server keeps one turn per key; a restart is the device copy alone).
 */
import React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockDisk = new Map<string, string>();
let mockSyncRead = false;
// C5 (LS-988R1): hold the device read or the session open, to pin which arrives first after a restart.
let mockReadGate: Promise<void> | null = null;
let mockOpenGate: Promise<void> | null = null;
jest.mock('../../../storage/mmkv', () => ({
  ...jest.requireActual('../../../storage/mmkv'),
  cacheStorage: {
    getString: (k: string) => (mockSyncRead ? mockDisk.get(k) : undefined),
    getStringAsync: async (k: string) => {
      if (mockReadGate) await mockReadGate;
      return mockDisk.get(k);
    },
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock('../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../services/accountBinding', () => ({
  ...jest.requireActual('../../../services/accountBinding'),
  captureAccountBinding: async () => null,
}));
const mockList = jest.fn();
let mockSessionId = 'sess-1';
jest.mock('../../../api/romanApi', () => ({
  ...jest.requireActual('../../../api/romanApi'),
  openOrResumeSession: async (surface: string) => {
    if (mockOpenGate) await mockOpenGate;
    return { id: mockSessionId, surface, messageCount: 4 };
  },
  listMessages: (...a: unknown[]) => mockList(...a),
  deleteSession: jest.fn(),
}));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
let mockUser: { id: string; firstName: string } = { id: 'client-1', firstName: 'Maya' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children }: { children: React.ReactNode }) => children);

const RomanChatScreen = require('../RomanChatScreen').default;
const PageInTwoTabs = require('../../../navigation/PageInTwoTabs').default;
const { NavigationContainer, createNavigationContainerRef } = require('@react-navigation/native');
const { createNativeStackNavigator } = require('@react-navigation/native-stack');
const { createBottomTabNavigator } = require('@react-navigation/bottom-tabs');
const { authEvents } = require('../../../utils/authEvents');
const { CHAT_DRAFT_KEY_PREFIX } = require('../../../lib/chatDrafts');
const { ROMAN_HELD_NOT_READY } = require('../../../components/roman/romanVoice');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DRAFT = `${CHAT_DRAFT_KEY_PREFIX}client-1:roman`;

const REPLY = 'Keep Thursday easy: a 30-minute ride at a pace you could talk through.';
const REPLY_B = 'Saturday can take the hills once your legs are fresh.';
const WORDS = 'Can I do it indoors?';

// The server's page is newest first; useRomanChat turns it around.
const page = (reply = REPLY) => ({
  messages: [
    { id: 'r-2', role: 'assistant', content: REPLY_B, interrupted: false, createdAt: '2026-11-06T10:01:05Z' },
    { id: 'u-2', role: 'user', content: 'And the weekend?', interrupted: false, createdAt: '2026-11-06T10:01:00Z' },
    { id: 'r-1', role: 'assistant', content: reply, interrupted: false, createdAt: '2026-11-06T10:00:05Z' },
    { id: 'u-1', role: 'user', content: 'Swap my Thursday run for a ride?', interrupted: false, createdAt: '2026-11-06T10:00:00Z' },
  ],
  nextCursor: null,
});

const realOS = Platform.OS;
beforeAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }));
afterAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }));

// ---- The fake server: one turn per key. ----
const DONE = (text: string) => `data: {"type":"delta","text":"${text}"}\n\ndata: {"type":"done","text":"${text}","messageId":"m-reply-9","interrupted":false}\n\n`;
const PENDING_FRAME = 'event: error\ndata: {"code":"ROMAN_REPLY_PENDING","message":"Roman is not available right now."}\n\n';
const NO_REPLY_FRAME = 'event: error\ndata: {"code":"ROMAN_UNAVAILABLE","message":"Roman is not available right now."}\n\n';
const REUSED_409 = '{"error":"conflict","code":"IDEMPOTENCY_KEY_REUSED"}';
const ANSWER = DONE('Yes, the trainer works.');
type Turn = { content: string; answered: boolean };
/** How the first new key is met: answered; "not ready yet"; held (the 200 came, the body has not); no connection. */
type First = 'answer' | 'pending' | 'hold' | 'offline';
/** How a held first send ends: answered; the connection lost (the key is kept); a coded frame (the key is spent). */
type End = 'answer' | 'lost' | 'spent';
const turns = new Map<string, Turn>();
let first: First = 'answer';
let release: ((end: End) => void) | null = null;

const respond = (status: number, body: string | Promise<string>): Response => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  text: () => Promise.resolve(body),
} as unknown as Response);

const realFetch = global.fetch;
const fetchMock = jest.fn(async (_url: string, init: RequestInit): Promise<Response> => {
  const key = (init.headers as Record<string, string>)['Idempotency-Key'];
  const content = (JSON.parse(String(init.body)) as { content: string }).content;
  const kept = turns.get(key);
  if (kept) {
    if (kept.content !== content) return respond(409, REUSED_409);
    return respond(200, kept.answered ? ANSWER : PENDING_FRAME);
  }
  const how: First = turns.size === 0 ? first : 'answer';
  if (how === 'offline') throw new TypeError('Network request failed');
  const turn: Turn = { content, answered: false };
  turns.set(key, turn);
  if (how === 'answer') {
    turn.answered = true;
    return respond(200, ANSWER);
  }
  if (how === 'pending') return respond(200, PENDING_FRAME);
  const body = new Promise<string>((resolve, reject) => {
    release = (end) => {
      if (end === 'answer') {
        turn.answered = true;
        resolve(ANSWER);
      } else if (end === 'spent') resolve(NO_REPLY_FRAME);
      else reject(new TypeError('Connection lost after the turn was stored'));
    };
  });
  body.catch(() => undefined);
  return respond(200, body);
});

/** Send `n` at the wire: its words (the whole body) and its key (a v4 uuid header, never missing). */
const sent = (n: number): { content: string; key: string } => {
  const init = fetchMock.mock.calls[n][1];
  const headers = init.headers as Record<string, string>;
  const body = JSON.parse(String(init.body)) as Record<string, unknown>;
  expect(Object.keys(body)).toEqual(['content']);
  expect(headers['Idempotency-Key']).toEqual(expect.stringMatching(UUID));
  return { content: String(body.content), key: headers['Idempotency-Key'] };
};

beforeEach(async () => {
  turns.clear();
  first = 'answer';
  release = null;
  mockSyncRead = false;
  mockReadGate = null;
  mockOpenGate = null;
  mockSessionId = 'sess-1';
  mockUser = { id: 'client-1', firstName: 'Maya' };
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  mockList.mockReset().mockResolvedValue(page());
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
});
afterEach(async () => {
  // A held first send that a test left out ends here, so no request outlives its test.
  await act(async () => { release?.('lost'); });
  await settle();
  global.fetch = realFetch;
  jest.restoreAllMocks();
});


const settle: () => Promise<void> = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 40)); }); };
const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const Blank = () => null;
/** As ClientNavigator holds Roman in Home and in You. */
const Holder = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="First" component={Blank} />
    <Stack.Group screenLayout={(page: Record<string, unknown>) => <PageInTwoTabs {...page} />}>
      <Stack.Screen name="RomanChat">{() => <RomanChatScreen surface="client" />}</Stack.Screen>
    </Stack.Group>
  </Stack.Navigator>
);
const INPUT = 'roman-composer-input';
async function app() {
  const nav = createNavigationContainerRef();
  const view = await render(
    <NavigationContainer ref={nav}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="Home" component={Holder} />
        <Tabs.Screen name="MoreTab" component={Holder} />
      </Tabs.Navigator>
    </NavigationContainer>,
  );
  const go = async (tab: string) => { await act(async () => { nav.navigate(tab, { screen: 'RomanChat', initial: false }); }); await settle(); };
  return { nav, view, go };
}
/** The box on screen (the one behind another tab is hidden from queries). */
const boxes = (view: Awaited<ReturnType<typeof render>>) => view.getAllByTestId(INPUT, { includeHiddenElements: true });

it('LS-1193: a question is out from Roman over Home; the next words typed in Roman over You stay when the answer comes', async () => {
  first = 'hold';
  const { view, go } = await app();
  await go('Home');
  await fireEvent.changeText(boxes(view)[0], 'How long should I rest?');
  await act(async () => { fireEvent.press(view.getByTestId('roman-composer-send')); });
  await settle();
  await go('MoreTab');
  expect(boxes(view)).toHaveLength(2);
  const you = boxes(view)[1];
  // eslint-disable-next-line no-console
  console.log('LS-1193 box in You while the question is out:', JSON.stringify(you.props.value), 'editable', you.props.editable);
  await fireEvent.changeText(boxes(view)[1], 'And what about my kn');
  await act(async () => { release?.('answer'); release = null; });
  await settle();
  expect(boxes(view)[1].props.value).toBe('And what about my kn');
});

it('LS-1193: half a sentence for Roman typed over Home is there over You, and back over Home', async () => {
  const { view, go } = await app();
  await go('Home');
  await fireEvent.changeText(boxes(view)[0], 'Can I swap Thu');
  await go('MoreTab');
  expect(boxes(view).map((b) => b.props.value)).toEqual(['Can I swap Thu', 'Can I swap Thu']);
  await fireEvent.changeText(boxes(view)[1], 'Can I swap Thursday');
  await go('Home');
  expect(boxes(view).map((b) => b.props.value)).toEqual(['Can I swap Thursday', 'Can I swap Thursday']);
});
