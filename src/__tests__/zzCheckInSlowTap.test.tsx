/**
 * CHECKIN-BUTTON-M on the two pages that draw a coaching chat: the client's, with either bubble, has the button "Check in"
 * under a message that asks for a check-in; the coach's page draws the same rows without it. Only the server is stood in.
 * The numbers are the points of the order.
 */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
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
const mockSaveForm = jest.fn();
const mockSavedRow: object[] = [];
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }) }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-9', name: 'Kim Ellis' }], isLoading: false }) }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: () => mockRead(), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  coachApi: { getClientMessages: () => mockRead(), markClientThreadRead: async () => ({ data: {} }), sendClientMessage: jest.fn() },
  habitsApi: { getAll: async () => ({ data: [] }), getLogs: async () => ({ data: [] }), logHabit: jest.fn(), create: jest.fn(), delete: jest.fn() },
  checkInsApi: { list: async () => ({ data: mockSavedRow.map((r) => r) }), save: (...a: unknown[]) => mockSaveForm(...a) },
  profileApi: { get: async () => ({ data: {} }) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ onRealtimeAuthRefresh: () => undefined, subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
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
import HabitsScreen from '../screens/client/HabitsScreen';
import { onPhone, type Part } from '../testSupport/phoneScreen';
import { featureFlags } from '../config/featureFlags';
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


type Placed = ReturnType<typeof onPhone>[number];
const end = (p: Placed) => p.y + p.height;
const near = (a: Placed, b: Placed) => a.x < b.x + b.width && b.x < a.x + a.width;
const FORM_PAGE = () => <QueryClientProvider client={queryClient}><HabitsScreen initialTab="checkin" /></QueryClientProvider>;
const PHONES = [[320, 568, 20, 64], [360, 640, 20, 64], [375, 667, 20, 64], [390, 844, 59, 98]] as const;
it.each(PHONES.flatMap(([w, h, top, bar]) => [1, 1.3, 2].map((t) => [w, h, t, top, bar] as const)))('SLOW TAP %i by %i, text %d: Save of the form lies under the box of the chat, never where the button was', async (width, height, text, top, bar) => {
  Dimensions.set({ window: { width, height, scale: 2, fontScale: text } });
  jest.replaceProperty(featureFlags, 'c3StyleB', true);
  const chat = await open(MessagesScreen, say('text', 30, 'Good work on Friday.'), say('plan', 1, 'Hey Maya, how did this week go? Take a minute to check in.', PACKAGE));
  const room = height - bar;
  const insets = { top, bottom: 0, left: 0, right: 0 };
  const laidChat = onPhone([chat.toJSON()].flat() as unknown as Part[], { width, height: room, fontScale: text, insets } as never);
  const box = laidChat.find((p) => p.part.props.accessibilityLabel === 'Message text')!;
  const list = laidChat.filter((p) => /ScrollView/.test(p.part.type)).sort((a, b) => b.height - a.height)[0];
  const button = laidChat.find((p) => p.part.props.accessibilityLabel === 'Check in')!;
  await chat.unmount();
  const form = await render(<FORM_PAGE />);
  await tick(100);
  const formTop = 44 + top; // the page stands under the bar of the navigator
  const laidForm = onPhone([form.toJSON()].flat() as unknown as Part[], { width, height: room - formTop, fontScale: text, insets: { top: 0, bottom: 0, left: 0, right: 0 } } as never);
  const save = laidForm.find((p) => p.part.props.testID === 'checkin-save')!;
  const presses = laidForm.filter((p) => ['button', 'radio', 'tab'].includes(String(p.part.props.accessibilityRole))).map((p) => ({ ...p, y: p.y + formTop }));
  const under = presses.filter((p) => near(p, button)).map((p) => `${p.part.props.accessibilityLabel}@${Math.round(p.y)}`);
  process.stdout.write(`\nSLOW w${width} h${height} t${text}: list ends ${Math.round(end(list))}, box from ${Math.round(box.y)}, Save from ${Math.round(save.y + formTop)} to ${Math.round(end(save) + formTop)} of ${room}; form: ${under.join(' ')}\n`);
  expect(save.y + formTop).toBeGreaterThanOrEqual(end(list));
  await fireEvent.press(form.getByTestId('checkin-save')); // and if it is hit all the same: nothing chosen, nothing sent
  await tick(500);
  expect(mockSaveForm).not.toHaveBeenCalled();
  expect(form.getByText('Choose an answer or write a line first.')).toBeTruthy();
});
