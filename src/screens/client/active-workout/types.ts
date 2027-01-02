import type { PickerExercise } from '../../../utils/workout/exerciseSearch';
import type { ExerciseUnit } from '../../../utils/workout/exerciseUnit';
import type { RunAnswers } from '../../../utils/run/runAnswers';

export interface SessionExercise {
  exerciseId: string;
  exerciseName: string;
  sets: SessionSet[];
  restSec?: number;
  workoutPlanExerciseId?: string;
  /** Server MuscleGroup value saved with the workout (defaults to full_body). */
  muscleGroup?: string;
  notes?: string;
  /** The coach's note on a coach-assigned exercise, shown while training. */
  coachNote?: string;
  /** TIMED-SETS-M: "seconds" for a timed row; absent reads reps. */
  unit?: ExerciseUnit;
  /** The row's order on the assignment (SET-ASKED plan_order). */
  planOrder?: number;
  /**
   * LINE-MENU-M: swapped in for the coach's row with this `planOrder`; null: the client's own, added in this workout. Absent on
   * the coach's rows, in a workout without any, and on all of one begun in an app that did not write it.
   * What the client chose; which row counts and saves take it for is said by `byRow` (sessionQuality.ts).
   * So a number here or in `planOrder` means: assigned by the coach. The workout's assignment does not say it, a coach may have left.
   */
  insteadOf?: number | null;
  /** The assignment a logged exercise came from, as the server stored it. */
  planAssignmentId?: string;
  /** LOGGER-SUPERSET-M: rows next to each other with the same number are one superset (supersetRounds.ts). Saved, never sent. */
  superset?: number;
  /** The rest the coach wrote for this exercise, while `restSec` is the superset's: it rests so once it stands alone again. */
  ownRestSec?: number;
  /** Another exercise took its place in the superset: only the sets that were done with it are left. */
  swappedAway?: true;
  /** LINE-MENU-M: the client skipped it, until it is brought back. Kept with the workout on the phone, never sent: what was not done says it. */
  skipped?: true;
  /** RUN-LOG-M: a run, walk, ride, row or swim of the client's own: its answers so far. Its one set is done with the last of them. */
  run?: RunAnswers;
}

export interface SessionSet {
  reps: number;
  weight: number;
  completed: boolean;
  /** The coach prescribed 0 lb (bodyweight): shown as 0, never filled from the last weight. */
  prescribedZero?: boolean;
  /** LINE-WEIGHT-CARRY-M: the numbers in which the client typed a 0: it is a number, no blank for another one to fill. Never sent. */
  typed0?: ReadonlyArray<'weight' | 'reps'>;
  /** Order the client marked sets done in (1, 2, ...): Roman reads back the latest. */
  doneOrder?: number;
  /** LINE-ON-M: the seconds a hold was started with, while `reps` says how many were held. "Not done" gives them back. */
  startedWith?: number;
  /** LOGGER-WEEK-ONE-M: `weight` was carried over from the set at this index (carriedWeight.ts). Never on a done set. */
  carriedFrom?: number;
  /** LOGGER-SUPERSET-M: the round it stands in, from 0, where that is not its place: a swap in a superset goes on in the same round. */
  round?: number;
}

export interface RoutineExercise {
  exerciseId: string;
  exerciseName: string;
  sets: number;
  reps: number;
  restSec: number;
  /** The coach wrote no rest: `restSec` is the timer's own. */
  restEmpty?: true;
  /** The coach's superset; rows next to each other with the same id belong together. */
  supersetGroupId?: string;
  workoutPlanExerciseId?: string;
  /** Coach target weight (lb, 0 = bodyweight) for coach-assigned workouts. */
  weightLbs?: number;
  /** Server MuscleGroup value for routine exercises. */
  muscleGroup?: string;
  /** The coach's note on a coach-assigned exercise. */
  coachNote?: string;
  /** TIMED-SETS-M: "seconds" for a timed row; absent reads reps. */
  unit?: ExerciseUnit;
  /** The row's order on the assignment (SET-ASKED plan_order). */
  planOrder?: number;
}

export type Exercise = PickerExercise;

export type RouteParams = {
  ActiveWorkout: {
    routineId?: string;
    routineName: string;
    exercises: string;
    assignmentId?: string;
    /** MISSED-DAY-LOG-M: "Log it for {day}": the missed day ("YYYY-MM-DD") the workout is saved on. */
    logDay?: string;
  };
};
