import type { ClientWorkoutAssignmentWithPlan } from '../../../api/workoutBuilderApi';
import type { PersistedActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { isInProgress } from '../../../utils/workout/startedWorkout';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import { withoutLone } from '../active-workout/supersetRounds';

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
