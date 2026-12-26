export interface AssignmentExerciseRow {
  exercise_external_id: string; order: number; sets: number; reps_or_duration_seconds: number; weight_lbs: number | null; rest_seconds: number | null;
  superset_group_id: string | null; notes: string | null; alternative_external_ids?: string[]; unit?: 'reps' | 'seconds';
}
export const alternativesOf = (row: unknown): string[] | undefined => (row as { alternative_external_ids?: string[] }).alternative_external_ids;
