/**
 * LO-1068 B1 (agent 203, LO lens on m#1068 @ 62bc4f89): with Replies in threads off, the author of a top-level photo
 * (or voice note) loses the press-and-hold sheet on that post, and with it Mute thread and Leave thread (LEAVE-MUTE-M
 * D2b). The row's onHold is given only when the row has Reply, Copy or is someone else's (CommunitySpaceChatScreen.tsx
 * :391); m#1068 makes Reply null while replies are off (:304), and a photo or voice post has no Copy, so the author's
 * own post has no sheet. The tier header's tripwire: "a change to who may read, report, block, mute or leave".
 * The thread rows must stay on a thread's first message whatever the replies switch says (Reply alone goes).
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
const mockFlags = { communitySpaceChat: true, communityVoiceNotes: false };
jest.mock('../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
const mockStack = { routes: ['CommunityTab', 'CommunitySpaceChat'] };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: mockStack.routes }) }),
  useRoute: () => ({ params: { cohortId: 'c-sp' } }),
  useIsFocused: () => true,
}));
jest.mock('../../../components/community/SpaceDrawer', () => {
  const { Text } = jest.requireActual('react-native');
  return { SpaceListButton: ({ label, testID = 'space-list-open' }: { label?: string; testID?: string }) => <Text testID={testID} accessibilityLabel={label ?? 'Open space list'}>{label ?? 'list'}</Text> };
});
let mockUser = { id: 'me-1', name: 'Dana Reyes', coach_id: 'coach-1' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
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
const mockNet = { isOnline: true };
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockNet.isOnline, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
// The one space under test: its kind, "Who can post" and Replies in threads as each case sets them (absent: not sent).
let mockRole = 'client';
let mockSpace: Record<string, unknown> = {};
const mockSpaces = () => [{ id: 'c-sp', workspace_id: 'ws', name: 'Announcements', is_default: false, member_count: 24, my_role: mockRole, ...mockSpace }];
// The space list read: a re-read (refetch) can answer new settings; `bump` draws what it answered, as react-query would.
const mockCohorts = { refetch: jest.fn(), bump: (() => undefined) as () => void };
jest.mock('../../../hooks/useCommunity', () => {
  const { useReducer } = jest.requireActual('react');
  return {
    useCommunityCohorts: () => {
      const [, bump] = useReducer((n: number) => n + 1, 0);
      mockCohorts.bump = bump;
      return { data: { feature_flag_state: 'on', cohorts: mockSpaces() }, isLoading: false, isError: false, refetch: mockCohorts.refetch };
    },
    useCommunityMe: () => ({ dataUpdatedAt: 0 }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
jest.mock('../../../components/community/VoiceNotePlayer', () => {
  const { Text } = jest.requireActual('react-native');
  return (p: { testID: string }) => <Text testID={p.testID}>player</Text>;
});
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(), remove: jest.fn(async () => ({ deleted: true })) } }));
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => ({ items: [], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() }) }));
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
const ME = { id: 'me-1', name: 'Dana Reyes' };
const photo = { url: 'https://signed.example/p.jpg', width: 1200, height: 900, expires_at: '2026-10-22T11:00:00.000Z' };
// The coach's text post and a top-level photo post by each of the coach and the viewer.
const page = () => [
  msg('pm', '2026-10-22T10:20:00.000Z', ME, { kind: 'image', body: 'Morning walk', image: photo }),
  msg('pc', '2026-10-22T10:10:00.000Z', COACH, { kind: 'image', body: null, image: photo }),
  msg('m1', '2026-10-22T08:00:00.000Z', COACH),
];

beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  mockStack.routes = ['CommunityTab', 'CommunitySpaceChat'];
  mockNet.isOnline = true;
  mockRole = 'client';
  mockUser = { id: 'me-1', name: 'Dana Reyes', coach_id: 'coach-1' };
  mockSpace = {};
  mockCohorts.refetch.mockReset();
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/read')) return { data: { last_read_at: '2026-10-22T11:00:00.000Z', last_read_message_id: 'pm' } };
    if (url.endsWith('/members')) return { data: { members: [], next_cursor: null } };
    return { data: { messages: page(), next_before: null } };
  });
  mockApi.post.mockReset().mockResolvedValue({ data: { ok: true } });
  mockApi.delete.mockReset().mockResolvedValue({ data: {} });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});

let client: QueryClient;
afterEach(() => client?.clear());
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await r.findByTestId('space-chat-row-m1', {}, { timeout: 10_000 });
  await waitFor(() => expect(r.getByLabelText(/^Sam Okafor, Coach, .*\. body m1$/)).toBeTruthy());
  return r;
};
const asCoach = () => {
  mockRole = 'owner';
  mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
  mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
};

describe('LO-1068 B1: the author keeps Mute thread and Leave thread on a photo post while replies are off', () => {
  // who | the space | the author's own top-level photo post
  const cases: Array<[string, () => void, Record<string, unknown>, string]> = [
    ['a member in an open space', () => undefined, { kind: 'chat', posting_policy: 'all' }, 'pm'],
    ['the coach in Announcements', asCoach, { kind: 'announcement', posting_policy: 'coach' }, 'pc'],
  ];
  it.each(cases)('%s, replies on (as today): holding the own photo post opens the sheet with the thread rows', async (_, who, space, id) => {
    who();
    mockSpace = { ...space, replies_enabled: true };
    const r = await open();
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    expect(r.queryByTestId('space-chat-sheet-mute-thread')).toBeTruthy();
    expect(r.queryByTestId('space-chat-sheet-leave-thread')).toBeTruthy();
  });
  it.each(cases)('%s, replies off: holding the own photo post still opens the sheet with the thread rows, no Reply', async (_, who, space, id) => {
    who();
    mockSpace = { ...space, replies_enabled: false };
    const r = await open();
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    expect(r.queryByTestId('space-chat-sheet-mute-thread')).toBeTruthy();
    expect(r.queryByTestId('space-chat-sheet-leave-thread')).toBeTruthy();
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
  });
});
