/**
 * Convert a coach-assigned workout plan into the session payload the
 * ActiveWorkout screen expects. Extracted from WorkoutAssignmentDetailScreen
 * so the logic is unit-testable without pulling React Native into the test
 * runtime.
 */

import type {
  AssignmentExercise,
  WorkoutPlanExercise,
} from '../../api/workoutBuilderApi';
import { exerciseById } from './exerciseSearch';
import { unitField, type ExerciseUnit } from './exerciseUnit';
import { toServerMuscleGroup } from './muscleGroup';
import { noteForClient } from '../coach/exerciseNote';

/** A frozen assignment row or a live plan row (older replies). */
type SeedRow = AssignmentExercise | WorkoutPlanExercise;

export interface SessionExerciseSeed {
  exerciseId: string;
  exerciseName: string;
  sets: number;
  reps: number;
  restSec: number;
  /** The coach left the rest empty: `restSec` is the timer's own 60, and nothing is written as a rest. */
  restEmpty?: true;
  workoutPlanExerciseId?: string;
  /** Coach target weight (lb, 0 = bodyweight); ActiveWorkout pre-fills each set with it. */
  weightLbs?: number;
  /** The coach's note for this exercise, shown during the live workout. */
  coachNote?: string;
  /** The exercise list's muscle, in the server's words; an exercise the list does not have is saved without one. */
  muscleGroup?: string;
  /** TIMED-SETS-M: the row's unit as the server sent it; absent reads reps. */
  unit?: ExerciseUnit;
  /** The row's order on the assignment, sent back as plan_order (b#1219). */
  planOrder?: number;
  /** CLIENT-FRESH-READ-M: rows next to each other with the same one are a superset, so a started workout is drawn as it began. */
  supersetGroupId?: string;
}

export function buildActiveWorkoutExercises(
  plan: { exercises: readonly SeedRow[] },
): SessionExerciseSeed[] {
  return [...plan.exercises]
    .sort((a, b) => a.order - b.order)
    .map(exerciseToSessionSeed);
}

// A frozen snapshot row has no plan-row id: it is left out, never made up,
// and an empty catalog id falls back to an assignment-local key by order.
function exerciseToSessionSeed(ex: SeedRow): SessionExerciseSeed {
  const coachNote = noteForClient(ex.notes);
  const id = ex.exercise_external_id
    || (ex.id ? `plan-exercise:${ex.id}` : `assignment-exercise:${ex.order}`);
  const listed = exerciseById(id);
  return {
    exerciseId: id,
    exerciseName: prettifyExerciseName(ex.exercise_external_id) || 'Exercise',
    sets: ex.sets,
    reps: ex.reps_or_duration_seconds,
    restSec: ex.rest_seconds ?? 60,
    ...(ex.rest_seconds == null ? { restEmpty: true } : {}),
    ...(ex.id ? { workoutPlanExerciseId: ex.id } : {}),
    // The coach's weight as written, 0 (bodyweight) included; null = left empty.
    ...(typeof ex.weight_lbs === 'number' && ex.weight_lbs >= 0 ? { weightLbs: ex.weight_lbs } : {}),
    ...(coachNote ? { coachNote } : {}),
    ...(listed && !toServerMuscleGroup(listed.muscle) ? { muscleGroup: toServerMuscleGroup(listed.muscle) } : {}),
    ...unitField(ex.unit),
    ...(typeof ex.order === 'number' ? { planOrder: ex.order } : {}),
    ...(ex.superset_group_id ? { supersetGroupId: ex.superset_group_id } : {}),
  };
}

export function prettifyExerciseName(externalId: string): string {
  if (!externalId) return '';
  // EXERCISE-LIST-M: the list's own name for its id; a numbered id it does not hold says nothing to a reader.
  const listed = exerciseById(externalId);
  if (listed) return listed.name;
  const stripped = externalId.replace(/^seed:/i, '');
  if (/^\d+$/.test(stripped) || /^seed:[a-z]+-\d+$/i.test(externalId)) return 'Exercise';
  return stripped
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}
