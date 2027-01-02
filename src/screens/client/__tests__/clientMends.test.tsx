/**
 * CLIENT-MENDS-M: three things the walk of version 13 as a client found. "7 completed" on Train leads to a page that lists
 * seven; the page of a finished workout shows the sets that were done and the client's own words; a note of a ready program
 * is no letter of the coach. The real screens over the app's own query client. Today is Wednesday 2026-11-25.
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, cleanup, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined, getParent: () => undefined };
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => navigation,
    useRoute: () => ({ params: { assignmentId: 'wed' } }),
    useFocusEffect: (cb: () => void | (() => void)) => { R.useEffect(() => cb(), [cb]); },
  };
});
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTrainV2: true, romanChat: false, clientTutorial: false },
}));
const mockUser = { id: 'client-a', role: 'client', coach_id: 'sam' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
const mockCoaches = [{ coach_id: 'sam', name: 'Sam Rivera' }];
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: (on: boolean) => ({ data: on ? mockCoaches : undefined }) }));
const mockSaved = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) },
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: mockSaved() }) },
}));
const mockRows = jest.fn();
jest.mock('../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { getMyAssignment: async () => ({ data: mockRows()[0] }), listMyAssignments: async () => mockRows(), updateMyAssignment: jest.fn() },
}));
const mockNames: Record<string, string> = { 9001: 'back squat', 9002: 'bench press', 9003: 'pull up' };
const mockName = jest.fn(async (id: string) => ({ data: { id, name: mockNames[id] } }));
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockName(id) } }));
jest.mock('../../../offline', () => ({ countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, workoutSyncEvents: { on: jest.fn(), off: jest.fn() } }));
jest.mock('../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../learn/CourseBanner', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../../services/queryClient';
import ClientWorkoutViewerScreen from '../ClientWorkoutViewerScreen';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';
import WorkoutScreen from '../WorkoutScreen';

const WED = '2026-11-25';
const [SQUAT, BENCH, PULL] = ['9001', '9002', '9003'];
type Extra = Record<string, unknown>;
const row = (order: number, id: string, extra: Extra = {}) => ({
  exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 35, rest_seconds: 60, superset_group_id: null, notes: null, ...extra,
});
const workout = (extra: Extra = {}, date = WED, name = 'Full body A') => ({
  id: 'wed', workout_plan_id: 'p', client_id: 'client-a', assigned_by_coach_id: 'sam', scheduled_for: `${date}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, client_note: null, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: 'p', name, type: 'strength', duration_estimate_minutes: 55, exercises: [] }, exercises: [row(1, SQUAT), row(2, BENCH)], ...extra,
});
const finished = { completed_at: `${WED}T18:00:00.000Z`, post_rpe: 6 };
const set = (actual_weight_lbs: number, actual_reps: number, status = 'completed') => ({ status, actual_weight_lbs, actual_reps });
const finish = (...exercises: Extra[]) => ({ completion_payload: { exercises } });

const show = async (page: React.ReactElement, rows: unknown[], saved: unknown[] = []) => {
  mockRows.mockReturnValue(rows);
  mockSaved.mockReturnValue(saved);
  const view = await render(<QueryClientProvider client={queryClient}>{page}</QueryClientProvider>);
  await act(async () => { await jest.advanceTimersByTimeAsync(500); });
  return view;
};
type Node = { children?: Array<Node | string> | null };
const words = (n: Node | Node[] | string | null): string[] => (typeof n === 'string' ? [n] : Array.isArray(n) ? n.flatMap(words) : (n?.children ?? []).flatMap(words));
const text = (view: { toJSON: () => unknown }) => words(view.toJSON() as Node).join('|').replace(/\u00a0/g, ' ');

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(`${WED}T12:00:00`) });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }) as never);
  await AsyncStorage.clear();
  queryClient.clear();
});
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  jest.useRealTimers();
});

describe('1. "completed" on Train and the page behind it say one number', () => {
  const done = (id: string, date: string) => workout({ id, completed_at: `${date}T18:00:00.000Z` }, date, `Workout ${id}`);
  const rows = [done('a', '2026-10-06'), done('b', '2026-11-03'), done('c', '2026-11-23'), workout({ id: 'd' }, '2026-11-27', 'Workout d')];

  it('all three stand under Completed, the newest first', async () => {
    const train = await show(<WorkoutScreen />, rows);
    expect(train.getByText('3 completed')).toBeTruthy();
    await train.unmount();
    const list = await show(<ClientWorkoutViewerScreen />, rows);
    expect(text(list).match(/Completed|To complete|Workout [a-d]/g)).toEqual(['To complete', 'Workout d', 'Completed', 'Workout c', 'Workout b', 'Workout a']);
  });

  it('with nothing ahead it says so, over what is done', async () => {
    const list = await show(<ClientWorkoutViewerScreen />, rows.slice(0, 2));
    expect(text(list)).toMatch(/Nothing planned in the next three weeks\..*Completed.*Workout b.*Workout a/);
    // A finished one is a row, without the sets of its plan.
    expect(list.queryByText(/3 sets/)).toBeNull();
  });
});

describe('3. the page of a finished workout shows what was done', () => {
  const payload = finish(
    { exerciseName: 'Back Squat', plan_order: 1, asked_sets: 3, sets: [set(35, 10), set(40, 8), set(35, 10)] },
    { exerciseName: 'Goblet Squat', instead_of: 2, asked_sets: 3, sets: [set(20, 12), set(20, 12, 'skipped'), set(20, 12, 'skipped')] },
    { exerciseName: 'Pull Up', plan_order: 3, asked_sets: 2, sets: [set(0, 8, 'skipped'), set(0, 8, 'skipped')] },
  );
  const planned = { exercises: [row(1, SQUAT), row(2, BENCH), row(3, PULL, { sets: 2, weight_lbs: null })] };

  it('the real sets, a swapped exercise, one that was left out, and the client\'s own words', async () => {
    const view = await show(<WorkoutAssignmentDetailScreen />, [workout({ ...finished, ...planned, ...payload, post_notes: 'Knee felt fine today.' })]);
    expect(within(view.getByTestId('assignment-block-A')).getByText('3 sets · 35 lb x 10, 40 lb x 8, 35 lb x 10')).toBeTruthy();
    expect(within(view.getByTestId('assignment-block-B')).getByText('Goblet Squat')).toBeTruthy();
    expect(within(view.getByTestId('assignment-block-B')).getByText('1 of 3 sets · 20 lb x 12')).toBeTruthy();
    expect(within(view.getByTestId('assignment-block-C')).getByText('Not done')).toBeTruthy();
    expect(view.getByText('Knee felt fine today.')).toBeTruthy();
    expect(text(view)).not.toMatch(/× 10|Bench press/);
  });

  it('a set corrected afterwards: the saved workout is right, not the finish', async () => {
    const saved = [{ id: 'w1', duration_minutes: 41, notes: '', exercises: [
      { exercise_name: 'Back Squat', plan_assignment_id: 'wed', plan_order: 1, asked_sets: 3, sets_completed: 3, weight_per_set: [35, 45, 35], reps_per_set: [10, 8, 10], notes: 'Left foot further out' },
      { exercise_name: 'Goblet Squat', sets_completed: 1, weight_per_set: [20], reps_per_set: [12] },
    ] }];
    const view = await show(<WorkoutAssignmentDetailScreen />, [workout({ ...finished, ...planned, ...payload })], saved);
    expect(within(view.getByTestId('assignment-block-A')).getByText('3 sets · 35 lb x 10, 45 lb x 8, 35 lb x 10')).toBeTruthy();
    expect(within(view.getByTestId('assignment-block-A')).getByText('Left foot further out')).toBeTruthy();
    expect(within(view.getByTestId('assignment-block-B')).getByText('1 of 3 sets · 20 lb x 12')).toBeTruthy();
    expect(within(view.getByTestId('assignment-block-C')).getByText('Not done')).toBeTruthy();
    expect(view.getByText('41 min · 3 exercises')).toBeTruthy();
  });

  it('an exercise of the plan done a second time stands once for each time, by its row first and then by its name', async () => {
    const again = finish(
      { exerciseName: 'Back Squat', plan_order: 1, asked_sets: 3, sets: [set(35, 10), set(35, 10), set(35, 10)] },
      { exerciseName: 'Back Squat', instead_of: 2, asked_sets: 3, sets: [set(40, 8), set(40, 8), set(40, 8)] },
      { exerciseName: 'Pull Up', plan_order: 3, asked_sets: 2, sets: [set(0, 8), set(0, 8)] },
      { exerciseName: 'Back Squat', sets: [set(30, 10), set(30, 10), set(30, 10)] },
    );
    const sets = (weight: number, reps: number, n = 3) => ({ sets_completed: n, weight_per_set: Array(n).fill(weight), reps_per_set: Array(n).fill(reps) });
    const saved = [{ id: 'w1', duration_minutes: 41, notes: '', exercises: [
      { exercise_name: 'Back Squat', plan_assignment_id: 'wed', plan_order: 1, asked_sets: 3, ...sets(35, 10) },
      { exercise_name: 'Back Squat', ...sets(40, 8) },
      { exercise_name: 'Pull Up', plan_assignment_id: 'wed', plan_order: 3, asked_sets: 2, ...sets(0, 8, 2) },
      { exercise_name: 'Back Squat', ...sets(30, 10) },
    ] }];
    const view = await show(<WorkoutAssignmentDetailScreen />, [workout({ ...finished, ...planned, ...again })], saved);
    expect(view.getByText('41 min · 4 exercises')).toBeTruthy();
    expect(text(view).match(/3 sets · \d+ lb/g)).toEqual(['3 sets · 35 lb', '3 sets · 40 lb', '3 sets · 30 lb']);
  });

  it.each([['none', {}], ['one that cannot be read', { completion_payload: { exercises: [null, { sets: 'x' }] } }]])('an old workout without its sets keeps the plan: %s', async (_what, extra) => {
    const view = await show(<WorkoutAssignmentDetailScreen />, [workout({ ...finished, ...extra })]);
    expect(view.getAllByText('3 sets × 10 reps · 35 lb · rest 1:00')).toHaveLength(2);
    expect(view.getByText('About 55 min · 2 exercises')).toBeTruthy();
  });
});

describe('4. a note of a ready program is not signed by the coach', () => {
  const READY = 'REPS. RPE 2. WARM-UP. Small, easy movement.';
  const READS = 'Warm-up, effort 2 of 10. Small, easy movement.';
  const train = (first: Extra, second: Extra = {}) => show(<WorkoutScreen />, [workout({ exercises: [row(1, SQUAT, first), row(2, BENCH, second)] })]);

  it('it stands in the row of its exercise, and there is no letter', async () => {
    const view = await train({ notes: READY });
    expect(view.queryByTestId('train-coach-note')).toBeNull();
    expect(within(view.getByTestId('train-block-A')).getByText(READS.replace('effort 2 of 10', 'effort\u00a02\u00a0of\u00a010'))).toBeTruthy();
  });

  it('a note the coach wrote is a letter with the name, also when a ready one stands before it', async () => {
    const view = await train({ notes: READY }, { notes: 'REPS. Pause at the bottom.' });
    expect(within(view.getByTestId('train-coach-note')).getByText('Pause at the bottom.')).toBeTruthy();
    expect(view.getByTestId('train-coach-note-author').props.children).toBe('Sam');
  });
});
