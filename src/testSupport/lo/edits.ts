/** LO: the server's own functions at growth-project-backend 746e7fd1, cut out word for word; only keyOf and alternativesOf are made here. */
import { createHash } from 'node:crypto';
export interface AssignmentExerciseRow { order: number; exercise_external_id: string; sets: number; reps_or_duration_seconds: number; unit: 'reps' | 'seconds'; weight_lbs: number | null; rest_seconds: number | null; superset_group_id: string | null; notes: string | null; alternative_external_ids?: string[] }
export interface PlanDayEdits { first: AssignmentExerciseRow[]; origins: Record<string, number> }
type PlanDayRowDto = { from?: number } & Partial<Omit<AssignmentExerciseRow, 'order'>>;
export const keyOf = (id: string): string => ({ 'old-squat': 'squat', 'old-bench': 'bench' } as Record<string, string>)[id] ?? id;
const alternativesOf = (r: { alternative_external_ids?: string[] }) => r.alternative_external_ids;
const originOf = (edits: PlanDayEdits | null, order: number): number =>
  edits?.origins[order] ?? order;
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
export function compared(
  row: Omit<AssignmentExerciseRow, 'order'>,
  field: (typeof WAS_FIELDS)[number],
): unknown {
  if (field === 'exercise_external_id') return keyOf(row.exercise_external_id);
  return field === 'notes' ? row.notes?.trim() || null : row[field];
}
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
export type PlacedRow = Omit<AssignmentExerciseRow, 'order'> & { from: number | null };
const ADDED = {
  ...{ exercise_external_id: '', sets: 1, reps_or_duration_seconds: 1, unit: 'reps' as const },
  ...{ weight_lbs: null, rest_seconds: null, superset_group_id: null, notes: null },
  alternative_external_ids: [],
};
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
export const leavesAll = (
  standing: readonly AssignmentExerciseRow[],
  list: readonly PlacedRow[],
): boolean =>
  list.length === standing.length &&
  standing.every(
    (r, i) =>
      list[i].from === r.order && WAS_FIELDS.every((f) => compared(r, f) === compared(list[i], f)),
  );
export const aloneIsNormal = <R extends Pick<PlacedRow, 'superset_group_id'>>(
  list: readonly R[],
): R[] =>
  list.map((r, i) => {
    const group = r.superset_group_id;
    const together = [list[i - 1], list[i + 1]].some((next) => next?.superset_group_id === group);
    return { ...r, superset_group_id: together ? group : null };
  });
