/**
 * LINE-MENU-M, part A: "a coach can tell he assigned something and you did not do it". What Finish saves names every exercise
 * and every set the coach asked for, also those the client took out of the workout. The workout is changed here as the screen
 * changes it: swapExercise, newSessionExercise, moveExercise, and a filter for the bin.
 */
import { routineSessionExercises } from '../../../../utils/workout/workoutLogging';
import { assignedWork, countedSets } from '../assignedWork';
import { moveExercise, newSessionExercise, swapExercise } from '../sessionQuality';
import type { Exercise, SessionExercise } from '../types';

const planned = (exerciseName: string, planOrder: number, more: object = {}) => ({
  exerciseId: `cat-${planOrder}`, exerciseName, sets: 3, reps: 8, restSec: 90, weightLbs: 95, workoutPlanExerciseId: `row-${planOrder}`, planOrder, ...more,
});
const opened = routineSessionExercises(JSON.stringify([planned('Back Squat', 0), planned('Bench Press', 1), planned('Plank', 2, { sets: 2, reps: 40, weightLbs: 0 })]));
const picked = (name: string): Exercise => ({ id: name, name, muscle: 'legs', equipment: '' });
/** The first `n` sets of an exercise are done. */
const did = (list: SessionExercise[], at: number, n: number) => list.map((e, i) => (i === at ? { ...e, sets: e.sets.map((s, k) => ({ ...s, completed: k < n })) } : e));
const withoutSets = (list: SessionExercise[], at: number, n: number) => list.map((e, i) => (i === at ? { ...e, sets: e.sets.slice(0, e.sets.length - n) } : e));
const without = (list: SessionExercise[], at: number) => list.filter((_, i) => i !== at);
/** Each entry in one line: its name, its keys for the coach, and x for a set done, - for one that was not. */
const lines = (list: SessionExercise[], from = opened) => assignedWork(list, from).map((e) => [
  e.exerciseName, ...(['plan_order', 'instead_of', 'instead_of_name', 'asked_sets'] as const).flatMap((k) => (k in e ? [`${k} ${e[k]}`] : [])),
  e.sets.map((s) => (s.status === 'completed' ? 'x' : '-')).join(''),
].join(', '));
const SQUAT = 'Back Squat, plan_order 0, asked_sets 3, ---';
const BENCH = 'Bench Press, plan_order 1, asked_sets 3, ---';
const PLANK = 'Plank, plan_order 2, asked_sets 2, --';

it('nothing changed: every exercise as before, with its number on the plan and the sets the coach asked for', () => {
  expect(lines(did(opened, 0, 2))).toEqual(['Back Squat, plan_order 0, asked_sets 3, xx-', BENCH, PLANK]);
  expect(assignedWork(did(opened, 2, 1), opened)[2]).toEqual({
    exerciseName: 'Plank', workoutPlanExerciseId: 'row-2', plan_order: 2, asked_sets: 2,
    sets: [{ set_index: 1, status: 'completed', actual_reps: 40, actual_weight_lbs: 0 }, { set_index: 2, status: 'skipped', actual_reps: 40, actual_weight_lbs: 0 }],
  });
});

it('a set taken out: the coach gets all three, one of them skipped, with the numbers that were asked', () => {
  expect(assignedWork(withoutSets(did(opened, 0, 2), 0, 1), opened)[0]).toEqual({
    exerciseName: 'Back Squat', workoutPlanExerciseId: 'row-0', plan_order: 0, asked_sets: 3, sets: [
      { set_index: 1, status: 'completed', actual_reps: 8, actual_weight_lbs: 95 }, { set_index: 2, status: 'completed', actual_reps: 8, actual_weight_lbs: 95 },
      { set_index: 3, status: 'skipped', actual_reps: 8, actual_weight_lbs: 95 },
    ],
  });
});

it('an exercise taken out arrives whole as skipped, after the others, in the plan\'s order', () => {
  const left = did(without(without(opened, 2), 0), 0, 3);
  expect(lines(left)).toEqual(['Bench Press, plan_order 1, asked_sets 3, xxx', SQUAT, PLANK]);
  expect(assignedWork(left, opened)[1]).toMatchObject({ workoutPlanExerciseId: 'row-0', sets: [{ set_index: 1, actual_reps: 8, actual_weight_lbs: 95 }, {}, { set_index: 3 }] });
});

describe('swapped: the new exercise says in place of what, the old one is never skipped', () => {
  it('before a set', () => {
    expect(lines(did(swapExercise(opened, 0, picked('Leg Press')), 0, 3)))
      .toEqual(['Leg Press, instead_of 0, instead_of_name Back Squat, asked_sets 3, xxx', BENCH, PLANK]);
  });

  it('after one set', () => {
    expect(lines(swapExercise(did(opened, 0, 1), 0, picked('Leg Press'))))
      .toEqual(['Back Squat, plan_order 0, asked_sets 3, x', 'Leg Press, instead_of 0, instead_of_name Back Squat, asked_sets 3, --', BENCH, PLANK]);
  });

  it('twice: in place of the coach\'s own exercise, not of the one between', () => {
    const twice = swapExercise(swapExercise(opened, 0, picked('Leg Press')), 0, picked('Hack Squat'));
    expect(lines(twice)[0]).toBe('Hack Squat, instead_of 0, instead_of_name Back Squat, asked_sets 3, ---');
    const between = swapExercise(did(swapExercise(opened, 0, picked('Leg Press')), 0, 1), 0, picked('Hack Squat'));
    expect(lines(between).slice(0, 2)).toEqual([
      'Leg Press, instead_of 0, instead_of_name Back Squat, asked_sets 3, x', 'Hack Squat, instead_of 0, instead_of_name Back Squat, asked_sets 3, --',
    ]);
  });

  it('then a set less: the missing one is of the new exercise, also when it was moved up, and without the old one\'s weight', () => {
    const less = withoutSets(swapExercise(did(opened, 0, 1), 0, picked('Leg Press')), 1, 1);
    expect(lines(less).slice(0, 2)).toEqual(['Back Squat, plan_order 0, asked_sets 3, x', 'Leg Press, instead_of 0, instead_of_name Back Squat, asked_sets 3, --']);
    expect(lines(moveExercise(less, 1, -1)).slice(0, 2)).toEqual(['Leg Press, instead_of 0, instead_of_name Back Squat, asked_sets 3, --', 'Back Squat, plan_order 0, asked_sets 3, x']);
    expect(assignedWork(less, opened)[1].sets[1]).toEqual({ set_index: 2, status: 'skipped', actual_reps: 8, actual_weight_lbs: 0 });
  });

  it('then the new one is taken out: what is missing is the coach\'s own again', () => {
    expect(lines(without(swapExercise(did(opened, 0, 1), 0, picked('Leg Press')), 1))[0]).toBe('Back Squat, plan_order 0, asked_sets 3, x--');
    expect(lines(without(swapExercise(opened, 0, picked('Leg Press')), 0))).toEqual([BENCH, PLANK, SQUAT]);
  });

  it('in a superset after a round', () => {
    const pair = routineSessionExercises(JSON.stringify([planned('Row', 1, { supersetGroupId: 'a' }), planned('Push-up', 2, { supersetGroupId: 'a' })]));
    expect(lines(swapExercise(did(pair, 0, 1), 0, picked('Cable Row')), pair))
      .toEqual(['Row, plan_order 1, asked_sets 3, x', 'Cable Row, instead_of 1, instead_of_name Row, asked_sets 3, --', 'Push-up, plan_order 2, asked_sets 3, ---']);
  });
});

it('an exercise the client added says nothing of the coach, also when it was swapped, and is gone when it was taken out', () => {
  const added = [...opened, newSessionExercise(picked('Farmer Carry'))];
  expect(lines(did(added, 3, 1))[3]).toBe('Farmer Carry, x--');
  expect(lines(swapExercise(added, 3, picked('Sled Push')))[3]).toBe('Sled Push, ---');
  expect(lines(without(added, 3))).toEqual([SQUAT, BENCH, PLANK]);
});

it('a set the client added and left open: the coach still asked for three', () => {
  const more = did(opened, 0, 3).map((e, i) => (i ? e : { ...e, sets: [...e.sets, { weight: 95, reps: 8, completed: false }] }));
  expect(lines(more)[0]).toBe('Back Squat, plan_order 0, asked_sets 3, xxx-');
});

describe('nothing is claimed that is not known: as the app saved it before, word for word', () => {
  const asBefore = (list: SessionExercise[]) => list.map((e) => ({
    exerciseName: e.exerciseName, workoutPlanExerciseId: e.workoutPlanExerciseId ?? null,
    sets: e.sets.map((s, i) => ({ set_index: i + 1, status: s.completed ? 'completed' : 'skipped', actual_reps: s.reps, actual_weight_lbs: s.weight })),
  }));

  it('a workout begun in an older app, with an exercise that may be added or swapped in', () => {
    const begun = did(swapExercise(opened, 0, picked('Leg Press')), 0, 2).map(({ insteadOf: _gone, ...e }) => e);
    expect(assignedWork(begun, opened)).toStrictEqual(asBefore(begun));
  });

  it('a workout that opened with no exercises, and one whose rows have no number', () => {
    const quick = [newSessionExercise(picked('Leg Press'))];
    expect(assignedWork(quick, [])).toStrictEqual(asBefore(quick));
    const own = routineSessionExercises(JSON.stringify([{ ...planned('Back Squat', 0), planOrder: undefined }, { ...planned('Row', 1), planOrder: undefined }]));
    expect(assignedWork(own.slice(1), own)).toStrictEqual(asBefore(own.slice(1)));
  });
});

it('one count for every page: sets done, of the sets in the workout and the coach\'s that were taken out', () => {
  expect(countedSets(assignedWork(did(without(opened, 2), 0, 2), opened))).toEqual({ done: 2, sets: 8 });
  expect(countedSets(assignedWork([...did(opened, 0, 3), newSessionExercise(picked('Farmer Carry'))], opened))).toEqual({ done: 3, sets: 11 });
});
