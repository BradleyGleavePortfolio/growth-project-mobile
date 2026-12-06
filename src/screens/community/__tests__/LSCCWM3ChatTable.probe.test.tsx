/**
 * SPACE-REPLIES-OFF-CHAT-M (agent 203): the space chat follows the coach's settings for the space (m#1052 Space settings
 * and Posting, b#1275 COACH-SPACE-SETTINGS-BE).
 *   1. 203-D71 op 1: the member composer follows "Who can post" (posting_policy) for every kind of space, Announcements
 *      included; a server that sends no posting_policy keeps today's rule (an Announcements space is the coach's). The
 *      coach's own composer is unchanged.
 *   2. b#1275 CONTRACT 7360258456 item 3: while replies_enabled is false there is no Reply anywhere in that space (the
 *      row's action, the press-and-hold sheet, reply mode), for the coach too; replies already there stay readable. An
 *      absent replies_enabled (b#1275 not deployed) reads as on: today's behaviour.
 *   3. A reply refused with 403 community.space.replies_off (the switch changed between the read and the send) is Not
 *      sent with one line, is never sent again, keeps the space open, and the space is read again so Reply goes.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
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
const JO = { id: 'u-2', name: 'jo b.' };
const ME = { id: 'me-1', name: 'Dana Reyes' };
// The coach's post, a member's reply in its thread (already there), a member's top-level post and the viewer's own.
const page = () => [
  msg('m5', '2026-10-22T10:20:00.000Z', ME),
  msg('m4', '2026-10-22T10:10:00.000Z', JO, { body: 'Count me in', parent_message_id: 'm1',
    parent: { id: 'm1', gone: false, kind: 'text', sender_name: 'Sam Okafor', snippet: 'body m1', voice_duration_ms: null } }),
  msg('m3', '2026-10-22T10:05:00.000Z', JO),
  msg('m1', '2026-10-22T08:00:00.000Z', COACH),
];
const sends = () => mockApi.post.mock.calls.filter(([u]) => String(u).endsWith('/messages'));
const REPLIES_OFF = () => Object.assign(new Error('HTTP 403'), {
  isAxiosError: true, response: { status: 403, data: { error: 'forbidden', code: 'community.space.replies_off' } },
});
const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

let alert: jest.SpyInstance;
beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  // FIX-938 B3: the signed-in credential every text send is bound to (spaceChatOutbox, services/accountBinding).
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  mockStack.routes = ['CommunityTab', 'CommunitySpaceChat'];
  mockNet.isOnline = true;
  mockRole = 'client';
  mockUser = { id: 'me-1', name: 'Dana Reyes', coach_id: 'coach-1' };
  mockSpace = {};
  mockCohorts.refetch.mockReset();
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/read')) return { data: { last_read_at: '2026-10-22T11:00:00.000Z', last_read_message_id: 'm5' } };
    if (url.endsWith('/members')) return { data: { members: [], next_cursor: null } };
    return { data: { messages: page(), next_before: null } };
  });
  mockApi.post.mockReset().mockImplementation(async (url: string) =>
    (url.endsWith('/read') ? { data: { ok: true } } : { data: { message: msg('m9', new Date().toISOString(), ME) } }));
  mockApi.delete.mockReset().mockResolvedValue({ data: {} });
  setOS('android');
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { setOS(realOS); alert.mockRestore(); });

let client: QueryClient;
const tree = () => <QueryClientProvider client={client}><Screen /></QueryClientProvider>;
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const r = await render(tree());
  // Under a loaded runner the first read can take longer than findBy's 1 s default.
  await r.findByTestId('space-chat-row-m1', {}, { timeout: 10_000 });
  await waitFor(() => expect(r.getByLabelText(/^Sam Okafor, Coach, /)).toBeTruthy());
  return r;
};
afterEach(() => client?.clear());
type R = Awaited<ReturnType<typeof open>>;
const field = (r: R) => r.getByTestId('space-chat-composer-field');
const hold = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
const dismissOf = (r: R) => {
  let node = r.getByTestId('space-chat-sheet') as unknown as { props: Record<string, unknown>; parent: unknown } | null;
  while (node && typeof node.props.onDismiss !== 'function') node = node.parent as typeof node;
  if (!node) throw new Error('no Modal onDismiss');
  return node.props.onDismiss as () => void;
};
const pick = async (r: R, id: 'reply' | 'copy' | 'cancel') => {
  const dismiss = dismissOf(r);
  await fireEvent.press(r.getByTestId(`space-chat-sheet-${id}`));
  await act(async () => { dismiss(); });
};
/** The row's screen reader actions, by name (Reply and Copy are also the press-and-hold sheet's rows). */
const actionsOf = (r: R, label: RegExp) => (r.getByLabelText(label).props.accessibilityActions ?? []).map((a: { name: string }) => a.name);
const asCoach = () => {
  mockRole = 'owner';
  mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
  mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
};

// ---- LS-CCWM-3 probe (a lens's throwaway file, never on a PR branch): main's chat, as a member, in every state ----
const P_MISSING = Symbol('missing');
const P_POLICIES: Array<[string, unknown]> = [['coach', 'coach'], ['all', 'all'], ['missing', P_MISSING], ['null', null], ['another string', 'members']];
const P_REPLIES: Array<[string, unknown]> = [['true', true], ['false', false], ['null', null], ['missing', P_MISSING], ['0', 0]];
// The same hand-written table as the card probe file: is a member's message box hidden?
const P_HIDDEN: Record<string, boolean> = {
  'announcement|coach': true, 'announcement|all': false, 'announcement|missing': true, 'announcement|null': true, 'announcement|another string': true,
  'chat|coach': true, 'chat|all': false, 'chat|missing': false, 'chat|null': false, 'chat|another string': false,
};
const P_ROWS: Array<[string, string, unknown, unknown, boolean]> = [];
for (const kind of ['announcement', 'chat']) for (const [pn, pv] of P_POLICIES) for (const [rn, rv] of P_REPLIES) {
  P_ROWS.push([`${kind}, Who can post ${pn}, replies ${rn}`, kind, pv, rv, P_HIDDEN[`${kind}|${pn}`] as boolean]);
}

describe('LS-CCWM-3 probe 1b (the chat side): where main\'s chat hides a member\'s box, and where it offers Reply', () => {
  it('the table has all 50 states', () => { expect(P_ROWS).toHaveLength(50); });

  it.each(P_ROWS)('%s', async (_what, kind, pv, rv, hidden) => {
    mockSpace = { kind, ...(pv === P_MISSING ? {} : { posting_policy: pv }), ...(rv === P_MISSING ? {} : { replies_enabled: rv }) };
    const r = await open();
    // The box: hidden exactly where the table says (the card says "Only you post. ..." there).
    expect(!!r.queryByTestId('space-chat-composer-field')).toBe(!hidden);
    expect(!!r.queryByTestId('space-chat-hint')).toBe(hidden);
    // "Members react and reply in threads." against "Members react.": Reply on the coach's post only while replies are not false.
    const actions = actionsOf(r, /^Sam Okafor, Coach, .*\. body m1$/);
    expect(actions.includes('reply')).toBe(rv !== false);
  });
});
