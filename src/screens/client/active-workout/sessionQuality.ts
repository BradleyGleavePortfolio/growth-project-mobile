import type { Exercise, SessionExercise, SessionSet } from './types';
import { partsOf, roundOf, sessionBlocks, withoutLone } from './supersetRounds';
import { exerciseNameKey, savedName } from '../../../utils/workout/exerciseSearch';
import { toServerMuscleGroup } from '../../../utils/workout/muscleGroup';
import { unitOf as ownUnitOf } from '../../../utils/own/ownWorkout';
import { setVolume, unitField, unitOf } from '../../../utils/workout/exerciseUnit';
import { beganOf } from '../../../utils/run/runAnswers';
import { readRunExercise, readWords, runExercise, runKind } from '../../../utils/run/runLog';
import { asRun } from './runExercise';

export interface LoggedExercise {
  exercise_name: string;
  muscle_group: string;
  sets_completed: number;
  reps_per_set: number[];
  weight_per_set: number[];
  notes?: string | null;
  rpe?: number | null;
  video_url?: string | null;
  /**
   * SET-ASKED (b#1219): the assignment and row order a logged exercise came
   * from. Sent only for an exercise logged from an assignment.
   */
  plan_assignment_id?: string | null;
  plan_order?: number | null;
  /** Read only: what the coach asked, as the server froze it. Never sent. */
  asked_sets?: number | null;
  asked_count?: number | null;
  asked_unit?: string | null;
  asked_weight_lbs?: number | null;
  /** RUN-LOG-M: of a run (b#1541). */
  duration_seconds?: number | null;
  distance_meters?: number | null;
}

export interface LoggedWorkout {
  id: string;
  workout_name?: string;
  notes?: string | null;
  duration_minutes?: number | null;
  exercises: LoggedExercise[];
}

/** What is not known of an own workout stays empty in its row (utils/own/ownWorkout.ts): that is no 0 to offer, nor to save. */
const isKnown = (e: LoggedExercise): boolean => e.reps_per_set.length > 0 && (e.weight_per_set.length > 0 || ownUnitOf(e.exercise_name) !== 'lb');

/**
 * API returns newest first. Match names because saved workouts have no catalog id. Under the list's own name: the
 * newest sets of the exercise, whatever name they were saved with (EXERCISE-LIST-M). Under an old name: that exact name
 * first, so "Rope Pushdown" does not show the weight of "Tricep Pushdown", then any name of the exercise.
 * LS-928R2 B1: only a past exercise counted in today's unit is offered (a saved
 * row with no asked_unit counts reps); reps and seconds are never converted.
 */
export function previousSets(history: LoggedWorkout[], name: string, unit?: unknown): SessionSet[] {
  const today = unitOf({ unit });
  for (const keyOf of savedName(name) === exerciseNameKey(name) ? [exerciseNameKey] : [savedName, exerciseNameKey]) {
    for (const workout of history) {
      const exercise = workout.exercises?.find((e) => keyOf(e.exercise_name) === keyOf(name)
        && unitOf({ unit: e.asked_unit }) === today && isKnown(e));
      if (exercise?.sets_completed) {
        return Array.from({ length: exercise.sets_completed }, (_, i) => ({
          weight: exercise.weight_per_set[i] ?? 0,
          reps: exercise.reps_per_set[i] ?? 0,
          completed: false,
        }));
      }
    }
  }
  return [];
}

/** The saved weights a new best must beat: one exercise has one best, whatever name its sets were saved with. */
function weightsBefore(history: LoggedWorkout[], name: string): number[] {
  const key = exerciseNameKey(name);
  return history.flatMap((w) => w.exercises ?? [])
    .filter((e) => exerciseNameKey(e.exercise_name) === key)
    .flatMap((e) => e.weight_per_set);
}

/**
 * One place on, as on the coach's page (moveRow in planDraft.ts): inside a superset past the next exercise, at its edge the
 * whole superset, past a neighbouring one in one jump. The same list when there is no place to go.
 */
export function moveExercise(exercises: SessionExercise[], index: number, direction: -1 | 1) {
  const blocks = sessionBlocks(exercises);
  const at = blocks.findIndex((b) => b.includes(index));
  const parts = partsOf(exercises, blocks[at]);
  const beside = parts[parts.indexOf(index) + direction];
  if (beside === undefined && !blocks[at + direction]) return exercises;
  if (beside === undefined) [blocks[at], blocks[at + direction]] = [blocks[at + direction], blocks[at]];
  return blocks.flat().map((i) => exercises[beside === undefined ? i : i === index ? beside : i === beside ? index : i]);
}

export function newSessionExercise(exercise: Exercise): SessionExercise {
  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    muscleGroup: toServerMuscleGroup(exercise.muscle),
    restSec: 60,
    sets: Array.from({ length: 3 }, () => ({ weight: 0, reps: 10, completed: false })),
  };
}

const begun = (e: SessionExercise): boolean => e.sets.some((s) => s.completed);
/** One exercise: the same id, or the same name in our list. */
const isSame = (e: SessionExercise, id: string, name: string) => e.exerciseId === id || exerciseNameKey(e.exerciseName) === exerciseNameKey(name);

/** The coach's row an exercise is, or stands in place of; none: undefined, or null for the client's own. */
const rowOf = (e: SessionExercise) => e.planOrder ?? e.insteadOf;
/** Assigned by the coach, or swapped in for one that was: it can be skipped, not removed. */
export const isAssigned = (e: SessionExercise): boolean => typeof rowOf(e) === 'number';

/**
 * LINE-MENU-M: which row of the coach each exercise is, for all that count or save a workout: no exercise is told as done and as
 * skipped, whatever the order of the taps. While nothing is done of a row, nor in its place, the same exercise done elsewhere in
 * the workout is that row, and the open one stands where that one stood. A row that is no longer there goes to the same exercise
 * also when that is still open. The workout itself keeps what the client chose. `opened`: the exercises it began with.
 */
export function byRow(exercises: readonly SessionExercise[], opened: readonly SessionExercise[]): readonly SessionExercise[] {
  const next = opened.reduce((list, row) => {
    const { planOrder, workoutPlanExerciseId } = row;
    const its = list.filter((e) => rowOf(e) === planOrder);
    if (planOrder === undefined || its.some(begun)) return list;
    const same = list.filter((e) => e.planOrder === undefined && e.insteadOf !== undefined && e.unit === row.unit && isSame(e, row.exerciseId, row.exerciseName));
    const now = same.find(begun) ?? (its.length ? undefined : same[0]);
    const was = its.find((e) => e.planOrder === planOrder);
    return now ? list.map((e) => {
      if (e === now) return { ...e, planOrder, workoutPlanExerciseId, insteadOf: undefined };
      return e === was ? { ...e, planOrder: undefined, workoutPlanExerciseId: undefined, insteadOf: now.insteadOf } : e;
    }) : list;
  }, exercises);
  // One that became its own row stands in place of another no more: that one is looked at again.
  return next === exercises ? next : byRow(next, opened);
}

/**
 * LINE-MENU-M: what the coach wrote for a picked exercise (`plan`), and the `row` of the plan it is again: the very one that is
 * swapped out, else one that is not in the workout, nor anything in its place. No row: the coach did not plan it, or it is taken.
 */
function coachRow(picked: Exercise, others: readonly SessionExercise[], opened: readonly SessionExercise[], swapped?: number | null) {
  const rows = opened.filter((e) => e.planOrder !== undefined && isSame(e, picked.id, picked.name));
  const row = rows.find((r) => r.planOrder === swapped) ?? rows.find((r) => others.every((e) => rowOf(e) !== r.planOrder));
  const [plan] = withoutLone(rows.length ? [row ?? { ...rows[0], planOrder: undefined, workoutPlanExerciseId: undefined }] : []);
  return { row, plan: plan as SessionExercise | undefined };
}

/**
 * LINE-MENU-M: `original` goes out for the exercise that its own row's exercise stands in place of, whole: the two are swapped for
 * each other. That one is its own row again, with the coach's sets while nothing of it is done; done with fewer, it stays.
 */
function forEachOther(exercises: SessionExercise[], original: SessionExercise, picked: Exercise, opened: readonly SessionExercise[]): SessionExercise[] {
  const out = opened.find((e) => e.planOrder !== undefined && e.planOrder === rowOf(original));
  if (!out || begun(original)) return exercises;
  const other = exercises.find((e) => isSame(e, out.exerciseId, out.exerciseName)
    && opened.some((r) => r.planOrder === e.insteadOf && isSame(r, picked.id, picked.name) && exercises.every((x) => x.planOrder !== r.planOrder))
    && (!begun(e) || e.sets.length >= out.sets.length));
  return exercises.map((e) => (e !== other ? e : {
    ...e, planOrder: out.planOrder, workoutPlanExerciseId: out.workoutPlanExerciseId, insteadOf: undefined,
    sets: begun(e) ? e.sets : withoutLone([out])[0].sets,
  }));
}

/** `opened`: the exercises the workout began with. In a coach's workout an added one is marked as the client's own. */
export function addExercise(exercises: SessionExercise[], exercise: Exercise, opened: readonly SessionExercise[]): SessionExercise[] {
  const mark = opened.some((e) => e.planOrder !== undefined) ? { insteadOf: null } : {};
  const { row, plan } = coachRow(exercise, exercises, opened);
  return [...exercises, asRun({ ...(plan ?? newSessionExercise(exercise)), ...(row ? {} : mark) })];
}

/**
 * A swap affects unlogged work only; logged sets retain their real exercise identity. In a superset every set keeps its
 * round, so the new exercise goes on where the old one stopped; with nothing left to do it takes all its rounds again.
 */
export function swapExercise(list: SessionExercise[], index: number, replacement: Exercise, opened: readonly SessionExercise[] = []) {
  const original = list[index];
  const exercises = forEachOther(list, original, replacement, opened);
  const superset = original.superset === undefined ? null : { superset: original.superset, ownRestSec: original.ownRestSec };
  const sets = superset ? original.sets.map((s, i) => ({ ...s, round: roundOf(original, i) })) : original.sets;
  const open = sets.filter((s) => !s.completed);
  const remaining = open.length || !superset ? open : sets;
  // Swapped again, it still stands for the coach's own exercise, not for the one between.
  const insteadOf = rowOf(original);
  const { row, plan } = coachRow(replacement, exercises.filter((_, i) => i !== index), opened, insteadOf);
  const next: SessionExercise = { ...(plan ?? newSessionExercise(replacement)), ...(row || insteadOf === undefined ? {} : { insteadOf }), ...superset };
  if (row && row.planOrder !== insteadOf) {
    // Another row of the coach comes with its own sets and its own rest, in a superset from the round that is next.
    if (superset) {
      next.sets = next.sets.map((s, i) => ({ ...s, round: (remaining[0]?.round ?? 0) + i }));
      [next.restSec, next.ownRestSec] = [original.restSec, next.restSec];
    }
  } else {
    // As many sets as were left, with the coach's numbers where the coach wrote some for this exercise.
    if (remaining.length) next.sets = remaining.map((s) => ({ ...(plan?.sets[0] ?? { reps: s.reps, weight: 0, completed: false }), ...(superset ? { round: s.round } : {}) }));
    next.restSec = original.restSec ?? 60;
  }
  const result = [...exercises];
  const logged = sets.filter((s) => s.completed);
  if (logged.length) result.splice(index, 1, { ...original, sets: logged, ...(superset ? { swappedAway: true as const } : {}) }, asRun(next));
  else result.splice(index, 1, asRun(next));
  return result;
}

/**
 * TIMED-SETS-M: `{ plan_assignment_id, plan_order }` for an exercise logged
 * from an assignment (both known), else `{}`. A free workout, an added or a
 * swapped-in exercise has no plan order, so it sends neither.
 */
function planRowFields(
  exercise: SessionExercise,
  planAssignmentId?: string,
): { plan_assignment_id?: string; plan_order?: number } {
  const id = exercise.planAssignmentId ?? planAssignmentId;
  return typeof id === 'string' && id.length > 0 && typeof exercise.planOrder === 'number'
    ? { plan_assignment_id: id, plan_order: exercise.planOrder }
    : {};
}

export function completedExercisePayload(exercise: SessionExercise, planAssignmentId?: string): LoggedExercise {
  const sets = exercise.sets.filter((s) => s.completed);
  const { run } = exercise;
  const kind = runKind(run?.kind);
  if (run && kind) {
    const { seconds = null, meters = null, felt = null } = run;
    return runExercise(kind, { seconds, meters, felt }, run.system ?? 'imperial', beganOf(run), exercise.notes?.trim());
  }
  return {
    exercise_name: exercise.exerciseName,
    muscle_group: toServerMuscleGroup(exercise.muscleGroup),
    sets_completed: sets.length,
    weight_per_set: sets.map((s) => s.weight),
    reps_per_set: sets.map((s) => s.reps),
    notes: exercise.notes ?? '',
    ...planRowFields(exercise, planAssignmentId),
  };
}

export function workoutSummary(exercises: SessionExercise[], history: LoggedWorkout[]) {
  const done = exercises.filter((e) => e.sets.some((s) => s.completed));
  const sets = done.flatMap((e) => e.sets.filter((s) => s.completed));
  const records = done.flatMap((exercise) => {
    const prior = weightsBefore(history, exercise.exerciseName);
    const best = Math.max(0, ...exercise.sets.filter((s) => s.completed && s.reps > 0).map((s) => s.weight));
    return prior.length && best > Math.max(...prior)
      ? [{ name: exercise.exerciseName, weight: best }]
      : [];
  });
  // LS-928 B4: a set counted in seconds adds no lb volume.
  const volume = done.reduce((sum, e) => sum + e.sets.reduce(
    (inner, s) => inner + (s.completed ? setVolume(s.weight, s.reps, e.unit) : 0), 0), 0);
  return { exercises: done.length, sets: sets.length, volume, records };
}

export function loggedWorkoutExercises(workout: LoggedWorkout): SessionExercise[] {
  return workout.exercises.map((e, index) => ({
    exerciseId: `logged:${index}`,
    exerciseName: e.exercise_name,
    muscleGroup: e.muscle_group,
    notes: e.notes ?? '',
    // LS-928 B1: a saved timed exercise stays in seconds in the history edit.
    ...unitField(e.asked_unit),
    // The plan row the server stored is sent back as it was (PUT is replace-all).
    ...(typeof e.plan_assignment_id === 'string' && e.plan_assignment_id && typeof e.plan_order === 'number'
      ? { planAssignmentId: e.plan_assignment_id, planOrder: e.plan_order }
      : {}),
    sets: Array.from({ length: e.sets_completed }, (_, i) => ({
      weight: e.weight_per_set[i] ?? 0,
      reps: e.reps_per_set[i] ?? 0,
      completed: true,
    })),
  }));
}

/** RUN-LOG-M: a run has no sets to correct. Its numbers stand in its note: one that is another there now is taken, and none is lost with the note. */
const runNumbers = (was: LoggedExercise, notes?: string) => {
  const [before, now] = [readWords(was.notes), readWords(notes)];
  return {
    reps_per_set: [], weight_per_set: [],
    duration_seconds: now.seconds && now.seconds !== before.seconds ? now.seconds : was.duration_seconds ?? before.seconds,
    distance_meters: now.meters && now.meters !== before.meters ? now.meters : was.distance_meters ?? before.meters,
  };
};

/** Replace-all endpoint: preserve every unedited exercise field, not server row ids. */
export function loggedWorkoutEditPayload(workout: LoggedWorkout, exercises: SessionExercise[], notes: string) {
  return {
    notes,
    exercises: exercises.map((e, i) => ({
      ...completedExercisePayload(e),
      ...(readRunExercise(workout.exercises[i]) ? runNumbers(workout.exercises[i], e.notes) : {}),
      rpe: workout.exercises[i].rpe ?? undefined,
      video_url: workout.exercises[i].video_url ?? undefined,
    })),
  };
}
