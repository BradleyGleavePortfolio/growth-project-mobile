/**
 * LINE-DONE-M: the one result of the last page. The exercise that went up the most against last time and its weight, else
 * how many sets were done. Weights are pounds; body weight and seconds have none to compare.
 */
import { assignedWork, countedSets } from '../../assignedWork';
import type { LoggedWorkout } from '../../sessionQuality';
import type { SessionExercise } from '../../types';
import { lineResult } from '../lineResult';

type Done = boolean | undefined;
const ex = (exerciseName: string, weights: number[], more: Partial<SessionExercise> = {}, done: Done[] = []): SessionExercise => ({
  exerciseId: exerciseName, exerciseName, sets: weights.map((weight, i) => ({ weight, reps: 10, completed: done[i] ?? true })), ...more,
});
type Before = [name: string, weights: number[], unit?: string];
const workout = (id: string, ...before: Before[]): LoggedWorkout => ({
  id, exercises: before.map(([exercise_name, weight_per_set, asked_unit]) => ({
    exercise_name, muscle_group: 'legs', sets_completed: weight_per_set.length, weight_per_set, reps_per_set: weight_per_set.map(() => 10), asked_unit,
  })),
});
const result = (exercises: SessionExercise[], history: LoggedWorkout[] = [], more: { bodyWeight?: Record<string, boolean>; records?: Array<{ name: string; weight: number }> } = {}, opened: SessionExercise[] = []) =>
  lineResult({ exercises, totals: countedSets(assignedWork(exercises, opened)), history, bodyWeight: {}, records: [], ...more });
const SQUAT = 'Goblet Squat';
const PRESS = 'Leg Press';

it('the exercise that went up the most, by its heaviest set against the heaviest of last time', () => {
  const last = [workout('last', [SQUAT, [30, 30, 25]], [PRESS, [180, 180]])];
  expect(result([ex(SQUAT, [30, 35, 35]), ex(PRESS, [180, 200])], last)).toEqual({ name: PRESS, weight: 200, best: false });
  expect(result([ex(SQUAT, [30, 35, 35]), ex(PRESS, [180, 182.5])], last)).toEqual({ name: SQUAT, weight: 35, best: false });
});

it('only the newest workout with the exercise counts, not the ones before it', () => {
  const history = [workout('newest', [PRESS, [90]]), workout('last', [SQUAT, [30]]), workout('older', [SQUAT, [60]])];
  expect(result([ex(SQUAT, [35])], history)).toMatchObject({ name: SQUAT, weight: 35 });
  expect(result([ex(SQUAT, [35])], [workout('last', [SQUAT, [40]]), workout('older', [SQUAT, [20]])])).toEqual({ done: 1, of: 1 });
});

it('two that went up by the same: the first in the workout', () => {
  const last = [workout('last', [PRESS, [180]], [SQUAT, [30]])];
  expect(result([ex(SQUAT, [35]), ex(PRESS, [185])], last)).toMatchObject({ name: SQUAT });
  expect(result([ex(PRESS, [185]), ex(SQUAT, [35])], last)).toMatchObject({ name: PRESS });
});

it('the same exercise twice is one: the heaviest of both blocks, today and last time', () => {
  const twice = [ex(SQUAT, [35]), ex(PRESS, [185]), ex(SQUAT, [50])];
  expect(result(twice, [workout('last', [SQUAT, [30]], [PRESS, [180]])])).toMatchObject({ name: SQUAT, weight: 50 });
  // Last time it stood in two blocks too, and 50 was lifted in the second.
  expect(result(twice, [workout('last', [SQUAT, [30]], [PRESS, [180]], [SQUAT, [50]])])).toMatchObject({ name: PRESS, weight: 185 });
});

it('an exercise saved under another of its names is the same exercise', () => {
  const [now, before] = ['Tricep Pushdown', 'Rope Pushdown'];
  const { exerciseNameKey } = jest.requireActual('../../../../../utils/workout/exerciseSearch');
  expect(exerciseNameKey(now)).toBe(exerciseNameKey(before));
  expect(result([ex(now, [45])], [workout('last', [before, [40]])])).toMatchObject({ name: now, weight: 45 });
});

it('nothing to compare with, or nothing went up: how many sets', () => {
  const three = [ex(SQUAT, [35, 35, 35])];
  const sets = { done: 3, of: 3 };
  expect(result(three)).toEqual(sets); // no history
  expect(result(three, [workout('last', [PRESS, [180]])])).toEqual(sets); // never done before
  expect(result(three, [workout('last', [SQUAT, [35]])])).toEqual(sets); // the same
  expect(result(three, [workout('last', [SQUAT, [40]])])).toEqual(sets); // a lighter day
  expect(result(three, [workout('last', [SQUAT, [0, 0]])])).toEqual(sets); // no weight was written down last time
  expect(result([ex(SQUAT, [35])])).toEqual({ done: 1, of: 1 });
});

it('sets left out: how many of how many, also when something went up', () => {
  const last = [workout('last', [SQUAT, [30]])];
  expect(result([ex(SQUAT, [35, 35, 35], {}, [true, true, false])], last)).toEqual({ done: 2, of: 3 });
  // LINE-MENU-M: a set the coach asked for that was taken out is left out too, by the one count of these pages.
  const coach = { planOrder: 1 };
  expect(result([ex(SQUAT, [35, 35], coach)], last, {}, [ex(SQUAT, [30, 30, 30], coach, [false, false, false])])).toEqual({ done: 2, of: 3 });
});

it('body weight and seconds are never compared, and a set of no reps was not lifted', () => {
  const last = [workout('last', ['Push-up', [5]], ['Farmer Carry', [40], 'seconds'], [SQUAT, [30]])];
  const one = { done: 1, of: 1 };
  expect(result([ex('Push-up', [10])], last, { bodyWeight: { 'Push-up': true } })).toEqual(one);
  expect(result([ex('Farmer Carry', [50], { unit: 'seconds' })], last)).toEqual(one);
  expect(result([ex('Farmer Carry', [50])], last)).toEqual(one); // counted in reps today, in seconds last time
  expect(result([{ ...ex(SQUAT, [35]), sets: [{ weight: 35, reps: 0, completed: true }] }], last)).toEqual(one);
});

it('says when it is a recent best, and only for the weight that is shown', () => {
  const last = [workout('last', [SQUAT, [30]])];
  expect(result([ex(SQUAT, [35])], last, { records: [{ name: SQUAT, weight: 35 }] })).toEqual({ name: SQUAT, weight: 35, best: true });
  expect(result([ex(SQUAT, [35])], last, { records: [{ name: PRESS, weight: 200 }] })).toMatchObject({ best: false });
  // Two blocks, both over the old best: the records name both weights, the page the heavier.
  expect(result([ex(SQUAT, [35]), ex(SQUAT, [40])], last, { records: [{ name: SQUAT, weight: 35 }, { name: SQUAT, weight: 40 }] })).toEqual({ name: SQUAT, weight: 40, best: true });
});

it('an exercise that was swapped away keeps what was lifted with it', () => {
  const last = [workout('last', [SQUAT, [30]])];
  expect(result([ex(SQUAT, [35], { swappedAway: true }), ex(PRESS, [90])], last)).toMatchObject({ name: SQUAT, weight: 35 });
});
