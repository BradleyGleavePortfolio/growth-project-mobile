/**
 * LEARN-SOON-M (the owner's word #203-E216, D126 option 1): version 1 has no row for Learn. No coach can write a lesson
 * yet, so in the store build (classroom on, learnHub off) neither Community Home nor the space list names Learn or
 * Classroom; the Classroom row comes with learnHub. Every case says both switches itself.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../SpaceTree', () => jest.requireActual('../SpaceTree.mut1classroomalone.test'));
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace, goBack: jest.fn() }),
  useRoute: () => ({ params: { cohortId: 'c-every' } }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
const mockBuzz = jest.fn();
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => mockBuzz }) }));
const mockApi = { get: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
let mockRows: Array<Record<string, unknown>> = [];
let mockLocked: Array<Record<string, unknown>> = [];
jest.mock('../../../hooks/useCommunity', () => {
  const { useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1' }, isLoading: false, isError: false }),
    useCommunityCohorts: () => useQuery({ queryKey: ['community', 'cohorts'], queryFn: async () => ({ cohorts: mockRows.map((r) => ({ ...r })), locked: mockLocked }) }),
    useCommunityWorkspace: () => ({ data: { name: "Sam's Strength Club" } }),
    communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
  };
});

const CommunityHomeScreen = require('../../../screens/community/CommunityHomeScreen').default as React.ComponentType;
const { SpaceListButton } = require('../SpaceDrawer') as typeof import('../SpaceDrawer');

const space = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, kind: 'chat', parent_id: null, ...extra });
const STORE = { communityClassroom: true, learnHub: false }; // the store build
const READY = { communityClassroom: true, learnHub: true };
let client: QueryClient;
const mount = async (ui: React.ReactElement) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};
/** Every read is answered, and the answer is drawn (the query library tells the page one turn later). */
const settled = async () => {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
};
const PLACES: Array<[string, (flags: Record<string, boolean>) => Promise<void>]> = [
  ['Community Home', async (flags) => {
    Object.assign(mockFlags, { communitySpaceChat: true }, flags);
    await mount(<CommunityHomeScreen />);
    await waitFor(() => expect(screen.getByTestId('community-home-list')).toBeTruthy());
    await settled();
  }],
  ['the space list', async (flags) => {
    Object.assign(mockFlags, { communitySpaceChat: true }, flags);
    await mount(<SpaceListButton />);
    await fireEvent.press(screen.getByTestId('space-list-open'));
    await settled();
  }],
];
type Node = { props: Record<string, unknown>; children: ReadonlyArray<Node | string> };
const words = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(words).join(''));
/** Every header, row and count in the order they are drawn: testID, role, what is spoken and what is read. */
const drawn = () => (screen.getAllByTestId(/^space-(row|section)-/) as unknown as Node[])
  .map((n) => [n.props.testID, n.props.accessibilityRole, n.props.accessibilityLabel, words(n)]);
const rowKeys = () => screen.queryAllByTestId(/^space-row-(?!.*-badge$)/).map((n) => String(n.props.testID).slice('space-row-'.length));

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  mockRows = [
    space('c-ann', 'Announcements', { kind: 'announcement' }), space('c-every', 'Everyone', { unread_count: 3 }),
    space('s-1', 'Spring', { kind: 'section' }), space('c-in', 'Program chat', { parent_id: 's-1', unread_count: 2 }),
  ];
  mockLocked = [{ id: 'l-1', name: 'Small group calls', kind: 'chat', parent_id: null, reason: { kind: 'package', packages: ['12-week plan'] } }];
  mockApi.get.mockImplementation(async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 4 } : { name: 'Sam Carter' } }));
});
afterEach(() => client?.clear());

describe.each(PLACES)('mut1classroomalone %s', (place, open) => {
  it('a: the store build names neither Learn, Classroom nor Coming soon, and draws every other row as before', async () => {
    await open(STORE);
    expect(rowKeys()).toEqual(['c-ann', 'c-every', 'l-1', 'leaderboard', 'c-in', 'coach']);
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/learn|classroom|lesson|coming\s+soon/i);
    const store = drawn();
    await screen.unmount();
    await open(READY);
    // The same headers, rows, counts and order as with both switches on, but for the one row.
    expect(store).toEqual(drawn().filter(([id]) => id !== 'space-row-classroom'));
  });

  it('b: with both switches on Classroom stands last under Spaces, a button that opens its page', async () => {
    await open(READY);
    expect(rowKeys()).toEqual(['c-ann', 'c-every', 'l-1', 'leaderboard', 'classroom', 'c-in', 'coach']);
    const row = screen.getByTestId('space-row-classroom');
    expect([row.props.accessibilityRole, row.props.accessibilityLabel]).toEqual(['button', 'Classroom']);
    mockBuzz.mockClear();
    await fireEvent.press(row);
    expect([mockNavigate.mock.calls, mockBuzz.mock.calls.length]).toEqual([[['CommunityClassroom']], 1]);
  });

  it.each([false, true])('c: with the classroom off there is no row, learnHub %s', async (learnHub) => {
    await open({ communityClassroom: false, learnHub });
    expect(rowKeys()).toEqual(['c-ann', 'c-every', 'l-1', 'leaderboard', 'c-in', 'coach']);
  });

  it('d: a space of the coach named Learn is a button that opens its chat', async () => {
    mockRows.push(space('c-learn', 'Learn'));
    await open(STORE);
    const own = screen.getByTestId('space-row-c-learn');
    expect([own.props.accessibilityRole, own.props.accessibilityLabel]).toEqual(['button', 'Learn']);
    await fireEvent.press(own);
    expect((place === 'the space list' ? mockReplace : mockNavigate).mock.calls).toEqual([['CommunitySpaceChat', { cohortId: 'c-learn' }]]);
  });
});

it('mut1classroomalone e: Jump finds no Learn and no Classroom in the space list of the store build', async () => {
  await PLACES[1][1](STORE);
  for (const words of ['learn', 'class', 'coming']) {
    await fireEvent.changeText(screen.getByTestId('space-list-jump'), words);
    expect(rowKeys()).toEqual([]);
  }
});
