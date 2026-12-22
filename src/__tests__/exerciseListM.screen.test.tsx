/**
 * EXERCISE-LIST-M (#ALM-E170): the real screens on the list inside the app, with no connection: Add exercise in the
 * live workout, the client's routine builder, a kept session and a saved routine that hold an old name, and the
 * plan page. Only the edges are stand-ins: the phone's database file, the server and the workout store.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { routineToSessionExercises } from '../utils/workout/workoutLogging';
import type { ClientWorkoutAssignmentWithPlan } from '../api/workoutBuilderApi';

jest.mock('../config/featureFlags', () => ({ featureFlags: { romanChat: false } }));
jest.mock('../utils/date', () => ({ ...jest.requireActual('../utils/date'), getTodayString: () => '2026-12-22' }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'member-list', role: 'student', coach_id: 'coach-fixture' }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), getParent: () => undefined,
    addListener: () => () => undefined,
  }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: () => undefined,
}));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
const mockLoadSession = jest.fn();
jest.mock('../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: (...a: unknown[]) => mockLoadSession(...a),
  saveActiveWorkoutSession: jest.fn(async () => undefined),
  clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../components/tutorial/TutorialTarget', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../components/HapticPressable', () => ({ __esModule: true, default: jest.requireActual('react-native').Pressable }));
jest.mock('../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
const mockCreate = jest.fn();
const mockCreateRoutine = jest.fn();
jest.mock('../hooks/useApi', () => ({
  useCreateWorkout: () => ({
    isPending: false,
    mutate: async (payload: unknown, options: { onSuccess: (value: unknown) => void }) => options.onSuccess(await mockCreate(payload)),
  }),
  useRoutines: () => ({ data: undefined }),
  useCreateRoutine: () => ({ mutate: mockCreateRoutine, isPending: false }),
  useUpdateRoutine: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteRoutine: () => ({ mutate: jest.fn() }),
}));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})) } }));
let mockPlans: unknown[] = [];
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: mockPlans, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../offline', () => ({
  queueWorkout: jest.fn(async () => ({ id: 'queued-list', alreadySynced: false })),
  settleQueuedWorkout: jest.fn(async () => undefined), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(async () => undefined),
}));
let mockHistory: unknown[] = [];
jest.mock('../services/api', () => ({
  __esModule: true,
  // No connection: every read of the server fails.
  default: { get: () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })) },
  workoutApi: { getAll: jest.fn(async () => ({ data: mockHistory })) },
}));
// The phone's database file, as an install from before this change left it.
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    execAsync: async () => undefined,
    getAllAsync: async () => [
      { id: 'ex_1', name: 'Push-Ups', muscle: 'chest', equipment: 'bodyweight', imageUrl: null },
      { id: 'ex_2', name: 'Barbell Squat', muscle: 'legs', equipment: 'barbell', imageUrl: null },
    ],
  }),
}));

import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import ClientWorkoutViewerScreen from '../screens/client/ClientWorkoutViewerScreen';
import RoutineBuilderScreen from '../screens/client/RoutineBuilderScreen';

let qc: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockLoadSession.mockResolvedValue(null);
  mockCreate.mockResolvedValue({ id: 'saved-list' });
  mockHistory = [];
  mockPlans = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => {
  await cleanup();
  qc.clear();
  jest.restoreAllMocks();
});
const open = (screen: React.ReactElement) => render(<QueryClientProvider client={qc}>{screen}</QueryClientProvider>);
type View = Awaited<ReturnType<typeof open>>;
const press = (view: View, target: Parameters<typeof fireEvent.press>[0]) => act(async () => { fireEvent.press(target); });

async function finish(view: View) {
  await press(view, view.getByLabelText('Finish workout'));
  const confirm = (Alert.alert as jest.Mock).mock.calls.find((args) => args[0] === 'Finish workout?');
  await act(async () => { await confirm[2].find((b: { text: string }) => b.text === 'Finish').onPress(); });
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
  return mockCreate.mock.calls[0][0].exercises as Array<Record<string, unknown>>;
}

describe('Add exercise in the live workout', () => {
  async function picker() {
    mockParams = { routineName: 'Quick Workout', exercises: '[]' };
    const view = await open(<ActiveWorkoutScreen />);
    await press(view, view.getByText('Add exercise'));
    return { view, search: await view.findByPlaceholderText('Search exercises...') };
  }

  it('opens on our own list, most used first, and one letter searches it', async () => {
    const { view, search } = await picker();
    expect(await view.findByText('Bodyweight Squat')).toBeTruthy();
    expect(view.queryByText('Push-Ups')).toBeNull();
    expect(view.getAllByText('Chest \u00b7 body weight').length).toBeGreaterThan(0);
    await fireEvent.changeText(search, 'z');
    expect(view.getByText('Zercher Squat')).toBeTruthy();
    expect(view.queryByText('Bodyweight Squat')).toBeNull();
  });

  it('the chip row keeps its height above the long list', async () => {
    const { view } = await picker();
    let row = view.getByText('Stretching').parent;
    while (row && !row.props.horizontal) row = row.parent;
    // A scroll view shrinks by default, by its share of the content: next to 392 rows this one was 0 or 1 point high.
    expect(StyleSheet.flatten(row?.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
  });

  it('"press up" finds Push Up; it reads BW, an added weight shows, and it saves with its name and muscle', async () => {
    const { view, search } = await picker();
    await fireEvent.changeText(search, 'press up');
    await press(view, view.getByText('Push Up'));
    await waitFor(() => expect(view.getAllByText('BW \u00d7 10')).toHaveLength(2));
    await fireEvent.changeText(view.getByTestId('set-weight-0-0'), '20');
    await press(view, view.getByTestId('set-done-0-0'));
    await waitFor(() => expect(view.getByText('20 lb \u00d7 10')).toBeTruthy());
    expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Push Up', muscle_group: 'chest', weight_per_set: [20] })]);
  });
});

describe('the client\'s routine builder', () => {
  async function picker() {
    mockParams = {};
    const view = await open(<RoutineBuilderScreen />);
    await press(view, view.getByLabelText('Add exercise'));
    await waitFor(() => expect(view.getByText(/results?$/)).toBeTruthy());
    return { view, search: view.getByLabelText('Search exercises') };
  }

  it('opens on the 392 rows, searches from the first letter, and has the stretching chip', async () => {
    const { view, search } = await picker();
    expect(view.getByText('392 results')).toBeTruthy();
    await fireEvent.changeText(search, 'z');
    expect(view.getByText('12 results')).toBeTruthy();
    expect(view.getByLabelText('Add Zercher Squat')).toBeTruthy();
    await fireEvent.changeText(search, '');
    await press(view, view.getByLabelText('Filter stretching'));
    expect(view.getByText('41 results')).toBeTruthy();
    expect(view.getByLabelText('Add Hip Flexor Stretch')).toBeTruthy();
  });

  it('"press up" finds Push Up first, and the routine saves it by its name', async () => {
    const { view, search } = await picker();
    await fireEvent.changeText(search, 'press up');
    expect(view.getAllByLabelText(/^Add .*Push Up$/)[0].props.accessibilityLabel).toBe('Add Push Up');
    await press(view, view.getByLabelText('Add Push Up'));
    await fireEvent.changeText(view.getByLabelText('Routine name'), 'Push day');
    await press(view, view.getByLabelText('Save routine'));
    await waitFor(() => expect(mockCreateRoutine).toHaveBeenCalledTimes(1));
    expect(mockCreateRoutine.mock.calls[0][0].exercises).toEqual([expect.objectContaining({ exercise_name: 'Push Up', muscle_group: 'chest' })]);
  });
});

describe('work that holds an old name', () => {
  // Last time was saved under the list's name.
  const LAST = [{ id: 'last', exercises: [{
    exercise_name: 'Push Up', muscle_group: 'chest', sets_completed: 3, weight_per_set: [0, 0, 0], reps_per_set: [14, 13, 12],
  }] }];
  async function readsAsPushUps(view: View) {
    await waitFor(() => expect(view.getAllByText('BW \u00d7 10')).toHaveLength(2));
    expect(view.getAllByText('Push-Ups').length).toBeGreaterThan(0);
    await waitFor(() => expect(view.getByLabelText('Use previous set 1: body weight, 14 reps')).toBeTruthy());
    await press(view, view.getByTestId('set-done-0-0'));
    expect(await finish(view)).toEqual([expect.objectContaining({ exercise_name: 'Push-Ups', muscle_group: 'chest', sets_completed: 1 })]);
  }

  it('a kept session with Push-Ups opens, reads BW, keeps its previous sets and saves', async () => {
    mockHistory = LAST;
    mockLoadSession.mockResolvedValue({ isStale: false, session: {
      version: 1, startedAtMs: Date.now() - 60000, updatedAtMs: Date.now(), routineName: 'Quick Workout', exercisesJson: '[]',
      idempotencyKey: '0b6f2a3e-4b1c-4d2e-9f00-1a2b3c4d5e6f', workoutNotes: '',
      sessionExercises: [{ exerciseId: 'ex_before', exerciseName: 'Push-Ups', muscleGroup: 'chest', restSec: 60,
        sets: [0, 1, 2].map(() => ({ weight: 0, reps: 10, completed: false })) }],
    } });
    mockParams = { routineName: 'Quick Workout', exercises: '[]', resume: true };
    await readsAsPushUps(await open(<ActiveWorkoutScreen />));
  });

  it('a saved routine with Push-Ups opens, reads BW, keeps its previous sets and saves', async () => {
    mockHistory = LAST;
    const exercises = routineToSessionExercises({ id: 'routine-7', name: 'My push day', exercises: [{
      exercise_name: 'Push-Ups', muscle_group: 'chest', default_sets: 3, default_reps: 10, default_rest_seconds: 60, catalog_exercise_id: null,
    }] });
    mockParams = { routineId: 'routine-7', routineName: 'My push day', exercises: JSON.stringify(exercises) };
    await readsAsPushUps(await open(<ActiveWorkoutScreen />));
  });
});

it('the plan page with no answer from the server shows the list\'s names and BW', async () => {
  const row = (id: string, order: number) => ({
    exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 0, rest_seconds: 60, superset_group_id: null, notes: null,
  });
  mockPlans = [{
    id: 'asg-1', workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1', scheduled_for: '2026-12-22T12:00:00',
    completed_at: null, post_rpe: null, post_notes: null, snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, snapshot_source: true, roman_adjusted_sets: [],
    workout_plan: { id: 'plan-1', coach_id: 'coach-1', name: 'Upper A', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null, exercises: [] },
    exercises: [row('seed:bw-035', 1), row('seed:push-001', 2), row('0025', 3)],
  } as unknown as ClientWorkoutAssignmentWithPlan];
  const view = await open(<ClientWorkoutViewerScreen />);
  await waitFor(() => expect(view.getByText('Chin Up')).toBeTruthy());
  expect(view.getByText('Barbell Bench Press')).toBeTruthy();
  expect(view.getByText('Exercise 3')).toBeTruthy();
  expect(view.getAllByText(/BW prescribed$/)).toHaveLength(1);
  expect(view.getAllByText(/0 lb prescribed$/)).toHaveLength(2);
});
