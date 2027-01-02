/**
 * CLIENT-MENDS-M: what the client did of a finished workout of the coach's, for the workout's own page. Pure.
 *
 * The saved workout that names the planned day is right, because the client may have corrected it since. What it does not
 * hold (an exercise nobody did, which one a swap replaced, a workout older than the ones that are read) the finish says
 * (`completion_payload`, active-workout/assignedWork). With neither there are no rows, and the page keeps the plan.
 */
import type { AssignmentExercise, ClientWorkoutAssignmentWithPlan } from '../../api/workoutBuilderApi';
import { exerciseNameKey } from './exerciseSearch';
import { isTimedRow } from './exerciseUnit';
import { formatLoggedSets } from './workoutLogging';

/** One exercise of the workout, as a row of the page. `did`: its sets, or null when none was done. */
export type FinishedRow = AssignmentExercise & { name?: string; did?: string | null; said?: string };
export interface FinishedWork {
  rows: FinishedRow[];
  minutes: number | null;
  /** The client's own words on the whole workout. */
  words: string[];
}

type Fields = Record<string, unknown>;
const listOf = (v: unknown): Fields[] => (Array.isArray(v) ? v.filter((x): x is Fields => typeof x === 'object' && x !== null) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const whole = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const numbers = (v: unknown): number[] => (Array.isArray(v) ? v.map((n) => Number(n) || 0) : []);

/** `own`: the number of the coach's row it is; `at`: of the row it is or stands for. */
interface Part { name: string; own?: number; at?: number; weights: number[]; reps: number[]; asked?: number; timed: boolean; said: string }

function finishedPart(e: Fields): Part {
  const sets = listOf(e.sets);
  const done = sets.filter((s) => s.status === 'completed');
  const own = whole(e.plan_order);
  return {
    name: text(e.exerciseName), own, at: own ?? whole(e.instead_of), asked: whole(e.asked_sets) ?? sets.length, timed: false, said: '',
    weights: done.map((s) => Number(s.actual_weight_lbs) || 0), reps: done.map((s) => Number(s.actual_reps) || 0),
  };
}

export function finishedWork(a: ClientWorkoutAssignmentWithPlan, plan: readonly AssignmentExercise[], history: unknown): FinishedWork {
  const finish = listOf((a.completion_payload as Fields | null | undefined)?.exercises).map(finishedPart).filter((p) => p.name);
  const saves = listOf(history).filter((w) => listOf(w.exercises).some((e) => e.plan_assignment_id === a.id));
  const told = new Map<Part, Part>(); // what the finish says of a saved exercise
  const saved = saves.flatMap((w) => {
    const its = listOf(w.exercises).map((e) => ({ e, name: text(e.exercise_name), own: e.plan_assignment_id === a.id ? whole(e.plan_order) : undefined }));
    // An exercise done twice is in the finish twice, so each of those is taken once: by its row first, then by its name, those without a row before.
    const byOwn = its.map(({ own }) => finish.find((p) => own !== undefined && p.own === own));
    const left = finish.filter((p) => !byOwn.includes(p)).sort((x, y) => Number(x.own !== undefined) - Number(y.own !== undefined));
    return its.map(({ e, name, own }, i): Part => {
      const at = byOwn[i] ? -1 : left.findIndex((p) => (own === undefined || p.own === undefined) && exerciseNameKey(name) === exerciseNameKey(p.name));
      const same = byOwn[i] ?? (at < 0 ? undefined : left.splice(at, 1)[0]);
      const part = {
        name, own, at: own ?? same?.at, asked: whole(e.asked_sets) ?? same?.asked, timed: e.asked_unit === 'seconds', said: text(e.notes),
        weights: numbers(e.weight_per_set), reps: numbers(e.reps_per_set),
      };
      if (same) told.set(part, same);
      return part;
    });
  });
  const known = new Set(told.values());
  const parts = [...saved, ...finish.filter((p) => !known.has(p))];
  const minutes = saves.reduce((n, w) => n + (Number(w.duration_minutes) || 0), 0) || a.done_minutes || null;
  const words = [...new Set([text(a.post_notes), ...saves.map((w) => text(w.notes))])].filter(Boolean);
  if (!parts.some((p) => p.reps.length)) return { rows: [], minutes, words };

  const last = Math.max(0, ...plan.map((r) => r.order));
  const rows = parts.map((p, i): { at: number; row: FinishedRow } => {
    const asked = plan.find((r) => r.order === p.at);
    const own = p.own !== undefined ? asked : undefined;
    // "2 of 3 sets" only where this row holds all that was done for the coach's.
    const alone = p.at !== undefined && parts.filter((other) => other.at === p.at).length === 1;
    const count = { sets_completed: p.reps.length, weight_per_set: p.weights, reps_per_set: p.reps, asked_unit: p.timed || isTimedRow(own) ? 'seconds' : null };
    return {
      at: p.at ?? Infinity,
      row: {
        // The coach's marks and note are of the coach's own exercise: another one has a number that no row of the plan has.
        ...(own ?? {
          exercise_external_id: '', order: last + 1 + i, sets: p.reps.length, reps_or_duration_seconds: 0, weight_lbs: null, rest_seconds: null, notes: null,
          superset_group_id: asked?.superset_group_id ?? null,
        }),
        name: p.name, did: p.reps.length ? formatLoggedSets(count, alone ? p.asked : undefined) : null, said: p.said,
      },
    };
  });
  return { rows: rows.sort((x, y) => (x.at === y.at ? 0 : x.at - y.at)).map(({ row }) => row), minutes, words };
}
