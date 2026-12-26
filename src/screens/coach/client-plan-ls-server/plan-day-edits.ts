// Copied word for word from the server's plan-day-edits.ts at 746e7fd1; only keyOf is the id itself here.
import { createHash } from 'node:crypto';
import { alternativesOf, type AssignmentExerciseRow } from './plan-exercise-fields';
type PlanDayRowDto = { from?: number; exercise_external_id?: string; sets?: number; reps_or_duration_seconds?: number; unit?: 'reps' | 'seconds'; weight_lbs?: number | null; rest_seconds?: number | null; notes?: string | null };
export type PlanDayEdits = { first: AssignmentExerciseRow[]; origins: Record<string, number> };
export const keyOf = (exerciseId: string): string => exerciseId;
const originOf = (edits: PlanDayEdits | null, order: number): number =>
  edits?.origins[order] ?? order;
/** The exercise with this number as the day was first given it; none when it was added, or when no coach changed the day. */
export const givenAs = (
  edits: PlanDayEdits | null,
  order: number,
): AssignmentExerciseRow | undefined =>
  edits?.first.find((r) => r.order === originOf(edits, order));

const WAS_FIELDS = [
  'exercise_external_id',
  'sets',
  'reps_or_duration_seconds',
  'unit',
  'weight_lbs',
  'rest_seconds',
  'notes',
] as const;
/** An exercise is compared by its key, a note without the spaces around it (a blank one is none). */
export function compared(
  row: Omit<AssignmentExerciseRow, 'order'>,
  field: (typeof WAS_FIELDS)[number],
): unknown {
  if (field === 'exercise_external_id') return keyOf(row.exercise_external_id);
  return field === 'notes' ? row.notes?.trim() || null : row[field];
}

/**
 * PLAN-DAYS-TELL-BE: the day as the client reads it, to tell whether it is still the same one: the exercises in order
 * and the note, without the numbers, as a day that is put back has new ones (versionText holds them, so it cannot say),
 * and without a superset of one, which the phone draws as a normal exercise and the first save makes one.
 */
export function dayText(
  rows: readonly Omit<AssignmentExerciseRow, 'order'>[],
  note: string | null,
): string {
  const read = aloneIsNormal(rows).map((r) => [
    ...WAS_FIELDS.map((f) => compared(r, f)),
    r.superset_group_id,
    alternativesOf(r) ?? [],
  ]);
  return createHash('sha256')
    .update(JSON.stringify([read, note?.trim() || null]))
    .digest('hex');
}
/** A row of the coach's new list, with the number it came from; null for an added exercise. */
export type PlacedRow = Omit<AssignmentExerciseRow, 'order'> & { from: number | null };

/** What an added exercise has of what the request leaves out; the first four always come with it (PlanDayRowDto). */
const ADDED = {
  ...{ exercise_external_id: '', sets: 1, reps_or_duration_seconds: 1, unit: 'reps' as const },
  ...{ weight_lbs: null, rest_seconds: null, superset_group_id: null, notes: null },
  alternative_external_ids: [],
};

/**
 * The coach's list put on the rows that stand: a field left out keeps its value. With another exercise in a row's
 * place the weight, the note and the swap choices go, as they were those of the old one; the unit is the row's, never
 * read from a note. Null when the list names a number that does not stand.
 */
export function placedRows(
  standing: readonly AssignmentExerciseRow[],
  list: readonly PlanDayRowDto[],
): PlacedRow[] | null {
  const byNumber = new Map(standing.map(({ order, ...row }) => [order, row]));
  const rows = list.map(({ from = null, ...sent }): PlacedRow | null => {
    const old = from === null ? ADDED : byNumber.get(from);
    if (!old) return null;
    const id = sent.exercise_external_id ?? old.exercise_external_id;
    const swapped = keyOf(id) !== keyOf(old.exercise_external_id);
    const gone = swapped ? { weight_lbs: null, notes: null, alternative_external_ids: [] } : {};
    return { ...old, ...gone, ...sent, from };
  });
  return rows.every((r) => r !== null) ? rows : null;
}

/** Whether the list leaves every exercise as and where it stands. */
export const leavesAll = (
  standing: readonly AssignmentExerciseRow[],
  list: readonly PlacedRow[],
): boolean =>
  list.length === standing.length &&
  standing.every(
    (r, i) =>
      list[i].from === r.order && WAS_FIELDS.every((f) => compared(r, f) === compared(list[i], f)),
  );

/** An exercise without a neighbour in its superset is a normal one, as the phone draws it. */
export const aloneIsNormal = <R extends Pick<PlacedRow, 'superset_group_id'>>(
  list: readonly R[],
): R[] =>
  list.map((r, i) => {
    const group = r.superset_group_id;
    const together = [list[i - 1], list[i + 1]].some((next) => next?.superset_group_id === group);
    return { ...r, superset_group_id: together ? group : null };
  });
