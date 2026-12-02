/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 */
// FR-917 F1 (LS-917 B1), the other paths: the real CalendarWeekPage pairs a
// done assignment with the one saved workout of that session (same start day,
// same plan), not with every same-name workout and not by upload time.
// Harness copied from ls917CalendarReplay.screen.test.tsx.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { CalendarWeekPage, type CalendarWeekData } from '../screens/client/calendar/CalendarWeekScreen';

jest.mock('../hooks/useApi', () => ({}));
jest.mock('../hooks/useCalendar', () => ({}));
jest.mock('../hooks/useWorkoutBuilder', () => ({}));
jest.mock('../services/api', () => ({}));
jest.mock('../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (component: unknown) => component }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../hooks/useNetworkStatus', () => ({}));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn() },
}));
jest.mock('../ui/states/QuietStates', () => ({ QuietLoading: () => null }));
jest.mock('../ui', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PrimaryButton: () => null,
  TextLink: () => null,
}));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../theme/tokens').lightTokens,
    semanticColors: jest.requireActual('../theme/tokens').lightTokens,
  }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: jest.fn(),
}));

type Row = Record<string, unknown>;
const done = (over: Row = {}) => ({
  id: 'assignment-1',
  scheduled_for: '2026-10-26T00:00:00.000Z',
  workout_plan: { name: 'Offline push' },
  ...over,
});
const log = (id: string, date: string, name = 'Offline push') => ({
  id, date, created_at: '2026-10-27T12:00:00.000Z', workout_name: name, exercises: [],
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
  jest.setSystemTime(new Date('2026-10-27T12:00:00.000Z'));
});
afterEach(() => jest.useRealTimers());

// [case, assignments, saved workouts, day shown, rows named 'Offline push', other names]
it.each<[string, Row[], Row[], string, number, string[]]>([
  ['started 23:30 Monday, finished and sent after midnight: once on Monday',
    [done({ started_at: '2026-10-27T06:30:00.000Z', completed_at: '2026-10-27T07:40:00.000Z' })],
    [log('w1', '2026-10-26')], '2026-10-26', 1, []],
  ['a second workout of the same plan that day still shows',
    [done({ started_at: '2026-10-26T16:00:00.000Z', completed_at: '2026-10-26T17:00:00.000Z' })],
    [log('w1', '2026-10-26'), log('w2', '2026-10-26')], '2026-10-26', 2, []],
  ['two done assignments of one plan that day pair with their two workouts',
    [done({ id: 'a1', started_at: '2026-10-26T16:00:00.000Z', completed_at: '2026-10-26T17:00:00.000Z' }),
      done({ id: 'a2', started_at: '2026-10-26T20:00:00.000Z', completed_at: '2026-10-26T21:00:00.000Z' })],
    [log('w1', '2026-10-26'), log('w2', '2026-10-26')], '2026-10-26', 2, []],
  ['LS-917R2 B3: two older assignments do not steal each other\'s saved workout after a delayed upload',
    // GET /assignments/me is scheduled-day ascending. GET /workouts is
    // recorded-day descending. Older completion rows have no started_at.
    [done({ id: 'a1', completed_at: '2026-10-27T17:00:00.000Z' }),
      done({ id: 'a2', scheduled_for: '2026-10-27T00:00:00.000Z', completed_at: '2026-10-27T21:00:00.000Z' })],
    [log('tuesday', '2026-10-27'), log('monday', '2026-10-26')], '2026-10-26', 2, []],
  ['control: done a day late, the workout is not shown again on its own day',
    [done({ started_at: '2026-10-28T01:00:00.000Z', completed_at: '2026-10-28T02:00:00.000Z' })],
    [log('w1', '2026-10-27')], '2026-10-27', 0, []],
  ['control: an unrelated workout the same day still shows',
    [done({ started_at: '2026-10-26T16:00:00.000Z', completed_at: '2026-10-26T17:00:00.000Z' })],
    [log('w1', '2026-10-26'), log('w2', '2026-10-26', 'Easy run')], '2026-10-26', 1, ['Easy run']],
  ['control: an open assignment hides nothing',
    [done({ completed_at: null })], [log('w1', '2026-10-26')], '2026-10-26', 2, []],
  // MISSED-DAY-LOG-M (LO-MISSED-DAY-LOG-M-1 B1): "Log it for Monday" begun on Tuesday saves the workout on Monday.
  // The week lists the chosen day and every later day of the week.
  ['LO B1: a missed Monday logged on Tuesday is saved on Monday and shows once',
    [done({ started_at: '2026-10-27T11:00:00.000Z', completed_at: '2026-10-27T11:30:00.000Z' })],
    [log('w1', '2026-10-26')], '2026-10-26', 1, []],
  ['LO B1: the plan on Monday and Tuesday, Monday logged on Tuesday, then Tuesday trained: each shows once',
    [done({ id: 'mon', started_at: '2026-10-27T11:00:00.000Z', completed_at: '2026-10-27T11:20:00.000Z' }),
      done({ id: 'tue', scheduled_for: '2026-10-27T00:00:00.000Z', started_at: '2026-10-27T11:25:00.000Z', completed_at: '2026-10-27T11:50:00.000Z' })],
    [log('tue-log', '2026-10-27'), log('mon-log', '2026-10-26')], '2026-10-26', 2, []],
  ['control: a Monday plan begun late and saved on Tuesday pairs there, not with another Monday workout of the plan',
    [done({ started_at: '2026-10-27T11:00:00.000Z', completed_at: '2026-10-27T11:30:00.000Z' })],
    [log('own', '2026-10-27'), log('other', '2026-10-26')], '2026-10-27', 0, []],
  ['control: a Tuesday plan begun early on Monday never takes a Tuesday workout of the plan',
    [done({ scheduled_for: '2026-10-27T00:00:00.000Z', started_at: '2026-10-26T17:00:00.000Z', completed_at: '2026-10-26T18:00:00.000Z' })],
    [log('w2', '2026-10-27')], '2026-10-27', 2, []],
  // LS-MISSED-DAY-LOG-M-2 B1: one session behind, each missed day made up with the card on the next plan day, so a
  // row's start day holds the next row's own workout. Every row still pairs with the workout saved on its own day.
  ['LS B1: the plan on Monday and Wednesday, Monday logged on Wednesday, Wednesday on Thursday: each shows once',
    [done({ id: 'mon', started_at: '2026-10-28T18:00:00.000Z', completed_at: '2026-10-28T18:45:00.000Z' }),
      done({ id: 'wed', scheduled_for: '2026-10-28T00:00:00.000Z', started_at: '2026-10-29T18:00:00.000Z', completed_at: '2026-10-29T18:45:00.000Z' })],
    [log('wed-log', '2026-10-28'), log('mon-log', '2026-10-26')], '2026-10-26', 2, []],
  ['LS B1: the plan Monday to Wednesday, each logged a day late with the card: each shows once',
    [done({ id: 'mon', started_at: '2026-10-27T18:00:00.000Z', completed_at: '2026-10-27T18:45:00.000Z' }),
      done({ id: 'tue', scheduled_for: '2026-10-27T00:00:00.000Z', started_at: '2026-10-28T18:00:00.000Z', completed_at: '2026-10-28T18:45:00.000Z' }),
      done({ id: 'wed', scheduled_for: '2026-10-28T00:00:00.000Z', started_at: '2026-10-29T18:00:00.000Z', completed_at: '2026-10-29T18:45:00.000Z' })],
    [log('wed-log', '2026-10-28'), log('tue-log', '2026-10-27'), log('mon-log', '2026-10-26')], '2026-10-26', 3, []],
  ['the plan on Monday and Tuesday, Tuesday begun late on Wednesday without the card, then Monday logged with it: each shows once',
    [done({ id: 'mon', started_at: '2026-10-28T18:00:00.000Z', completed_at: '2026-10-28T18:45:00.000Z' }),
      done({ id: 'tue', scheduled_for: '2026-10-27T00:00:00.000Z', started_at: '2026-10-28T17:00:00.000Z', completed_at: '2026-10-28T17:45:00.000Z' })],
    [log('tue-late', '2026-10-28'), log('mon-log', '2026-10-26')], '2026-10-26', 2, []],
])('%s', async (_case, workouts, logs, day, named, others) => {
  await show(workouts, logs, day);
  expect(screen.queryAllByText('Offline push')).toHaveLength(named);
  others.forEach((name) => expect(screen.getAllByText(name)).toHaveLength(1));
});
