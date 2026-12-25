/**
 * CHECKIN-BUTTON-M on the two pages that draw a coaching chat: the client's, with either bubble, has the button "Check in"
 * under a message that asks for a check-in; the coach's page draws the same rows without it. Only the server is stood in.
 * The numbers are the points of the order.
 */
import React from 'react';
import { ActionSheetIOS, Platform } from 'react-native';
import { act, render, userEvent } from '@testing-library/react-native';
import api from '../services/api';

jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
const mockPhone = new Map<string, string>(); // what the phone keeps for the next start
jest.mock('../storage/mmkv', () => {
  const store = { getString: (k: string) => mockPhone.get(k), getStringAsync: async () => undefined, set: async (k: string, v: string) => { mockPhone.set(k, v); }, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
const mockRead = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: () => mockRead(), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  coachApi: { getClientMessages: () => mockRead(), markClientThreadRead: async () => ({ data: {} }), sendClientMessage: jest.fn() },
  profileApi: { get: async () => ({ data: {} }) },
}));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
const mockUser = { id: 'client-1', role: 'student', name: 'Maya Torres' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ ...mockUser }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => ({ ...mockUser }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }), readBlockList: async () => undefined }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: mockUser.role === 'coach' ? { clientId: 'client-1', clientName: 'Maya Torres' } : undefined }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: mockNavigate, setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void | (() => void)) => jest.requireActual('react').useEffect(() => cb(), [cb]),
}));

import MessagesScreen, { cacheKeyFor } from '../screens/client/MessagesScreen';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { onPhone, type Part } from '../testSupport/phoneScreen';
import { reached, type Drawn } from '../testSupport/voiceOver';
import { queryClient } from '../services/queryClient';

const NOW = Date.parse('2027-03-07T17:05:00.000Z');
const HOUR = 3_600_000;
type Card = { card_type: string; ref_id?: unknown; snapshot?: unknown } | null;
type Row = { id: string; sender_id: string; body: string; created_at: string; card: Card; deleted?: boolean };
const say = (id: string, hoursAgo: number, body: string, card: Card = null, o: Partial<Row> = {}): Row =>
  ({ id, sender_id: 'coach-9', body, created_at: new Date(NOW - hoursAgo * HOUR).toISOString(), card, ...o });
const PACKAGE: Card = { card_type: 'check_in', ref_id: 'piece-1', snapshot: { title: 'Check-in', note: null } };
const MANY: Card = { card_type: 'check_in', ref_id: null, snapshot: { title: 'Check-in', note: null } };
const FORM = { initialTab: 'checkin' };
let server: Row[] = [];
let signal = true;

const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
type U = Awaited<ReturnType<typeof render>>;
const open = async (Page: React.ComponentType, ...rows: Row[]) => {
  server = rows;
  const u = await render(<Page />);
  await tick(100);
  return u;
};
/** The buttons on the page, from the oldest message to the newest. */
const buttons = (u: U) => u.queryAllByRole('button', { name: 'Check in' });
const opened = () => mockNavigate.mock.calls as [string, object?][];
const os = Platform.OS;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  mockPhone.clear();
  queryClient.clear();
  Object.assign(mockUser, { id: 'client-1', role: 'student', name: 'Maya Torres' });
  signal = true;
  mockRead.mockImplementation(async () => {
    if (!signal) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    return { data: { messages: server.map((m) => ({ coach_id: 'coach-9', client_id: 'client-1', read_at: null, ...m })) }, headers: {} };
  });
  (api.get as jest.Mock).mockImplementation(async (url: string) => ({ data: url === '/v1/clients/me/coach' ? { id: 'coach-9', name: 'Kim Ellis' } : { items: [], next_cursor: null, total_unread: 0 } }));
  (api.post as jest.Mock).mockResolvedValue({ data: {} });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }); });


const WEEK = 'Hey Maya, how did this week go?';
describe.each([true, false])('LO: a real finger, c3StyleB %s', (c3StyleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', c3StyleB); });
  it('a hold on the words of a check-in opens the menu, a hold on the button opens no menu, a tap on the words does nothing', async () => {
    const finger = userEvent.setup({ advanceTimers: jest.advanceTimersByTimeAsync } as never);
    const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    const u = await open(MessagesScreen, say('plan', 1, WEEK, PACKAGE));
    const words = u.getByRole('button', { name: /^Message: Hey Maya/ });
    await finger.press(words);
    expect([menu.mock.calls.length, opened().length]).toEqual([0, 0]);
    await finger.longPress(words, { duration: 600 });
    await tick(100);
    expect([menu.mock.calls[0]?.[0].options.slice(0, 2), opened().length]).toEqual([['Reply', 'Copy'], 0]);
    menu.mockClear();
    await finger.longPress(buttons(u)[0], { duration: 600 });
    await tick(100);
    process.stdout.write(`\nHOLD on the button, B${c3StyleB}: menu ${menu.mock.calls.length}, form ${opened().length}\n`);
    expect(menu).not.toHaveBeenCalled();
    await finger.press(buttons(u)[0]);
    expect(opened().at(-1)).toEqual(['Habits', { ...FORM, ask: 'plan' }]);
  });
});
