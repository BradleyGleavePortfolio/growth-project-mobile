/**
 * LS seat, m#1117 round 1: a reader who scrolled up in a one-to-one chat, and a message that arrives (or older ones that load).
 * The set-up is the V2 file's own.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, FlatList, Platform } from 'react-native';
import { act, render, fireEvent, waitFor, cleanup } from '@testing-library/react-native';
import ClientMessagesScreen from '../ClientMessagesScreen';
import api from '../../../services/api';
import { featureFlags } from '../../../config/featureFlags';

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
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
    useRoute: () => ({ params: { clientId: 'client-1', clientName: 'Alice Smith' } }),
    usePreventRemove: jest.fn(), // rendered outside a navigator
    useFocusEffect: (cb: () => () => void) => {
      const R = require('react');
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
const axiosErr = (o: Record<string, unknown>) => Object.assign(new Error('request failed'), { isAxiosError: true, ...o });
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

const sentRow = (body: Record<string, unknown>) => ({
  data: row({ id: 'srv-1', sender_id: 'coach-1', body: body.body, client_message_id: body.client_message_id }),
});

it('a reader who scrolled up stays there when a message arrives or older ones load; a reader at the bottom follows', async () => {
  const u = await render(<ClientMessagesScreen />);
  let list = (await u.findAllByLabelText(/Message: from the client/))[0].parent!;
  while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
  const toEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
  const scrollTo = (y: number) => fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 1400 }, layoutMeasurement: { width: 360, height: 560 } } });
  const longer = async (height: number) => { toEnd.mockClear(); await fireEvent(list, 'contentSizeChange', 360, height); return toEnd.mock.calls.length; };
  await scrollTo(840);
  expect(await longer(1460)).toBe(1); // at the bottom: the new message comes into view
  await scrollTo(840);
  await scrollTo(300);
  expect(await longer(1520)).toBe(0); // reading older messages: left alone
  await act(async () => undefined);
});
