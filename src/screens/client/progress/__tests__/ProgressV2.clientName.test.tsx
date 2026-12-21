/**
 * CLIENT-NAME-M (t1, t3): Progress names the client's coach from GET /scheduling/my-coaches (the masthead initial,
 * "{coach} sees it." and Log weight's "{coach} sees weigh-ins."). The server can save a coach's email
 * address as the name (a Google or Apple sign-up with no name). An address is never drawn: the page keeps its own
 * no-name words ("your coach", "Your coach sees weigh-ins.") and no initial. A real name is unchanged. Mounted with the
 * mocks of ProgressV2.test.tsx. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import ProgressScreen from '../../ProgressScreen';
import { getTodayString } from '../../../../utils/date';

const today = getTodayString();
const mockChart = jest.fn();
const mockHistory = jest.fn(async (): Promise<unknown> => ({ data: { logs: [{ id: '1', date: `${today}T00:00:00.000Z`, weight_lbs: 176 }] } }));
let mockCoachName = 'Sam Rivera';
jest.mock('../../../../services/api', () => ({
  weightApi: { getHistory: () => mockHistory(), log: jest.fn(async () => ({})) },
  workoutApi: { getAll: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1', profile: {} }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: mockCoachName, timezone: null }] }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { clientProgressV2: true, clientTimelineV2: true } }));
jest.mock('../../../../ui/haptics/haptics.service', () => {
  const fns: Record<string | symbol, jest.Mock> = {};
  return { HapticService: new Proxy(fns, { get: (t, k) => (t[k] ??= jest.fn()) }), setHapticsEnabled: jest.fn() };
});
jest.mock('../../wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../theme/ThemeProvider', () => {
  const tokens = require('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});
jest.mock('../../../../ui/charts/StyleCMarks', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return {
    PeakStar: () => createElement(View, { testID: 'peak-star' }),
    SegmentedRing: ({ label }: { label: string }) => createElement(View, { testID: 'ring', accessibilityLabel: label }),
  };
});
jest.mock('../../../../components/progress/WeightTrendChartDark', () => (props: Record<string, unknown>) => {
  mockChart(props);
  return require('react').createElement(require('react-native').View, { testID: 'progress-weight-chart' });
});

const ADDRESS = 'coach.sam@example.org';
// The drawn tree as text; a prop object met twice (an animated value) is left out, so it can be searched.
const drawn = (tree: unknown) => { const seen = new WeakSet<object>(); return JSON.stringify(tree, (_k, v) => (v && typeof v === 'object' ? (seen.has(v) ? undefined : (seen.add(v), v)) : v)); };
const RELAY = 'x7k2q9@privaterelay.example.org';
const mount = async (name: string) => {
  mockCoachName = name;
  const v = await render(<ProgressScreen />);
  await waitFor(() => expect(mockHistory).toHaveBeenCalled());
  await waitFor(() => expect(v.getByText('lb trend')).toBeTruthy());
  return v;
};

beforeEach(() => jest.clearAllMocks());

describe('t1: Progress never names a coach address', () => {
  it.each([ADDRESS, RELAY])('a coach saved as "%s": "your coach" lines and no initial', async (name) => {
    const v = await mount(name);
    expect(within(v.getByTestId('progress-masthead')).queryByText(/^[CX]$/, { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(v.getByLabelText('Log weight'));
    expect(v.getByText('Your coach sees weigh-ins.')).toBeTruthy();
    await fireEvent.press(v.getByLabelText('Save weight log entry'));
    await waitFor(() => expect(v.getByText(/^176(\.0)? lb at .+\. Your coach sees it\.$/)).toBeTruthy());
    expect(drawn(v.toJSON())).not.toMatch(/@|coach\.sam|x7k2q9/);
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('names the first word of the saved name', async () => {
    const v = await mount('Sam Rivera');
    expect(within(v.getByTestId('progress-masthead')).getByText('S', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(v.getByLabelText('Log weight'));
    expect(v.getByText('Sam sees weigh-ins.')).toBeTruthy();
    await fireEvent.press(v.getByLabelText('Save weight log entry'));
    await waitFor(() => expect(v.getByText(/^176(\.0)? lb at .+\. Sam sees it\.$/)).toBeTruthy());
  });
});
