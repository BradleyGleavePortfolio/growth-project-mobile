/**
 * BLOCK-SPACE-M (owner decision ALM-D106 op 1, #ALM-E132): in a space chat a member can block the space's coach when that
 * coach is not their own (a former coach, or the coach of a public space they joined). Their own coach is never offered,
 * nor is any coach while the phone does not know who their own coach is. The server's rule is the same (POST
 * /community/blocks, community.block.workspace_coach): it refuses a current client, and anyone who is not a client.
 * The real screen, rows, hold sheet, SafetyMenu and Community safety page, over the stand-ins of
 * reportAnyM.space.test.tsx (the wire, the device store, the space list, the voice outbox and the player). Names made up.
 */
import React from 'react';
import { Alert, Platform, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../utils/authEvents';

const mockDisk = new Map<string, string>();
jest.mock('../storage/mmkv', () => {
  const store = {
    getString: () => undefined,
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  };
  return { cacheStorage: store, prefsStorage: store };
});
jest.mock('../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  const on: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(actual.featureFlags)) on[k] = typeof v === 'boolean' ? true : v;
  return { ...actual, featureFlags: on };
});
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext(undefined),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: ['CommunityTab', 'CommunitySpaceChat', 'CommunitySafety'] }) }),
  useRoute: () => ({ params: { cohortId: 'c-open' } }),
  useIsFocused: () => true,
}));
jest.mock('../components/community/SpaceDrawer', () => {
  const { Text } = jest.requireActual('react-native');
  return { SpaceListButton: ({ label, testID = 'space-list-open' }: { label?: string; testID?: string }) => <Text testID={testID}>{label ?? 'list'}</Text> };
});
type Viewer = { id: string; name: string; role?: string; coach_id?: string | null };
let mockUser: Viewer = { id: 'me-1', name: 'Dana Reyes', role: 'student', coach_id: 'coach-1' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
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
jest.mock('../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../hooks/useNetworkStatus').isEffectivelyOnline,
}));
let mockRole = 'client';
jest.mock('../hooks/useCommunity', () => ({
  useCommunityCohorts: () => ({ data: { feature_flag_state: 'on', cohorts: [
    { id: 'c-open', workspace_id: 'ws-kim', name: 'Open room', is_default: false, kind: 'chat', member_count: 12, my_role: mockRole },
  ] }, isLoading: false, isError: false, refetch: jest.fn() }),
  useCommunityMe: () => ({ dataUpdatedAt: 0 }),
  communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
jest.mock('../components/community/VoiceNotePlayer', () => {
  const { Text, View } = jest.requireActual('react-native');
  return (p: { testID: string; durationMs: number; trailing?: import('react').ReactNode; footer?: import('react').ReactNode }) => (
    <View><Text testID={p.testID}>{`player ${p.durationMs}`}</Text>{p.trailing}{p.footer}</View>
  );
});
jest.mock('../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(async () => ({ url: 'https://x/v.m4a' })), remove: jest.fn(async () => ({ deleted: true })) } }));
const mockVoice = { items: [] as unknown[], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() };
jest.mock('../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => mockVoice }));
jest.mock('../components/community/VoiceRecordSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../services/api', () => ({ __esModule: true, default: mockApi }));

/* eslint-disable @typescript-eslint/no-var-requires */
const Screen = require('../screens/community/CommunitySpaceChatScreen').default;
const Safety = require('../screens/community/CommunitySafetyScreen').default;
const Row = require('../components/community/space-chat/SpaceChatRow').default;
const { canBlockInSpace } = require('../components/community/space-chat/spaceBlock');
const { resetReportedVoiceNotes } = require('../components/community/VoiceReportedFold');
/* eslint-enable @typescript-eslint/no-var-requires */

type Who = { id: string; name: string; is_coach?: boolean };
/** The space's coach: the server's is_coach (the community's own coach) on every row the space shows. */
const KIM: Who = { id: 'coach-2', name: 'Kim Lee', is_coach: true };
/** The viewer's own coach, writing here as a member (is_coach is only ever the space's coach). */
const SAM: Who = { id: 'coach-1', name: 'Sam Okafor' };
const JO: Who = { id: 'u-2', name: 'jo b.' };
const ME: Who = { id: 'me-1', name: 'Dana Reyes' };
type Msg = { id: string; sender_user_id: string } & Record<string, unknown>;
const msg = (id: string, at: string, who: Who, extra: Record<string, unknown> = {}): Msg => ({
  id, cohort_id: 'c-open', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach }, ...extra,
});
const BLOCKS = '/community/blocks';
const REPORTS = '/community/moderation/reports';
/** What the server holds: every message of the space, and who the viewer blocked. Its read leaves blocked authors out. */
let sent: Msg[] = [];
let blocked: string[] = [];
let refuse: { status: number; data: unknown } | null = null;
const visible = () => sent.filter((m) => !blocked.includes(m.sender_user_id));

beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  resetReportedVoiceNotes();
  mockRole = 'client';
  mockUser = { id: 'me-1', name: 'Dana Reyes', role: 'student', coach_id: 'coach-1' };
  blocked = [];
  refuse = null;
  sent = [
    msg('mine', '2026-10-22T10:30:00.000Z', ME, { body: 'See you all Saturday' }),
    msg('jo-reply', '2026-10-22T10:20:00.000Z', JO, {
      parent_message_id: 'kim-text', parent: { id: 'kim-text', gone: false, kind: 'text', sender_name: 'Kim Lee', snippet: 'body kim-text', voice_duration_ms: null },
    }),
    msg('jo-text', '2026-10-22T10:10:00.000Z', JO),
    msg('sam-text', '2026-10-22T10:00:00.000Z', SAM),
    msg('kim-voice', '2026-10-22T09:30:00.000Z', KIM, { kind: 'voice', body: null, voice_note: { id: 'v1', duration_ms: 42000, waveform_peaks: null, heard_at: null } }),
    msg('kim-text', '2026-10-22T08:00:00.000Z', KIM),
  ];
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url === BLOCKS) return { data: { blocks: blocked.map((id) => ({ user_id: id, name: id === KIM.id ? 'Kim' : 'jo', blocked_at: '2026-10-22T11:00:00.000Z' })) } };
    if (url === '/community/safety/notices') return { data: { notices: [], unread_count: 0 } };
    if (url === '/community/safety') return { data: { contact_email: 'help@example.com', report_reasons: [], guidelines: [], response_commitment: '' } };
    if (url.endsWith('/read')) return { data: { last_read_at: '2026-10-22T11:00:00.000Z', last_read_message_id: 'mine' } };
    if (url.endsWith('/members')) return { data: { members: [], next_cursor: null } };
    if (url === '/community/voice-consent') return { data: { seen: true, seen_at: '2026-10-20T10:00:00.000Z' } };
    return { data: { messages: visible(), next_before: null } };
  });
  mockApi.post.mockReset().mockImplementation(async (url: string, body: { user_id: string }) => {
    if (url !== BLOCKS) return url.endsWith('/read') ? { data: { ok: true } } : { data: {} };
    if (refuse) throw Object.assign(new Error(`HTTP ${refuse.status}`), { isAxiosError: true, response: refuse });
    blocked = [...blocked, body.user_id];
    return { data: { blocked_user_id: body.user_id, blocked: true } };
  });
  mockApi.delete.mockReset().mockImplementation(async (url: string) => {
    const id = url.slice(`${BLOCKS}/`.length);
    blocked = blocked.filter((b) => b !== id);
    return { data: { blocked_user_id: id, blocked: false } };
  });
});

let client: QueryClient;
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { gcTime: 0 } } });
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await r.findByTestId('space-chat-row-kim-text');
  return r;
};
afterEach(() => client?.clear());
type R = Awaited<ReturnType<typeof open>>;
const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const dismissOf = (r: R, testID: string) => {
  let node = r.getByTestId(testID) as unknown as { props: Record<string, unknown>; parent: unknown } | null;
  while (node && typeof node.props.onDismiss !== 'function') node = node.parent as typeof node;
  if (!node) throw new Error('no Modal onDismiss');
  return node.props.onDismiss as () => void;
};
// CHAT-LOOK-M (the owner, 12-27: no dots on a message): the hold sheet, and a screen reader's actions on the row itself.
type Door = 'screen reader' | 'hold';
const actionsOn = (r: R, id: string) => within(r.getByTestId(`space-chat-row-${id}`)).getAllByLabelText(/./)
  .find((n) => n.props.accessibilityActions) as unknown as { props: { accessibilityActions: Array<{ name: string; label: string }> } };
/** The words on a row's Block by one door (a screen reader's action on it, or a press and hold), or null where there is none; Report must be there. */
const blockWords = async (r: R, id: string, door: Door): Promise<string | null> => {
  if (door === 'screen reader') {
    const { accessibilityActions } = actionsOn(r, id).props;
    expect(accessibilityActions).toContainEqual({ name: 'report', label: 'Report this content' });
    return accessibilityActions.find((a) => a.name === 'block')?.label ?? null;
  }
  const at = 'space-chat-sheet';
  await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
  const sheet = within(r.getByTestId(at));
  expect(sheet.getByLabelText('Report this content')).toBeTruthy();
  const row = sheet.queryByTestId(`${at}-block`);
  const words = row ? (row.props.accessibilityLabel as string) : null;
  if (words) expect(sheet.getByText(words)).toBeTruthy();
  await fireEvent.press(sheet.getByTestId(`${at}-cancel`));
  return words;
};
/** What Jo's reply quotes (screen readers hear it in the row's label, so the chip is hidden from them). */
const quoteWords = (r: R) => {
  const hidden = { includeHiddenElements: true };
  return within(r.getByTestId('space-chat-quote-jo-reply', hidden)).getAllByText(/./, hidden).map((t) => t.props.children as string);
};
const blocksSent = () => mockApi.post.mock.calls.filter(([u]) => u === BLOCKS).map(([, body]) => body);

let alert: jest.SpyInstance;
let buttons: AlertButton[] | undefined;
beforeEach(() => {
  setOS('android');
  buttons = undefined;
  alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, b) => { buttons = b as AlertButton[] | undefined; });
});
afterEach(() => { setOS(realOS); alert.mockRestore(); });
const answer = async (word: string) => {
  const b = buttons?.find((x) => x.text === word);
  if (!b) throw new Error(`no ${word} on the alert`);
  await act(async () => { await b.onPress?.(); });
};
/** Block on a row, up to its question, by one door. */
const askBlock = async (r: R, id: string, door: Door) => {
  if (door === 'screen reader') {
    await fireEvent(actionsOn(r, id) as never, 'accessibilityAction', { nativeEvent: { actionName: 'block' } });
    return;
  }
  await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress');
  await fireEvent.press(r.getByTestId('space-chat-sheet-block'));
};

const DOORS: readonly Door[] = ['screen reader', 'hold'];
const each = <T extends readonly unknown[]>(rows: readonly T[]) => rows.flatMap((x) => DOORS.map((d) => [d, ...x] as const));

describe('BS1: Block on the space\'s coach, for a member whose own coach is someone else', () => {
  it.each(each([
    ['a client of another coach (their former coach\'s space, or a public one)', { coach_id: 'coach-1' }],
    ['a member with no coach (the server said none)', { coach_id: null }],
  ] as const))('BS1 by the %s: %s reads Block Kim Lee on the text and the voice note', async (door, _who, account) => {
    mockUser = { id: 'me-1', name: 'Dana Reyes', role: 'student', ...account };
    const r = await open();
    expect(await blockWords(r, 'kim-text', door)).toBe('Block Kim Lee');
    expect(await blockWords(r, 'kim-voice', door)).toBe('Block Kim Lee');
  });
});

describe('BS2: never on the member\'s own coach, nor on a coach while their own is not known', () => {
  it.each(each([
    ['their own coach\'s space', { role: 'student', coach_id: 'coach-2' }],
    ['the phone was not told their coach', { role: 'student' }],
    ['the phone holds an empty coach', { role: 'student', coach_id: '' }],
    ['the phone was not told their role', { coach_id: 'coach-1' }],
  ] as const))('BS2 by the %s: %s: Report and no Block on the space\'s coach', async (door, _why, account) => {
    mockUser = { id: 'me-1', name: 'Dana Reyes', ...account };
    const r = await open();
    expect(await blockWords(r, 'kim-text', door)).toBeNull();
    expect(await blockWords(r, 'kim-voice', door)).toBeNull();
  });

  it.each(DOORS)('BS2 by the %s: their own coach writing in another coach\'s space: Report and no Block', async (door) => {
    const r = await open();
    expect(await blockWords(r, 'sam-text', door)).toBeNull();
  });

  it.each(DOORS)('BS2 by the %s: the row changes with the account: their coach becomes the space\'s coach and Block goes', async (door) => {
    mockUser = { id: 'me-1', name: 'Dana Reyes', role: 'student', coach_id: null };
    const r = await open();
    expect(await blockWords(r, 'kim-text', door)).toBe('Block Kim Lee');
    mockUser = { ...mockUser, coach_id: 'coach-2' };
    await r.rerender(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    expect(await blockWords(r, 'kim-text', door)).toBeNull();
  });
});

it('BS2: the rule alone: never on the viewer\'s own message, nor on one with no author', () => {
  expect(canBlockInSpace(mockUser, msg('a', '2026-10-22T08:00:00.000Z', ME))).toBe(false);
  expect(canBlockInSpace(mockUser, msg('b', '2026-10-22T08:00:00.000Z', { id: '', name: '' }))).toBe(false);
});

// CHAT-LOOK-M: a row draws no menu of its own any more; it offers what its screen hands it, and nothing else.
describe('BS2: a row drawn without the rule', () => {
  it.each([[true, false], [false, false], [false, true]] as const)('BS2: coach %s, a Block handed to it %s: the row offers exactly that', async (isCoach, given) => {
    client = new QueryClient();
    const onBlock = jest.fn();
    const r = await render(
      <QueryClientProvider client={client}>
        <Row id="x" name="Kim Lee" isCoach={isCoach} createdAt="2026-10-22T08:00:00.000Z" body="Hello" authorId="coach-2" viewerUserId="me-1" offline={false} onReport={jest.fn()} onBlock={given ? onBlock : undefined} />
      </QueryClientProvider>,
    );
    expect(await blockWords(r, 'x', 'screen reader')).toBe(given ? 'Block Kim Lee' : null);
  });
});

describe('BS3 (unchanged): another member, and a viewer who is not a client', () => {
  it.each(each([
    ['a client', { role: 'student', coach_id: 'coach-1' }, 'client'],
    ['a client whose coach is not known', { role: 'student' }, 'client'],
    ['a coach who helps in the space', { role: 'coach', coach_id: null }, 'coach'],
  ] as const))('BS3 by the %s: %s reads Block jo b. on another member', async (door, _who, account, role) => {
    mockUser = { id: 'me-1', name: 'Dana Reyes', ...account };
    mockRole = role;
    const r = await open();
    expect(await blockWords(r, 'jo-text', door)).toBe('Block jo b.');
  });

  it.each(each([
    ['a coach', { role: 'coach', coach_id: null }, 'coach'],
    ['the platform owner', { role: 'owner', coach_id: null }, 'owner'],
  ] as const))('BS3 by the %s: %s gets Report and no Block on the space\'s coach (the server refuses it)', async (door, _who, account, role) => {
    mockUser = { id: 'me-1', name: 'Dana Reyes', ...account };
    mockRole = role;
    const r = await open();
    expect(await blockWords(r, 'kim-text', door)).toBeNull();
  });
});

const CONFIRM = "You and Kim Lee will no longer see each other's posts, comments, messages or voice notes, and neither of you can message the other. In a direct message they see that you blocked them; nobody else is told. You can unblock them from Community safety.";

describe('BS4: the block itself, in the menu\'s own words and call', () => {
  it.each(DOORS)('BS4 by the %s: the same question; Cancel sends nothing', async (door) => {
    const r = await open();
    await askBlock(r, 'kim-text', door);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('Block Kim Lee?', CONFIRM, expect.any(Array));
    expect(buttons?.map((b) => b.text)).toEqual(['Cancel', 'Block']);
    expect(buttons?.[0].onPress).toBeUndefined();
    expect(blocksSent()).toEqual([]);
    expect(r.getByTestId('space-chat-row-kim-text')).toBeTruthy();
  });

  it.each(DOORS)('BS4 by the %s: Block sends one block; that coach\'s rows and quotes go, everyone else and the box stay', async (door) => {
    const r = await open();
    expect(quoteWords(r)).toEqual(['Kim Lee', 'body kim-text']);
    await askBlock(r, 'kim-text', door);
    await answer('Block');
    expect(blocksSent()).toEqual([{ user_id: 'coach-2' }]);
    expect(mockApi.post.mock.calls.some(([u]) => u === REPORTS)).toBe(false);
    await waitFor(() => expect(r.queryByTestId('space-chat-row-kim-text')).toBeNull());
    expect(r.queryByTestId('space-chat-row-kim-voice')).toBeNull();
    for (const id of ['mine', 'jo-reply', 'jo-text', 'sam-text']) expect(r.getByTestId(`space-chat-row-${id}`)).toBeTruthy();
    expect(quoteWords(r)).toEqual(['Message removed']);
    expect(r.getByTestId('space-chat-composer')).toBeTruthy();
    expect(r.queryByTestId('space-chat-no-access')).toBeNull();
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
  });

  it('BS4 iOS: the question waits until the hold sheet has gone', async () => {
    setOS('ios');
    const r = await open();
    await fireEvent(r.getByTestId('space-chat-row-kim-text'), 'longPress');
    const dismiss = dismissOf(r, 'space-chat-sheet');
    await fireEvent.press(r.getByTestId('space-chat-sheet-block'));
    expect(alert).not.toHaveBeenCalled();
    await act(async () => { dismiss(); });
    expect(alert).toHaveBeenCalledWith('Block Kim Lee?', CONFIRM, expect.any(Array));
  });

  it('BS4: a phone behind the server (this coach became their own): the server\'s refusal is said and nothing leaves', async () => {
    refuse = { status: 403, data: { error: 'forbidden', code: 'community.block.workspace_coach',
      message: 'You cannot block your coach. You can report a message or post, or email the safety contact in Community safety.' } };
    const r = await open();
    await askBlock(r, 'kim-text', 'screen reader');
    await answer('Block');
    expect(alert).toHaveBeenLastCalledWith('Not blocked', expect.stringMatching(/^You cannot block your coach\./));
    expect(r.getByTestId('space-chat-row-kim-text')).toBeTruthy();
    expect(r.getByTestId('space-chat-row-kim-voice')).toBeTruthy();
  });
});

describe('BS5: the way back', () => {
  it('BS5: Community safety lists the blocked coach; Unblock sends one unblock and their messages are back', async () => {
    const r = await open();
    await askBlock(r, 'kim-text', 'screen reader');
    await answer('Block');
    await waitFor(() => expect(r.queryByTestId('space-chat-row-kim-text')).toBeNull());
    await r.rerender(<QueryClientProvider client={client}><Safety /></QueryClientProvider>);
    await fireEvent.press(await r.findByTestId('community-safety-unblock-coach-2'));
    expect(alert).toHaveBeenLastCalledWith('Unblock Kim?', expect.any(String), expect.any(Array));
    await answer('Unblock');
    await waitFor(() => expect(mockApi.delete.mock.calls.map(([u]) => u)).toEqual([`${BLOCKS}/coach-2`]));
    await waitFor(() => expect(r.queryByTestId('community-safety-block-coach-2')).toBeNull());
    await r.rerender(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
    expect(await r.findByTestId('space-chat-row-kim-text')).toBeTruthy();
    expect(r.getByTestId('space-chat-row-kim-voice')).toBeTruthy();
  });
});
