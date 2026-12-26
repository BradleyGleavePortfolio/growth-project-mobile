/**
 * LO round 1, B1: "A workout with its own numbers keeps them." stands on the card also when an exercise is taken off, and the
 * server (growth-project-backend 8cded604, its own functions in testSupport/lo) takes it off a later workout whatever its numbers are.
 */
import { changeFor } from '../../../../testSupport/lo/later';
import { placedRows, type AssignmentExerciseRow } from '../../../../testSupport/lo/edits';
import { openDraft, removeRow, saveBody } from '../planDraft';
import { keepsItsOwn } from '../planLater';
import type { PlanDay } from '../planTypes';

const at = (order: number, id: string, sets: number, reps: number, weight: number): AssignmentExerciseRow => ({
  order, exercise_external_id: id, sets, reps_or_duration_seconds: reps, unit: 'reps', weight_lbs: weight, rest_seconds: 120, superset_group_id: null, notes: null, alternative_external_ids: [],
});
const planOf = (rows: AssignmentExerciseRow[]): PlanDay => ({
  id: 'd', day: '2026-10-13', name: 'A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v', note: null, kept_earlier: false, removed: [],
  exercises: rows.map((r) => ({ ...r, key: r.exercise_external_id, alternatives: 0, was: null, added: false })),
});
/** The first exercise of the day is taken off: what the card says, and what the later workout has then. */
const takeOff = (rows: AssignmentExerciseRow[], later: AssignmentExerciseRow[]) => {
  const open = openDraft(planOf(rows));
  const draft = removeRow(open, open.rows[0].key);
  const after = changeFor(rows, placedRows(rows, saveBody(draft)!.exercises!)!)(later) ?? later;
  return { says: keepsItsOwn(draft), has: after.map((r) => `${r.exercise_external_id} ${r.sets}x${r.reps_or_duration_seconds} at ${r.weight_lbs}`) };
};
it.each([
  ['the squat, and a light week has 2x5 at 150', [at(1, 'squat', 3, 5, 200), at(2, 'bench', 3, 5, 155)], [at(9, 'squat', 2, 5, 150), at(10, 'bench', 3, 5, 155)], 'squat 2x5 at 150'],
  ['the warm-up, and a later week has its work squat 5x3 at 245 alone', [at(1, 'squat', 1, 5, 45), at(2, 'squat', 3, 5, 225), at(3, 'bench', 3, 5, 155)], [at(9, 'squat', 5, 3, 245), at(10, 'bench', 3, 5, 155)], 'squat 5x3 at 245'],
])('taken off: %s: the card says that own numbers are kept only where they are', (_, rows, later, own) => {
  const { says, has } = takeOff(rows, later);
  expect({ says, kept: has.includes(own) }).toEqual({ says: has.includes(own), kept: has.includes(own) });
});
