/**
 * LS-1068 B1 (B-TEST, m#1068 @ 62bc4f89): with Replies in threads off, press and hold on the viewer's own photo or own
 * voice note opens nothing, so Mute thread and Leave thread can no longer be reached there. The PLAN (7426576198) keeps
 * "thread mute and leave" as they are, and the tier header names "a change to who may ... mute or leave" as a stop.
 * At the reviewed head the screen opens the sheet only for Reply, Copy or someone else's row
 * (CommunitySpaceChatScreen.tsx:391), and Reply is what opened it on these two rows (they have no Copy).
 * The control case (replies on) passes at the head; the replies-off cases fail there.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../../../utils/authEvents';

const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined,
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
const mockFlags = { communitySpaceChat: true, communityVoiceNotes: true };
jest.mock('../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: ['CommunityTab', 'CommunitySpaceChat'] }) }),
  useRoute: () => ({ params: { cohortId: 'c-sp' } }),
  useIsFocused: () => true,
}));
jest.mock('../../../components/community/SpaceDrawer', () => {
  const { Text } = jest.requireActual('react-native');
  return { SpaceListButton: ({ label, testID = 'space-list-open' }: { label?: string; testID?: string }) => <Text testID={testID} accessibilityLabel={label ?? 'Open space list'}>{label ?? 'list'}</Text> };
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', name: 'Dana Reyes', coach_id: 'coach-1' }) }));
jest.mock('react-native-safe-area-context', () => {
  const { createContext, createElement } = require('react');
  const { View } = require('react-native');
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };
  return {
    SafeAreaView: ({ children, style, testID }: { children?: unknown; style?: unknown; testID?: string }) => createElement(View, { style, testID }, children),
    SafeAreaInsetsContext: createContext(insets),
    useSafeAreaInsets: () => insets,
  };
});
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
// The one space under test: an open chat space; each case sets its Replies in threads.
let mockSpace: Record<string, unknown> = {};
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityCohorts: () => ({
    data: { feature_flag_state: 'on', cohorts: [{ id: 'c-sp', workspace_id: 'ws', name: 'Wins', is_default: false, member_count: 24, my_role: 'client', kind: 'chat', posting_policy: 'all', ...mockSpace }] },
    isLoading: false, isError: false, refetch: jest.fn(),
  }),
  useCommunityMe: () => ({ dataUpdatedAt: 0 }),
  communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
jest.mock('../../../components/community/VoiceNotePlayer', () => {
  const { Text } = jest.requireActual('react-native');
  return (p: { testID: string }) => <Text testID={p.testID}>player</Text>;
});
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(async () => ({ url: 'https://x/v.m4a' })), remove: jest.fn(async () => ({ deleted: true })) } }));
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => ({ items: [], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() }) }));
jest.mock('../../../components/community/VoiceRecordSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../components/community/SafetyMenu', () => {
  const { Text } = jest.requireActual('react-native');
  return (p: { testID: string }) => <Text testID={p.testID} accessibilityLabel="Report or block">menu</Text>;
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));

const Screen = require('../CommunitySpaceChatScreen').default;

const msg = (id: string, at: string, who: { id: string; name: string; is_coach?: boolean }, extra: Record<string, unknown> = {}) => ({
  id, cohort_id: 'c-sp', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach }, ...extra,
});
const COACH = { id: 'coach-1', name: 'Sam Okafor', is_coach: true };
const JO = { id: 'u-2', name: 'jo b.' };
const ME = { id: 'me-1', name: 'Dana Reyes' };
// The viewer's own photo with a reply already in its thread, the viewer's own voice note, and the coach's text.
const page = () => [
  msg('r1', '2026-10-22T10:30:00.000Z', JO, { body: 'Nice one', parent_message_id: 'p1',
    parent: { id: 'p1', gone: false, kind: 'image', sender_name: 'Dana Reyes', snippet: null, voice_duration_ms: null } }),
  msg('v1', '2026-10-22T10:25:00.000Z', ME, { kind: 'voice', body: null, voice_note: { id: 'vn-1', duration_ms: 9000, waveform_peaks: null, heard_at: null } }),
  msg('p1', '2026-10-22T10:20:00.000Z', ME, { kind: 'image', body: null, image: { url: 'https://img.test/p.jpg', width: 800, height: 600 } }),
  msg('m1', '2026-10-22T08:00:00.000Z', COACH),
];
const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

let alert: jest.SpyInstance;
let client: QueryClient;
beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  mockSpace = {};
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/read')) return { data: { last_read_at: '2026-10-22T11:00:00.000Z', last_read_message_id: 'r1' } };
    if (url.endsWith('/members')) return { data: { members: [], next_cursor: null } };
    return { data: { messages: page(), next_before: null } };
  });
  mockApi.post.mockReset().mockResolvedValue({ data: { ok: true } });
  mockApi.delete.mockReset().mockResolvedValue({ data: {} });
  setOS('android');
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { setOS(realOS); alert.mockRestore(); client?.clear(); });

const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await r.findByTestId('space-chat-row-m1', {}, { timeout: 10_000 });
  await waitFor(() => expect(r.getByLabelText(/^Sam Okafor, Coach, /)).toBeTruthy());
  return r;
};

describe('LS-1068 B1: thread mute and leave stay on the viewer\'s own photo and voice note while replies are off', () => {
  const rows: Array<[string, string]> = [['own photo', 'p1'], ['own voice note', 'v1']];

  it.each(rows)('control, replies on: press and hold on the viewer\'s %s opens the sheet with Mute thread and Leave thread', async (_, id) => {
    mockSpace = { replies_enabled: true };
    const r = await open();
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    expect(r.getByTestId('space-chat-sheet-reply')).toBeTruthy();
    expect(r.getByTestId('space-chat-sheet-mute-thread')).toBeTruthy();
    expect(r.getByTestId('space-chat-sheet-leave-thread')).toBeTruthy();
  });

  it.each(rows)('replies off: press and hold on the viewer\'s %s still opens the sheet with Mute thread and Leave thread, and no Reply', async (_, id) => {
    mockSpace = { replies_enabled: false };
    const r = await open();
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    expect(r.getByTestId('space-chat-sheet-mute-thread')).toBeTruthy();
    expect(r.getByTestId('space-chat-sheet-leave-thread')).toBeTruthy();
  });
});
