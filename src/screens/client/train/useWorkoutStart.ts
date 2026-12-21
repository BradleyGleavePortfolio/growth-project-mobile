/**
 * What Train opens the logger with for a coach's workout: its plan rows with their names, as TrainDay's Start
 * workout builds it. MISSED-DAY-CARD-M: the missed-day card's "Log it for {day}" opens the same workout the same way.
 */
import { useMemo } from 'react';
import { useExerciseNames } from '../../../hooks/useExerciseNames';
import { assignmentPrescription } from '../../../utils/workout/assignmentPrescription';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import type { StartParams, TrainWorkout } from './TrainToday';

export function useWorkoutStart(workout: TrainWorkout | null) {
  const plan = useMemo(() => (workout ? assignmentPrescription(workout) : null), [workout]);
  const ids = useMemo(() => (plan?.exercises ?? []).map((e) => e.exercise_external_id), [plan]);
  // Start waits for the names: the session copies them at Start (as WorkoutAssignmentDetail does).
  const { names, loading } = useExerciseNames(ids);
  /** The logger's params, or null while the names load or with no workout. */
  const params = (): StartParams | null => {
    if (!workout || !plan || loading) return null;
    const exercises = buildActiveWorkoutExercises({ exercises: plan.exercises })
      .map((e) => ({ ...e, exerciseName: names[e.exerciseId] || e.exerciseName }));
    return { routineId: workout.workout_plan?.id ?? workout.workout_plan_id, routineName: plan.name, exercises: JSON.stringify(exercises), assignmentId: workout.id };
  };
  return { plan, names, loading, params };
}
