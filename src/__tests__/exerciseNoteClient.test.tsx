/**
 * ROW-NOTE-M: what the coach wrote on an exercise is on the client's workout page before the start, and over the sets in
 * the live workout. Both drew it before this job; these cases keep it so, and keep an exercise without a note free of
 * an empty line.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../utils/date', () => ({ ...jest.requireActual('../utils/date'), getTodayString: () => '2026-12-22' }));
jest.mock('../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: { getById: (id: string) => Promise.resolve({ data: { id, name: id === 'run' ? 'Treadmill Run' : 'Back Squat' } }) },
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), getParent: () => undefined, addListener: () => jest.fn() }),
  useFocusEffect: () => undefined,
  useRoute: () => ({ params: { assignmentId: 'asg-1' } }),
}));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] }) }));
jest.mock('../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { run: 'Treadmill Run', squat: 'Back Squat' }, loading: false }) }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-a', role: 'client' }) }));
jest.mock('../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => Promise.resolve(null) }));
let mockAssignment: unknown;
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({ data: mockAssignment, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));

import WorkoutAssignmentDetailScreen from '../screens/client/WorkoutAssignmentDetailScreen';
import { ExerciseCard } from '../screens/client/active-workout/ExerciseCard';
import { makeStyles } from '../screens/client/active-workout/styles';
import { testColors } from '../screens/client/wearables/recoveryTestColors';
import { buildActiveWorkoutExercises } from '../utils/workout/buildActiveWorkout';
import { TrainDay } from '../screens/client/train/TrainToday';

const plan = (note: string | null) => ({
  id: 'plan-1', coach_id: 'coach-1', name: 'Run day', type: 'cardio', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
  exercises: [
    { id: 'r1', workout_plan_id: 'plan-1', exercise_external_id: 'run', order: 1, sets: 1, reps_or_duration_seconds: 1, unit: 'reps', weight_lbs: null, rest_seconds: null, superset_group_id: null, notes: note },
    { id: 'r2', workout_plan_id: 'plan-1', exercise_external_id: 'squat', order: 2, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null },
  ],
});
/** The lines drawn for one exercise on the page before the start. */
async function lines(note: string | null, order: number) {
  mockAssignment = {
    id: 'asg-1', workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1',
    scheduled_for: '2026-12-22T00:00:00.000Z', completed_at: null, workout_plan: plan(note),
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(<QueryClientProvider client={client}><WorkoutAssignmentDetailScreen /></QueryClientProvider>);
  await view.findByText('Treadmill Run');
  return { view, count: view.getByTestId(`assignment-row-${order}`).children.length };
}
async function liveCard(note: string | null) {
  const [row] = buildActiveWorkoutExercises(plan(note) as Parameters<typeof buildActiveWorkoutExercises>[0]);
  return render(
    <ExerciseCard
      exercise={{ ...row, exerciseName: 'Treadmill Run', sets: [{ reps: 1, weight: 0, completed: false }] } as never}
      exIdx={0} onUpdateSet={jest.fn()} onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveExercise={jest.fn()}
      onOpenExerciseDetail={jest.fn()} colors={testColors} styles={makeStyles(testColors)}
    />,
  );
}

describe('ROW-NOTE-M: the client reads the note', () => {
  it('c1 on the workout page before the start, as one more line under that exercise only', async () => {
    const { view, count } = await lines('1 mile, easy pace', 1);
    expect(view.getByText('1 mile, easy pace')).toBeTruthy();
    expect(count).toBe(3);
    expect(view.getByTestId('assignment-row-2').children).toHaveLength(2);
  });

  it('c2 no note adds no line there', async () => {
    expect((await lines(null, 1)).count).toBe(2);
  });

  it('c3 in the live workout, and nothing when there is none', async () => {
    expect((await liveCard('1 mile, easy pace')).getByText('Coach note: 1 mile, easy pace')).toBeTruthy();
    expect((await liveCard(null)).queryByTestId('coach-note-0')).toBeNull();
  });

  it('c4 a long word wraps in both: neither line is cut short or kept to one line', async () => {
    const long = 'x'.repeat(200);
    const { view } = await lines(long, 1);
    const live = await liveCard(long);
    for (const line of [view.getByText(long), live.getByText(`Coach note: ${long}`)]) {
      expect(line.props.numberOfLines).toBeUndefined();
      expect(line).not.toHaveStyle({ flexShrink: 0 });
    }
  });

  /** The page the client's day opens with; the first note of the plan is under the coach's name. */
  const day = (note: string | null) => render(
    <TrainDay
      workout={{ id: 'asg-1', workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1', scheduled_for: '2026-12-22', completed_at: null, workout_plan: plan(note) } as never} hasAny state="ready" coachless={false} coachId="coach-1"
      userId="client-a" onStart={jest.fn()} onRetry={jest.fn()} today="2026-12-22"
    />,
  );

  it.each([['REPS. 1 mile, easy pace'], ['SECONDS. 1 mile, easy pace']])('c5 the old first word of "%s" is not shown, on any of the three pages', async (note) => {
    const { view } = await lines(note, 1);
    expect(view.getByText('1 mile, easy pace')).toBeTruthy();
    expect((await liveCard(note)).getByText('Coach note: 1 mile, easy pace')).toBeTruthy();
    const train = await day(note);
    expect(train.getByText(/1 mile, easy pace/)).toBeTruthy();
    for (const page of [view, train]) expect(page.queryByText(/REPS\.|SECONDS\./)).toBeNull();
  });

  it.each([['REPS.'], ['SECONDS. '], ['  ']])('c6 "%s" alone is no note: no line, on any of the three pages', async (note) => {
    expect((await lines(note, 1)).count).toBe(2);
    expect((await liveCard(note)).queryByTestId('coach-note-0')).toBeNull();
    expect(JSON.stringify((await day(note)).toJSON())).toBe(JSON.stringify((await day(null)).toJSON()));
  });
});
