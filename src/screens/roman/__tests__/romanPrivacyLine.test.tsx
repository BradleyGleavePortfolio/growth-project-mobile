/**
 * CHAT-OPEN (owner 01-01, idea 7): "Sam never sees this chat." stands in Roman's own chat, once: on the empty page, before
 * the first question, and nowhere beside an answer, a card, the keyboard or the coach's own Roman. A tap leads to Your
 * conversations with Roman, which says the exception in full. By each answer of the flags: src/lib/__tests__/romanQuiet.test.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { featureFlagsKeys } from '../../../hooks/useFeatureFlags';
import RomanChatScreen from '../RomanChatScreen';
import type { UseRomanChatResult } from '../useRomanChat';

let mockState: Partial<UseRomanChatResult> = {};
let mockChat = { known: true, closed: false };
const mockNavigate = jest.fn();
const mockGet = jest.fn();
jest.mock('../useRomanChat', () => ({ useRomanChat: () => mockState }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' }) }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => mockChat }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: (...a: unknown[]) => mockNavigate(...a) }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const LINE = 'Sam never sees this chat.';
const turn = (role: 'user' | 'assistant') => ({ id: role, role, content: 'Words', interrupted: false, createdAt: '2027-01-01T10:00:00Z' });
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  mockChat = { known: true, closed: false };
  mockGet.mockResolvedValue({ data: { name: 'Sam Rivera' } });
});
afterEach(() => jest.restoreAllMocks());

async function open(more: object = {}, surface: 'client' | 'coach' = 'client', flags: Record<string, boolean> = {}) {
  mockState = {
    phase: 'ready', session: null, isFirstOpen: false, messages: [], sending: false, sendError: null, nextCursor: null, loadingOlder: false,
    reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(), send: jest.fn(async () => 'sent' as const), ...more,
  } as Partial<UseRomanChatResult>;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } });
  qc.setQueryData(featureFlagsKeys.all, { flags, evaluated_at: '2027-01-01T00:00:00.000Z' });
  const view = await render(<QueryClientProvider client={qc}><RomanChatScreen surface={surface} /></QueryClientProvider>);
  await act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });
  return view;
}

it('the empty chat says it once, quietly, and a tap opens Your conversations with Roman', async () => {
  const view = await open();
  expect(view.getAllByText(/never sees/)).toHaveLength(1);
  expect(view.getByText(LINE)).toBeTruthy();
  const button = view.getByRole('button', { name: LINE });
  expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
  await fireEvent.press(button);
  expect(mockNavigate).toHaveBeenCalledWith('RomanConversations');
});

it('while the server still tells the coach of an urgent reply, the line says so', async () => {
  expect((await open({}, 'client', { roman_crisis_alert: true })).getByText('Sam never sees this chat, with one safety exception.')).toBeTruthy();
});

it('a failed read of the name, and a closed chat with the coach, name nobody', async () => {
  mockGet.mockRejectedValue(new Error('offline'));
  expect((await open()).getByText('Your coach never sees this chat.')).toBeTruthy();
  mockGet.mockResolvedValue({ data: { name: 'Sam Rivera' } });
  mockChat = { known: true, closed: true };
  expect((await open()).getByText('Your coach never sees this chat.')).toBeTruthy();
});

it.each([
  ['after the first question', { messages: [turn('user')], sending: true }, 'client'],
  ['beside an answer', { messages: [turn('user'), turn('assistant')] }, 'client'],
  ["beside Roman's card", { sendError: { kind: 'generic', message: 'failed' } }, 'client'],
  ["in the coach's own Roman", {}, 'coach'],
] as const)('not %s', async (_where, more, surface) => {
  expect((await open(more, surface)).queryByText(/never sees/)).toBeNull();
});

it('it makes room for the keyboard and is back after it', async () => {
  const view = await open();
  const emit = (name: string) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 0, width: 390, height: 300 }, duration: 0, easing: 'keyboard' }); });
  await emit('keyboardDidShow');
  expect(view.queryByText(LINE)).toBeNull();
  await emit('keyboardDidHide');
  expect(view.getByText(LINE)).toBeTruthy();
});
