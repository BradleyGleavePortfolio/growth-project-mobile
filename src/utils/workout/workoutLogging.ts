/**
 * Pure helpers for client workout logging (UX-WORKOUT-124). Kept free of
 * React / navigation / storage imports so they are cheap to test.
 */
import { randomUuid } from '../idempotency';
import { libraryExerciseId, routineExerciseId } from './exerciseId';
import { toServerMuscleGroup } from './muscleGroup';
import { instantDay, workoutDay } from './workoutDay';
import { timeText, unitField } from './exerciseUnit';
import { readRun, readRunExercise } from '../run/runLog';
import { readOwn } from '../own/ownWorkout';
import { isEmptied, notDoneReader, plannedDayOf, replacedReader, serverNotDone, setsOf } from './notDone';
import { supersetsIn } from '../../screens/client/active-workout/supersetRounds';
import type { RoutineExercise, SessionExercise } from '../../screens/client/active-workout/types';

// PATCH /assignments/:id/complete validates `idempotency_key` with
// @IsUUID('all'). The key used to be `${assignmentId}:${Date.now()}`, which
// the server rejected with a 400 on every coach-assigned workout, so the
// coach never saw the workout as done. A session saved by an earlier build
// may still carry the old shape; it is replaced at completion time.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function assignmentIdempotencyKey(current: string): string {
  return UUID_RE.test(current) ? current : randomUuid();
}

/** The client's own calendar day, YYYY-MM-DD (server column is @db.Date): the shared day helper. */
export function localCalendarDate(d: Date): string {
  return instantDay(d);
}

export interface RoutineBuilderExercise {
  exerciseId: string;
  exerciseName: string;
  sets: number;
  reps: number;
  restSec: number;
  /** Server MuscleGroup value (POST /routines requires one per exercise). */
  muscleGroup: string;
  /** The library item's id (catalog uuid), or none: saved as catalog_exercise_id. */
  catalogExerciseId?: string | null;
}

/**
 * Body for POST /routines and PUT /routines/:id. Field names follow the
 * server's CreateRoutineExerciseDto (default_sets / default_reps /
 * default_rest_seconds / muscle_group / order_index). The builder used to
 * send { sets, reps, rest_sec }, which the server's strict validation
 * rejected with a 400, so no routine could ever be saved.
 */
export function buildRoutinePayload(name: string, exercises: RoutineBuilderExercise[]) {
  return {
    name: name.trim(),
    exercises: exercises.map((e, i) => {
      // PUT replaces every row, so each kept exercise sends its library id
      // again; an exercise with none sends no field (the server stores null).
      const catalogId = libraryExerciseId(e.catalogExerciseId);
      return {
        exercise_name: e.exerciseName,
        muscle_group: toServerMuscleGroup(e.muscleGroup),
        default_sets: Math.max(1, Math.round(e.sets || 0)),
        default_reps: Math.max(1, Math.round(e.reps || 0)),
        default_rest_seconds: Math.max(0, Math.round(e.restSec || 0)),
        order_index: i,
        ...(catalogId ? { catalog_exercise_id: catalogId } : {}),
      };
    }),
  };
}

/** GET /routines row (RoutineExercise schema field names). */
export interface ApiRoutine {
  id: string;
  name: string;
  exercises: Array<{
    id?: string;
    exercise_name: string;
    muscle_group: string;
    default_sets: number;
    default_reps: number;
    default_rest_seconds?: number;
    /** Library item's id; null or absent on a row saved without one. */
    catalog_exercise_id?: string | null;
  }>;
  is_template?: boolean;
}

/** Builder rows hydrated from a saved routine. */
export function routineToBuilderExercises(routine: Pick<ApiRoutine, 'exercises'>): RoutineBuilderExercise[] {
  return (routine.exercises || []).map((e) => ({
    exerciseId: e.id || '',
    exerciseName: e.exercise_name || '',
    sets: e.default_sets || 3,
    reps: e.default_reps || 10,
    restSec: e.default_rest_seconds ?? 60,
    muscleGroup: toServerMuscleGroup(e.muscle_group),
    catalogExerciseId: libraryExerciseId(e.catalog_exercise_id),
  }));
}

/**
 * Seed ActiveWorkout from a saved routine. The Workouts tab used to read
 * `sets_target` / `reps_target`, which the server never sends, so every
 * routine started as 3 x 10 with 60 s rest whatever the client had built.
 */
export function routineToSessionExercises(routine: ApiRoutine) {
  return (routine.exercises || []).map((e) => ({
    // The library id opens the exercise's own page by id, whatever the
    // name; with none, the routine-scoped fallback (catalogKey uses the name).
    exerciseId: libraryExerciseId(e.catalog_exercise_id) ?? routineExerciseId(routine.id, e.exercise_name),
    exerciseName: e.exercise_name,
    sets: e.default_sets || 3,
    reps: e.default_reps || 10,
    restSec: e.default_rest_seconds ?? 60,
    muscleGroup: toServerMuscleGroup(e.muscle_group),
  }));
}

/**
 * One line per logged exercise: "3 sets · 135 lb x 8, 135 lb x 8, 145 lb x 6".
 * The history card used to list only the weights, so the reps the client
 * logged were never shown back to them.
 */
export function formatLoggedSets(ex: {
  sets_completed: number;
  weight_per_set?: number[];
  reps_per_set?: number[];
  /** TIMED-SETS-M: b#1219's read; "seconds" reads each count as a time, else as on main. */
  asked_unit?: string | null;
}, askedSets?: number): string {
  const timed = ex.asked_unit === 'seconds';
  const weights = ex.weight_per_set || [];
  const reps = ex.reps_per_set || [];
  const n = Math.max(weights.length, reps.length);
  const more = (askedSets ?? 0) > ex.sets_completed;
  const head = `${more ? `${ex.sets_completed} of ${askedSets}` : ex.sets_completed} ${!more && ex.sets_completed === 1 ? 'set' : 'sets'}`;
  if (n === 0) return head;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const w = weights[i] ?? 0;
    const r = reps[i] ?? 0;
    parts.push(w > 0 ? `${w} lb x ${timed ? timeText(r) : r}` : timed ? timeText(r) : `${r} reps`);
  }
  return `${head} · ${parts.join(', ')}`;
}

type CoachSessionExercise = {
  id?: string;
  exercise_name?: string;
  name?: string;
  sets_completed?: number;
  weight_per_set?: number[];
  reps_per_set?: number[];
  sets_data?: unknown[];
  notes?: string | null;
  asked_unit?: string | null;
  /** The planned day this exercise came from, and its row there; none for one the client added or swapped in. */
  plan_assignment_id?: string | null;
  plan_order?: number | null;
  /** The sets the coach asked for; not kept for an older workout. */
  asked_sets?: number | null;
};
export type CoachSessionRow = {
  id: string;
  workout_name?: string;
  name?: string;
  notes?: string | null;
  date?: string;
  created_at?: string;
  completed_at?: string;
  duration_minutes?: number | null;
  /** What the client said about the whole workout; not there from a server that keeps it on the planned day only. */
  post_rpe?: unknown;
  post_notes?: unknown;
  /** What was assigned and not done, as the server counts it (utils/workout/notDone). */
  not_done?: unknown;
  /** Which exercise the client did in place of which of the coach's. */
  swapped?: unknown;
  exercises?: CoachSessionExercise[];
  /** The instant it began (b#1541), and this coach's own line under it (RUN-LOG-M). */
  started_at?: string | null;
  comments?: Array<{ body?: string | null }> | null;
};

type OrderedWorkout = { id?: unknown; date?: unknown; created_at?: unknown };
const textOf = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * COACH-DAY-ORDER-M: the coach's one order for a client's workouts, newest first,
 * the order the server gives its timeline slice (b#1213): the day the workout
 * counts on (workoutDay: its own date, else the local day it was saved), then
 * the save time, then id. A sorted copy; the rows are not changed.
 */
export function newestWorkoutsFirst<T extends OrderedWorkout>(rows: readonly T[]): T[] {
  const keyed = rows.map((row) => ({
    row,
    day: workoutDay({ date: textOf(row.date), created_at: textOf(row.created_at) }),
    // The save moment only breaks ties inside one day; it never picks the day.
    saved: Date.parse(textOf(row.created_at)) || 0,
    id: textOf(row.id),
  }));
  const desc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
  keyed.sort((a, b) => desc(a.day, b.day) || b.saved - a.saved || desc(a.id, b.id));
  return keyed.map((k) => k.row);
}

/**
 * COACH-SEES-NOTE-M: how hard the client said the workout was (a whole 1 to 10, else null) and the client's note for the
 * coach ('' when none). The server's own word on the workout wins, also when it says there is none. A server that does not
 * send it there has it on the planned day that the workout's exercises name: found by that id, never by name or date, and
 * nothing when they name two days.
 */
function clientSaid(s: CoachSessionRow, plannedDays: unknown): { howHard: number | null; coachNote: string } {
  const from = s.post_rpe !== undefined || s.post_notes !== undefined ? s : plannedDayOf<CoachSessionRow>(s, plannedDays);
  const [rpe, note] = [from?.post_rpe, from?.post_notes];
  return {
    howHard: typeof rpe === 'number' && Number.isInteger(rpe) && rpe >= 1 && rpe <= 10 ? rpe : null,
    coachNote: textOf(note).trim(),
  };
}

/**
 * Map the coach client-detail `recent_workouts` rows (WorkoutSession with
 * exercises: workout_name, created_at, duration_minutes, weight_per_set,
 * reps_per_set) into the WorkoutsTab session shape. The old mapping read
 * name / completed_at / sets_data, which the server does not send, so the
 * coach saw every client workout as "Workout", "In progress", 0/0 sets and
 * 0 lbs.
 */
export function mapCoachWorkoutSessions(rows: unknown, plannedDays?: unknown) {
  // The summary sends its newest saves first; the coach reads newest day first.
  const list = newestWorkoutsFirst(Array.isArray(rows) ? (rows as CoachSessionRow[]) : []);
  const readNotDone = notDoneReader(list, plannedDays);
  const readReplaced = replacedReader(list, plannedDays);
  return list.map((s) => {
    const left = readNotDone(s);
    const replacedBy = readReplaced(s);
    const rows = left?.whole ? left.rows : null;
    const emptied = (s.exercises || []).filter((ex) => isEmptied(ex, rows));
    const finishedAt = s.completed_at || s.created_at || s.date || '';
    const finishedMs = new Date(finishedAt).getTime();
    const minutes = typeof s.duration_minutes === 'number' ? s.duration_minutes : null;
    const startTime =
      minutes !== null && Number.isFinite(finishedMs)
        ? new Date(finishedMs - minutes * 60000).toISOString()
        : finishedAt;
    return {
      id: s.id,
      routineName: s.workout_name || s.name || s.notes || 'Workout',
      startTime,
      endTime: finishedAt,
      // The day the client recorded, not the day the server received it.
      day: workoutDay(s),
      completed: true,
      // FU-WORKLOG2-126: the coach card shows the client's own note and the
      // real duration (no "0 min" when the duration was not recorded).
      notes: typeof s.notes === 'string' ? s.notes.trim() : '',
      durationMinutes: minutes,
      ...clientSaid(s, plannedDays),
      // RUN-LOG-M: a run the client added is read as one sentence, not as a set.
      run: readRun(s),
      comment: textOf(s.comments?.[0]?.body).trim(),
      own: readOwn(s),
      notDone: rows && rows.map((r) => {
        const ex = emptied.find((e) => e.plan_order === r.planOrder);
        return ex ? { ...r, name: r.name ?? ex.exercise_name ?? ex.name, note: textOf(ex.notes).trim() } : r;
      }),
      exercises: JSON.stringify((s.exercises || []).filter((ex) => !emptied.includes(ex)).map((ex) => {
        const name = ex.exercise_name || ex.name || 'Exercise';
        const weights = Array.isArray(ex.weight_per_set) ? ex.weight_per_set : [];
        const reps = Array.isArray(ex.reps_per_set) ? ex.reps_per_set : [];
        const n = setsOf(ex);
        // "2 of 3 sets" only where this line lists every set done of the coach's row: a swapped-in exercise or a second
        // workout of the day may hold some of them.
        const askedSets = left?.rows.find((r) => r.planOrder === ex.plan_order && r.done === n)?.asked;
        const inPlaceOf = replacedBy(ex);
        const sets = Array.isArray(ex.sets_data) && ex.sets_data.length > 0
          ? ex.sets_data
          : Array.from({ length: n }, (_, i) => ({
              weight: weights[i] ?? 0,
              reps: reps[i] ?? 0,
              completed: true,
            }));
        return {
          // Always emit a real id; fall back to a stable session-scoped slug.
          exerciseId:
            ex.id ||
            `session:${s.id}/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          exerciseName: name,
          sets,
          notes: typeof ex.notes === 'string' ? ex.notes.trim() : '',
          // TIMED-SETS-M: a set the coach asked in seconds reads sec (b#1219).
          ...(ex.asked_unit === 'seconds' ? { unit: 'seconds' as const } : {}),
          ...(askedSets ? { askedSets } : {}),
          ...(readRunExercise(ex) ? { run: true } : {}),
          ...(inPlaceOf ? { inPlaceOf } : {}),
        };
      })),
    };
  });
}

/**
 * Set-by-set line for the coach's view of a finished client workout, in the
 * same words the client sees in history: "3 sets · 135 lb x 8, 145 lb x 6".
 * Only sets the client completed are listed; "2 of 3 sets" when the coach
 * asked for more of them (SKIPPED-SEEN-M).
 */
export function formatCoachSessionSets(
  sets: Array<{ weight?: number; reps?: number; completed?: boolean }>,
  unit?: string | null,
  askedSets?: number,
): string {
  const done = (sets || []).filter((s) => s && s.completed !== false);
  return formatLoggedSets({
    asked_unit: unit,
    sets_completed: done.length,
    weight_per_set: done.map((s) => Number(s.weight) || 0),
    reps_per_set: done.map((s) => Number(s.reps) || 0),
  }, askedSets);
}

/**
 * Coach Timeline line under a logged workout: "4 exercises · 52 min". It
 * used to say "Logged" for every workout (WorkoutSession has no
 * completed_at), so the coach had to open another tab to see what was done.
 * "6 of 8 exercises" when the server says that assigned ones were skipped.
 */
export function workoutTimelineSubtitle(s: {
  exercises?: CoachSessionExercise[] | null;
  duration_minutes?: number | null;
  not_done?: unknown;
}): string {
  const rows = serverNotDone(s.not_done) ?? [];
  const n = Array.isArray(s.exercises) ? s.exercises.filter((e) => !isEmptied(e, rows)).length : 0;
  const all = n + rows.filter((r) => r.done === 0).length;
  const parts: string[] = [];
  if (all > 0) parts.push(`${all > n ? `${n} of ${all}` : n} ${all === 1 ? 'exercise' : 'exercises'}`);
  if (typeof s.duration_minutes === 'number' && s.duration_minutes > 0) {
    parts.push(`${s.duration_minutes} min`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Workout logged';
}

/**
 * Route params to carry when the client taps Resume on the "Resume
 * workout?" prompt. The prompt can appear on any entry to the live workout
 * (Quick Workout, a routine, a different coach workout), and Resume adopted
 * the saved sets but kept the entry's name and coach assignment. A coach
 * workout resumed from Quick Workout was then saved as "Quick Workout" and
 * the coach's assignment stayed not done. Returns null when the entry
 * already matches the saved workout.
 */
export function resumedSessionRouteParams(
  stored: { routineName?: string; exercisesJson?: string; assignmentId?: string; logDay?: string },
  current: { routineName?: string; exercises?: string; assignmentId?: string },
): { routineName: string; exercises: string; assignmentId: string | undefined; logDay: string | undefined } | null {
  const routineName = stored.routineName || current.routineName || 'Workout';
  const assignmentId = stored.assignmentId || undefined;
  if (routineName === current.routineName && (assignmentId ?? '') === (current.assignmentId ?? '')) {
    return null;
  }
  // MISSED-DAY-LOG-M: with its own day too (none clears the day the other workout was opened with).
  return { routineName, exercises: stored.exercisesJson || '[]', assignmentId, logDay: stored.logDay || undefined };
}

/**
 * LOGGER-WEEK-ONE-M: the workout the logger holds: its name, assignment and day with the exercises it was opened with.
 * They are one value and change together.
 */
export interface OpenedWorkout {
  routineName: string;
  exercisesJson: string;
  assignmentId?: string;
  logDay?: string;
}

/** The workout the route asks for. */
export function openedWorkout(params: { routineName: string; exercises: string; assignmentId?: string; logDay?: string }): OpenedWorkout {
  const { routineName, exercises, assignmentId, logDay } = params;
  return { routineName, exercisesJson: exercises, assignmentId, logDay: logDay || undefined };
}

/** The same workout by name and assignment (a coach may have changed its exercises since). */
export function isSameWorkout(a: OpenedWorkout, b: OpenedWorkout): boolean {
  return resumedSessionRouteParams(a, { routineName: b.routineName, assignmentId: b.assignmentId }) === null;
}

/**
 * The session a routine opens with: every set at the routine's reps and the
 * coach's target weight, nothing ticked. ActiveWorkout starts from it, and a
 * saved session equal to it holds nothing the client entered.
 */
export function routineSessionExercises(exercisesJson: string): SessionExercise[] {
  try {
    const routineExs: RoutineExercise[] = JSON.parse(exercisesJson);
    const supersets = supersetsIn(routineExs);
    return routineExs.map((re, i) => ({
      exerciseId: re.exerciseId,
      exerciseName: re.exerciseName,
      sets: Array.from({ length: re.sets }, () => ({
        reps: re.reps,
        // Coach-assigned workouts carry the coach's target weight; start
        // each set at it so the client only edits what changed.
        weight: re.weightLbs && re.weightLbs > 0 ? re.weightLbs : 0,
        completed: false,
        // A coach's 0 lb is a value: Done never fills it with the last weight.
        ...(re.weightLbs === 0 ? { prescribedZero: true } : {}),
      })),
      restSec: re.restSec,
      workoutPlanExerciseId: re.workoutPlanExerciseId,
      muscleGroup: re.muscleGroup,
      // FU-WORKLOG-126: the coach's cue stays visible mid-workout.
      ...(re.coachNote ? { coachNote: re.coachNote } : {}),
      // TIMED-SETS-M: a timed row stays timed; plan_order goes back on save.
      ...unitField(re.unit),
      ...(typeof re.planOrder === 'number' ? { planOrder: re.planOrder } : {}),
      // LOGGER-SUPERSET-M: which superset it is in, and the one rest after a round, on each of its exercises.
      ...supersets[i],
    }));
  } catch (err) {
    // Best-effort parse of the routine JSON. An empty list lets the user add
    // exercises manually instead of crashing the screen.
    console.error('ActiveWorkoutScreen: routine exercises parse failed', err);
    return [];
  }
}

/**
 * WORKOUT-RESUME-131: a saved live workout still exactly as it opened (no
 * ticked set, no notes, no edited or added set). The same test as leaving the
 * screen (TRAIN-GATE-128); anything else is the client's work and is kept.
 * LINE-ON-M: a Skip alone is no work: who skips and leaves is not held by that workout. A list that cannot be read never
 * counts as untouched, and never throws: Home and Train ask here.
 */
export function isUntouchedSession(session: {
  exercisesJson: string;
  sessionExercises: SessionExercise[];
  workoutNotes?: string;
}): boolean {
  const list: unknown = session.sessionExercises;
  return (
    !(session.workoutNotes ?? '').trim() &&
    Array.isArray(list) &&
    JSON.stringify(list.map((row: SessionExercise | null) => ({ ...row, skipped: undefined }))) === JSON.stringify(routineSessionExercises(session.exercisesJson))
  );
}

/**
 * WORKOUT-RESUME-131: time left out of a reopened workout's clock. A saved
 * workout reopened after the stale window (12 hours since its last change)
 * counts only up to that change, and the clock carries on from the reopen.
 * Time left out at an earlier reopen stays out.
 */
export function resumedPausedMs(
  session: { updatedAtMs: number; pausedMs?: number },
  isStale: boolean,
  now: number,
): number {
  const earlier =
    typeof session.pausedMs === 'number' && Number.isFinite(session.pausedMs) && session.pausedMs > 0
      ? session.pausedMs
      : 0;
  return isStale ? earlier + Math.max(0, now - session.updatedAtMs) : earlier;
}
