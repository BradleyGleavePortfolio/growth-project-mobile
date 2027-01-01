/**
 * LO-CHAT-LOOK-M-1 B1 (B-TEST on growth-project-mobile#1315 @ ddd110648; owner #200-S4: "when you press and hold ANY
 * message, you should be able to report that message"). With no dots on a message the hold is the only way a finger has to
 * Report, Block, Delete and Remove for everyone. On a voice note the finger lands on the play disc or the bars, on a reply
 * it lands on the quote: each of them takes the touch for itself, so no sheet opens (the disc and the bars play or seek,
 * the quote scrolls away). Main had the dots beside them. LS-RAM-1 B1 is the same class on the voice feed (#1025).
 * The press is made as a phone makes it: userEvent.longPress gives the touch to the nearest touchable under the finger.
 * The real page, rows, player and sheet; the wire, the device store and navigation are stood in. Names are made up.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { render, userEvent, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../../../utils/authEvents';
import { registerVoicePlayback, type VoicePlaybackHandle } from '../../../components/community/voicePlaybackPort';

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
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(async () => ({ id: 'vn-x', url: 'https://x/v.m4a' })), remove: jest.fn(async () => ({ deleted: true })) } }));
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
const SHEET_ROW = /^space-chat-sheet-(reply|copy|mute-thread|leave-thread|report|block|delete|remove)$/;
const opened = (r: Awaited<ReturnType<typeof open>>) => (r.queryByTestId('space-chat-sheet')
  ? r.queryAllByTestId(SHEET_ROW).map((n) => String(n.props.testID).replace('space-chat-sheet-', '')).join(' ') : 'nothing');
const hidden = { includeHiddenElements: true };

const done = () => jest.fn(async () => undefined);
const handle = { play: done(), pause: done(), seek: done(), unload: done() } as unknown as VoicePlaybackHandle;
beforeEach(() => registerVoicePlayback({ isAvailable: true, load: jest.fn(async () => handle) }));
afterAll(() => registerVoicePlayback(null));

const WAYS = { other: 'reply mute-thread leave-thread report block', own: 'reply mute-thread leave-thread delete' } as const;

describe('LO-CHAT-LOOK-M-1 B1: a press and hold where the finger lands opens the message\'s sheet', () => {
  it.each([
    ['other', 'voice-player-seek'], ['other', 'voice-player-toggle'], ['own', 'voice-player-seek'], ['own', 'voice-player-toggle'],
  ] as const)('a voice note (%s), held on %s', async (author, part) => {
    page = [rowOf('voice', author, 'top-level', 'live'), ROOT];
    const r = await open();
    const player = await waitFor(() => within(r.getByTestId('space-chat-row-x')).getByTestId(part));
    await waitFor(() => expect(player.props.accessibilityState?.disabled ?? false).toBe(false));
    await userEvent.setup().longPress(player, { duration: 600 });
    expect(opened(r)).toBe(WAYS[author]);
  });

  it('a reply, held on its quote', async () => {
    page = [rowOf('text', 'other', 'reply', 'live'), ROOT];
    const r = await open();
    await userEvent.setup().longPress(r.getByTestId('space-chat-quote-x', hidden), { duration: 600 });
    expect(opened(r)).toBe('reply copy report block');
  });

  it('control: the same voice note held on its name line opens the sheet', async () => {
    page = [rowOf('voice', 'other', 'top-level', 'live'), ROOT];
    const r = await open();
    await userEvent.setup().longPress(r.getByTestId('space-chat-row-x'), { duration: 600 });
    expect(opened(r)).toBe(WAYS.other);
  });
});
