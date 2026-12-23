/**
 * LEARN-SOON-M (the owner's word #203-E194, D102: "lets leave learn as a "coming soon" in v1"). No coach can write a
 * lesson yet, so in the store build (classroom on, learnHub off) the last row under Spaces says that Learn comes and
 * goes nowhere, on Community Home and in the space list; with learnHub on it is the Classroom row again. Every case says
 * both switches itself. Where the words stand is measured by the phone's own layout engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dimensions, StyleSheet } from 'react-native';
import { forestPop as fp } from '../../../theme/tokens';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.setTimeout(300000); // the first layout compiles the engine

jest.mock('../SpaceTree', () => jest.requireActual('../SpaceTree.mut8labelcaponly.test'));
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
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size, ...rest }: { name: string; size: number }) => {
    const { View } = jest.requireActual('react-native');
    return <View {...rest} testID={`sign-${name}`} style={{ width: size, height: size }} />;
  },
}));
let mockCoach: string | null = 'coach-1';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', coach_id: mockCoach }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true })); // the list stands still, so it can be laid out
const mockFlags: Record<string, boolean> = {};
jest.mock('../../../config/featureFlags', () => ({ get featureFlags() { return mockFlags; } }));
const mockBuzz = jest.fn();
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => mockBuzz }) }));
const mockApi = { get: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../screens/community/CommunityChallengesScreen', () => () => null);
let mockChat = { known: true, closed: false };
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => mockChat }));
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
const PLACES: Array<[string, (flags: Record<string, boolean>) => Promise<void>, { quiet: string; sign: string; name: string }]> = [
  ['Community Home', async (flags) => {
    Object.assign(mockFlags, { communitySpaceChat: true }, flags);
    await mount(<CommunityHomeScreen />);
    await waitFor(() => expect(screen.getByTestId('community-home-list')).toBeTruthy());
    await settled();
  }, { quiet: fp.brand400, sign: fp.forest, name: fp.ink }],
  ['the space list', async (flags) => {
    Object.assign(mockFlags, { communitySpaceChat: true }, flags);
    await mount(<SpaceListButton />);
    await fireEvent.press(screen.getByTestId('space-list-open'));
    await settled();
  }, { quiet: fp.onDeepMuted, sign: fp.onDeepMuted, name: fp.onDeep }],
];
const rowKeys = () => screen.queryAllByTestId(/^space-row-(?!.*-badge$)/).map((n) => String(n.props.testID).slice('space-row-'.length));
const style = (n: { props: Record<string, unknown> }) => (StyleSheet.flatten(n.props.style as object) ?? {}) as Record<string, unknown>;
const signIn = (row: string, name: string) => within(screen.getByTestId(`space-row-${row}`)).getByTestId(`sign-${name}`, { includeHiddenElements: true });
const pill = (row: string, words: string) => {
  const text = within(screen.getByTestId(`space-row-${row}`)).getByText(words);
  return { color: style(text).color, ground: style(text.parent!).backgroundColor };
};
const tree = () => { const all = screen.toJSON() as unknown as Part; return all.type ? [all] : (all.children as Part[]); };
/** What a screen reader stops at, in its order: the part's testID, its role, and its label or its words. */
const stops = (part: Part | string): Array<[unknown, unknown, unknown]> => {
  if (typeof part === 'string' || part.props.accessibilityElementsHidden) return [];
  const { testID, accessibilityRole, accessibilityLabel, accessible } = part.props;
  if (accessible || part.type === 'Text') return [[testID, accessibilityRole, accessibilityLabel]];
  return (part.children ?? []).flatMap(stops);
};

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
  mockCoach = 'coach-1';
  mockChat = { known: true, closed: false };
  mockRows = [space('c-ann', 'Announcements', { kind: 'announcement' }), space('c-every', 'Everyone', { unread_count: 3 })];
  mockLocked = [];
  mockApi.get.mockImplementation(async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 0 } : { name: 'Sam Carter' } }));
});
afterEach(() => client?.clear());

describe.each(PLACES)('mut8labelcaponly %s', (place, open, { quiet, sign, name }) => {
  const list = place === 'the space list';

  it('a: the store build shows Learn, Coming soon, last under Spaces with the book sign, and nothing says Classroom', async () => {
    await open(STORE);
    expect(rowKeys()).toEqual(['c-ann', 'c-every', 'leaderboard', 'learn', 'coach']);
    const row = within(screen.getByTestId('space-row-learn'));
    expect([row.getByText('Learn'), row.getByText('Coming soon'), signIn('learn', 'book-outline')].every(Boolean)).toBe(true);
    expect(JSON.stringify(tree().map((t) => t.children))).not.toMatch(/classroom|lesson/i);
    expect(screen.getAllByText('Coming soon')).toHaveLength(1);
  });

  it('b: ten taps and a long press do nothing: no page, no buzz, no read, no change; it takes no touch', async () => {
    await open(STORE);
    const row = screen.getByTestId('space-row-learn');
    const [before, reads] = [JSON.stringify(tree()), mockApi.get.mock.calls.length];
    mockBuzz.mockClear();
    for (let i = 0; i < 10; i += 1) await fireEvent.press(row);
    await fireEvent(row, 'longPress');
    await act(async () => { await new Promise((done) => setTimeout(done, 400)); }); // longer than the list takes to close
    expect([mockNavigate, mockReplace, mockBuzz].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    expect(mockApi.get.mock.calls.length).toBe(reads);
    expect(JSON.stringify(tree()) === before).toBe(true);
    expect(Object.entries(row.props).filter(([k, v]) => typeof v === 'function' || (k === 'focusable' && v)).map(([k]) => k)).toEqual([]);
  });

  it('b: a screen reader meets one item, "Learn, Coming soon", as text; every other stop is as before', async () => {
    await open(STORE);
    const all = tree().flatMap(stops);
    const at = all.findIndex(([id]) => id === 'space-section-spaces');
    expect(all.slice(at, at + 7).map(([id, role]) => [id, role])).toEqual([
      ['space-section-spaces', 'button'], ['space-row-c-ann', 'button'], ['space-row-c-every', 'button'], ['space-row-leaderboard', 'button'],
      ['space-row-learn', 'text'], ['space-section-dms', 'button'], ['space-row-coach', 'button'],
    ]);
    expect(all.find(([id]) => id === 'space-row-learn')?.[2]).toBe('Learn, Coming soon');
    expect(screen.queryByRole('button', { name: /learn/i })).toBeNull();
  });

  it('c: name and sign stand in the quiet colour of the tree, the label in the colours the label Private has', async () => {
    await open(STORE);
    expect([style(screen.getByText('Learn')).color, signIn('learn', 'book-outline').props.color]).toEqual([quiet, quiet]);
    expect(pill('learn', 'Coming soon')).toEqual(pill('leaderboard', 'Private'));
    // A row that opens keeps its own colours.
    expect([style(screen.getByText('Announcements')).color, signIn('c-ann', 'megaphone-outline').props.color]).toEqual([name, sign]);
  });

  it('e: with learnHub on it is the Classroom row, a button that opens its page, and nothing says Learn', async () => {
    await open(READY);
    expect(rowKeys()).toEqual(['c-ann', 'c-every', 'leaderboard', 'classroom', 'coach']);
    const row = screen.getByTestId('space-row-classroom');
    expect([row.props.accessibilityRole, row.props.accessibilityLabel]).toEqual(['button', 'Classroom']);
    expect([style(within(row).getByText('Classroom')).color, signIn('classroom', 'book-outline').props.color]).toEqual([name, sign]);
    expect([screen.queryByText('Learn'), screen.queryByText('Coming soon')]).toEqual([null, null]);
    mockBuzz.mockClear();
    await fireEvent.press(row);
    expect([mockNavigate.mock.calls, mockBuzz.mock.calls.length]).toEqual([[['CommunityClassroom']], 1]);
  });

  it.each([false, true])('e: with the classroom off there is neither row, learnHub %s', async (learnHub) => {
    await open({ communityClassroom: false, learnHub });
    expect(rowKeys()).toEqual(['c-ann', 'c-every', 'leaderboard', 'coach']);
  });

  it('f: a space the coach named Learn is a button that opens its chat; the other rows and the count stay', async () => {
    mockRows.push(space('c-learn', 'Learn'));
    await open(STORE);
    const own = screen.getByTestId('space-row-c-learn');
    expect([own.props.accessibilityRole, own.props.accessibilityLabel, style(within(own).getByText('Learn')).color]).toEqual(['button', 'Learn', name]);
    expect(within(screen.getByTestId('space-row-c-every-badge')).getByText('3')).toBeTruthy();
    expect(within(screen.getByTestId('space-row-leaderboard')).getByText('Private').props.maxFontSizeMultiplier).toBeUndefined();
    await fireEvent.press(own);
    expect((list ? mockReplace : mockNavigate).mock.calls).toEqual([['CommunitySpaceChat', { cohortId: 'c-learn' }]]);
  });

  it('f: a locked space opens in place, a folded section hides its rows, and a closed coach chat takes only the coach away', async () => {
    mockLocked = [{ id: 'l-1', name: 'Small group calls', kind: 'chat', parent_id: null, reason: { kind: 'package', packages: ['12-week plan'] } }];
    mockRows.push(space('s-1', 'Spring', { kind: 'section' }), space('c-in', 'Program chat', { parent_id: 's-1', unread_count: 2 }));
    await open(STORE);
    await fireEvent.press(screen.getByTestId('space-row-l-1'));
    expect(screen.getByTestId('locked-open-l-1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('space-section-s-1'));
    expect(screen.getByTestId('space-section-s-1').props.accessibilityLabel).toBe('Spring, 2 new');
    await fireEvent.press(screen.getByTestId('space-section-spaces'));
    expect(rowKeys()).toEqual(['coach']);
    await screen.unmount();
    mockChat = { known: true, closed: true };
    await open(STORE);
    expect(rowKeys().filter((k) => k !== 'learn' && k !== 'classroom')).toEqual(['c-ann', 'c-every', 'leaderboard', 'c-in']);
  });

  it('a: with no coach and no space the row still stands alone under Spaces, and reading again keeps it', async () => {
    [mockCoach, mockRows] = [null, []];
    await open(STORE);
    expect(rowKeys()).toEqual(['learn']);
    mockRows = [space('c-new', 'Morning Mobility')];
    await act(async () => { await client.invalidateQueries(); });
    await settled();
    expect(rowKeys()).toEqual(['c-new', 'learn']);
  });

  it.each([320, 360, 375, 390])('g: %i wide, at every size of text, Learn and Coming soon stand whole on one line inside the row', async (width) => {
    const wrong: string[] = [];
    mockRows.push(space('c-long', 'Full body strength and conditioning for busy working parents'));
    for (const fontScale of [0.85, 1, 1.3, 1.5, 2, 3.1]) {
      const phone = { width, height: 844, scale: 3, fontScale };
      Dimensions.set({ window: phone, screen: phone });
      await open(STORE);
      expect(screen.getByTestId('space-row-learn')).toBeTruthy();
      const all = onPhone(tree(), phone);
      const row = all.find((p) => p.part.props.testID === 'space-row-learn')!;
      const inside = all.slice(all.indexOf(row) + 1);
      const [learn, soon] = ['Learn', 'Coming soon'].map((words) => inside.find((p) => p.part.type === 'Text' && p.part.children?.[0] === words)!);
      const label = inside[inside.indexOf(soon) - 1];
      const ends = (p: Placed) => p.x + p.width;
      const at = `${fontScale * 100} percent`;
      for (const p of [learn, soon]) {
        // The same words with all the room they want: that wide and one line high.
        const free = { ...p.part, props: { ...p.part.props, style: [p.part.props.style, { flex: 0 }] } };
        const want = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [free] }], { ...phone, width: 2000 })[2];
        if (p.width < want.width - 0.34) wrong.push(`${at}: ${p.part.children?.[0]} has ${p.width} of ${want.width}`);
        if (Math.abs(p.height - want.height) > 0.34) wrong.push(`${at}: ${p.part.children?.[0]} is ${p.height} high, a line is ${want.height}`);
      }
      const panel = list ? Math.min(width * 0.86, 360) : width;
      if (ends(learn) + 12 > label.x + 0.34 || ends(label) > panel - 16 + 0.34) wrong.push(`${at}: the label stands at ${label.x} to ${ends(label)} of ${panel}`);
      // The row stands as the row above it does: the same edges, no lower.
      const above = all.find((p) => p.part.props.testID === 'space-row-leaderboard')!;
      if (row.x !== above.x || row.width !== above.width || row.height < 48) wrong.push(`${at}: the row is ${row.x} ${row.width} ${row.height}`);
      await screen.unmount();
    }
    expect(wrong).toEqual([]);
  });
});

it('mut8labelcaponly d: in the space list a tap on Learn leaves the list open, another space opens, a tap beside the list closes it, and Jump finds it', async () => {
  const openList = PLACES[1][1];
  await openList(STORE);
  await fireEvent.changeText(screen.getByTestId('space-list-jump'), 'LEARN');
  expect(rowKeys()).toEqual(['learn']);
  await fireEvent.changeText(screen.getByTestId('space-list-jump'), '');
  await fireEvent.press(screen.getByTestId('space-row-learn'));
  await act(async () => { await new Promise((done) => setTimeout(done, 400)); });
  expect(screen.getByTestId('space-list')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('space-row-c-ann'));
  expect(mockReplace.mock.calls).toEqual([['CommunitySpaceChat', { cohortId: 'c-ann' }]]);
  await waitFor(() => expect(screen.queryByTestId('space-list')).toBeNull());
  await fireEvent.press(screen.getByTestId('space-list-open'));
  await fireEvent.press(screen.getByTestId('space-list-scrim', { includeHiddenElements: true })); // a screen reader stays in the list
  await waitFor(() => expect(screen.queryByTestId('space-list')).toBeNull());
});
