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
/** The coach's own bench press, still to do; -1 when it stands there no more. */
const below = (list: SessionExercise[]) => list.findIndex((e) => e.planOrder === 2 && !e.sets.some((s) => s.completed));
const all = (list: SessionExercise[], which: (e: SessionExercise, i: number) => boolean = () => true) =>
  list.map((e, i) => (which(e, i) ? { ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) } : e));
const binned = (list: SessionExercise[]) => (below(list) < 0 ? list : list.filter((_, i) => i !== below(list)));

/** The squat is swapped for the bench press, which waits below, and the bench press is done there. */
const swapped = () => all(swapExercise(opened, 0, pick('Bench Press'), opened), (_, i) => i === 0);
/** The bench press is added a second time, at the end, and done there. */
const added = () => { const list = addExercise(opened, pick('Bench Press'), opened); return all(list, (_, i) => i === list.length - 1); };
const back = (list: SessionExercise[]) => (below(list) < 0 ? list : all(swapExercise(list, below(list), pick('Back Squat'), opened)));

/** The coach's exercises that the save calls skipped: no set done, neither of the row nor of one in its place. */
function skipped(list: SessionExercise[]): string[] {
  const saved = assignedWork(list, opened);
  const done = (order: number) => saved.filter((e) => (e.plan_order ?? e.instead_of) === order).flatMap((e) => e.sets).some((s) => s.status === 'completed');
  return opened.filter((e) => !done(e.planOrder as number)).map((e) => e.exerciseName);
}

it.each<[string, SessionExercise[]]>([
  ['squat and bench press swapped for each other', back(swapped())],
  ['the squat swapped for the bench press, and the one below left', swapped()],
  ['the squat swapped for the bench press, and the one below taken out', binned(swapped())],
  ['the bench press added a second time, and the first left', added()],
  ['the bench press added a second time, and the first taken out', binned(added())],
])('%s: it was done and is not skipped', (_, list) => {
  expect(list.some((e) => e.exerciseName === 'Bench Press' && e.sets.every((s) => s.completed))).toBe(true);
  expect(skipped(list)).not.toContain('Bench Press');
});
