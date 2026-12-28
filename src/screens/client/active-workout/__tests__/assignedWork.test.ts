/**
 * LINE-MENU-M, part A: "a coach can tell he assigned something and you did not do it". What Finish saves names every exercise
 * and every set the coach asked for, also those the client took out of the workout. The workout is changed here as the screen
 * changes it: swapExercise, addExercise, moveExercise, and a filter for the bin.
 */
import { routineSessionExercises } from '../../../../utils/workout/workoutLogging';
import { assignedWork, countedSets } from '../assignedWork';
import { addExercise, completedExercisePayload, moveExercise, newSessionExercise, swapExercise } from '../sessionQuality';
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
  const added = addExercise(opened, picked('Farmer Carry'), opened);
  expect(lines(did(added, 3, 1))[3]).toBe('Farmer Carry, x--');
  expect(lines(swapExercise(added, 3, picked('Sled Push'), opened))[3]).toBe('Sled Push, ---');
  expect(lines(without(added, 3))).toEqual([SQUAT, BENCH, PLANK]);
});

describe('the coach\'s own exercise, picked again, is that row of the plan again: never done and skipped at once', () => {
  const post = (e: SessionExercise) => { const { exercise_name, plan_order } = completedExercisePayload(e, 'day'); return [exercise_name, plan_order]; };

  it('taken out and added: as the coach wrote it', () => {
    const again = addExercise(without(opened, 0), picked('Back Squat'), opened);
    expect(again).toEqual([opened[1], opened[2], opened[0]]);
    expect(lines(did(again, 2, 3))).toEqual([BENCH, PLANK, 'Back Squat, plan_order 0, asked_sets 3, xxx']);
    expect(post(again[2])).toEqual(['Back Squat', 0]);
  });

  it('a timed one comes back in seconds, with the coach\'s note', () => {
    const timed = routineSessionExercises(JSON.stringify([planned('Plank', 2, { unit: 'seconds', reps: 40, coachNote: 'Ribs down' })]));
    expect(addExercise([], picked('Plank'), timed)).toEqual(timed);
    const back = swapExercise(swapExercise(timed, 0, picked('Side Plank'), timed), 0, picked('Plank'), timed)[0];
    expect(back).toMatchObject({ unit: 'seconds', coachNote: 'Ribs down', planOrder: 2, workoutPlanExerciseId: 'row-2', sets: [{ reps: 40 }, { reps: 40 }, { reps: 40 }] });
  });

  it('out of a superset it stands alone, with the rest the coach wrote for it', () => {
    const pair = routineSessionExercises(JSON.stringify([planned('Row', 1, { supersetGroupId: 'a', restSec: 45 }), planned('Push-up', 2, { supersetGroupId: 'a' })]));
    const [, row] = addExercise(pair.slice(1), picked('Row'), pair);
    expect([row.planOrder, row.superset, row.ownRestSec, row.restSec]).toEqual([1, undefined, undefined, 45]);
  });

  it('swapped away and back: nothing was replaced, before a set and after one', () => {
    const press = picked('Leg Press'), squat = picked('Back Squat');
    const before = swapExercise(swapExercise(opened, 0, press, opened), 0, squat, opened);
    expect(before[0]).not.toHaveProperty('insteadOf');
    expect(lines(before)).toEqual([SQUAT, BENCH, PLANK]);
    const after = swapExercise(swapExercise(did(opened, 0, 1), 0, press, opened), 1, squat, opened);
    expect(lines(did(after, 1, 2)).slice(0, 2)).toEqual(['Back Squat, plan_order 0, asked_sets 3, x', 'Back Squat, plan_order 0, asked_sets 3, xx']);
    expect(post(after[1])).toEqual(['Back Squat', 0]);
  });

  it('swapped back in a superset it keeps its place and its round', () => {
    const pair = routineSessionExercises(JSON.stringify([planned('Row', 1, { supersetGroupId: 'a' }), planned('Push-up', 2, { supersetGroupId: 'a' })]));
    const back = swapExercise(swapExercise(did(pair, 0, 1), 0, picked('Cable Row'), pair), 1, picked('Row'), pair)[1];
    expect([back.planOrder, back.superset, back.sets.map((s) => s.round)]).toEqual([1, pair[1].superset, [1, 2]]);
  });

  it('swapped in after it was taken out: it is its own row, and the other one was not done', () => {
    expect(lines(did(swapExercise(without(opened, 1), 0, picked('Bench Press'), opened), 0, 3)))
      .toEqual(['Bench Press, plan_order 1, asked_sets 3, xxx', PLANK, SQUAT]);
  });

  it('one that is still in the workout is not there twice: the second is the client\'s own, or in place of another', () => {
    expect(lines(addExercise(opened, picked('Bench Press'), opened))[3]).toBe('Bench Press, ---');
    expect(lines(swapExercise(opened, 0, picked('Bench Press'), opened))[0]).toBe('Bench Press, instead_of 0, instead_of_name Back Squat, asked_sets 3, ---');
  });

  it('planned twice: each comes back once', () => {
    const twice = routineSessionExercises(JSON.stringify([planned('Plank', 1), planned('Row', 2), planned('Plank', 3)]));
    const one = addExercise([twice[1]], picked('Plank'), twice);
    expect(addExercise(one, picked('Plank'), twice).map((e) => e.planOrder)).toEqual([2, 1, 3]);
  });

  it('known by its id where the coach gave it a name of their own', () => {
    expect(addExercise([], { ...picked('Coach\'s own squat'), id: 'cat-0' }, opened)).toEqual([opened[0]]);
  });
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
    const quick = addExercise([], picked('Leg Press'), []);
    expect(quick).toStrictEqual([newSessionExercise(picked('Leg Press'))]);
    expect(assignedWork(quick, [])).toStrictEqual(asBefore(quick));
    const own = routineSessionExercises(JSON.stringify([{ ...planned('Back Squat', 0), planOrder: undefined }, { ...planned('Row', 1), planOrder: undefined }]));
    expect(assignedWork(own.slice(1), own)).toStrictEqual(asBefore(own.slice(1)));
    // Nor does an exercise of the client's own routine come back as a coach's would.
    expect(addExercise(own.slice(1), picked('Back Squat'), own)[1]).toStrictEqual(newSessionExercise(picked('Back Squat')));
  });
});

it('one count for every page: sets done, of the sets in the workout and the coach\'s that were taken out', () => {
  expect(countedSets(assignedWork(did(without(opened, 2), 0, 2), opened))).toEqual({ done: 2, sets: 8 });
  expect(countedSets(assignedWork(addExercise(did(opened, 0, 3), picked('Farmer Carry'), opened), opened))).toEqual({ done: 3, sets: 11 });
});
