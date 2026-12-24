/**
 * K3FIX-SNAPSHOT: the one rule for what a client assignment shows and starts.
 *
 * Since MWB-1 the server freezes the plan when it is assigned. The reads return
 * the frozen rows as top-level `exercises` (`snapshot_source: true`) and the
 * frozen name and type on `snapshot`, so the coach's later edits to the live
 * `workout_plan` never change an assignment. Only a reply without the
 * `exercises` field (a server before MWB-1) falls back to the live rows; an
 * empty frozen list stays empty.
 *
 * Coach-approved Roman set changes are laid over the rows by `order`. The
 * server also writes them into the snapshot, so on the frozen path the overlay
 * changes nothing. A server that says itself what the coach changed on the day
 * (`coach_changes`) sends rows that stand as they are.
 */
import type {
  AssignmentExercise,
  ClientWorkoutAssignmentWithPlan,
  WorkoutType,
} from '../../api/workoutBuilderApi';
import { coachChanges, toldChanges, type CoachChanges } from './coachChanges';
import { overlayRomanAdjustedSets } from './romanAdjustedSets';

export interface AssignmentPrescription {
  name: string;
  type: WorkoutType | undefined;
  /** The live plan's estimate: a snapshot saves no duration. None once the coach changed the exercises of the day. */
  durationMinutes: number | null;
  /** Sorted by `order`, coach-approved Roman sets applied. */
  exercises: AssignmentExercise[];
  /** What the coach changed on this day. */
  changes: CoachChanges;
}

type Named = {
  snapshot?: { plan_name?: string } | null;
  workout_plan?: { name?: string } | null;
};

/** The assignment's name as the client sees it: the frozen name when saved. */
export function assignmentPlanName(a: Named): string | undefined {
  return a.snapshot?.plan_name || a.workout_plan?.name;
}

export function assignmentPrescription(
  a: ClientWorkoutAssignmentWithPlan,
): AssignmentPrescription {
  const canonical = a.exercises !== undefined || a.snapshot_source === true;
  const rows = [...(canonical ? a.exercises ?? [] : a.workout_plan?.exercises ?? [])].sort((x, y) => x.order - y.order);
  const changes = coachChanges(a, rows);
  return {
    name: assignmentPlanName(a) ?? '',
    type: a.snapshot?.plan_type ?? a.workout_plan?.type,
    durationMinutes: changes.changedExercises ? null : a.workout_plan?.duration_estimate_minutes ?? null,
    exercises: toldChanges(a) ? rows : overlayRomanAdjustedSets(rows, a.roman_adjusted_sets).exercises,
    changes,
  };
}
