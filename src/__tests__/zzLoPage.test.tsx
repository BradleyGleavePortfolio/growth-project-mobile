/**
 * CHECKIN-BUTTON-M on the two pages that draw a coaching chat: the client's, with either bubble, has the button "Check in"
 * under a message that asks for a check-in; the coach's page draws the same rows without it. Only the server is stood in.
 * The numbers are the points of the order.
 */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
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


const WEEK = 'Hey Maya, how did this week go? Take a minute to check in.';
type Placed = ReturnType<typeof onPhone>[number];
const end = (p: Placed) => p.y + p.height;
// width, height, the clock's room, the tab bar with the room under it
const PHONES = [[320, 568, 20, 64], [360, 640, 20, 64], [375, 667, 20, 64], [390, 844, 59, 98]] as const;
describe.each([true, false])('the whole page, c3StyleB %s', (c3StyleB) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', c3StyleB); jest.replaceProperty(featureFlags, 'shareSendV1', false); });
  it.each(PHONES.flatMap(([w, h, top, bar]) => [1, 1.3, 2, 3.12].map((t) => [w, h, t, top, bar] as const)))('%i by %i, text %d: the newest check-in: the whole button is in sight without a scroll', async (width, height, fontScale, top, bar) => {
    Dimensions.set({ window: { width, height, scale: 2, fontScale } });
    const u = await open(MessagesScreen, say('text', 30, 'Good work on Friday.'), say('plan', 1, WEEK, PACKAGE));
    const laid = onPhone([u.toJSON()].flat() as unknown as Part[], { width, height: height - bar, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } } as never);
    const list = laid.filter((p) => /ScrollView/.test(p.part.type)).sort((a, b) => b.height - a.height)[0];
    const button = laid.find((p) => p.part.props.accessibilityLabel === 'Check in')!;
    const words = laid.find((p) => p.part.type === 'Text' && (p.part.children ?? []).join('') === WEEK)!;
    const inside = laid.filter((p) => p.y >= list.y - 1 && p !== list);
    const box = laid.find((p) => p.part.props.accessibilityLabel === 'Message text')!;
    const ground = laid.filter((p) => p.part.type === 'View' && (p.part.children ?? []).some((c) => typeof c !== 'string' && c.props.accessibilityLabel === 'Check in'))[0];
    const content = laid[laid.indexOf(list) + 1]; // the list's own content, from its first message to its foot
    const last = Math.max(end(content), end(ground) + 8);
    const over = Math.max(0, last - end(list)); // so far the list is scrolled to stand at its end
    const at = button.y - over;
    process.stdout.write(`\nPAGE B${c3StyleB} ${width}x${height} t${fontScale}: list ${Math.round(list.y)}-${Math.round(end(list))} scrolled ${Math.round(over)}, words from ${Math.round(words.y - over)}, button ${Math.round(at)}-${Math.round(at + button.height)} w${Math.round(button.width)}, box ${Math.round(box.y)} content ${Math.round(end(content))} (${inside.length})\n`);
    expect(at).toBeGreaterThanOrEqual(list.y);
    expect(at + button.height).toBeLessThanOrEqual(end(list));
  });

  it('VoiceOver walks the page: the coach\'s words, then the button, then the next message; nothing else is new', async () => {
    const u = await open(MessagesScreen, say('text', 30, 'Good work on Friday.'), say('plan', 2, WEEK, PACKAGE), say('next', 1, 'No rush.'));
    const says = reached(u.container as unknown as Drawn).map((s) => s.says);
    process.stdout.write(`\nVO B${c3StyleB}: ${JSON.stringify(says)}\n`);
    const i = says.findIndex((s) => s.includes('Take a minute'));
    expect(says[i + 1]).toBe('Check in');
    expect(says.filter((s) => s === 'Check in')).toHaveLength(1);
  });

  it('a check-in the client pins keeps its button while the answer of the pin has no card', async () => {
    const u = await open(MessagesScreen, say('plan', 2, WEEK, PACKAGE));
    server = [say('plan', 2, WEEK, PACKAGE, { pinned_at: new Date(NOW).toISOString() } as never)];
    await act(async () => mockPing.arrives());
    await tick(100);
    expect(buttons(u)).toHaveLength(1);
  });

  it('a card that goes from one read to the next (the server\'s switch turned off) takes the button and leaves the words', async () => {
    const u = await open(MessagesScreen, say('plan', 2, WEEK, PACKAGE));
    expect(buttons(u)).toHaveLength(1);
    server = [say('plan', 2, WEEK, null)];
    await act(async () => mockPing.arrives());
    await tick(100);
    expect([buttons(u).length, u.getAllByText(WEEK).length]).toEqual([0, 1]);
  });
});
