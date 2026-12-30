/**
 * ROMAN-CHAT-CLEAR-M. The owner (#DYN-E90, point 3): "The in app roman chat - the suggested chats dont go away, and
 * while roman thinks the text box stays full of the message sent and freezes".
 *
 * At the wire, as RomanSendOnce and RomanQuoteKeyReopen: the real screen, hook and sendMessage; only fetch and the
 * session reads are stubbed. The fake server keeps one turn per key and its list shows what it stored, so a message
 * that is lost or stored twice shows here. A restart is the device copy alone (chatDrafts' memory is emptied).
 */
import React from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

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
  openOrResumeSession: async (surface: string) => ({ id: mockSessionId, surface, messageCount: 0 }),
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
const { CHAT_DRAFT_KEY_PREFIX } = require('../../../lib/chatDrafts');
const { ROMAN_HELD_NO_ANSWER, ROMAN_HELD_NOT_READY, ROMAN_QUICK_STARTS, ROMAN_ROOM_FOOTER } = require('../../../components/roman/romanVoice');
const { withRomanQuote } = require('../../../components/roman/romanReply');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DRAFT = `${CHAT_DRAFT_KEY_PREFIX}client-1:roman`;
const BACK_IN_BOX = 'That did not go through. Your words are still in the box.';
const TAP_AGAIN = 'That did not go through. Tap Send again.';
const FIRST = 'How should I warm up?';
const NEXT = 'And what about my knee?';
const REPLY = 'Keep Thursday easy: a 30-minute ride at a pace you could talk through.';
const REPLY_B = 'Saturday can take the hills once your legs are fresh.';
const QUOTED = withRomanQuote(REPLY, FIRST);

const realOS = Platform.OS;
beforeAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }));
afterAll(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }));

// ---- The fake server: one turn per key; its list shows every turn it stored. ----
type Row = { id: string; role: 'user' | 'assistant'; content: string; interrupted: boolean; createdAt: string };
/**
 * How a send is met: answered; "not ready yet"; stored without an answer (the key is spent); no connection (nothing
 * stored); refused as wrong (400, the key is spent); asked to wait (429); still on its way (`way`: nothing stored
 * yet; `thinking`: stored, Roman has not answered).
 */
type How = 'answer' | 'pending' | 'spent' | 'offline' | 'bad' | 'wait' | 'way' | 'thinking';
/** How a held send ends: answered; no connection; refused as wrong (400, only before it is stored). */
type End = 'answer' | 'lost' | 'bad';
let rows: Row[] = [];
let plan: How[] = [];
let release: ((end: End) => void) | null = null;
const turns = new Map<string, { content: string; answered: boolean }>();
const row = (role: Row['role'], content: string): void => {
  rows.push({ id: `${role === 'user' ? 'u' : 'r'}-${rows.length + 1}`, role, content, interrupted: false, createdAt: '2026-11-06T10:00:00Z' });
};
const ANSWER = 'Five easy minutes first.';
const DONE = `data: {"type":"delta","text":"${ANSWER}"}\n\ndata: {"type":"done","text":"${ANSWER}","messageId":"m-9","interrupted":false}\n\n`;
const frame = (code: string) => `event: error\ndata: {"code":"${code}","message":"Roman is not available right now."}\n\n`;
const respond = (status: number, body: string | Promise<string>): Response => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  text: () => Promise.resolve(body),
} as unknown as Response);
const REFUSED = '{"message":"content must be a string"}';
const LOST = () => new TypeError('Network request failed');

const realFetch = global.fetch;
const fetchMock = jest.fn(async (_url: string, init: RequestInit): Promise<Response> => {
  const key = (init.headers as Record<string, string>)['Idempotency-Key'];
  const content = (JSON.parse(String(init.body)) as { content: string }).content;
  const how = plan.shift() ?? 'answer';
  const store = (answered: boolean) => {
    const kept = turns.get(key);
    if (kept && kept.content !== content) throw new Error(`other words under a kept key: ${content}`);
    if (!kept) row('user', content);
    if (answered && !kept?.answered) row('assistant', ANSWER);
    turns.set(key, { content, answered: answered || kept?.answered === true });
  };
  if (how === 'offline') throw LOST();
  if (how === 'bad') return respond(400, REFUSED);
  if (how === 'wait') return respond(429, '{"message":"Too many requests"}');
  if (how === 'way') {
    return new Promise<Response>((resolve, reject) => {
      release = (end) => {
        if (end === 'lost') { reject(LOST()); return; }
        if (end === 'bad') { resolve(respond(400, REFUSED)); return; }
        store(true);
        resolve(respond(200, DONE));
      };
    });
  }
  if (how === 'thinking') {
    store(false);
    const body = new Promise<string>((resolve, reject) => {
      release = (end) => {
        if (end === 'lost') { reject(LOST()); return; }
        store(true);
        resolve(DONE);
      };
    });
    body.catch(() => undefined);
    return respond(200, body);
  }
  store(how === 'answer');
  if (how === 'pending') return respond(200, frame('ROMAN_REPLY_PENDING'));
  if (how === 'spent') return respond(200, frame('ROMAN_UNAVAILABLE'));
  return respond(200, DONE);
});

/** Send `n` at the wire: its words and its key (a v4 uuid header, never missing). */
const sent = (n: number): { content: string; key: string } => {
  const init = fetchMock.mock.calls[n][1];
  const headers = init.headers as Record<string, string>;
  expect(headers['Idempotency-Key']).toEqual(expect.stringMatching(UUID));
  return { content: (JSON.parse(String(init.body)) as { content: string }).content, key: headers['Idempotency-Key'] };
};
/** How many times the server stored these words. */
const stored = (words: string): number => rows.filter((r) => r.role === 'user' && r.content === words).length;

/** Lets what was asked end: the send, its device writes and the list read after it. */
const quiet = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise<void>((done) => { setImmediate(done); }); }); };
const answerNow = async (end: End = 'answer') => { await act(async () => { release?.(end); }); release = null; await quiet(); };

beforeEach(async () => {
  turns.clear();
  rows = [];
  plan = [];
  release = null;
  mockSyncRead = false;
  mockSessionId = 'sess-1';
  mockUser = { id: 'client-1', firstName: 'Maya' };
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  mockList.mockReset().mockImplementation(async () => ({ messages: [...rows].reverse(), nextCursor: null }));
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
});
afterEach(async () => {
  await answerNow('lost');
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

const INPUT = 'roman-composer-input';
const open = async (surface: 'client' | 'coach' = 'client') => {
  const r = await render(<RomanChatScreen surface={surface} />);
  await waitFor(() => expect(r.getByTestId(INPUT)).toBeTruthy());
  await quiet();
  return r;
};
type R = Awaited<ReturnType<typeof open>>;
const box = (r: R): string => r.getByTestId(INPUT).props.value;
/** The bubbles of the client with these words (a quoted one shows its own words under the quote). */
const bubbles = (r: R, words = FIRST): number => r.queryAllByText(words).length;
const chips = (r: R): number => ROMAN_QUICK_STARTS.filter((_: string, i: number) => r.queryByTestId(`roman-quick-start-${i}`) != null).length;
const card = (r: R): string | null => r.queryByTestId('roman-send-error-line')?.props.children ?? null;
const quoting = (r: R): boolean => r.queryByText('Replying to Roman') != null;
const type = async (r: R, text: string) => { await fireEvent.changeText(r.getByTestId(INPUT), text); };
const press = async (r: R, id: string) => { await act(async () => { fireEvent.press(r.getByTestId(id)); }); await quiet(); };
const tapSend = (r: R) => press(r, 'roman-composer-send');
const say = async (r: R, words: string) => { await type(r, words); await tapSend(r); };
const sendOff = (r: R): boolean => r.getByTestId('roman-composer-send').props.accessibilityState.disabled;
const pick = async (r: R, n = 1) => {
  await act(async () => { fireEvent(r.getByTestId(`roman-message-r-${n}-reply`), 'longPress'); });
  await act(async () => { fireEvent.press(r.getByLabelText('Reply')); });
  expect(quoting(r)).toBe(true);
};
/** A restart: chatDrafts' memory goes (its sign-out sweep) and only the device copy is left. */
const restart = async (r: R) => {
  await quiet();
  await r.unmount();
  const kept = new Map(mockDisk);
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
  kept.forEach((v, k) => mockDisk.set(k, v));
};

describe('the owner: "while roman thinks the text box stays full of the message sent and freezes"', () => {
  it.each(['client', 'coach'] as const)('%s: after Send the box is empty at once and takes the next words; the answer leaves them', async (surface) => {
    plan = ['way'];
    const r = await open(surface);
    await say(r, FIRST);
    expect(box(r)).toBe('');
    expect(bubbles(r)).toBe(1);
    expect(r.getByTestId('roman-typing')).toBeTruthy();
    expect(r.getByTestId(INPUT).props.editable).toBe(true);
    await type(r, NEXT);
    expect(box(r)).toBe(NEXT);
    expect(sendOff(r)).toBe(true); // one request at a time
    await answerNow();
    expect(box(r)).toBe(NEXT);
    expect(bubbles(r)).toBe(1);
    expect(r.getByText(ANSWER)).toBeTruthy();
    expect(sendOff(r)).toBe(false);
    await tapSend(r);
    expect([stored(FIRST), stored(NEXT)]).toEqual([1, 1]);
    expect(sent(1).key).not.toBe(sent(0).key);
    expect(box(r)).toBe('');
  });

  it('a second tap before the page is drawn again sends nothing more and brings nothing back', async () => {
    plan = ['way'];
    const r = await open();
    await type(r, FIRST);
    const button = r.getByTestId('roman-composer-send');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    await quiet();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(box(r)).toBe('');
    await answerNow();
    expect([box(r), stored(FIRST)]).toEqual(['', 1]);
  });

  it('the same words typed again while Roman thinks are the next message, not the first one', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, 'Yes');
    await type(r, 'Yes');
    await answerNow();
    expect(box(r)).toBe('Yes');
    await tapSend(r);
    expect(stored('Yes')).toBe(2);
    expect(sent(1).key).not.toBe(sent(0).key);
  });
});

describe('the owner: "the suggested chats dont go away"', () => {
  it('a new chat shows four; the first Send takes them away, also after the answer and when the chat opens again', async () => {
    plan = ['way'];
    const r = await open();
    expect(chips(r)).toBe(4);
    await say(r, FIRST);
    expect(chips(r)).toBe(0);
    await answerNow();
    expect(chips(r)).toBe(0);
    expect(r.getByText(ROMAN_ROOM_FOOTER)).toBeTruthy();
    await r.unmount();
    const again = await open();
    expect(chips(again)).toBe(0);
    await again.unmount();
    rows = []; // a new, empty chat
    mockSessionId = 'sess-2';
    expect(chips(await open())).toBe(4);
  });

  it('a loading chat shows none, and no box', async () => {
    mockList.mockReturnValue(new Promise(() => undefined));
    const r = await render(<RomanChatScreen surface="client" />);
    await quiet();
    expect(chips(r)).toBe(0);
    expect(r.queryByTestId('roman-quick-starts')).toBeNull();
  });

  it('a tapped suggestion stands in the chat and all four go; words typed before stay in the box', async () => {
    plan = ['way'];
    const r = await open();
    await type(r, NEXT);
    await press(r, 'roman-quick-start-0');
    expect(bubbles(r, ROMAN_QUICK_STARTS[0])).toBe(1);
    expect(chips(r)).toBe(0);
    expect(box(r)).toBe(NEXT);
    await answerNow();
    expect([chips(r), box(r), stored(ROMAN_QUICK_STARTS[0])]).toEqual([0, NEXT, 1]);
  });

  it('a first Send that did not go through leaves the chat empty: the four are back', async () => {
    plan = ['offline'];
    const r = await open();
    await say(r, FIRST);
    expect([box(r), card(r), chips(r)]).toEqual([FIRST, BACK_IN_BOX, 4]);
  });
});

describe('it did not go through', () => {
  it('with an empty box the words are back, and Send sends them once with the same key', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    expect(box(r)).toBe('');
    await answerNow('lost');
    expect([box(r), card(r), bubbles(r)]).toEqual([FIRST, BACK_IN_BOX, 0]);
    await tapSend(r);
    expect(sent(1)).toEqual(sent(0));
    expect([box(r), card(r), stored(FIRST)]).toEqual(['', null, 1]);
  });

  it('a key the server refused is not used again; the words still come back', async () => {
    plan = ['bad'];
    const r = await open();
    await say(r, FIRST);
    expect([box(r), card(r)]).toEqual([FIRST, BACK_IN_BOX]);
    await press(r, 'roman-send-retry');
    expect(sent(1).content).toBe(FIRST);
    expect(sent(1).key).not.toBe(sent(0).key);
    expect([box(r), stored(FIRST)]).toEqual(['', 1]);
  });

  it.each([['no connection', 'lost', true], ['a key the server refused', 'bad', false]] as const)(
    'with other words in the box (%s): they stay, the card sends the first words, then the typed words go on their own',
    async (_why, end, sameKey) => {
      plan = ['way'];
      const r = await open();
      await say(r, FIRST);
      await type(r, NEXT);
      await answerNow(end);
      expect([box(r), card(r)]).toEqual([NEXT, TAP_AGAIN]);
      await type(r, `${NEXT} It clicks.`);
      expect(card(r)).toBe(TAP_AGAIN); // typing on never takes the card with the words away
      await press(r, 'roman-send-retry');
      expect(sent(1).content).toBe(FIRST);
      expect(sent(1).key === sent(0).key).toBe(sameKey);
      expect([box(r), card(r)]).toEqual([`${NEXT} It clicks.`, null]);
      await tapSend(r);
      expect(sent(2).content).toBe(`${NEXT} It clicks.`);
      expect(sent(2).key).not.toBe(sent(0).key);
      expect([stored(FIRST), stored(`${NEXT} It clicks.`), box(r)]).toEqual([1, 1, '']);
    },
  );

  it('the typed words may go first: the card is back after them and still sends the first words, same key', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await answerNow('lost');
    await tapSend(r);
    expect(sent(1).content).toBe(NEXT);
    expect([box(r), card(r)]).toEqual(['', TAP_AGAIN]);
    await press(r, 'roman-send-retry');
    expect(sent(2)).toEqual(sent(0));
    expect([card(r), stored(FIRST), stored(NEXT)]).toEqual([null, 1, 1]);
  });

  it('kept words the server had stored after all: the next list shows them, and the card goes', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await answerNow('lost');
    row('user', FIRST);
    row('assistant', ANSWER);
    await tapSend(r);
    expect([bubbles(r), card(r), box(r)]).toEqual([1, null, '']);
  });

  it('Roman asks to wait while other words are in the box: the card can still send the first ones', async () => {
    plan = ['way', 'wait'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await answerNow('lost');
    await press(r, 'roman-send-retry');
    expect(card(r)).toMatch(/^A moment, if you would\./);
    expect(box(r)).toBe(NEXT);
    await press(r, 'roman-send-retry');
    expect(sent(2)).toEqual(sent(0));
    expect([card(r), box(r), stored(FIRST)]).toEqual([null, NEXT, 1]);
  });
});

/** DECISION 8200534840, LS B1 and C1 of both seats; the seat's own three cases are in RomanChatClear.ls1.test.tsx. */
describe('the card keeps its words beside others, and Send again sends exactly those', () => {
  /** More than one page: `words` were said at the very beginning, and the list gives the newest 30 first. */
  const longChat = (words: string, turns: number) => {
    row('user', words);
    row('assistant', ANSWER);
    for (let i = 0; i < turns; i += 1) { row('user', `Question ${i}`); row('assistant', `Answer ${i}`); }
    mockList.mockImplementation(async (_id: string, o: { cursor?: string }) => {
      const from = Number(o.cursor ?? 0);
      const all = [...rows].reverse();
      return { messages: all.slice(from, from + 30), nextCursor: from + 30 < all.length ? String(from + 30) : null };
    });
  };
  /** "Not ready yet", the next words typed, and a Send again that found no connection. */
  const askedAgainInVain = async () => {
    plan = ['pending', 'offline'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await press(r, 'roman-send-retry');
    expect([box(r), card(r), bubbles(r)]).toEqual([NEXT, TAP_AGAIN, 1]);
    return r;
  };

  it('a chat without messages takes the first tap on Send again while the keyboard is up', async () => {
    plan = ['offline'];
    const r = await open();
    await say(r, FIRST);
    const scroll = r.getByTestId('roman-empty-scroll');
    expect(within(scroll).getByTestId('roman-send-retry')).toBeTruthy();
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('Roman has the message, asking again finds no connection: the card sends it once more, same key, and it stands once', async () => {
    const r = await askedAgainInVain();
    await press(r, 'roman-send-retry');
    expect(sent(2)).toEqual(sent(0));
    expect([box(r), card(r), bubbles(r), stored(FIRST), stored(NEXT)]).toEqual([NEXT, null, 1, 1, 0]);
    expect(r.getAllByText(ANSWER)).toHaveLength(1);
  });

  it('the same, going on with the typed words lets it go, as before: the chat shows it', async () => {
    const r = await askedAgainInVain();
    await tapSend(r);
    expect(sent(2).content).toBe(NEXT);
    expect([box(r), card(r), stored(FIRST), stored(NEXT)]).toEqual(['', null, 1, 1]);
    expect(mockDisk.has(DRAFT)).toBe(false);
  });

  it.each(['Back', 'restart'] as const)('the same, %s: the chat shows it, so nothing of it is in the box or on the card', async (how) => {
    const r = await askedAgainInVain();
    if (how === 'Back') await r.unmount(); else await restart(r);
    const again = await open();
    expect([box(again), card(again), bubbles(again)]).toEqual([NEXT, null, 1]);
  });

  it.each(['the card', 'the box'] as const)('no answer, asked again from %s as a new message, lost: the words said first are not taken for it', async (from) => {
    plan = ['spent', 'offline'];
    const r = await open();
    await say(r, FIRST);
    expect(card(r)).toBe(ROMAN_HELD_NO_ANSWER);
    if (from === 'the card') await press(r, 'roman-send-retry'); else await say(r, FIRST);
    expect([box(r), card(r), bubbles(r)]).toEqual([FIRST, BACK_IN_BOX, 1]);
    await r.unmount();
    const again = await open();
    expect([box(again), bubbles(again)]).toEqual([FIRST, 1]);
    await tapSend(again);
    expect(sent(2)).toEqual(sent(1));
    expect(sent(1).key).not.toBe(sent(0).key);
    expect(stored(FIRST)).toBe(2);
  });

  it('the same while the list could not be read again: the bubble that stood in for the first is not taken for the second', async () => {
    plan = ['spent', 'way'];
    const r = await open();
    mockList.mockRejectedValueOnce(new Error('no connection'));
    await say(r, FIRST);
    await press(r, 'roman-send-retry');
    await type(r, NEXT);
    await answerNow('lost');
    await tapSend(r); // the list after it shows the first with its own id
    expect([stored(FIRST), card(r), box(r)]).toEqual([1, TAP_AGAIN, '']);
    await press(r, 'roman-send-retry');
    expect(sent(3)).toEqual(sent(1));
    expect([stored(FIRST), stored(NEXT), card(r)]).toEqual([2, 1, null]);
  });

  it('Roman has the message without an answer and its chat is erased: the words are on the card, and going on keeps them', async () => {
    plan = ['pending'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    mockSessionId = 'sess-2';
    rows = [];
    await act(async () => { romanChatsEvents.emitErased({ id: null }); });
    await quiet();
    expect([box(r), card(r), bubbles(r)]).toEqual([NEXT, TAP_AGAIN, 0]);
    await tapSend(r);
    expect([box(r), card(r), stored(NEXT)]).toEqual(['', TAP_AGAIN, 1]);
  });

  it('the same while Send again for its answer is on its way', async () => {
    plan = ['pending', 'way'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await press(r, 'roman-send-retry');
    mockSessionId = 'sess-2';
    rows = [];
    await act(async () => { romanChatsEvents.emitErased({ id: null }); });
    await quiet();
    await answerNow('lost');
    expect([box(r), card(r)]).toEqual([NEXT, TAP_AGAIN]);
    await tapSend(r);
    expect([box(r), card(r), stored(NEXT)]).toEqual(['', TAP_AGAIN, 1]);
  });

  it('the list does not show the message the kept words were sent behind: they are kept', async () => {
    plan = ['answer', 'way'];
    const r = await open();
    mockList.mockRejectedValueOnce(new Error('no connection')); // the answer stands with an id the next list does not have
    await say(r, 'Yes');
    await say(r, 'Yes');
    await type(r, NEXT);
    await answerNow('lost');
    await tapSend(r);
    expect([stored('Yes'), card(r)]).toEqual([1, TAP_AGAIN]);
  });

  it('sent while the list could not be read again: known in the next one all the same', async () => {
    plan = ['spent', 'way'];
    const r = await open();
    mockList.mockRejectedValueOnce(new Error('no connection'));
    await say(r, FIRST);
    await say(r, NEXT);
    await r.unmount();
    row('user', NEXT);
    row('assistant', ANSWER);
    const again = await open();
    expect([box(again), card(again)]).toEqual(['', null]);
  });

  it('a send of a closed Roman is answered after "not ready yet" in the next one: no card stays, and no tap sends the typed words', async () => {
    plan = ['way', 'pending'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await r.unmount();
    const again = await open();
    await press(again, 'roman-send-retry');
    expect([card(again), bubbles(again)]).toEqual([ROMAN_HELD_NOT_READY, 1]);
    await answerNow(); // the send of the closed room
    expect([card(again), again.queryByTestId('roman-send-retry') != null, box(again)]).toEqual([null, false, NEXT]);
    await type(again, FIRST); // nor does the line come back over words typed later
    expect(card(again)).toBeNull();
    expect([stored(FIRST), stored(NEXT)]).toEqual([1, 0]);
  });

  it('two messages wait and the later one went through after all: the card is for the other one', async () => {
    plan = ['way', 'way', 'offline'];
    const r = await open();
    await say(r, 'Yes');
    await type(r, FIRST);
    await answerNow('lost');
    await tapSend(r);
    await type(r, NEXT);
    await r.unmount();
    const again = await open();
    await press(again, 'roman-send-retry');
    expect([sent(2), box(again), card(again)]).toEqual([sent(1), NEXT, TAP_AGAIN]);
    await answerNow(); // the send of the closed room
    expect([box(again), card(again)]).toEqual([NEXT, TAP_AGAIN]);
    await type(again, FIRST); // the same words again are new ones: the line is still that of the card
    expect(card(again)).toBe(TAP_AGAIN);
    await type(again, NEXT);
    await press(again, 'roman-send-retry');
    expect(sent(3)).toEqual(sent(0));
    expect([stored('Yes'), stored(FIRST), stored(NEXT), box(again), card(again)]).toEqual([1, 1, 0, NEXT, null]);
  });

  it('kept words that arrived after all are known by where they stand, also in a chat of more than one page', async () => {
    longChat('Yes', 14); // 30 messages: "Yes" is the oldest of the page and leaves it with the next message
    plan = ['way'];
    const r = await open();
    expect(bubbles(r, 'Yes')).toBe(1);
    await say(r, 'Yes');
    await restart(r); // the app was closed in the middle
    row('user', 'Yes');
    row('assistant', ANSWER);
    const again = await open();
    expect([box(again), card(again)]).toEqual(['', null]);
  });

  it('the chat of the next day: the same words said there on another phone are not taken for the kept ones', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, 'Yes');
    await type(r, NEXT);
    await answerNow('lost');
    await r.unmount();
    mockSessionId = 'sess-2';
    rows = [];
    row('user', 'Yes');
    row('assistant', ANSWER);
    const again = await open();
    expect([box(again), card(again)]).toEqual([NEXT, TAP_AGAIN]);
    plan = ['way'];
    await press(again, 'roman-send-retry');
    expect(sent(1)).toEqual(sent(0));
    // Sent there and closed in the middle: now it is known by its place in the new chat.
    await again.unmount();
    row('user', 'Yes');
    row('assistant', ANSWER);
    const third = await open();
    expect([box(third), card(third), bubbles(third, 'Yes')]).toEqual([NEXT, null, 2]);
  });
});

describe('Roman has the message but no answer', () => {
  it.each([['not ready yet', 'pending', ROMAN_HELD_NOT_READY, true], ['no answer', 'spent', ROMAN_HELD_NO_ANSWER, false]] as const)(
    '%s: the message stays in the chat, the box stays as it is, the card sends the same words',
    async (_name, how, line, sameKey) => {
      plan = [how];
      const r = await open();
      await say(r, FIRST);
      expect([box(r), bubbles(r), card(r)]).toEqual(['', 1, line]);
      await type(r, NEXT);
      expect([box(r), card(r)]).toEqual([NEXT, line]);
      await press(r, 'roman-send-retry');
      expect(sent(1).content).toBe(FIRST);
      expect(sent(1).key === sent(0).key).toBe(sameKey);
      expect([box(r), card(r)]).toEqual([NEXT, null]);
      if (sameKey) expect(stored(FIRST)).toBe(1);
    },
  );

  it('going on with other words lets it go: no card says that it did not go through', async () => {
    plan = ['pending'];
    const r = await open();
    await say(r, FIRST);
    expect(mockDisk.get(DRAFT)).toContain(FIRST);
    await say(r, NEXT);
    expect([card(r), box(r), bubbles(r)]).toEqual([null, '', 1]);
    expect(mockDisk.get(DRAFT) ?? '').not.toContain(FIRST); // its kept copy went from the device too
    await r.unmount();
    const again = await open();
    expect([card(again), box(again), bubbles(again)]).toEqual([null, '', 1]);
  });
});

describe('a reply with its quote', () => {
  beforeEach(() => { row('user', 'Swap my Thursday run?'); row('assistant', REPLY); row('assistant', REPLY_B); });
  const quotedSend = async (r: R) => { await pick(r, 2); await say(r, FIRST); };

  it('leaves the box with its quote, and both are back when it did not go through', async () => {
    plan = ['way'];
    const r = await open();
    await quotedSend(r);
    expect([box(r), quoting(r), bubbles(r)]).toEqual(['', false, 1]);
    await answerNow('lost');
    expect([box(r), quoting(r), card(r)]).toEqual([FIRST, true, BACK_IN_BOX]);
    await tapSend(r);
    expect(sent(0).content).toBe(QUOTED);
    expect(sent(1)).toEqual(sent(0));
    expect([box(r), quoting(r), stored(QUOTED)]).toEqual(['', false, 1]);
  });

  it('a key the server refused is not used again; the words come back with their quote all the same', async () => {
    plan = ['bad'];
    const r = await open();
    await quotedSend(r);
    expect([box(r), quoting(r), card(r)]).toEqual([FIRST, true, BACK_IN_BOX]);
    await tapSend(r);
    expect(sent(1).content).toBe(QUOTED);
    expect(sent(1).key).not.toBe(sent(0).key);
  });

  it.each(['words', 'another reply'] as const)('with %s in the box: nothing is replaced, the card sends the first words with their quote', async (what) => {
    plan = ['way'];
    const r = await open();
    await quotedSend(r);
    if (what === 'words') await type(r, NEXT);
    else await pick(r, 3);
    await answerNow('lost');
    expect([box(r), card(r), quoting(r)]).toEqual([what === 'words' ? NEXT : '', TAP_AGAIN, what !== 'words']);
    await press(r, 'roman-send-retry');
    expect(sent(1)).toEqual(sent(0));
    expect([box(r), quoting(r), stored(QUOTED)]).toEqual([what === 'words' ? NEXT : '', what !== 'words', 1]);
  });

  it.each([true, false])('comes back with its quote after a restart (synchronous read: %s), same key', async (sync) => {
    plan = ['way'];
    const r = await open();
    await quotedSend(r);
    await restart(r);
    mockSyncRead = sync;
    const again = await open();
    expect([box(again), quoting(again)]).toEqual([FIRST, true]);
    await tapSend(again);
    expect(sent(1)).toEqual(sent(0));
    expect(stored(QUOTED)).toBe(1);
  });

  it('a damaged quote in the device copy goes; the words and their key stay', async () => {
    plan = ['way'];
    const r = await open();
    await quotedSend(r);
    await quiet();
    const copy = JSON.parse(String(mockDisk.get(DRAFT))) as { aside: { quote: unknown }[] };
    copy.aside[0].quote = { id: 7 };
    mockDisk.set(DRAFT, JSON.stringify(copy));
    await restart(r);
    const again = await open();
    expect([box(again), quoting(again)]).toEqual([QUOTED, false]);
    await tapSend(again);
    expect(sent(1)).toEqual(sent(0));
  });

  it('a chat erased during the wait never brings its quote back into the new chat; the words are kept', async () => {
    plan = ['way'];
    const r = await open();
    await quotedSend(r);
    mockSessionId = 'sess-2';
    rows = [];
    await act(async () => { romanChatsEvents.emitErased({ id: null }); });
    await quiet();
    await answerNow('lost');
    expect([box(r), quoting(r)]).toEqual([FIRST, false]);
  });

  it('the same with other words in the box: the card sends the words without the quote of the erased chat', async () => {
    plan = ['way'];
    const r = await open();
    await quotedSend(r);
    mockSessionId = 'sess-2';
    rows = [];
    await act(async () => { romanChatsEvents.emitErased({ id: null }); });
    await quiet();
    await type(r, NEXT);
    await answerNow('lost');
    expect([box(r), card(r)]).toEqual([NEXT, TAP_AGAIN]);
    await press(r, 'roman-send-retry');
    expect(sent(1).content).toBe(FIRST);
    expect(sent(1).key).not.toBe(sent(0).key);
    expect([box(r), card(r), quoting(r)]).toEqual([NEXT, null, false]);
  });
});

describe('Back, a restart or a closed app while Roman thinks', () => {
  const leave = { Back: async (r: R) => { await r.unmount(); await quiet(); }, restart };

  it.each(['Back', 'restart'] as const)('%s, answered: the box is empty and the message stands once', async (how) => {
    plan = ['thinking'];
    const r = await open();
    await say(r, FIRST);
    await leave[how](r);
    await answerNow();
    const again = await open();
    expect([box(again), bubbles(again), card(again)]).toEqual(['', 1, null]);
    await quiet();
    expect(mockDisk.has(DRAFT)).toBe(false);
  });

  it.each(['Back', 'restart'] as const)('%s, stored but not answered yet: the box is empty and the message stands once', async (how) => {
    plan = ['thinking'];
    const r = await open();
    await say(r, FIRST);
    await leave[how](r);
    const again = await open();
    expect([box(again), bubbles(again), card(again)]).toEqual(['', 1, null]);
    await answerNow();
    expect([box(again), card(again), stored(FIRST)]).toEqual(['', null, 1]);
  });

  it.each(['Back', 'restart'] as const)('%s, not stored: the words are in the box under the same key', async (how) => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    await leave[how](r);
    const again = await open();
    expect([box(again), bubbles(again)]).toEqual([FIRST, 0]);
    await tapSend(again);
    expect(sent(1)).toEqual(sent(0));
    expect([box(again), stored(FIRST)]).toEqual(['', 1]);
  });

  it('Back after it did not go through, stored after all: the chat shows it, and the box is empty', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    await answerNow('lost');
    expect(box(r)).toBe(FIRST);
    await r.unmount();
    row('user', FIRST);
    row('assistant', ANSWER);
    const again = await open();
    expect([box(again), bubbles(again)]).toEqual(['', 1]);
  });

  it('the same words stand earlier in the chat: the new ones are not taken for them', async () => {
    row('user', 'Yes');
    row('assistant', ANSWER);
    plan = ['way'];
    const r = await open();
    await say(r, 'Yes');
    await restart(r);
    const again = await open();
    expect(box(again)).toBe('Yes');
    await tapSend(again);
    expect(sent(1)).toEqual(sent(0));
    expect(stored('Yes')).toBe(2);
  });

  it.each(['Back', 'restart'] as const)('%s with the next words typed: they are in the box, and the card keeps the first', async (how) => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    await type(r, NEXT);
    await leave[how](r);
    const again = await open();
    expect([box(again), card(again)]).toEqual([NEXT, TAP_AGAIN]);
    await press(again, 'roman-send-retry');
    expect(sent(1)).toEqual(sent(0));
    expect([box(again), card(again), stored(FIRST)]).toEqual([NEXT, null, 1]);
  });

  it('a Roman still open under the closed one is told: its card keeps the words', async () => {
    plan = ['way'];
    const Two = ({ over }: { over: boolean }) => (
      <>
        <View testID="under"><RomanChatScreen surface="client" /></View>
        {over ? <View testID="over"><RomanChatScreen surface="client" /></View> : null}
      </>
    );
    const both = await render(<Two over />);
    const roomIn = (id: string) => within(both.getByTestId(id)) as unknown as R;
    await waitFor(() => expect(both.getAllByTestId(INPUT)).toHaveLength(2));
    await quiet();
    const [under, over] = [roomIn('under'), roomIn('over')];
    await say(over, FIRST);
    expect(box(under)).toBe('');
    await both.rerender(<Two over={false} />);
    await answerNow('lost');
    expect([box(under), card(under)]).toEqual(['', TAP_AGAIN]);
    await press(under, 'roman-send-retry');
    expect(sent(1)).toEqual(sent(0));
    expect([card(under), stored(FIRST)]).toEqual([null, 1]);
  });

  it('sign-out during the wait: nothing of it is kept or shows for the next person', async () => {
    plan = ['way'];
    const r = await open();
    await say(r, FIRST);
    authEvents.emit('logout');
    await quiet();
    await answerNow('lost');
    await quiet();
    expect([...mockDisk.keys()]).toEqual([]);
    await r.unmount();
    mockUser = { id: 'client-2', firstName: 'Ana' };
    const next = await open();
    expect([box(next), card(next), bubbles(next)]).toEqual(['', null, 0]);
  });
});
