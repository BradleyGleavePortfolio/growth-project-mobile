/** LINE-FRAME-M: what the "Line by line" pages read out of a workout: the bar, "Set 2 of 3", the numbers and the set in front. */
import { asksWeight, barParts, lastDone, nextAt, numbersOf, pairAt, roundsDone, setLabel } from '../lineModel';
import { numbersLine, numbersSpoken } from '../lineWords';
import { swapExercise } from '../../sessionQuality';
import type { Exercise, SessionExercise, SessionSet } from '../../types';

let order = 0;
beforeEach(() => { order = 0; });
const done = (weight = 35, reps = 10): SessionSet => ({ weight, reps, completed: true, doneOrder: (order += 1) });
const open = (weight = 35, reps = 10): SessionSet => ({ weight, reps, completed: false });
const row = (exerciseName: string, sets: SessionSet[], more: Partial<SessionExercise> = {}): SessionExercise => ({ exerciseId: exerciseName, exerciseName, sets, restSec: 60, ...more });

describe('the progress bar', () => {
  it('has one part for each exercise, filled by its sets done', () => {
    expect(barParts([row('Wall Slide', [done(), done()]), row('Goblet Squat', [done(), open(), open()]), row('Plank', [open()]), row('Curl', [])])).toEqual([1, 1 / 3, 0, 0]);
  });

  it('fills both parts of a superset together, a third for each round', () => {
    const pair = (a: SessionSet[], b: SessionSet[]) => [row('Dumbbell Row', a, { superset: 1 }), row('Push-up', b, { superset: 1 })];
    expect(barParts(pair([done(), open(), open()], [open(), open(), open()]))).toEqual([0, 0]); // the round is not over
    expect(barParts(pair([done(), open(), open()], [done(), open(), open()]))).toEqual([1 / 3, 1 / 3]);
    expect(barParts(pair([done(), done(), open()], [done(), done(), open()]))).toEqual([2 / 3, 2 / 3]);
    expect(barParts(pair([done(), done(), done()], [done(), done(), done()]))).toEqual([1, 1]);
  });

  it('counts the rounds of an uneven superset by its longer side', () => {
    const parts = barParts([row('Row', [done(), done(), done()], { superset: 1 }), row('Push-up', [done(), done(), done(), open()], { superset: 1 })]);
    expect(parts).toEqual([3 / 4, 3 / 4]);
  });

  it('gives an exercise that was swapped away in a superset no part of its own', () => {
    const before = [row('Row', [done(), open(), open()], { superset: 1 }), row('Push-up', [done(), open(), open()], { superset: 1 })];
    const after = swapExercise(before, 1, { id: 'dip', name: 'Bench Dip', muscle: 'triceps' } as Exercise);
    expect(after).toHaveLength(3);
    expect(barParts(after)).toEqual([1 / 3, 1 / 3]);
  });
});

// LINE-MENU-M: an exercise the client leaves out.
describe('a skipped exercise', () => {
  const skipped = { skipped: true as const };
  const pair = (one: Partial<SessionExercise>, two: Partial<SessionExercise> = {}) => [
    row('Row', [done(), open(), open()], { superset: 1, ...one }), row('Push-up', [done(), done(), open()], { superset: 1, ...two }),
  ];

  it('has a full part while the workout goes on, and what was done of it on the last page', () => {
    const day = [row('Wall Slide', [done()]), row('Goblet Squat', [done(), open(), open()], skipped), row('Curl', [open()], skipped)];
    expect([barParts(day), barParts(day, true)]).toEqual([[1, 1, 1], [1, 1 / 3, 0]]);
  });

  it('in a superset the rounds of the others fill both parts; on the last page each says its own', () => {
    expect([barParts(pair(skipped)), roundsDone(pair(skipped), [0, 1])]).toEqual([[2 / 3, 2 / 3], { done: 2, of: 3 }]);
    expect(barParts(pair(skipped), true)).toEqual([1 / 3, 2 / 3]);
    expect([barParts(pair(skipped, skipped)), barParts(pair(skipped, skipped), true)]).toEqual([[1, 1], [1 / 3, 2 / 3]]);
  });

  it('is not the next set, and the one beside it goes on alone', () => {
    const day = [...pair(skipped), row('Curl', [open()])];
    expect(nextAt(day, null)).toEqual({ exercise: 1, set: 2 });
    expect([pairAt(day, { exercise: 1, set: 2 }), setLabel(day, { exercise: 1, set: 2 })]).toEqual([[1], 'Set 3 of 3']);
    // Its rounds do not count among three either.
    const three = [row('Dip', Array.from({ length: 5 }, () => open()), { superset: 1, ...skipped }), row('Row', [open()], { superset: 1 }), row('Push-up', [open(), open()], { superset: 1 })];
    expect([pairAt(three, { exercise: 1, set: 0 }), setLabel(three, { exercise: 1, set: 0 })]).toEqual([[1, 2], 'Round 1 of 2']);
  });
});

describe('which set this is', () => {
  it('"Set 2 of 3", and "Round 2 of 3" in a superset', () => {
    expect(setLabel([row('Goblet Squat', [done(), open(), open()])], { exercise: 0, set: 1 })).toBe('Set 2 of 3');
    const pair = [row('Row', [done(), open(), open()], { superset: 1 }), row('Push-up', [done(), open(), open()], { superset: 1 })];
    expect(setLabel(pair, { exercise: 1, set: 1 })).toBe('Round 2 of 3');
  });

  it('keeps the number of the round after a swap in it', () => {
    const before = [row('Row', [done(), open(), open()], { superset: 1 }), row('Push-up', [done(), open(), open()], { superset: 1 })];
    const after = swapExercise(before, 1, { id: 'dip', name: 'Bench Dip', muscle: 'triceps' } as Exercise);
    expect(after[2].exerciseName).toBe('Bench Dip');
    expect(setLabel(after, { exercise: 2, set: 0 })).toBe('Round 2 of 3');
    // The same rounds on an exercise that stands alone.
    expect(setLabel([row('Bench Dip', [{ ...open(), round: 1 }, { ...open(), round: 2 }])], { exercise: 0, set: 0 })).toBe('Set 2 of 3');
    expect(pairAt(after, { exercise: 2, set: 0 })).toEqual([0, 2]);
  });

  it('never says "Round 4 of 3": a round done with the exercise before the swap still counts', () => {
    // Three and four rounds; the fourth of the longer one is done first, then that exercise is swapped.
    const before = [row('Row', [open(), open(), open()], { superset: 1 }), row('Push-up', [open(), open(), open(), done()], { superset: 1 })];
    const after = swapExercise(before, 1, { id: 'dip', name: 'Bench Dip', muscle: 'triceps' } as Exercise);
    expect([after[1].exerciseName, after[1].swappedAway]).toEqual(['Push-up', true]);
    const labels = after.flatMap(({ sets }, exercise) => sets.map((_, set) => setLabel(after, { exercise, set })));
    expect(labels).toContain('Round 4 of 4');
    expect(new Set(labels.map((label) => label.split(' of ')[1]))).toEqual(new Set(['4']));
  });
});

describe('the numbers of a set', () => {
  const last: SessionSet = { weight: 30, reps: 8, completed: false };
  it('a blank shows last time\'s until the set is done; a done set shows what it holds', () => {
    expect(numbersOf({ weight: 0, reps: 0, completed: false }, last)).toEqual({ weight: 30, reps: 8, quiet: true, bw: false, timed: false });
    expect(numbersOf({ weight: 0, reps: 0, completed: true }, last)).toMatchObject({ weight: 0, reps: 0 });
    expect(numbersOf(open(35, 10), last)).toMatchObject({ weight: 35, reps: 10, quiet: false });
  });

  it('a coach\'s 0 stays 0', () => {
    expect(numbersOf({ weight: 0, reps: 10, completed: false, prescribedZero: true }, last)).toMatchObject({ weight: 0, quiet: false });
  });

  it('body weight has no pounds, until a load is added', () => {
    expect(numbersOf(open(0, 10), undefined, true)).toMatchObject({ bw: true });
    expect(numbersLine(numbersOf(open(0, 10), undefined, true))).toBe('10\u00a0times');
    expect(numbersLine(numbersOf(open(20, 10), undefined, true))).toBe('20\u00a0lb, 10\u00a0times');
  });

  it('seconds read "40 sec"', () => {
    expect(numbersLine(numbersOf(open(0, 40), undefined, false, true))).toBe('40\u00a0sec');
    expect(numbersLine(numbersOf(open(25, 40), undefined, false, true))).toBe('25\u00a0lb, 40\u00a0sec');
  });

  it('one is "1 time", and a screen reader hears one sentence', () => {
    expect(numbersLine(numbersOf(open(5, 1), undefined))).toBe('5\u00a0lb, 1\u00a0time');
    expect(numbersSpoken(numbersOf(open(35, 10), undefined))).toBe('35 pounds, 10 times');
    expect(numbersSpoken(numbersOf(open(1, 1), undefined))).toBe('1 pound, 1 time');
    expect(numbersSpoken(numbersOf(open(0, 40), undefined, true, true))).toBe('40 seconds');
    expect(numbersSpoken(numbersOf(open(0, 1), undefined, true, true))).toBe('1 second');
  });

  it('asks for a weight only where nobody knows it', () => {
    const blank: SessionSet = { weight: 0, reps: 10, completed: false };
    expect(asksWeight(blank, undefined, true)).toBe(true);
    expect(asksWeight(blank, last, true)).toBe(false);
    expect(asksWeight(blank, undefined, false)).toBe(false);
    expect(asksWeight(blank, undefined, true, true)).toBe(false);
    expect(asksWeight({ ...blank, prescribedZero: true }, undefined, true)).toBe(false);
    expect(asksWeight({ ...blank, weight: 20 }, undefined, true)).toBe(false);
    expect(asksWeight({ ...blank, completed: true }, undefined, true)).toBe(false);
  });
});

describe('the set in front', () => {
  it('is the next to do, and after the fifth exercise the sixth, then back to the first', () => {
    const list = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => row(name, [open()]));
    expect(nextAt(list)).toEqual({ exercise: 0, set: 0 });
    list[4] = row('E', [done()]);
    expect(nextAt(list)).toEqual({ exercise: 5, set: 0 });
    list[5] = row('F', [done()]);
    expect(nextAt(list)).toEqual({ exercise: 0, set: 0 });
  });

  it('is what the client picked, while it is there', () => {
    const list = [row('A', [done(), open()]), row('B', [open()])];
    expect(nextAt(list, { exercise: 1, set: 0 })).toEqual({ exercise: 1, set: 0 });
    expect(nextAt(list, { exercise: 0, set: 0 })).toEqual({ exercise: 0, set: 0 }); // a done one, to change it
    expect(nextAt(list, { exercise: 3, set: 0 })).toEqual({ exercise: 0, set: 1 });
  });

  it('is the set done last when all are done, and nothing in an empty workout', () => {
    const list = [row('A', [done()]), row('B', [done(), done()])];
    list[0].sets[0].doneOrder = 9;
    expect(lastDone(list)).toEqual({ exercise: 0, set: 0 });
    expect(nextAt(list)).toEqual({ exercise: 0, set: 0 });
    expect(nextAt([])).toBeNull();
    expect(lastDone([row('A', [open()])])).toBeNull();
  });

  it('goes round a superset by its rounds', () => {
    const list = [row('Row', [done(), open()], { superset: 1 }), row('Push-up', [open(), open()], { superset: 1 })];
    expect(nextAt(list)).toEqual({ exercise: 1, set: 0 });
    list[1] = row('Push-up', [done(), open()], { superset: 1 });
    expect(nextAt(list)).toEqual({ exercise: 0, set: 1 });
  });
});
