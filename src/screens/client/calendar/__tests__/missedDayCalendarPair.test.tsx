/**
 * B-TEST LO-MISSED-DAY-LOG-M-1 B1 (m#1048 @ 273a95dc): "Log it for Monday" finished on a later day saves the workout
 * with date = Monday (workoutSaveDay) while the completion still sends started_at = the real start (that later day).
 * The Calendar week pairs a done assignment that has started_at with its saved log only on the start day, so the
 * Monday plan shows twice on Monday: the done assignment row and its own saved log. It must show once.
 */
import React from 'react';
import { render, fireEvent, within, cleanup } from '@testing-library/react-native';
import type { ClientWorkoutAssignmentWithPlan } from '../../../../api/workoutBuilderApi';
import type { ApiWorkoutSession } from '../../../../hooks/useApi';
import { addDays, getLocalWeekStart } from '../../../../utils/date';
import { dayStart, workoutSaveDay } from '../../../../utils/workout/workoutDay';


const mockNavigate = jest.fn();
let mockCoachless = false;
let mockEntitled = true;
const mockMessageCoach = jest.fn();
const mockOpenPlans = jest.fn();
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({
    entitlementActive: mockEntitled, status: mockEntitled ? 'active' : 'inactive',
    confirmedActive: mockEntitled, messageCoach: mockMessageCoach, openPlans: mockOpenPlans,
  }),
}));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
jest.mock('../../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => mockCoachless }));
jest.mock('../../../../config/purchaseSurfaces', () => ({ nonP2PPurchasesHidden: () => true }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: jest.fn(),
}));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
}));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { listMyCoaches: jest.fn(), listMySessions: jest.fn(), listSessionTypes: jest.fn() },
}));
jest.mock('../../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: jest.fn() },
}));
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: {},
  checkInsApi: { list: jest.fn() },
  workoutApi: { getAll: jest.fn() },
}));
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: { softImpact: jest.fn(), selection: jest.fn(), error: jest.fn() },
}));
import { CalendarWeekPage, type CalendarWeekData } from '../CalendarWeekScreen';

const mon = getLocalWeekStart();
const later = addDays(mon, 2);
const base: CalendarWeekData = {
  coaches: [{ coach_id: 'coach-own', name: 'Sam', timezone: null }],
  sessions: [], workouts: [], checkIns: [],
  loading: false, failed: false, refreshing: false, offline: false, hasData: true,
};
afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

it('a missed Monday logged on a later day shows once on Monday, not twice', async () => {
  // What the logger at this head sends: the session began on the later day, the workout is saved for Monday.
  const began = dayStart(later)!.getTime() + 10 * 60 * 60 * 1000;
  const savedFor = workoutSaveDay(began, mon);
  expect(savedFor).toBe(mon);
  const missed = {
    id: 'plan-missed', scheduled_for: `${mon}T00:00:00.000Z`,
    started_at: new Date(began).toISOString(), completed_at: new Date(began + 60 * 60 * 1000).toISOString(),
    workout_plan: { name: 'Live plan' }, snapshot: { plan_name: 'Frozen plan' },
  } as ClientWorkoutAssignmentWithPlan;
  const log = {
    id: 'plan-log', user_id: 'me', date: `${savedFor}T00:00:00.000Z`, workout_name: 'Frozen plan', exercises: [],
    created_at: new Date(began + 60 * 60 * 1000).toISOString(),
  } as ApiWorkoutSession;
  const r = await render(
    <CalendarWeekPage data={{ ...base, workouts: [missed], logs: [log] }} onRefresh={jest.fn()} onSession={jest.fn()} onBook={jest.fn()} />,
  );
  await fireEvent.press(r.getByTestId(`week-day-${mon}`));
  const day = within(r.getByTestId(`week-agenda-${mon}`));
  expect(day.getByTestId('week-workout-plan-missed')).toBeTruthy();
  expect(r.queryByTestId('week-log-plan-log')).toBeNull();
});
