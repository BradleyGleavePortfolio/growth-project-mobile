/**
 * ROMAN-NOTICE-M (the second review): when a crisis reply arrives while the keyboard is up, the keyboard closes once, so that
 * all the buttons under the reply are in sight. The words in the box stay. It closes on arrival only: not again when the
 * chat is read anew after the send (the same reply can come back under another id), not while the person types on, not for
 * an ordinary reply, not when an old chat is opened or older turns are loaded. At the wire: the real screen, the real
 * useRomanChat and the real sendMessage; only `fetch` and the session reads are stubbed.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, FlatList, Keyboard } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import RomanChatScreen from '../RomanChatScreen';

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanChat: true, crisisActions: true } }; // as in the store build
});
jest.mock('../../../storage/mmkv', () => ({
  ...jest.requireActual('../../../storage/mmkv'),
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
}));
jest.mock('../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Rivera' } })) } }));
jest.mock('../../../services/accountBinding', () => ({ ...jest.requireActual('../../../services/accountBinding'), captureAccountBinding: async () => null }));
const mockList = jest.fn();
jest.mock('../../../api/romanApi', () => ({
  ...jest.requireActual('../../../api/romanApi'),
  openOrResumeSession: async (surface: string) => ({ id: 'sess-1', surface, messageCount: 0 }),
  listMessages: (...a: unknown[]) => mockList(...a),
}));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children = null }: { children?: React.ReactNode }) => children);
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const ACTIONS = ['call_988', 'text_988', 'call_911', 'message_coach'] as const;
const CRISIS = 'Please reach the 988 Suicide & Crisis Lifeline now.';
type Turn = { id: string; role: 'user' | 'assistant'; content: string; interrupted: boolean; createdAt: string; safetyActions?: readonly string[] };
const turn = (id: string, role: Turn['role'], content: string): Turn => ({
  id, role, content, interrupted: false, createdAt: '2026-11-06T10:00:00Z', ...(content === CRISIS ? { safetyActions: ACTIONS } : {}),
});
/** What the server holds, oldest first; it is read newest first. */
let thread: Turn[] = [];
let older: Turn[] = [];
const answer = (text: string, id?: string) => `data: ${JSON.stringify({ type: 'done', text, interrupted: false, ...(id ? { messageId: id } : {}), ...(text === CRISIS ? { safety_actions: ACTIONS } : {}) })}\n\n`;

const realFetch = global.fetch;
let arrive: (body: string | Error) => void = () => undefined;
let closes: jest.SpyInstance;
const keyboard = (name: 'keyboardDidShow' | 'keyboardDidHide') => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 500, width: 390, height: name === 'keyboardDidShow' ? 336 : 0 }, duration: 0, easing: 'keyboard' });
});
beforeEach(() => {
  thread = [];
  older = [];
  mockList.mockReset().mockImplementation(async (_id: string, page?: { cursor?: string }) => (
    page?.cursor ? { messages: [...older].reverse(), nextCursor: null } : { messages: [...thread].reverse(), nextCursor: older.length ? 'older' : null }));
  global.fetch = jest.fn(async () => ({
    ok: true, status: 200, headers: { get: () => null },
    text: () => new Promise<string>((done, fail) => { arrive = (body) => (body instanceof Error ? fail(body) : done(body)); }),
  })) as unknown as typeof fetch;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  closes = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
});
afterEach(async () => {
  await keyboard('keyboardDidHide');
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

const INPUT = 'roman-composer-input';
type Page = Awaited<ReturnType<typeof render>>;
const open = async (surface: 'client' | 'coach' = 'client'): Promise<Page> => {
  const r = await render(<RomanChatScreen surface={surface} />);
  await waitFor(() => expect(r.getByTestId(INPUT)).toBeTruthy());
  await keyboard('keyboardDidShow');
  return r;
};
const type = (r: Page, words: string) => act(async () => { fireEvent.changeText(r.getByTestId(INPUT), words); });
const box = (r: Page): string => r.getByTestId(INPUT).props.value;
const send = async (r: Page, words: string) => {
  await type(r, words);
  await act(async () => { fireEvent.press(r.getByTestId('roman-composer-send')); });
};
const answered = async (r: Page, body: string | Error, words: string) => {
  await act(async () => { arrive(body); });
  await waitFor(() => expect(r.getByText(words)).toBeTruthy());
  await act(async () => { await new Promise((done) => { setImmediate(done); }); });
};

it.each(['client', 'coach'] as const)('the %s chat: a crisis reply closes the keyboard once; the words typed meanwhile stay, and typing on never closes it again', async (surface) => {
  const r = await open(surface);
  await send(r, 'I do not want to be here');
  await type(r, 'and I am');
  expect(closes).not.toHaveBeenCalled();
  // The answer says no id, and the chat read anew after it knows the same reply by the server's.
  thread = [turn('s1', 'user', 'I do not want to be here'), turn('s2', 'assistant', CRISIS)];
  await answered(r, answer(CRISIS), CRISIS);
  expect(r.getByTestId('roman-message-s2')).toBeTruthy();
  expect(closes).toHaveBeenCalledTimes(1);
  expect(box(r)).toBe('and I am');
  await keyboard('keyboardDidHide');
  await keyboard('keyboardDidShow');
  await type(r, 'and I am alone');
  expect(closes).toHaveBeenCalledTimes(1);
  expect(box(r)).toBe('and I am alone');
  // The next one closes it again, once.
  await send(r, 'and I am alone');
  thread = [...thread, turn('s3', 'user', 'and I am alone'), turn('s4', 'assistant', CRISIS)];
  await act(async () => { arrive(answer(CRISIS, 's4')); });
  await waitFor(() => expect(r.getByTestId('roman-message-s4')).toBeTruthy());
  expect(closes).toHaveBeenCalledTimes(2);
});

it('while the keyboard goes the list stays at its latest turn, also for a reader who had scrolled up while Roman wrote', async () => {
  const r = await open();
  await send(r, 'I do not want to be here');
  const list = () => r.getByTestId('roman-message-list');
  await act(async () => { fireEvent(list(), 'scrollBeginDrag'); });
  thread = [turn('s1', 'user', 'I do not want to be here'), turn('s2', 'assistant', CRISIS)];
  await answered(r, answer(CRISIS, 's2'), CRISIS);
  const toLatest = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
  await act(async () => { fireEvent(list(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 500 } } }); });
  expect(toLatest).toHaveBeenCalledTimes(1);
});

it('a crisis reply that is there only when the chat is read anew (its stream was cut) closes it too, once', async () => {
  const r = await open();
  await send(r, 'I do not want to be here');
  thread = [turn('s1', 'user', 'I do not want to be here'), turn('s2', 'assistant', CRISIS)];
  await answered(r, new TypeError('Network request failed'), CRISIS);
  expect(closes).toHaveBeenCalledTimes(1);
});

it('so it does in a long chat, of which only the newest 30 turns are read anew', async () => {
  const before = Array.from({ length: 30 }, (_, i) => turn(`s${i}`, i % 2 ? 'assistant' : 'user', i % 2 ? `Answer ${i}` : `Question ${i}`));
  thread = before;
  const r = await open();
  await send(r, 'I do not want to be here');
  thread = [...before, turn('s30', 'user', 'I do not want to be here'), turn('s31', 'assistant', CRISIS)].slice(-30);
  await act(async () => { arrive(new TypeError('Network request failed')); });
  // The list draws a long chat in steps, so the reply is looked for in what it was given.
  await waitFor(() => expect(r.getByTestId('roman-message-list').props.data.at(-1).id).toBe('s31'));
  expect(closes).toHaveBeenCalledTimes(1);
});

it('a crisis reply that has closed it comes back under the server\'s id after the next send, whose stream was cut: it is not closed again', async () => {
  const r = await open();
  await send(r, 'I do not want to be here');
  mockList.mockImplementationOnce(async () => { throw new Error('offline'); }); // the read after the reply fails, so the page knows no id
  await answered(r, answer(CRISIS), CRISIS);
  expect(closes).toHaveBeenCalledTimes(1);
  await send(r, 'and I am alone');
  thread = [turn('s1', 'user', 'I do not want to be here'), turn('s2', 'assistant', CRISIS), turn('s3', 'user', 'and I am alone')];
  await act(async () => { arrive(new TypeError('Network request failed')); });
  await waitFor(() => expect(r.getByTestId('roman-message-s2')).toBeTruthy());
  expect(closes).toHaveBeenCalledTimes(1);
});

it('an ordinary reply never closes it', async () => {
  const r = await open();
  await send(r, 'Swap my run for a ride?');
  thread = [turn('s1', 'user', 'Swap my run for a ride?'), turn('s2', 'assistant', 'Yes, ride easy.')];
  await answered(r, answer('Yes, ride easy.', 's2'), 'Yes, ride easy.');
  expect(closes).not.toHaveBeenCalled();
});

it('an old chat that ends with a crisis reply closes nothing when it is opened, when older turns load, or when the person writes on', async () => {
  thread = [turn('s1', 'user', 'I do not want to be here'), turn('s2', 'assistant', CRISIS)];
  older = [turn('o1', 'user', 'Hello'), turn('o2', 'assistant', 'Hello Maya.')];
  await keyboard('keyboardDidShow');
  const r = await open();
  await act(async () => { fireEvent(r.getByTestId('roman-message-list'), 'endReached'); });
  await waitFor(() => expect(r.getByText('Hello Maya.')).toBeTruthy());
  await type(r, 'I called them');
  await send(r, 'I called them');
  expect(closes).not.toHaveBeenCalled();
});
