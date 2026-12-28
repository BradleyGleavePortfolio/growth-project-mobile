/**
 * COMMUNITY-TREE-LAYERS-M (203-D62, #203-E124; C6CHAT-S-V2 S2_c01_home and S2_x1_drawer): her Community Home tree and
 * the space drawer show the coach's sections and nesting instead of one flat list, and a space inside a section she
 * cannot see sits at the top level. The server half is COMMUNITY-LAYERS-BE (parent_id and sort_order on each row of
 * GET /community/cohorts); the answers below are made up in that shape. The layout is the drawing's (S2_l1_edit).
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StyleSheet } from 'react-native';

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
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { communityChallenges: false, communitySearch: false, communityClassroom: false, communitySpaceChat: true, communityDm: false } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn(), success: jest.fn(), light: jest.fn() } }));
const mockApi = { get: jest.fn(), post: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);

let mockRows: Array<Record<string, unknown>> = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1', unread: { cohort_messages: 8, dm_messages: 0, mentions: 0 } }, isLoading: false, isError: false }),
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], queryFn: async () => ({ feature_flag_state: 'enabled', cohorts: mockRows.map((r) => ({ ...r })) }) }),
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
/** S2_l1_edit's layout, in a shuffled server order. */
const DRAWN = () => [
  section('s-open', 'Open to all', null, 3),
  row('c-week3', 'Week 3', null, 4),
  row('c-food', 'Food questions', 's-spring', 2),
  section('s-weekly', 'Weekly check-ins', 's-spring', 1),
  row('c-week2', 'Week 2', 's-weekly', 1, { unread_count: 2 }),
  row('c-every', 'Everyone', null, 1, { unread_count: 3 }),
  row('c-morning', 'Morning Mobility', 's-open', 0),
  section('s-spring', 'Spring 8-week program', null, 2),
  row('c-week1', 'Week 1', 's-weekly', 0),
  row('c-program', 'Program chat', 's-spring', 0),
  row('c-ann', 'Announcements', null, 0, { kind: 'announcement', unread_count: 1 }),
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

beforeEach(() => {
  jest.clearAllMocks();
  mockRows = DRAWN();
  mockApi.get.mockImplementation(async (url: string) => {
    if (url === '/messages/unread-count') return { data: { total: 0 } };
    if (url === '/messages?limit=1') return { data: [], headers: {} };
    return { data: { name: 'Sam Carter' } };
  });
});
afterEach(() => client?.clear());

describe('COMMUNITY-TREE-LAYERS-M Home (c01): the coach\'s sections and nesting', () => {
  it('c01: Spaces holds her top-level spaces; then each coach section, in his order, with its spaces and inner sections; then Direct messages', async () => {
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Spring 8-week program');
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-s-spring', 'space-section-s-weekly', 'space-section-s-open', 'space-section-dms']);
    expect(rowKeys()).toEqual([
      'space-row-c-ann', 'space-row-c-every', 'space-row-c-week3', 'space-row-leaderboard',
      'space-row-c-program', 'space-row-c-week1', 'space-row-c-week2', 'space-row-c-food',
      'space-row-c-morning',
      'space-row-coach',
    ]);
    // A section header is a button that says whether it is open, like Spaces.
    expect(screen.getByTestId('space-section-s-spring').props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    expect(screen.getByLabelText('Week 2, 2 new')).toBeTruthy();
  });

  it('goal client_1_home, "A section inside a section, and its rows, move 18 to the right": 20 at the sides, a coach\'s own section and its rows in line with Spaces', async () => {
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Spring 8-week program');
    expect(padLeft('space-row-c-ann')).toBe(20);
    expect(padLeft('space-section-spaces')).toBe(20);
    expect(padLeft('space-section-s-spring')).toBe(20);
    expect(padLeft('space-row-c-program')).toBe(20);
    expect(padLeft('space-section-s-weekly')).toBe(38);
    expect(padLeft('space-row-c-week1')).toBe(38);
    expect(padLeft('space-row-c-food')).toBe(20);
    expect(padLeft('space-row-c-morning')).toBe(20);
    expect(padLeft('space-row-coach')).toBe(20);
  });

  it('c01: a folded section shows and says "{n} new" for the spaces under it, and opens again to its rows', async () => {
    await mount(<CommunityHomeScreen />);
    const weekly = await screen.findByTestId('space-section-s-weekly');
    expect(within(weekly).queryByText('2 new')).toBeNull();
    await fireEvent.press(weekly);
    expect(screen.queryByTestId('space-row-c-week1')).toBeNull();
    expect(screen.queryByTestId('space-row-c-week2')).toBeNull();
    const folded = screen.getByTestId('space-section-s-weekly');
    expect(within(folded).getByText('2 new')).toBeTruthy();
    expect(folded.props.accessibilityLabel).toBe('Weekly check-ins, 2 new');
    expect(folded.props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }));
    // Its neighbours stay.
    expect(screen.getByTestId('space-row-c-food')).toBeTruthy();
    await fireEvent.press(folded);
    expect(screen.getByTestId('space-row-c-week2')).toBeTruthy();
    expect(within(screen.getByTestId('space-section-s-weekly')).queryByText('2 new')).toBeNull();
    // A folded outer section counts its inner sections too; one with nothing new shows no count.
    await fireEvent.press(screen.getByTestId('space-section-s-spring'));
    expect(within(screen.getByTestId('space-section-s-spring')).getByText('2 new')).toBeTruthy();
    expect(screen.queryByTestId('space-section-s-weekly')).toBeNull();
    await fireEvent.press(screen.getByTestId('space-section-s-open'));
    expect(screen.getByTestId('space-section-s-open').props.accessibilityLabel).toBe('Open to all');
    expect(within(screen.getByTestId('space-section-s-open')).queryByText(/new$/)).toBeNull();
  });

  it('c01: a folded section\'s count over 99 reads 99+ new, like a row\'s badge', async () => {
    mockRows = DRAWN().map((r) => (r.id === 'c-week1' ? { ...r, unread_count: 99 } : r));
    await mount(<CommunityHomeScreen />);
    await fireEvent.press(await screen.findByTestId('space-section-s-weekly'));
    expect(within(screen.getByTestId('space-section-s-weekly')).getByText('99+ new')).toBeTruthy();
    expect(screen.getByTestId('space-section-s-weekly').props.accessibilityLabel).toBe('Weekly check-ins, 99+ new');
  });

  it('the row\'s rule: a space inside a section she cannot see sits at the top level, under Spaces, in the coach\'s order', async () => {
    // The server sent no "Coaches only" section (hidden from her), but the space inside it is open to her.
    mockRows = [...DRAWN(), row('c-qa', 'Live Q&A', 's-hidden', 2, { unread_count: 1 })];
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Live Q&A');
    expect(rowKeys().slice(0, 5)).toEqual(['space-row-c-ann', 'space-row-c-every', 'space-row-c-qa', 'space-row-c-week3', 'space-row-leaderboard']);
    expect(padLeft('space-row-c-qa')).toBe(20);
    expect(screen.getByLabelText('Live Q&A, 1 new')).toBeTruthy();
  });

  it('a section with no space she can see draws no header; a space she left stays under Spaces you left, not in its section', async () => {
    mockRows = [
      ...DRAWN().map((r) => (r.id === 'c-morning' ? { ...r, left_at: '2026-11-30T16:00:00.000Z' } : r)),
      section('s-soon', 'Coming soon', null, 6),
    ];
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Spaces you left');
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-s-spring', 'space-section-s-weekly', 'space-section-dms', 'space-section-left']);
    expect(screen.queryByText('Open to all')).toBeNull();
    expect(screen.queryByText('Coming soon')).toBeNull();
    expect(screen.getByTestId('space-row-c-morning-join')).toBeTruthy();
    expect(padLeft('space-row-c-morning')).toBe(20);
  });

  it('an older server (no parent_id or sort_order) keeps today\'s flat Spaces in the server\'s order and draws no section header', async () => {
    mockRows = DRAWN().map(({ parent_id: _p, sort_order: _s, ...r }) => r);
    await mount(<CommunityHomeScreen />);
    await screen.findByText('Everyone');
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-dms']);
    expect(rowKeys()).toEqual([
      'space-row-c-week3', 'space-row-c-food', 'space-row-c-week2', 'space-row-c-every', 'space-row-c-morning', 'space-row-c-week1', 'space-row-c-program', 'space-row-c-ann',
      'space-row-leaderboard', 'space-row-coach',
    ]);
  });

  it('a row inside a section opens its space chat, as any space row', async () => {
    await mount(<CommunityHomeScreen />);
    await fireEvent.press(await screen.findByTestId('space-row-c-week2'));
    expect(mockNavigate).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: 'c-week2' });
  });
});

describe('COMMUNITY-TREE-LAYERS-M drawer (x1): the same tree, and Jump finds spaces inside sections', () => {
  const openDrawer = async () => {
    await mount(<SpaceListButton />);
    await fireEvent.press(screen.getByTestId('space-list-open'));
    await screen.findByText('Spring 8-week program');
  };

  it('x1: the drawer draws the coach\'s sections and nesting from the same read, the open space marked', async () => {
    await openDrawer();
    expect(sectionKeys()).toEqual(['space-section-spaces', 'space-section-s-spring', 'space-section-s-weekly', 'space-section-s-open', 'space-section-dms']);
    expect(padLeft('space-row-c-week1')).toBe(34); // the drawer's sides are 16 (client_5_drawer)
    expect(screen.getByTestId('space-row-c-every').props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    expect(client.getQueryCache().findAll({ queryKey: ['community', 'cohorts'] })).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('space-row-c-week1'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('CommunitySpaceChat', { cohortId: 'c-week1' }));
  });

  it('x1: Jump keeps a match inside a section under its section headers, and a section\'s own name keeps all of it', async () => {
    await openDrawer();
    await act(async () => { fireEvent.changeText(screen.getByTestId('space-list-jump'), 'week 2'); });
    expect(sectionKeys()).toEqual(['space-section-s-spring', 'space-section-s-weekly']);
    expect(rowKeys()).toEqual(['space-row-c-week2']);
    await act(async () => { fireEvent.changeText(screen.getByTestId('space-list-jump'), 'week 3'); });
    expect(sectionKeys()).toEqual(['space-section-spaces']);
    expect(rowKeys()).toEqual(['space-row-c-week3']);
    await act(async () => { fireEvent.changeText(screen.getByTestId('space-list-jump'), 'spring'); });
    expect(sectionKeys()).toEqual(['space-section-s-spring', 'space-section-s-weekly']);
    expect(rowKeys()).toEqual(['space-row-c-program', 'space-row-c-week1', 'space-row-c-week2', 'space-row-c-food']);
  });
});

describe('COMMUNITY-TREE-LAYERS-M the wire: parent_id and sort_order on GET /community/cohorts', () => {
  it('the space list keeps parent_id and sort_order, and a bad value is dropped without failing the list', async () => {
    const { communityApi } = jest.requireActual('../../../api/communityApi') as typeof import('../../../api/communityApi');
    const ws = '00000001-0000-4000-8000-000000000000';
    const id = (n: number) => `00000002-0000-4000-8000-00000000000${n}`;
    mockApi.get.mockResolvedValueOnce({ data: { feature_flag_state: 'enabled', cohorts: [
      { ...row(id(1), 'Spring 8-week program', null, 2, { kind: 'section' }), workspace_id: ws },
      { ...row(id(2), 'Program chat', id(1), 0), workspace_id: ws },
      { ...row(id(3), 'Week 3', 'not-a-section' as never, 4), workspace_id: ws, parent_id: 7, sort_order: 'last' },
    ] } });
    const list = await communityApi.getCohorts({ includeLeft: true });
    expect(list.cohorts.map((c) => [c.name, c.parent_id, c.sort_order])).toEqual([
      ['Spring 8-week program', null, 2],
      ['Program chat', id(1), 0],
      ['Week 3', undefined, undefined],
    ]);
  });
});
