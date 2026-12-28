/**
 * FIX-SROC-1 (agent 203, class-first for LO-1068 B1 = LS-1068 B1, OPERATOR RULING 7427523230): what press and hold opens
 * on every kind of row in the space chat, with Replies in threads on and off. One table: text, photo and voice; the
 * viewer's own and someone else's; a thread's first message and a reply; live and removed by the coach (an author's own
 * delete is not drawn, so there is nothing to hold). The sheet's rows, in its order:
 *   - Reply: gone while replies are off (SPACE-REPLIES-OFF-CHAT-M rule 2).
 *   - Copy: a text row only.
 *   - Mute thread and Leave thread (LEAVE-MUTE-M D2b): a thread's first message, whatever the replies switch says.
 *   - Report and Block (REPORT-ANY-M): someone else's row, as today.
 * A row with none of them opens nothing, and a row the coach removed opens nothing. The viewer is a member: in an open chat
 * space (Who can post: All members), where Reply is on every live row while replies are on; and in a space only the coach
 * posts in (rows from before the coach switched Who can post), where her own and other members' first messages have no
 * Reply even with replies on (members answer the coach's posts there), so her own photo or voice post kept no hold before
 * this fix either; and in a space she left (LEAVE-MUTE-M), which keeps no Reply and no thread rows, as today. A reply
 * answers its thread in a coach-only space as in an open one, and a removed row opens nothing anywhere, so the other two
 * spaces repeat only the first messages.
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

type Who = { id: string; name: string; is_coach?: boolean };
const msg = (id: string, at: string, who: Who, extra: Record<string, unknown> = {}) => ({
  id, cohort_id: 'c-sp', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach }, ...extra,
});
const COACH = { id: 'coach-1', name: 'Sam Okafor', is_coach: true };
const ME = { id: 'me-1', name: 'Dana Reyes' };
const JO = { id: 'u-2', name: 'jo b.' };
// The coach's first message: the thread every reply in the table answers.
const ROOT = msg('m1', '2026-10-22T08:00:00.000Z', COACH);

type Space = 'open' | 'coach-only' | 'left';
type Kind = 'text' | 'photo' | 'voice';
type Author = 'own' | 'other';
type Place = 'top-level' | 'reply';
type Life = 'live' | 'removed';
const KIND: Record<Kind, Record<string, unknown>> = {
  text: {},
  photo: { kind: 'image', body: null, image: { url: 'https://img.test/p.jpg', width: 800, height: 600 } },
  voice: { kind: 'voice', body: null, voice_note: { id: 'vn-x', duration_ms: 9000, waveform_peaks: null, heard_at: null } },
};
const REPLY = { parent_message_id: 'm1', parent: { id: 'm1', gone: false, kind: 'text', sender_name: 'Sam Okafor', snippet: 'body m1', voice_duration_ms: null } };
// b#1165 CONTRACT 6405215872 section 2: a row the coach removed comes back deleted with removed_by and keeps its place.
const REMOVED = { deleted: true, body: null, voice_note: null, image: null, removed_at: '2026-10-22T10:21:00.000Z', removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam Okafor' } };
const rowOf = (kind: Kind, author: Author, place: Place, life: Life) => msg('x', '2026-10-22T10:20:00.000Z', author === 'own' ? ME : JO, {
  ...KIND[kind], ...(place === 'reply' ? REPLY : {}), ...(life === 'removed' ? REMOVED : {}),
});

let page: Array<ReturnType<typeof msg>> = [];
let alert: jest.SpyInstance;
let client: QueryClient;
const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  mockSpace = {};
  page = [ROOT];
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/read')) return { data: { last_read_at: '2026-10-22T11:00:00.000Z', last_read_message_id: 'x' } };
    if (url.endsWith('/members')) return { data: { members: [], next_cursor: null } };
    return { data: { messages: page, next_before: null } };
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
  await r.findByTestId('space-chat-row-x', {}, { timeout: 10_000 });
  await waitFor(() => expect(r.getByLabelText(/^Sam Okafor, Coach, .*\. body m1$/)).toBeTruthy());
  return r;
};
// The sheet's rows as drawn, in order, or "nothing" when the hold opens no sheet.
const SHEET_ROW = /^space-chat-sheet-(reply|copy|mute-thread|unmute-thread|leave-thread|follow-thread|report|block|delete|remove)$/;
const opened = (r: Awaited<ReturnType<typeof open>>) => (r.queryByTestId('space-chat-sheet')
  ? r.queryAllByTestId(SHEET_ROW).map((n) => String(n.props.testID).replace('space-chat-sheet-', '')).join(' ') : 'nothing');

// CHAT-LOOK-M (the owner, 12-27: no ••• on a message): the viewer's own rows open the sheet for Delete too, the ••• menu's before.
// space | kind | author | place | live or removed | what the hold opens with replies on | with replies off
const TABLE: Array<[Space, Kind, Author, Place, Life, string, string]> = [
  ['open', 'text', 'own', 'top-level', 'live', 'reply copy mute-thread leave-thread delete', 'copy mute-thread leave-thread delete'],
  ['open', 'text', 'other', 'top-level', 'live', 'reply copy mute-thread leave-thread report block', 'copy mute-thread leave-thread report block'],
  // LO-1068 B1 = LS-1068 B1: the viewer's own photo and voice note keep Mute thread and Leave thread while replies are off.
  ['open', 'photo', 'own', 'top-level', 'live', 'reply mute-thread leave-thread delete', 'mute-thread leave-thread delete'],
  ['open', 'photo', 'other', 'top-level', 'live', 'reply mute-thread leave-thread report block', 'mute-thread leave-thread report block'],
  ['open', 'voice', 'own', 'top-level', 'live', 'reply mute-thread leave-thread delete', 'mute-thread leave-thread delete'],
  ['open', 'voice', 'other', 'top-level', 'live', 'reply mute-thread leave-thread report block', 'mute-thread leave-thread report block'],
  ['open', 'text', 'own', 'reply', 'live', 'reply copy delete', 'copy delete'],
  ['open', 'text', 'other', 'reply', 'live', 'reply copy report block', 'copy report block'],
  ['open', 'photo', 'own', 'reply', 'live', 'reply delete', 'delete'],
  ['open', 'photo', 'other', 'reply', 'live', 'reply report block', 'report block'],
  ['open', 'voice', 'own', 'reply', 'live', 'reply delete', 'delete'],
  ['open', 'voice', 'other', 'reply', 'live', 'reply report block', 'report block'],
  ['open', 'text', 'own', 'top-level', 'removed', 'nothing', 'nothing'],
  ['open', 'text', 'other', 'top-level', 'removed', 'nothing', 'nothing'],
  ['open', 'photo', 'own', 'top-level', 'removed', 'nothing', 'nothing'],
  ['open', 'photo', 'other', 'top-level', 'removed', 'nothing', 'nothing'],
  ['open', 'voice', 'own', 'top-level', 'removed', 'nothing', 'nothing'],
  ['open', 'voice', 'other', 'top-level', 'removed', 'nothing', 'nothing'],
  ['open', 'text', 'own', 'reply', 'removed', 'nothing', 'nothing'],
  ['open', 'text', 'other', 'reply', 'removed', 'nothing', 'nothing'],
  ['open', 'photo', 'own', 'reply', 'removed', 'nothing', 'nothing'],
  ['open', 'photo', 'other', 'reply', 'removed', 'nothing', 'nothing'],
  ['open', 'voice', 'own', 'reply', 'removed', 'nothing', 'nothing'],
  ['open', 'voice', 'other', 'reply', 'removed', 'nothing', 'nothing'],
  // A member in a space only the coach posts in: no Reply on a first message by a member, whatever the replies switch says.
  // Her own photo and voice post had no hold at 62bc4f89 (nor on main): the same gate as the B, closed by the same fix.
  ['coach-only', 'text', 'own', 'top-level', 'live', 'copy mute-thread leave-thread delete', 'copy mute-thread leave-thread delete'],
  ['coach-only', 'text', 'other', 'top-level', 'live', 'copy mute-thread leave-thread report block', 'copy mute-thread leave-thread report block'],
  ['coach-only', 'photo', 'own', 'top-level', 'live', 'mute-thread leave-thread delete', 'mute-thread leave-thread delete'],
  ['coach-only', 'photo', 'other', 'top-level', 'live', 'mute-thread leave-thread report block', 'mute-thread leave-thread report block'],
  ['coach-only', 'voice', 'own', 'top-level', 'live', 'mute-thread leave-thread delete', 'mute-thread leave-thread delete'],
  ['coach-only', 'voice', 'other', 'top-level', 'live', 'mute-thread leave-thread report block', 'mute-thread leave-thread report block'],
  // A space she left (LEAVE-MUTE-M): readable, no Reply and no thread rows, as today; her own photo or voice post opens Delete alone.
  ['left', 'text', 'own', 'top-level', 'live', 'copy delete', 'copy delete'],
  ['left', 'text', 'other', 'top-level', 'live', 'copy report block', 'copy report block'],
  ['left', 'photo', 'own', 'top-level', 'live', 'delete', 'delete'],
  ['left', 'photo', 'other', 'top-level', 'live', 'report block', 'report block'],
  ['left', 'voice', 'own', 'top-level', 'live', 'delete', 'delete'],
  ['left', 'voice', 'other', 'top-level', 'live', 'report block', 'report block'],
];
const CASES = TABLE.flatMap(([space, kind, author, place, life, on, off]) => [
  [space, kind, author, place, life, 'on', on] as const,
  [space, kind, author, place, life, 'off', off] as const,
]);

describe('FIX-SROC-1 class-first: what press and hold opens on every kind of row, with replies on and off', () => {
  it.each(CASES)('%s space; %s, %s, %s, %s; replies %s: the hold opens %s', async (space, kind, author, place, life, replies, want) => {
    mockSpace = { posting_policy: space === 'coach-only' ? 'coach' : 'all', replies_enabled: replies === 'on',
      ...(space === 'left' ? { left_at: '2026-10-22T10:30:00.000Z' } : {}) };
    page = [rowOf(kind, author, place, life), ROOT];
    const r = await open();
    expect(!!r.queryByTestId('space-chat-removed-x')).toBe(life === 'removed');
    await fireEvent(r.getByTestId('space-chat-row-x'), 'longPress');
    expect(opened(r)).toBe(want);
  });
});
