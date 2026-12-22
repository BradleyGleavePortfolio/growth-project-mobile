/**
 * LS lens, round 1 on m#1106: iPhone, a space opened in the quarter second in which the keyboard of the page before goes.
 * CommunitySpaceChatScreen reads Keyboard.isVisible() when it opens (true until keyboardDidHide) and then hears only
 * keyboardWillHide, which has already passed: the message box sits on the home indicator until the next open and close.
 */
import React from 'react';
import { DeviceEventEmitter, Keyboard, Platform, StyleSheet } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
const mockParams = { cohortId: 'space-a' };
const mockNavigation = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), replace: jest.fn(), addListener: () => () => undefined,
  getState: () => ({ index: 0, routes: [{ name: 'Here' }], routeNames: ['CommunityTab', 'CommunitySpaceChat'] }),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ params: mockParams }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
const mockUser = { id: 'client-1', role: 'student', email: 'jo@example.org', name: 'Jo Lee', firstName: 'Jo', coach_id: 'coach-1', profile: {} };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { members: [], next_cursor: null } })), post: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../hooks/useCommunity', () => ({
  useCommunityCohorts: () => ({ data: { cohorts: [{ id: 'space-a', workspace_id: 'ws', name: 'Morning crew', member_count: 3, my_role: 'client', kind: 'chat' }] }, isLoading: false, isError: false, refetch: jest.fn() }),
}));
const mockChat = {
  messages: [], pending: [], noAccess: false, readSettled: true, readCursor: null, reply: null, held: null,
  list: { isSuccess: true, isLoading: false, isError: false, hasNextPage: false, data: { pages: [{}] } },
  setReply: jest.fn(), setHeld: jest.fn(), readable: jest.fn(), markRead: jest.fn(async () => true), send: jest.fn(),
};
jest.mock('../components/community/space-chat/useSpaceChat', () => ({ useSpaceChat: () => mockChat }));
jest.mock('../components/community/space-chat/useSpaceVoiceOutbox', () => ({ useSpaceVoiceOutbox: () => ({ rows: [], send: jest.fn() }) }));
jest.mock('../components/community/SpaceDrawer', () => ({ SpaceListButton: () => null }));

import CommunitySpaceChatScreen from '../screens/community/CommunitySpaceChatScreen';

const HOME = 34;
const at = (screenY: number, height: number) => ({ endCoordinates: { screenX: 0, screenY, width: 390, height }, duration: 250, easing: 'keyboard' });
const emit = (name: string, e: unknown) => act(async () => { DeviceEventEmitter.emit(name, e); });
const realOS = Platform.OS;
beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' }); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

it('keeps the message box clear of the home indicator', async () => {
  expect(Keyboard.isVisible()).toBe(false); // in the app the keyboard module is awake long before this page
  await emit('keyboardWillShow', at(508, 336));
  await emit('keyboardDidShow', at(508, 336));
  await emit('keyboardWillHide', at(844, 0)); // the page before puts the keyboard down
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: HOME, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}><CommunitySpaceChatScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.getByTestId('space-chat-composer')).toBeTruthy());
  await emit('keyboardDidHide', at(844, 0));
  const padding = () => (StyleSheet.flatten(view.getByTestId('space-chat-composer').props.style as never) as { paddingBottom?: number }).paddingBottom ?? 0;
  expect(padding()).toBeGreaterThanOrEqual(HOME);
});
