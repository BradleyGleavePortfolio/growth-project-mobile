/**
 * CLIENT-NAME-M (t1, t3): the habits ring names the client's coach from GET /scheduling/my-coaches (the empty
 * masthead, "Ask {coach} for habits" and a tile's "{coach} added"). A coach whose saved name is an email address gets
 * the ring's own no-name drawing: those lines are left out, as for a coach with no name. A real name is unchanged.
 * Mounted as HabitsRing.test.tsx mounts it. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HabitsScreen from '../../HabitsScreen';

const mockGetAll = jest.fn();
const mockGet = jest.fn();
let mockCoachName = 'Sam Rivera';
const mockNav = { navigate: jest.fn(), setOptions: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  habitsApi: {
    getAll: () => mockGetAll(),
    getLogs: jest.fn(async () => ({ data: [] })),
    create: jest.fn(),
    logHabit: jest.fn(),
    delete: jest.fn(),
  },
  checkInsApi: { list: jest.fn(async () => ({ data: [] })), save: jest.fn() },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1' }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: mockCoachName, timezone: null }] }) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', confirmedActive: true, refreshEntitlement: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useFocusEffect: jest.fn(),
  NavigationContext: require('react').createContext(undefined),
}));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { habitsRing: true, romanCompetencePill: false } }));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getTodayString: () => '2026-10-14' }));
jest.mock('../../../../components/roman/CompetencePill', () => () => null);
jest.mock('../../../../ui/haptics/haptics.service', () => {
  const fns: Record<string | symbol, jest.Mock> = {};
  return { HapticService: new Proxy(fns, { get: (t, k) => (t[k] ??= jest.fn()) }), setHapticsEnabled: jest.fn() };
});
jest.mock('../../../../theme/ThemeProvider', () => {
  const tokens = require('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});
jest.mock('../../../../ui/charts/StyleCMarks', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return {
    SegmentedRing: (p: { label: string; testID?: string; children?: unknown }) =>
      createElement(View, { testID: p.testID, accessible: true, accessibilityLabel: p.label }, p.children),
  };
});

const ADDRESS = 'coach.sam@example.org';
// The drawn tree as text; a prop object met twice (an animated value) is left out, so it can be searched.
const drawn = (tree: unknown) => { const seen = new WeakSet<object>(); return JSON.stringify(tree, (_k, v) => (v && typeof v === 'object' ? (seen.has(v) ? undefined : (seen.add(v), v)) : v)); };
const RELAY = 'x7k2q9@privaterelay.example.org';
const TODAY = '2026-10-14';
const HABIT = {
  id: 'h1', user_id: 'u1', name: 'Drink 8 glasses of water', created_at: '', schedule_kind: 'daily', schedule_days: [],
  logs: [{ id: 'l1', habit_id: 'h1', user_id: 'u1', date: `${TODAY}T00:00:00.000Z`, completed: true }],
  run_days: 12, best_run_days: null, assigned_by_coach_id: 'c1', week: { planned: 7, done: 3 },
};
const SUMMARY = { today: TODAY, days: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ date: `2026-10-${12 + i}`, planned: 1, done: 0 })) };

const mount = async (coachName: string, habits: unknown[]) => {
  mockCoachName = coachName;
  mockGetAll.mockResolvedValue({ data: habits });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const v = await render(<QueryClientProvider client={qc}><HabitsScreen /></QueryClientProvider>);
  await waitFor(() => expect(mockGetAll).toHaveBeenCalled());
  return v;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockResolvedValue({ data: SUMMARY });
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
});

describe('t1: the habits ring never names a coach address', () => {
  it.each([ADDRESS, RELAY])('empty, coach saved as "%s": the coach lines and Ask are left out, as with no name', async (name) => {
    const v = await mount(name, []);
    await waitFor(() => expect(v.getByText('No habits yet')).toBeTruthy());
    expect(v.getByTestId('habits-ring-add')).toBeTruthy();
    expect(v.queryByText(/^Habits from/)).toBeNull();
    expect(v.queryByText(/can add habits for you/)).toBeNull();
    expect(v.queryByTestId('habits-ring-ask')).toBeNull();
    expect(drawn(v.toJSON())).not.toMatch(/@|coach\.sam|x7k2q9/);
  });

  it.each([ADDRESS, RELAY])('a tile the coach "%s" added has no "added" line', async (name) => {
    const v = await mount(name, [HABIT]);
    await waitFor(() => expect(v.getByLabelText('Drink 8 glasses of water, done today, 12 days in a row')).toBeTruthy());
    expect(v.queryByText(/ added$/)).toBeNull();
    expect(drawn(v.toJSON())).not.toMatch(/@|coach\.sam|x7k2q9/);
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('empty: "Habits from Sam" and "Ask Sam for habits"', async () => {
    const v = await mount('Sam Rivera', []);
    await waitFor(() => expect(v.getByText('Habits from Sam')).toBeTruthy());
    expect(v.getByText('Ask Sam for habits')).toBeTruthy();
  });

  it('a tile: "Sam added"', async () => {
    const v = await mount('Sam Rivera', [HABIT]);
    await waitFor(() => expect(v.getByLabelText('Drink 8 glasses of water, done today, 12 days in a row, Sam added')).toBeTruthy());
    expect(v.getByText('Sam added')).toBeTruthy();
  });
});
