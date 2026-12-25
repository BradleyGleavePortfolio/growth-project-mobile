import type { ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import type { PersistedActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { isInProgress } from '../../../utils/workout/startedWorkout';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import { moveExercise } from '../active-workout/sessionQuality';
import { sessionBlocks, withoutLone } from '../active-workout/supersetRounds';
import { blocksIn, moveIn } from '../../coach/client-plan/planDraft';

const row = (name: string, order: number, rest: number | null, group: string | null = 'g') => ({ exercise_external_id: `own-${name}`, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 50, rest_seconds: rest, superset_group_id: group, notes: null });
const json = (rows: unknown[]) => JSON.stringify(buildActiveWorkoutExercises({ exercises: rows as never }));

it('nothing entered: the coach writes the rest that was left empty, and the superset rests 60 now, not 30: the old one does not count', () => {
  const was = [row('Pull', 1, 30), row('Push', 2, null)];
  const now = [row('Pull', 1, 30), row('Push', 2, 60)];
  expect([routineSessionExercises(json(was))[0].restSec, routineSessionExercises(json(now))[0].restSec]).toEqual([30, 60]);
  const saved = { version: 1, startedAtMs: 1, updatedAtMs: 1, routineName: 'A', assignmentId: 'wed', idempotencyKey: 'k', exercisesJson: json(was), sessionExercises: routineSessionExercises(json(was)) } as PersistedActiveWorkoutSession;
  const coach = { id: 'wed', prescribed_snapshot: null, workout_plan: { id: 'p', name: 'A', type: 'strength', exercises: now } } as unknown as ClientWorkoutAssignmentWithPlan;
  expect(isInProgress(saved, [coach])).toBe(false);
});

it('one of two removed: the other rests as the coach wrote for it', () => {
  const list = routineSessionExercises(json([row('Pull', 1, 90), row('Push', 2, 45)]));
  expect(withoutLone(list.slice(1))[0].restSec).toBe(45);
});

it('an arrow does on the phone of the client what it does on the coach\'s page, for every way to group five exercises', () => {
  const wrong: string[] = [];
  for (let n = 0; n < 3 ** 5; n += 1) {
    const ids = [0, 1, 2, 3, 4].map((i) => [null, 'g', 'h'][Math.floor(n / 3 ** i) % 3]);
    const rows = ids.map((id, i) => ({ ...row(`e${i}`, i + 1, 60, id), key: `own-e${i}` }));
    const list = routineSessionExercises(json(rows));
    for (let i = 0; i < 5; i += 1) for (const way of ['up', 'down'] as const) {
      const theirs = moveIn(rows, (r) => r.key === `own-e${i}`, way);
      const ours = moveExercise(list, i, way === 'up' ? -1 : 1);
      if (theirs.map((r) => r.key).join() !== ours.map((e) => e.exerciseId).join()) wrong.push(`${ids} ${i} ${way}`);
      // Two with one id are one on the coach's page once nothing stands between them; here they stay two, as the builder's order says.
      if (sessionBlocks(ours).length < blocksIn(theirs).length) wrong.push(`${ids} ${i} ${way}: a superset grew`);
    }
  }
  expect(wrong).toEqual([]);
});
