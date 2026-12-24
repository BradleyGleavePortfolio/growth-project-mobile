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


it('C2: the answer to the room behind leaves what is typed in the room in front', async () => {
  let answer: (o: 'sent') => void = () => undefined;
  state.send = jest.fn(() => new Promise<'sent'>((ok) => { answer = ok; }));
  const r = await render(<><RomanChatScreen surface="client" /><RomanChatScreen surface="client" /></>);
  const box = (i: number) => r.getAllByTestId(INPUT)[i];
  await fireEvent.changeText(box(0), 'What should I eat?');
  await act(async () => { fireEvent.press(r.getAllByTestId('roman-composer-send')[0]); });
  await fireEvent.changeText(box(1), 'And how much sleep do I need');
  await act(async () => { answer('sent'); });
  expect(box(1).props.value).toBe('And how much sleep do I need');
});

it('a send that is answered with nothing typed since leaves both boxes empty', async () => {
  const r = await render(<><RomanChatScreen surface="client" /><RomanChatScreen surface="client" /></>);
  await fireEvent.changeText(r.getAllByTestId(INPUT)[0], 'What should I eat?');
  await act(async () => { fireEvent.press(r.getAllByTestId('roman-composer-send')[0]); });
  expect(r.getAllByTestId(INPUT).map((b) => b.props.value)).toEqual(['', '']);
});
