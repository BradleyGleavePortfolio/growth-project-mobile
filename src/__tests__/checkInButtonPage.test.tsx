/**
 * CHECKIN-BUTTON-M on the two pages that draw a coaching chat: the client's, with either bubble, has the button "Check in"
 * under a message that asks for a check-in; the coach's page draws the same rows without it. Only the server is stood in.
 * The numbers are the points of the order.
 */
import React from 'react';
import { ActionSheetIOS, Platform } from 'react-native';
import { act, fireEvent, render, userEvent } from '@testing-library/react-native';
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

const SWITCHES = [[true, false], [true, true], [false, false], [false, true]];
describe.each(SWITCHES)('the client, with c3StyleB %s and shareSendV1 %s', (c3StyleB, shareSendV1) => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'c3StyleB', c3StyleB); jest.replaceProperty(featureFlags, 'shareSendV1', shareSendV1); });

  it('21: one tap opens the check-in form; only a check-in of a package hands its message along', async () => {
    const u = await open(MessagesScreen,
      say('old', 24 * 90, 'How was January?', PACKAGE), say('text', 30, 'Good work on Friday.'), say('mine', 29, 'Thank you.', null, { sender_id: 'client-1' }),
      say('many', 5, 'Everyone, a minute to check in.', MANY), say('gone', 4, '', PACKAGE, { deleted: true }), say('plan', 1, 'Hey Maya, how did this week go?', PACKAGE));
    expect(buttons(u)).toHaveLength(3); // the old one, the one to many clients, the one of the plan
    for (const button of buttons(u)) await fireEvent.press(button);
    expect(opened()).toEqual([['Habits', { ...FORM, ask: 'old' }], ['Habits', FORM], ['Habits', { ...FORM, ask: 'plan' }]]);
    expect(opened()[1][1]).not.toHaveProperty('ask');
  });

  it('22: a long press on the words brings the menu of the message, a tap on the button does not', async () => {
    const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    const u = await open(MessagesScreen, say('plan', 1, 'Hey Maya, how did this week go?', PACKAGE));
    await fireEvent.press(buttons(u)[0]);
    expect([menu.mock.calls.length, opened().length]).toEqual([0, 1]);
    await userEvent.longPress(u.getByRole('button', { name: /^Message: Hey Maya/ })); // a finger, not a handler found above it
    await tick(100);
    expect([menu.mock.calls[0]?.[0].options.slice(0, 2), opened().length]).toEqual([['Reply', 'Copy'], 1]);
  });

  it('23: the chat kept on the phone shows the button after a start without a signal, and it works', async () => {
    const first = await open(MessagesScreen, say('many', 5, 'Everyone, a minute to check in.', MANY), say('plan', 1, 'Hey Maya, how did this week go?', PACKAGE));
    await first.unmount();
    expect(mockPhone.get(cacheKeyFor('client-1'))).toContain('Hey Maya');
    signal = false;
    const u = await open(MessagesScreen);
    expect(buttons(u)).toHaveLength(2);
    await fireEvent.press(buttons(u)[1]);
    await fireEvent.press(buttons(u)[0]);
    expect(opened()).toEqual([['Habits', { ...FORM, ask: 'plan' }], ['Habits', FORM]]);
  });

  it('23: a chat kept by a build without the button gets it with the next read', async () => {
    const at = new Date(NOW - HOUR).toISOString();
    mockPhone.set(cacheKeyFor('client-1'), JSON.stringify([{ id: 'plan', sender_role: 'coach', sender_id: 'coach-9', body: 'Hey Maya', created_at: at, v2: { reply_to: null, deleted: false } }]));
    signal = false;
    const u = await open(MessagesScreen);
    expect([u.getAllByText('Hey Maya').length, buttons(u).length]).toEqual([1, 0]);
    signal = true;
    server = [say('plan', 1, 'Hey Maya', PACKAGE)];
    await act(async () => mockPing.arrives());
    await tick(100);
    expect(buttons(u)).toHaveLength(1);
  });

  it('21: deleted while the chat is open: the button goes with the words', async () => {
    const u = await open(MessagesScreen, say('plan', 1, 'Hey Maya', PACKAGE));
    expect(buttons(u)).toHaveLength(1);
    server = [say('plan', 1, '', PACKAGE, { deleted: true })];
    await act(async () => mockPing.arrives());
    await tick(100);
    expect([u.getAllByText('Message deleted').length, buttons(u).length]).toEqual([1, 0]);
  });

  it('attack: cards of types this app does not know, or broken ones, stand as their words; twenty check-ins each open their own', async () => {
    const strange: Card[] = [{ card_type: 'time_offer', ref_id: 'x', snapshot: { times: [[1], [2]] } }, { card_type: 'check_in_2', snapshot: [] }, [] as never, 'check_in' as never, { card_type: 'workout' }];
    const u = await open(MessagesScreen, ...strange.map((card, i) => say(`s${i}`, 100 - i, `strange ${i}`, card)));
    expect([buttons(u).length, u.getAllByText(/^strange \d$/).length]).toEqual([0, 5]);
    server = Array.from({ length: 20 }, (_x, i) => say(`c${i}`, 20 - i, `week ${i}`, { card_type: 'check_in', ref_id: `piece-${i}`, snapshot: i % 2 ? undefined : { questions: [{ id: 'q', kind: 'words' }], list: [1, [2]] } }));
    await act(async () => mockPing.arrives());
    await tick(100);
    // The list draws the first ones and the rest as the reader comes to them; every one that is drawn has its own button.
    const drawn = u.getAllByText(/^week \d+$/).map((t) => `c${String(t.props.children).split(' ')[1]}`);
    expect(drawn.length).toBeGreaterThanOrEqual(10);
    expect(buttons(u)).toHaveLength(drawn.length);
    for (const button of buttons(u)) await fireEvent.press(button);
    expect(opened()).toEqual(drawn.map((id) => ['Habits', { ...FORM, ask: id }]));
  });
});

it('21: the coach reads the same rows on the coach\'s own page and has no such button', async () => {
  Object.assign(mockUser, { id: 'coach-9', role: 'coach', name: 'Kim Ellis' });
  const u = await open(ClientMessagesScreen, say('many', 5, 'Everyone, a minute to check in.', MANY), say('plan', 1, 'Hey Maya, how did this week go?', PACKAGE));
  expect([u.getAllByText(/check in\.|this week go/).length, buttons(u).length, u.queryAllByText('Check in').length]).toEqual([2, 0, 0]);
});
