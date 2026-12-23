/**
 * CLIENT-SEES-CHANGE-M: what the coach changed on one planned day, for Train, the workout's page and the plan's minutes.
 * The server says it in `coach_changes`, Roman's approved set counts too, and then nothing else is read. Without it (null, an
 * older server, an older copy on the phone) the set counts of `roman_adjusted_sets` are all there is. Both shapes are checked
 * here and nowhere else: what cannot be read is not there, and never takes the workout or another exercise's mark with it.
 */
import type { AssignmentExercise, ClientWorkoutAssignmentWithPlan } from '../../api/workoutBuilderApi';
import { WAS_FIELDS, type Change, type Was } from './changeLine';

/** The mark of one exercise. `was: null`: a set count saved without the one before it. */
export interface Mark extends Change { reason?: string }
export interface CoachChanges {
  /** The coaches (coach_id) whose change it is and who wrote the day's note; the one who set the workout when the server names none. */
  by: string;
  noteBy: string;
  /** By the `order` of the exercises that stand. */
  marks: ReadonlyMap<number, Mark>;
  /** The exercises that are gone, as the server lists them; clientTakenOutLine picks the names to say. */
  removed: readonly string[];
  /** Other exercises, sets, counts or rests than the plan's minutes were made for. */
  changedExercises: boolean;
}

type Thing = Record<string, unknown>;
const thing = (x: unknown): Thing | null => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Thing) : null);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const text = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
const amount = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const CHECKS: Record<keyof Was, (x: unknown) => boolean> = {
  exercise_external_id: (x) => text(x) !== undefined,
  sets: (x) => Number.isInteger(x) && amount(x) && x !== 0,
  reps_or_duration_seconds: amount,
  unit: (x) => x === 'reps' || x === 'seconds',
  weight_lbs: (x) => x === null || amount(x),
  rest_seconds: (x) => x === null || amount(x),
  notes: (x) => x === null || typeof x === 'string',
};
function wasOf(x: unknown): Was | null {
  const was = thing(x) ?? {};
  const known = WAS_FIELDS.filter((f) => CHECKS[f](was[f]));
  return known.length ? Object.fromEntries(known.map((f) => [f, was[f]])) : null;
}

/** The answer of the server itself; null: Roman's set counts count, and are laid over the rows (assignmentPrescription). */
export const toldChanges = (a: ClientWorkoutAssignmentWithPlan): Thing | null => thing(a.coach_changes);

/** `rows`: the exercises that stand. */
export function coachChanges(a: ClientWorkoutAssignmentWithPlan, rows: readonly AssignmentExercise[]): CoachChanges {
  const told = toldChanges(a);
  const standing = new Set<unknown>(rows.map((r) => r.order));
  const marks = new Map<number, Mark>();
  const mark = (order: unknown, change: Change, reason?: string) => {
    if (standing.has(order)) marks.set(order as number, { ...change, ...(reason ? { reason } : {}) });
  };
  if (told) {
    for (const r of list(told.rows).map(thing)) {
      const was = wasOf(r?.was);
      if (r?.added === true) mark(r.order, { added: true });
      else if (was) mark(r?.order, { was }, text(r?.reason));
    }
  } else {
    for (const r of list(a.roman_adjusted_sets).map(thing)) {
      if (CHECKS.sets(r?.sets)) mark(r?.order, { was: wasOf({ sets: r?.sets_before }) }, text(r?.client_reason));
    }
  }
  const removed = list(told?.removed).flatMap((id) => text(id) ?? []);
  const others = [...marks.values()].some((m) => m.added || Object.keys(m.was ?? {}).some((f) => f !== 'notes' && f !== 'weight_lbs'));
  return {
    by: text(told?.by) ?? a.assigned_by_coach_id,
    noteBy: text(told?.note_by) ?? a.assigned_by_coach_id,
    marks, removed, changedExercises: !!told && (removed.length > 0 || others),
  };
}
