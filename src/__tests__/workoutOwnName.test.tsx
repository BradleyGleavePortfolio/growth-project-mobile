/**
 * FIRST-WEEK-M: a workout of a ready program has one name on every page, its own ("Session A"), as on Home, in Train and in
 * the Calendar. "Week 1 · Steady Foundations · Session A" stays what is stored and sent.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { ClientWorkoutAssignmentWithPlan } from '../api/workoutBuilderApi';

const LONG = 'Week 1 · Steady Foundations · Session A';
jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false }));
jest.mock('../config/featureFlags', () => {
  const real = jest.requireActual('../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientHomeRings: true, clientTrainV2: true } };
});
const mockSaved = { id: 'saved', workout_name: 'Week 1 · Steady Foundations · Session A', notes: '',
  exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }] };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn(), navigate: (...a: unknown[]) => mockNavigate(...a), getParent: () => ({ navigate: jest.fn() }) }),
  useRoute: () => ({ params: { assignmentId: 'a-1', workout: JSON.stringify(mockSaved) } }),
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(() => { run(); }, [run]),
}));
const mockNavigate = jest.fn();
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('../theme/ThemeProvider', () => {
  const { lightTokens } = jest.requireActual('../theme/tokens');
  return { useTheme: () => ({ colors: lightTokens, semanticColors: lightTokens }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../services/api', () => ({ __esModule: true, default: { put: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
let mockSession: { session: unknown } | null = null;
jest.mock('../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => mockSession }));
jest.mock('../offline', () => ({ countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, workoutSyncEvents: { on: jest.fn(), off: jest.fn() } }));
jest.mock('../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false }) }));
jest.mock('../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
const mockAssignment = { id: 'a-1', completed_at: null, workout_plan: { id: 'plan', name: 'Week 1 · Steady Foundations · Session A', type: 'strength',
  duration_estimate_minutes: 25, exercises: [{ exercise_external_id: 'squat', order: 1, sets: 1, reps_or_duration_seconds: 5, unit: 'reps',
    weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null }] } } as unknown as ClientWorkoutAssignmentWithPlan;
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({ data: mockAssignment, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
import WorkoutAssignmentDetailScreen from '../screens/client/WorkoutAssignmentDetailScreen';
import WorkoutSyncCards from '../components/workout/WorkoutSyncCards';
import { refusedView } from '../components/workout/RefusedWorkoutCard';
import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';

it('Edit workout', async () => {
  const view = await render(<WorkoutHistoryEditScreen />);
  expect(view.getByText('Session A')).toBeTruthy();
  expect(view.queryByText(LONG)).toBeNull();
});

it("the workout's own page, and what a screen reader says of Start", async () => {
  const view = await render(<WorkoutAssignmentDetailScreen />);
  expect(await view.findByText('Session A')).toBeTruthy();
  expect(view.queryByText(LONG)).toBeNull();
  expect(view.getByTestId('assignment-start').props.accessibilityHint).toBe('Opens Session A as a live workout');
});

it('"Workout in progress" on Train; the workout that opens keeps the name that is stored and sent', async () => {
  const sets = [{ weight: 135, reps: 8, completed: true }];
  mockSession = { session: { version: 1, startedAtMs: Date.now(), updatedAtMs: Date.now(), routineName: LONG, exercisesJson: '[]', sessionExercises: [{ exerciseId: 'squat', exerciseName: 'Back squat', sets }] } };
  const view = await render(<WorkoutSyncCards userId="client-1" />);
  const card = await view.findByTestId('workout-resume-card');
  expect([!!view.getByText('Session A'), view.queryByText(LONG), card.props.accessibilityLabel]).toEqual([true, null, 'Resume workout: Session A']);
  await fireEvent.press(card);
  expect(mockNavigate).toHaveBeenCalledWith('ActiveWorkout', expect.objectContaining({ routineName: LONG }));
});

it('the card of a workout that was not accepted', () => {
  expect(refusedView({ workout_name: LONG }).name).toBe('Session A');
  expect(refusedView({}).name).toBe('Workout');
});
