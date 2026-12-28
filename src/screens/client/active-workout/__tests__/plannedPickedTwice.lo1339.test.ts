/**
 * LO, round 1 of growth-project-mobile#1339: the client does the coach's exercise, but picked it with Swap or Add while the
 * coach's own row was still in the workout. What Finish saves must not call that exercise skipped.
 */
import { routineSessionExercises } from '../../../../utils/workout/workoutLogging';
import { assignedWork } from '../assignedWork';
import { addExercise, swapExercise } from '../sessionQuality';
import type { Exercise, SessionExercise } from '../types';

const row = (exerciseName: string, planOrder: number) => ({ exerciseId: `cat-${planOrder}`, exerciseName, sets: 3, reps: 8, restSec: 90, weightLbs: 95, workoutPlanExerciseId: `row-${planOrder}`, planOrder });
const opened = routineSessionExercises(JSON.stringify([row('Back Squat', 1), row('Bench Press', 2), row('Seated Row', 3)]));
const pick = (name: string): Exercise => ({ id: name, name, muscle: 'legs', equipment: '' });
const swap = (list: SessionExercise[], at: number, name: string) => swapExercise(list, at, pick(name), opened);
/** Every set of these places is done. */
const did = (list: SessionExercise[], ...at: number[]) => list.map((e, i) => (at.includes(i) ? { ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) } : e));

/** The coach's exercises that the save calls skipped: no set done, neither of the row nor of one in its place. */
function skipped(list: SessionExercise[]): string[] {
  const saved = assignedWork(list, opened);
  const done = (order: number) => saved.filter((e) => (e.plan_order ?? e.instead_of) === order).flatMap((e) => e.sets).some((s) => s.status === 'completed');
  return opened.filter((e) => !done(e.planOrder as number)).map((e) => e.exerciseName);
}

it.each<[string, SessionExercise[], string[]]>([
  ['two swapped for each other, and all done', did(swap(swap(opened, 0, 'Bench Press'), 1, 'Back Squat'), 0, 1, 2), []],
  ['swapped for the one below, done there, and the one below left', did(swap(opened, 0, 'Bench Press'), 0, 2), ['Back Squat']],
  ['swapped for the one below, done there, and the one below taken out', did(swap(opened, 0, 'Bench Press').filter((_, i) => i !== 1), 0, 1), ['Back Squat']],
  ['added a second time and done there, the first left', did(addExercise(opened, pick('Bench Press'), opened), 0, 2, 3), []],
  ['added a second time and done there, the first taken out', did(addExercise(opened, pick('Bench Press'), opened).filter((_, i) => i !== 1), 0, 1, 2), []],
])('%s: the bench press was done and is not skipped', (_, list, left) => {
  expect(skipped(list)).toEqual(left);
});
