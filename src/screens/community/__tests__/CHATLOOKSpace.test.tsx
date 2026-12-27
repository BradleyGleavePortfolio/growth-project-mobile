/**
 * CHAT-LOOK-M (the owner, 12-27: "I want a swarm of agents to fix the damn slack pages first and foremost - the real image i
 * supplied of the app today on samsung as tested vs the mockups is wayyy different on both coach and client side"): the
 * space chat as the goal pictures client_3_chat and coach_4_chat and the drawings S2_d2_announce and S2_s01_loading have
 * it, on both sides. The sign before the name says what kind of space it is; the line where a client cannot post is sage;
 * loading is the shape of messages; a message has no dots (GOAL 9), so its hold sheet and its screen reader actions hold
 * every way to report, block, delete and remove; a short chat starts under the bar.
 * The real screen, rows, sheets, SafetyMenu and hooks. Stood in: HTTP, the theme, the drawer, storage, the player.
 */
import React from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authEvents } from '../../../utils/authEvents';
import { brand, colors, forestPop as fp } from '../../../theme/tokens';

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
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communitySpaceChat: true, communityVoiceNotes: true } }));
const mockNavigate = jest.fn();
let mockRoutes = ['CommunityTab', 'CommunitySpaceChat'];
const mockParams = { current: { cohortId: 'c-every' } };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: mockRoutes }) }),
  useRoute: () => ({ params: mockParams.current }),
  useIsFocused: () => true,
  StackActions: { popTo: (name: string) => ({ type: 'POP_TO', payload: { name } }) },
}));
jest.mock('../../../components/community/SpaceDrawer', () => {
  const { Text } = jest.requireActual('react-native');
  return { SpaceListButton: ({ testID = 'space-list-open' }: { testID?: string }) => <Text testID={testID}>list</Text> };
});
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
const mockNet = { isOnline: true };
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockNet.isOnline, isInternetReachable: null }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
let mockRole = 'client';
jest.mock('../../../hooks/useCommunity', () => {
  const space = (id: string, name: string, extra: object) => ({ id, workspace_id: 'ws', name, is_default: false, kind: 'chat', visibility: 'clients', posting_policy: 'all', member_count: 24, my_role: mockRole, ...extra });
  return {
    useCommunityCohorts: () => ({ data: { feature_flag_state: 'on', cohorts: [
      space('c-every', 'Everyone', { is_default: true, kind: 'default' }),
      space('c-ann', 'Announcements', { kind: 'announcement', posting_policy: 'coach' }),
      space('c-open', 'Open gym', { visibility: 'public' }),
      space('c-open-ann', 'Open news', { kind: 'announcement', visibility: 'public', posting_policy: 'coach' }),
    ] }, isLoading: false, isError: false, refetch: jest.fn() }),
    useCommunityMe: () => ({ dataUpdatedAt: 0 }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});
jest.mock('../../../components/community/VoiceNotePlayer', () => () => null);
jest.mock('../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(), remove: jest.fn(async () => ({ deleted: true })) } }));
jest.mock('../../../hooks/useVoiceOutbox', () => ({ useVoiceOutbox: () => ({ items: [], online: true, send: jest.fn(), retry: jest.fn(), discard: jest.fn() }) }));
jest.mock('../../../components/community/VoiceRecordSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));

const Screen = require('../CommunitySpaceChatScreen').default;
const { queryClient: appClient } = require('../../../services/queryClient') as typeof import('../../../services/queryClient');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore') as typeof import('../../../store/blockedUsersStore');
const { spaceTime } = require('../../../components/community/space-chat/SpaceChatRow');

const AT = '2026-10-22T10:05:00.000Z';
const SAM = { id: 'coach-1', name: 'Sam Rivera', is_coach: true };
const BEN = { id: 'u-2', name: 'Ben Hall', is_coach: false };
const ME = { id: 'me-1', name: 'Jordan Lee', is_coach: false };
const row = (id: string, by: typeof SAM, at = AT, extra: object = {}) => ({
  id, cohort_id: 'c-every', sender_user_id: by.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at, edited: false,
  deleted: false, parent_message_id: null, voice_note: null, sender: { ...by, avatar_url: null }, ...extra,
});
let page: unknown[];
let hold: boolean;
let client: QueryClient;
let alert: jest.SpyInstance;

beforeEach(() => {
  authEvents.emit('logout');
  mockDisk.clear();
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set('supabase_token', 'tok-me-1');
  appClient.clear();
  useBlockedUsersStore.setState({ blocked: [], userId: 'me-1', hydrated: true } as never);
  mockUser = { id: 'me-1', role: 'student', name: 'Jordan Lee', coach_id: 'coach-1' };
  mockRole = 'client';
  mockRoutes = ['CommunityTab', 'CommunitySpaceChat'];
  mockParams.current = { cohortId: 'c-every' };
  mockNet.isOnline = true;
  mockNavigate.mockReset();
  hold = false;
  page = [row('mine', ME, '2026-10-22T10:30:00.000Z'), row('sam', SAM, '2026-10-22T10:20:00.000Z'), row('ben', BEN)];
  mockApi.get.mockReset().mockImplementation(async (url: string) => {
    if (url.startsWith('/messages')) return { data: [], headers: {} };
    if (url.endsWith('/members')) return { data: { members: [{ user_id: 'coach-1', display_name: 'Sam', role: 'coach' }, { user_id: 'me-1', display_name: 'Jordan', role: 'student' }], next_cursor: null } };
    if (url.endsWith('/read')) return { data: { last_read_at: null, last_read_message_id: null } };
    if (hold) return new Promise(() => undefined);
    return { data: { messages: page, next_before: null } };
  });
  mockApi.post.mockReset().mockResolvedValue({ data: { ok: true } });
  mockApi.delete.mockReset().mockResolvedValue({ data: {} });
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); alert.mockRestore(); });

const open = (cohortId = 'c-every') => {
  mockParams.current = { cohortId };
  return render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
};
const asCoach = () => {
  mockRole = 'coach';
  mockUser = { id: 'coach-1', role: 'coach', name: 'Sam Rivera', coach_id: null };
  mockRoutes = ['CoachCommunityHome', 'CommunitySpaceChat', 'CoachCommunityCohortDetail'];
};
type R = Awaited<ReturnType<typeof open>>;
const hidden = { includeHiddenElements: true };
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
const press = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
/** The alert's button by its label, as a tap on it. */
const answer = async (label: string) => {
  const buttons = alert.mock.calls[alert.mock.calls.length - 1][2] as { text: string; onPress?: () => unknown }[];
  await act(async () => { await buttons.find((b) => b.text === label)?.onPress?.(); });
};
// Every sheet closes at once on Android; on an iPhone the Modal says so (its own tests).
const was = Platform.OS;
beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => was }); });

describe('the sign before the name', () => {
  const SIGNS: [string, string, string | null][] = [
    ['c-every', 'Everyone', null], ['c-ann', 'Announcements', 'glyph-speaker'], ['c-open', 'Open gym', 'glyph-globe'], ['c-open-ann', 'Open news', 'glyph-speaker'],
  ];
  it.each(SIGNS)('%s: %s', async (id, name, icon) => {
    for (const side of ['client', 'coach']) {
      if (side === 'coach') asCoach();
      page = [];
      const r = await open(id);
      await r.findByTestId('space-chat-start');
      const signs = r.getAllByTestId('space-chat-sign', hidden);
      const inBand = name !== 'Everyone' && icon === 'glyph-speaker' && side === 'client' ? 1 : 0; // the line where only the coach posts
      expect(signs).toHaveLength(2 + inBand); // the bar's, and the first line of an empty space
      for (const sign of signs) {
        if (icon) {
          expect(within(sign).getByTestId(icon, hidden)).toBeTruthy();
          expect(within(sign).queryByTestId('space-chat-hash', hidden)).toBeNull();
        } else expect(within(sign).getByTestId('space-chat-hash', hidden)).toBeTruthy();
      }
      expect(r.getAllByText(name).length).toBeGreaterThan(0);
      await r.unmount();
    }
  });
});

describe('the line where a client cannot post', () => {
  const COACH_NAME = ['community', 'home', 'coach-name', 'coach-1'];
  it('sage with one sage line on top, no left edge, a forest loudspeaker and the coach\'s first name', async () => {
    client.setQueryData(COACH_NAME, 'Sam Rivera');
    const r = await open('c-ann');
    const band = await r.findByTestId('space-chat-hint');
    expect(await within(band).findByText('Only Sam posts here.')).toBeTruthy();
    expect(band.props.accessibilityLabel).toBe('Only Sam posts here.');
    expect(css(band)).toMatchObject({ backgroundColor: fp.sage, borderTopWidth: 1, borderTopColor: fp.sageLine });
    expect(css(band).borderLeftWidth).toBeUndefined();
    expect(css(band).borderWidth).toBeUndefined();
    const icon = within(band).getByTestId('glyph-speaker', hidden);
    expect(icon.props).toMatchObject({ width: 20, height: 20 });
    expect(JSON.stringify(icon.children)).not.toBe('[]');
    expect(css(within(band).getByText('Only Sam posts here.'))).toMatchObject({ fontSize: 14 });
  });

  it('no name read yet: today\'s sentence, and nothing is asked for only to name the coach', async () => {
    const r = await open('c-ann');
    const band = await r.findByTestId('space-chat-hint');
    expect(within(band).getByText('Only your coach posts here.')).toBeTruthy();
    expect(mockApi.get.mock.calls.some(([u]) => String(u).includes('/me/coach'))).toBe(false);
  });

  it('the coach\'s chat is closed by a block: no name', async () => {
    client.setQueryData(COACH_NAME, 'Sam Rivera');
    useBlockedUsersStore.setState({ blocked: [{ id: 'coach-1', name: 'Sam' }] } as never);
    const r = await open('c-ann');
    expect(within(await r.findByTestId('space-chat-hint')).getByText('Only your coach posts here.')).toBeTruthy();
  });

  it('a space open to all may be another coach\'s: the client\'s own coach is named only where they wrote', async () => {
    client.setQueryData(COACH_NAME, 'Sam Rivera');
    page = [row('ann', { id: 'coach-9', name: 'Kim Park', is_coach: true })];
    const other = await open('c-open-ann');
    expect(within(await other.findByTestId('space-chat-hint')).queryByText(/Sam/)).toBeNull();
    await other.unmount();
    client.clear();
    client.setQueryData(COACH_NAME, 'Sam Rivera');
    page = [row('sam', SAM)];
    const own = await open('c-open-ann');
    expect(await within(await own.findByTestId('space-chat-hint')).findByText('Only Sam posts here.')).toBeTruthy();
  });
});

it('loading is the shape of messages: five still rows of a 40 tile and two bars in sage, no turning circle', async () => {
  hold = true;
  const r = await open();
  const shape = await r.findByTestId('space-chat-loading');
  expect(shape.props.accessibilityLabel).toBe('Loading messages');
  const rows = within(shape).getAllByTestId('space-chat-loading-row', hidden);
  expect(rows).toHaveLength(5);
  for (const one of rows) {
    const parts = within(one).getAllByTestId(/^space-chat-loading-(tile|bar)$/, hidden).map(css);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toMatchObject({ width: 40, height: 40, borderRadius: 12, backgroundColor: fp.sage });
    parts.slice(1).forEach((bar) => expect(bar.backgroundColor).toBe(fp.sage));
  }
  // The real ActivityIndicator, as the page draws it anywhere at all.
  expect(JSON.stringify(r.toJSON())).not.toContain('ActivityIndicator');
});

describe('a message, as GOAL 9 draws it', () => {
  it('the time without am or pm on the row, whole for a screen reader', async () => {
    const r = await open();
    const ben = await r.findByTestId('space-chat-row-ben');
    const whole = spaceTime(AT) as string;
    expect(whole).toMatch(/^\d{1,2}:05 (am|pm)$/);
    expect(within(ben).getByText(whole.replace(/ (am|pm)$/, ''))).toBeTruthy();
    expect(within(ben).queryByText(/am$|pm$/)).toBeNull();
    expect(r.getByLabelText(`Ben Hall, ${whole}. body ben`)).toBeTruthy();
  });

  it('the coach\'s tile is forest with a gold letter and a thin edge, the tag 20 tall; the name is level with the tile\'s top', async () => {
    const r = await open();
    const sam = await r.findByTestId('space-chat-row-sam');
    const letter = within(sam).getByText('S', hidden);
    expect(css(letter)).toMatchObject({ fontFamily: 'CormorantGaramond_600SemiBold', fontSize: 23, color: fp.gold });
    const tile = within(sam).getByTestId('space-chat-tile', hidden);
    expect(css(tile)).toMatchObject({ width: 40, height: 40, borderRadius: 12, backgroundColor: fp.forest, borderWidth: 1, borderColor: brand[500] });
    const tag = css(within(sam).getByText('Coach'));
    expect(Number(tag.lineHeight) + 2 * Number(tag.paddingVertical)).toBe(20);
    expect(css(sam)).toMatchObject({ paddingHorizontal: 16, paddingVertical: 8 });
    // Text sits 2 under the name; nothing is pulled up or pushed down by a menu's height any more.
    expect(css(within(sam).getByTestId('space-chat-content-sam'))).toMatchObject({ marginTop: 2 });
  });

  // LO N1 (round 1): the older 32 tile put a voice note's name and card left of every other name and word.
  it('a voice note\'s row stands on the same edges: the 40 tile, the name level with its top, the card under the name', async () => {
    const voice = { kind: 'voice', body: null, voice_note: { id: 'vn-1', duration_ms: 9000, waveform_peaks: [0.2, 0.7], heard_at: null } };
    page = [row('own', ME, '2026-10-22T10:25:00.000Z', voice), row('sam', SAM, '2026-10-22T10:20:00.000Z', voice), row('ben', BEN)];
    const r = await open();
    const text = within(await r.findByTestId('space-chat-row-ben'));
    for (const id of ['own', 'sam']) {
      const note = within(r.getByTestId(`space-chat-row-${id}`));
      expect(css(note.getByTestId('space-chat-tile', hidden))).toMatchObject({ width: 40, height: 40, borderRadius: 12 });
      expect(css(note.getByLabelText(id === 'own' ? /^Jordan Lee, / : /^Sam Rivera, Coach, /))).toEqual(css(text.getByLabelText(/^Ben Hall, /)));
      expect(css(note.getByTestId(`space-chat-content-${id}`)).marginLeft ?? 0).toBe(0);
    }
    expect(css(within(r.getByTestId('space-chat-row-sam')).getByText('S', hidden))).toMatchObject({ fontSize: 23 });
  });

  it('a short chat starts under the bar (the list is upside down, so its end)', async () => {
    const r = await open();
    const list = await r.findByTestId('space-chat-list');
    expect(list.props.inverted).toBe(true);
    expect(StyleSheet.flatten(list.props.contentContainerStyle)).toMatchObject({ flexGrow: 1, justifyContent: 'flex-end', paddingVertical: 8 });
  });
});

describe('no dots on a message: press and hold holds every way', () => {
  it('no row has a menu button, on either side', async () => {
    for (const side of ['client', 'coach']) {
      if (side === 'coach') asCoach();
      const r = await open();
      await r.findByTestId('space-chat-row-ben');
      expect(r.queryAllByTestId(/^space-chat-(local-)?menu-/)).toHaveLength(0);
      expect(r.queryAllByLabelText(/^(Report or block|Options for your|Report, block or remove)/)).toHaveLength(0);
      await r.unmount();
    }
  });

  it('another member\'s message: Report and Block, no Delete', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    const sheet = r.getByTestId('space-chat-sheet');
    expect(within(sheet).getByLabelText('Report this content')).toBeTruthy();
    expect(within(sheet).getByLabelText('Block Ben Hall')).toBeTruthy();
    expect(within(sheet).queryByText(/^(Delete|Remove)/)).toBeNull();
  });

  it('one\'s own message: Delete asks first, then the message goes for everyone', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-mine');
    await press(r, 'mine');
    const row1 = r.getByTestId('space-chat-sheet-delete');
    expect(within(row1).getByText('Delete message')).toBeTruthy();
    expect(row1.props.accessibilityLabel).toBe('Delete this message');
    await fireEvent.press(row1);
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    expect(alert).toHaveBeenLastCalledWith('Delete this message?', expect.stringContaining('cannot be undone'), expect.any(Array));
    expect(mockApi.delete).not.toHaveBeenCalled();
    await answer('Delete');
    expect(mockApi.delete.mock.calls.map(([u]) => u)).toEqual(['/community/messages/mine']);
    await waitFor(() => expect(r.queryByTestId('space-chat-row-mine')).toBeNull());
  });

  it('the coach on a client\'s message: Report, Block and Remove for everyone, which asks in the same sheet as before', async () => {
    asCoach();
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'ben');
    const sheet = r.getByTestId('space-chat-sheet');
    expect(within(sheet).getByLabelText('Report this content')).toBeTruthy();
    expect(within(sheet).getByLabelText('Block Ben Hall')).toBeTruthy();
    await fireEvent.press(within(sheet).getByLabelText('Remove for everyone'));
    expect(await r.findByText('Remove this message for everyone?')).toBeTruthy();
    expect(mockApi.delete).not.toHaveBeenCalled();
    await fireEvent.press(r.getByTestId('space-chat-report-ben-remove-confirm'));
    await waitFor(() => expect(mockApi.delete).toHaveBeenCalledTimes(1));
  });

  it('a screen reader has the same ways on the message itself', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    const actions = (id: string) => {
      const spoken = within(r.getByTestId(`space-chat-row-${id}`)).getByLabelText(/body/);
      return { spoken, labels: (spoken.props.accessibilityActions as { label: string }[]).map((a) => a.label) };
    };
    expect(actions('ben').labels).toEqual(['Reply', 'Copy', 'Report this content', 'Block Ben Hall']);
    expect(actions('mine').labels).toEqual(['Reply', 'Copy', 'Delete this message']);
    await fireEvent(actions('ben').spoken, 'accessibilityAction', { nativeEvent: { actionName: 'report' } });
    expect(await r.findByText('Why are you reporting this?')).toBeTruthy();
  });

  it('a text still on the phone: a hold asks to delete it from the phone; a removed one has no hold', async () => {
    mockNet.isOnline = false;
    page = [...page.slice(1), row('gone', BEN, '2026-10-22T10:01:00.000Z', { deleted: true, body: null, removed_at: AT, removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam' } })];
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await press(r, 'gone');
    expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'On the train');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    const waiting = await r.findByLabelText(/Waiting to send\. On the train$/);
    expect((waiting.props.accessibilityActions as { label: string }[]).map((a) => a.label)).toEqual(['Delete this message']);
    const id = String(r.getAllByTestId(/^space-chat-waiting-circle-/, hidden)[0].props.testID).replace('space-chat-waiting-circle-', '');
    await press(r, id);
    expect(alert).toHaveBeenLastCalledWith('Delete this message?', undefined, expect.any(Array));
    await answer('Delete');
    expect(r.queryByText('On the train')).toBeNull();
  });
});

describe('the box', () => {
  it('stands on the page\'s white with sage lines, its field white', async () => {
    const r = await open();
    const bar = await r.findByTestId('space-chat-composer');
    expect(css(bar)).toMatchObject({ backgroundColor: fp.surface, borderTopColor: fp.sageLine });
    expect(css(r.getByTestId('space-chat-composer-field'))).toMatchObject({ backgroundColor: '#FFFFFF', borderColor: fp.sageLine, minHeight: 44, borderRadius: 22, fontSize: 15 });
    expect(colors.bone).toBe(fp.surface);
  });
});

describe('who is here, from the chat', () => {
  it('a client: "Message Sam" opens the coach\'s chat', async () => {
    const r = await open();
    await r.findByTestId('space-chat-row-ben');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    await fireEvent.press(await r.findByRole('button', { name: 'Message Sam' }));
    expect(r.queryByTestId('space-info-sheet')).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith('Messages');
  });

  it('the sheet\'s sign is the space\'s own', async () => {
    const r = await open('c-open');
    await r.findByTestId('space-chat-row-ben');
    await fireEvent.press(r.getByTestId('space-chat-info'));
    expect(within(r.getByTestId('space-info-sheet')).getByTestId('glyph-globe', hidden)).toBeTruthy();
  });
});
