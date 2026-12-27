/** Seat LO, mobile#1320: the client answers a message of the coach (hold, Reply). Scratch, not for merging. */
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { neutral, lightTokens } from '../theme/tokens';

const mockWhen = new Date(Date.now() - 3 * 86_400_000).toISOString();
const mockRows = [{ id: 'a', coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body: 'words of a', created_at: mockWhen }];
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: async () => ({ data: { messages: mockRows }, headers: {} }), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
const mockUser = { id: 'client-1', role: 'student', name: 'Jordan Blake', firstName: 'Jordan', coach_id: 'coach-9' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }), readBlockList: async () => undefined }));
jest.mock('../config/featureFlags', () => { const real = jest.requireActual('../config/featureFlags'); return { ...real, featureFlags: { ...real.featureFlags, c3StyleB: true } }; });
jest.mock('../storage/mmkv', () => { const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined }; return { prefsStorage: store, cacheStorage: store }; });
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'chat', name: 'Chat', params: {} }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, getParent: () => ({ navigate: jest.fn() }) }),
  usePreventRemove: jest.fn(),
  useFocusEffect: (cb: () => void | (() => void)) => { jest.requireActual('react').useEffect(() => cb(), [cb]); },
}));
import MessagesScreen from '../screens/client/MessagesScreen';
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); }); // its menu is drawn in the app
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => { setTimeout(r, 0); }); });
afterEach(async () => { await cleanup(); queryClient.clear(); });

it('hold, Reply: the strip over the box is white too ("every page white", #DYN-E101)', async () => {
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => (url === '/v1/clients/me/coach' ? { data: { id: 'coach-9', name: 'Sam Carter' } } : { data: { items: [], next_cursor: null, total_unread: 0 } }));
  const u = await render(<MessagesScreen />);
  await settle();
  await fireEvent(u.getByLabelText(/^Message: words of a\./), 'longPress');
  await settle();
  await fireEvent.press(u.getByText('Reply'));
  await settle();
  const strip = u.getByLabelText('Replying to Sam Carter');
  expect([neutral[0], lightTokens.bgPrimary]).toContain((StyleSheet.flatten(strip.props.style as never) as { backgroundColor: string }).backgroundColor);
});
