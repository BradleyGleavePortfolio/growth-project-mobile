/**
 * LS lens, round 1 of growth-project-mobile#1226: the coach's side of the same rule (not in that change). The set-up is
 * the one of ClientMessagesScreenV2.test.tsx.
 * Coach thread with the server flag messaging_core_v2 ON (M-MSG-121 2/2).
 * The HTTP layer (services/api default export) is mocked, not
 * messagingV2Api, so each test proves screen -> messagingV2Api -> exact route
 * and body.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, FlatList, Platform } from 'react-native';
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


describe('LS 1226: both have blocked, seen from the coach', () => {
  const { useBlockedUsersStore } = jest.requireActual('../../../store/blockedUsersStore');
  const { closedRefusals } = jest.requireActual('../../../components/messaging/closedRefusal');
  const { queryClient } = jest.requireActual('../../../services/queryClient');
  afterEach(async () => {
    await cleanup();
    useBlockedUsersStore.setState({ blocked: [] });
    closedRefusals.clear('client-1');
    queryClient.clear();
  });
  it('LS-8 the coach is refused, blocks too and lifts the own block while the reads are lost: no box', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    postMock.mockImplementation(async (url: string) => {
      if (url !== BASE) return { data: {} };
      throw axiosErr({ response: { status: 403, data: { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' } } });
    });
    const u = await render(<ClientMessagesScreen />);
    await u.findByLabelText(/Message: from the client/);
    mockGetClientMessages.mockRejectedValue(new Error('offline'));
    getMock.mockRejectedValue(new Error('offline'));
    await fireEvent.changeText(await u.findByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(u.getByLabelText('Send message'));
    expect(await u.findByTestId('client-messages-closed')).toBeTruthy();
    await act(async () => useBlockedUsersStore.setState({ blocked: [{ id: 'client-1', displayName: 'Alice', blockedAt: recent }] }));
    await act(async () => useBlockedUsersStore.setState({ blocked: [] }));
    expect(u.queryByLabelText('Message text')).toBeNull();
  });
});
