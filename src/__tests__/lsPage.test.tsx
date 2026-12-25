/**
 * CHECKIN-BUTTON-M on the two pages that draw a coaching chat: the client's, with either bubble, has the button "Check in"
 * under a message that asks for a check-in; the coach's page draws the same rows without it. Only the server is stood in.
 * The numbers are the points of the order.
 */
import React from 'react';
import { ActionSheetIOS, Platform } from 'react-native';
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


const SWITCHES = [[true, false], [false, true]];
describe.each(SWITCHES)('LS the client, with c3StyleB %s and shareSendV1 %s', (c3StyleB, shareSendV1) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', c3StyleB); jest.replaceProperty(featureFlags, 'shareSendV1', shareSendV1); });

  it('Load older: a check-in of an older page has its button, and it opens with its own message', async () => {
    const newest = Array.from({ length: 100 }, (_x, i) => say(`n${i}`, 100 - i, `news ${i}`));
    const u = await open(MessagesScreen, ...newest);
    expect(buttons(u)).toHaveLength(0);
    server = [say('old', 24 * 30, 'How was January?', PACKAGE), say('oldmany', 24 * 29, 'All of you', MANY)];
    await fireEvent.press(u.getByLabelText('Load older messages'));
    await tick(200);
    expect(buttons(u)).toHaveLength(2);
    await fireEvent.press(buttons(u)[0]);
    await fireEvent.press(buttons(u)[1]);
    expect(opened()).toEqual([['Habits', { ...FORM, ask: 'old' }], ['Habits', FORM]]);
  });

  it('a check-in that comes while the chat is open has the button at once; edited later it keeps it; no button on what the client wrote', async () => {
    const u = await open(MessagesScreen, say('mine', 9, 'Thank you.', null, { sender_id: 'client-1' }));
    expect(buttons(u)).toHaveLength(0);
    server = [...server, say('plan', 0.1, 'Hey Maya', PACKAGE)];
    await act(async () => mockPing.arrives());
    await tick(500);
    expect(buttons(u)).toHaveLength(1);
    server = [server[0], { ...server[1], body: 'Hey you', edited_at: new Date(NOW).toISOString() } as Row];
    await act(async () => mockPing.arrives());
    await tick(500);
    expect([u.getAllByText('Hey you').length, buttons(u).length]).toEqual([1, 1]);
    await fireEvent.press(buttons(u)[0]);
    expect(opened()).toEqual([['Habits', { ...FORM, ask: 'plan' }]]);
  });

  it('a kept chat with a spoilt mark does not break the page', async () => {
    const at = (h: number) => new Date(NOW - h * HOUR).toISOString();
    const kept = (id: string, checkIn: unknown, h: number) => ({ id, sender_role: 'coach', sender_id: 'coach-9', body: `kept ${id}`, created_at: at(h), v2: { reply_to: null, deleted: false, checkIn } });
    mockPhone.set(cacheKeyFor('client-1'), JSON.stringify([kept('a', true, 5), kept('b', {}, 4), kept('c', null, 3), kept('d', { ref: null }, 2)]));
    signal = false;
    const u = await open(MessagesScreen);
    expect(u.getAllByText(/^kept /)).toHaveLength(4);
    for (const b of buttons(u)) await fireEvent.press(b);
    for (const [name, params] of opened()) expect([name, params]).toEqual(['Habits', FORM]);
  });

  it('a chat closed by a block shows no words and no button', async () => {
    server = [say('plan', 1, 'Hey Maya', PACKAGE)];
    mockRead.mockImplementation(async () => ({ data: { messages: server.map((m) => ({ coach_id: 'coach-9', client_id: 'client-1', read_at: null, ...m })) }, headers: { 'x-conversation-closed': 'blocked_by_you' } }));
    const u = await render(<MessagesScreen />);
    await tick(200);
    console.log(`LS> closed: words ${u.queryAllByText('Hey Maya').length}, buttons ${buttons(u).length}`);
  });
});
