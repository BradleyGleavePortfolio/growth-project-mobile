/**
 * LS seat, m#1117 round 1: a reader who scrolled up in a one-to-one chat, and a message that arrives (or older ones that load).
 * The set-up is the V2 file's own.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, FlatList, Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor, cleanup } from '@testing-library/react-native';
import api from '../../../services/api';
import * as Clipboard from 'expo-clipboard';

const originalOS = Platform.OS;
beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});
afterAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
});
afterEach(() => jest.restoreAllMocks());

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
const mockList = jest.fn();
const mockProfileGet = jest.fn();
const mockLegacySend = jest.fn();
const mockLegacyRead = jest.fn(async () => ({ data: {} }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: {
    list: (...a: unknown[]) => mockList(...a),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: (...a: unknown[]) => mockLegacySend(...a),
    markRead: () => mockLegacyRead(),
  },
  profileApi: { get: () => mockProfileGet() },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate, getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void | (() => void)) => {
      const R = jest.requireActual('react');
      R.useEffect(() => cb(), [cb]);
    },
  };
});

import MessagesScreen from '../MessagesScreen';
import { featureFlags } from '../../../config/featureFlags';

const getMock = api.get as unknown as jest.Mock;
const postMock = api.post as unknown as jest.Mock;
const putMock = api.put as unknown as jest.Mock;
const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const row = (o: Record<string, unknown>) => ({ coach_id: 'coach-9', client_id: 'client-1', created_at: recent, ...o });
const axiosErr = (o: Record<string, unknown>) => Object.assign(new Error('request failed'), { isAxiosError: true, ...o });
const inboxRow = { thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null };
const inbox = (muted: boolean) => ({
  data: {
    items: [{ ...inboxRow, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0, muted, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: recent }],
    next_cursor: null,
    total_unread: 0,
  },
});

beforeEach(() => {
  // Pins EXPO_PUBLIC_FF_C3_STYLE_B off: this file is main's thread; Style B has MessagesScreenStyleB.test.tsx.
  jest.replaceProperty(featureFlags, 'c3StyleB', false);
  jest.clearAllMocks();
  mockProfileGet.mockResolvedValue({ data: {} });
  mockList.mockResolvedValue({
    data: {
      messages: [
        row({ id: 'm1', sender_id: 'coach-9', body: 'from the coach' }),
        row({
          id: 'm2',
          sender_id: 'client-1',
          body: 'answer',
          reply_to_id: 'm0',
          reply_to: { id: 'm0', sender_id: 'coach-9', kind: 'deleted', preview: '' },
        }),
      ],
    },
  });
  getMock.mockImplementation(async (url: string) => {
    if (url === '/messages/pins') return { data: { items: [] } };
    if (url === '/messages/inbox') return inbox(false);
    return { data: {} };
  });
  postMock.mockResolvedValue({ data: {} });
});

it('a reader who scrolled up stays there when a message arrives or older ones load; a reader at the bottom follows', async () => {
  const u = await render(<MessagesScreen />);
  let list = (await u.findAllByLabelText(/Message: from the coach/))[0].parent!;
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
