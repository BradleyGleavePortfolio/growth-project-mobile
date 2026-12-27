/** Seat LO, mobile#1320: midnight, wrong clocks and both sides of one short chat. Scratch, not for merging. */
import React from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { dayB } from '../components/messaging/StyleBThread';

const mockServer = { rows: [] as object[], fails: false };
const mockList = async () => { if (mockServer.fails) throw Object.assign(new Error('down'), { response: { status: 503 } }); return { data: { messages: mockServer.rows }, headers: {} }; };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(async () => ({ data: {} })), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: () => mockList(), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  coachApi: { getClientMessages: () => mockList(), markClientThreadRead: async () => ({ data: {} }), sendClientMessage: jest.fn() },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
const mockUser = { id: 'client-1', role: 'student', name: 'Jordan Blake', firstName: 'Jordan', coach_id: 'coach-9' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }), readBlockList: async () => undefined }));
jest.mock('../hooks/useNetworkStatus', () => ({ ...jest.requireActual('../hooks/useNetworkStatus'), useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }) }));
jest.mock('../config/featureFlags', () => {
  const real = jest.requireActual('../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, c3StyleB: true, romanDraftMark: true } };
});
jest.mock('../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'chat', name: 'Chat', params: { clientId: 'client-1', clientName: 'Alice Smith' } }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, getParent: () => ({ navigate: jest.fn() }) }),
  usePreventRemove: jest.fn(),
  useFocusEffect: (cb: () => void | (() => void)) => { jest.requireActual('react').useEffect(() => cb(), [cb]); },
}));
import MessagesScreen from '../screens/client/MessagesScreen';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';

const row = (id: string, from: 'coach' | 'client', when: Date) => ({ id, coach_id: 'coach-9', client_id: 'client-1', sender_id: from === 'coach' ? 'coach-9' : 'client-1', body: `words of ${id}`, created_at: when.toISOString() });
const night = (h: number, m: number, d = 13) => new Date(2026, 9, d, h, m, 0);
const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); await jest.advanceTimersByTimeAsync(1); });
beforeEach(() => {
  jest.useFakeTimers({ now: night(23, 58), doNotFake: ['performance'] as never });
  (api.get as unknown as jest.Mock).mockImplementation(async (url: string) => (url === '/v1/clients/me/coach' ? { data: { id: 'coach-9', name: 'Sam Carter' } } : { data: { items: [], next_cursor: null, total_unread: 0 } }));
  mockServer.fails = false;
  mockServer.rows = [row('a', 'coach', night(21, 0)), row('b', 'client', night(23, 41))];
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.useRealTimers(); });

describe.each([['client', MessagesScreen], ['coach', ClientMessagesScreen]] as const)('%s', (side, Page) => {
  it('a chat left open over midnight says Yesterday after its next read, and a new one stands under Today', async () => {
    const u = await render(<Page />);
    await flush();
    expect([u.queryAllByText('Today').length, u.queryAllByText('Yesterday').length]).toEqual([1, 0]);
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000 * 4); });
    await flush();
    expect([u.queryAllByText('Today').length, u.queryAllByText('Yesterday').length]).toEqual([0, 1]);
    mockServer.rows = [...mockServer.rows, row('c', 'coach', night(0, 3, 14))];
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000 * 2); });
    await flush();
    expect([u.queryAllByText('Today').length, u.queryAllByText('Yesterday').length]).toEqual([1, 1]);
  });
  it('the reads after midnight all fail', async () => {
    const u = await render(<Page />);
    await flush();
    mockServer.fails = true;
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000 * 6); });
    await flush();
    console.log(side, 'after midnight, server down:', u.queryAllByText('Today').length, 'Today', u.queryAllByText('Yesterday').length, 'Yesterday');
  });
  it('where two messages stand', async () => {
    const u = await render(<Page />);
    await flush();
    let list = u.getByLabelText(/words of a\./).parent!;
    while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
    console.log(side, 'list ground', JSON.stringify(StyleSheet.flatten(list.props.contentContainerStyle)));
    expect(FlatList).toBeTruthy();
  });
});

it('dayB: clock wrong by a day, summer time, a new year, a time that is none', () => {
  jest.setSystemTime(new Date(2026, 2, 9, 0, 30)); // the day after the US change of 8 March
  expect([dayB(new Date(2026, 2, 8, 0, 10).toISOString()), dayB(new Date(2026, 2, 8, 23, 59).toISOString()), dayB(new Date(2026, 2, 7, 23, 59).toISOString())]).toEqual(['Yesterday', 'Yesterday', 'Sat, Mar 7']);
  jest.setSystemTime(new Date(2026, 10, 2, 0, 10)); // the day after the US change of 1 November (25 hours)
  expect([dayB(new Date(2026, 10, 1, 0, 5).toISOString()), dayB(new Date(2026, 9, 31, 23, 55).toISOString())]).toEqual(['Yesterday', 'Sat, Oct 31']);
  jest.setSystemTime(new Date(2027, 0, 1, 8, 0));
  expect([dayB(new Date(2026, 11, 31, 23, 0).toISOString()), dayB(new Date(2027, 0, 2, 9, 0).toISOString())]).toEqual(['Yesterday', 'Sat, Jan 2']);
  expect(dayB('nothing')).toBe('Invalid Date');
});
