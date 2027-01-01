/**
 * SC-M1 (agent 168), FX-871 (agent 169): the space chat with communitySpaceChat on. Member Everyone (rows, names as
 * sent, Coach mark, voice row), member Announcements (no composer, SC-W03), coach Everyone (info button to the member
 * page), empty, loading (no composer), offline, send failure (Try again with the same Idempotency-Key, Delete), rows
 * written offline sent in order when back online (even with the page closed), the draft kept per space, the New
 * messages line (hidden when the read route is 404), read marks only in front and after the cursor answers, a linked
 * message on an older page, no access (404 / 403), a failed space list, block, own delete, and a label on every control.
 * Text scales (no maxFontSizeMultiplier / allowFontScaling off anywhere on the page).
 * SC-M3 (agent 184): press and hold for Reply and Copy, reply mode, a reply's parent_message_id and its quote.
 * CHAT-LOOK-M (the owner, 12-27, on the goal pictures: a message has no dots): Report, Block, Delete and Remove for
 * everyone are reached by a press and hold (viaHold), or on the row itself with a screen reader (waysOn).
 */
import React from 'react';
import { Alert, FlatList, Keyboard, Platform, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { authEvents } from '../../../utils/authEvents';
import { brand, colors, forestPop as fp, spacing, voiceShades } from '../../../theme/tokens';
import * as Clipboard from 'expo-clipboard';
import { HapticService } from '../../../ui/haptics/haptics.service';

const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  // CHAT-LOOK-M: who is signed in, as useCoachChatClosed reads it ("Message Sam" in Space info); nobody here.
  prefsStorage: { getString: () => undefined, set: () => undefined, delete: () => undefined },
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
const mockParams: { current: Record<string, unknown> } = { current: { cohortId: 'c-every' } };
const mockNavigate = jest.fn();
// COACH-CHAT-BACK-HOME-M: stack actions the page dispatches, built by the installed StackActions.
const mockDispatch = jest.fn();
const mockStack = { routes: ['CommunityTab', 'CommunitySpaceChat'], focused: true };
jest.mock('@react-navigation/native', () => ({
  StackActions: jest.requireActual('@react-navigation/native').StackActions,
  useNavigation: () => ({ navigate: mockNavigate, dispatch: mockDispatch, goBack: jest.fn(), getState: () => ({ routeNames: mockStack.routes }) }),
  useRoute: () => ({ params: mockParams.current }),
  useIsFocused: () => mockStack.focused,
}));
jest.mock('../../../components/community/SpaceDrawer', () => {
  const { Text } = jest.requireActual('react-native');
  return { SpaceListButton: ({ label, testID = 'space-list-open' }: { label?: string; testID?: string }) => <Text testID={testID} accessibilityLabel={label ?? 'Open space list'}>{label ?? 'list'}</Text> };
});
let mockUser = { id: 'me-1', name: 'Dana Reyes', coach_id: 'coach-1' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockInsets = { top: 47, right: 0, bottom: 34, left: 0 }; // an iPhone with a home indicator
jest.mock('react-native-safe-area-context', () => {
  const { createContext, createElement } = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, style, testID }: { children?: unknown; style?: unknown; testID?: string }) => createElement(View, { style, testID }, children),
    SafeAreaInsetsContext: createContext(mockInsets),
    useSafeAreaInsets: () => mockInsets,
  };
});
const mockNet: { isOnline: boolean; reachable: boolean | null } = { isOnline: true, reachable: null };
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockNet.isOnline, isInternetReachable: mockNet.reachable }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
let mockRole = 'client';
let mockRealSafety = false;
// FR-871R7: the space's purpose on the member-readable list (SC-PURPOSE-BE, backend#1178); undefined = the field is absent.
let mockPurpose: unknown;
// MERGEUP-CCBH-1: a chat space one can leave (LEAVE-MUTE-M), listed only where a case asks for it.
let mockChatSpace = false;
// NAME-LEFTOVERS-M: who can see the space (the server's rule for full or first names); undefined = the field is absent.
let mockVisibility: unknown;
const cohorts = () => [
  { id: 'c-every', workspace_id: 'ws', name: 'Everyone', is_default: true, kind: 'default', member_count: 1000, my_role: mockRole,
    ...(mockPurpose === undefined ? {} : { description: mockPurpose }), ...(mockVisibility === undefined ? {} : { visibility: mockVisibility }) },
  { id: 'c-ann', workspace_id: 'ws', name: 'Announcements', is_default: false, kind: 'announcement', posting_policy: 'coach', member_count: 24, my_role: mockRole },
  ...(mockChatSpace ? [{ id: 'c-chat', workspace_id: 'ws', name: 'Morning crew', is_default: false, kind: 'chat', member_count: 14, my_role: mockRole, left_at: null }] : []),
];
const mockCohorts = { failed: false, refetch: jest.fn() };
// NAMES-OPT-IN: the client's answer to "Show my full name" (GET /community/me full_name_choice); undefined = an older server.
let mockNameChoice: unknown;
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityCohorts: () => (mockCohorts.failed
    ? { data: undefined, isLoading: false, isError: true, error: Object.assign(new Error('HTTP 500'), { isAxiosError: true, response: { status: 500, data: {} } }), refetch: mockCohorts.refetch }
    : { data: { feature_flag_state: 'on', cohorts: cohorts() }, isLoading: false, isError: false, refetch: mockCohorts.refetch }),
  useCommunityMe: () => ({ dataUpdatedAt: Infinity, refetch: jest.fn(async () => ({ isSuccess: false })), data: mockNameChoice === undefined ? undefined : { full_name_choice: mockNameChoice } }),
  communityKeys: { all: ['community'], cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
jest.mock('../../../components/community/VoiceNotePlayer', () => {
  const { Text, View } = jest.requireActual('react-native');
  // Draws what SpaceVoiceNote hands the player (m#879): the trailing mark and the footer (send states, Try again).
  return (p: { testID: string; durationMs: number; url: string | null; onPlaybackError?: () => void; trailing?: import('react').ReactNode; footer?: import('react').ReactNode }) => (
    <View><Text testID={p.testID} onPress={p.onPlaybackError}>{`player ${p.durationMs} ${p.url}`}</Text>{p.trailing}{p.footer}</View>
  );
});
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(async () => ({ url: 'https://x/v.m4a' })), remove: jest.fn(async () => ({ deleted: true })) } }));
// SC-M2: m#848's voice outbox and record sheet (FX-848) stand in; the space chat only feeds them.
const mockVoice = { items: [] as unknown[], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() };
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => mockVoice }));
jest.mock('../../../components/community/VoiceRecordSheet', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: (p: { visible: boolean; target: { cohortName: string } }) => (p.visible ? <Text testID="voice-sheet">{p.target.cohortName}</Text> : null) };
});
jest.mock('../../../components/community/SafetyMenu', () => {
  const { Text } = jest.requireActual('react-native');
  const { createElement, forwardRef, useImperativeHandle } = require('react');
  type MockMenuProps = {
    testID: string; authorUserId: string; onBlocked?: (id: string) => void; onDelete?: () => Promise<void>;
    context?: { name: string; detail: string }; onReported?: () => void; onRemove?: () => Promise<void>;
  };
  // CHAT-LOOK-M: the page's one menu has no ••• of its own; it runs what the hold sheet chose, through its handle. Here each
  // way does its work at once (the reasons and the confirms are the real menu's own tests).
  const Stand = forwardRef((p: MockMenuProps, ref: unknown) => {
    useImperativeHandle(ref, () => ({
      open: () => { p.onReported?.(); return true; },
      block: () => { p.onBlocked?.(p.authorUserId); return true; },
      delete: () => { p.onDelete?.().catch(() => undefined); return true; },
      remove: () => { p.onRemove?.().catch(() => undefined); return true; },
    }));
    // FR-871R6 (m#879 B4): the card the report sheet draws above the reasons.
    return p.context ? <Text testID={`${p.testID}-context`}>{`${p.context.name} | ${p.context.detail}`}</Text> : null;
  });
  return forwardRef((p: MockMenuProps, ref: unknown) => createElement(mockRealSafety ? jest.requireActual('../../../components/community/SafetyMenu').default : Stand, { ...p, ref }));
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));

const Screen = require('../CommunitySpaceChatScreen').default;
// Required here, after the stand-ins above exist (both reach services/api or the device cache when loaded).
const { resetReportedVoiceNotes } = require('../../../components/community/VoiceReportedFold');
const { coachCommunityKeys } = require('../../../hooks/useCoachCommunity');
// COACH-CHAT-BACK-HOME-M: the installed router, through the declared package (as FIX945R5Landing.test.tsx does).
const { CommonActions, StackActions, StackRouter } = jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native');

const msg = (id: string, at: string, who: { id: string; name: string; is_coach?: boolean }, extra: Record<string, unknown> = {}) => ({
  id, cohort_id: 'c-every', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach }, ...extra,
});
const COACH = { id: 'coach-1', name: 'Sam Okafor', is_coach: true };
const JO = { id: 'u-2', name: 'jo b.' };
const ME = { id: 'me-1', name: 'Dana Reyes' };
const fail = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
let page: unknown[] = [];
let readAnswer: unknown = { last_read_at: '2026-10-22T09:00:00.000Z', last_read_message_id: 'm1' };
// FR-871R7: GET community/cohorts/:id/members (the member view: name and role, nothing else drawn).
const person = (user_id: string, display_name: string, role = 'student') => ({ id: null, user_id, display_name, role, status: null, email: null, joined_at: null, access: null });
let membersAnswer: unknown = { members: [], next_cursor: null };

type Shown = Awaited<ReturnType<typeof open>>;
/** Press and hold a message, then one row of its sheet; an iPhone runs it once the sheet has gone (the Modal's onDismiss). */
const viaHold = async (r: Shown, id: string, way: 'report' | 'block' | 'delete' | 'remove') => {
  await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
  let node = r.getByTestId('space-chat-sheet') as unknown as { props: Record<string, unknown>; parent: unknown } | null;
  while (node && typeof node.props.onDismiss !== 'function') node = node.parent as typeof node;
  const gone = node?.props.onDismiss as () => void;
  await fireEvent.press(r.getByTestId(`space-chat-sheet-${way}`));
  await act(async () => { gone(); });
};
/** What a screen reader can do on a message, by the words it hears. */
const waysOn = (r: Shown, id: string): string[] => {
  const row = within(r.getByTestId(`space-chat-row-${id}`));
  return row.getAllByLabelText(/./).flatMap((n) => (n.props.accessibilityActions ?? []) as Array<{ label: string }>).map((a) => a.label);
};

const sends = () => mockApi.post.mock.calls.filter(([u]) => String(u).endsWith('/messages'));

beforeEach(() => {
  mockRealSafety = false;
  authEvents.emit('logout');
  mockDisk.clear();
  // FIX-938 B3: the signed-in credential every text send is bound to (spaceChatOutbox, services/accountBinding).
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  mockStack.routes = ['CommunityTab', 'CommunitySpaceChat'];
  mockStack.focused = true;
  mockCohorts.failed = false;
  mockCohorts.refetch.mockReset();
  mockNavigate.mockReset();
  mockDispatch.mockReset();
  mockFlags.communityVoiceNotes = true;
  mockVoice.items = [];
  mockVoice.retry.mockReset();
  mockVoice.discard.mockReset();
  mockNet.isOnline = true;
  mockNet.reachable = null;
  mockRole = 'client';
  mockUser = { id: 'me-1', name: 'Dana Reyes', coach_id: 'coach-1' };
  mockParams.current = { cohortId: 'c-every' };
  page = [
    msg('m3', '2026-10-22T10:05:00.000Z', JO),
    msg('m2', '2026-10-22T09:30:00.000Z', COACH, { kind: 'voice', body: null, voice_note: { id: 'v1', duration_ms: 42000, waveform_peaks: null, heard_at: null } }),
    msg('m1', '2026-10-22T08:00:00.000Z', COACH),
  ];
  readAnswer = { last_read_at: '2026-10-22T09:00:00.000Z', last_read_message_id: 'm1' };
  mockPurpose = undefined;
  mockVisibility = undefined;
  mockNameChoice = undefined;
  membersAnswer = { members: [person('coach-1', 'Sam', 'coach'), person('u-2', 'Jo'), person('me-1', 'Dana')], next_cursor: null };
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/read')) {
      if (readAnswer instanceof Error) throw readAnswer;
      return { data: readAnswer };
    }
    if (url.endsWith('/members')) {
      if (membersAnswer instanceof Error) throw membersAnswer;
      return { data: membersAnswer };
    }
    if (url === '/community/voice-consent') return { data: { seen: true, seen_at: '2026-10-20T10:00:00.000Z' } };
    return { data: { messages: page, next_before: null } };
  });
  mockApi.post.mockReset().mockImplementation(async (url: string) =>
    (url.endsWith('/read') ? { data: { ok: true } } : { data: { message: msg('m9', new Date().toISOString(), ME) } }));
  mockApi.delete.mockReset().mockResolvedValue({ data: {} });
});

let client: QueryClient;
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await waitFor(() => expect(mockApi.get).toHaveBeenCalled());
  return r;
};
afterEach(() => client?.clear());
// FlatList viewability does not run in tests: report the rows on screen by hand. `see`: rows mostly on screen; `cover`:
// rows filling most of the screen (taller than it; FR-871R5, m#871 Sol B2).
type Pair = { viewabilityConfig: object; onViewableItemsChanged: (info: unknown) => void };
const pairs = (r: Awaited<ReturnType<typeof open>>) => r.getByTestId('space-chat-list').props.viewabilityConfigCallbackPairs as Pair[];
const report = (n: number) => (r: Awaited<ReturnType<typeof open>>, ...keys: string[]) => act(async () => {
  pairs(r)[n].onViewableItemsChanged({ viewableItems: keys.map((key) => ({ key, isViewable: true, index: null })), changed: [] });
});
const see = report(0);
const cover = report(1);
const readMarks = () => mockApi.post.mock.calls.filter(([u]) => String(u).endsWith('/read')).map(([, b]) => b.message_id);

it('member Everyone: header, rows with names as sent, Coach mark, voice row, New messages line, composer', async () => {
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.getByText('Everyone')).toBeTruthy();
  expect(r.getByTestId('space-chat-hash', { includeHiddenElements: true })).toBeTruthy();
  expect(r.getByText('1,000 members')).toBeTruthy();
  expect(r.getByText('jo b.')).toBeTruthy();
  expect(r.getAllByText('Coach')).toHaveLength(2);
  expect(r.getByTestId('space-chat-voice-v1')).toBeTruthy();
  expect(r.getByTestId('space-chat-new-line')).toBeTruthy();
  // 05b: the New messages line is moss-green words on a leaf rule, never gold (FR-871R5, m#879 Opus C8).
  const newLine = r.getByTestId('space-chat-new-line');
  expect(StyleSheet.flatten(within(newLine).getByText('New messages').props.style)).toMatchObject({ color: fp.brand400 });
  const kids = newLine.children as ReadonlyArray<string | { props: { style?: unknown } }>;
  const fills = kids.map((c) => (typeof c === 'string' ? undefined : (StyleSheet.flatten(c.props.style as never) as { backgroundColor?: string } | undefined)?.backgroundColor));
  expect(fills.filter(Boolean)).toEqual([fp.leaf, fp.leaf]);
  expect(JSON.stringify(StyleSheet.flatten(newLine.props.style))).not.toContain(fp.goldInk);
  expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
  expect(r.queryByTestId('space-chat-hint')).toBeNull();
  // The stream reads the space's own route, newest first, and marks the newest row read (SC-BE2).
  expect(mockApi.get).toHaveBeenCalledWith('/community/cohorts/c-every/messages', { params: { limit: 30 } });
  await see(r, 'm3', 'm2', 'new-line');
  await waitFor(() => expect(mockApi.post).toHaveBeenCalledWith('/community/cohorts/c-every/read', { message_id: 'm3' }));
});

it('voice rows stay out of the stream while communityVoiceNotes is off', async () => {
  mockFlags.communityVoiceNotes = false;
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.queryByTestId('space-chat-row-m2')).toBeNull();
});

it('the New messages line is hidden when the server has no read route (404)', async () => {
  readAnswer = fail(404);
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.queryByTestId('space-chat-new-line')).toBeNull();
});

it('member Announcements: no composer, only the hint', async () => {
  mockParams.current = { cohortId: 'c-ann' };
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.getByText('Only your coach posts here.')).toBeTruthy(); // FR-871R6 (Opus B2): no press and hold promise
  expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
});

it('coach Everyone and Announcements: the coach has the composer', async () => {
  mockRole = 'owner';
  mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
  mockParams.current = { cohortId: 'c-ann' };
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
  expect(r.queryByTestId('space-chat-hint')).toBeNull();
});

it('coach header: the space list and the info button (members, invites, removals) on the coach stack', async () => {
  mockRole = 'owner';
  mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
  mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.press(r.getByLabelText('Space info'));
  expect(mockNavigate).toHaveBeenCalledWith('CoachCommunityCohortDetail', { cohortId: 'c-every', cohortName: 'Everyone' });
  await fireEvent.press(r.getByLabelText('Open space list'));
  expect(mockDispatch).toHaveBeenLastCalledWith(StackActions.popTo('CoachCommunityHome'));
});

it('while the space loads there is no composer (a banned member never gets a box), and no read mark', async () => {
  mockApi.get.mockImplementation(() => new Promise(() => undefined));
  const r = await open();
  expect(r.getByTestId('space-chat-loading')).toBeTruthy();
  expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
  expect(r.queryByTestId('space-chat-hint')).toBeNull();
});

it('a failed space list: the error and Try again (reads the list again), no blank header with no composer', async () => {
  mockCohorts.failed = true;
  const r = await open();
  expect(await r.findByTestId('space-chat-error')).toBeTruthy();
  expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
  await fireEvent.press(r.getByLabelText('Try again'));
  expect(mockCohorts.refetch).toHaveBeenCalled();
});

it('read marks wait for the read cursor and for the page to be in front', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockApi.get.mockImplementation(async (url: string) => (url.endsWith('/read')
    ? new Promise((res) => { answer = res; }) : { data: { messages: page, next_before: null } }));
  mockStack.focused = false;
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await act(async () => { answer({ data: readAnswer }); });
  await r.findByTestId('space-chat-new-line');
  await see(r, 'm3', 'm2', 'new-line');
  expect(mockApi.post).not.toHaveBeenCalledWith('/community/cohorts/c-every/read', expect.anything());
  mockStack.focused = true;
  await r.rerender(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await waitFor(() => expect(mockApi.post).toHaveBeenCalledWith('/community/cohorts/c-every/read', { message_id: 'm3' }));
});

it('a linked message on an older page: older pages load until it is found', async () => {
  mockParams.current = { cohortId: 'c-every', messageId: 'm0' };
  mockApi.get.mockImplementation(async (url: string, cfg?: { params?: { before?: string } }) => {
    if (url.endsWith('/read')) return { data: readAnswer };
    return cfg?.params?.before
      ? { data: { messages: [msg('m0', '2026-10-21T08:00:00.000Z', JO)], next_before: null } }
      : { data: { messages: page, next_before: 'cur-1' } };
  });
  const r = await open();
  expect(await r.findByTestId('space-chat-row-m0')).toBeTruthy();
  expect(mockApi.get).toHaveBeenCalledWith('/community/cohorts/c-every/messages', { params: { limit: 30, before: 'cur-1' } });
  // Sol B1: opened at an old row, the newer rows are not read until they are on screen.
  await see(r, 'm0');
  expect(readMarks()).toEqual([]);
  await see(r, 'm2', 'm3');
  await waitFor(() => expect(readMarks()).toEqual(['m3']));
});

it('Sol B1: more than a page unread, older pages load until the first unread row, and the line sits above it', async () => {
  readAnswer = { last_read_at: '2026-10-21T00:00:00.000Z', last_read_message_id: 'm0a' };
  const older = [msg('m0b', '2026-10-21T12:00:00.000Z', JO), msg('m0a', '2026-10-20T12:00:00.000Z', JO)];
  mockApi.get.mockImplementation(async (url: string, cfg?: { params?: { before?: string } }) => (url.endsWith('/read') ? { data: readAnswer }
    : { data: cfg?.params?.before ? { messages: older, next_before: 'cur-2' } : { messages: page, next_before: 'cur-1' } }));
  const r = await open();
  await r.findByTestId('space-chat-row-m0b');
  const keys = r.getAllByTestId(/^space-chat-(row-m|new-line)/).map((e) => e.props.testID);
  expect(keys[keys.indexOf('space-chat-new-line') - 1]).toBe('space-chat-row-m0b');
  expect(mockApi.get).not.toHaveBeenCalledWith('/community/cohorts/c-every/messages', { params: { limit: 30, before: 'cur-2' } });
});

it('Sol B1: scrolled up a little, a new row from someone else brings the pill and is not marked read', async () => {
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await see(r, 'm3', 'm2', 'new-line');
  await waitFor(() => expect(readMarks()).toEqual(['m3']));
  await see(r, 'm2', 'new-line');
  page = [msg('m4', '2026-10-22T10:30:00.000Z', JO), ...page];
  await act(async () => { await client.refetchQueries(); });
  expect(await r.findByTestId('space-chat-pill')).toBeTruthy();
  expect(readMarks()).toEqual(['m3']);
});

it('Sol B2: a failed play (the signed URL ran out) gets a fresh URL; a failed lookup has Try again', async () => {
  const getOne = jest.requireMock('../../../api/communityVoiceApi').communityVoiceApi.getOne as jest.Mock;
  let n = 0;
  getOne.mockImplementation(async () => { n += 1; if (n > 1 && n < 6) throw new Error('down'); return { url: n === 1 ? 'https://x/old.m4a' : 'https://x/new.m4a' }; });
  const r = await open();
  await fireEvent.press(await r.findByText('player 42000 https://x/old.m4a'));
  await fireEvent.press(await r.findByTestId('space-chat-voice-retry-v1'));
  expect(await r.findByText('player 42000 https://x/new.m4a')).toBeTruthy();
  getOne.mockImplementation(async () => ({ url: 'https://x/v.m4a' }));
});

it('Sol B4: a row being sent keeps its text at 4.5:1 or better on bone (every opacity above it composited)', async () => {
  mockApi.post.mockImplementation(() => new Promise(() => undefined));
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Nice work');
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  const body = await r.findByText('Nice work', { includeHiddenElements: true });
  let alpha = 1;
  for (let n = body as { props: { style?: unknown }; parent: unknown } | null; n; n = n.parent as typeof n) alpha *= (StyleSheet.flatten(n.props.style as object) as { opacity?: number } | undefined)?.opacity ?? 1;
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = (c: number[]) => c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  // MERGEUP-945: the page the screen paints (s.flex, colors.bone), the white page (WHITE-PAGE-M), not the old literal.
  const bone = rgb(colors.bone);
  const seen = rgb(StyleSheet.flatten(body.props.style).color).map((v, i) => v * alpha + bone[i] * (1 - alpha));
  expect((lum(bone) + 0.05) / (lum(seen) + 0.05)).toBeGreaterThanOrEqual(4.5);
});

it('own text message: Delete removes it', async () => {
  page = [msg('m-own', '2026-10-22T10:10:00.000Z', ME), ...page];
  const r = await open();
  await r.findByTestId('space-chat-row-m-own');
  await viaHold(r, 'm-own', 'delete');
  await waitFor(() => expect(r.queryByTestId('space-chat-row-m-own')).toBeNull());
  expect(mockApi.delete).toHaveBeenCalledWith('/community/messages/m-own');
  expect(waysOn(r, 'm3')).toEqual(['Reply', 'Copy', 'Report this content', 'Block jo b.']);
});

it('empty space (SPACE-STATES-M, style 2): the start-of-space row and the composer; SC-W05 is gone', async () => {
  page = [];
  const r = await open();
  const start = await r.findByTestId('space-chat-start');
  expect(within(start).getByText('This is the start of Everyone.')).toBeTruthy();
  expect(r.queryByText('No messages yet. Say hello.')).toBeNull();
  expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
});

it('offline with nothing loaded: the offline line and Try again', async () => {
  mockNet.isOnline = false;
  mockApi.get.mockImplementation(async () => { throw Object.assign(new Error('Network Error'), { isAxiosError: true, request: {} }); });
  const r = await open();
  expect(await r.findByTestId('space-chat-error')).toBeTruthy();
  expect(r.getByText(/offline/i)).toBeTruthy();
  expect(r.getByLabelText('Try again')).toBeTruthy();
});

it.each([404, 403])('no access (%i: not a member or banned): no rows, no composer, the line where the composer was', async (status) => {
  mockApi.get.mockImplementation(async () => { throw fail(status); });
  const r = await open();
  expect(await r.findByTestId('space-chat-no-access')).toBeTruthy();
  expect(r.getByText('This conversation is closed')).toBeTruthy();
  expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
  expect(r.queryByTestId('space-chat-list')).toBeNull();
  expect(mockApi.get.mock.calls.filter(([u]) => String(u).endsWith('/messages'))).toHaveLength(1);
});

it('a failed send says Not sent; Try again reuses the same Idempotency-Key', async () => {
  const ok = mockApi.post.getMockImplementation()!;
  let failNext = true;
  mockApi.post.mockImplementation(async (url: string, ...rest: unknown[]) => {
    if (url.endsWith('/messages') && failNext) { failNext = false; throw fail(500); }
    return ok(url, ...rest);
  });
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Hey, loved that set');
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  expect(await r.findByText('Not sent')).toBeTruthy();
  const key1 = mockApi.post.mock.calls.find(([u]) => String(u).endsWith('/messages'))[2].headers['Idempotency-Key'];
  await fireEvent.press(r.getByLabelText('Try again'));
  await waitFor(() => expect(mockApi.post.mock.calls.filter(([u]) => String(u).endsWith('/messages'))).toHaveLength(2));
  expect(sends()[1][1]).toEqual({ body: 'Hey, loved that set' });
  expect(sends()[1][2].headers['Idempotency-Key']).toBe(key1);
});

it('a failed send: Delete drops it without sending', async () => {
  mockApi.post.mockImplementation(async (url: string) => { if (url.endsWith('/messages')) throw fail(500); return { data: { ok: true } }; });
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Wrong space');
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  await r.findByText('Not sent');
  await fireEvent.press(r.getByLabelText('Delete'));
  await waitFor(() => expect(r.queryByText('Wrong space')).toBeNull());
  expect(sends()).toHaveLength(1);
});

it('a send in flight says Sending…', async () => {
  mockApi.post.mockImplementation(() => new Promise(() => undefined));
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Nice work');
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  expect(await r.findByText('Sending…')).toBeTruthy();
  expect(r.getByTestId('space-chat-composer-field').props.value).toBe('');
});

// NAMES-OPT-IN: a client's first visit to a space for all of the coach's clients asks once about the full name.
describe('NAMES-OPT-IN: the question about the full name', () => {
  const never = { on: false, asked: false, first_name: 'Dana', full_name: 'Dana Reyes' };
  const ask = (r: Shown) => r.queryByTestId('full-name-ask', { includeHiddenElements: true });

  it('asked in a space for all of the coach\'s clients; put away, it stays away on this visit', async () => {
    mockVisibility = 'clients'; mockNameChoice = never;
    const r = await open();
    await r.findByTestId('full-name-ask');
    await act(async () => { fireEvent.press(r.getByTestId('full-name-ask-keep')); });
    expect(ask(r)).toBeNull();
    await act(async () => {});
    expect(ask(r)).toBeNull();
  });

  it.each([
    ['a space some clients are in', () => { mockVisibility = 'members'; }],
    ['a server that sends no visibility', () => { mockVisibility = undefined; }],
    ['the coach', () => { mockUser = { ...mockUser, id: 'coach-1', role: 'coach' } as typeof mockUser; mockRole = 'coach'; }],
    ['a client who answered', () => { mockNameChoice = { ...never, asked: true }; }],
    ['an older server', () => { mockNameChoice = undefined; }],
    ['a page that is not in front', () => { mockStack.focused = false; }],
  ])('not asked: %s', async (_who, set) => {
    mockVisibility = 'clients'; mockNameChoice = never;
    set();
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    expect(ask(r)).toBeNull();
  });

  it('never over another sheet, and never while they type', async () => {
    mockVisibility = 'clients'; mockNameChoice = never;
    const heard: Record<string, () => void> = {};
    const add = jest.spyOn(Keyboard, 'addListener').mockImplementation((name, tell) => {
      heard[name] = tell as () => void;
      return { remove: () => {} } as ReturnType<typeof Keyboard.addListener>;
    });
    const r = await open();
    await r.findByTestId('full-name-ask');
    await act(async () => heard.keyboardDidShow());
    expect(ask(r)).toBeNull();
    await act(async () => heard.keyboardDidHide());
    expect(ask(r)).toBeTruthy();
    await fireEvent.press(r.getByTestId('space-chat-info', { includeHiddenElements: true }));
    expect(r.getByTestId('space-info-sheet')).toBeTruthy();
    expect(ask(r)).toBeNull();
    add.mockRestore();
  });
});

// NAME-LEFTOVERS-M: a person's own waiting message reads the name the message that replaces it will carry. `answered` is
// the server's name for the sender (member-display-name.ts): the first word, and in a 'clients' space the full name of a
// client who agreed to show it (NAMES-OPT-IN; `agreed`).
it.each([
  ['an address', { name: 'dana@example.org' }, undefined, 'dana@example.org', 'Member'],
  ['an Apple relay address, in a space of all clients', { name: 'x7k2q9@privaterelay.example.org' }, 'clients', 'x7k2q9@privaterelay.example.org', 'Member'],
  ['nothing', { name: '' }, 'clients', 'Member', 'Member'],
  ['an address as the first name only', { name: undefined, firstName: 'dana@example.org' }, 'clients', 'dana@example.org', 'Member'],
  ['a real name, in a space of all clients', { name: 'Dana Reyes' }, 'clients', 'Dana', 'Dana'],
  ['a real name, in a space of all clients, after a yes', { name: 'Dana Reyes' }, 'clients', 'Dana Reyes', 'Dana Reyes', true],
  ['a real name, in a space some clients are in', { name: 'Dana Reyes' }, 'members', 'Dana', 'Dana'],
  ['a real name, in a space some clients are in, after a yes', { name: 'Dana Reyes' }, 'members', 'Dana', 'Dana', true],
  ['a real name, from a server that sends no visibility', { name: 'Dana Reyes' }, undefined, 'Dana Reyes', 'Dana Reyes'],
])('own waiting message, saved as %s: the same name before and after the server answers', async (_label, saved, visibility, answered, shown, agreed = false) => {
  if (agreed) mockNameChoice = { on: true, asked: true, first_name: 'Dana', full_name: 'Dana Reyes' };
  mockUser = { id: 'me-1', coach_id: 'coach-1', ...saved } as typeof mockUser;
  mockVisibility = visibility;
  let answer = () => {};
  mockApi.post.mockImplementation(async (url: string) => {
    if (url.endsWith('/read')) return { data: { ok: true } };
    await new Promise<void>((done) => { answer = done; });
    const sent = msg('m9', new Date().toISOString(), { id: 'me-1', name: answered }, { body: 'Nice work' });
    page = [sent, ...page];
    return { data: { message: sent } };
  });
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Nice work');
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  const label = async () => String((await r.findByLabelText(/(^|\. )[^.]*Nice work$/)).props.accessibilityLabel);
  await r.findByText('Sending\u2026');
  const before = await label();
  await act(async () => answer());
  await r.findByTestId('space-chat-row-m9');
  await waitFor(() => expect(r.queryByText('Sending\u2026')).toBeNull());
  const after = await label();
  expect([before.split(',')[0], after.split(',')[0]]).toEqual([shown, shown]);
  expect(r.queryByText(/@example|x7k2q9/)).toBeNull();
});

it.each([['no connection', false, null], ['connected, internet not reachable', true, false]] as const)('written offline (%s): Waiting to send, then sent when back online', async (_l, isOnline, reachable) => {
  mockNet.isOnline = isOnline;
  mockNet.reachable = reachable;
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'On the train');
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  expect(await r.findByLabelText(/, Waiting to send\. On the train$/)).toBeTruthy(); expect(r.queryByText('Waiting to send', { includeHiddenElements: true })).toBeNull();
  expect(mockApi.post.mock.calls.filter(([u]) => String(u).endsWith('/messages'))).toHaveLength(0);
  mockNet.isOnline = true;
  mockNet.reachable = true;
  await r.rerender(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await waitFor(() => expect(mockApi.post).toHaveBeenCalledWith('/community/cohorts/c-every/messages', { body: 'On the train' }, expect.anything()));
});

it('written offline then the page closed: kept on the device, sent one at a time in order when the phone is back online', async () => {
  mockNet.isOnline = false;
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  for (const t of ['first', 'second']) {
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), t);
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  }
  await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('second'));
  await r.unmount();
  let done: () => void = () => undefined;
  mockApi.post.mockImplementation((url: string, body: { body: string }) => (url.endsWith('/messages') && body.body === 'first'
    ? new Promise((res) => { done = () => res({ data: { message: msg('m10', new Date().toISOString(), ME) } }); })
    : Promise.resolve({ data: { message: msg('m11', new Date().toISOString(), ME) } })));
  await act(async () => { (NetInfo as unknown as { __setState: (s: object) => void }).__setState({ isConnected: true, isInternetReachable: true }); });
  await waitFor(() => expect(sends()).toHaveLength(1));
  expect(sends()[0][1]).toEqual({ body: 'first' });
  await act(async () => { done(); });
  await waitFor(() => expect(sends()).toHaveLength(2));
  expect(sends()[1][1]).toEqual({ body: 'second' });
});

it('after an app restart the rows kept on the device are back and go out', async () => {
  const kept = { localId: 'k1', key: 'k1', cohortId: 'c-every', body: 'Kept from yesterday', createdAt: '2026-10-22T10:20:00.000Z', state: 'sending' };
  mockDisk.set('space_outbox_me-1', JSON.stringify([kept]));
  await open();
  await waitFor(() => expect(sends()).toHaveLength(1));
  expect(sends()[0][1]).toEqual({ body: 'Kept from yesterday' });
  expect(sends()[0][2].headers['Idempotency-Key']).toBe('k1');
});

it('the half-typed text stays with this space across navigation; another space starts empty', async () => {
  const a = await open();
  await a.findByTestId('space-chat-row-m3');
  await fireEvent.changeText(a.getByTestId('space-chat-composer-field'), 'Hey, loved th');
  await a.unmount();
  mockParams.current = { cohortId: 'c-other' };
  const b = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  expect(b.queryByTestId('space-chat-composer-field')?.props.value ?? '').toBe('');
  await b.unmount();
  mockParams.current = { cohortId: 'c-every' };
  const c = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await waitFor(() => expect(c.getByTestId('space-chat-composer-field').props.value).toBe('Hey, loved th'));
});

it('block: the blocked person\'s rows leave the stream at once', async () => {
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await viaHold(r, 'm3', 'block');
  await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
  expect(r.getByTestId('space-chat-row-m1')).toBeTruthy();
});

it('every control has a spoken label and no text is locked to a size', async () => {
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.getByLabelText('Open space list')).toBeTruthy();
  expect(r.getByLabelText('Space info')).toBeTruthy(); // FR-871R6 (Opus B1): members have it too
  expect(r.getByLabelText(/^jo b\., .*\. body m3$/)).toBeTruthy();
  expect(r.getByLabelText(/^Sam Okafor, Coach, .*\. body m1$/)).toBeTruthy();
  expect(r.getByLabelText('New messages')).toBeTruthy();
  type Node = { props: Record<string, unknown>; children: Array<Node | string> | null };
  const walk = (n: unknown): Node[] => (!n || typeof n === 'string' ? [] : Array.isArray(n) ? n.flatMap(walk)
    : [n as Node, ...walk((n as Node).children)]);
  // Icons (vector-icons glyphs) are fixed by design; every word on the page scales.
  const locked = walk(r.toJSON()).filter((n) => !JSON.stringify(n.props.style ?? '').includes('ionicons')
    && (n.props.allowFontScaling === false || n.props.maxFontSizeMultiplier != null));
  expect(locked).toHaveLength(0);
});

it('SC-M2: the mic sits in the composer until there is text and opens the record sheet for this space', async () => {
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  await fireEvent.press(r.getByTestId('space-chat-mic'));
  expect((await r.findByTestId('voice-sheet')).props.children).toBe('Everyone');
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'hi');
  expect(await r.findByTestId('space-chat-composer-send')).toBeTruthy();
  expect(r.queryByTestId('space-chat-mic')).toBeNull();
});

it('SC-M2: no mic while communityVoiceNotes is off', async () => {
  mockFlags.communityVoiceNotes = false;
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(r.getByTestId('space-chat-composer-field')).toBeTruthy();
  expect(r.queryByTestId('space-chat-mic')).toBeNull();
});

it('SC-M2: a voice note on its way to this space shows at the bottom with its state; Not sent has Try again and Delete', async () => {
  const note = (id: string, cohortId: string, status: string) => ({
    id, authorId: 'me-1', workspaceId: 'ws', peaks: [0.4], status, input: { uri: `file:///${id}.m4a`, durationMs: 8000, cohortId },
  });
  mockVoice.items = [note('vo-1', 'c-every', 'failed'), note('vo-2', 'c-ann', 'sending')];
  const r = await open();
  await r.findByTestId('space-chat-row-vo-1');
  expect(r.queryByTestId('space-chat-row-vo-2')).toBeNull();
  expect(r.getByTestId('space-chat-failed-vo-1')).toBeTruthy();
  expect(r.getByTestId('space-chat-voice-failed-vo-1')).toBeTruthy();
  expect(r.getByText('That didn’t send. Your recording is safe — try sending again.')).toBeTruthy();
  await fireEvent.press(r.getByText('Try again'));
  expect(mockVoice.retry).toHaveBeenCalledWith('vo-1');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, b) => b?.find((x) => x.text === 'Delete')?.onPress?.());
  await fireEvent.press(r.getByText('Delete'));
  expect(alert).toHaveBeenCalledWith('Delete this voice note?', undefined, expect.any(Array));
  expect(mockVoice.discard).toHaveBeenCalledWith('vo-1');
  alert.mockRestore();
});

it('FR-871R5 (m#879 Opus B1, owner 10-20 12:25): offline with a voice note waiting, no sentence; the card has the circle and the struck wifi, the header nothing', async () => {
  mockNet.isOnline = false;
  const note = (id: string, status: string) => ({ id, authorId: 'me-1', workspaceId: 'ws', peaks: [0.4], status, input: { uri: `file:///${id}.m4a`, durationMs: 8000, cohortId: 'c-every' } });
  mockVoice.items = [note('vo-1', 'waiting')];
  const r = await open();
  await r.findByTestId('space-chat-row-vo-1');
  expect(r.queryByText(/You are offline/)).toBeNull();
  expect(r.queryByTestId('space-chat-offline')).toBeNull();
  expect(r.getByTestId('space-chat-voice-waiting-vo-1').props.accessibilityLabel).toBe('Waiting to send');
  expect(r.getByTestId('space-chat-voice-wifi-off-vo-1')).toBeTruthy();
  expect(r.getByTestId('space-chat-waiting-vo-1').props.children).toBe('');
  expect(waysOn(r, 'vo-1')).toEqual(['Delete this voice note']);
});

it('FR-871R5 (m#871 Opus B1 / Sol B1): opening at the first unread row tries the row again while it fails, a few times at most, and reads nothing until placed', async () => {
  const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex');
  const toOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
  const r = await open();
  await r.findByTestId('space-chat-new-line');
  await see(r, 'm3', 'm2');
  // No row is measured in tests, so every try fails: the offset guess, then the row itself again.
  await waitFor(() => expect(toIndex.mock.calls.length).toBeGreaterThanOrEqual(2));
  const index = (toIndex.mock.calls[0][0] as { index: number }).index;
  expect(index).toBeGreaterThan(0);
  expect(toIndex).toHaveBeenLastCalledWith({ index, viewPosition: 0.5, animated: false });
  expect(toOffset).toHaveBeenCalledWith(expect.objectContaining({ animated: false }));
  await act(async () => { await new Promise((res) => setTimeout(res, 500)); });
  expect(toIndex.mock.calls.length).toBeLessThanOrEqual(6);
  expect(readMarks()).toEqual([]);
  await see(r, 'm3', 'm2', 'new-line');
  await waitFor(() => expect(readMarks()).toEqual(['m3']));
  toIndex.mockRestore();
  toOffset.mockRestore();
});

it('FR-871R5 (m#871 Sol B2): a message taller than the screen counts as seen while it fills the screen', async () => {
  const r = await open();
  await r.findByTestId('space-chat-new-line');
  expect(pairs(r).map((x) => x.viewabilityConfig)).toEqual([{ itemVisiblePercentThreshold: 60 }, { viewAreaCoveragePercentThreshold: 60 }]);
  await see(r, 'new-line');
  expect(readMarks()).toEqual([]);
  await cover(r, 'm3');
  await waitFor(() => expect(readMarks()).toEqual(['m3']));
});

it('FR-871 (m#879 Opus B1 / Sol B2): your own voice note has Delete, through the voice route; a failed delete keeps the row', async () => {
  const voiceApi = jest.requireMock('../../../api/communityVoiceApi').communityVoiceApi;
  page = [msg('m5', '2026-10-22T10:10:00.000Z', ME, { kind: 'voice', body: null, voice_note: { id: 'v5', duration_ms: 9000, waveform_peaks: null, heard_at: null } }), ...page];
  voiceApi.remove.mockRejectedValueOnce(new Error('HTTP 500'));
  const r = await open();
  await r.findByTestId('space-chat-row-m5');
  expect(waysOn(r, 'm3')).not.toContain('Delete this message');
  expect(waysOn(r, 'm5')).toEqual(['Reply', 'Delete this voice note']);
  await viaHold(r, 'm5', 'delete');
  await waitFor(() => expect(voiceApi.remove).toHaveBeenCalledWith('v5'));
  expect(r.getByTestId('space-chat-row-m5')).toBeTruthy();
  await viaHold(r, 'm5', 'delete');
  await waitFor(() => expect(r.queryByTestId('space-chat-row-m5')).toBeNull());
  expect(voiceApi.remove).toHaveBeenCalledTimes(2);
  expect(mockApi.delete).not.toHaveBeenCalled();
});

it('m#871 Sol B5: a read mark that lands refreshes the space badges and the unread total', async () => {
  const r = await open();
  await r.findByTestId('space-chat-new-line');
  const spy = jest.spyOn(client, 'invalidateQueries');
  await see(r, 'm3', 'm2', 'new-line');
  await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['community', 'cohorts'] }));
  expect(spy).toHaveBeenCalledWith({ queryKey: ['community', 'me'] });
});

// REMOVED-BY-M2 (owner #174-4, b#1165 CONTRACT 6405215872 section 2): a row the coach removed keeps its place.
const BY_COACH = { role: 'coach', user_id: 'coach-1', name: 'Sam Okafor' };
const removed = (id: string, at: string, who: { id: string; name: string }, extra: Record<string, unknown> = {}) =>
  msg(id, at, who, { deleted: true, body: null, voice_note: null, removed_at: '2026-10-22T11:00:00.000Z', removed_by: BY_COACH, ...extra });
const order = (r: Awaited<ReturnType<typeof open>>) =>
  r.getAllByTestId(/^space-chat-(row-|new-line)/).map((n) => String(n.props.testID).replace(/^space-chat-(row-)?/, ''));
// The line is read once, by the row's head with the name and time; the drawn line itself is hidden from a screen reader.
const line = (r: Awaited<ReturnType<typeof open>>, text: string) => r.getAllByText(text, { includeHiddenElements: true });
const removedPage = (who: { id: string; name: string }) => [
  msg('m3', '2026-10-22T10:05:00.000Z', JO),
  removed('rv', '2026-10-22T09:50:00.000Z', who, { kind: 'voice' }),
  removed('rt', '2026-10-22T09:40:00.000Z', who),
  ...page.slice(1),
];

it('REMOVED-BY-M2: a removed text row and voice row stay in place for everyone else, one line each, no menu or player', async () => {
  page = removedPage(JO);
  const r = await open();
  await r.findByTestId('space-chat-removed-rt');
  expect(order(r)).toEqual(['m3', 'rv', 'rt', 'm2', 'new-line', 'm1']);
  expect(line(r, 'Removed by Coach Sam Okafor')).toHaveLength(2);
  expect(r.getByTestId('space-chat-removed-rv')).toBeTruthy();
  for (const id of ['rt', 'rv']) {
    expect(waysOn(r, id)).toEqual([]);
    expect(r.queryByTestId(`space-chat-removed-safety-${id}`)).toBeNull();
  }
  expect(waysOn(r, 'm3')).toContain('Report this content');
  expect(r.getAllByText(/^player /)).toHaveLength(1);
  expect(r.getAllByLabelText(/^jo b\., .+\. Removed by Coach Sam Okafor$/)).toHaveLength(2);
});

it('REMOVED-BY-M2: the coach who removed them reads "You removed this message" / "You removed this voice note"', async () => {
  mockRole = 'owner';
  mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
  mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
  page = removedPage(JO);
  const r = await open();
  await r.findByTestId('space-chat-removed-rt');
  expect(line(r, 'You removed this message')).toHaveLength(1);
  expect(line(r, 'You removed this voice note')).toHaveLength(1);
  expect(r.getByLabelText(/^jo b\., .+\. You removed this message$/)).toBeTruthy();
  expect(r.queryByText(/Removed by Coach/, { includeHiddenElements: true })).toBeNull();
  expect(waysOn(r, 'rt')).toEqual([]);
  expect(waysOn(r, 'rv')).toEqual([]);
});

it('REMOVED-BY-M2: the author reads "Your coach removed your message" with a link to Community safety', async () => {
  mockStack.routes = ['CommunityTab', 'CommunitySpaceChat', 'CommunitySafety'];
  page = removedPage(ME);
  const r = await open();
  await r.findByTestId('space-chat-removed-rt');
  expect(line(r, 'Your coach removed your message')).toHaveLength(1);
  expect(line(r, 'Your coach removed your voice note')).toHaveLength(1);
  expect(r.getAllByLabelText(/^Dana Reyes, .+\. Your coach removed your (message|voice note)$/)).toHaveLength(2);
  expect(r.getByTestId('space-chat-removed-safety-rv')).toBeTruthy();
  expect(waysOn(r, 'rt')).toEqual([]);
  await fireEvent.press(r.getByTestId('space-chat-removed-safety-rt'));
  expect(mockNavigate).toHaveBeenCalledWith('CommunitySafety');
});

it('REMOVED-BY-M2: an author\'s own delete and a removal from before b#1165 (no removed_by) still vanish', async () => {
  page = [msg('own', '2026-10-22T10:10:00.000Z', ME, { deleted: true, body: null }), msg('old', '2026-10-22T09:45:00.000Z', JO, { deleted: true }), ...page];
  const r = await open();
  await r.findByTestId('space-chat-row-m3');
  expect(order(r)).toEqual(['m3', 'm2', 'new-line', 'm1']);
});

it('REMOVED-BY-M2: a removed voice row stays out while communityVoiceNotes is off; the text one stays', async () => {
  mockFlags.communityVoiceNotes = false;
  page = removedPage(JO);
  const r = await open();
  await r.findByTestId('space-chat-removed-rt');
  expect(r.queryByTestId('space-chat-row-rv')).toBeNull();
});

it('REMOVED-BY-M2: the read mark, the New messages line and the pill count only live rows', async () => {
  page = [removed('rn', '2026-10-22T10:20:00.000Z', JO), msg('m3', '2026-10-22T10:05:00.000Z', JO),
    removed('ru', '2026-10-22T09:10:00.000Z', JO), ...page.slice(1)];
  const r = await open();
  await r.findByTestId('space-chat-removed-rn');
  // The line sits above the first live unread row, not above the placeholder before it.
  expect(order(r)).toEqual(['rn', 'm3', 'm2', 'new-line', 'ru', 'm1']);
  await see(r, 'rn', 'm3', 'm2', 'new-line');
  await waitFor(() => expect(readMarks()).toEqual(['m3']));
  // Scrolled up, the newest live row is removed: an older row is newest now, which is no new message.
  await see(r, 'm2', 'new-line');
  page = [removed('m3', '2026-10-22T10:05:00.000Z', JO), ...page.filter((m) => (m as { id: string }).id !== 'm3')];
  await act(async () => { await client.refetchQueries(); });
  await r.findByTestId('space-chat-removed-m3');
  expect(r.queryByTestId('space-chat-pill')).toBeNull();
  expect(readMarks()).toEqual(['m3']);
});

describe('FR-871R6 (m#871): member Space info, the hint, the server answer on this visit, refused sends', () => {
  const rejected = () => Object.assign(new Error('HTTP 422'), {
    isAxiosError: true, response: { status: 422, data: { code: 'community.content.rejected', message: 'Server words' } },
  });
  const REASON = 'This was not posted because it appears to contain abusive or explicit language. Your draft is kept so you can rephrase it.';
  const field = (r: Awaited<ReturnType<typeof open>>) => r.getByTestId('space-chat-composer-field');
  let alert: jest.SpyInstance;
  beforeEach(() => { alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
  afterEach(() => { alert.mockRestore(); });
  // A cold start: the page saved on the device is in the cache before the screen mounts (stale, not read this visit).
  const openSaved = async () => {
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-every'], { pages: [{ messages: page, next_before: null }], pageParams: [null] });
    return render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  };

  it('Opus B1: a member\'s Space info opens a read-only sheet with # name and the member count; the scrim closes it', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    const sheet = r.getByTestId('space-info-sheet');
    expect(within(sheet).getByText('Everyone')).toBeTruthy();
    expect(within(sheet).getByTestId('space-chat-hash', { includeHiddenElements: true })).toBeTruthy();
    expect(within(sheet).getByText('1,000 members')).toBeTruthy();
    await within(sheet).findByRole('button', { name: 'Message Sam' }); // once this phone knows the chat is open
    expect(within(sheet).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Close', 'Message Sam']); // read only: nothing to change; the visible Close (181-W2 op 1), and the way to the client's own coach (CHAT-LOOK-M)
    expect(mockNavigate).not.toHaveBeenCalled();
    // The scrim (the drawer's "Close"; screen readers use the escape gesture or Back, the sheet being modal for them).
    await fireEvent.press(r.getByTestId('space-info-scrim', { includeHiddenElements: true }));
    expect(r.queryByTestId('space-info-sheet')).toBeNull();
  });

  it('Opus B2: the announcements page has no press and hold anywhere, so the hint promises none', async () => {
    mockParams.current = { cohortId: 'c-ann' };
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    expect(within(r.getByTestId('space-chat-hint')).getByText('Only your coach posts here.')).toBeTruthy();
    expect(r.queryByText(/press and hold/i)).toBeNull();
  });

  it('Opus B3: a saved page at a cold start draws without a composer until the read answers; a 403 then closes it', async () => {
    let answer: (e: unknown) => void = () => undefined;
    mockApi.get.mockImplementation((url: string) => (url.endsWith('/read')
      ? Promise.resolve({ data: readAnswer })
      : new Promise((_res, rej) => { answer = rej; })));
    const r = await openSaved();
    expect(await r.findByTestId('space-chat-row-m3')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.queryByTestId('space-chat-hint')).toBeNull();
    await act(async () => { answer(fail(403)); });
    expect(await r.findByTestId('space-chat-no-access')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
  });

  it('Opus B3: the same saved page offline (no answer): the rows and no composer; the answer brings the composer', async () => {
    mockNet.isOnline = false;
    let answer: (v: unknown) => void = () => undefined;
    mockApi.get.mockImplementation((url: string) => (url.endsWith('/read')
      ? Promise.resolve({ data: readAnswer })
      : new Promise((res) => { answer = res; })));
    const r = await openSaved();
    expect(await r.findByTestId('space-chat-row-m3')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    await act(async () => { answer({ data: { messages: page, next_before: null } }); });
    expect(await r.findByTestId('space-chat-composer-field')).toBeTruthy();
  });

  it('Opus B3: a send refused with 403 closes the page; the text stays on the device, not sent again', async () => {
    mockApi.post.mockImplementation(async (url: string) => { if (url.endsWith('/messages')) throw fail(403); return { data: { ok: true } }; });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.changeText(field(r), 'Still here?');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(await r.findByTestId('space-chat-no-access')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('"reason":"closed"'));
    expect(mockDisk.get('space_outbox_me-1')).not.toMatch(/Error|headers|response/);
    expect(sends()).toHaveLength(1);
  });

  it('Sol B871-2: a text refused for its words comes back into the empty field with the reason; the changed text is a new key', async () => {
    const ok = mockApi.post.getMockImplementation()!;
    mockApi.post.mockImplementation(async (url: string, body: { body: string }, ...rest: unknown[]) => {
      if (url.endsWith('/messages') && body.body === 'You absolute clown') throw rejected();
      return ok(url, body, ...rest);
    });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.changeText(field(r), 'You absolute clown');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(field(r).props.value).toBe('You absolute clown'));
    expect(alert).toHaveBeenCalledWith('Please rephrase', REASON);
    expect(r.queryByText('Not sent')).toBeNull();
    expect(r.queryByLabelText('Try again')).toBeNull();
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1') ?? '[]').not.toContain('You absolute clown'));
    await fireEvent.changeText(field(r), 'You absolute star');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(2));
    expect(sends()[1][1]).toEqual({ body: 'You absolute star' });
    expect(sends()[1][2].headers['Idempotency-Key']).not.toBe(sends()[0][2].headers['Idempotency-Key']);
  });

  it('Sol B871-2: a newer draft is never overwritten; the row keeps the text and the reason (no Try again) until the field is empty', async () => {
    let refuse: () => void = () => undefined;
    mockApi.post.mockImplementation((url: string) => (url.endsWith('/messages')
      ? new Promise((_res, rej) => { refuse = () => rej(rejected()); })
      : Promise.resolve({ data: { ok: true } })));
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.changeText(field(r), 'You absolute clown');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    await fireEvent.changeText(field(r), 'A newer draft');
    await act(async () => { refuse(); });
    expect(await r.findByText(REASON)).toBeTruthy();
    expect(field(r).props.value).toBe('A newer draft');
    expect(r.getByLabelText('Dana Reyes, Not sent. You absolute clown')).toBeTruthy();
    expect(r.queryByLabelText('Try again')).toBeNull();
    expect(r.getByLabelText('Delete')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
    await fireEvent.changeText(field(r), '');
    await waitFor(() => expect(field(r).props.value).toBe('You absolute clown'));
    expect(alert).toHaveBeenCalledWith('Please rephrase', REASON);
    expect(r.queryByText(REASON)).toBeNull();
  });

  it('Sol B871-2: after an app restart a refused text kept on the device comes back into the field; sign-out clears it', async () => {
    const kept = { localId: 'k1', key: 'k1', cohortId: 'c-every', body: 'Kept and refused', createdAt: '2026-10-22T10:20:00.000Z', state: 'failed', reason: 'rejected' };
    mockDisk.set('space_outbox_me-1', JSON.stringify([kept]));
    const r = await open();
    await waitFor(() => expect(field(r).props.value).toBe('Kept and refused'));
    expect(alert).toHaveBeenCalledWith('Please rephrase', REASON);
    expect(sends()).toHaveLength(0);
    await r.unmount();
    await act(async () => { authEvents.emit('logout'); });
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1') ?? '[]').not.toContain('Kept and refused'));
    const again = await open();
    await again.findByTestId('space-chat-row-m3');
    expect(field(again).props.value).toBe('');
  });

  it('m#879 Opus B3 guard: a row already on its way cannot be dropped from the phone (its send cannot be called back)', async () => {
    const { spaceOutbox } = require('../../../components/community/space-chat/spaceChatOutbox');
    mockApi.post.mockImplementation((url: string) => (url.endsWith('/messages') ? new Promise(() => undefined) : Promise.resolve({ data: { ok: true } })));
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.changeText(field(r), 'On its way');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(await r.findByText('Sending…')).toBeTruthy();
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('On its way'));
    const row = JSON.parse(mockDisk.get('space_outbox_me-1') ?? '[]')[0];
    await act(async () => { spaceOutbox.discard(row.localId); });
    expect(r.getByLabelText('Dana Reyes, Sending…. On its way')).toBeTruthy();
  });
});

describe('FR-871R6 (m#879): the bottom inset, rows on their way, the report card and fold, the coach list count', () => {
  afterEach(async () => {
    (Keyboard.addListener as unknown as { mockRestore?: () => void }).mockRestore?.();
    await act(async () => { resetReportedVoiceNotes(); });
  });
  const pad = (r: Awaited<ReturnType<typeof open>>, id: string) => (StyleSheet.flatten(r.getByTestId(id).props.style) as { paddingBottom?: number }).paddingBottom;
  const keyboard = () => {
    const on: Record<string, () => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((e: string, h: () => void) => { on[e] = h; return { remove: () => undefined }; }) as never);
    return on;
  };

  it('Opus B1 / Sol B879-1: with no tab bar below, the composer keeps clear of the home indicator; with the keyboard up it does not', async () => {
    const on = keyboard();
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    expect(pad(r, 'space-chat-composer')).toBe(spacing.sm + 34);
    await act(async () => { on.keyboardWillShow(); });
    expect(pad(r, 'space-chat-composer')).toBeUndefined();
    await act(async () => { on.keyboardWillHide(); });
    expect(pad(r, 'space-chat-composer')).toBe(spacing.sm + 34);
  });

  it('Opus B1 / Sol B879-1, B2 / B879-2: the hint line under announcements keeps clear of it too, and so does the coach\'s composer (the coach\'s bar steps aside too)', async () => {
    mockParams.current = { cohortId: 'c-ann' };
    const a = await open();
    await a.findByTestId('space-chat-hint');
    expect(pad(a, 'space-chat-hint')).toBe(14 + 34); // CHAT-LOOK-M: d2_announce's own 14 under the words
    await a.unmount();
    mockRole = 'owner';
    mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
    mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
    const b = await open();
    await b.findByTestId('space-chat-composer');
    expect(pad(b, 'space-chat-composer')).toBe(spacing.sm + 34);
  });

  it('Opus B3 / Sol B879-3: a row that reads Sending… has no Delete (text and voice); Waiting to send keeps it', async () => {
    mockApi.post.mockImplementation((url: string) => (String(url).endsWith('/read') ? Promise.resolve({ data: { ok: true } }) : new Promise(() => undefined)));
    mockVoice.items = [{ id: 'vo-3', authorId: 'me-1', workspaceId: 'ws', peaks: [0.4], status: 'sending', input: { uri: 'file:///vo-3.m4a', durationMs: 8000, cohortId: 'c-every' } }];
    const a = await open();
    await a.findByTestId('space-chat-row-vo-3');
    expect(waysOn(a, 'vo-3')).toEqual([]);
    // The phone's own row draws before the server answers; the composer waits for that answer (m#871 Opus B3).
    await fireEvent.changeText(await a.findByTestId('space-chat-composer-field'), 'Nice work');
    await fireEvent.press(a.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(a.getAllByText('Sending…')).toHaveLength(2));
    expect(a.getByLabelText('Dana Reyes, Sending…. Nice work').props.accessibilityActions).toBeUndefined();
    await a.unmount();
    mockVoice.items = [];
    mockNet.isOnline = false;
    const b = await open();
    await b.findByTestId('space-chat-row-m3');
    await fireEvent.changeText(b.getByTestId('space-chat-composer-field'), 'On the train');
    await fireEvent.press(b.getByTestId('space-chat-composer-send'));
    const kept = await b.findByLabelText(/, Waiting to send\. On the train$/); expect(b.queryByText('Waiting to send', { includeHiddenElements: true })).toBeNull();
    expect(kept.props.accessibilityActions).toEqual([{ name: 'delete', label: 'Delete this message' }]);
  });

  it('Opus B4 / Sol B879-4: the report sheet gets the card; a reported voice note folds (its player goes) and stays folded; a text keeps its place, Reported', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await viaHold(r, 'm2', 'report');
    expect(r.getByTestId('space-chat-report-m2-context').props.children).toBe('Sam Okafor | voice note · 0:42');
    expect(r.getByText('You reported this voice note. It is hidden for you.')).toBeTruthy();
    expect(r.getByTestId('space-chat-reported-m2')).toBeTruthy();
    expect(r.queryByTestId('space-chat-voice-v1')).toBeNull();
    expect(waysOn(r, 'm2')).toEqual([]);
    await viaHold(r, 'm3', 'report');
    expect(r.getByTestId('space-chat-report-m3-context').props.children).toBe('jo b. | body m3');
    expect(waysOn(r, 'm3')).toEqual(['Reply', 'Copy', 'Block jo b.']);
    expect(r.getByLabelText(/^jo b\., .*\. body m3$/)).toBeTruthy();
    expect(waysOn(r, 'm1')).toContain('Report this content');
    await r.unmount();
    const again = await open();
    await again.findByTestId('space-chat-row-m3');
    expect(again.getByTestId('space-chat-reported-m2')).toBeTruthy();
    expect(again.queryByTestId('space-chat-voice-v1')).toBeNull();
    expect(waysOn(again, 'm3')).not.toContain('Report this content');
    await again.unmount();
    authEvents.emit('logout');
    const next = await open();
    await next.findByTestId('space-chat-row-m3');
    expect(next.getByTestId('space-chat-voice-v1')).toBeTruthy();
    expect(waysOn(next, 'm3')).toContain('Report this content');
  });

  it('Sol B879-6: a read mark that lands refreshes the coach\'s space list too', async () => {
    const r = await open();
    await r.findByTestId('space-chat-new-line');
    const spy = jest.spyOn(client, 'invalidateQueries');
    await see(r, 'm3', 'm2', 'new-line');
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: coachCommunityKeys.cohorts() }));
  });
});

describe('FR-871R6 (m#887): the space\'s coach removes someone else\'s message or voice note for everyone', () => {
  const asCoach = () => {
    mockRole = 'owner';
    mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
    mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
  };
  const voiceApi = () => jest.requireMock('../../../api/communityVoiceApi').communityVoiceApi as { remove: jest.Mock };
  // The file's earlier removal cases call this mock too; count only this block's calls.
  beforeEach(() => { voiceApi().remove.mockClear(); });
  // The server's answer after a removal: the row comes back deleted with removed_by (b#1165 CONTRACT section 2).
  const serverRemoves = (id: string) => { page = page.map((m) => ((m as { id: string }).id === id ? removed(id, (m as { created_at: string }).created_at, JO, { kind: (m as { kind: string }).kind }) : m)); };

  it('Opus B1 / Sol B887-1: the coach gets Remove for everyone on members\' rows, not on their own; a member never gets it', async () => {
    const m = await open();
    await m.findByTestId('space-chat-row-m3');
    for (const id of ['m1', 'm2', 'm3']) expect(waysOn(m, id)).not.toContain('Remove for everyone');
    await m.unmount();
    asCoach();
    const c = await open();
    await c.findByTestId('space-chat-row-m3');
    expect(waysOn(c, 'm3')).toContain('Remove for everyone');
    expect(waysOn(c, 'm1')).not.toContain('Remove for everyone');
    expect(waysOn(c, 'm2')).not.toContain('Remove for everyone');
  });

  it('Opus B1 / Sol B887-1: a text goes through one DELETE on its route and keeps its place as "You removed this message"', async () => {
    asCoach();
    mockApi.delete.mockImplementation(async () => { serverRemoves('m3'); return { data: { ok: true } }; });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await viaHold(r, 'm3', 'remove');
    await waitFor(() => expect(r.getByTestId('space-chat-removed-m3')).toBeTruthy());
    expect(mockApi.delete).toHaveBeenCalledTimes(1);
    expect(String(mockApi.delete.mock.calls[0][0])).toContain('m3');
    expect(voiceApi().remove).not.toHaveBeenCalled();
    expect(line(r, 'You removed this message')).toHaveLength(1);
    expect(r.queryByLabelText(/body m3$/)).toBeNull();
    expect(order(r).indexOf('m3')).toBeGreaterThanOrEqual(0);
  });

  it('Opus B1 / Sol B887-1: a voice note goes through the voice route; its player goes and the row reads "You removed this voice note"', async () => {
    asCoach();
    page = [msg('m5', '2026-10-22T10:10:00.000Z', JO, { kind: 'voice', body: null, voice_note: { id: 'v5', duration_ms: 9000, waveform_peaks: null, heard_at: null } }), ...page];
    voiceApi().remove.mockImplementationOnce(async () => { serverRemoves('m5'); return { deleted: true }; });
    const r = await open();
    await r.findByTestId('space-chat-voice-v5');
    await viaHold(r, 'm5', 'remove');
    await waitFor(() => expect(r.getByTestId('space-chat-removed-m5')).toBeTruthy());
    expect(voiceApi().remove).toHaveBeenCalledWith('v5');
    expect(mockApi.delete).not.toHaveBeenCalled();
    expect(r.queryByTestId('space-chat-voice-v5')).toBeNull();
    expect(line(r, 'You removed this voice note')).toHaveLength(1);
  });

  it('Opus B1 / Sol B887-1: a refused removal changes nothing on the page', async () => {
    asCoach();
    mockApi.delete.mockRejectedValue(Object.assign(new Error('HTTP 403'), { isAxiosError: true, response: { status: 403, data: {} } }));
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await viaHold(r, 'm3', 'remove');
    await waitFor(() => expect(mockApi.delete).toHaveBeenCalledTimes(1));
    expect(r.queryByTestId('space-chat-removed-m3')).toBeNull();
    expect(r.getByLabelText(/body m3$/)).toBeTruthy();
  });
});

describe('FR-871R7 (m#871 Sol B871-1 / Opus B1): a member\'s Space info: what the space is for and who is in it', () => {
  const PURPOSE = 'Daily check-ins and wins. Post your training, ask questions, cheer each other on.';
  const memberCalls = () => mockApi.get.mock.calls.filter(([u]) => String(u).endsWith('/members'));
  const sheetOpen = async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    return r;
  };
  const failure = (status?: number) => Object.assign(new Error(status ? `HTTP ${status}` : 'Network Error'), {
    isAxiosError: true, ...(status ? { response: { status, data: {} } } : {}),
  });

  it('B-TEST: the purpose the coach wrote, then the people: Coach, Team, Members with the viewer first ("You"); nothing to change', async () => {
    mockPurpose = PURPOSE;
    membersAnswer = {
      members: [person('u-2', 'Jo'), person('coach-1', 'Sam', 'coach'), person('u-3', 'Casey', 'co_coach'), person('me-1', 'Dana'), person('u-4', 'Avery')],
      next_cursor: null,
    };
    const r = await sheetOpen();
    const sheet = r.getByTestId('space-info-sheet');
    expect(within(sheet).getByTestId('space-info-purpose').props.children).toBe(PURPOSE);
    const people = await within(sheet).findByTestId('space-info-people');
    expect(memberCalls()).toEqual([['/community/cohorts/c-every/members', { params: { limit: 50 } }]]);
    expect(within(people).getAllByTestId(/^space-info-person-/).map((n) => n.props.testID)).toEqual([
      'space-info-person-coach-1', 'space-info-person-u-3', 'space-info-person-me-1', 'space-info-person-u-2', 'space-info-person-u-4',
    ]);
    expect(within(people).getAllByRole('header').map((h) => h.props.children)).toEqual(['Coach', 'Team', '3 members']); // CHAT-LOOK-M (c07; LO C2, LS C3): every page is in, so the names there are
    expect(within(people).getByLabelText('Dana, you')).toBeTruthy();
    expect(StyleSheet.flatten(within(people).getByText('You').props.style)).toMatchObject({ color: fp.brand400 }); // CHAT-LOOK-M (c07's own green)
    // The coach on the space chat's coach tile: forest with a thin edge and a gold initial.
    const coachTile = within(people).getByTestId('space-info-person-coach-1').children[0] as unknown as { props: { style: unknown } };
    expect(StyleSheet.flatten(coachTile.props.style)).toMatchObject({ backgroundColor: fp.forest, borderWidth: 1, borderColor: brand[500], borderRadius: 12 });
    expect(within(sheet).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Close', 'Message Sam']); // no coach controls; CHAT-LOOK-M (c07): the way to the client's own coach
    expect(within(sheet).queryByTestId('space-info-alone')).toBeNull();
    expect(StyleSheet.flatten(sheet.props.style)).toMatchObject({ borderTopLeftRadius: 24, borderTopRightRadius: 24 });
  });

  it.each([['absent (before backend#1178)', undefined], ['null', null], ['only spaces', '   ']])('no purpose line when the space has none: %s', async (_, value) => {
    mockPurpose = value;
    const r = await sheetOpen();
    await r.findByTestId('space-info-people');
    expect(r.queryByTestId('space-info-purpose')).toBeNull();
  });

  it('the space list reads the purpose strictly: a string or null; absent or a bad value is no purpose, and the list still loads', () => {
    const { CommunityCohortSummarySchema } = require('../../../api/communityApi');
    const row = {
      id: '00000000-0000-4000-8000-000000000001', workspace_id: '00000000-0000-4000-8000-000000000002', name: 'Everyone',
      is_default: true, member_count: 3, my_role: 'client',
    };
    expect(CommunityCohortSummarySchema.parse({ ...row, description: PURPOSE }).description).toBe(PURPOSE);
    expect(CommunityCohortSummarySchema.parse({ ...row, description: null }).description).toBeNull();
    expect(CommunityCohortSummarySchema.parse(row).description).toBeUndefined();
    expect(CommunityCohortSummarySchema.parse({ ...row, description: 42 }).description).toBeUndefined();
  });

  it('loading: quiet rows, spoken "Loading people", while the members read is out', async () => {
    let release: (() => void) | undefined;
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation((url: string) => (String(url).endsWith('/members')
      ? new Promise((done) => { release = () => done(answer(url)); })
      : answer(url)));
    const r = await sheetOpen();
    expect(r.getByTestId('space-info-people-loading').props.accessibilityLabel).toBe('Loading people');
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => release?.());
    await r.findByTestId('space-info-people');
    expect(r.queryByTestId('space-info-people-loading')).toBeNull();
  });

  it('could not load: one calm line and Try again, which asks again and lists the people', async () => {
    membersAnswer = failure(500);
    const r = await sheetOpen();
    const err = await r.findByTestId('space-info-people-error');
    expect(within(err).getByText('People could not load. Try again in a moment.')).toBeTruthy();
    membersAnswer = { members: [person('me-1', 'Dana'), person('u-2', 'Jo')], next_cursor: null };
    await fireEvent.press(r.getByTestId('space-info-people-error-retry'));
    await r.findByTestId('space-info-people');
    expect(memberCalls()).toHaveLength(2);
  });

  // CLIENT-NAME-2-M: an address saved as a name is no name: "Member", the server's own word for none.
  it('a person saved as an address is "Member" in the list; a real name is unchanged', async () => {
    membersAnswer = { members: [person('me-1', 'Dana'), person('u-2', 'jo@example.org')], next_cursor: null };
    const r = await sheetOpen();
    const row = await r.findByTestId('space-info-person-u-2');
    expect(row.props.accessibilityLabel).toBe('Member');
    expect(within(row).getByText('M')).toBeTruthy();
    expect(r.getByLabelText('Dana, you')).toBeTruthy();
    expect(r.queryByText(/@/)).toBeNull();
  });

  it('offline: the connection line, and Try again lists them once the line is back', async () => {
    mockNet.isOnline = false;
    membersAnswer = failure();
    const r = await sheetOpen();
    const err = await r.findByTestId('space-info-people-error');
    expect(within(err).getByText('People could not load. Check your connection, then try again.')).toBeTruthy();
    mockNet.isOnline = true;
    membersAnswer = { members: [person('me-1', 'Dana'), person('u-2', 'Jo')], next_cursor: null };
    await fireEvent.press(r.getByTestId('space-info-people-error-retry'));
    expect(await r.findByTestId('space-info-person-u-2')).toBeTruthy();
  });

  it('the server no longer lets them read the space (404 on the people): no one listed, no error', async () => {
    membersAnswer = failure(404);
    const r = await sheetOpen();
    await waitFor(() => expect(memberCalls()).toHaveLength(1));
    await waitFor(() => expect(r.queryByTestId('space-info-people-loading')).toBeNull());
    expect(r.queryByTestId('space-info-people-error')).toBeNull();
    expect(r.queryByTestId('space-info-people')).toBeNull();
  });

  it('a page from the saved cache before the server answers this visit: people wait and are not asked for', async () => {
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation((url: string) => (String(url).endsWith('/messages') ? new Promise(() => undefined) : answer(url)));
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-every'], { pages: [{ messages: page, next_before: null }], pageParams: [null] });
    const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    expect(r.getByTestId('space-info-people-loading')).toBeTruthy();
    expect(memberCalls()).toHaveLength(0);
  });

  it('offline on the saved page at a cold start: the connection line with no button, no loading rows, no request', async () => {
    mockNet.isOnline = false;
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation((url: string) => (String(url).endsWith('/messages') ? new Promise(() => undefined) : answer(url)));
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-every'], { pages: [{ messages: page, next_before: null }], pageParams: [null] });
    const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    const line = r.getByTestId('space-info-people-offline');
    expect(within(line).getByText('People could not load. Check your connection, then try again.')).toBeTruthy();
    expect(r.queryByTestId('space-info-people-offline-retry')).toBeNull();
    expect(r.queryByTestId('space-info-people-loading')).toBeNull();
    expect(memberCalls()).toHaveLength(0);
  });

  it('a space closed to them (403 on the chat): the sheet asks for no people and lists none', async () => {
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/messages')) throw failure(403);
      return answer(url);
    });
    const r = await open();
    await r.findByTestId('space-chat-no-access');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    expect(r.getByTestId('space-info-sheet')).toBeTruthy();
    expect(r.queryByTestId('space-info-people-loading')).toBeNull();
    expect(r.queryByTestId('space-info-people')).toBeNull();
    expect(memberCalls()).toHaveLength(0);
  });

  it('Show all (CHAT-LOOK-M, s05_big, for Show more) asks for the next 50 with the cursor and adds them once; at the end it goes away', async () => {
    const first = [person('me-1', 'Dana'), ...Array.from({ length: 49 }, (_, i) => person(`u-${100 + i}`, `Member ${i}`))];
    const second = [person('u-148', 'Member 48'), person('u-200', 'Riley')];
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation(async (url: string, cfg?: { params?: { cursor?: string } }) => {
      if (!String(url).endsWith('/members')) return answer(url);
      if ((cfg?.params as { role?: string } | undefined)?.role) return { data: { members: [], next_cursor: null } };
      return { data: cfg?.params?.cursor === 'u-148' ? { members: second, next_cursor: null } : { members: first, next_cursor: 'u-148' } };
    });
    const r = await sheetOpen();
    const more = await r.findByTestId('space-info-more');
    expect(within(more).getByText('Show all 1,000')).toBeTruthy();
    expect(more.props.accessibilityLabel).toBe('Show all 1,000');
    expect(StyleSheet.flatten(more.props.style)).toMatchObject({ minHeight: 44, borderRadius: 12 });
    await fireEvent.press(more);
    expect(await r.findByTestId('space-info-person-u-200')).toBeTruthy();
    expect(memberCalls().slice(1).map(([, c]) => c)).toEqual([
      { params: { limit: 50, role: 'coach' } }, { params: { limit: 50, role: 'co_coach' } }, { params: { limit: 50, cursor: 'u-148' } },
    ]);
    expect(r.getAllByTestId('space-info-person-u-148')).toHaveLength(1);
    expect(r.queryByTestId('space-info-more')).toBeNull();
  });

  it('empty: nobody but the viewer: "You" and one line that no one else is here yet', async () => {
    membersAnswer = { members: [person('me-1', 'Dana')], next_cursor: null };
    const r = await sheetOpen();
    await r.findByTestId('space-info-people');
    expect(r.getByLabelText('Dana, you')).toBeTruthy();
    expect(r.getByTestId('space-info-alone').props.children).toBe('No one else is here yet.');
  });

  it('the people stay off the disk: the members query is kept in memory only', async () => {
    const r = await sheetOpen();
    await r.findByTestId('space-info-people');
    expect(client.getQueryCache().find({ queryKey: ['community', 'space-members', 'c-every'] })?.meta).toEqual({ persist: false });
  });
});

describe('FR-871R7 (m#879 Sol B879-3): a text the server accepted, before the list carries it', () => {
  it('B-TEST: with the list refresh after the receipt held, it offers no Delete that only hides it on the phone; the server row brings the real Delete', async () => {
    const { spaceOutbox } = require('../../../components/community/space-chat/spaceChatOutbox');
    const accepted = msg('m9', '2026-10-22T10:20:00.000Z', ME, { body: 'Accepted text' });
    mockApi.post.mockImplementation(async (url: string) => (String(url).endsWith('/read') ? { data: { ok: true } } : { data: { message: accepted } }));
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    // From here every list read waits (a slow line): the refresh the receipt starts is held until released below.
    const held: Array<() => void> = [];
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation((url: string) => (String(url).endsWith('/messages')
      ? new Promise((done) => { held.push(() => done(answer(url))); })
      : answer(url)));
    page = [accepted, ...page];
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Accepted text');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    const sent = await r.findByTestId(/^space-chat-sent-/);
    await waitFor(() => expect(held.length).toBeGreaterThan(0));
    const localId = String(sent.props.testID).replace('space-chat-sent-', '');
    expect(r.getAllByLabelText(/^Dana Reyes, .*\. Accepted text$/)).toHaveLength(1);
    // The receipt is in, the list is not: no phone-only Delete ...
    expect(waysOn(r, localId)).toEqual([]);
    // ... and the outbox keeps the row if anything asks it to drop it (the text is on the server for everyone).
    await act(async () => { spaceOutbox.discard(localId); });
    expect(r.getByTestId(`space-chat-sent-${localId}`)).toBeTruthy();
    expect(mockApi.delete).not.toHaveBeenCalled();
    // The held read answers with the accepted text: the server row takes the phone's place, once, with the real Delete.
    await act(async () => { held.splice(0).forEach((go) => go()); });
    await r.findByTestId('space-chat-row-m9');
    expect(r.queryByTestId(`space-chat-row-${localId}`)).toBeNull();
    expect(r.getAllByLabelText(/^Dana Reyes, .*\. Accepted text$/)).toHaveLength(1);
    await viaHold(r, 'm9', 'delete');
    await waitFor(() => expect(mockApi.delete).toHaveBeenCalledWith('/community/messages/m9'));
    await waitFor(() => expect(r.queryAllByLabelText(/^Dana Reyes, .*\. Accepted text$/)).toHaveLength(0));
  });
});

describe('LO-897 B1 (m#897 round 1, Claude Opus lens): Space info when the chat itself could not load', () => {
  it('B-TEST: the chat read failed while online (500): the sheet does not show "Loading people" rows that never end', async () => {
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    mockApi.get.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/messages')) throw fail(500);
      return answer(url);
    });
    const r = await open();
    expect(await r.findByTestId('space-chat-error')).toBeTruthy(); // the page: could not load, Try again
    await fireEvent.press(r.getByTestId('space-chat-info'));
    expect(r.getByTestId('space-info-sheet')).toBeTruthy();
    // Nothing asks for the people until the chat's own read succeeds, so nothing is loading: no endless loading rows.
    expect(mockApi.get.mock.calls.filter(([u]) => String(u).endsWith('/members'))).toHaveLength(0);
    expect(r.queryByTestId('space-info-people-loading')).toBeNull();
  });
});

describe('FR-897 (m#897 LO-897 B1, C1, C8): Space info when the chat could not load, the keyboard, and the people read failing', () => {
  const memberCalls = () => mockApi.get.mock.calls.filter(([u]) => String(u).endsWith('/members'));
  const chatFails = (err: () => unknown) => {
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    const state = { failing: true };
    mockApi.get.mockImplementation(async (url: string, cfg?: unknown) => {
      if (state.failing && String(url).endsWith('/messages')) throw err();
      return (answer as (u: string, c?: unknown) => Promise<unknown>)(url, cfg);
    });
    return state;
  };

  it('the chat read failed online (500): the could-not-load line in place of the people; Try again reloads the chat, then lists them', async () => {
    const state = chatFails(() => fail(500));
    const r = await open();
    await r.findByTestId('space-chat-error');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    const line = r.getByTestId('space-info-people-failed');
    expect(within(line).getByText('People could not load. Try again in a moment.')).toBeTruthy();
    expect(r.queryByTestId('space-info-people-loading')).toBeNull();
    expect(memberCalls()).toHaveLength(0);
    state.failing = false;
    await fireEvent.press(r.getByTestId('space-info-people-failed-retry'));
    expect(await r.findByTestId('space-info-person-u-2')).toBeTruthy();
    expect(r.queryByTestId('space-info-people-failed')).toBeNull();
    expect(memberCalls()).toHaveLength(1);
  });

  it('the chat read failed for the connection: the connection line, with Try again', async () => {
    chatFails(() => Object.assign(new Error('Network Error'), { isAxiosError: true }));
    const r = await open();
    await r.findByTestId('space-chat-error');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    const line = r.getByTestId('space-info-people-failed');
    expect(within(line).getByText('People could not load. Check your connection, then try again.')).toBeTruthy();
    expect(r.getByTestId('space-info-people-failed-retry')).toBeTruthy();
    expect(memberCalls()).toHaveLength(0);
  });

  it('a saved page at a cold start, and the chat read then fails online: the could-not-load line, not endless loading rows', async () => {
    chatFails(() => fail(500));
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-every'], { pages: [{ messages: page, next_before: null }], pageParams: [null] });
    const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    expect(await r.findByTestId('space-info-people-failed')).toBeTruthy();
    expect(r.queryByTestId('space-info-people-loading')).toBeNull();
    expect(memberCalls()).toHaveLength(0);
  });

  it('C1: opening Space info puts the keyboard away first', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    try {
      const r = await open();
      await r.findByTestId('space-chat-row-m3');
      await fireEvent.press(r.getByTestId('space-chat-info'));
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(r.getByTestId('space-info-sheet')).toBeTruthy();
    } finally {
      dismiss.mockRestore();
    }
  });

  it('C8: the people read refused (403): no one listed, no error', async () => {
    membersAnswer = fail(403);
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    await waitFor(() => expect(memberCalls()).toHaveLength(1));
    await waitFor(() => expect(r.queryByTestId('space-info-people-loading')).toBeNull());
    expect(r.queryByTestId('space-info-people-error')).toBeNull();
    expect(r.queryByTestId('space-info-people')).toBeNull();
  });

  it('C8: the next page fails (Show all, CHAT-LOOK-M): the people so far stay, one could-not-load line with Try again, which adds the next page', async () => {
    const first = [person('me-1', 'Dana'), ...Array.from({ length: 49 }, (_, i) => person(`u-${100 + i}`, `Member ${i}`))];
    const second = [person('u-200', 'Riley')];
    const answer = mockApi.get.getMockImplementation() as (url: string) => Promise<unknown>;
    let nextFails = true;
    mockApi.get.mockImplementation(async (url: string, cfg?: { params?: { cursor?: string } }) => {
      if (!String(url).endsWith('/members')) return answer(url);
      if (cfg?.params?.cursor !== 'u-148') return { data: { members: first, next_cursor: 'u-148' } };
      if (nextFails) throw fail(500);
      return { data: { members: second, next_cursor: null } };
    });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    await fireEvent.press(await r.findByTestId('space-info-more'));
    const line = await r.findByTestId('space-info-more-error');
    expect(within(line).getByText('People could not load. Try again in a moment.')).toBeTruthy();
    expect(r.getByTestId('space-info-person-u-148')).toBeTruthy();
    expect(r.queryByTestId('space-info-more')).toBeNull();
    nextFails = false;
    await fireEvent.press(r.getByTestId('space-info-more-error-retry'));
    expect(await r.findByTestId('space-info-person-u-200')).toBeTruthy();
    expect(r.queryByTestId('space-info-more-error')).toBeNull();
  });
});

describe('SC-M3 (agent 184): press and hold for Reply and Copy, reply mode, a reply and its quote', () => {
  type R = Awaited<ReturnType<typeof open>>;
  const realOS = Platform.OS;
  const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const field = (r: R) => r.getByTestId('space-chat-composer-field');
  const hold = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
  const bg = (r: R, id: string) => StyleSheet.flatten(r.getByTestId(`space-chat-row-${id}`).props.style).backgroundColor;
  /** A sheet row, then the Modal's onDismiss (the jest Modal never calls it): iOS runs the row's action there. */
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
  const quote = (r: R, id: string) => r.getByTestId(`space-chat-quote-${id}`, { includeHiddenElements: true });
  const parent = (id: string, extra: Record<string, unknown> = {}) => ({ id, gone: false, kind: 'text', sender_name: 'Sam Okafor', snippet: `body ${id}`, voice_duration_ms: null, ...extra });
  // Replies as SC-BE1 sends them: parent_message_id is the thread's first message, `parent` its quote for this viewer.
  const threads = () => [
    msg('m8', '2026-10-22T10:40:00.000Z', COACH, { body: 'Nice one', parent_message_id: 'm2', parent: parent('m2', { kind: 'voice', snippet: null, voice_duration_ms: 42000 }) }),
    msg('m7', '2026-10-22T10:30:00.000Z', JO, { body: 'Late to this', parent_message_id: 'm0', parent: parent('m0', { snippet: 'An older post' }) }),
    msg('m6', '2026-10-22T10:20:00.000Z', JO, { body: 'Still keen', parent_message_id: 'mx', parent: { id: 'mx', gone: true } }),
    msg('m4', '2026-10-22T10:10:00.000Z', JO, { body: 'Count me in', parent_message_id: 'm1', parent: parent('m1', { snippet: 'body m1\nsecond line' }) }),
    ...page,
  ];
  let alert: jest.SpyInstance;
  beforeEach(() => {
    (Clipboard.setStringAsync as jest.Mock).mockClear();
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });
  afterEach(() => { setOS(realOS); alert.mockRestore(); });

  it('press and hold a text row: the keyboard goes away, a medium tap, the row lit, a sheet with Reply, Copy and Cancel', async () => {
    const keyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const tap = jest.spyOn(HapticService, 'mediumImpact');
    try {
      const r = await open();
      await r.findByTestId('space-chat-row-m3');
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
      keyboard.mockClear();
      await hold(r, 'm3');
      const sheet = r.getByTestId('space-chat-sheet');
      // CHAT-REACTIONS-M: the two rows in the drawing's words (S2_c04_react).
      expect(within(sheet).getByRole('button', { name: 'Reply in thread' })).toBeTruthy();
      expect(within(sheet).getByRole('button', { name: 'Copy text' })).toBeTruthy();
      expect(within(sheet).getByRole('button', { name: 'Cancel' })).toBeTruthy();
      expect(sheet.props.accessibilityViewIsModal).toBe(true);
      expect(r.getByTestId('space-chat-sheet-scrim', { includeHiddenElements: true }).props.accessibilityLabel).toBe('Close');
      expect(keyboard).toHaveBeenCalledTimes(1);
      expect(tap).toHaveBeenCalledTimes(1);
      expect(bg(r, 'm3')).toBe(voiceShades.leafWash);
      // CHAT-LOOK-M (the owner, 12-27: no dots on a message): Report and Block are here.
      expect(within(sheet).getByRole('button', { name: 'Report this content' })).toBeTruthy();
      expect(within(sheet).getByRole('button', { name: 'Block jo b.' })).toBeTruthy();
      await pick(r, 'cancel');
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
      expect(bg(r, 'm3')).toBeUndefined();
      expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
      expect(r.queryByText(/^Replying to/)).toBeNull();
    } finally {
      keyboard.mockRestore();
      tap.mockRestore();
    }
  });

  it('the scrim closes the sheet too, and a voice note has Reply but no Copy', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m2');
    await hold(r, 'm2');
    expect(r.getByTestId('space-chat-sheet-reply')).toBeTruthy();
    expect(r.queryByTestId('space-chat-sheet-copy')).toBeNull();
    setOS('android');
    await fireEvent.press(r.getByTestId('space-chat-sheet-scrim', { includeHiddenElements: true }));
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
  });

  it('Copy puts the whole text on the clipboard with a success tap; on iOS only once the sheet has gone', async () => {
    const done = jest.spyOn(HapticService, 'success');
    try {
      setOS('ios');
      const r = await open();
      await r.findByTestId('space-chat-row-m3');
      await hold(r, 'm3');
      const dismiss = dismissOf(r);
      await fireEvent.press(r.getByTestId('space-chat-sheet-copy'));
      expect(Clipboard.setStringAsync).not.toHaveBeenCalled(); // the sheet is still sliding away
      await act(async () => { dismiss(); });
      await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('body m3'));
      await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    } finally {
      done.mockRestore();
    }
  });

  it('Reply: reply mode above the field with the cursor in it and no mic; the text goes with parent_message_id', async () => {
    const focus = jest.spyOn(TextInput.prototype, 'focus');
    setOS('android');
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    expect(r.getByTestId('space-chat-mic')).toBeTruthy();
    focus.mockClear();
    await hold(r, 'm3');
    await pick(r, 'reply');
    const strip = r.getByLabelText('Replying to jo b.');
    expect(within(strip).getByText('Replying to jo b.')).toBeTruthy();
    expect(within(strip).getByText('body m3')).toBeTruthy();
    expect(within(strip).getByRole('button', { name: 'Cancel reply' })).toBeTruthy();
    expect(focus).toHaveBeenCalled();
    expect(r.queryByTestId('space-chat-mic')).toBeNull(); // a voice reply is SC-M3 part 2
    await fireEvent.changeText(field(r), 'Count me in');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ body: 'Count me in', parent_message_id: 'm3' });
    expect(r.queryByLabelText('Replying to jo b.')).toBeNull();
    expect(r.getByTestId('space-chat-mic')).toBeTruthy();
    focus.mockRestore();
  });

  it('Cancel reply leaves reply mode: the next text answers nothing', async () => {
    setOS('android');
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await hold(r, 'm1');
    await pick(r, 'reply');
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
    await fireEvent.press(r.getByRole('button', { name: 'Cancel reply' }));
    expect(r.queryByLabelText('Replying to Sam Okafor')).toBeNull();
    await fireEvent.changeText(field(r), 'Plain');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ body: 'Plain' });
  });

  it('a reply the server refuses for its words comes back into the field with its quote', async () => {
    setOS('android');
    const ok = mockApi.post.getMockImplementation()!;
    mockApi.post.mockImplementation(async (url: string, body: { body: string }, ...rest: unknown[]) => {
      if (url.endsWith('/messages') && body.body === 'You absolute clown') {
        throw Object.assign(new Error('HTTP 422'), { isAxiosError: true, response: { status: 422, data: { code: 'community.content.rejected' } } });
      }
      return ok(url, body, ...rest);
    });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await hold(r, 'm3');
    await pick(r, 'reply');
    await fireEvent.changeText(field(r), 'You absolute clown');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(field(r).props.value).toBe('You absolute clown'));
    expect(r.getByLabelText('Replying to jo b.')).toBeTruthy();
    expect(alert).toHaveBeenCalledWith('Please rephrase', expect.any(String));
    await fireEvent.changeText(field(r), 'You absolute star');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(2));
    expect(sends()[1][1]).toEqual({ body: 'You absolute star', parent_message_id: 'm3' });
  });

  it('a reply the server answers 404 (its message gone) is Not sent; the page stays open; the reply kept its quote on the phone', async () => {
    setOS('android');
    mockApi.post.mockImplementation(async (url: string) => {
      if (url.endsWith('/messages')) throw fail(404);
      return { data: { ok: true } };
    });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await hold(r, 'm3');
    await pick(r, 'reply');
    await fireEvent.changeText(field(r), 'Yes');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(await r.findByText('Not sent')).toBeTruthy();
    expect(r.queryByTestId('space-chat-no-access')).toBeNull();
    expect(field(r)).toBeTruthy();
    expect(r.getByLabelText(/^Replying to jo b\.: body m3\. Dana Reyes, Not sent\. Yes$/)).toBeTruthy();
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('"reply":{"id":"m3"'));
  });

  it('the quote: name and first line; loaded, it scrolls to the message and lights it; not loaded, the quote alone; removed, "Message removed", no button', async () => {
    page = threads();
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    try {
      const r = await open();
      await r.findByTestId('space-chat-row-m4');
      const q4 = quote(r, 'm4');
      expect(within(q4).getByText('Sam Okafor', { includeHiddenElements: true })).toBeTruthy();
      expect(within(q4).getByText('body m1', { includeHiddenElements: true })).toBeTruthy();
      expect(within(q4).queryByText(/second line/, { includeHiddenElements: true })).toBeNull();
      expect(within(quote(r, 'm8')).getByText('voice note · 0:42', { includeHiddenElements: true })).toBeTruthy();
      expect(within(quote(r, 'm7')).getByText('An older post', { includeHiddenElements: true })).toBeTruthy();
      expect(within(quote(r, 'm6')).getByText('Message removed', { includeHiddenElements: true })).toBeTruthy();
      expect(within(quote(r, 'm6')).queryByText('Sam Okafor', { includeHiddenElements: true })).toBeNull();
      toIndex.mockClear();
      await fireEvent.press(quote(r, 'm7'));
      await fireEvent.press(quote(r, 'm6'));
      expect(toIndex).not.toHaveBeenCalledWith(expect.objectContaining({ animated: true }));
      await fireEvent.press(quote(r, 'm4'));
      const items = (r.getByTestId('space-chat-list').props.data as Array<{ key: string }>);
      expect(toIndex).toHaveBeenCalledWith({ index: items.findIndex((i) => i.key === 'm1'), viewPosition: 0.5, animated: true });
      expect(bg(r, 'm1')).toBe(voiceShades.leafWash);
      await act(async () => { await new Promise((res) => setTimeout(res, 1600)); });
      expect(bg(r, 'm1')).toBeUndefined();
    } finally {
      toIndex.mockRestore();
    }
  });

  it('Reply on a reply answers its thread\'s first message; a reply whose message is gone has Copy but no Reply', async () => {
    setOS('android');
    page = threads();
    const r = await open();
    await r.findByTestId('space-chat-row-m4');
    await hold(r, 'm6');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    expect(r.getByTestId('space-chat-sheet-copy')).toBeTruthy();
    await pick(r, 'cancel');
    await hold(r, 'm4');
    await pick(r, 'reply');
    const strip = r.getByLabelText('Replying to Sam Okafor');
    expect(within(strip).getByText('body m1')).toBeTruthy();
    await fireEvent.changeText(field(r), 'Me too');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ body: 'Me too', parent_message_id: 'm1' });
  });

  it('screen readers: the quote first in the row\'s one label, then Reply, Copy and Go to message as the row\'s actions', async () => {
    setOS('android');
    page = threads();
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex');
    try {
      const r = await open();
      await r.findByTestId('space-chat-row-m4');
      const who = r.getByLabelText(/^Replying to Sam Okafor: body m1\. jo b\., .+\. Count me in$/);
      expect(who.props.accessibilityActions).toEqual([
        { name: 'reply', label: 'Reply' }, { name: 'copy', label: 'Copy' }, { name: 'quote', label: 'Go to message' },
        { name: 'report', label: 'Report this content' }, { name: 'block', label: 'Block jo b.' },
      ]);
      expect(r.getByLabelText(/^Replying to Sam Okafor: voice note, 0:42\. Sam Okafor, Coach, .+\. Nice one$/)).toBeTruthy();
      expect(r.getByLabelText(/^Replying to: Message removed\. jo b\., .+\. Still keen$/)).toBeTruthy();
      // Not loaded here: no Go to message; gone: no Reply either.
      expect(r.getByLabelText(/^Replying to Sam Okafor: An older post\. /).props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['reply', 'copy', 'report', 'block']);
      expect(r.getByLabelText(/^Replying to: Message removed\. /).props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['copy', 'report', 'block']);
      // Rows that answer nothing keep their label as before.
      expect(r.getByLabelText(/^jo b\., .*\. body m3$/).props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['reply', 'copy', 'report', 'block']);
      toIndex.mockClear();
      await fireEvent(who, 'accessibilityAction', { nativeEvent: { actionName: 'quote' } });
      expect(toIndex).toHaveBeenCalledWith(expect.objectContaining({ animated: true }));
      await fireEvent(who, 'accessibilityAction', { nativeEvent: { actionName: 'copy' } });
      await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Count me in'));
      await fireEvent(who, 'accessibilityAction', { nativeEvent: { actionName: 'reply' } });
      expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    } finally {
      toIndex.mockRestore();
    }
  });

  it('member Announcements: Reply on the coach\'s post gives the field (no mic) until it is sent; a member\'s own top-level row has no Reply', async () => {
    setOS('android');
    mockParams.current = { cohortId: 'c-ann' };
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    expect(r.getByTestId('space-chat-hint')).toBeTruthy();
    await hold(r, 'm3');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    expect(r.getByTestId('space-chat-sheet-copy')).toBeTruthy();
    await pick(r, 'cancel');
    await hold(r, 'm1');
    await pick(r, 'reply');
    expect(r.queryByTestId('space-chat-hint')).toBeNull();
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
    expect(r.queryByTestId('space-chat-mic')).toBeNull();
    await fireEvent.changeText(field(r), 'Thanks coach');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][0]).toBe('/community/cohorts/c-ann/messages');
    expect(sends()[0][1]).toEqual({ body: 'Thanks coach', parent_message_id: 'm1' });
    expect(r.getByTestId('space-chat-hint')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
  });

  it('no press and hold on a row the coach removed or on a row still on the phone', async () => {
    setOS('android');
    page = [msg('m5', '2026-10-22T10:15:00.000Z', JO, { body: null, deleted: true, removed_at: '2026-10-22T10:16:00.000Z', removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam Okafor' } }), ...page];
    mockApi.post.mockImplementation((url: string) => (url.endsWith('/messages') ? new Promise(() => undefined) : Promise.resolve({ data: { ok: true } })));
    const r = await open();
    await r.findByTestId('space-chat-row-m5');
    await hold(r, 'm5');
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    await fireEvent.changeText(field(r), 'On its way');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    const local = await r.findByLabelText(/^Dana Reyes, .*On its way$/);
    expect(local.props.accessibilityActions).toBeUndefined();
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('On its way'));
    const id = (JSON.parse(mockDisk.get('space_outbox_me-1') as string) as Array<{ localId: string }>)[0].localId;
    await hold(r, id);
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
  });

  it('a parent this build cannot read is no quote, never a failed page', async () => {
    page = [msg('m4', '2026-10-22T10:10:00.000Z', JO, { parent_message_id: 'm1', parent: 'odd' }), ...page];
    const r = await open();
    await r.findByTestId('space-chat-row-m4');
    expect(r.queryByTestId('space-chat-quote-m4', { includeHiddenElements: true })).toBeNull();
    expect(r.queryByTestId('space-chat-error')).toBeNull();
  });
});

// LS-909 independent regressions. Normal access and refusal transitions must also retire quoted snapshots.
describe('LS-909 B-TEST quote access and reply recovery', () => {
  const os = Platform.OS;
  type R = Awaited<ReturnType<typeof open>>;
  const field = (r: R) => r.getByTestId('space-chat-composer-field');
  const select = async (r: R, id: string) => {
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
  };
  const q = (id: string, name: string, text: string) => ({
    id, gone: false, kind: 'text', sender_name: name, snippet: text, voice_duration_ms: null,
  });
  const refresh = () => act(async () => {
    await client.invalidateQueries({ queryKey: ['community', 'space-chat'] });
  });
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    (Clipboard.setStringAsync as jest.Mock).mockClear();
  });
  afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }));

  it('LS909-B1a: block removes the blocked root from cached quote and selected composer too', async () => {
    page = [msg('reply1', '2026-10-22T10:10:00.000Z', COACH, {
      body: 'Other member reply', parent_message_id: 'm3', parent: q('m3', JO.name, 'body m3'),
    }), ...page];
    const r = await open();
    await r.findByTestId('space-chat-row-reply1');
    await select(r, 'm3');
    expect(r.getByLabelText(`Replying to ${JO.name}`)).toBeTruthy();
    await viaHold(r, 'm3', 'block');
    // Successful server block is confirmed. Its read already hides all direct rows and quote words.
    page = page.filter((m) => (m as { sender_user_id: string }).sender_user_id !== JO.id)
      .map((m) => (m as { id: string }).id === 'reply1'
        ? { ...(m as object), parent: { id: 'm3', gone: true } } : m);
    await refresh();
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    expect(r.queryByLabelText(`Replying to ${JO.name}`)).toBeNull();
  });

  it('LS909-B1b: successful own delete retires every existing quote immediately', async () => {
    page = [msg('reply1', '2026-10-22T10:10:00.000Z', COACH, {
      body: 'Other member reply', parent_message_id: 'mine', parent: q('mine', ME.name, 'Deleted original'),
    }), msg('mine', '2026-10-22T10:00:00.000Z', ME, { body: 'Deleted original' }), ...page];
    const r = await open();
    await r.findByTestId('space-chat-row-mine');
    await viaHold(r, 'mine', 'delete');
    await waitFor(() => expect(r.queryByTestId('space-chat-row-mine')).toBeNull());
    expect(within(r.getByTestId('space-chat-quote-reply1', { includeHiddenElements: true }))
      .queryByText('Deleted original', { includeHiddenElements: true })).toBeNull();
  });

  it('LS909-B1c: refreshed removed parent retires quote kept in offline outbox and on disk', async () => {
    mockNet.isOnline = false;
    mockNet.reachable = false;
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await select(r, 'm3');
    await fireEvent.changeText(field(r), 'Queued reply');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('Queued reply'));
    page = [msg('reply1', '2026-10-22T10:10:00.000Z', COACH, {
      body: 'Other member reply', parent_message_id: 'm3', parent: { id: 'm3', gone: true },
    }), ...page.filter((m) => (m as { id: string }).id !== 'm3')];
    await refresh();
    await r.findByTestId('space-chat-row-reply1');
    expect(mockDisk.get('space_outbox_me-1')).not.toContain('body m3');
    expect(r.queryByLabelText(/^Replying to jo b\.: body m3\. Dana Reyes, Waiting to send\. Queued reply$/)).toBeNull();
  });

  it('LS909-B2: Announcements 422 puts the rejected reply and parent back in the field', async () => {
    mockParams.current = { cohortId: 'c-ann' };
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockApi.post.mockImplementation(async (url: string) => {
      if (url.endsWith('/messages')) throw Object.assign(new Error('HTTP 422'), {
        isAxiosError: true, response: { status: 422, data: { code: 'community.content.rejected' } },
      });
      return { data: { ok: true } };
    });
    try {
      const r = await open();
      await r.findByTestId('space-chat-row-m1');
      await select(r, 'm1');
      await fireEvent.changeText(field(r), 'Please revise this');
      await fireEvent.press(r.getByTestId('space-chat-composer-send'));
      await waitFor(() => expect(r.getByTestId('space-chat-composer-field').props.value).toBe('Please revise this'));
      expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
      expect(alert).toHaveBeenCalledWith('Please rephrase', expect.any(String));
    } finally { alert.mockRestore(); }
  });

  it('LS909-B3: reply refusal revalidates admission instead of retaining closed-space rows', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await select(r, 'm3');
    mockApi.post.mockImplementation(async (url: string) => {
      if (url.endsWith('/messages')) throw fail(403);
      return { data: { ok: true } };
    });
    mockApi.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/messages')) throw fail(403);
      return { data: readAnswer };
    });
    mockApi.get.mockClear();
    await fireEvent.changeText(field(r), 'A reply');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    // FR-909: the reply is Not sent and the space is read again at once; with that read refused the page closes in the
    // same tick, so the test waits for the read itself rather than the Not sent row on the way.
    await waitFor(() => expect(sends()).toHaveLength(1));
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/community/cohorts/c-every/messages', expect.anything()));
    expect(await r.findByTestId('space-chat-no-access')).toBeTruthy();
  });

  it('LS909-B1d: an open message sheet cannot copy the root after its removal is confirmed', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent(r.getByTestId('space-chat-row-m3'), 'longPress');
    page = page.filter((m) => (m as { id: string }).id !== 'm3');
    await refresh();
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    const copy = r.queryByTestId('space-chat-sheet-copy');
    if (copy) await fireEvent.press(copy);
    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
  });

  it('LS909-B1e: a refused space read retires the open sheet and its Copy action', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await fireEvent(r.getByTestId('space-chat-row-m3'), 'longPress');
    const answer = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, ...rest: unknown[]) => {
      if (url.endsWith('/messages')) throw fail(403);
      return answer(url, ...rest);
    });
    await refresh();
    await r.findByTestId('space-chat-no-access');
    expect(r.queryByTestId('space-chat-sheet-copy')).toBeNull();
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
  });

  it('LS909-B1f: a successful block hides the author in other people\'s cached quotes without waiting for the network', async () => {
    page = [msg('reply1', '2026-10-22T10:10:00.000Z', COACH, {
      body: 'Other member reply', parent_message_id: 'm3', parent: q('m3', JO.name, 'Blocked original'),
    }), ...page];
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    const answer = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation((url: string, ...rest: unknown[]) => url.endsWith('/messages')
      ? new Promise(() => undefined) : answer(url, ...rest));
    await viaHold(r, 'm3', 'block');
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    expect(within(r.getByTestId('space-chat-quote-reply1', { includeHiddenElements: true }))
      .queryByText('Blocked original', { includeHiddenElements: true })).toBeNull();
  });
});

describe('LO-909 B1 (m#909 round 1, Claude Opus lens): reply mode outlives the message it answers', () => {
  type R = Awaited<ReturnType<typeof open>>;
  const realOS = Platform.OS;
  const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const hold = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
  const reply = async (r: R, id: string) => {
    await hold(r, id);
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
  };
  afterEach(() => setOS(realOS));

  it('B-TEST: blocking the person being answered ends reply mode; their words leave the page and nothing is sent to them', async () => {
    setOS('android');
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await reply(r, 'm3');
    expect(r.getByLabelText('Replying to jo b.')).toBeTruthy();
    // Block jo b. from the row's own sheet (SafetyMenu's onBlocked): the rows leave at once.
    await viaHold(r, 'm3', 'block');
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    expect(r.queryByLabelText('Replying to jo b.')).toBeNull();
    expect(r.queryByText('body m3', { includeHiddenElements: true })).toBeNull();
  });

  it('B-TEST: the coach removes the message being answered for everyone; reply mode ends and its words leave the page', async () => {
    setOS('android');
    mockRole = 'owner';
    mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
    mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
    mockApi.delete.mockImplementation(async () => {
      page = page.map((m) => ((m as { id: string }).id === 'm3' ? removed('m3', (m as { created_at: string }).created_at, JO) : m));
      return { data: { ok: true } };
    });
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await reply(r, 'm3');
    expect(r.getByLabelText('Replying to jo b.')).toBeTruthy();
    await viaHold(r, 'm3', 'remove');
    await waitFor(() => expect(r.getByTestId('space-chat-removed-m3')).toBeTruthy());
    expect(r.queryByLabelText('Replying to jo b.')).toBeNull();
    expect(r.queryByText('body m3', { includeHiddenElements: true })).toBeNull();
  });
});

describe('LO-909 B2 (m#909 round 1, Claude Opus lens): a member\'s reply in Announcements refused for its words', () => {
  const realOS = Platform.OS;
  const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  let alert: jest.SpyInstance;
  beforeEach(() => { alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
  afterEach(() => { setOS(realOS); alert.mockRestore(); });

  it('B-TEST: the text comes back into a field with its quote, as the row promises ("Your draft is kept so you can rephrase it")', async () => {
    setOS('android');
    mockParams.current = { cohortId: 'c-ann' };
    const ok = mockApi.post.getMockImplementation()!;
    mockApi.post.mockImplementation(async (url: string, body: { body: string }, ...rest: unknown[]) => {
      if (url.endsWith('/messages') && body.body === 'This kicked my ass') {
        throw Object.assign(new Error('HTTP 422'), { isAxiosError: true, response: { status: 422, data: { code: 'community.content.rejected' } } });
      }
      return ok(url, body, ...rest);
    });
    const r = await open();
    await r.findByTestId('space-chat-row-m1');
    await fireEvent(r.getByTestId('space-chat-row-m1'), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'This kicked my ass');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    // The server refused it ... (FR-909: waits for the refusal itself; the refused row goes back into the field in the
    // same render, as in Everyone, so it is never on screen to wait for.)
    await waitFor(() => expect(sends()).toHaveLength(1));
    // ... and the field the reason points to is back, with the text and its quote.
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Please rephrase', expect.any(String)));
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('This kicked my ass');
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
    expect(r.queryAllByTestId(/^space-chat-rejected-/)).toHaveLength(0);
  });
});

describe('FR-909 (agent 189): words that leave stay gone; a refused reply never switches a newer one', () => {
  type R = Awaited<ReturnType<typeof open>>;
  const realOS = Platform.OS;
  const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const hold = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
  const reply = async (r: R, id: string) => {
    await hold(r, id);
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
  };
  const disk = () => mockDisk.get('space_outbox_me-1') ?? '[]';
  let alert: jest.SpyInstance;
  beforeEach(() => {
    (Clipboard.setStringAsync as jest.Mock).mockClear();
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });
  afterEach(() => { setOS(realOS); alert.mockRestore(); });

  it('on iOS a Copy picked as the coach removes the message copies nothing once the sheet has gone', async () => {
    setOS('ios');
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await hold(r, 'm3');
    let node = r.getByTestId('space-chat-sheet') as unknown as { props: Record<string, unknown>; parent: unknown } | null;
    while (node && typeof node.props.onDismiss !== 'function') node = node.parent as typeof node;
    const dismiss = node?.props.onDismiss as () => void;
    await fireEvent.press(r.getByTestId('space-chat-sheet-copy')); // iOS: runs once the sheet has gone
    page = [removed('m3', '2026-10-22T10:05:00.000Z', JO), ...page.filter((m) => (m as { id: string }).id !== 'm3')];
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    await r.findByTestId('space-chat-removed-m3');
    await act(async () => { dismiss(); });
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
  });

  it('a reply waiting offline keeps no words of a person blocked meanwhile, on screen or on the device', async () => {
    setOS('android');
    mockNet.isOnline = false;
    mockNet.reachable = false;
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    await reply(r, 'm3');
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Queued reply');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(disk()).toContain('body m3'));
    // Block jo b. from the row's own sheet (SafetyMenu's onBlocked).
    await viaHold(r, 'm3', 'block');
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    await waitFor(() => expect(disk()).not.toContain('body m3'));
    expect(disk()).toContain('Queued reply');
    expect(disk()).toContain('"id":"m3"');
    expect(r.queryByText('body m3', { includeHiddenElements: true })).toBeNull();
    expect(r.getByLabelText(/^Replying to: Message removed\. Dana Reyes, Waiting to send\. Queued reply$/)).toBeTruthy();
  });

  it('a block also takes the quote of the person\'s older message not loaded here', async () => {
    setOS('android');
    page = [msg('m5', '2026-10-22T10:20:00.000Z', COACH, {
      body: 'Answering an old one', parent_message_id: 'old', parent: { id: 'old', gone: false, kind: 'text', sender_name: JO.name, snippet: 'Older words', voice_duration_ms: null },
    }), ...page];
    const r = await open();
    await r.findByTestId('space-chat-row-m5');
    expect(within(r.getByTestId('space-chat-quote-m5', { includeHiddenElements: true })).getByText('Older words', { includeHiddenElements: true })).toBeTruthy();
    await viaHold(r, 'm3', 'block');
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    const quote = within(r.getByTestId('space-chat-quote-m5', { includeHiddenElements: true }));
    expect(quote.queryByText('Older words', { includeHiddenElements: true })).toBeNull();
    expect(quote.getByText('Message removed', { includeHiddenElements: true })).toBeTruthy();
  });

  it('in Announcements a reply refused while a newer one is chosen waits for it; the newer one is never switched', async () => {
    setOS('android');
    mockParams.current = { cohortId: 'c-ann' };
    let refuse: () => void = () => undefined;
    mockApi.post.mockImplementation((url: string) => (url.endsWith('/messages')
      ? new Promise((_ok, no) => {
        refuse = () => no(Object.assign(new Error('HTTP 422'), { isAxiosError: true, response: { status: 422, data: { code: 'community.content.rejected' } } }));
      })
      : Promise.resolve({ data: { ok: true } })));
    const r = await open();
    await r.findByTestId('space-chat-row-m1');
    await reply(r, 'm1');
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'This kicked my ass');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(sends()).toHaveLength(1));
    // A newer reply, to the voice note, chosen before the server answers the first.
    await reply(r, 'm2');
    await act(async () => { refuse(); });
    await r.findByTestId(/^space-chat-rejected-/);
    expect(alert).not.toHaveBeenCalled();
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('');
    expect(within(r.getByLabelText('Replying to Sam Okafor')).queryByText('body m1')).toBeNull();
    // Once the newer reply is sent, the refused one comes back into the empty field with its own quote.
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Newer words');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Please rephrase', expect.any(String)));
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('This kicked my ass');
    expect(within(r.getByLabelText('Replying to Sam Okafor')).getByText('body m1')).toBeTruthy();
  });
});

describe('LS-909R2B independent B-TESTS', () => {
  const os = Platform.OS;
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    // These assertions concern message freshness, not unread-position retries.
    // No read cursor prevents an unrelated delayed scroll after the fixture shrinks.
    readAnswer = fail(404);
  });
  afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }));

  it.each(['empty', 'newer-only'])('LS-909R2B B1: a complete online refresh (%s) retires a missing selected parent', async (remaining) => {
    const root = msg('only-root', '2026-10-22T10:05:00.000Z', JO, { body: 'Last parent private words' });
    const newer = msg('newer-root', '2026-10-22T10:06:00.000Z', ME);
    page = remaining === 'empty' ? [root] : [newer, root];
    const r = await open();
    await r.findByTestId('space-chat-row-only-root');
    await fireEvent(r.getByTestId('space-chat-row-only-root'), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    expect(r.getByLabelText(`Replying to ${JO.name}`)).toBeTruthy();
    // Ordinary online poll after the author deletes their message elsewhere.
    // The API fixture's null next_before proves the complete remaining history.
    page = remaining === 'empty' ? [] : [newer];
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat', 'me-1', 'c-every'] }); });
    await waitFor(() => expect(r.queryByTestId('space-chat-row-only-root')).toBeNull());
    await waitFor(() => expect(r.queryByLabelText(`Replying to ${JO.name}`)).toBeNull());
  });

  it('LS-909R2B B1: polling an empty complete page retires a selected last parent and its persisted offline quote', async () => {
    page = [msg('only-root', '2026-10-22T10:05:00.000Z', JO, { body: 'Last parent private words' })];
    const r = await open();
    await r.findByTestId('space-chat-row-only-root');
    await fireEvent(r.getByTestId('space-chat-row-only-root'), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    mockNet.isOnline = false;
    mockNet.reachable = false;
    await r.rerender(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'My retained draft');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).toContain('Last parent private words'));
    // Select it again as a second, unsent reply. Another client deletes the root;
    // the complete poll correctly returns no messages, not a tombstone.
    await fireEvent(r.getByTestId('space-chat-row-only-root'), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    page = [];
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat', 'me-1', 'c-every'] }); });
    await waitFor(() => expect(r.queryByTestId('space-chat-row-only-root')).toBeNull());
    expect(mockDisk.get('space_outbox_me-1')).toContain('My retained draft');
    await waitFor(() => expect(mockDisk.get('space_outbox_me-1')).not.toContain('Last parent private words'));
    expect(r.queryByLabelText(`Replying to ${JO.name}`)).toBeNull();
  });

  it('LS-909R2B B2: the real block menu refreshes active rows before onBlocked; older cached quotes in another space still retire', async () => {
    mockRealSafety = true;
    const oldQuote = { id: 'older-jo-root', kind: 'text', gone: false, sender_name: JO.name, snippet: 'Other space private quote' };
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    // An inactive cached space from an earlier visit. The older parent was not
    // loaded, and the backend quote contract contains no author id.
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-other'], {
      pages: [{ messages: [msg('other-member-reply', '2026-10-22T10:08:00.000Z', ME, { cohort_id: 'c-other', parent_message_id: oldQuote.id, parent: oldQuote })], next_before: 'older-page' }],
      pageParams: [null],
    });
    const ok = mockApi.post.getMockImplementation()!;
    mockApi.post.mockImplementation(async (url: string, ...args: unknown[]) => {
      if (url === '/community/blocks') {
        // SafetyMenu's broad invalidation awaits this active page refresh
        // before invoking the screen's dropAuthor().
        page = page.filter((m) => (m as { sender_user_id: string }).sender_user_id !== JO.id);
        return { data: { blocked_user_id: JO.id, blocked: true } };
      }
      return ok(url, ...args);
    });
    let blockDone: Promise<unknown> | undefined;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const confirm = buttons?.find((b) => b.text === 'Block');
      if (confirm) blockDone = Promise.resolve(confirm.onPress?.());
    });
    try {
      await viaHold(r, 'm3', 'block');
      expect(blockDone).toBeDefined();
      await act(async () => { await blockDone; });
      await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
      const saved = JSON.stringify(client.getQueryData(['community', 'space-chat', 'me-1', 'c-other']));
      expect(saved).not.toContain('Other space private quote');
      expect(saved).not.toContain('jo b.');
    } finally {
      alert.mockRestore();
    }
  });
});

describe('LO-909R2 B1 (m#909 round 2, Claude Opus lens): the oldest loaded message, deleted by its author, keeps its words in a reply', () => {
  type R = Awaited<ReturnType<typeof open>>;
  const realOS = Platform.OS;
  const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const reply = async (r: R, id: string) => {
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
  };
  const disk = () => mockDisk.get('space_outbox_me-1') ?? '[]';
  // The coach deletes their own first message (an author's delete: the next read leaves the row out).
  const coachDeletesM1 = async () => {
    page = page.filter((m) => (m as { id: string }).id !== 'm1');
    await act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
  };
  afterEach(() => setOS(realOS));

  it('B-TEST: the coach deletes the first message of a small space while a member answers it; reply mode ends and its words leave', async () => {
    setOS('android');
    const r = await open();
    await r.findByTestId('space-chat-row-m1');
    await reply(r, 'm1');
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
    await coachDeletesM1();
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m1')).toBeNull());
    expect(r.queryByLabelText('Replying to Sam Okafor')).toBeNull();
    expect(r.queryByText('body m1', { includeHiddenElements: true })).toBeNull();
  });

  it('B-TEST: a reply waiting offline to that first message keeps none of its words, on screen or on the device, once a read leaves it out', async () => {
    setOS('android');
    mockNet.isOnline = false;
    mockNet.reachable = false;
    const r = await open();
    await r.findByTestId('space-chat-row-m1');
    await reply(r, 'm1');
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Queued reply');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    await waitFor(() => expect(disk()).toContain('body m1'));
    await coachDeletesM1();
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m1')).toBeNull());
    await waitFor(() => expect(disk()).not.toContain('body m1'));
    expect(disk()).toContain('Queued reply');
    expect(r.queryByText('body m1', { includeHiddenElements: true })).toBeNull();
  });
});

// FR-909R2 (agent 190): the other paths of F1 (a whole read leaves a message out: it is gone) and F2 (a Block goes by
// the member's id, kept from before SafetyMenu reads the spaces again).
describe('FR-909R2 a whole read and a Block, the other paths', () => {
  type R = Awaited<ReturnType<typeof open>>;
  const os = Platform.OS;
  const disk = () => mockDisk.get('space_outbox_me-1') ?? '[]';
  const select = async (r: R, id: string) => {
    await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
  };
  const q = (id: string, name: string, text: string) => ({ id, gone: false, kind: 'text', sender_name: name, snippet: text, voice_duration_ms: null });
  const waiting = (reply: Record<string, unknown>, cohortId = 'c-every') => ({
    localId: `k-${String(reply.id)}`, key: `k-${String(reply.id)}`, cohortId, body: 'Kept reply', createdAt: '2026-10-22T10:20:00.000Z', state: 'sending', reply,
  });
  const reread = () => act(async () => { await client.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
  // The real SafetyMenu: its Block reads every active space again (without the member) before it tells the screen.
  const block = async (r: R, rowId: string, name: string, who: { id: string }) => {
    const ok = mockApi.post.getMockImplementation()!;
    mockApi.post.mockImplementation(async (url: string, ...args: unknown[]) => {
      if (url !== '/community/blocks') return ok(url, ...args);
      page = page.filter((m) => (m as { sender_user_id: string }).sender_user_id !== who.id);
      return { data: { blocked_user_id: who.id, blocked: true } };
    });
    let done: Promise<unknown> | undefined;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      const confirm = buttons?.find((b) => b.text === 'Block');
      if (confirm) done = Promise.resolve(confirm.onPress?.());
    });
    try {
      expect(waysOn(r, rowId)).toContain(`Block ${name}`);
      await viaHold(r, rowId, 'block');
      expect(done).toBeDefined();
      await act(async () => { await done; });
    } finally {
      alert.mockRestore();
    }
  };
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    readAnswer = fail(404);
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    onlineManager.setOnline(true);
  });

  it('F1: a space whose whole history is one page; its only message leaves; reply mode ends and the open sheet closes', async () => {
    page = [msg('solo', '2026-10-22T10:05:00.000Z', COACH, { body: 'The only words here' })];
    const r = await open();
    await r.findByTestId('space-chat-row-solo');
    await select(r, 'solo');
    expect(r.getByLabelText('Replying to Sam Okafor')).toBeTruthy();
    await fireEvent(r.getByTestId('space-chat-row-solo'), 'longPress');
    expect(r.getByTestId('space-chat-sheet')).toBeTruthy();
    page = [];
    await reread();
    await waitFor(() => expect(r.queryByTestId('space-chat-row-solo')).toBeNull());
    await waitFor(() => expect(r.queryByTestId('space-chat-sheet')).toBeNull());
    expect(r.queryByLabelText('Replying to Sam Okafor')).toBeNull();
    expect(r.queryByText('The only words here', { includeHiddenElements: true })).toBeNull();
  });

  it('F1: a read that failed, or one that has not answered (offline), leaves a waiting reply\'s quote as it is', async () => {
    mockNet.isOnline = false;
    mockNet.reachable = false;
    mockDisk.set('space_outbox_me-1', JSON.stringify([waiting({ id: 'm0', body: 'Kept quote words', authorLabel: 'Sam Okafor', authorId: COACH.id, at: '2026-10-21T08:00:00.000Z' })]));
    onlineManager.setOnline(false);
    client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    // The phone's own copy of the space (a write here, not a read) holds the whole stretch but not m0.
    await act(async () => {
      client.setQueryData(['community', 'space-chat', 'me-1', 'c-every'], { pages: [{ messages: page, next_before: null }], pageParams: [null] });
    });
    await r.findByTestId('space-chat-row-m3');
    await waitFor(() => expect(r.getByText('Kept quote words', { includeHiddenElements: true })).toBeTruthy());
    expect(disk()).toContain('Kept quote words');
    // Back online, the read fails: still unknown.
    const ok = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, ...args: unknown[]) => {
      if (url.endsWith('/messages')) throw fail(500);
      return ok(url, ...args);
    });
    onlineManager.setOnline(true);
    await reread();
    await waitFor(() => expect(mockApi.get.mock.calls.some(([u]) => String(u).endsWith('/messages'))).toBe(true));
    await act(async () => { await new Promise((res) => setTimeout(res, 50)); });
    expect(disk()).toContain('Kept quote words');
    expect(r.getByText('Kept quote words', { includeHiddenElements: true })).toBeTruthy();
    // The read answers the whole space without m0: now it is gone.
    mockApi.get.mockImplementation(ok);
    await reread();
    await waitFor(() => expect(disk()).not.toContain('Kept quote words'));
    expect(disk()).toContain('Kept reply');
    expect(r.queryByText('Kept quote words', { includeHiddenElements: true })).toBeNull();
  });

  it('F1: a reply kept on the device across a restart, to a message the whole read no longer holds, keeps only the id', async () => {
    mockNet.isOnline = false;
    mockNet.reachable = false;
    mockDisk.set('space_outbox_me-1', JSON.stringify([waiting({ id: 'm0', body: 'Restored quote words', authorLabel: 'jo b.', authorId: JO.id, at: '2026-10-21T08:00:00.000Z' })]));
    const r = await open();
    await r.findByTestId('space-chat-row-m1');
    await waitFor(() => expect(disk()).not.toContain('Restored quote words'));
    expect(disk()).toContain('Kept reply');
    expect(r.queryByText('Restored quote words', { includeHiddenElements: true })).toBeNull();
  });

  it('F1: a space with an older page keeps a message older than the loaded stretch unknown', async () => {
    mockNet.isOnline = false;
    mockNet.reachable = false;
    mockDisk.set('space_outbox_me-1', JSON.stringify([waiting({ id: 'm0', body: 'Older quote words', authorLabel: 'jo b.', authorId: JO.id, at: '2026-10-21T08:00:00.000Z' })]));
    const ok = mockApi.get.getMockImplementation()!;
    mockApi.get.mockImplementation(async (url: string, ...args: unknown[]) => (url.endsWith('/messages')
      ? { data: { messages: page, next_before: 'cur-1' } } : ok(url, ...args)));
    const r = await open();
    await r.findByTestId('space-chat-row-m1');
    await reread();
    await act(async () => { await new Promise((res) => setTimeout(res, 50)); });
    expect(disk()).toContain('Older quote words');
  });

  it('F2: a Block takes the quotes of the member, and a waiting reply to them, in a space that is not open, by id', async () => {
    mockNet.isOnline = false;
    mockNet.reachable = false;
    // A reply waiting in another space to m3, the member's message held in this one; that space labels them differently.
    mockDisk.set('space_outbox_me-1', JSON.stringify([waiting({ id: 'm3', body: 'Waiting quote elsewhere', authorLabel: 'Jo Bee' }, 'c-other')]));
    mockRealSafety = true;
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-other'], {
      pages: [{ messages: [
        msg('reply-other', '2026-10-22T10:09:00.000Z', ME, { cohort_id: 'c-other', parent_message_id: 'm3', parent: q('m3', 'Jo Bee', 'Quoted elsewhere') }),
      ], next_before: 'older-page' }],
      pageParams: [null],
    });
    await waitFor(() => expect(disk()).toContain('Waiting quote elsewhere'));
    await block(r, 'm3', JO.name, JO);
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    const saved = JSON.stringify(client.getQueryData(['community', 'space-chat', 'me-1', 'c-other']));
    expect(saved).not.toContain('Quoted elsewhere');
    expect(saved).not.toContain('Jo Bee');
    expect(saved).toContain('reply-other');
    await waitFor(() => expect(disk()).not.toContain('Waiting quote elsewhere'));
    expect(disk()).toContain('Kept reply');
  });

  it('F2: two members with the same name; a Block of one leaves the other\'s rows, quotes and a waiting reply to them', async () => {
    const TWIN = { id: 'u-3', name: JO.name };
    page = [
      msg('reply-twin', '2026-10-22T10:12:00.000Z', ME, { parent_message_id: 'm4', parent: q('m4', TWIN.name, 'Twin quoted words') }),
      msg('m4', '2026-10-22T10:10:00.000Z', TWIN, { body: 'Twin own words' }),
      ...page,
    ];
    mockNet.isOnline = false;
    mockNet.reachable = false;
    mockDisk.set('space_outbox_me-1', JSON.stringify([waiting({ id: 'm4', body: 'Twin waiting quote', authorLabel: TWIN.name })]));
    mockRealSafety = true;
    const r = await open();
    await r.findByTestId('space-chat-row-m4');
    // The blocked member also wrote in another space this phone holds, under the same label.
    client.setQueryData(['community', 'space-chat', 'me-1', 'c-other'], {
      pages: [{ messages: [msg('jo-other', '2026-10-22T10:08:00.000Z', JO, { cohort_id: 'c-other', body: 'Jo words elsewhere' })], next_before: null }],
      pageParams: [null],
    });
    await waitFor(() => expect(disk()).toContain('Twin waiting quote'));
    await block(r, 'm3', JO.name, JO);
    await waitFor(() => expect(r.queryByTestId('space-chat-row-m3')).toBeNull());
    expect(r.getByTestId('space-chat-row-m4')).toBeTruthy();
    expect(r.getByText('Twin quoted words', { includeHiddenElements: true })).toBeTruthy();
    expect(JSON.stringify(client.getQueryData(['community', 'space-chat', 'me-1', 'c-every']))).toContain('Twin quoted words');
    expect(disk()).toContain('Twin waiting quote');
    expect(JSON.stringify(client.getQueryData(['community', 'space-chat', 'me-1', 'c-other']))).not.toContain('Jo words elsewhere');
  });
});

describe('SPLIT-938 part 4 (LS-938R2 B2, B5): the chat draws photos and a sending note\'s upload', () => {
  it('a photo row draws with its caption; an unsigned photo keeps its frame; before the fix neither row drew', async () => {
    page = [
      msg('p2', '2026-10-22T10:20:00.000Z', COACH, { kind: 'image', body: null, image: { url: null, width: 800, height: 600, expires_at: '2026-10-22T11:00:00.000Z' } }),
      msg('p1', '2026-10-22T10:15:00.000Z', JO, { kind: 'image', body: 'Morning walk', image: { url: 'https://signed.example/p1.jpg', width: 1200, height: 900, expires_at: '2026-10-22T11:00:00.000Z' } }),
      ...page,
    ];
    const r = await open();
    await r.findByTestId('space-chat-row-p1');
    expect(r.getByTestId('space-chat-photo-image-p1', { includeHiddenElements: true }).props.source).toEqual({ uri: 'https://signed.example/p1.jpg' });
    expect(r.getByText('Morning walk', { includeHiddenElements: true })).toBeTruthy();
    expect(r.getByTestId('space-chat-photo-p2', { includeHiddenElements: true })).toBeTruthy();
    expect(r.queryByTestId('space-chat-photo-image-p2', { includeHiddenElements: true })).toBeNull();
    expect(r.getByLabelText(/^jo b\., .*\. Photo\. Morning walk$/)).toBeTruthy();
    expect(r.queryByTestId('space-chat-photo-m3', { includeHiddenElements: true })).toBeNull();
  });

  it('a voice note on its way draws its upload bar at the outbox\'s progress', async () => {
    mockVoice.items = [{ id: 'vo-1', authorId: 'me-1', workspaceId: 'ws', peaks: [0.4], status: 'sending', progress: 0.3, input: { uri: 'file:///vo-1.m4a', durationMs: 8000, cohortId: 'c-every' } }];
    const r = await open();
    await r.findByTestId('space-chat-row-vo-1');
    expect(r.getByTestId('space-chat-voice-progress-vo-1').props.accessibilityValue).toEqual({ min: 0, max: 100, now: 30 });
  });
});

// SPACE-STATES-M (owner #203-E54: "closed and empty chat spaces - style 2" = 203-D27 op 2, the Slot band; GOAL ctx#538
// planning/SPACE-STATES-MOCK/frames/s2_*). One table per state class: every way a space reads as closed, every empty viewer.
describe('SPACE-STATES-M: style 2, the Slot band', () => {
  const asCoach = () => {
    mockRole = 'owner';
    mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
    mockStack.routes = ['CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
  };
  const refuse = (status: number) => mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/community/voice-consent') return { data: { seen: true, seen_at: '2026-10-20T10:00:00.000Z' } };
    throw fail(status);
  });

  it.each([
    ['a member, 404 (S1)', 404, false],
    ['a member, 403 (S1)', 403, false],
    ['the coach, 404 (S1)', 404, true],
  ])('closed, %s: the Studio closed bar where the composer was, Back to spaces under it, the hidden note, no reason', async (_n, status, coach) => {
    if (coach) asCoach();
    refuse(status);
    const announce = jest.spyOn(require('react-native').AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const r = await open();
    const bar = await r.findByTestId('space-chat-no-access');
    expect(bar.props.accessibilityLabel).toBe('This conversation is closed');
    expect(within(bar).getByText('This conversation is closed')).toBeTruthy();
    // m#962's studio bar: 15 pt charcoal words.
    const words = StyleSheet.flatten(within(bar).getByText('This conversation is closed').props.style) as { fontSize?: number; color?: string };
    expect(words.fontSize).toBe(15);
    expect(within(r.getByTestId('space-chat-closed-note')).getByText('Messages in this space are hidden.')).toBeTruthy();
    expect(r.getByTestId('space-chat-back').props.accessibilityLabel).toBe('Back to spaces');
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.queryByTestId('space-chat-list')).toBeNull();
    expect(r.queryByTestId('space-chat-start')).toBeNull();
    expect(r.queryByText(/banned|removed|package/i)).toBeNull();
    expect(announce).toHaveBeenCalledWith('This conversation is closed');
    if (coach) {
      await fireEvent.press(r.getByTestId('space-chat-back'));
      expect(mockDispatch).toHaveBeenCalledWith(StackActions.popTo('CoachCommunityHome'));
    }
    announce.mockRestore();
  });

  it('closed while open (S2b): a refused send takes the composer and the keyboard away, the name stays', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    mockApi.post.mockImplementation(async (url: string) => { if (url.endsWith('/read')) return { data: { ok: true } }; throw fail(403); });
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'I can bring water');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(await r.findByTestId('space-chat-no-access')).toBeTruthy();
    expect(r.getByTestId('space-chat-back')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.getByText('Everyone')).toBeTruthy();
    expect(dismiss).toHaveBeenCalled();
    dismiss.mockRestore();
  });

  it.each([
    ['a member who can post (S3)', 'c-every', false, 'This is the start of Everyone.', true, false],
    ['a member of Announcements (S4)', 'c-ann', false, 'This is the start of Announcements.', false, false],
    ['the coach (S5)', 'c-every', true, 'This is the start of Everyone.', true, true],
  ])('empty, %s: the start row with purpose and count; composer, band or suggestion as drawn', async (_n, cohortId, coach, line, composer, chip) => {
    if (coach) asCoach();
    mockParams.current = { cohortId };
    mockPurpose = 'Early sessions, check-ins and form questions.';
    page = [];
    const r = await open();
    const start = await r.findByTestId('space-chat-start');
    expect(within(start).getByText(line)).toBeTruthy();
    if (cohortId === 'c-every') expect(within(start).getByText('Early sessions, check-ins and form questions.')).toBeTruthy();
    expect(within(start).getByText(cohortId === 'c-ann' ? '24 members' : '1,000 members')).toBeTruthy();
    expect(!!r.queryByTestId('space-chat-composer-field')).toBe(composer);
    expect(!!r.queryByTestId('space-chat-suggestion')).toBe(chip);
    if (!composer) {
      const band = r.getByTestId('space-chat-hint');
      expect(within(band).getByText('Only your coach posts here.')).toBeTruthy();
      // CHAT-LOOK-M (the owner's goal pictures, 12-27, over MERGEUP-945's cream card): sage under a 1 pt sage line.
      expect(StyleSheet.flatten(band.props.style)).toMatchObject({ backgroundColor: fp.sage, borderTopWidth: 1, borderTopColor: fp.sageLine });
    }
  });

  it("the coach's suggestion fills the box and never sends; it goes once the box has words", async () => {
    asCoach();
    page = [];
    const r = await open();
    await fireEvent.press(await r.findByTestId('space-chat-suggestion'));
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('Welcome to Everyone.');
    expect(sends()).toHaveLength(0);
    expect(r.queryByTestId('space-chat-suggestion')).toBeNull();
  });

  it('a space with messages has no start row and no suggestion', async () => {
    asCoach();
    const r = await open();
    await r.findByTestId('space-chat-row-m3');
    expect(r.queryByTestId('space-chat-start')).toBeNull();
    expect(r.queryByTestId('space-chat-suggestion')).toBeNull();
  });
});

// COACH-CHAT-BACK-HOME-M (V1_PRS_LEFT 203-D62): in the coach's space chat, Back to spaces and the space list button land
// on his Community Home, the first page of the coach Community stack since m#1022: never the old K2 cohort list, never a
// second Home on top. The tap the page makes is played on the installed StackRouter, so each row proves where he lands.
describe('COACH-CHAT-BACK-HOME-M: the coach\'s Back to spaces and space list land on his Community Home', () => {
  type Stack = Parameters<ReturnType<typeof StackRouter>['getStateForAction']>[0];
  // The coach Community stack's pages (CoachCommunityNavigator.tsx), its Home first: this suite's fixture with the Home.
  const COACH_PAGES = ['CoachCommunityHome', 'CoachCommunityNewSpace', 'CoachCommunityInbox', 'CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'];
  // The one tap since the mocks were cleared, played from the chat on top of `pages`: the pages after it, up to the one
  // in front; a page the tap added (not one already in the stack) reads "<name> (new)".
  const landing = (pages: string[]) => {
    const router = StackRouter({ initialRouteName: pages[0] });
    const options = { routeNames: COACH_PAGES, routeParamList: {}, routeGetIdList: {} };
    const state = pages.slice(1).reduce(
      (s, name) => router.getStateForAction(s, StackActions.push(name), options) as Stack,
      router.getInitialState(options) as Stack,
    );
    const taps = [
      ...mockNavigate.mock.calls.map(([name, params, opts]) => CommonActions.navigate(name, params, opts)),
      ...mockDispatch.mock.calls.map(([action]) => action),
    ];
    expect(taps).toHaveLength(1);
    const chat = state.routes[state.index];
    expect(chat.name).toBe('CommunitySpaceChat');
    const next = router.getStateForAction(state, { source: chat.key, ...taps[0] }, options) as Stack | null;
    return next && next.routes.slice(0, next.index + 1).map((r) => (state.routes.some((o) => o.key === r.key) ? r.name : `${r.name} (new)`));
  };
  const BUTTONS: Array<[string, string]> = [
    ['Back to spaces (a closed space)', 'space-chat-back'],
    ['the space list button (Open space list)', 'space-chat-spaces'],
  ];
  const STACKS: Array<[string, string[], string[]]> = [
    ['opened from his Home', ['CoachCommunityHome', 'CommunitySpaceChat'], ['CoachCommunityHome']],
    ['through the K2 list and a space page', ['CoachCommunityHome', 'CoachCommunityCohorts', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'], ['CoachCommunityHome']],
    ['from his inbox', ['CoachCommunityHome', 'CoachCommunityInbox', 'CommunitySpaceChat'], ['CoachCommunityHome']],
    ['a push tap: the chat alone, no Home in the stack', ['CommunitySpaceChat'], ['CoachCommunityHome (new)']],
  ];
  const ROWS = BUTTONS.flatMap(([button, testID]) => STACKS.map(([how, pages, lands]) => [button, how, testID, pages, lands] as [string, string, string, string[], string[]]));

  it.each(ROWS)('%s, chat %s: the tap lands on his Community Home (the one in the stack, or a new one in the chat\'s place)', async (_button, _how, testID, pages, lands) => {
    mockRole = 'owner';
    mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
    mockStack.routes = [...COACH_PAGES];
    if (testID === 'space-chat-back') {
      mockApi.get.mockImplementation(async (url: string) => {
        if (url === '/community/voice-consent') return { data: { seen: true, seen_at: '2026-10-20T10:00:00.000Z' } };
        throw fail(404);
      });
    }
    const r = await open();
    await r.findByTestId(testID === 'space-chat-back' ? 'space-chat-no-access' : 'space-chat-row-m3');
    mockNavigate.mockClear();
    mockDispatch.mockClear();
    await fireEvent.press(r.getByTestId(testID));
    expect(landing(pages)).toEqual(lands);
  });

  // MERGEUP-CCBH-1 (OPERATOR RULING, Dupont #203-E129/E131): the third coach call of the class, Leave space (m#1033), lands
  // where the two buttons do once the server has answered; a member's Leave still goes to her Community tab. The bell
  // offers Leave space only on a row whose my_role is a member's (canLeave, leaveMute.ts) and the server sends a coach's
  // rows as coach or owner (and answers 409 community.space.cannot_leave to the space's coach), so today no coach is
  // offered it (leaveMuteSpace.test.tsx L2). These rows give the coach's stack a member's row: the one state in which
  // the coach branch of the call runs.
  describe('Leave space', () => {
    const LEFT_AT = '2026-12-04T19:30:00.000Z';
    let alert: jest.SpyInstance;
    beforeEach(() => {
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockChatSpace = true;
      mockParams.current = { cohortId: 'c-chat' };
      mockApi.post.mockImplementation(async (url: string) => {
        if (url.endsWith('/leave')) return { data: { cohort_id: 'c-chat', left_at: LEFT_AT } };
        if (url.endsWith('/join')) return { data: { cohort_id: 'c-chat', left_at: null } };
        return { data: { ok: true } };
      });
    });
    afterEach(() => {
      alert.mockRestore();
      mockChatSpace = false;
    });
    // The bell's Leave space, then the confirm's Leave space; done once the server's answer has moved the page.
    const leave = async (r: Awaited<ReturnType<typeof open>>) => {
      await fireEvent.press(await r.findByTestId('space-chat-bell'));
      const menu = within(await r.findByTestId('space-bell-menu'));
      mockNavigate.mockClear();
      mockDispatch.mockClear();
      await fireEvent.press(menu.getByLabelText('Leave space'));
      await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
      const buttons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
      await act(async () => { buttons.find((b) => b.text === 'Leave space')?.onPress?.(); });
      await waitFor(() => expect(mockNavigate.mock.calls.length + mockDispatch.mock.calls.length).toBe(1));
      expect(mockApi.post.mock.calls.filter(([u]) => u === '/community/cohorts/c-chat/leave')).toHaveLength(1);
    };

    it.each(STACKS)('the coach\'s stack, chat %s: he lands on his Community Home (no second Home), and Home\'s "You left" toast with Undo is handed over as before', async (_how, pages, lands) => {
      mockRole = 'client';
      mockUser = { id: 'coach-1', name: 'Sam Okafor', coach_id: '' };
      mockStack.routes = [...COACH_PAGES];
      const r = await open();
      await leave(r);
      expect(landing(pages)).toEqual(lands);
      // The toast the client's Home hosts (SpaceLeftToastHost) is set before the tap: popTo keeps it and its Undo.
      const { SpaceLeftToastHost } = require('../../../components/community/space-chat/SpaceToast');
      const home = await render(<QueryClientProvider client={client}><SpaceLeftToastHost /></QueryClientProvider>);
      const toast = await home.findByTestId('space-left-toast');
      expect(within(toast).getByText('You left Morning crew.')).toBeTruthy();
      await fireEvent.press(within(toast).getByText('Undo'));
      await waitFor(() => expect(mockApi.post.mock.calls.filter(([u]) => u === '/community/cohorts/c-chat/join')).toHaveLength(1));
      await waitFor(() => expect(home.queryByTestId('space-left-toast')).toBeNull());
    });

    it('a member in her Community tab: she still goes to CommunityTab (the client branch, unchanged)', async () => {
      const r = await open();
      await leave(r);
      expect(mockNavigate).toHaveBeenCalledWith('CommunityTab');
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });
});
