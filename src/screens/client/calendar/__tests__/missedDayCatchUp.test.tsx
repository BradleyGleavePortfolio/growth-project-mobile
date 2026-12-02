/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 */
// B-TEST LS-MISSED-DAY-LOG-M-2 B1 (m#1048 @ f14f606f): one session behind on a plan the coach set twice this week.
// "Full body" is set for Monday and Wednesday. She misses Monday. On Wednesday Train's card offers "Log it for
// Monday" and she does it (the logger saves it on Monday, started_at Wednesday). She misses Wednesday's own. On
// Thursday the card offers "Log it for Wednesday" and she does it (saved on Wednesday, started_at Thursday).
// Every row is done with the card, yet the start-day pass lets Monday's row take Wednesday's saved workout
// (Monday's row began on Wednesday), so Wednesday's row finds nothing and Monday lists the plan twice.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { CalendarWeekPage, type CalendarWeekData } from '../CalendarWeekScreen';

jest.mock('../../../../hooks/useApi', () => ({}));
jest.mock('../../../../hooks/useCalendar', () => ({}));
jest.mock('../../../../hooks/useWorkoutBuilder', () => ({}));
jest.mock('../../../../services/api', () => ({}));
jest.mock('../../../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (component: unknown) => component }));
jest.mock('../../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({}));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn() },
}));
jest.mock('../../../../ui/states/QuietStates', () => ({ QuietLoading: () => null }));
jest.mock('../../../../ui', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PrimaryButton: () => null,
  TextLink: () => null,
}));
jest.mock('../../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../../../theme/tokens').lightTokens,
    semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
  }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: jest.fn(),
}));

type Row = Record<string, unknown>;
// Pacific time: 18:00Z is 11:00 the same day.
const row = (id: string, day: string, began: string) => ({
  id, scheduled_for: `${day}T00:00:00.000Z`, workout_plan: { name: 'Full body' },
  started_at: `${began}T18:00:00.000Z`, completed_at: `${began}T18:45:00.000Z`,
});
const saved = (id: string, day: string, at: string) => ({
  id, date: `${day}T00:00:00.000Z`, created_at: `${at}T18:45:00.000Z`, workout_name: 'Full body', exercises: [],
});
async function show(workouts: Row[], logs: Row[], day: string) {
  const data = {
    coaches: [], sessions: [], checkIns: [], workouts, logs,
    loading: false, failed: false, refreshing: false, offline: false, hasData: true,
  } as unknown as CalendarWeekData;
  await render(<CalendarWeekPage data={data} onRefresh={jest.fn()} onSession={jest.fn()} onBook={jest.fn()} />);
  await fireEvent.press(screen.getByTestId(`week-day-${day}`));
  await act(async () => { jest.advanceTimersByTime(250); });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-10-30T19:00:00.000Z')); // Friday
});
afterEach(() => jest.useRealTimers());

it('one session behind with the card on a plan set Monday and Wednesday: each day lists the plan once', async () => {
  await show(
    // GET /assignments/me: scheduled day ascending.
    [row('mon', '2026-10-26', '2026-10-28'), row('wed', '2026-10-28', '2026-10-29')],
    // GET /workouts: newest first. Each saved on its missed day by "Log it for {day}".
    [saved('wed-log', '2026-10-28', '2026-10-29'), saved('mon-log', '2026-10-26', '2026-10-28')],
    '2026-10-26',
  );
  expect(screen.getByTestId('week-workout-mon')).toBeTruthy();
  expect(screen.getByTestId('week-workout-wed')).toBeTruthy();
  expect(screen.queryByTestId('week-log-mon-log')).toBeNull();
  expect(screen.queryByTestId('week-log-wed-log')).toBeNull();
});
