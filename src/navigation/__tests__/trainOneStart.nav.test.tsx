/**
 * CLIENT-FRESH-READ-M, fix round 1: Train has two start buttons, today's "Start workout" and the missed-day card's "Log it
 * for Monday". While the coach's list is read again the first tap waits for the answer, and no other workout starts
 * meanwhile. And a link that opens another workout under a workout's page: the page reads that one.
 * The real ClientNavigator, Train, the workout's page, the logger and the app's own reads; the other pages are stubs.
 * Today is Wednesday 2026-11-25.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';

const mockUser = { id: 'one-start-client', role: 'client', coach_id: 'coach', profile: {} };
const mockFlags: Record<string, boolean> = { clientCalendar: true, communityTab: true, romanChat: false, clientTutorial: false, clientTrainV2: true };
const mockList = jest.fn();
const mockOne = jest.fn();
jest.mock('../../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../utils/date', () => ({ ...jest.requireActual('../../utils/date'), getTodayString: () => '2026-11-25' }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../lib/userCache', () => ({ ...jest.requireActual('../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: jest.fn() }) }));
jest.mock('../../hooks/useExerciseNames', () => ({
  useExerciseNames: () => ({ names: { bench: 'Bench press', squat: 'Back squat', row: 'Cable row' }, loading: false, bodyWeight: {} }),
}));
jest.mock('../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) },
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }) },
}));
jest.mock('../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: () => mockList(), getMyAssignment: (id: string) => mockOne(id), completeMyAssignment: jest.fn(), updateMyAssignment: jest.fn() },
}));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../offline', () => ({
  queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(),
  countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, listRefusedWorkouts: async () => [],
  workoutSyncEvents: { on: () => undefined, off: () => undefined }, deadLetterEvents: { on: () => undefined, off: () => undefined },
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn() },
}));

const REAL = ['/WorkoutScreen', '/ActiveWorkoutScreen', '/WorkoutAssignmentDetailScreen'];
for (const match of fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (REAL.some((screen) => modulePath.endsWith(screen))) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: () => null }));
const ClientNavigator = require('../ClientNavigator').default;

const day = (id: string, date: string, name: string, exercise: string, sets: number) => ({
  id, workout_plan_id: `p-${id}`, client_id: mockUser.id, assigned_by_coach_id: 'coach', scheduled_for: `${date}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, type: 'strength', duration_estimate_minutes: 50, exercises: [] },
  exercises: [{ exercise_external_id: exercise, order: 1, sets, reps_or_duration_seconds: 5, unit: 'reps', weight_lbs: 185, rest_seconds: 90, superset_group_id: null, notes: null }],
});
/** Monday was missed; today has its own workout. `sets`: what the coach has made of both since. */
const week = (sets: number) => [day('mon', '2026-11-23', 'Upper body', 'bench', sets), day('wed', '2026-11-25', 'Full body A', 'squat', sets)];

const navigation = createNavigationContainerRef<ParamListBase>();
type StateLike = { routes: Array<{ name: string; params?: object; state?: StateLike }> };
const routesOf = (tab: string) => (navigation.getRootState() as unknown as StateLike).routes.find((r) => r.name === tab)?.state?.routes ?? [];
let listeners: Set<(state: string) => void>;
const open = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}><NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer></QueryClientProvider>);
};
beforeEach(async () => {
  await AsyncStorage.clear();
  mockList.mockReset().mockResolvedValue(week(3));
  mockOne.mockReset();
  listeners = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, f: (state: string) => void) => {
    listeners.add(f);
    return { remove: () => listeners.delete(f) };
  }) as never);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

/** Train with both buttons, and the coach's list being read again until the test answers it. */
const trainWhileItReads = async () => {
  const view = await open();
  await fireEvent.press(view.getByLabelText('Train'));
  await view.findByTestId('train-start');
  await view.findByTestId('missed-log');
  let answer!: (rows: unknown[]) => void;
  mockList.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  await act(async () => { listeners.forEach((f) => f('active')); });
  return { view, answer: () => act(async () => { answer(week(4)); await new Promise((r) => { setTimeout(r, 0); }); }) };
};
const LOG = ['missed-log', 'mon', 'Bench press', '2026-11-23'] as const;
const START = ['train-start', 'wed', 'Back squat', undefined] as const;

describe.each([['"Log it for Monday", then "Start workout"', LOG, START], ['"Start workout", then "Log it for Monday"', START, LOG]] as const)(
  'Train, two start buttons: %s', (_order, [first, id, exercise, logDay], [second]) => {
    const theFirstOpens = async (view: Awaited<ReturnType<typeof open>>, answer: () => Promise<void>) => {
      expect(routesOf('WorkoutTab').map((r) => r.name)).toEqual(['WorkoutMain']);
      await answer();
      expect(await view.findByLabelText('0 of 4 sets done')).toBeTruthy();
      expect(view.getByText(exercise)).toBeTruthy();
      expect(routesOf('WorkoutTab').map((r) => r.name)).toEqual(['WorkoutMain', 'ActiveWorkout']);
      await waitFor(async () => expect((await loadActiveWorkoutSession(mockUser.id))?.session.assignmentId).toBe(id), { timeout: 3000 });
      expect((await loadActiveWorkoutSession(mockUser.id))?.session.logDay).toBe(logDay);
    };

    it('while the first one waits the other is off, and the first one opens', async () => {
      const { view, answer } = await trainWhileItReads();
      expect(view.getByTestId(second).props.accessibilityState).toMatchObject({ disabled: false });
      await fireEvent.press(view.getByTestId(first));
      expect(view.getByTestId(first).props.accessibilityState).toMatchObject({ disabled: true, busy: true });
      expect(view.getByTestId(second).props.accessibilityState).toMatchObject({ disabled: true, busy: false });
      await fireEvent.press(view.getByTestId(second));
      await theFirstOpens(view, answer);
    });

    it('two fingers at once: the first one opens', async () => {
      const { view, answer } = await trainWhileItReads();
      const [one, other] = [view.getByTestId(first), view.getByTestId(second)];
      await act(async () => { void fireEvent.press(one); void fireEvent.press(other); });
      await theFirstOpens(view, answer);
    });
  });

it('the wait is over without a workout: both buttons are on again', async () => {
  const { view, answer } = await trainWhileItReads();
  await fireEvent.press(view.getByTestId('missed-log'));
  await fireEvent.press(view.getByLabelText('Home'));
  await answer();
  await fireEvent.press(view.getByLabelText('Train'));
  for (const id of ['missed-log', 'train-start']) expect(view.getByTestId(id).props.accessibilityState).toMatchObject({ disabled: false });
  expect(routesOf('WorkoutTab').map((r) => r.name)).toEqual(['WorkoutMain']);
});

it('a link opens another workout under the page that stands in front: the page reads that one', async () => {
  const link = (assignmentId: string) => act(async () => {
    navigation.navigate('MoreTab', { screen: 'WorkoutAssignmentDetail', initial: false, params: { assignmentId } });
  });
  let sets = 3;
  mockOne.mockImplementation(async (id: string) => ({ data: week(sets).find((r) => r.id === id) }));
  const view = await open();
  await link('wed');
  expect(await view.findByText(/^3 sets × 5 reps/)).toBeTruthy();
  await link('mon');
  expect(await view.findByText('Bench press')).toBeTruthy();
  expect(routesOf('MoreTab').map((r) => r.name)).toEqual(['MoreIndex', 'WorkoutAssignmentDetail']);
  sets = 5; // the coach changes both; the phone read each of them a moment ago
  await link('wed');
  expect(await view.findByText(/^5 sets × 5 reps/)).toBeTruthy();
  expect(view.getByText('Back squat')).toBeTruthy();
  expect(mockOne.mock.calls.map(([id]) => id)).toEqual(['wed', 'mon', 'wed']);
});
