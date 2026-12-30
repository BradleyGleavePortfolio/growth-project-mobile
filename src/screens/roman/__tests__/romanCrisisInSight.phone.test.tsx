/**
 * LS on #1379: the buttons under Roman's fixed crisis reply, laid out by the phone's own engine. The list rests at the
 * foot of its last turn when the reply arrives, and the keyboard is still up then (Send leaves it). In each of these rows all four buttons stood
 * whole on the glass on phone main 00667f7c; what stands under the title must not push the first one behind the head.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import RomanChatScreen from '../RomanChatScreen';
import type { UseRomanChatResult } from '../useRomanChat';

let mockState: Partial<UseRomanChatResult> = {};
jest.mock('../useRomanChat', () => ({ useRomanChat: () => mockState }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanChat: true, crisisActions: true } }; // as in the store build
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Rivera' } })) } }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children = null }: { children?: React.ReactNode }) => children);
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));
jest.setTimeout(300_000);

const real = Dimensions.get('window');
beforeEach(() => { jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true); });
afterEach(() => { Dimensions.set({ window: real }); jest.restoreAllMocks(); });
const foot = (p: Placed) => p.y + p.height;
// The server's own words and order (safety-router.ts, self_harm, a client with a coach).
const REPLY = 'I am sorry you are carrying this, and I am glad you said it here rather than holding it alone. Please reach the 988 Suicide & Crisis Lifeline now: call or text 988 in the United States, any hour, and a trained person will answer. If you are in immediate danger, call 911. If you can, let someone you trust know where you are so they can sit with you. You matter, and talking to a person right now is the right next step.';
const BUTTONS = ['call_988', 'text_988', 'call_911', 'message_coach'] as const;
const TABS = 64;
const emit = (name: string, height: number) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 0, width: 320, height }, duration: 0, easing: 'keyboard' }); });

it.each([
  // name, width, height, top, bottom, what the keyboard covers (0: it is down), letters
  ['375x667 (iPhone SE), the keyboard down', 375, 667, 20, 0, 0, 1.3],
  ['430x932 (iPhone Plus), the keyboard up', 430, 932, 59, 34, 346, 1],
  ['430x932 (iPhone Plus), the keyboard up', 430, 932, 59, 34, 346, 1.15],
  ['412x915 (Android), the keyboard up', 412, 915, 32, 24, 310, 1.15],
  ['412x915 (Android), the keyboard up', 412, 915, 32, 24, 310, 1.3],
])('%s: every button under a crisis reply stands whole when the reply arrives', async (_name, width, height, top, bottom, keyboard, fontScale) => {
  mockState = {
    phase: 'ready', session: { id: 's1' } as UseRomanChatResult['session'], isFirstOpen: false, sending: false, sendError: null, nextCursor: null, loadingOlder: false,
    messages: [
      { id: 'u', role: 'user', content: 'I do not want to be here', interrupted: false, createdAt: '2026-11-06T10:00:00Z' },
      { id: 'c', role: 'assistant', content: REPLY, interrupted: false, createdAt: '2026-11-06T10:00:05Z', safetyActions: [...BUTTONS] },
    ],
    reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(), send: jest.fn(async () => 'sent' as const),
  };
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const page = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><RomanChatScreen surface="client" /></SafeAreaProvider>);
  await act(async () => { await new Promise((done) => { setImmediate(done); }); });
  if (keyboard) await emit('keyboardDidShow', keyboard);
  const room = height - (keyboard || TABS + bottom);
  const all = onPhone([page.toJSON() as unknown as Part], { width, height: room, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } });
  if (keyboard) await emit('keyboardDidHide', 0);
  const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
  const cutAt = foot(at('roman-message-c')) - at('roman-message-list').height; // FlatList.scrollToEnd rests at the foot of the last turn; what is above is behind the head
  const seen = BUTTONS.map((id) => { const b = at(`roman-message-c-crisis-${id}`); return [id, Math.round(Math.min(b.height, foot(b) - cutAt)), Math.round(b.height)]; });
  expect(seen).toEqual([['call_988', 54, 54], ['text_988', 48, 48], ['call_911', 48, 48], ['message_coach', 48, 48]]);
  await page.unmount();
});
