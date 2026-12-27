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

describe('SPACE-REPLIES-OFF-CHAT-M rule 1 (203-D71 op 1): the member composer follows Who can post', () => {
  // kind | posting_policy (absent: not sent) | who | the composer? One row per case the rule names.
  const table: Array<[string, string | undefined, 'member' | 'coach', boolean]> = [
    ['announcement', 'all', 'member', true],
    ['announcement', 'coach', 'member', false],
    ['announcement', undefined, 'member', false],
    ['chat', 'all', 'member', true],
    ['chat', 'coach', 'member', false],
    ['chat', undefined, 'member', true],
    ['announcement', 'all', 'coach', true],
    ['announcement', 'coach', 'coach', true],
    ['chat', 'coach', 'coach', true],
  ];
  it.each(table)('kind %s, posting_policy %s, the %s: composer %s', async (kind, policy, who, composer) => {
    if (who === 'coach') asCoach();
    mockSpace = { kind, ...(policy === undefined ? {} : { posting_policy: policy }) };
    const r = await open();
    expect(!!r.queryByTestId('space-chat-composer-field')).toBe(composer);
    expect(!!r.queryByTestId('space-chat-hint')).toBe(!composer);
  });

  it('a member in an Announcements space set to All members posts a top-level message, and may answer a member\'s post', async () => {
    mockSpace = { kind: 'announcement', posting_policy: 'all' };
    const r = await open();
    expect(r.queryByText('Only your coach posts here.')).toBeNull();
    await fireEvent.changeText(field(r), 'Morning all');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0]).toEqual(['/community/cohorts/c-sp/messages', { body: 'Morning all' }, expect.anything()]);
    // Members post here, so a member's own top-level row and another member's have Reply (the server's replyParent).
    expect(actionsOf(r, /^jo b\., .*\. body m3$/)).toContain('reply');
    expect(actionsOf(r, /^Dana Reyes, .*\. body m5$/)).toContain('reply');
  });

  it('the start tile keeps the megaphone in an Announcements space set to All members (as the space list draws it)', async () => {
    mockSpace = { kind: 'announcement', posting_policy: 'all' };
    mockApi.get.mockImplementation(async (url: string) => (url.endsWith('/read') ? { data: null } : { data: { messages: [], next_before: null } }));
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    const r = await render(tree());
    const tile = await r.findByTestId('space-chat-start');
    // vector-icons draws a Text holding the icon's glyph.
    const glyph = String.fromCodePoint((Ionicons as unknown as { glyphMap: Record<string, number> }).glyphMap['megaphone-outline']);
    expect(within(tile).getByText(glyph, { includeHiddenElements: true })).toBeTruthy();
    expect(within(tile).queryByTestId('space-chat-hash', { includeHiddenElements: true })).toBeNull();
  });
});

describe('SPACE-REPLIES-OFF-CHAT-M rule 2 (b#1275 item 3): no Reply anywhere while replies_enabled is false', () => {
  it.each([['absent (b#1275 not deployed)', {}], ['true', { replies_enabled: true }]])('replies_enabled %s reads as on: Reply on the row, in the sheet and reply mode, as today', async (_, extra) => {
    mockSpace = { kind: 'chat', posting_policy: 'all', ...extra };
    const r = await open();
    expect(actionsOf(r, /^Sam Okafor, Coach, .*\. body m1$/)).toEqual(['reply', 'copy', 'report']);
    await hold(r, 'm1');
    expect(r.getByTestId('space-chat-sheet-reply')).toBeTruthy();
    await pick(r, 'reply');
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
  });

  it('a member in an open space: no Reply on any row or in its sheet; Copy stays; a reply already there stays readable', async () => {
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: false };
    const r = await open();
    expect(actionsOf(r, /^Sam Okafor, Coach, .*\. body m1$/)).toEqual(['copy', 'report']);
    expect(actionsOf(r, /^jo b\., .*\. body m3$/)).toEqual(['copy', 'report', 'block']);
    expect(actionsOf(r, /^Dana Reyes, .*\. body m5$/)).toEqual(['copy', 'delete']);
    // The reply already there: drawn with its quote, its words and Go to message; no Reply on it either.
    expect(r.getByText('Count me in', { includeHiddenElements: true })).toBeTruthy(); // the words; the row's label says them
    expect(actionsOf(r, /^Replying to Sam Okafor: body m1\. jo b\., .*\. Count me in$/)).toEqual(['copy', 'quote', 'report', 'block']);
    await hold(r, 'm1');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    expect(r.getByTestId('space-chat-sheet-copy')).toBeTruthy();
    await pick(r, 'cancel');
    await hold(r, 'm4');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    // The member still posts top-level messages: the switch is about threads only.
    await pick(r, 'cancel');
    await fireEvent.changeText(field(r), 'Plain');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ body: 'Plain' });
  });

  it('a member in a space only the coach posts in: no Reply on the coach\'s post, so no field; the line stays', async () => {
    mockSpace = { kind: 'announcement', posting_policy: 'coach', replies_enabled: false };
    const r = await open();
    expect(r.getByTestId('space-chat-hint')).toBeTruthy();
    expect(actionsOf(r, /^Sam Okafor, Coach, .*\. body m1$/)).toEqual(['copy', 'report']);
    await hold(r, 'm1');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    await pick(r, 'cancel');
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.getByTestId('space-chat-hint')).toBeTruthy();
  });

  it('the coach too (the server refuses his replies as well): no Reply; his composer is unchanged', async () => {
    asCoach();
    mockSpace = { kind: 'announcement', posting_policy: 'coach', replies_enabled: false };
    const r = await open();
    expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
    expect(actionsOf(r, /^jo b\., .*\. body m3$/)).toEqual(['copy', 'report', 'block', 'remove']); // CHAT-LOOK-M: his Remove for everyone, from the •••
    await hold(r, 'm3');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
  });

  it('a read that turns replies off ends reply mode: the strip goes and the next text answers nothing', async () => {
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: true };
    const r = await open();
    await hold(r, 'm1');
    await pick(r, 'reply');
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: false };
    await act(async () => { mockCohorts.bump(); });
    expect(r.queryByLabelText('Replying to Sam Okafor')).toBeNull();
    await fireEvent.changeText(field(r), 'Plain');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ body: 'Plain' });
    // Turned on again, reply mode does not come back by itself.
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: true };
    await act(async () => { mockCohorts.bump(); });
    expect(r.queryByLabelText('Replying to Sam Okafor')).toBeNull();
  });

  it('a member in a space only the coach posts in, answering the coach, when a read turns replies off: the field goes with reply mode', async () => {
    mockSpace = { kind: 'announcement', posting_policy: 'coach', replies_enabled: true };
    const r = await open();
    await hold(r, 'm1');
    await pick(r, 'reply');
    expect(field(r)).toBeTruthy();
    mockSpace = { kind: 'announcement', posting_policy: 'coach', replies_enabled: false };
    await act(async () => { mockCohorts.bump(); });
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.getByTestId('space-chat-hint')).toBeTruthy();
  });
});

describe('SPACE-REPLIES-OFF-CHAT-M rule 3: a reply refused with 403 community.space.replies_off', () => {
  const LINE = 'Replies are off in this space.';
  const refuseReplies = () => mockApi.post.mockImplementation(async (url: string, body: { parent_message_id?: string }) => {
    if (url.endsWith('/messages') && body.parent_message_id) throw REPLIES_OFF();
    return url.endsWith('/read') ? { data: { ok: true } } : { data: { message: msg('m9', new Date().toISOString(), ME) } };
  });

  it('is Not sent with one line and no Try again; the space stays open; it is read again so Reply goes; nothing is sent again', async () => {
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: true };
    mockCohorts.refetch.mockImplementation(async () => {
      mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: false };
      mockCohorts.bump();
    });
    refuseReplies();
    const r = await open();
    await hold(r, 'm1');
    await pick(r, 'reply');
    await fireEvent.changeText(field(r), 'Count me in too');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(await r.findByText('Not sent')).toBeTruthy();
    const row = r.getByLabelText(/^Replying to Sam Okafor: body m1\. Dana Reyes, Not sent\. Count me in too$/);
    expect(row).toBeTruthy();
    expect(r.getAllByText(LINE)).toHaveLength(1);
    expect(r.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(r.getByRole('button', { name: 'Delete' })).toBeTruthy();
    // The space stays open: no closed bar, the field is there, and no alert.
    expect(r.queryByTestId('space-chat-no-access')).toBeNull();
    expect(field(r)).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
    // Read again, so Reply goes.
    await waitFor(() => expect(mockCohorts.refetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(actionsOf(r, /^Sam Okafor, Coach, .*\. body m1$/)).toEqual(['copy', 'report']));
    // Never sent again: not by the queue, not back online, not at the next start.
    await act(async () => { mockNet.isOnline = false; r.rerender(tree()); });
    await act(async () => { mockNet.isOnline = true; r.rerender(tree()); });
    await act(async () => { await new Promise((res) => setTimeout(res, 50)); });
    expect(sends()).toHaveLength(1);
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('"reason":"replies_off"'));
  });

  it('kept on the phone across a restart, it is still Not sent with its line and no Try again', async () => {
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: false };
    mockDisk.set('space_outbox_me-1', JSON.stringify([{
      localId: 'l-1', key: 'l-1', cohortId: 'c-sp', body: 'Count me in too', createdAt: '2026-10-22T10:30:00.000Z',
      state: 'failed', reason: 'replies_off', reply: { id: 'm1', authorLabel: 'Sam Okafor', body: 'body m1' },
    }]));
    const r = await open();
    expect(await r.findByText(LINE)).toBeTruthy();
    expect(r.getByText('Not sent')).toBeTruthy();
    expect(r.queryByRole('button', { name: 'Try again' })).toBeNull();
    await act(async () => { await new Promise((res) => setTimeout(res, 50)); });
    expect(sends()).toHaveLength(0);
  });

  it('Delete takes it off the phone', async () => {
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: true };
    refuseReplies();
    const r = await open();
    await hold(r, 'm1');
    await pick(r, 'reply');
    await fireEvent.changeText(field(r), 'Count me in too');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await r.findByText(LINE);
    await fireEvent.press(r.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(r.queryByText(LINE)).toBeNull());
    expect(r.queryByText('Count me in too')).toBeNull();
  });

  it('any other 403 on a reply is as today: Not sent with Try again, no line, the space list not read for it', async () => {
    mockSpace = { kind: 'chat', posting_policy: 'all', replies_enabled: true };
    mockApi.post.mockImplementation(async (url: string, body: { parent_message_id?: string }) => {
      if (url.endsWith('/messages') && body.parent_message_id) {
        throw Object.assign(new Error('HTTP 403'), { isAxiosError: true, response: { status: 403, data: { error: 'forbidden', code: 'community.space.read_only' } } });
      }
      return { data: { ok: true } };
    });
    const r = await open();
    await hold(r, 'm1');
    await pick(r, 'reply');
    await fireEvent.changeText(field(r), 'Yes');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(await r.findByText('Not sent')).toBeTruthy();
    expect(r.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(r.queryByText(LINE)).toBeNull();
    expect(mockCohorts.refetch).not.toHaveBeenCalled();
  });
});

