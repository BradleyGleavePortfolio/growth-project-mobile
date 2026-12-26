/**
 * CLIENT-FRESH-READ-M: what a workout that was started on this phone, and is saved there, means beside the coach's newest
 * one. Home, the "Workout in progress" card, Train and the workout's page all ask here; the rule stands nowhere else.
 *
 * With something entered it is under way: it keeps the exercises it began with, whatever the coach changes. With nothing
 * entered it holds no work: it counts only as long as its exercises are still the coach's.
 */
import type { AssignmentExercise, ClientWorkoutAssignmentWithPlan } from '../../api/workoutBuilderApi';
import type { PersistedActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { assignmentPrescription, type AssignmentPrescription } from './assignmentPrescription';
import { buildActiveWorkoutExercises, type SessionExerciseSeed } from './buildActiveWorkout';
import { unitOf } from './exerciseUnit';
import { isUntouchedSession } from './workoutLogging';

/** The list the workout began with; null when it cannot be read. */
function startedSeeds(saved: PersistedActiveWorkoutSession): SessionExerciseSeed[] | null {
  try {
    const list: unknown = JSON.parse(saved.exercisesJson);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/** Done back to back with the row before it; the ids themselves say nothing. */
const joined = (rows: SessionExerciseSeed[], i: number) => !!rows[i].supersetGroupId && rows[i].supersetGroupId === rows[i - 1]?.supersetGroupId;
const inSuperset = (rows: SessionExerciseSeed[], i: number) => joined(rows, i) || (i + 1 < rows.length && joined(rows, i + 1));
/** Same rows, same order, the same supersets. Another name or note is no other exercise. `numbers`: the rows' own too. */
function sameExercises(was: SessionExerciseSeed[], now: SessionExerciseSeed[], numbers: boolean): boolean {
  return was.length === now.length && was.every((a, i) => {
    const b = now[i];
    return a.exerciseId === b.exerciseId && a.sets === b.sets && a.reps === b.reps && a.restSec === b.restSec && a.weightLbs === b.weightLbs
      // In a superset the longest rest that is written counts, so an empty one is not the 60 the timer reads for it.
      && (!inSuperset(now, i) || !a.restEmpty === !b.restEmpty)
      && unitOf(a) === unitOf(b) && (!numbers || a.planOrder === b.planOrder) && joined(was, i) === joined(now, i);
  });
}

/** `rows`: the coach's workouts as read. Not read, or none of them (a routine, a quick workout): it counts, as it always did. */
export function isInProgress(saved: PersistedActiveWorkoutSession, rows?: ReadonlyArray<ClientWorkoutAssignmentWithPlan> | null): boolean {
  const newest = saved.assignmentId ? rows?.find((r) => r.id === saved.assignmentId) : undefined;
  const was = startedSeeds(saved);
  return !newest || !was || !isUntouchedSession(saved) || sameExercises(was, buildActiveWorkoutExercises(assignmentPrescription(newest)), true);
}

/** `changedSince`: the coach's newest exercises are others than those it began with. */
type StartedPlan = AssignmentPrescription & { names: Record<string, string>; changedSince: boolean };

/**
 * The plan to draw while the workout is under way. Null: draw the newest. With the same exercises it is the coach's newest.
 * Else it is what the workout began with, and nothing on it speaks of the newest: no mark, nothing taken out, no minutes.
 */
export function startedPlan(saved: PersistedActiveWorkoutSession, plan: AssignmentPrescription): StartedPlan | null {
  const was = isUntouchedSession(saved) ? null : startedSeeds(saved);
  if (!was) return null;
  const names = Object.fromEntries(was.map((e) => [e.exerciseId, e.exerciseName]));
  // Every save of the coach gives the rows new numbers: with the numbers alone changed, the exercises are the same.
  if (sameExercises(was, buildActiveWorkoutExercises(plan), false)) return { ...plan, names, changedSince: false };
  const exercises = was.map((e, i): AssignmentExercise => ({
    exercise_external_id: e.exerciseId, order: e.planOrder ?? i + 1, sets: e.sets, reps_or_duration_seconds: e.reps, unit: e.unit,
    weight_lbs: e.weightLbs ?? null, rest_seconds: e.restEmpty ? null : e.restSec, superset_group_id: e.supersetGroupId ?? null, notes: e.coachNote ?? null,
  }));
  return {
    ...plan, name: saved.routineName || plan.name, exercises, names, changedSince: true, durationMinutes: null,
    changes: { ...plan.changes, marks: new Map(), removed: [], changedExercises: false },
  };
}

/** What opens the logger on the saved workout, with every set. */
export function resumeParams(saved: PersistedActiveWorkoutSession) {
  return {
    routineName: saved.routineName || 'Workout',
    exercises: saved.exercisesJson || '[]',
    ...(saved.assignmentId ? { assignmentId: saved.assignmentId } : {}),
    resume: true,
  };
}
