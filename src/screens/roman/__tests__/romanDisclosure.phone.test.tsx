/**
 * ROMAN-NOTICE-M: the smallest phones with large text, laid out by the phone's own engine (testSupport/phoneScreen.ts): the
 * line stands whole under the chat's title, and the box one writes in stands whole over the tab bar and over the keyboard.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ROMAN_DISCLOSURE_LINES } from '../../../components/roman/romanVoice';
import { heardOfRoman } from '../../../testSupport/whatRomanIs';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import RomanChatScreen from '../RomanChatScreen';
import type { UseRomanChatResult } from '../useRomanChat';

let mockState: Partial<UseRomanChatResult> = {};
jest.mock('../useRomanChat', () => ({ useRomanChat: () => mockState }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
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
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const foot = (p: Placed) => p.y + p.height;
const TURNS = [
  { id: 'u-1', role: 'user', content: 'What is next?', interrupted: false, createdAt: '2026-11-06T10:00:00Z' },
  { id: 'r-1', role: 'assistant', content: 'An easy ride on Thursday.', interrupted: false, createdAt: '2026-11-06T10:00:05Z' },
] as UseRomanChatResult['messages'];

const emit = (name: string, height: number) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 0, width: 320, height }, duration: 0, easing: 'keyboard' }); });

/** The chat on a phone. `over`: what the tab bar, or the keyboard, takes from its foot; Screen ends the page there. */
async function chat([width, height, top]: Phone, fontScale: number, messages: UseRomanChatResult['messages'], surface: 'client' | 'coach', keyboard: number) {
  mockState = {
    phase: 'ready', session: null, isFirstOpen: messages.length === 0, messages, sending: false, sendError: null, nextCursor: null, loadingOlder: false,
    reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(), send: jest.fn(async () => 'sent' as const),
  };
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const page = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><RomanChatScreen surface={surface} /></SafeAreaProvider>);
  await act(async () => { await new Promise((done) => { setImmediate(done); }); });
  if (keyboard) await emit('keyboardDidShow', keyboard);
  const room = height - (keyboard || TABS);
  const drawn = page.toJSON() as unknown as Part;
  const all = onPhone([drawn], { width, height: room, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } });
  if (keyboard) await emit('keyboardDidHide', 0);
  const after = heardOfRoman(page);
  await page.unmount();
  const at = (id: string) => all.find((p) => p.part.props.testID === id);
  return { room, at, after, words: all.filter((p) => p.part.type === 'Text').map((p) => said(p.part)) };
}

type Phone = [width: number, height: number, top: number];
const TABS = 64; // the tab bar of the client and the coach
const PHONES: Phone[] = [[320, 568, 20], [360, 640, 24], [375, 667, 20], [360, 780, 28], [390, 844, 47]];
const CASES = PHONES.flatMap((phone) => [1, 1.3, 2].flatMap((text) => (['client', 'coach'] as const).map((who) => [phone, text, who] as const)));

it.each(CASES)('%j, text times %f, %s: the line stands whole under the title, the box and Send whole over the tab bar', async (phone, text, who) => {
  for (const messages of [[], TURNS]) {
    const { room, at, words } = await chat(phone, text, messages, who, 0);
    const [line, field, send] = [at('roman-disclosure')!, at('roman-composer-field')!, at('roman-composer-send')!];
    expect(words.filter((w) => w === ROMAN_DISCLOSURE_LINES || w === 'Roman')).toEqual(['Roman', ROMAN_DISCLOSURE_LINES]);
    expect([line.x >= 24, line.x + line.width <= phone[0] - 24, foot(line) <= field.y, foot(field) <= room, foot(send) <= room]).toEqual([true, true, true, true, true]);
    // The sheet the owner approved: title, overline, line. The title stands in the bar only where that would leave no chat to read.
    expect(!!at('roman-chat-overline')).toBe(phone[1] / text >= 440);
    const list = at('roman-message-list');
    if (list) expect(list.height).toBeGreaterThan(phone[0] === 320 && text === 2 ? 50 : 119); // two lines there, as before the line; six or more elsewhere
  }
});

it.each(CASES)('%j, text times %f, %s: with the keyboard up the box and Send stand whole over it, and what Roman is comes back when it goes', async (phone, text, who) => {
  for (const messages of [[], TURNS]) {
    const { room, at, words, after } = await chat(phone, text, messages, who, phone[1] > 700 ? 336 : 260);
    const [field, send] = [at('roman-composer-field')!, at('roman-composer-send')!];
    expect(words).toContain('Roman');
    expect([field.y > 0, foot(field) <= room, foot(send) <= room]).toEqual([true, true, true]);
    expect(after).toEqual([ROMAN_DISCLOSURE_LINES]);
  }
});
