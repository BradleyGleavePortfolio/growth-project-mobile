/**
 * LS seat, m#1126 round 1. Two cases that fail at the head of the pull request, and one that passes.
 * 1: a message that arrives under a coach who is reading further up is marked as read, unseen.
 * 2: back on the page after more than one page of new messages, the ones in the middle can never be loaded.
 * 3: a coach at the newest message still marks it as read (this one passes). The set-up is the V2 file's own.
 */
import React from 'react';
import { FlatList, Platform } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import ClientMessagesScreen from '../ClientMessagesScreen';
import api from '../../../services/api';

const originalOS = Platform.OS;
beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});
afterAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
});

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});

const mockRows: Array<Record<string, unknown>> = [];
const mockGetClientMessages = jest.fn(async (..._a: unknown[]) => ({ data: { messages: mockRows } }));
const mockLegacySend = jest.fn(async (_id: string, body: string) => ({
  data: { id: 'legacy-new', sender_id: 'coach-1', body, created_at: new Date().toISOString() },
}));
const mockLegacyRead = jest.fn(async (..._a: unknown[]) => ({ data: {} }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  coachApi: {
    getClientMessages: (...a: unknown[]) => mockGetClientMessages(...a),
    markClientThreadRead: (...a: unknown[]) => mockLegacyRead(...a),
    sendClientMessage: (...a: unknown[]) => mockLegacySend(...(a as [string, string])),
  },
}));
const mockSubs: Array<{ userId: string; onPing: () => void }> = [];
jest.mock('../../../services/realtime', () => ({
  subscribeToMessages: (userId: string, onPing: () => void) => {
    mockSubs.push({ userId, onPing });
    return () => undefined;
  },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockFocus: { again: () => void } = { again: () => undefined };
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
    useRoute: () => ({ params: { clientId: 'client-1', clientName: 'Alice Smith' } }),
    usePreventRemove: jest.fn(), // rendered outside a navigator
    useFocusEffect: (cb: () => () => void) => {
      const R = require('react');
      mockFocus.again = cb;
      // eslint-disable-next-line react-hooks/exhaustive-deps
      R.useEffect(() => cb(), [cb]);
    },
  };
});

const getMock = api.get as unknown as jest.Mock;
const postMock = api.post as unknown as jest.Mock;
const patchMock = api.patch as unknown as jest.Mock;
const deleteMock = api.delete as unknown as jest.Mock;
const BASE = '/coach/clients/client-1/messages';
const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const row = (o: Record<string, unknown>) => ({ coach_id: 'coach-1', client_id: 'client-1', created_at: recent, ...o });

beforeEach(() => {
  mockRows.length = 0;
  mockRows.push(
    row({ id: 'm1', sender_id: 'client-1', body: 'from the client' }),
    row({ id: 'm2', sender_id: 'coach-1', body: 'from the coach', edited_at: recent }),
    row({ id: 'm3', sender_id: 'client-1', body: null, deleted: true }),
  );
  [getMock, postMock, patchMock, deleteMock, mockLegacySend, mockLegacyRead].forEach((m) => m.mockReset());
  getMock.mockImplementation(async (url: string) => (url === `${BASE}/pins` ? { data: { items: [] } } : { data: {} }));
  postMock.mockResolvedValue({ data: {} });
  mockLegacySend.mockImplementation(async (_id: string, body: string) => ({
    data: { id: 'legacy-new', sender_id: 'coach-1', body, created_at: new Date().toISOString() },
  }));
});

type View = Awaited<ReturnType<typeof render>>;
async function listOf(u: View, text: RegExp) {
  let list = (await u.findAllByLabelText(text))[0].parent!;
  while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
  return list;
}
const at = (y: number, content = 1400) => ({ nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: content }, layoutMeasurement: { width: 360, height: 560 } } });
const readUpTo = () => postMock.mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, body]) => JSON.stringify(body));
const ping = () => act(async () => mockSubs[mockSubs.length - 1].onPing());

beforeEach(() => {
  mockSubs.length = 0;
  mockGetClientMessages.mockClear();
  jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it.each([
  ['at the newest message: it is read', 840, true],
  ['reading further up: it is not read until the coach comes down to it', 200, false],
])('a message arrives while the coach is %s', async (_where, y, read) => {
  const u = await render(<ClientMessagesScreen />);
  const list = await listOf(u, /Message: from the client/);
  await fireEvent.scroll(list, at(840));
  await fireEvent.scroll(list, at(y));
  mockRows.push(row({ id: 'm9', sender_id: 'client-1', body: 'my knee hurts', created_at: new Date().toISOString() }));
  await ping();
  await u.findAllByLabelText(/Message: my knee hurts/);
  await act(async () => undefined);
  expect(readUpTo().some((body) => body.includes('m9'))).toBe(read);
  await fireEvent.scroll(list, at(840)); // down at the newest
  await waitFor(() => expect(readUpTo().some((body) => body.includes('m9'))).toBe(true));
});

it('back on the page after 150 new messages: every one of them can still be reached with Load older', async () => {
  const all = Array.from({ length: 300 }, (_x, i) => row({ id: `n${i}`, sender_id: i % 2 ? 'coach-1' : 'client-1', body: `number ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() }));
  let known = 150;
  mockGetClientMessages.mockImplementation(async (...a: unknown[]) => {
    const { before, limit = 100 } = (a[1] ?? {}) as { before?: string; limit?: number };
    return { data: { messages: all.slice(0, known).filter((m) => !before || String(m.created_at) < before).slice(-limit) } };
  });
  const u = await render(<ClientMessagesScreen />);
  const list = await listOf(u, /Message: number/);
  const loaded = () => (list.props.data as Array<{ id: string }>).map((m) => m.id);
  known = 300; // away from the page, the two write 150 more (another phone, a busy day)
  await act(async () => mockFocus.again());
  await waitFor(() => expect(loaded()).toContain('n299'));
  for (let i = 0; i < 4 && u.queryByText('Load older'); i += 1) await fireEvent.press(u.getByText('Load older'));
  const missing = all.map((m) => String(m.id)).filter((id) => !loaded().includes(id));
  expect({ missing: missing.length, first: missing[0], last: missing[missing.length - 1] }).toEqual({ missing: 0 });
});
