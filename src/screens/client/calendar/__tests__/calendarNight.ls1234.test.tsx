import React from 'react';
import { AppState, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CalendarStackParamList } from '../../../../navigation/calendarRoutes';
import type { CoachingSession } from '../../../../api/schedulingApi';
import type { ClientWorkoutAssignmentWithPlan } from '../../../../api/workoutBuilderApi';
import { addDays, getLocalWeekStart, getTodayString } from '../../../../utils/date';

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
import { schedulingApi } from '../../../../api/schedulingApi';
import { workoutBuilderApi } from '../../../../api/workoutBuilderApi';
import { checkInsApi, workoutApi } from '../../../../services/api';
import type { ApiWorkoutSession } from '../../../../hooks/useApi';
import { entitlementEvents } from '../../../../entitlements/entitlementEvents';
import { COACHLESS_TITLE, COACH_MANAGED_TITLE } from '../../../../entitlements/PaywallSheet';
import { ProtectedScreen } from '../../../../entitlements/ProtectedScreen';
import CalendarWeekScreen, { CalendarWeekPage, type CalendarWeekData } from '../CalendarWeekScreen';
import { WEEK_COPY as c } from '../calendarWeekCopy';

const today = getTodayString();
const stamp = `${today}T12:00:00`;
const session = {
  id: 'session-own', coach_id: 'coach-own', title: 'Weekly call',
  start_at: stamp, end_at: `${today}T12:30:00`, status: 'scheduled',
} as CoachingSession;
const workout = {
  id: 'assignment-own', scheduled_for: stamp, completed_at: null,
  workout_plan: { name: 'Live plan' }, snapshot: { plan_name: 'Frozen plan' },
} as ClientWorkoutAssignmentWithPlan;
const base: CalendarWeekData = {
  coaches: [{ coach_id: 'coach-own', name: 'Sam', timezone: null }],
  sessions: [session], workouts: [workout], checkIns: [{ id: 'checkin-own', date: today }],
  loading: false, failed: false, refreshing: false, offline: false, hasData: true,
};
const refresh = jest.fn();
const openSession = jest.fn();
const book = jest.fn();
const clients: QueryClient[] = [];
const screen = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(qc);
  // @ts-expect-error Test navigator supplies only the one method this screen calls.
  const navigation: NativeStackNavigationProp<CalendarStackParamList, 'CalendarHome'> = { navigate: mockNavigate };
  return render(<QueryClientProvider client={qc}><CalendarWeekScreen navigation={navigation}
    route={{ key: 'home', name: 'CalendarHome' }} /></QueryClientProvider>);
};
const page = (data: Partial<CalendarWeekData> = {}) => render(
  <CalendarWeekPage data={{ ...base, ...data }} onRefresh={refresh} onSession={openSession} onBook={book} />,
);
const logged = (id: string, day: string, name: string) =>
  ({ id, user_id: 'me', date: `${day}T00:00:00.000Z`, workout_name: name, exercises: [], created_at: `${day}T18:00:00.000Z` }) as ApiWorkoutSession;
beforeEach(() => {
  jest.mocked(workoutApi.getAll).mockResolvedValue({ data: [] } as Awaited<ReturnType<typeof workoutApi.getAll>>);
});
afterEach(async () => {
  await cleanup();
  clients.splice(0).forEach((q) => q.clear());
  jest.clearAllMocks();
  mockEntitled = true;
  mockCoachless = false;
});


// Review of growth-project-mobile#1234, LS lens, point 2: the Calendar over one and two midnights, open all the time.
let front: (() => void)[] = [];
const { addEventListener } = AppState;
const reads = [schedulingApi.listMyCoaches, schedulingApi.listMySessions, workoutBuilderApi.listMyAssignments] as unknown as jest.Mock[];
const TODAY_MARK = new RegExp(c['C4-S-82']);
const begin = async (now: Date) => {
  front = [];
  AppState.addEventListener = ((_what: string, say: () => void) => {
    front.push(say);
    return { remove: () => { front = front.filter((one) => one !== say); } };
  }) as never;
  jest.useFakeTimers({ now, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'setInterval', 'clearInterval'] });
  reads.forEach((read) => read.mockResolvedValue([]));
  jest.mocked(checkInsApi.list).mockResolvedValue({ data: [] } as never);
  const r = await screen();
  await act(async () => { await jest.advanceTimersByTimeAsync(100); });
  await waitFor(() => expect(r.getByTestId('week-page')).toBeTruthy());
  return r;
};
/** Time that goes by in front of the page: the timer of the day (useToday) is the only thing that moves it. */
const pass = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
afterEach(() => { jest.useRealTimers(); AppState.addEventListener = addEventListener; });

it('two midnights with the page open: Today moves twice, by the clock alone', async () => {
  const r = await begin(new Date(2026, 9, 14, 23, 59, 50));
  expect(within(r.getByTestId('week-agenda-2026-10-14')).getByText(TODAY_MARK)).toBeTruthy();
  await pass(10_000);
  expect(within(r.getByTestId('week-agenda-2026-10-15')).getByText(TODAY_MARK)).toBeTruthy();
  await pass(24 * 3_600_000);
  expect(within(r.getByTestId('week-agenda-2026-10-16')).getByText(TODAY_MARK)).toBeTruthy();
});

it('ten returns to the front ask nothing, and a day that was picked stays', async () => {
  const r = await begin(new Date(2026, 9, 14, 12));
  await fireEvent.press(r.getByTestId('week-day-2026-10-12'));
  const all = () => [...reads, checkInsApi.list as unknown as jest.Mock, workoutApi.getAll as unknown as jest.Mock].reduce((n, one) => n + one.mock.calls.length, 0);
  const before = all();
  for (let i = 0; i < 10; i += 1) { await act(async () => { front.forEach((say) => say()); }); await pass(1000); }
  expect(all()).toBe(before);
  expect(r.getByTestId('week-agenda-2026-10-12')).toBeTruthy();
  await pass(24 * 3_600_000);
  expect(r.getByTestId('week-agenda-2026-10-12')).toBeTruthy();
  expect(within(r.getByTestId('week-agenda-2026-10-12')).queryByText(TODAY_MARK)).toBeNull();
});

it('today tapped, then midnight: the new today, and a day of the week that is over is let go', async () => {
  const r = await begin(new Date(2026, 9, 18, 23, 59, 50)); // Sunday
  await fireEvent.press(r.getByTestId('week-day-2026-10-18'));
  await pass(10_000);
  expect(within(r.getByTestId('week-agenda-2026-10-19')).getByText(TODAY_MARK)).toBeTruthy();
  await fireEvent.press(r.getByTestId('week-day-2026-10-21'));
  await act(async () => { jest.setSystemTime(new Date(2026, 9, 27, 8)); front.forEach((say) => say()); });
  await pass(100);
  expect(within(r.getByTestId('week-agenda-2026-10-27')).getByText(TODAY_MARK)).toBeTruthy();
});
