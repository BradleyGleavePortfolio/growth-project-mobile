/**
 * CLIENT-NAME-M, FIX-1095-1 a: the You tab's coach card names the coach from GET /v1/clients/me/coach. The server can
 * save a coach's email address as the name (a Google or Apple sign-up with no name). A coach who loaded with an address
 * or an empty name keeps the card: the "Your coach" overline, the person icon the masthead draws for no name, no name
 * line, and "Message your coach". Never "Your coach did not load": that stays for a read that failed. A real name is
 * unchanged, and a closed coaching chat still hides the button. Mounted with the mocks of YouScreen.c9s1.test.tsx.
 * Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';

const mockParentNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: mockParentNavigate }) }),
  useFocusEffect: jest.fn(),
}));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: new Proxy({}, { get: () => false }) }));
jest.mock('../../../config/healthConnect', () => ({ isAndroidHealthConnectEnabled: () => false }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../components/tutorial/TutorialTarget', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../utils/haptics', () => ({ warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'u1', email: 'jo.lee@example.org', name: 'Jo Lee', role: 'student', coach_id: 'c1' }),
}));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: [] }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (u: string) => mockGet(u) } }));
jest.mock('../../../lib/packagePayment', () => ({
  ...jest.requireActual('../../../lib/packagePayment'),
  listClientPlans: async () => [],
}));
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) };
});
jest.mock('../../../services/authActions', () => ({ prepareSignOutConfirm: jest.fn(), signOut: jest.fn() }));
jest.mock('../../../components/coachless/CoachCodeSheet', () => () => null);

import YouScreen from '../YouScreen';
import { queryClient as client } from '../../../services/queryClient';
import { COACH_CHAT_KEY } from '../../../hooks/useCoachChatClosed';

const NO_NAMES: Array<[string, string]> = [
  ['an address', 'coach.sam@example.org'],
  ['a relay address', 'x7k2q9@privaterelay.example.org'],
  ['an empty name', ''],
];
const NOT_LOADED = 'Your coach did not load. Check the connection and try again.';
const hidden = { includeHiddenElements: true };

async function show(coach: { name: string; avatar_url?: string } | null, closed = false) {
  client.clear();
  mockGet.mockImplementation(async (u: string) => {
    if (u === '/messages?limit=1') return { data: [], headers: closed ? { 'x-conversation-closed': 'blocked_by_them' } : {} };
    if (!coach) throw new Error('offline');
    return { data: { id: 'c1', avatar_url: null, ...coach } };
  });
  const view = await render(<QueryClientProvider client={client}><YouScreen /></QueryClientProvider>);
  // Both reads have answered: the coach (or the failure), and whether the coaching chat is closed.
  await waitFor(() => {
    expect(client.getQueryState(['you-coach', 'u1', 'c1'])?.status).toBe(coach ? 'success' : 'error');
    expect(client.getQueryData([...COACH_CHAT_KEY, 'c1'])).toBe(closed);
  });
  return view;
}

beforeEach(() => jest.clearAllMocks());
afterAll(() => client.clear()); // the reads' timers end with the file

describe('t1: a coach who loaded with no drawable name keeps the card', () => {
  it.each(NO_NAMES)('%s: "Your coach", the person icon, no name line and "Message your coach"', async (_what, name) => {
    const view = await show({ name });
    const card = within(await view.findByTestId('you-coach'));
    expect(card.getByText('Your coach')).toBeTruthy();
    expect(card.getByTestId('icon-person-outline', hidden)).toBeTruthy();
    // The overline and the button are the card's only words: no name line and no initial.
    expect(card.queryAllByText(/./, hidden).map((t) => t.props.children)).toEqual(['Your coach', 'Message your coach']);
    expect(view.queryByText(/coach\.sam|x7k2q9|@/, hidden)).toBeNull();
    expect(view.queryByText(NOT_LOADED)).toBeNull();
    await fireEvent.press(card.getByText('Message your coach'));
    expect(mockParentNavigate).toHaveBeenLastCalledWith('Home', { screen: 'Messages', initial: false });
  });

  it.each(NO_NAMES)('%s, with the coaching chat closed: the overline and the icon, no button', async (_what, name) => {
    const view = await show({ name }, true);
    const card = within(await view.findByTestId('you-coach'));
    expect(card.queryAllByText(/./, hidden).map((t) => t.props.children)).toEqual(['Your coach']);
    expect(card.getByTestId('icon-person-outline', hidden)).toBeTruthy();
    expect(card.queryByTestId('you-message-coach')).toBeNull();
    expect(view.queryByText(NOT_LOADED)).toBeNull();
  });
});

describe('t1: the longer no-name label fits a small phone', () => {
  // 320 pt wide with 130% text: "Message your coach" is wider than the button, so it takes a second line, never "Message your c...".
  it('the button\'s label may take a second line', async () => {
    const view = await show({ name: NO_NAMES[0][1] });
    expect((await view.findByText('Message your coach')).props.numberOfLines).toBe(2);
  });
});

describe('t3: what stays the same', () => {
  it('a real name: the name, its initial and "Message Sam", no person icon', async () => {
    const view = await show({ name: 'Sam Carter' });
    const card = within(await view.findByTestId('you-coach'));
    expect(card.getByText('Sam Carter')).toBeTruthy();
    expect(card.getByText('S', hidden)).toBeTruthy();
    expect(card.getByText('Message Sam')).toBeTruthy();
    expect(card.queryByTestId('icon-person-outline', hidden)).toBeNull();
  });

  it('a real name with the coaching chat closed: the name, no button', async () => {
    const view = await show({ name: 'Sam Carter' }, true);
    const card = within(await view.findByTestId('you-coach'));
    expect(card.getByText('Sam Carter')).toBeTruthy();
    expect(card.queryByTestId('you-message-coach')).toBeNull();
  });

  it('a coach read that failed still says so', async () => {
    const view = await show(null);
    expect(await view.findByText(NOT_LOADED)).toBeTruthy();
    expect(view.queryByTestId('you-coach')).toBeNull();
  });
});
