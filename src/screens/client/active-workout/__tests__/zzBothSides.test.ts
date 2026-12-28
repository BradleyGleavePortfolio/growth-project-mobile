// Scratch, never committed: what this branch saves, read by the coach's card of mobile#1331 (its notDone.ts, copied beside).
import { routineSessionExercises } from '../../../../utils/workout/workoutLogging';
import { notDoneReader, replacedReader } from '../../../../utils/workout/zzNotDone';
import { assignedWork } from '../assignedWork';
import { addExercise, completedExercisePayload, swapExercise } from '../sessionQuality';
import type { SessionExercise } from '../types';
const row = (exerciseName: string, planOrder: number) => ({ exerciseId: exerciseName, exerciseName, sets: 3, reps: 8, restSec: 60, weightLbs: 50, planOrder });
const opened = routineSessionExercises(JSON.stringify([row('Back Squat', 0), row('Bench Press', 1), row('Plank', 2)]));
const pick = (name: string) => ({ id: name, name, muscle: 'legs', equipment: '' });
const did = (l: SessionExercise[], at: number, n: number) => l.map((e, i) => (i === at ? { ...e, sets: e.sets.map((s, k) => ({ ...s, completed: k < n })) } : e));
const read = (list: SessionExercise[]) => {
  const w = { exercises: list.filter((e) => e.sets.some((s) => s.completed)).map((e) => completedExercisePayload(e, 'd')) };
  const days = [{ id: 'd', completion_payload: JSON.parse(JSON.stringify({ exercises: assignedWork(list, opened) })) }];
  const left = notDoneReader([w], days)(w); const by = replacedReader([w], days)(w);
  return { left: left?.rows.map((r) => `${r.name} ${r.done}/${r.asked}`), whole: left?.whole, instead: w.exercises.map((e) => `${e.exercise_name}<${by(e)?.name ?? ''}`) };
};
it('both sides', () => {
  const out = {
    binned: read(did(opened, 0, 3).slice(0, 2)),
    setOut: read(did(opened, 0, 2).map((e, i) => (i ? e : { ...e, sets: e.sets.slice(0, 2) }))),
    swapBefore: read(did(did(swapExercise(opened, 0, pick('Leg Press'), opened), 0, 3), 1, 3)),
    swapBeforeNotDone: read(did(swapExercise(opened, 0, pick('Leg Press'), opened), 1, 3)),
    swapAfterOne: read(did(swapExercise(did(opened, 0, 1), 0, pick('Leg Press'), opened), 1, 1)),
    added: read(did(addExercise(did(opened, 0, 3), pick('Farmer Carry'), opened), 3, 1)),
    addedAgain: read(did(did(addExercise(opened.slice(0, 2), pick('Plank'), opened), 0, 3), 2, 3)),
    backAgain: read(did(swapExercise(swapExercise(opened, 0, pick('Leg Press'), opened), 0, pick('Back Squat'), opened), 0, 3)),
    backAfterOne: read(swapExercise(swapExercise(did(opened, 0, 1), 0, pick('Leg Press'), opened), 1, pick('Back Squat'), opened).map((e, i) => (i === 1 ? did([e], 0, 2)[0] : e))),
  };
  const whole = true;
  expect(out).toEqual({
    binned: { whole, left: ['Bench Press 0/3', 'Plank 0/3'], instead: ['Back Squat<'] },
    setOut: { whole, left: ['Back Squat 2/3', 'Bench Press 0/3', 'Plank 0/3'], instead: ['Back Squat<'] },
    swapBefore: { whole, left: ['Plank 0/3'], instead: ['Leg Press<Back Squat', 'Bench Press<'] },
    swapBeforeNotDone: { whole, left: ['Back Squat 0/3', 'Plank 0/3'], instead: ['Bench Press<'] },
    swapAfterOne: { whole, left: ['Back Squat 2/3', 'Bench Press 0/3', 'Plank 0/3'], instead: ['Back Squat<', 'Leg Press<Back Squat'] },
    added: { whole, left: ['Bench Press 0/3', 'Plank 0/3'], instead: ['Back Squat<', 'Farmer Carry<'] },
    addedAgain: { whole, left: ['Bench Press 0/3'], instead: ['Back Squat<', 'Plank<'] },
    backAgain: { whole, left: ['Bench Press 0/3', 'Plank 0/3'], instead: ['Back Squat<'] },
    backAfterOne: { whole, left: ['Bench Press 0/3', 'Plank 0/3'], instead: ['Back Squat<', 'Back Squat<'] },
  });
});
