/**
 * LOCKED-SECTIONS-M (PICK #ALM-P4, owner #203-E135 "locked for you - style 3 chosen"; 203-D74): on her Community Home
 * and in the space drawer, a space or section she cannot open keeps its place and its icon and says why on the row,
 * "Locked for you · {reason}" (Style 3, after Skool). A tap opens the row in place: one line and the way in; a second
 * tap folds it. The way in is a page that already exists: her coach's packages (ClientPackages) or her chat with the
 * coach. A locked row never shows a count, a "new" line or a mute mark, never opens the space and never reads it.
 * GOAL: tgp-agent-context alm/mock-locked-sections @ a86ede09, handoffs/op-almalfi/mockups/LOCKED-SECTIONS/ (s3_home,
 * s3_tap_section, s3_tap_space). The server half is LOCKED-SECTIONS-BE (b#1282; its CONTRACT, comment 7422710243: a
 * top-level `locked` array of stubs in GET /community/cohorts); the answers below are made up in that shape. The drawn
 * words LSM-1 to LSM-5, LSM-7 and LSM-8 are owner-approved as drawn (#203-E136); the spoken labels and hint wait for the
 * owner's word pass (owner rule 137-2).
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StyleSheet } from 'react-native';
import { forestPop, neutral, schemeCard } from '../../../theme/tokens';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace, goBack: jest.fn() }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useFocusEffect: () => undefined, // the Activity tab's number reads again on a later focus
  useIsFocused: () => true, // useSpaceTree reads the list again when its screen is back in front (FIX-LSM-1)
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: (p: Record<string, unknown>) => require('react').createElement('Ionicons', p) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: false, communitySearch: false, communityClassroom: false, communitySpaceChat: true, communityDm: false } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn(), success: jest.fn(), light: jest.fn() } }));
const mockApi = { get: jest.fn(), post: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
let mockChat = { known: true, closed: false };
let mockCoachName: string | null = 'Sam Carter';
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => mockChat }));

let mockRows: Array<Record<string, unknown>> = [];
let mockLocked: Array<Record<string, unknown>> | undefined = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 8, dm_messages: 0, mentions: 0 } }, isLoading: false, isError: false }),
    // The parsed list, as communityApi.getCohorts hands it on: the rows she can open, and the locked stubs apart.
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], queryFn: async () => ({ feature_flag_state: 'enabled', cohorts: mockRows.map((r) => ({ ...r })), ...(mockLocked ? { locked: mockLocked.map((r) => ({ ...r })) } : {}) }) }),
    useCommunityWorkspace: (id: string | null) => ({ data: id ? { name: "Sam's Strength Club" } : undefined }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});

// Required here, after the stand-ins above exist (an import would load them before mockApi is set).
const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;
const { SpaceListButton } = require('../SpaceDrawer') as typeof import('../SpaceDrawer');

const row = (id: string, name: string, parent_id: string | null, sort_order: number, extra: Record<string, unknown> = {}) => ({
  id, workspace_id: 'ws-1', name, is_default: false, kind: 'chat', member_count: 14, my_role: 'client', left_at: null, parent_id, sort_order, ...extra,
});
const section = (id: string, name: string, parent_id: string | null, sort_order: number) => row(id, name, parent_id, sort_order, { kind: 'section', member_count: 0 });
/** A locked stub as the phone keeps it (communityApi.getCohorts' `locked`): place and reason only. */
const locked = (id: string, name: string, kind: string, parent_id: string | null, sort_order: number, reason: { kind: 'package'; packages: string[] } | { kind: 'coach' }) => ({
  id, name, kind, parent_id, sort_order, reason,
});
const PLAN = { kind: 'package' as const, packages: ['12-week cut plan'] };
const PICKS = { kind: 'coach' as const };

/** The GOAL's Home (S2_c01_home with s3_home's two locked rows): Small group calls (Sam adds people) inside Spring,
 *  and Summer Cut (a package she has not bought) after it. In a shuffled server order. */
const OPEN = () => [
  section('s-open', 'Open to all', null, 4),
  row('c-week3', 'Week 3', null, 5),
  row('c-food', 'Food questions', 's-spring', 3, { unread_count: 2 }),
  section('s-weekly', 'Weekly check-ins', 's-spring', 2),
  row('c-week2', 'Week 2', 's-weekly', 1, { unread_count: 2 }),
  row('c-every', 'Everyone', null, 1, { unread_count: 3 }),
  row('c-morning', 'Morning Mobility', 's-open', 0),
  section('s-spring', 'Spring 8-week program', null, 2),
  row('c-week1', 'Week 1', 's-weekly', 0),
  row('c-program', 'Program chat', 's-spring', 0),
  row('c-ann', 'Announcements', null, 0, { kind: 'announcement', unread_count: 1 }),
];
const LOCKED = () => [
  locked('l-summer', 'Summer Cut', 'section', null, 3, PLAN),
  locked('l-calls', 'Small group calls', 'chat', 's-spring', 1, PICKS),
];

let client: QueryClient;
const mount = async (ui: React.ReactElement) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  await waitFor(() => expect(r.queryByTestId('community-home-loading')).toBeNull());
  return r;
};
const sectionKeys = () => screen.queryAllByTestId(/^space-section-/).map((n) => String(n.props.testID));
const rowKeys = () => screen.queryAllByTestId(/^space-row-/).map((n) => String(n.props.testID)).filter((k) => !/-(badge|join|failed)$/.test(k));
const padLeft = (testID: string) => {
  const style = StyleSheet.flatten(screen.getByTestId(testID).props.style as never) as { paddingLeft?: number; paddingHorizontal?: number };
  return style.paddingLeft ?? style.paddingHorizontal;
};
type Host = { type: unknown; props: Record<string, unknown>; children?: Array<Host | string> };
const icons = (testID: string): string[] => {
  const out: string[] = [];
  const walk = (n: Host | string) => {
    if (typeof n === 'string') return;
    if (n.type === 'Ionicons') out.push(String(n.props.name));
    (n.children ?? []).forEach(walk);
  };
  walk(screen.getByTestId(testID) as unknown as Host);
  return out;
};
/** Every read the phone made so far (url and params), to show a tap on a locked row reads nothing. */
const reads = () => mockApi.get.mock.calls.map((c) => JSON.stringify(c)).sort();

beforeEach(() => {
  jest.clearAllMocks();
  mockRows = OPEN();
  mockLocked = LOCKED();
  mockChat = { known: true, closed: false };
  mockCoachName = 'Sam Carter';
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/messages/unread-count') return { data: { total: 0 } };
    if (url === '/messages?limit=1') return { data: [], headers: {} };
    return { data: { name: mockCoachName } };
  });
});
afterEach(() => client?.clear());

describe('LOCKED-SECTIONS-M s3_home: a locked row keeps its place and its icon, with the reason under its name', () => {
  it('s3_home: the locked space sits in its section in the coach\'s order, the locked section among the sections; nothing she can open moves', async () => {
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Small group calls');
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-s-spring', 'space-section-s-weekly', 'space-section-l-summer', 'space-section-s-open', 'space-section-dms']);
    expect(rowKeys()).toEqual([
      'space-row-c-ann', 'space-row-c-every', 'space-row-c-week3', 'space-row-leaderboard',
      'space-row-c-program', 'space-row-l-calls', 'space-row-c-week1', 'space-row-c-week2', 'space-row-c-food',
      'space-row-c-morning',
      'space-row-coach',
    ]);
    // One step in, like its neighbours; its own icon (a chat space's #), not a lock in the icon's place.
    expect(padLeft('space-row-l-calls')).toBe(padLeft('space-row-c-program'));
    expect(within(screen.getByTestId('space-row-l-calls')).getByTestId('glyph-hash', { includeHiddenElements: true })).toBeTruthy();
  });

  it('s3_home: the locked space says "Locked for you · Sam picks who joins" under its name, with no count, no "new" and no bold name', async () => {
    await mount(<CommunityHomeScreen />);
    const calls = await screen.findByTestId('space-row-l-calls');
    expect(within(calls).getByText('Locked for you')).toBeTruthy();
    expect(within(calls).getByText('Locked for you · Sam picks who joins')).toBeTruthy();
    expect(icons('space-row-l-calls')).toEqual(['lock-closed-outline']);
    expect(screen.queryByTestId('space-row-l-calls-badge')).toBeNull();
    expect(within(calls).queryByText(/new$/)).toBeNull();
    const name = within(calls).getByText('Small group calls');
    expect(StyleSheet.flatten(name.props.style as never)).toEqual(expect.objectContaining({ fontFamily: 'Inter_400Regular' }));
    // One button for a screen reader: the name, Locked for you, the reason; the hint says it shows how to join.
    expect(calls.props.accessibilityRole).toBe('button');
    expect(calls.props.accessibilityLabel).toBe('Small group calls, Locked for you, Sam picks who joins');
    expect(calls.props.accessibilityHint).toBe('Shows how to join');
    expect(calls.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
  });

  it('s3_home: the locked section has the lock in its chevron\'s place, "Locked for you · With {package}" under its name, no rows and no "new"', async () => {
    await mount(<CommunityHomeScreen />);
    const summer = await screen.findByTestId('space-section-l-summer');
    expect(within(summer).getByText('Summer Cut')).toBeTruthy();
    expect(within(summer).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
    expect(icons('space-section-l-summer')).toEqual(['lock-closed-outline', 'lock-closed-outline']);
    expect(icons('space-section-l-summer')).not.toContain('chevron-down');
    expect(within(summer).queryByText(/new$/)).toBeNull();
    expect(padLeft('space-section-l-summer')).toBe(20);
    expect(summer.props.accessibilityLabel).toBe('Summer Cut, section, Locked for you, With 12-week cut plan');
    expect(summer.props.accessibilityHint).toBe('Shows how to join');
    expect(summer.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
    // The next section's header follows at once: the locked one draws nothing under it.
    expect(sectionKeys().indexOf('space-section-s-open')).toBe(sectionKeys().indexOf('space-section-l-summer') + 1);
  });
});

describe('LOCKED-SECTIONS-M s3_tap: a tap opens the row in place, one line and the way in; a second tap folds it', () => {
  it('s3_tap_section: "Its spaces open for you when you have that plan." and See Sam\'s packages, which opens her coach\'s packages page', async () => {
    await mount(<CommunityHomeScreen />);
    const summer = await screen.findByTestId('space-section-l-summer');
    expect(screen.queryByTestId('locked-open-l-summer')).toBeNull();
    await fireEvent.press(summer);
    const open = screen.getByTestId('locked-open-l-summer');
    expect(within(open).getByText('Its spaces open for you when you have that plan.')).toBeTruthy();
    const way = screen.getByTestId('locked-way-l-summer');
    expect(within(way).getByText("See Sam's packages")).toBeTruthy();
    expect(icons('locked-way-l-summer')).toEqual(['cube-outline']);
    expect(way.props.accessibilityRole).toBe('button');
    expect(screen.getByTestId('space-section-l-summer').props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    await fireEvent.press(way);
    expect(mockNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'ClientPackages', initial: false });
    // A second tap on the row folds it.
    await fireEvent.press(screen.getByTestId('space-section-l-summer'));
    expect(screen.queryByTestId('locked-open-l-summer')).toBeNull();
    expect(screen.getByTestId('space-section-l-summer').props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
  });

  it('the open card is white with a sage line, as every card of the picked community pages ("This doesnt look like slacks homepage NOR the coach\'s version", #DYN-E90): the cream card leaves them, never pale green', async () => {
    await mount(<CommunityHomeScreen />);
    await fireEvent.press(await screen.findByTestId('space-section-l-summer'));
    const style = StyleSheet.flatten(screen.getByTestId('locked-open-l-summer').props.style) as Record<string, unknown>;
    expect(style).toMatchObject({ backgroundColor: neutral[0], borderColor: forestPop.sageLine, borderWidth: 1, borderRadius: 16 });
    expect(style).not.toHaveProperty('borderLeftWidth');
    expect(Object.values(style)).not.toContain(forestPop.sage);
  });

  it('s3_tap_space: "Ask Sam in your messages if you\'d like to join." and Message Sam, which opens her chat with Sam; never the space, and no read', async () => {
    await mount(<CommunityHomeScreen />);
    const calls = await screen.findByTestId('space-row-l-calls');
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/messages/unread-count'));
    const before = reads();
    await fireEvent.press(calls);
    const open = screen.getByTestId('locked-open-l-calls');
    expect(within(open).getByText("Ask Sam in your messages if you'd like to join.")).toBeTruthy();
    expect(within(screen.getByTestId('locked-way-l-calls')).getByText('Message Sam')).toBeTruthy();
    expect(icons('locked-way-l-calls')).toEqual(['chatbubble-outline']);
    // The open card sits under the row and before the next one.
    expect(rowKeys().indexOf('space-row-c-week1')).toBe(rowKeys().indexOf('space-row-l-calls') + 1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(reads()).toEqual(before);
    await fireEvent.press(screen.getByTestId('locked-way-l-calls'));
    expect(mockNavigate).toHaveBeenCalledWith('Messages');
    expect(mockNavigate).not.toHaveBeenCalledWith('CommunitySpaceChat', expect.anything());
    expect(mockNavigate).not.toHaveBeenCalledWith('CommunitySpace', expect.anything());
    await fireEvent.press(screen.getByTestId('space-row-l-calls'));
    expect(screen.queryByTestId('locked-open-l-calls')).toBeNull();
  });

  it('the two pairs the GOAL does not draw use only its words: a package-locked space shows See Sam\'s packages alone; a section Sam picks for asks and offers Message Sam', async () => {
    mockLocked = [
      locked('l-recipes', 'Recipe swap', 'chat', null, 6, PLAN),
      locked('l-vip', 'Inner circle', 'section', null, 7, PICKS),
    ];
    await mount(<CommunityHomeScreen />);
    const recipes = await screen.findByTestId('space-row-l-recipes');
    expect(within(recipes).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
    await fireEvent.press(recipes);
    const open = screen.getByTestId('locked-open-l-recipes');
    expect(within(open).queryByText('Its spaces open for you when you have that plan.')).toBeNull();
    expect(within(open).getByText("See Sam's packages")).toBeTruthy();
    const vip = screen.getByTestId('space-section-l-vip');
    expect(within(vip).getByText('Locked for you · Sam picks who joins')).toBeTruthy();
    expect(vip.props.accessibilityLabel).toBe('Inner circle, section, Locked for you, Sam picks who joins');
    await fireEvent.press(vip);
    expect(within(screen.getByTestId('locked-open-l-vip')).getByText("Ask Sam in your messages if you'd like to join.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('locked-way-l-vip'));
    expect(mockNavigate).toHaveBeenCalledWith('Messages');
  });

  it('a section opened by more than one package names the first the server lists (the packages page shows them all)', async () => {
    mockLocked = [locked('l-summer', 'Summer Cut', 'section', null, 3, { kind: 'package', packages: ['12-week cut plan', 'Summer bundle'] })];
    await mount(<CommunityHomeScreen />);
    const summer = await screen.findByTestId('space-section-l-summer');
    expect(within(summer).getByText('Locked for you · With 12-week cut plan')).toBeTruthy();
    expect(within(summer).queryByText(/Summer bundle/)).toBeNull();
  });
});

describe('LOCKED-SECTIONS-M the tree\'s rules for a locked row', () => {
  it('a locked row inside a locked section is not drawn again; a space she can open whose section is locked sits under Spaces', async () => {
    mockRows = [...OPEN(), row('c-cut-chat', 'Cut chat', 'l-summer', 0, { unread_count: 1 })];
    mockLocked = [...LOCKED(), locked('l-cut-calls', 'Cut calls', 'chat', 'l-summer', 1, PLAN)];
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Cut chat');
    expect(screen.getByTestId('space-section-l-summer')).toBeTruthy();
    expect(screen.queryByText('Cut calls')).toBeNull();
    // Its own sort_order (0, first in Summer Cut) places it among the top-level rows, as any row whose section she lacks.
    expect(rowKeys().slice(0, 4)).toEqual(['space-row-c-ann', 'space-row-c-cut-chat', 'space-row-c-every', 'space-row-c-week3']);
    expect(padLeft('space-row-c-cut-chat')).toBe(20);
    await fireEvent.press(screen.getByTestId('space-row-c-cut-chat'));
    expect(mockNavigate).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: 'c-cut-chat' });
  });

  it('a section whose only row is locked still draws its header and the locked row; a folded section counts nothing for it', async () => {
    mockRows = [...OPEN(), section('s-coaching', 'Coaching', null, 8)];
    mockLocked = [locked('l-calls2', 'Group calls', 'chat', 's-coaching', 0, PICKS)];
    await mount(<CommunityHomeScreen />);
    await screen.findByTestId('space-section-s-coaching');
    expect(screen.getByTestId('space-row-l-calls2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('space-section-s-coaching'));
    expect(screen.getByTestId('space-section-s-coaching').props.accessibilityLabel).toBe('Coaching');
  });

  it('safe when absent: today\'s server sends no locked rows (or no `locked` at all) and Home is as before', async () => {
    mockLocked = undefined;
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Everyone');
    expect(screen.queryByText(/Locked for you/)).toBeNull();
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-s-spring', 'space-section-s-weekly', 'space-section-s-open', 'space-section-dms']);
  });

  it('locked rows wait for her coach\'s name (every word names him) and stay away while it does not load', async () => {
    mockApi.get.mockImplementation(async (url: string) => {
      if (url === '/messages/unread-count') return { data: { total: 0 } };
      if (url === '/messages?limit=1') return { data: [], headers: {} };
      throw new Error('offline');
    });
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Everyone');
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith('/v1/clients/me/coach'));
    expect(screen.queryByText(/Locked for you/)).toBeNull();
    expect(screen.getByTestId('space-row-c-program')).toBeTruthy();
  });

  it('a closed coaching chat (either person\'s block) leaves no locked row: no name, and no Message button that leads nowhere', async () => {
    mockChat = { known: true, closed: true };
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Everyone');
    expect(screen.queryByText(/Locked for you/)).toBeNull();
    expect(screen.queryByText(/Sam picks who joins|Message Sam|See Sam's packages/)).toBeNull();
    expect(screen.queryByTestId('space-row-l-calls')).toBeNull();
    expect(screen.getByTestId('space-row-c-program')).toBeTruthy();
  });
});

describe('LOCKED-SECTIONS-M drawer (x1): the same locked rows, in the drawer\'s deep colours', () => {
  const openDrawer = async () => {
    await mount(<SpaceListButton />);
    await fireEvent.press(screen.getByTestId('space-list-open'));
    await screen.findByText('Spring 8-week program');
  };

  it('x1: the drawer draws the locked rows in place; the way in closes the drawer and opens the packages page', async () => {
    await openDrawer();
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-s-spring', 'space-section-s-weekly', 'space-section-l-summer', 'space-section-s-open', 'space-section-dms']);
    expect(within(screen.getByTestId('space-row-l-calls')).getByText('Locked for you · Sam picks who joins')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('space-section-l-summer'));
    expect(mockReplace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('locked-way-l-summer'));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'ClientPackages', initial: false }));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('x1: the open card in the drawer is its deep forest, with no pale green and no cream', async () => {
    await openDrawer();
    await fireEvent.press(screen.getByTestId('space-section-l-summer'));
    const style = StyleSheet.flatten(screen.getByTestId('locked-open-l-summer').props.style) as Record<string, unknown>;
    expect(style.backgroundColor).toBe(forestPop.forest);
    expect(Object.values(style)).not.toContain(forestPop.sage);
    expect(Object.values(style)).not.toContain(schemeCard.backgroundColor);
  });

  it('x1: Jump finds a locked section and a locked space by name', async () => {
    await openDrawer();
    await act(async () => { fireEvent.changeText(screen.getByTestId('space-list-jump'), 'summer'); });
    expect(sectionKeys()).toEqual(['space-section-l-summer']);
    await act(async () => { fireEvent.changeText(screen.getByTestId('space-list-jump'), 'group calls'); });
    expect(sectionKeys()).toEqual(['space-section-s-spring']);
    expect(rowKeys()).toEqual(['space-row-l-calls']);
  });
});

describe('LOCKED-SECTIONS-M the wire: `locked` in GET /community/cohorts (LOCKED-SECTIONS-BE CONTRACT 7422710243)', () => {
  const ws = '00000001-0000-4000-8000-000000000000';
  const id = (n: number) => `00000002-0000-4000-8000-00000000000${n}`;
  const wireRow = (n: number, name: string, extra: Record<string, unknown> = {}) => ({ ...row(id(n), name, null, n), workspace_id: ws, ...extra });
  /** A stub as the CONTRACT gives it: exactly id, name, kind, parent_id, sort_order and lock_reason. */
  const wireStub = (n: number, name: string, kind: string, lock_reason: Record<string, unknown>, parent_id: string | null = null) => ({
    id: id(n), name, kind, parent_id, sort_order: n, lock_reason,
  });
  const PKG = { kind: 'package', packages: [{ id: 'pkg_1', name: '12-week cut plan' }, { id: 'pkg_2', name: 'Summer bundle' }] };
  const real = () => (jest.requireActual('../../../api/communityApi') as typeof import('../../../api/communityApi')).communityApi;

  it('getCohorts reads the top-level `locked` stubs apart from `cohorts`, with their place and reason; `cohorts` is unchanged', async () => {
    mockApi.get.mockResolvedValueOnce({ data: { feature_flag_state: 'enabled', cohorts: [wireRow(1, 'Everyone')], locked: [
      wireStub(2, 'Summer Cut', 'section', PKG),
      wireStub(3, 'Small group calls', 'chat', { kind: 'chosen' }, id(1)),
    ] } });
    const list = await real().getCohorts({ includeLeft: true });
    expect(mockApi.get).toHaveBeenCalledWith('/community/cohorts', { params: { include_left: 1 } });
    expect(list.cohorts.map((c) => c.name)).toEqual(['Everyone']);
    expect(list.locked).toEqual([
      { id: id(2), name: 'Summer Cut', kind: 'section', parent_id: null, sort_order: 2, reason: { kind: 'package', packages: ['12-week cut plan', 'Summer bundle'] } },
      { id: id(3), name: 'Small group calls', kind: 'chat', parent_id: id(1), sort_order: 3, reason: { kind: 'coach' } },
    ]);
  });

  it('a stub never carries a count onto the phone, and a bad or unknown stub is dropped without failing the list', async () => {
    mockApi.get.mockResolvedValueOnce({ data: { feature_flag_state: 'enabled', cohorts: [wireRow(1, 'Everyone')], locked: [
      { ...wireStub(2, 'Summer Cut', 'section', PKG), member_count: 40, unread_count: 7, description: 'x', my_role: 'client' },
      wireStub(3, 'Mystery', 'chat', { kind: 'invite_only' }),
      wireStub(4, 'No plan named', 'chat', { kind: 'package', packages: [] }),
      { ...wireStub(5, 'No name', 'chat', { kind: 'chosen' }), name: 5 },
      'not a stub',
    ] } });
    const list = await real().getCohorts({ includeLeft: true });
    expect(list.cohorts.map((c) => c.name)).toEqual(['Everyone']);
    expect(list.locked).toEqual([
      { id: id(2), name: 'Summer Cut', kind: 'section', parent_id: null, sort_order: 2, reason: { kind: 'package', packages: ['12-week cut plan', 'Summer bundle'] } },
    ]);
  });

  it('an older server, or a coach\'s answer, sends no `locked` (or not a list): the list is as before and nothing is locked', async () => {
    mockApi.get.mockResolvedValueOnce({ data: { feature_flag_state: 'enabled', cohorts: [wireRow(1, 'Everyone'), wireRow(2, 'Announcements', { kind: 'announcement' })] } });
    const list = await real().getCohorts({ includeLeft: true });
    expect(list.cohorts.map((c) => c.name)).toEqual(['Everyone', 'Announcements']);
    expect(list.locked ?? []).toEqual([]);
    mockApi.get.mockResolvedValueOnce({ data: { feature_flag_state: 'enabled', cohorts: [wireRow(1, 'Everyone')], locked: { id: id(2) } } });
    const odd = await real().getCohorts();
    expect(odd.cohorts.map((c) => c.name)).toEqual(['Everyone']);
    expect(odd.locked ?? []).toEqual([]);
  });
});

// CLIENT-NAME-2-M: the server has saved an address as the name (a Google or Apple sign-up with no name), or saves none.
it.each(['coach.sam@example.org', '', null])('a coach with no real name (%s) is "your coach" on the coach row and the locked rows, and the ways in stay', async (name) => {
  mockCoachName = name;
  mockLocked = [...LOCKED(), locked('l-recipes', 'Recipe swap', 'chat', null, 6, PLAN)];
  await mount(<CommunityHomeScreen />);
  const calls = await screen.findByTestId('space-row-l-calls');
  expect(calls.props.accessibilityLabel).toBe('Small group calls, Locked for you, Your coach picks who joins');
  expect(screen.getByTestId('space-row-coach').props.accessibilityLabel).toBe('Your coach');
  await fireEvent.press(calls);
  expect(screen.getByText("Ask your coach in your messages if you'd like to join.")).toBeTruthy();
  expect(within(screen.getByTestId('locked-way-l-calls')).getByText('Message your coach')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('space-row-l-recipes'));
  expect(within(screen.getByTestId('locked-way-l-recipes')).getByText("See your coach's packages")).toBeTruthy();
  expect(screen.queryByText(/@/)).toBeNull();
});
