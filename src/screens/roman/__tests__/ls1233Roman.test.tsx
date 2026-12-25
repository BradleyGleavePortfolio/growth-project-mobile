/**
 * CHAT-DISCARD (owner 10-21, op 1) in the Roman chat, at screen level (Opus C3, m#841): the real RomanChatScreen keeps
 * half-typed text per signed-in account (client and coach surface) after leaving and opening Roman again and after a
 * failed send; a sent message and a sign-out leave the box empty. (The device read after a restart: chatDrafts.test.)
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { UseRomanChatResult } from '../useRomanChat';

const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  ...jest.requireActual('../../../storage/mmkv'),
  cacheStorage: {
    getString: () => undefined, // the AsyncStorage fallback in release builds: no synchronous read
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
const mockUseRomanChat = jest.fn();
let mockUser = { id: 'client-1', firstName: 'Maya' };
jest.mock('../useRomanChat', () => ({ useRomanChat: (s: unknown) => mockUseRomanChat(s) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
// The coach surface's consent gate has its own suite; here it is open.
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children }: { children: React.ReactNode }) => children);

const RomanChatScreen = require('../RomanChatScreen').default;
const { authEvents } = require('../../../utils/authEvents');
const { CHAT_DRAFT_KEY_PREFIX } = require('../../../lib/chatDrafts');

let state: UseRomanChatResult;
beforeEach(async () => {
  mockUser = { id: 'client-1', firstName: 'Maya' };
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  state = {
    phase: 'ready', session: null, isFirstOpen: false, messages: [],
    sending: false, sendError: null, nextCursor: null, loadingOlder: false,
    reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(),
    send: jest.fn(async () => 'sent' as const),
  };
  mockUseRomanChat.mockImplementation(() => state);
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
});
afterEach(() => jest.restoreAllMocks());

const INPUT = 'roman-composer-input';
const open = (surface: 'client' | 'coach' = 'client') => render(<RomanChatScreen surface={surface} />);
const boxOf = (r: Awaited<ReturnType<typeof render>>): string => r.getByTestId(INPUT).props.value;
const box = (r: Awaited<ReturnType<typeof render>>, i: number) => r.getAllByTestId(INPUT)[i];
const pair = async (outcome: string) => {
  let answer: () => void = () => undefined;
  state.send = jest.fn(() => new Promise((done) => { answer = () => done(outcome as never); })) as never;
  const r = await render(<><RomanChatScreen surface="client" /><RomanChatScreen surface="client" /></>);
  await fireEvent.changeText(box(r, 1), 'What should I eat?');
  await act(async () => { fireEvent.press(r.getAllByTestId('roman-composer-send')[1]); });
  return { r, answer: () => act(async () => answer()) };
};
it.each([['sent'], ['send-failed'], ['stored-no-reply']])('LS H1 asked from the second one, the next words typed in the first: %s leaves them in both', async (outcome) => {
  const { r, answer } = await pair(outcome);
  await fireEvent.changeText(box(r, 0), 'And how much sleep');
  await answer();
  expect([0, 1].map((i) => box(r, i).props.value)).toEqual(['And how much sleep', 'And how much sleep']);
  await waitFor(() => expect(mockDisk.get(`${CHAT_DRAFT_KEY_PREFIX}client-1:roman`)).toContain('And how much sleep'));
});
it('LS H2 the next words typed in the same box while Roman thinks stay', async () => {
  const { r, answer } = await pair('sent');
  await fireEvent.changeText(box(r, 1), 'What should I eat? And drink');
  await answer();
  expect(box(r, 1).props.value).toBe('What should I eat? And drink');
});
it.each([['sent', ''], ['send-failed', 'What should I eat?']])('LS H3 nothing typed since: %s', async (outcome, left) => {
  const { r, answer } = await pair(outcome);
  await answer();
  expect([0, 1].map((i) => box(r, i).props.value)).toEqual([left, left]);
});
it('LS H4 the words kept after an answer are a new question with a new key, sent once', async () => {
  const { r, answer } = await pair('sent');
  const first = (state.send as jest.Mock).mock.calls[0];
  await fireEvent.changeText(box(r, 0), 'And how much sleep');
  await answer();
  state.send = jest.fn(async () => 'sent' as const);
  await r.rerender(<><RomanChatScreen surface="client" /><RomanChatScreen surface="client" /></>);
  await act(async () => { fireEvent.press(r.getAllByTestId('roman-composer-send')[0]); });
  expect(state.send).toHaveBeenCalledTimes(1);
  const [words, opts] = (state.send as jest.Mock).mock.calls[0];
  expect(words).toBe('And how much sleep');
  expect(opts.key).not.toBe(first[1].key);
  expect([0, 1].map((i) => box(r, i).props.value)).toEqual(['', '']);
});
