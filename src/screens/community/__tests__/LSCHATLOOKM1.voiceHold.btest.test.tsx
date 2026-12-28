/**
 * LS-CHAT-LOOK-M-1 B1 (B-TEST on growth-project-mobile#1315 @ ddd11064; owner #200-S4: "when you press and hold ANY
 * message, you should be able to report that message"). With the dots gone the press and hold is the only way a sighted
 * person has to Report, Block, Delete or Remove. On a voice note that can play it does nothing where the finger lands: the play disc
 * and the waveform are pressables of the player's own (LS-RAM-1 B1, mended there with the player's `hold`, which
 * SpaceVoiceNote does not hand on). The note plays or its playhead moves instead.
 * The press is made as a phone makes it (userEvent.longPress: the nearest touchable under the finger gets the touch).
 * The real screen, rows, player, sheet and SafetyMenu. Stood in: HTTP, the theme, the drawer, storage. Names are made up.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { render, userEvent, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../../../utils/authEvents';

jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
}));
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communitySpaceChat: true, communityVoiceNotes: true } }));
let mockRoutes: string[] = [];
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: mockRoutes }) }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useIsFocused: () => true,
  StackActions: { popTo: (name: string) => ({ type: 'POP_TO', payload: { name } }) },
}));
jest.mock('../../../components/community/SpaceDrawer', () => ({ SpaceListButton: () => null }));
let mockUser: { id: string; role: string; name: string; coach_id: string | null };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ readBlockList: jest.fn(async () => undefined), useBlockedUsersHydration: () => undefined }));
jest.mock('react-native-safe-area-context', () => {
  const { createContext, createElement } = require('react');
  const { View } = require('react-native');
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };
  return {
    SafeAreaView: ({ children, style, testID }: { children?: unknown; style?: unknown; testID?: string }) => createElement(View, { style, testID }, children),
    SafeAreaInsetsContext: createContext(insets), useSafeAreaInsets: () => insets,
  };
});
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
let mockRole = 'client';
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityCohorts: () => ({ data: { feature_flag_state: 'on', cohorts: [
    { id: 'c-every', workspace_id: 'ws', name: 'Everyone', is_default: true, kind: 'default', visibility: 'clients', posting_policy: 'all', member_count: 24, my_role: mockRole },
  ] }, isLoading: false, isError: false, refetch: jest.fn() }),
  useCommunityMe: () => ({ dataUpdatedAt: 0 }),
  communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
jest.mock('../../../api/communityVoiceApi', () => ({
  communityVoiceApi: { getOne: jest.fn(async (id: string) => ({ id, url: `https://x.example.test/${id}.m4a`, heard_at: null })), remove: jest.fn(async () => ({ deleted: true })) },
}));
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => ({ items: [], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() }) }));
jest.mock('../../../components/community/VoiceRecordSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));

const { registerVoicePlayback } = require('../../../components/community/voicePlaybackPort') as typeof import('../../../components/community/voicePlaybackPort');
const Screen = require('../CommunitySpaceChatScreen').default;

const SAM = { id: 'coach-1', name: 'Sam Rivera', is_coach: true };
const BEN = { id: 'u-2', name: 'Ben Hall', is_coach: false };
const ME = { id: 'me-1', name: 'Jordan Lee', is_coach: false };
const note = (id: string, by: typeof SAM, at: string) => ({
  id, cohort_id: 'c-every', sender_user_id: by.id, body: null, kind: 'voice', created_at: at, updated_at: at, edited: false, deleted: false,
  parent_message_id: null, voice_note: { id: `vn-${id}`, duration_ms: 9000, waveform_peaks: [0.2, 0.7, 0.4], heard_at: null }, sender: { ...by, avatar_url: null },
});
const play = jest.fn(async () => undefined);
const load = jest.fn(async () => ({ play, pause: jest.fn(async () => undefined), seek: jest.fn(async () => undefined), unload: jest.fn(async () => undefined) }));
let client: QueryClient;
const was = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => was }); registerVoicePlayback(null); });
beforeEach(() => {
  authEvents.emit('logout');
  play.mockClear();
  mockUser = { id: 'me-1', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' };
  mockRole = 'client';
  mockRoutes = ['CommunityTab', 'CommunitySpaceChat'];
  registerVoicePlayback({ isAvailable: true, load } as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith('/messages')) return { data: [], headers: {} };
    if (url.endsWith('/read')) return { data: { last_read_at: null, last_read_message_id: null } };
    return { data: { messages: [note('mine', ME, '2026-10-22T10:30:00.000Z'), note('ben', BEN, '2026-10-22T10:05:00.000Z')], next_before: null } };
  });
  mockApi.post.mockReset().mockResolvedValue({ data: { ok: true } });
  mockApi.delete.mockReset().mockResolvedValue({ data: {} });
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
});
afterEach(() => client.clear());

const open = async () => {
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await r.findByTestId('space-chat-row-ben');
  await within(r.getByTestId('space-chat-row-ben')).findByLabelText(/^Play voice note/);
  return r;
};
const PARTS = [['the waveform', 'voice-player-seek'], ['the play disc', 'voice-player-toggle']] as const;

describe('LS-CHAT-LOOK-M-1 B1: a hold on a voice note in a space, where the finger lands', () => {
  it('control: a hold on the name of another member\'s note opens the sheet with Report and Block', async () => {
    const user = userEvent.setup();
    const r = await open();
    await user.longPress(within(r.getByTestId('space-chat-row-ben')).getByText('Ben Hall'), { duration: 600 });
    expect(within(r.getByTestId('space-chat-sheet')).getByLabelText('Report this content')).toBeTruthy();
    expect(within(r.getByTestId('space-chat-sheet')).getByLabelText('Block Ben Hall')).toBeTruthy();
  });

  it.each(PARTS)('another member\'s note, a hold on %s: Report and Block, and the note does not play', async (_where, part) => {
    const user = userEvent.setup();
    const r = await open();
    await user.longPress(within(r.getByTestId('space-chat-row-ben')).getByTestId(part), { duration: 600 });
    expect(r.queryByTestId('space-chat-sheet')).not.toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it.each(PARTS)('one\'s own note, a hold on %s: Delete voice note', async (_where, part) => {
    const user = userEvent.setup();
    const r = await open();
    await user.longPress(within(r.getByTestId('space-chat-row-mine')).getByTestId(part), { duration: 600 });
    expect(r.queryByTestId('space-chat-sheet-delete')).not.toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it.each(PARTS)('the coach on a client\'s note, a hold on %s: Remove for everyone', async (_where, part) => {
    mockRole = 'coach';
    mockUser = { id: 'coach-1', role: 'coach', name: 'Sam Rivera', coach_id: null };
    mockRoutes = ['CoachCommunityHome', 'CommunitySpaceChat', 'CoachCommunityCohortDetail'];
    const user = userEvent.setup();
    const r = await open();
    await user.longPress(within(r.getByTestId('space-chat-row-ben')).getByTestId(part), { duration: 600 });
    expect(r.queryByTestId('space-chat-sheet-remove')).not.toBeNull();
    expect(play).not.toHaveBeenCalled();
  });
});
