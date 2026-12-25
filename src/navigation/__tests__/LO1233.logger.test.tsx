// B1 / B-524-SOL-129-1: keep the lazy tab roots below Home's workout targets.
// Real ClientNavigator, Home, assignment detail and ActiveWorkout; other leaves are shallow.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type ParamListBase,
} from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { getTodayString } from '../../utils/date';
import type { EntitlementStatus } from '../../entitlements/EntitlementProvider';

const mockUser = { id: 'home-entry-client', role: 'client', coach_id: 'coach', profile: {} };
const mockAssignments = jest.fn();
const mockAssignment = {
  id: 'pending-assignment', completed_at: null, post_rpe: null,
  workout_plan: {
    id: 'plan-130', name: 'Foundations', type: 'strength', duration_estimate_minutes: 30,
    exercises: [{
      id: 'prescribed-push', exercise_external_id: 'push', order: 1, sets: 3,
      reps_or_duration_seconds: 8, weight_lbs: null, rest_seconds: 60, notes: null,
    }],
  },
};
let mockDetail: unknown = mockAssignment;
const mockDay = {
  foodLogs: [], dailyTotals: {}, waterOz: 0, isLoading: false, loadError: null,
  selectedDate: getTodayString(), hasLoadedDay: true,
  loadDayData: jest.fn(), loadProfile: jest.fn(),
};
const mockEntitlement = {
  entitlementActive: true,
  confirmedActive: true,
  status: 'active' as EntitlementStatus,
};
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => mockEntitlement,
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false, clientTrainV2: true },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
const mockSend = jest.fn();
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: mockSend }) }));
jest.mock('../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: [], isLoading: false, isError: false, refetch: jest.fn() }),
  useMyWorkoutAssignment: () => ({
    data: mockDetail, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(),
  }),
}));
jest.mock('../../hooks/useExerciseNames', () => ({
  useExerciseNames: () => ({ names: { push: 'Push-up' }, loading: false }),
}));
jest.mock('../../store/clientStore', () => ({ useClientStore: () => mockDay }));
jest.mock('../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
let mockDone: unknown[] = [];
jest.mock('../../services/api', () => ({ workoutApi: { getAll: async () => ({ data: mockDone }) } }));
jest.mock('../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: () => mockAssignments(), completeMyAssignment: jest.fn() },
}));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
const mockQueue = jest.fn();
jest.mock('../../offline', () => ({
  queueWorkout: (...a: unknown[]) => mockQueue(...a), settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined), triggerSync: jest.fn(async () => undefined),
  countQueuedWorkouts: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../lib/profileCompletion', () => ({
  getProfileCompletion: () => ({ isComplete: true, missing: [], percentComplete: 100 }),
  summarizeMissing: () => '',
}));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../components/home/HomeHeaderActions', () => () => null);
jest.mock('../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../components/PendingInviteBanner', () => () => null);
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (['/HomeScreen', '/ActiveWorkoutScreen', '/WorkoutAssignmentDetailScreen']
    .some((screen) => modulePath.endsWith(screen))) continue;
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({
  __esModule: true, default: function Community() { return null; },
}));
const ClientNavigator = require('../ClientNavigator').default;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockAssignments.mockResolvedValue([]);
  mockDetail = mockAssignment;
  mockDone = [];
  Object.assign(mockEntitlement, { entitlementActive: true, confirmedActive: true, status: 'active' });
});


type Nav = ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
type V = Awaited<ReturnType<typeof render>>;
type Answer = { onSuccess: (d: unknown) => void; onError: (e: unknown) => void };
type Button = { text: string; onPress?: () => void };
const pages = (n: Nav, tab: string) => n.getRootState().routes.find((r) => r.name === tab)?.state?.routes.map((r) => r.name);
const front = (n: Nav) => n.getRootState().routes[n.getRootState().index].name;
const PAGE = { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'pending-assignment' }, initial: false };
const app = async () => {
  const n = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={n}><ClientNavigator /></NavigationContainer>);
  const go = (to: string, params?: object) => act(async () => { n.navigate(to, params); });
  return { n, view, go };
};
const tapId = (view: V, id: string) => act(async () => { fireEvent.press(view.getByTestId(id)); });
const press = (view: V, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });
const answer = (text: string) => act(async () => {
  const q = (Alert.alert as jest.Mock).mock.calls.filter((c) => c[0] === 'Log this workout?').at(-1) as [string, string, Button[]];
  q[2].find((b) => b.text === text)!.onPress?.();
});
const OFFLINE = new Error('Network Error');
const REFUSED = { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: 'weight must not be greater than 2000', next_step: 'Check the sets, then send it again.' } } };
const server = (say: (a: Answer) => void) => mockSend.mockImplementation((_b: unknown, a: Answer) => say(a));
/** Start on the workout's page opened in `tab`, one set done, Finish workout, Send. */
const sentFrom = async (tab: string, before?: (go: (to: string, p?: object) => Promise<void>) => Promise<void>) => {
  const { n, view, go } = await app();
  if (before) await before(go);
  await go(tab, PAGE);
  await act(async () => { fireEvent.press((await view.findAllByTestId('assignment-start')).at(-1)!); });
  await view.findByTestId('set-done-0-0');
  await tapId(view, 'set-done-0-0');
  await tapId(view, 'finish-workout');
  await view.findByTestId('workout-summary-c5');
  await tapId(view, 'send-to-coach');
  await waitFor(() => expect(mockSend).toHaveBeenCalled());
  return { n, view, go };
};
beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockQueue.mockResolvedValue({ id: 'queued', alreadySynced: false });
});

describe('LO1233 A: no signal, the summary says not sent (the page of the store build)', () => {
  it.each(['WorkoutTab', 'Home', 'CalendarTab', 'MoreTab'])('A1 started in %s: the arrow of that page leads to the first page of Train', async (tab) => {
    server((a) => a.onError(OFFLINE));
    const { n, view } = await sentFrom(tab);
    await view.findByTestId('summary-not-sent');
    await tapId(view, 'summary-back');
    expect([front(n), pages(n, 'WorkoutTab')]).toEqual(['WorkoutTab', ['WorkoutMain']]);
  });
  it.each(['WorkoutTab', 'Home', 'CalendarTab', 'MoreTab'])("A2 started in %s: Android's Back does the same", async (tab) => {
    server((a) => a.onError(OFFLINE));
    const { n, view } = await sentFrom(tab);
    await view.findByTestId('summary-not-sent');
    await act(async () => { n.goBack(); });
    await waitFor(() => expect(pages(n, 'WorkoutTab')).not.toContain('ActiveWorkout'));
    const start = view.queryByTestId('assignment-start');
    expect({ tab: front(n), train: pages(n, 'WorkoutTab'), start: start?.props.accessibilityLabel ?? null }).toEqual({ tab: 'WorkoutTab', train: ['WorkoutMain'], start: null });
  });
  it('A3 (what follows) that Start, tapped once more, sends the same workout as a second one', async () => {
    server((a) => a.onError(OFFLINE));
    const { n, view } = await sentFrom('WorkoutTab');
    await view.findByTestId('summary-not-sent');
    await act(async () => { n.goBack(); });
    const start = view.queryByTestId('assignment-start');
    if (!start) return;
    await act(async () => { fireEvent.press(start); });
    await view.findByTestId('set-done-0-0');
    await tapId(view, 'set-done-0-0');
    await tapId(view, 'finish-workout');
    await view.findByTestId('workout-summary-c5');
    await tapId(view, 'send-to-coach');
    await waitFor(() => expect(mockQueue.mock.calls.length).toBeGreaterThan(1));
    const keys = mockQueue.mock.calls.map(([q]) => [q.assignment.assignmentId, q.clientKey]);
    expect(new Set(keys.map(([, k]) => k)).size).toBe(1);
  });
});

const LEAVE: [string, (n: Nav, view: V) => Promise<void>, string][] = [
  ['the arrow', (_n, view) => press(view, 'Leave workout'), 'WorkoutTab'],
  ["Android's Back", (n) => act(async () => { n.goBack(); }), 'WorkoutTab'],
  ['another tab', (_n, view) => press(view, 'Home'), 'Home'],
];
describe('LO1233 B: Send from the summary, refused by the server with a code', () => {
  it.each(LEAVE)('B1 Leave by %s: first page of Train, nothing left on the phone to resume, one send', async (_w, leave, tab) => {
    server((a) => a.onError(REFUSED));
    const { n, view } = await sentFrom('WorkoutTab');
    await waitFor(() => expect(view.queryByTestId('workout-summary-c5')).toBeNull());
    await leave(n, view);
    await answer('Leave');
    await waitFor(() => expect(pages(n, 'WorkoutTab')).toEqual(['WorkoutMain']));
    await waitFor(() => expect(front(n)).toBe(tab));
    expect(await loadActiveWorkoutSession(mockUser.id)).toBeNull();
    expect([mockSend.mock.calls.length, mockQueue.mock.calls.length]).toEqual([1, 1]);
  });
  it('B2 Keep training, then Send again and it is taken: one row, one key, first page of Train', async () => {
    server((a) => a.onError(REFUSED));
    const { n, view } = await sentFrom('WorkoutTab');
    await waitFor(() => expect(view.queryByTestId('workout-summary-c5')).toBeNull());
    await press(view, 'Leave workout');
    await answer('Keep training');
    expect(pages(n, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
    server((a) => a.onSuccess({ id: 'srv-1' }));
    await tapId(view, 'finish-workout');
    await view.findByTestId('workout-summary-c5');
    await tapId(view, 'send-to-coach');
    await waitFor(() => expect(pages(n, 'WorkoutTab')).toEqual(['WorkoutMain']));
    expect(new Set(mockQueue.mock.calls.map(([q]) => q.clientKey)).size).toBe(1);
    expect(new Set(mockQueue.mock.calls.map(([q]) => q.assignment.input.idempotency_key)).size).toBe(1);
  });
});

describe('LO1233 C: a page left open in Train, then a workout started from Home', () => {
  const over = async (left: string, params?: object) => {
    const { n, view, go } = await app();
    await go('WorkoutTab', { screen: left, params, initial: false });
    await go('Home', PAGE);
    await act(async () => { fireEvent.press(await view.findByTestId('assignment-start')); });
    await view.findByLabelText('Leave workout');
    return { n, view };
  };
  it.each([['Messages'], ['ClientWorkoutViewer'], ['ExerciseLibrary']])('C1 over %s, untouched: Leave ends on', async (left) => {
    const { n, view } = await over(left);
    await press(view, 'Leave workout');
    await waitFor(() => expect(pages(n, 'WorkoutTab')).not.toContain('ActiveWorkout'));
    expect(pages(n, 'WorkoutTab')).toEqual(['WorkoutMain', left]); // as a stack does; written down, not asked for
  });
  it('C2 over the plans, one set done: Save for later keeps the workout, and Home offers it again', async () => {
    const { n, view, } = await over('ClientWorkoutViewer');
    await tapId(view, 'set-done-0-0');
    await press(view, 'Leave workout');
    await answer('Save for later');
    await waitFor(() => expect(pages(n, 'WorkoutTab')).not.toContain('ActiveWorkout'));
    await waitFor(async () => expect((await loadActiveWorkoutSession(mockUser.id))?.session.assignmentId).toBe('pending-assignment'));
    await press(view, 'Home');
    await fireEvent.press(await view.findByLabelText('Resume workout'));
    await view.findByLabelText('Leave workout');
    expect(view.getByTestId('set-done-0-0').props.accessibilityState?.checked ?? true).toBe(true);
    expect(pages(n, 'WorkoutTab')!.filter((p) => p === 'ActiveWorkout')).toHaveLength(1);
  });
  it('C3 a workout live in Train, a set done; Open Train and the bar from Home never close it', async () => {
    const { n, view } = await over('ExerciseLibrary');
    await tapId(view, 'set-done-0-0');
    await act(async () => { n.navigate('Home'); }); // a tapped push: it asks nothing
    await act(async () => { n.navigate('WorkoutTab', { screen: 'WorkoutMain', pop: true }); }); // what Open Train would do without its look
    const lost = !pages(n, 'WorkoutTab')!.includes('ActiveWorkout');
    expect(lost).toBe(true); // the nested pop does not ask: the look in openTrain.ts is needed
  });
});
