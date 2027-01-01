/**
 * RUN-LOG part 2, two ways a normal person walks.
 * 1. Correcting a saved workout that holds a run, on a server that does not know the numbers of a run yet (today's).
 * 2. What the client wrote to a run inside a workout is read by the coach, and is still there after one answer was changed.
 */
import React from 'react';
import { Alert, View } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGoBack = jest.fn();
let mockRouteParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: mockRouteParams }),
  useFocusEffect: () => undefined,
}));
const mockPut = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { put: (...a: unknown[]) => mockPut(...a) },
  workoutApi: { update: (id: string, b: unknown) => mockPut(`/workouts/${id}`, b) },
  coachApi: { putWorkoutComment: jest.fn(), deleteWorkoutComment: jest.fn() },
  preferencesApi: { get: jest.fn().mockResolvedValue({ data: { units: 'imperial' } }) },
}));
jest.mock('../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), error: jest.fn(), success: jest.fn() },
}));

import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';
import { completedExercisePayload, type LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import { WorkoutsTab } from '../screens/coach/client-detail/WorkoutsTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import { testColors } from '../screens/client/wearables/recoveryTestColors';
import { mapCoachWorkoutSessions } from '../utils/workout/workoutLogging';
import { answersOf, runOf } from '../utils/run/runAnswers';
import { readRun, runPayload } from '../utils/run/runLog';

const NOTE = 'Left knee hurt from mile 2.';
const began = new Date(2027, 0, 1, 18, 30).getTime();
/** As the workout page saves it. */
const RUN = completedExercisePayload({
  exerciseId: 'seed:cardio-008', exerciseName: 'Outdoor Run', muscleGroup: 'cardio', restSec: 0, notes: NOTE, sets: [{ weight: 0, reps: 0, completed: true }],
  run: { kind: 'Outdoor Run', when: 'done', endedAt: began + 1_680_000, seconds: 1680, meters: 4988.97, felt: 6, system: 'imperial' },
});
/** Today's server keeps the words and not the two numbers. */
const { duration_seconds: _s, distance_meters: _m, ...KEPT } = RUN;
const SQUAT = { exercise_name: 'Goblet Squat', muscle_group: 'legs', sets_completed: 1, weight_per_set: [40], reps_per_set: [10], notes: '' };

let qc: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });

it('a saved workout with a run in it can be corrected on today\'s server', async () => {
  mockPut.mockImplementation(async (_url: string, body: { exercises: object[] }) => {
    const unknown = body.exercises.flatMap((e, i) => ['duration_seconds', 'distance_meters'].filter((f) => f in e).map((f) => `exercises.${i}.property ${f} should not exist`));
    if (unknown.length) throw Object.assign(new Error('400'), { isAxiosError: true, response: { status: 400, data: { message: unknown } } });
    return { data: {} };
  });
  mockRouteParams = { workout: JSON.stringify({ id: 'w1', workout_name: 'Mine', notes: '', duration_minutes: 50, exercises: [SQUAT, KEPT] } as LoggedWorkout) };
  const frame = { x: 0, y: 0, width: 390, height: 844 };
  await render(
    <QueryClientProvider client={qc}><SafeAreaProvider initialMetrics={{ frame, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}><WorkoutHistoryEditScreen /></SafeAreaProvider></QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByText('Goblet Squat')).toBeTruthy());
  await act(async () => { fireEvent.press(screen.getByLabelText('Add set to Goblet Squat')); });
  await act(async () => { fireEvent.press(screen.getByLabelText('Save workout changes')); });
  expect((Alert.alert as jest.Mock).mock.calls.map((c) => c.slice(0, 2))).toEqual([]);
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});

const row = { id: 'run', workout_name: 'Quick Workout', workout_type: 'strength', date: '2027-01-01T00:00:00.000Z', created_at: '2027-01-02T02:13:00.000Z', duration_minutes: 28, notes: '', comments: [], exercises: [KEPT] };

it('the coach reads what the client wrote to the run', async () => {
  await render(
    <QueryClientProvider client={qc}><View>
      <WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientId="c" clientName="Maya Lopez" workoutSessions={mapCoachWorkoutSessions([row]) as never} />
    </View></QueryClientProvider>,
  );
  expect(screen.getByText(new RegExp(NOTE))).toBeTruthy();
});

it('it is still there after one answer of the run was changed', () => {
  const run = readRun(row)!;
  const again = runOf({ ...answersOf(run), meters: 5000 }, run.words)!;
  expect(JSON.stringify(runPayload(again, 'imperial'))).toContain(NOTE);
});
