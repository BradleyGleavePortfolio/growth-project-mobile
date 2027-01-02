/** PLAN-DAY-DRAFT-M: the steps on one day of one client's plan, the marks, the request, and the words for the last button. */
import { clientTakenOutLine, coachTakenOutLine, WAS_FIELDS } from '../../../../utils/workout/changeLine';
import {
  addRow, blocksIn, canAdd, canMove, canRemove, canStepBack, changeRow, isChanged, moveRow, openDraft, removeRow, roundsOf, saveBody,
  setNote, SETS_MAX, stepBack, swapRow, takenOut, wasOf, type DraftRow, type PlanDraft, type RowChange,
} from '../planDraft';
import type { PlanDay, PlanRow, SaveBody, SaveRow } from '../planTypes';
import { getsOnDay, getsOnExercise, sendLabel, wordsFor } from '../planWords';

const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
/** Frozen through and through: a function that writes into what it was given throws. */
const frozen = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) Object.values(Object.freeze(value)).forEach(frozen);
  return value;
};
const dayOf = (exercises: PlanRow[], more: Partial<PlanDay> = {}): PlanDay => frozen({
  id: 'day-1', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open',
  can_change: true, version: 'v1', note: null, kept_earlier: false, exercises, removed: [], ...more,
});
const open = (exercises: PlanRow[], more?: Partial<PlanDay>) => frozen(openDraft(dayOf(exercises, more)));
const key = (d: PlanDraft, i: number) => d.rows[i].key;
const change = (d: PlanDraft, i: number, to: RowChange) => changeRow(d, key(d, i), to);
const swap = (d: PlanDraft, i: number, id: string) => swapRow(d, key(d, i), id);
const remove = (d: PlanDraft, i: number) => removeRow(d, key(d, i));
const wasAt = (d: PlanDraft, i: number) => wasOf(d, d.rows[i]);
const sent = (d: PlanDraft) => saveBody(d)?.exercises;
const ids = (d: PlanDraft) => d.rows.map((r) => r.exercise_external_id).join(' ');
const groups = (d: PlanDraft) => d.rows.map((r) => r.superset_group_id);

const BENCH = row(1, 'bench', { weight_lbs: 185, notes: 'Bar to the lower chest', alternatives: 2 });
const G = { superset_group_id: 'g' };
const MIXED = [row(1, 'squat'), row(2, 'pull', G), row(3, 'push', G), row(4, 'lunge')];

describe('changing one exercise', () => {
  it('is one step however many fields, sends only what differs, and steps back', () => {
    const opened = open([BENCH, row(2, 'lunge')]);
    const to = { sets: 4, reps_or_duration_seconds: 8, unit: 'seconds' as const, rest_seconds: 90, weight_lbs: 190.5 };
    const d = change(opened, 0, { ...to, notes: ' Slow ' });
    expect(saveBody(d)).toEqual({ version: 'v1', exercises: [{ from: 1, ...to, notes: 'Slow' }, { from: 2 }] });
    expect(wasAt(d, 0)).toEqual({ sets: 3, reps_or_duration_seconds: 10, unit: 'reps', rest_seconds: 120, weight_lbs: 185, notes: BENCH.notes });
    expect([wasAt(d, 1), key(d, 0), stepBack(d) === opened]).toEqual([null, key(opened, 0), true]);
    expect([canStepBack(d), canStepBack(opened), stepBack(opened) === opened]).toEqual([true, false, true]);
    expect(sent(change(opened, 0, { unit: 'seconds' }))).toEqual([{ from: 1, unit: 'seconds' }, { from: 2 }]);
  });
  it('holds numbers inside the limits of the server', () => {
    const d = open([BENCH]);
    const now = (f: keyof RowChange, ...numbers: Array<number | null>) => numbers.map((n) => change(d, 0, { [f]: n }).rows[0][f]);
    expect([now('sets', 0, 101, 2.6), now('reps_or_duration_seconds', 0, 5000), now('rest_seconds', -15, 0)]).toEqual([[1, 100, 3], [1, 5000], [0, 0]]);
    expect(now('weight_lbs', -5, 0, 187.5, 22.04, null)).toEqual([0, 0, 187.5, 22, null]);
    for (const n of [NaN, Infinity]) expect(change(d, 0, { sets: n, reps_or_duration_seconds: n, rest_seconds: n, weight_lbs: n })).toBe(d);
  });
  it('takes a note of 500 characters and not one of 501; an empty one means none', () => {
    const d = open([BENCH], { note: 'Take it easy' });
    expect(change(d, 0, { notes: 'a'.repeat(500) }).rows[0].notes).toHaveLength(500);
    expect(change(d, 0, { notes: ` ${'a'.repeat(500)} ` }).rows[0].notes).toHaveLength(500); // counted without the spaces around it
    expect(change(d, 0, { notes: 'a'.repeat(501), sets: 5 }).rows[0]).toMatchObject({ sets: 5, notes: BENCH.notes });
    expect(setNote(d, 'a'.repeat(501))).toBe(d);
    expect([sent(change(d, 0, { notes: '  ' })), saveBody(setNote(d, ' '))]).toEqual([[{ from: 1, notes: null }], { version: 'v1', note: null }]);
  });
  it('gives back the same draft when nothing changes, and set back by hand it is not changed', () => {
    const d = open([BENCH], { note: 'Take it easy' });
    expect(change(d, 0, { sets: 3, weight_lbs: 185, notes: ' Bar to the lower chest ' })).toBe(d);
    expect([changeRow(d, 'nobody', { sets: 9 }) === d, setNote(d, 'Take it easy ') === d]).toEqual([true, true]);
    const there = setNote(change(d, 0, { sets: 5, weight_lbs: 200 }), 'New');
    const back = setNote(change(there, 0, { sets: 3, weight_lbs: 185 }), 'Take it easy');
    expect([[d, there, back].map(isChanged), saveBody(back), canStepBack(back), wasAt(back, 0)]).toEqual([[false, true, false], null, true, null]);
  });
  it('reads a missing rest, unit, weight, superset or note as none, and a rest nobody changed is not sent', () => {
    const { rest_seconds: _r, unit: _u, weight_lbs: _w, superset_group_id: _s, notes: _n, was: _x, ...bare } = row(1, 'squat');
    const d = open([bare as PlanRow]);
    expect(d.rows[0]).toMatchObject({ rest_seconds: null, unit: 'reps', weight_lbs: null, superset_group_id: null, notes: null });
    // None given is trained as 1:00, so 1:00 set by hand is what was there.
    expect([saveBody(d), change(d, 0, { rest_seconds: 60 }) === d]).toEqual([null, true]);
    const longer = change(d, 0, { rest_seconds: 75 });
    expect([sent(longer), wasAt(longer, 0)]).toEqual([[{ from: 1, rest_seconds: 75 }], { rest_seconds: null }]);
    expect(isChanged(change(longer, 0, { rest_seconds: 60 }))).toBe(false);
  });
  it('a number set back to the day as first given has no mark, and is still sent', () => {
    const d = open([row(5, 'squat', { sets: 4, rest_seconds: 90, was: { sets: 3, rest_seconds: null } })]);
    const back = change(d, 0, { sets: 3, rest_seconds: 60 });
    expect([wasAt(d, 0), wasAt(change(d, 0, { sets: 5 }), 0), wasAt(back, 0)]).toEqual([{ sets: 3, rest_seconds: null }, { sets: 3, rest_seconds: null }, null]);
    expect(sent(back)).toEqual([{ from: 5, sets: 3, rest_seconds: null }]);
  });
  it('a note typed back as it was first given has no mark, whatever spaces stood around it, and a blank one was none', () => {
    const d = open([row(5, 'squat', { notes: 'Slow', was: { notes: 'Chest up ' } }), row(6, 'lunge', { notes: 'Slow', was: { notes: ' ' } })]);
    expect([wasAt(d, 0), wasAt(d, 1)]).toEqual([{ notes: 'Chest up ' }, { notes: ' ' }]);
    const back = change(change(d, 0, { notes: 'Chest up' }), 1, { notes: '' });
    expect([wasAt(back, 0), wasAt(back, 1)]).toEqual([null, null]);
    expect(sent(back)).toEqual([{ from: 5, notes: 'Chest up' }, { from: 6, notes: null }]);
  });
});

describe('the weight', () => {
  it('is set, changed and cleared; body weight is not none; one the coach did not change stays as stored and is not sent', () => {
    const d = open([BENCH, row(2, 'dip', { weight_lbs: 0 }), row(3, 'row', { weight_lbs: 22.0462 }), row(4, 'curl')]);
    const now = (i: number, weight_lbs: number | null) => sent(change(d, i, { weight_lbs }))?.[i].weight_lbs;
    expect([now(3, 45), now(0, 187.5), now(0, null), now(1, null), now(3, 0)]).toEqual([45, 187.5, null, null, 0]);
    expect([[1, 0], [2, 22.0462], [3, null]].map(([i, w]) => change(d, i as number, { weight_lbs: w }) === d)).toEqual([true, true, true]);
    expect(sent(change(d, 2, { sets: 5 }))?.[2]).toEqual({ from: 3, sets: 5 });
  });
  it('typed after a swap it is sent, the old number too, and with an added exercise', () => {
    const d = addRow(change(swap(open([BENCH]), 0, 'press'), 0, { weight_lbs: 185 }), 'row');
    expect(sent(change(d, 1, { weight_lbs: 95 }))).toEqual([
      { from: 1, exercise_external_id: 'press', weight_lbs: 185 },
      { exercise_external_id: 'row', sets: 3, reps_or_duration_seconds: 8, unit: 'reps', rest_seconds: 90, weight_lbs: 95 },
    ]);
  });
});

describe('swapping, adding and removing', () => {
  it('a swap keeps sets, reps and rest and drops the weight and the note', () => {
    const opened = open([{ ...BENCH, ...G }, row(2, 'pull', G)]);
    const d = swap(opened, 0, 'press');
    expect(d.rows[0]).toEqual({ ...opened.rows[0], exercise_external_id: 'press', weight_lbs: null, notes: null, alternatives: 0 });
    expect(sent(d)).toEqual([{ from: 1, exercise_external_id: 'press' }, { from: 2 }]);
    expect(wasAt(d, 0)).toEqual({ exercise_external_id: 'bench', weight_lbs: 185, notes: BENCH.notes });
    expect([swap(opened, 0, 'bench') === opened, stepBack(d) === opened]).toEqual([true, true]);
    const timed = swap(open([row(1, 'plank', { sets: 4, reps_or_duration_seconds: 8, unit: 'seconds', rest_seconds: 45 })]), 0, 'press');
    expect(timed.rows[0]).toMatchObject({ exercise_external_id: 'press', sets: 4, reps_or_duration_seconds: 8, unit: 'seconds', rest_seconds: 45 });
  });
  it('swapped, given a note and swapped back, it has its own weight, note and choices again', () => {
    const opened = open([BENCH]);
    const noted = change(swap(opened, 0, 'press'), 0, { notes: 'Feet high' });
    expect(sent(noted)).toEqual([{ from: 1, exercise_external_id: 'press', notes: 'Feet high' }]);
    // The words from before the swap are sent too: the server drops them with the old exercise.
    expect(sent(change(noted, 0, { notes: BENCH.notes }))?.[0].notes).toBe(BENCH.notes);
    expect([swap(noted, 0, 'bench').rows, isChanged(swap(noted, 0, 'bench'))]).toEqual([opened.rows, false]);
  });
  it('an exercise read under an older id, and picked by its id in the list, is the one that was read', () => {
    // Every plan from sign-up holds ids like "back-squat"; the search gives "seed:legs-001", the `key` of that exercise.
    const opened = open([row(1, 'back-squat', { key: 'seed:legs-001', weight_lbs: 0, notes: 'Chest up', alternatives: 2 })]);
    const back = swap(swap(opened, 0, 'press'), 0, 'seed:legs-001');
    expect([swap(opened, 0, 'seed:legs-001') === opened, back.rows, saveBody(back), wasAt(back, 0)]).toEqual([true, opened.rows, null, null]);
    const newer = open([row(1, 'later-than-the-app', { key: 'seed:new-001' })]); // the server's `key` counts, whatever the app's own list knows
    expect(swap(newer, 0, 'seed:new-001')).toBe(newer);
  });
  it('swapped away in an earlier save and back now, it has the weight and the note it was first given; they are sent and the mark goes', () => {
    const d = open([row(9, 'press', { was: { exercise_external_id: 'bench', weight_lbs: 185, notes: ' Bar low ' }, alternatives: 1 })]);
    const back = swap(d, 0, 'bench');
    expect(sent(back)).toEqual([{ from: 9, exercise_external_id: 'bench', weight_lbs: 185, notes: 'Bar low' }]);
    expect([wasAt(back, 0), back.rows[0].alternatives, stepBack(back) === d]).toEqual([null, 0, true]); // its swap choices are not in the read
    expect([change(back, 0, { weight_lbs: 185, notes: 'Bar low ' }) === back, swap(back, 0, 'press').rows]).toEqual([true, d.rows]);
  });
  it('the same after two saves, with its older id, picked by its id in the list', () => {
    const first = dayOf([row(1, 'back-squat', { key: 'seed:legs-001', weight_lbs: 22.0462, notes: 'Chest up', alternatives: 2 })]);
    const day = afterSaves(first, (d) => swap(d, 0, 'press'), (d) => change(swap(d, 0, 'lunge'), 0, { sets: 4, weight_lbs: 40, notes: 'Long steps' }));
    const d = openDraft(day);
    expect(wasAt(d, 0)).toEqual({ exercise_external_id: 'back-squat', sets: 3, weight_lbs: 22.0462, notes: 'Chest up' });
    const back = swap(d, 0, 'seed:legs-001');
    expect(sent(back)).toEqual([{ from: day.exercises[0].order, exercise_external_id: 'back-squat', weight_lbs: 22.0462, notes: 'Chest up' }]);
    expect([wasAt(back, 0), swap(back, 0, 'seed:legs-001') === back, change(back, 0, { weight_lbs: 22.0462 }) === back]).toEqual([{ sets: 3 }, true, true]);
    expect(afterSaves(first, (x) => swap(x, 0, 'press'), (x) => swap(x, 0, 'seed:legs-001')).exercises[0].was).toBeNull();
  });
  it('knows the same exercise twice apart', () => {
    const d = open([row(1, 'squat'), row(2, 'squat')]);
    const swapped = swap(d, 1, 'press');
    expect(sent(swapped)).toEqual([{ from: 1 }, { from: 2, exercise_external_id: 'press' }]);
    expect([wasAt(swapped, 0), wasAt(swapped, 1), sent(remove(d, 0))]).toEqual([null, { exercise_external_id: 'squat' }, [{ from: 2 }]]);
  });
  it('an added exercise comes last and has no "was"; taken away again it leaves no trace', () => {
    const opened = open(MIXED.slice(0, 3));
    const d = addRow(opened, 'curl');
    expect([d.rows[3].added, wasAt(d, 3), groups(d), stepBack(d) === opened]).toEqual([true, null, [null, 'g', 'g', null], true]);
    expect(sent(d)?.[3]).toEqual({ exercise_external_id: 'curl', sets: 3, reps_or_duration_seconds: 8, unit: 'reps', rest_seconds: 90 });
    const gone = remove(d, 3);
    expect([takenOut(gone), saveBody(gone), key(addRow(gone, 'curl'), 3) === key(d, 3)]).toEqual([[], null, false]);
  });
  it('an added exercise starts as in the builder: a rest of 1:30, a hold 3 times 30 seconds, steady cardio once 20 minutes', () => {
    const added = (id: string) => sent(addRow(open([BENCH]), id))?.[1];
    expect(added('seed:core-001')).toMatchObject({ sets: 3, reps_or_duration_seconds: 30, unit: 'seconds', rest_seconds: 90 }); // Plank
    expect(added('seed:cardio-018')).toMatchObject({ sets: 1, reps_or_duration_seconds: 1200, unit: 'seconds', rest_seconds: 90 }); // Incline Treadmill Walk
  });
  it('never removes the last one, and never goes past 200', () => {
    const [one, many] = [open([row(1, 'squat')]), open(Array.from({ length: 199 }, (_, i) => row(i + 1, `e${i}`)))];
    const full = addRow(many, 'last');
    expect([canRemove(one), remove(one, 0) === one, canRemove(many)]).toEqual([false, true, true]);
    expect([canAdd(many), full.rows.length, canAdd(full), addRow(full, 'more') === full]).toEqual([true, 200, false, true]);
  });
  it('counts what was taken out by the exercise of the day as first given, never an added one', () => {
    const rows = [row(5, 'press', { was: { exercise_external_id: 'bench' } }), row(6, 'curl', { added: true }), row(7, 'squat'), row(8, 'row')];
    const d = open(rows, { removed: ['lunge'] });
    const less = remove(remove(remove(d, 0), 0), 0);
    expect([takenOut(d), takenOut(less), stepBack(stepBack(stepBack(less))) === d]).toEqual([['lunge'], ['lunge', 'bench', 'squat'], true]);
  });
  it('sends only the note when only the note changed, so that the exercises keep their numbers', () => {
    const d = setNote(open(MIXED), ' Slow today ');
    expect([saveBody(d), wasAt(d, 0), canStepBack(d)]).toEqual([{ version: 'v1', note: 'Slow today' }, null, true]);
  });
});

describe('the line for what was taken out, while the list still holds the exercise', () => {
  const names: Record<string, string> = { squat: 'Back squat', lunge: 'Walking lunge' };
  const lines = (d: PlanDraft) => {
    const standing = d.rows.map((r) => r.exercise_external_id);
    return [coachTakenOutLine(takenOut(d), (id) => names[id], standing), clientTakenOutLine(takenOut(d), 'Sam', (id) => names[id], standing)];
  };
  it('one of two rows of Back squat taken out is not "took out Back squat"; both are', () => {
    const one = remove(open([row(1, 'squat', { sets: 1 }), row(2, 'squat'), row(3, 'press')]), 0);
    expect([takenOut(one), lines(one)]).toEqual([['squat'], [null, null]]);
    expect(lines(remove(one, 0))).toEqual(['Taken out: Back squat', 'Sam took out Back squat.']);
  });
  it('taken out and added again, in one draft and over two saves, it is only added', () => {
    const first = dayOf([row(1, 'squat'), row(2, 'lunge')]);
    const out = remove(openDraft(first), 1);
    const again = addRow(out, 'lunge');
    expect([lines(out), takenOut(again), lines(again)]).toEqual([['Taken out: Walking lunge', 'Sam took out Walking lunge.'], ['lunge'], [null, null]]);
    const later = openDraft(afterSaves(first, (d) => remove(d, 1)));
    expect([lines(later)[1], lines(addRow(later, 'lunge'))]).toEqual(['Sam took out Walking lunge.', [null, null]]);
    const sentAgain = openDraft(afterSaves(first, (d) => remove(d, 1), (d) => addRow(d, 'lunge')));
    expect([sentAgain.rows[1].added, takenOut(sentAgain), lines(sentAgain)]).toEqual([true, ['lunge'], [null, null]]);
  });
});

describe('supersets', () => {
  it('Rounds go to every exercise of the superset, and the number shown is the highest', () => {
    const d = open([row(1, 'a', G), row(2, 'b', { ...G, sets: 4 }), row(3, 'c', G), row(4, 'd')]);
    const more = change(d, 2, { sets: 5, reps_or_duration_seconds: 12 });
    expect(sent(more)).toEqual([{ from: 1, sets: 5 }, { from: 2, sets: 5 }, { from: 3, sets: 5, reps_or_duration_seconds: 12 }, { from: 4 }]);
    expect([roundsOf(d, key(d, 0)), roundsOf(d, key(d, 3)), stepBack(more) === d]).toEqual([4, null, true]);
  });
  it('an exercise left alone becomes a normal one', () => {
    const less = remove(open(MIXED), 1);
    expect([groups(less), roundsOf(less, key(less, 1)), change(less, 1, { sets: 6 }).rows.map((r) => r.sets)]).toEqual([[null, null, null], null, [3, 6, 3]]);
    expect(groups(open([row(1, 'a', G), row(2, 'x'), row(3, 'b', G)]))).toEqual([null, null, null]);
    expect(groups(open([row(1, 'a', { superset_group_id: '' }), row(2, 'b', { superset_group_id: '' })]))).toEqual([null, null]); // an empty id is none
  });
  it('gives the page its blocks to letter, whole rows of the draft, and the highest number of sets', () => {
    const d = change(open(MIXED), 0, { sets: SETS_MAX + 1 });
    expect(blocksIn(d.rows)).toEqual([[d.rows[0]], [d.rows[1], d.rows[2]], [d.rows[3]]]);
    expect([SETS_MAX, d.rows[0].sets]).toEqual([100, 100]);
  });
  it('a superset is never pulled apart: up and down go past all of it, and inside a row moves among its own first', () => {
    const d = open(MIXED);
    const move = (from: PlanDraft, i: number, way: 'up' | 'down') => moveRow(from, key(d, i), way);
    expect([ids(move(d, 0, 'down')), ids(move(d, 3, 'up'))]).toEqual(['pull push squat lunge', 'squat lunge pull push']);
    expect([ids(move(d, 2, 'up')), ids(move(move(d, 2, 'up'), 2, 'up'))]).toEqual(['squat push pull lunge', 'push pull squat lunge']);
    expect([ids(move(d, 2, 'down')), sent(move(d, 2, 'down'))]).toEqual(['squat lunge pull push', [1, 4, 2, 3].map((from) => ({ from }))]);
    expect([stepBack(move(d, 2, 'down')) === d, isChanged(move(move(d, 0, 'down'), 0, 'up'))]).toEqual([true, false]);
    const two = open([...MIXED.slice(1, 3), row(5, 'x', { superset_group_id: 'h' }), row(6, 'y', { superset_group_id: 'h' })]);
    const past = moveRow(two, key(two, 1), 'down');
    expect([ids(past), groups(past)]).toEqual(['x y pull push', ['h', 'h', 'g', 'g']]);
  });
  it('stops at the first and the last place', () => {
    const d = open(MIXED);
    expect(d.rows.map((r) => [canMove(d, r.key, 'up'), canMove(d, r.key, 'down')])).toEqual([[false, true], [true, true], [true, true], [true, false]]);
    expect([moveRow(d, key(d, 0), 'up') === d, moveRow(d, 'nobody', 'up') === d]).toEqual([true, true]);
  });
});

/** The server's half (PLAN-DAYS-SAVE-BE part 1, a to e): the request put on the day that was read. */
type Kept = Pick<DraftRow, (typeof WAS_FIELDS)[number] | 'superset_group_id' | 'alternatives'> & { from?: number };
const NONE = { unit: 'reps' as const, weight_lbs: null, rest_seconds: null, notes: null, superset_group_id: null, alternatives: 0 };
function saved(day: PlanDay, body: SaveBody | null) {
  const rows = (body?.exercises ?? day.exercises.map((r): SaveRow => ({ from: r.order }))).map((s) => {
    const own = s.exercise_external_id === undefined ? {} : { weight_lbs: null, notes: null, alternatives: 0 };
    return { ...NONE, ...day.exercises.find((r) => r.order === s.from), ...own, ...s } as Kept;
  });
  const id = (i: number) => rows[i]?.superset_group_id;
  const alone = rows.map((_, i) => id(i) !== id(i - 1) && id(i) !== id(i + 1));
  return { rows: rows.map((r, i) => (alone[i] ? { ...r, superset_group_id: null } : r)), note: body?.note === undefined ? day.note : body.note };
}

/** Older ids, as the programs from sign-up hold them, and the ids of the same exercises in the app's list. */
const LISTED: Record<string, string> = {
  'back-squat': 'seed:legs-001', 'bench-press': 'seed:push-001', 'leg-press': 'seed:legs-004', 'walking-lunge': 'seed:legs-005', plank: 'seed:core-001',
};
const listed = (id: string) => LISTED[id] ?? id;
/** A read, and which exercise of the day as first given each of its numbers comes from. */
interface Read { day: PlanDay; origins: Map<unknown, PlanRow> }
const asGiven = (first: PlanDay): Read => ({ day: first, origins: new Map(first.exercises.map((r) => [r.order, r])) });
/** For a comparison: a note without the spaces around it, a blank one as none. */
const plain = (value: unknown) => (typeof value === 'string' ? value.trim() || null : value);
/** The next read, as the server makes it: new numbers, and `was`, `added` and `removed` against the day as first given. */
function readAgain({ day, origins }: Read, first: PlanDay, body: SaveBody | null): Read {
  const { rows, note } = saved(day, body);
  const next = new Map<unknown, PlanRow>();
  const exercises = rows.map(({ from, ...kept }, i) => {
    const r = { ...kept, key: listed(kept.exercise_external_id) };
    const order = 100 + day.exercises[0].order + i;
    const origin = origins.get(from);
    if (!origin) return row(order, '', { ...r, order, added: true });
    next.set(order, origin);
    const was = WAS_FIELDS.filter((f) => plain(r[f]) !== plain({ ...NONE, ...origin }[f])).map((f) => [f, { ...NONE, ...origin }[f]]);
    return row(order, '', { ...r, order, was: was.length ? Object.fromEntries(was) : null });
  });
  const removed = first.exercises.filter((r) => ![...next.values()].includes(r)).map((r) => r.exercise_external_id);
  return { day: dayOf(exercises, { note, removed }), origins: next };
}
/** The day as it is read after each of these drafts was sent. */
const afterSaves = (first: PlanDay, ...drafts: Array<(d: PlanDraft) => PlanDraft>) =>
  drafts.reduce((now, make) => readAgain(now, first, saveBody(make(openDraft(now.day)))), asGiven(first)).day;

describe('long random rows of steps, with a fixed seed', () => {
  let seed = 20261222;
  const dice = (n: number) => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const pick = <T,>(...from: T[]): T => from[dice(from.length)];
  const exercise = () => pick(...Object.values(LISTED));
  const numbers = () => ({
    sets: 1 + dice(5), reps_or_duration_seconds: 5 + dice(9), unit: pick<'reps' | 'seconds'>('reps', 'seconds'),
    rest_seconds: pick(null, 0, 60, 90), weight_lbs: pick(null, 0, 45, 22.0462), notes: pick(null, ' ', 'REPS. Slow', ' as typed '),
  });
  /** `whole`: every superset stands together; else one can come pulled apart, as the builder can leave it. */
  const randomDay = (whole: boolean) => {
    const sizes = Array.from({ length: 1 + dice(5) }, () => pick(1, 1, 2, 3));
    const inGroups = sizes.flatMap((size, b) => Array.from({ length: size }, () => (size === 1 ? null : `g${whole ? b : dice(2)}`)));
    return dayOf(inGroups.map((superset_group_id, i) => {
      const id = pick(exercise(), ...Object.keys(LISTED));
      const r = row(i + 1, id, { ...numbers(), key: listed(id), superset_group_id, alternatives: dice(3) });
      return Object.fromEntries(Object.entries(r).filter(([f, v]) => v !== null || f === 'was' || dice(2))) as unknown as PlanRow; // null or missing
    }), { note: pick(null, 'Take it easy') });
  };
  const randomStep = (d: PlanDraft): PlanDraft => {
    const k = key(d, dice(d.rows.length));
    const field = pick('sets', 'reps_or_duration_seconds', 'unit', 'rest_seconds', 'weight_lbs', 'notes');
    return pick(
      () => addRow(d, exercise()), () => removeRow(d, k), () => removeRow(d, k), () => swapRow(d, k, exercise()), () => stepBack(d),
      () => moveRow(d, k, 'up'), () => moveRow(d, k, 'down'), () => setNote(d, pick('', 'Take it easy', ' New ')),
      () => changeRow(d, k, { [field]: numbers()[field as 'sets'] }), () => changeRow(d, k, numbers()),
    )();
  };
  it.each([['whole supersets', true], ['supersets that came pulled apart', false]])('request, marks and draft agree: %s', (_, whole) => {
    let steps = 0;
    for (let run = 0; run < 60; run++) {
      const first = randomDay(whole);
      let now = asGiven(first);
      for (let save = 0; save < 3; save++) {
        const day = now.day;
        const opened = frozen(openDraft(day));
        expect([saveBody(opened), opened.rows.map((r) => wasOf(opened, r))]).toEqual([null, day.exercises.map((r) => r.was)]);
        let d = opened;
        for (let i = 0; i < 25; i++) {
          const before = d;
          d = frozen(randomStep(before));
          if (d !== before) steps += 1;
          expect(d === before || d === before.before || stepBack(d) === before).toBe(true);
          expect(new Set(d.rows.map((r) => r.key)).size).toBe(d.rows.length || 'never an empty day');
          // Never swapped for itself: the list's own id of the exercise that was read stands only where it was read so;
          // and the one first given always comes back under the id it was given with.
          for (const r of d.rows) {
            const read = day.exercises.find((x) => x.order === r.from);
            if (r.exercise_external_id === read?.key) expect(read.exercise_external_id).toBe(read.key);
            const origin = now.origins.get(r.from);
            if (r.exercise_external_id === origin?.key) expect(origin.exercise_external_id).toBe(origin.key);
          }
          // The request, put on the day that was read, is exactly what the draft shows.
          const there = saved(day, saveBody(d));
          const fields = [...WAS_FIELDS, 'superset_group_id', 'alternatives'] as const;
          expect([there.rows.map((r) => fields.map((f) => r[f])), there.note]).toEqual([d.rows.map((r) => fields.map((f) => r[f])), d.note]);
          const from = (sent(d) ?? []).flatMap((r) => r.from ?? []);
          expect([new Set(from).size, isChanged(d)]).toEqual([from.length, saveBody(d) !== null]);
          for (const id of whole ? new Set(day.exercises.flatMap((r) => r.superset_group_id ?? [])) : []) {
            const own = d.rows.flatMap((r, n) => (day.exercises.find((x) => x.order === r.from)?.superset_group_id === id ? n : []));
            expect(own).toEqual(own.map((_n, n) => own[0] + n)); // side by side, with nobody in between
          }
        }
        now = readAgain(now, first, saveBody(d));
        // The same marks. In a note the spaces around it do not count: after two saves the draft no longer knows them.
        const mark = (was: PlanRow['was']) => was && Object.entries(was).map(([f, v]) => [f, plain(v)]);
        expect(d.rows.map((r) => [mark(wasOf(d, r)), r.added])).toEqual(now.day.exercises.map((r) => [mark(r.was), r.added]));
        expect([...takenOut(d)].sort()).toEqual([...now.day.removed].sort());
        while (canStepBack(d)) d = stepBack(d);
        expect(d).toBe(opened);
      }
    }
    expect(steps).toBeGreaterThan(2500);
  }, 30_000);
});

it('the last button says Send, and one constant turns it back to Done', () => {
  const all = (w: ReturnType<typeof wordsFor>, first: string | null) => [w.sendLabel(first), w.getsOnDay(first), w.getsOnExercise(first)];
  const now = { sendLabel, getsOnDay, getsOnExercise };
  expect(all(now, 'Jordan')).toEqual(['Send to Jordan', 'Jordan gets this when you tap Send.', 'Jordan gets this when you send the day.']);
  expect(all(now, null)).toEqual(['Send to your client', 'Your client gets this when you tap Send.', 'Your client gets this when you send the day.']);
  expect(all(wordsFor('done'), 'Jordan')).toEqual(['Done', 'Jordan gets this when you tap Done.', 'Jordan gets this when you tap Done on the day.']);
});
