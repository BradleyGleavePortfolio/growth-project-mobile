/** LAST-MENDS-6: a nudge that was sent leaves its trace on the client's row, for the rest of that day. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import ClientLookupScreen from '../lookup/ClientLookupScreen';
import { useCoachStore } from '../../../store/coachStore';
import { bucketDateLocal } from '../../../utils/date';

let mockCoach = 'coach-a';
const mockNavigate = jest.fn();
const mockSend = jest.fn(async () => ({}));
const jordan = { id: 'c1', firstName: 'Jordan', lastName: 'Reyes', status: 'active', createdAt: '2026-08-14T10:00:00.000Z', activity: { lastActiveOn: '2026-10-20', checkInsToReview: 0 } };
// Fifteen clients turn the lookup search-first, where each result row carries its own bell.
const others = Array.from({ length: 14 }, (_, i) => ({ ...jordan, id: `o${i}`, firstName: 'Sam', lastName: `Other${i}` }));
const mockUnread = jest.fn();
const mockCache = new Map<string, string>();
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, role: 'coach' }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async () => ({ data: { users: [] } }) },
  coachApi: {
    getUnreadCounts: () => mockUnread(),
    getClients: async () => ({ data: [] }),
    getClientSummary: async () => ({ data: {} }),
    getClientCheckIns: async () => ({ data: [] }),
    getClientWeek: async () => ({ data: { week_start: '2026-11-02', today: '2026-11-05', assignments: [] } }),
    sendNudge: (...args: any[]) => (mockSend as any)(...args),
  },
}));
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getStringAsync: async (key: string) => mockCache.get(key),
    set: async (key: string, value: string) => void mockCache.set(key, value),
  },
  prefsStorage: { getString: () => undefined },
}));
jest.mock('../../../hooks/useMacros', () => ({
  useMacros: () => ({ formatWeight: (value: number) => `${value} lb` }),
  useCurrentMacrosForClient: () => ({ isSuccess: true, data: null }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../home-v11/blockList', () => ({
  ...jest.requireActual('../home-v11/blockList'),
  useCoachBlockList: () => ({ known: true, blockedIds: [] }),
}));
jest.mock('../home-v11/DraftSheets', () => ({ HomeSheet: () => null }));
jest.mock('../../../theme/ThemeProvider', () => {
  const flat = new Proxy({}, { get: () => '#000000' });
  const colors = new Proxy({}, { get: (_t, key) => key === 'surface' || key === 'data' ? flat : '#000000' });
  return { useTheme: () => ({ colors, semanticColors: colors }) };
});
jest.mock('../../../components/HapticPressable', () => jest.requireActual('react-native').Pressable);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: {
  selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(),
} }));
jest.mock('../../../ui', () => ({
  Overline: jest.requireActual('react-native').Text,
  useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../ui/states/QuietStates', () => ({ QuietLoading: () => null, QuietError: () => null }));
jest.mock('../../../ui/empty-states', () => ({ EmptyStateNoResults: () => null }));
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../navigation/coachLanding', () => ({ coachLandingTab: () => 'ClientsStack' }));

jest.mock('../command-center/coachHomeSources', () => ({ readOpenAlerts: async () => [] }));

const nav = {
  navigate: mockNavigate, setParams: jest.fn(), isFocused: () => true,
  addListener: () => () => undefined,
  getParent: () => ({ navigate: mockNavigate, addListener: () => () => undefined }),
} as never;

const needs = { key: 'k', name: 'ClientsList', params: { view: 'needs' } } as never;
const KEY = (coach: string) => `coach_nudged_today:${coach}`;
async function open(coach: string, route?: never) {
  mockCoach = coach;
  useCoachStore.setState({
    clients: (route ? [jordan, { ...jordan, id: 'c2', firstName: 'Maya', lastName: 'Ortiz' }] : [jordan, ...others]) as never,
    filterStatus: 'active', isLoading: false, loadError: null, loadClients: jest.fn(async () => undefined),
  });
  mockUnread.mockResolvedValue({ data: { total: 0, by_client: {}, closed_client_ids: [] } });
  const view = await render(<ClientLookupScreen navigation={nav} route={route} />);
  await waitFor(() => expect(view.queryByTestId(route ? 'needs-row-c1' : 'lookup-az-c1')).toBeTruthy());
  await act(async () => undefined);
  return view;
}
type V = Awaited<ReturnType<typeof open>>;
const send = async (view: V) => {
  // A form that opens with a sentence picked has no title to write.
  const title = view.queryByLabelText('Nudge title');
  if (title) {
    await fireEvent.changeText(title, 'Check in');
    await fireEvent.changeText(view.getByLabelText('Nudge message'), 'How are you doing?');
  }
  await fireEvent.press(view.getByText('Send'));
  await act(async () => undefined);
};

beforeEach(() => { jest.clearAllMocks(); mockCache.clear(); mockSend.mockResolvedValue({}); });

it('Needs you: a sent nudge leaves "Nudged today" on its own row only, is kept for a new start, and the row can be nudged again', async () => {
  const view = await open('coach-a', needs);
  await fireEvent.press(view.getByTestId('needs-act-c1'));
  mockSend.mockRejectedValueOnce(new Error('offline'));
  await send(view);
  expect(view.queryByText('Nudged today')).toBeNull(); // nothing went out
  await send(view);
  expect(view.getAllByText('Nudged today')).toHaveLength(1);
  expect(view.getByTestId('needs-row-c1').props.accessibilityLabel).toMatch(/Nudged today$/);
  expect(view.getByTestId('needs-act-c1')).toBeTruthy();
  expect(JSON.parse(mockCache.get(KEY('coach-a')) ?? 'null')).toEqual({ day: bucketDateLocal(new Date()), ids: ['c1'] });
});

it('the lookup row says it too', async () => {
  const view = await open('coach-b');
  await fireEvent.changeText(view.getByTestId('lookup-search'), 'jordan');
  await fireEvent.press(view.getByTestId('lookup-nudge-c1'));
  await send(view);
  expect(view.getByText('Nudged today')).toBeTruthy();
});

it('after a new start of the app today\'s nudges are there again; yesterday\'s and another coach\'s are not', async () => {
  mockCache.set(KEY('coach-c'), JSON.stringify({ day: bucketDateLocal(new Date()), ids: ['c2'] }));
  mockCache.set(KEY('coach-d'), JSON.stringify({ day: '2026-10-20', ids: ['c2'] }));
  const view = await open('coach-c', needs);
  expect(view.getByTestId('needs-row-c2').props.accessibilityLabel).toMatch(/Nudged today$/);
  expect(view.getAllByText('Nudged today')).toHaveLength(1);
  view.unmount();
  expect((await open('coach-d', needs)).queryByText('Nudged today')).toBeNull();
});
