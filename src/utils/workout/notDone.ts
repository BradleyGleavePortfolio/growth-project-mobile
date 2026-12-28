/**
 * SKIPPED-SEEN-M: what a coach assigned for one finished workout and the client did not do in full. Pure.
 *
 * It asks, in this order, and stops at the first answer:
 *  1. `not_done` on the workout: the server's own word. An empty list is "all done", null is "not known".
 *  2. The planned day that the workout's exercises name, when the finish saved there has each row's number (`plan_order`).
 *  3. The sets the server kept as asked beside each logged exercise. That says nothing about exercises nobody did, so
 *     `whole` is false; and nothing at all when one exercise has no plan row, because it may stand for one that has.
 *
 * And which exercise of the coach a swap replaced: `swapped` on the workout, else `instead_of` in the saved finish.
 */
import { exerciseById, exerciseNameKey } from './exerciseSearch';

export interface NotDoneRow {
  /** The coach's row, by its number on the planned day. */
  planOrder: number;
  exerciseId?: string;
  name?: string;
  asked: number;
  /** Sets done for this row, whichever exercise and whichever workout of that day they are in; 0: skipped. */
  done: number;
}
export interface NotDone { rows: NotDoneRow[]; whole: boolean }

type Fields = Record<string, unknown>;
type LoggedExercise = {
  exercise_name?: string; name?: string; sets_completed?: number; weight_per_set?: unknown; reps_per_set?: unknown;
  plan_assignment_id?: string | null; plan_order?: number | null; asked_sets?: number | null;
};
export type LoggedWorkout = { not_done?: unknown; swapped?: unknown; exercises?: LoggedExercise[] };

const fieldsOf = (v: unknown): Fields => (typeof v === 'object' && v !== null ? (v as Fields) : {});
const listOf = (v: unknown): Fields[] => (Array.isArray(v) ? v.map(fieldsOf) : []);
const count = (v: unknown, from = 0): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= from ? v : null);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const sizeOf = (v: unknown) => (Array.isArray(v) ? v.length : 0);

/** The sets the coach's card lists for a logged exercise. */
export const setsOf = (e: LoggedExercise): number => Math.max(sizeOf(e.weight_per_set), sizeOf(e.reps_per_set), e.sets_completed ?? 0);
const inPlanOrder = (rows: NotDoneRow[]) => rows.filter((r) => r.done < r.asked).sort((a, b) => a.planOrder - b.planOrder);

/** The planned day a workout's exercises name, by its id; none when they name no day or two. */
export function plannedDayOf<T extends { id?: unknown }>(workout: LoggedWorkout, plannedDays: unknown): T | undefined {
  const day = dayIdOf(workout);
  return day && Array.isArray(plannedDays) ? (plannedDays as T[]).find((d) => d?.id === day) : undefined;
}
const savedIn = (day: { id?: unknown; completion_payload?: unknown } | undefined) => listOf(fieldsOf(day?.completion_payload).exercises);
/** The name the client saw for the coach's row; swapped before its first set, only the one in its place knows it (LINE-MENU-M). */
const savedName = (saved: Fields[], order: number) => text(saved.find((e) => count(e.plan_order) === order)?.exerciseName)
  ?? text(saved.find((e) => count(e.instead_of) === order)?.instead_of_name);

function dayIdOf({ exercises }: LoggedWorkout): string | null {
  const days = new Set((exercises ?? []).flatMap((e) => e.plan_assignment_id || []));
  return days.size === 1 ? [...days][0] : null;
}

/** The server's list (GET /coach/clients/:id/summary and /timeline); null when it does not know, or when a row can not be read. */
export function serverNotDone(value: unknown): NotDoneRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows = listOf(value).flatMap((r) => {
    const [planOrder, asked, done] = [count(r.plan_order), count(r.asked_sets, 1), count(r.done_sets)];
    const exerciseId = text(r.exercise_external_id);
    return planOrder === null || asked === null || done === null || !exerciseId ? [] : [{ planOrder, exerciseId, asked, done }];
  });
  return rows.length === value.length ? inPlanOrder(rows) : null;
}

/** The finish as the phone saved it on the planned day (active-workout, `completion_payload`); null when it has no row numbers. */
function savedNotDone(entries: Fields[], workout: LoggedWorkout, logged: (order: number) => number): NotDoneRow[] | null {
  const orders = new Set(entries.flatMap((e) => count(e.plan_order) ?? []));
  if (!orders.size) return null;
  entries.forEach((e) => { const old = count(e.instead_of); if (old !== null) orders.add(old); });
  // A number the finish does not have: another version of the day was trained.
  if ((workout.exercises ?? []).some((e) => typeof e.plan_order === 'number' && !orders.has(e.plan_order))) return null;
  const doneIn = (some: Fields[]) => some.flatMap((e) => listOf(e.sets)).filter((s) => s.status === 'completed').length;
  const rows = [...orders].map((planOrder) => {
    const own = entries.filter((e) => count(e.plan_order) === planOrder);
    const instead = entries.filter((e) => count(e.instead_of) === planOrder);
    const done = Math.max(doneIn(own), logged(planOrder)) + doneIn(instead);
    const all = [...own, ...instead];
    // The number of its sets is not what the coach asked for: the client can add one. Without one left open nothing is missing.
    const asked = all.map((e) => count(e.asked_sets, 1)).find((n) => n !== null)
      ?? (doneIn(all) === all.flatMap((e) => listOf(e.sets)).length ? done : null);
    return { planOrder, name: savedName(entries, planOrder), asked, done };
  });
  return rows.every((r) => r.asked !== null) ? inPlanOrder(rows as NotDoneRow[]) : null;
}

/** Reads each workout of one answer. Two workouts of one planned day are counted together, as the server counts them. */
export function notDoneReader(workouts: readonly LoggedWorkout[], plannedDays: unknown): (workout: LoggedWorkout) => NotDone | null {
  const sets = new Map<string, number>();
  const key = (day: string, order: number) => `${day} ${order}`;
  workouts.forEach((w) => (w.exercises ?? []).forEach((e) => {
    if (!e.plan_assignment_id || typeof e.plan_order !== 'number') return;
    const k = key(e.plan_assignment_id, e.plan_order);
    sets.set(k, (sets.get(k) ?? 0) + setsOf(e));
  }));
  return (workout) => {
    const saved = savedIn(plannedDayOf(workout, plannedDays));
    if (workout.not_done !== undefined) {
      const rows = serverNotDone(workout.not_done);
      return rows && { whole: true, rows: rows.map((r) => ({ ...r, name: savedName(saved, r.planOrder) })) };
    }
    const day = dayIdOf(workout);
    if (!day) return null;
    const logged = (order: number) => sets.get(key(day, order)) ?? 0;
    const rows = savedNotDone(saved, workout, logged);
    if (rows) return { rows, whole: true };
    const exercises = workout.exercises ?? [];
    if (exercises.some((e) => typeof e.plan_order !== 'number')) return null;
    return {
      whole: false,
      rows: inPlanOrder(exercises.flatMap((e) => {
        const asked = count(e.asked_sets, 1);
        return asked === null ? [] : [{ planOrder: e.plan_order as number, asked, done: logged(e.plan_order as number) }];
      })),
    };
  };
}

/** The exercise of the coach that another one stands for. */
export interface Replaced { name?: string; exerciseId?: string }

/**
 * For each exercise of a workout that is on no plan row, the one of the coach's it was done in place of. Nothing where two
 * could be meant: two exercises of one name on that day, or one name in place of two of the coach's.
 */
export function replacedReader(workouts: readonly LoggedWorkout[], plannedDays: unknown) {
  const keyOf = (e: LoggedExercise) => exerciseNameKey(e.exercise_name || e.name);
  const onNoRow = ({ exercises }: LoggedWorkout) => (exercises ?? []).filter((e) => typeof e.plan_order !== 'number');
  return (workout: LoggedWorkout): ((exercise: LoggedExercise) => Replaced | undefined) => {
    const day = dayIdOf(workout);
    const free = workouts.filter((w) => w === workout || (day && dayIdOf(w) === day)).flatMap(onNoRow);
    const saved = savedIn(plannedDayOf(workout, plannedDays));
    const inSave = saved.map((e) => ({ order: count(e.instead_of), exerciseId: undefined as string | undefined, did: text(e.exerciseName) }));
    const swaps = workout.swapped === undefined ? inSave : listOf(workout.swapped).flatMap((r) => {
      const row = { order: count(r.plan_order), exerciseId: text(r.exercise_external_id) };
      const did = exerciseById(text(r.done_exercise_external_id) ?? '')?.name;
      // Our list does not hold the exercise the client did: the finish has its name.
      return did ? [{ ...row, did }] : inSave.filter((s) => s.order === row.order).map((s) => ({ ...s, ...row }));
    });
    return (exercise) => {
      const key = keyOf(exercise);
      if (typeof exercise.plan_order === 'number' || free.filter((e) => keyOf(e) === key).length !== 1) return undefined;
      const from = swaps.filter((s) => s.order !== null && s.did && exerciseNameKey(s.did) === key);
      return new Set(from.map((s) => s.order)).size === 1
        ? { name: savedName(saved, from[0].order as number), exerciseId: from[0].exerciseId }
        : undefined;
    };
  };
}
