/** CLIENT-SEES-CHANGE-M: the one reader of what the coach changed on a day: from `coach_changes`, else Roman's set counts. */
import type { ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import { assignmentPrescription } from '../assignmentPrescription';

const row = (order: number, sets = 3) => ({
  exercise_external_id: `e${order}`, order, sets, reps_or_duration_seconds: 8, weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null,
});
const read = (extra: Record<string, unknown>) => assignmentPrescription({
  id: 'a', assigned_by_coach_id: 'setter', exercises: [row(2), row(1)], snapshot_source: true,
  workout_plan: { id: 'p', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, exercises: [] }, ...extra,
} as unknown as ClientWorkoutAssignmentWithPlan);
const marksOf = (extra: Record<string, unknown>) => [...read(extra).changes.marks];
const told = (rows: unknown, extra: Record<string, unknown> = {}) => ({ coach_changes: { by: 'editor', note_by: 'writer', rows, removed: [], ...extra } });

it('says who, what each exercise was, and what is gone', () => {
  const { changes } = read(told([{ order: 1, was: { sets: 4, tempo: 'x' }, reason: ' Easy week. ' }, { order: 2, added: true }], { removed: ['gone', 'gone'] }));
  expect(changes).toMatchObject({ by: 'editor', noteBy: 'writer', removed: ['gone', 'gone'], changedExercises: true });
  expect([...changes.marks]).toEqual([[1, { was: { sets: 4 }, reason: 'Easy week.' }], [2, { added: true }]]);
});

it('without a name in it, the coach who set the workout stands for both', () => {
  for (const extra of [told([], { by: null, note_by: null }), told([], { by: 5, note_by: '' }), { coach_changes: {} }, { coach_changes: null }, {}]) {
    expect(read(extra).changes).toMatchObject({ by: 'setter', noteBy: 'setter', removed: [], changedExercises: false });
  }
});

it('a field of the wrong type is not there, and the others of the same exercise are', () => {
  const wrong = { exercise_external_id: '', sets: 0, reps_or_duration_seconds: NaN, unit: 'miles', weight_lbs: -5, rest_seconds: '60', notes: 4 };
  const right = { exercise_external_id: 'e9', sets: 1, reps_or_duration_seconds: 10, unit: 'seconds', weight_lbs: null, rest_seconds: 0, notes: null };
  for (const field of Object.keys(right) as Array<keyof typeof right>) {
    expect(marksOf(told([{ order: 1, was: { ...right, [field]: wrong[field] } }]))[0][1].was).toEqual(Object.fromEntries(Object.entries(right).filter(([f]) => f !== field)));
  }
  expect(marksOf(told([{ order: 1, was: wrong }]))).toEqual([]);
});

it("Roman's set counts are read only while the server says nothing itself, and then laid over the rows", () => {
  const roman_adjusted_sets = [{ order: 1, sets: 2, sets_before: 4, client_reason: 'Knee.' }, { order: 2, sets: 5 }, { order: 9, sets: 1, sets_before: 2 }, { order: 1, sets: 'two' }, null];
  const today = read({ roman_adjusted_sets });
  expect([...today.changes.marks]).toEqual([[1, { was: { sets: 4 }, reason: 'Knee.' }], [2, { was: null }]]);
  expect([today.exercises.map((e) => e.sets), today.durationMinutes, today.changes.changedExercises]).toEqual([[2, 5], 55, false]);
  for (const coach_changes of [{}, told([]).coach_changes]) {
    const now = read({ roman_adjusted_sets, coach_changes });
    expect([now.exercises.map((e) => e.sets), now.changes.marks.size]).toEqual([[3, 3], 0]);
  }
  expect(read({ roman_adjusted_sets, coach_changes: 'none' }).changes.marks.size).toBe(2);
});
