/**
 * QUOTE-KEY-REOPEN-M (agent 203): a quoted Roman send that is still out, or answered "not ready yet", keeps its quote
 * with its send-once key in lib/chatDrafts, so after Back, a reopen or a restart "Replying to Roman" is back over the
 * same words and Send sends the same content under the same Idempotency-Key: the server replays the stored turn and
 * never stores the question twice (LS-953R2 B1's class, 6703511190; MERGE-UP 6776462509; LO-950R5 N4 6836164210).
 *
 * At the wire, as RomanQuoteSendOnce.wire.mergeup950 and RomanSendOnce: the real screen, hook and sendMessage; only
 * fetch and the session reads are stubbed. The fake server keeps one turn per key, as roman.controller.ts:297-311 does
 * at backend 9d0db7eb: a new key stores a turn; the same key and words replay it (its answer, or "not ready yet" while
 * it has none); other words under a kept key are a 409. A restart is the device copy alone: chatDrafts' module memory
 * is emptied (its sign-out sweep, chatDrafts.ts:54-60), the copy is put back, and the room mounts fresh; the copy is
 * read later (getString undefined, the AsyncStorage fallback) or at once (getString returning it, as native MMKV,
 * chatDrafts.ts:69-79). Android hold menu (Reply is a row in the sheet).
 */
import React from 'react';
import { AccessibilityInfo, Platform, Text, TextInput } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockDisk = new Map<string, string>();
let mockSyncRead = false;
jest.mock('../../../storage/mmkv', () => ({
  ...jest.requireActual('../../../storage/mmkv'),
  cacheStorage: {
    getString: (k: string) => (mockSyncRead ? mockDisk.get(k) : undefined),
    getStringAsync: async (k: string) => mockDisk.get(k),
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
  openOrResumeSession: async (surface: string) => ({ id: mockSessionId, surface, messageCount: 4 }),
  listMessages: (...a: unknown[]) => mockList(...a),
  deleteSession: jest.fn(),
}));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
let mockUser: { id: string; firstName: string } = { id: 'client-1', firstName: 'Maya' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children }: { children: React.ReactNode }) => children);

const RomanChatScreen = require('../RomanChatScreen').default;
const { authEvents } = require('../../../utils/authEvents');
const { romanChatsEvents } = require('../../settings/romanChatsEvents');
const { CHAT_DRAFT_KEY_PREFIX, useChatDraft } = require('../../../lib/chatDrafts');
const { ROMAN_HELD_NOT_READY } = require('../../../components/roman/romanVoice');
const { ROMAN_QUOTE_MAX, romanQuoteExcerpt, splitRomanQuote, withRomanQuote } = require('../../../components/roman/romanReply');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OLD_KEY = '4f1d2c3b-5a6e-4b7c-8d9e-0a1b2c3d4e5f';
const DRAFT = `${CHAT_DRAFT_KEY_PREFIX}client-1:roman`;

const REPLY = 'Keep Thursday easy: a 30-minute ride at a pace you could talk through.';
const REPLY_B = 'Saturday can take the hills once your legs are fresh.';
// Over 200 characters, with bold marks the excerpt drops: the strip and the send carry a cut, ellipsis-ended excerpt.
const LONG_REPLY = `**Keep Thursday easy.** ${'A 30-minute ride at a pace you could talk through, then ten minutes of easy stretching. '.repeat(4)}`;
const WORDS = 'Can I do it indoors?';
// Long enough that the quote shrinks to fit the 8000-character send cap (romanReply.ts:35-37).
const LONG_WORDS = `${'Plan the week around my shifts, please. '.repeat(196)}Thanks.`;
const QUOTED = withRomanQuote(REPLY, WORDS);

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

const INPUT = 'roman-composer-input';
const open = async (surface: 'client' | 'coach' = 'client') => {
  const r = await render(<RomanChatScreen surface={surface} />);
  await waitFor(() => expect(r.getByTestId('roman-message-r-1-reply')).toBeTruthy());
  return r;
};
type R = Awaited<ReturnType<typeof open>>;
const boxOf = (r: R): string => r.getByTestId(INPUT).props.value;
const quoting = (r: R): boolean => r.queryByText('Replying to Roman') != null;
const pick = async (r: R, id = 'r-1') => {
  await act(async () => { fireEvent(r.getByTestId(`roman-message-${id}-reply`), 'longPress'); });
  await act(async () => { fireEvent.press(r.getByLabelText('Reply')); });
  expect(quoting(r)).toBe(true);
};
const type = async (r: R, text: string) => { await fireEvent.changeText(r.getByTestId(INPUT), text); };
const sendFrom = async (r: R) => { await act(async () => { fireEvent.press(r.getByTestId('roman-composer-send')); }); };
const cancelReply = async (r: R) => { await act(async () => { fireEvent.press(r.getByLabelText('Cancel reply')); }); };
/** Let a send that settles in a closed room finish its device writes. */
const settle = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 30)); }); };
/** The device copy of the Roman box, parsed. */
const copy = (k = DRAFT): { text: string; failed?: Record<string, unknown> } | undefined => {
  const raw = mockDisk.get(k);
  return raw ? JSON.parse(raw) : undefined;
};
/** A restart: chatDrafts' memory goes (its sign-out sweep) and only the device copy is left. */
const restart = async () => {
  const kept = new Map(mockDisk);
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
  kept.forEach((v, k) => mockDisk.set(k, v));
};

/** Reply to Roman's answer r-1, type, Send. */
const quotedSend = async (r: R, words = WORDS) => {
  await pick(r);
  await type(r, words);
  await sendFrom(r);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
};


// Home's Roman stays open behind You's.
describe('LO1233 R: a reply to Roman sent over Home, Roman opened over You before the answer', () => {
  const both = async (words: string | null) => {
    first = 'hold';
    const a = await open();
    await quotedSend(a);
    const b = await open();
    await waitFor(() => expect(quoting(b)).toBe(true)); // the kept quote comes back over the same words
    if (words !== null) await type(b, words);
    await act(async () => { release?.('answer'); });
    await settle();
    return { a, b };
  };
  it('R1 the answer lands: no strip is left over an empty box, in either', async () => {
    const { a, b } = await both(null);
    expect({ boxes: [boxOf(a), boxOf(b)], strips: [quoting(a), quoting(b)] }).toEqual({ boxes: ['', ''], strips: [false, false] });
  });
  it('R2 so the next question typed over You is not sent as that old reply', async () => {
    const { b } = await both(null);
    await type(b, 'What about breakfast?');
    await sendFrom(b);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent(1).content).toBe('What about breakfast?');
  });
});

describe('LO1233 S: two rooms, plain words, every end of the first send', () => {
  it.each([['answer', 1], ['lost', 1], ['spent', 1]] as const)('S1 the first ends with %s: the next words stay, and go once under a key of their own', async (end, _n) => {
    first = 'hold';
    const a = await open();
    await type(a, WORDS);
    await sendFrom(a);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const b = await open();
    expect(boxOf(b)).toBe(WORDS);
    await type(b, 'And how much sleep do I need');
    await act(async () => { release?.(end); });
    await settle();
    expect([boxOf(a), boxOf(b)]).toEqual(['And how much sleep do I need', 'And how much sleep do I need']);
    await sendFrom(b);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent(1).content).toBe('And how much sleep do I need');
    expect(sent(1).key).not.toBe(sent(0).key);
    await waitFor(() => expect([boxOf(a), boxOf(b)]).toEqual(['', '']));
  });
  it('S2 Back while the first is out, reopened, next words typed: they stay when the answer lands', async () => {
    first = 'hold';
    const a = await open();
    await type(a, WORDS);
    await sendFrom(a);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await a.unmount();
    const b = await open();
    await type(b, 'Next one');
    await act(async () => { release?.('answer'); });
    await settle();
    expect(boxOf(b)).toBe('Next one');
    await b.unmount();
    expect(boxOf(await open())).toBe('Next one');
  });
  it('S3 Back while the first is out, reopened, nothing typed: the box is empty at the next opening', async () => {
    first = 'hold';
    const a = await open();
    await type(a, WORDS);
    await sendFrom(a);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await a.unmount();
    await act(async () => { release?.('answer'); });
    await settle();
    expect(boxOf(await open())).toBe('');
  });
});
