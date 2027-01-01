/**
 * ROMAN-NOTICE-M: somebody who does not come through a door of the app, but from a notification on the phone or a row of the
 * notification list, meets the line in the chat: it stands at the foot of every state of the chat, for the client and
 * the coach, and a screen reader hears it once (ROMAN-CHAT: with the box where there is one, else by itself). Real navigators, the real router of taps and the real chat page. No link of
 * the app leads to Roman (src/__tests__/romanDisclosure.guard.test.ts counts every file that does).
 */
import React from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, render, within } from '@testing-library/react-native';
import { ROMAN_CHAT_LINE } from '../../../components/roman/romanVoice';
import { __resetPushTapRouterForTests, attachPushNavigator, routePushTap, setPushSession } from '../../../services/pushTapRouter';
import { heardOfRoman } from '../../../testSupport/whatRomanIs';
import { routeNotification } from '../../notifications/NotificationCenterScreen';
import RomanChatScreen from '../RomanChatScreen';
import type { UseRomanChatResult } from '../useRomanChat';

const mockUseRomanChat = jest.fn();
jest.mock('../useRomanChat', () => ({ useRomanChat: (s: unknown) => mockUseRomanChat(s) }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanChat: true } };
});
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' }) }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));

let state: UseRomanChatResult;
beforeEach(() => {
  __resetPushTapRouterForTests();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  state = {
    phase: 'ready', session: null, isFirstOpen: false, messages: [], sending: false, sendError: null, nextCursor: null, loadingOlder: false,
    reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(), send: jest.fn(async () => 'sent' as const),
  };
  mockUseRomanChat.mockImplementation(() => state);
});
afterEach(() => jest.restoreAllMocks());

const Tabs = createBottomTabNavigator();
const You = createNativeStackNavigator();
const Empty = () => <View />;
const YouStack = () => (
  <You.Navigator screenOptions={{ headerShown: false }}>
    <You.Screen name="MoreIndex" component={Empty} />
    <You.Screen name="RomanChat">{() => <RomanChatScreen surface="client" />}</You.Screen>
  </You.Navigator>
);
async function launch() {
  const ref = createNavigationContainerRef<ParamListBase>();
  const page = await render(
    <NavigationContainer ref={ref}>
      <Tabs.Navigator screenOptions={{ headerShown: false }}><Tabs.Screen name="Home" component={Empty} /><Tabs.Screen name="MoreTab" component={YouStack} /></Tabs.Navigator>
    </NavigationContainer>,
  );
  attachPushNavigator(ref as never);
  setPushSession({ kind: 'app', userId: 'u1', role: 'student' });
  return { ref, page };
}

it.each([
  ['a notification on the phone', (): void => routePushTap('AIGuide', undefined, 'n-1')],
  ['a row of the notification list', (ref: Awaited<ReturnType<typeof launch>>['ref']): void => routeNotification({ actionScreen: 'AIGuide' } as never, ref as never)],
])('from %s the chat opens with the line', async (_from, tap) => {
  const { ref, page } = await launch();
  expect(page.queryByTestId('roman-chat-screen')).toBeNull();
  await act(async () => { tap(ref); });
  expect(ref.getCurrentRoute()?.name).toBe('RomanChat');
  expect(within(page.getByTestId('roman-chat-screen')).getByText(ROMAN_CHAT_LINE)).toBeTruthy();
});

const TURNS = [
  { id: 'r-1', role: 'roman', content: 'An easy ride on Thursday.', interrupted: false, createdAt: '2026-11-06T10:00:05Z' },
  { id: 'u-1', role: 'user', content: 'What is next?', interrupted: false, createdAt: '2026-11-06T10:00:00Z' },
] as UseRomanChatResult['messages'];
it.each((['client', 'coach'] as const).flatMap((surface) => ([
  ['loading', {}], ['offline', {}], ['unavailable', {}], ['error', {}], ['ready', {}], ['ready', { messages: TURNS }], ['ready', { messages: TURNS, sending: true }],
  ['ready', { messages: TURNS, sendError: { kind: 'generic', message: 'failed' } }],
] as const).map(([phase, more]) => [surface, phase, more] as const)))('%s, %s %j: it stands out of what scrolls, and is heard once', async (surface, phase, more) => {
  Object.assign(state, { phase }, more);
  const page = await render(<RomanChatScreen surface={surface} />);
  expect(heardOfRoman(page)).toEqual([phase === 'ready' ? `Message Roman. ${ROMAN_CHAT_LINE}` : ROMAN_CHAT_LINE]);
  expect(page.getAllByText(ROMAN_CHAT_LINE)).toHaveLength(1);
  const scrolls = page.queryByTestId('roman-message-list') ?? page.queryByTestId('roman-empty-scroll');
  expect(scrolls ? within(scrolls).queryByTestId('roman-chat-line') : null).toBeNull();
});
