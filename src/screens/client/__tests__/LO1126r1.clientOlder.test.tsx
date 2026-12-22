/**
 * LO-1126-1 (LO seat, growth-project-mobile#1126 round 1): a client taps Load older, reads what the coach wrote weeks ago,
 * and the coach writes, or a minute passes. The rows on the page must still be there: the coach's chat keeps them
 * (loadSinceNewest merges), the client's own chat reads the newest hundred and drops every row above them.
 */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import api from '../../../services/api';

const originalOS = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS }); });

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
const mockList = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: (...a: unknown[]) => mockList(...a), coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })), send: jest.fn(), markRead: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: async () => ({ data: {} }) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void | (() => void)) => { const R = jest.requireActual('react'); R.useEffect(() => cb(), [cb]); },
}));

import MessagesScreen from '../MessagesScreen';
import { featureFlags } from '../../../config/featureFlags';

const row = (id: string, body: string, minutesAgo: number) => ({ id, coach_id: 'coach-9', client_id: 'client-1', sender_id: 'coach-9', body, created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString() });
/** What the server keeps, oldest first; it answers the newest `limit` of them, or of those before a time. */
const thread = Array.from({ length: 130 }, (_, i) => row(`m-${i}`, `advice ${i}`, 20_000 - i * 60));
const server = async ({ before, limit }: { before?: string; limit: number }) => ({ data: { messages: thread.filter((m) => !before || m.created_at < before).slice(-limit) } });

beforeEach(() => {
  mockList.mockImplementation(server);
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => (url === '/messages/inbox'
    ? { data: { items: [{ thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: thread[0].created_at }], next_cursor: null, total_unread: 0 } }
    : { data: { items: [] } }));
  (api.post as unknown as jest.Mock).mockResolvedValue({ data: {} });
});
afterEach(() => { jest.restoreAllMocks(); });

const readingOlder = async (styleB: boolean) => {
  jest.replaceProperty(featureFlags, 'c3StyleB', styleB);
  const u = await render(<MessagesScreen />);
  await u.findByLabelText(/Message: advice 30\b/); // the oldest of the newest hundred
  await fireEvent.press(u.getByLabelText('Load older messages'));
  await u.findByLabelText(/Message: advice 3\b/); // written before those: what the client went back for
  const reads = mockList.mock.calls.length;
  return { u, read: async () => { await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(reads)); await act(async () => undefined); } };
};

describe.each([['the store build\'s look', true], ['the plain look', false]] as const)('LO-1126-1, the client\'s chat, %s', (_look, styleB) => {
  it('the coach writes while the client reads older messages: the rows being read stay on the page', async () => {
    const { u, read } = await readingOlder(styleB);
    await act(async () => { mockPing.arrives(); });
    await read();
    expect(Boolean(u.queryByLabelText(/Message: advice 3\b/))).toBe(true);
  });
});
