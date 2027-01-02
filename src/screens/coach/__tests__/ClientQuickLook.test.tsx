/**
 * QUICK-LOOK-M (owner #CABO-E70, idea 8): in the real lookup, each row of the quick look opens its place on the client's
 * page, a wide button opens the whole page, and Message says how many new messages wait, only when that is known.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { CommonActions, StackRouter } from '@react-navigation/native';

const mockGetClients = jest.fn();
const mockCache = new Map<string, string>();
const mockUnread = jest.fn();
let mockBlockedIds: string[] = [];
jest.mock('../../../services/api', () => ({
  coachApi: {
    getClients: (...args: unknown[]) => mockGetClients(...args),
    getUnreadCounts: () => mockUnread(),
    getClientSummary: async () => ({ data: {} }),
    getClientCheckIns: async () => ({ data: [] }),
    getClientWeek: async () => ({ data: { week_start: '2026-11-02', today: '2026-11-04', shared: true, assignments: [] } }),
  },
}));
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getStringAsync: async (key: string) => mockCache.get(key),
    set: async (key: string, value: string) => void mockCache.set(key, value),
  },
  prefsStorage: { getString: () => undefined },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'coach-look', role: 'coach' }),
}));
jest.mock('../../../hooks/useMacros', () => ({
  useMacros: () => ({ formatWeight: (value: number) => `${value} lb` }),
  useCurrentMacrosForClient: () => ({ isSuccess: true, data: null }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../home-v11/blockList', () => ({
  ...jest.requireActual('../home-v11/blockList'),
  useCoachBlockList: () => ({ known: true, blockedIds: mockBlockedIds }),
}));
jest.mock('../home-v11/DraftSheets', () => ({ HomeSheet: () => null }));
jest.mock('../../../theme/ThemeProvider', () => {
  const flat = new Proxy({}, { get: () => '#000000' });
  const anyColor = new Proxy({}, { get: (_t, key) => key === 'surface' || key === 'data' ? flat : '#000000' });
  return { useTheme: () => ({ colors: anyColor, semanticColors: anyColor }) };
});
jest.mock('../../../components/HapticPressable', () => jest.requireActual('react-native').Pressable);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock('../../../ui', () => ({
  Overline: jest.requireActual('react-native').Text,
  useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../ui/states/QuietStates', () => ({
  QuietLoading: () => null, QuietError: () => null,
}));
jest.mock('../../../ui/empty-states', () => ({ EmptyStateNoResults: () => null }));
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../navigation/coachLanding', () => ({ coachLandingTab: () => 'ClientsStack' }));

import ClientLookupScreen from '../lookup/ClientLookupScreen';
import { useCoachStore } from '../../../store/coachStore';

const ID = 'look-c1';
const navigate = jest.fn();
const nav = {
  navigate, setParams: jest.fn(), isFocused: () => true,
  addListener: () => () => undefined,
  getParent: () => ({ navigate, addListener: () => () => undefined }),
} as never;

beforeEach(() => {
  jest.clearAllMocks();
  mockCache.clear();
  mockBlockedIds = [];
  useCoachStore.getState().reset();
  mockUnread.mockResolvedValue({ data: { total: 2, by_client: { [ID]: 2 }, closed_client_ids: [] } });
  mockGetClients.mockResolvedValue({ data: [{
    id: ID, name: 'Jordan Reyes', role: 'student', created_at: '2025-01-01T12:00:00Z',
    activity: { shared: true, last_active_on: null, check_ins_to_review: 1, last_workout_on: null },
  }] });
});

async function look() {
  await fireEvent.press(await screen.findByTestId(`lookup-row-${ID}`));
  await screen.findByTestId('peek-slice-food');
  await act(async () => {});
}

it.each([
  ['Check-ins, 1 to review', 'timeline'],
  ['Workouts, Nothing planned this week', 'workouts'],
  ['Weigh-ins, Nothing logged yet', 'progress'],
  ["Open Jordan's page", undefined],
])('"%s" is one button, and opens the page of the client at %s', async (name, initialTab) => {
  await render(<ClientLookupScreen navigation={nav} />);
  await look();
  await fireEvent.press(screen.getByRole('button', { name }));
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith('ClientDetail', { clientId: ID, clientName: 'Jordan Reyes', ...(initialTab ? { initialTab } : {}) });
  expect(screen.queryByTestId('peek-sheet')).toBeNull();
});

it('"Food, Nothing logged yet" is one button, and opens the food over the page of the client', async () => {
  await render(<ClientLookupScreen navigation={nav} />);
  await look();
  await fireEvent.press(screen.getByRole('button', { name: 'Food, Nothing logged yet' }));
  const client = { clientId: ID, clientName: 'Jordan Reyes' };
  expect(navigate.mock.calls).toEqual([['ClientDetail', client], ['ClientFood', client]]);
  expect(screen.queryByTestId('peek-sheet')).toBeNull();
  // The two on a real stack: one tap, and Back leads from the food to the file, not to the list.
  const stack = StackRouter({});
  const options = { routeNames: ['ClientsList', 'ClientDetail', 'ClientFood'], routeParamList: {}, routeGetIdList: {} };
  let state = stack.getInitialState(options);
  for (const [name, params] of navigate.mock.calls) state = stack.getStateForAction(state, CommonActions.navigate(name, params), options) as typeof state;
  expect(state.routes.map((r) => r.name)).toEqual(['ClientsList', 'ClientDetail', 'ClientFood']);
});

it.each<[string, () => void, string, string | null]>([
  ['two', () => undefined, 'Message Jordan, 2 new messages', '2'],
  ['one', () => mockUnread.mockResolvedValue({ data: { by_client: { [ID]: 1 } } }), 'Message Jordan, 1 new message', '1'],
  ['more than 99', () => mockUnread.mockResolvedValue({ data: { by_client: { [ID]: 140 } } }), 'Message Jordan, 99+ new messages', '99+'],
  ['none', () => mockUnread.mockResolvedValue({ data: { by_client: {} } }), 'Message Jordan', null],
  ['a number that could not be read', () => mockUnread.mockRejectedValue(new Error('offline')), 'Message Jordan', null],
  ['a closed chat', () => { mockBlockedIds = [ID]; }, 'Message Jordan', null],
])('new messages on "Message Jordan": %s', async (_case, set, name, badge) => {
  set();
  await render(<ClientLookupScreen navigation={nav} />);
  await look();
  expect(screen.getByTestId('peek-message').props.accessibilityLabel).toBe(name);
  const drawn = screen.queryByTestId('peek-unread', { includeHiddenElements: true });
  expect(drawn ? within(drawn).getByText(/./, { includeHiddenElements: true }).props.children : null).toBe(badge);
});
