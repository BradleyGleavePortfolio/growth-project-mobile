/** ASK-ROMAN-BESIDE-M: where Roman's changes stand, what a row then reads, and which changes go out. The rules are the server's own. */
import type { AiBuilderChange } from '../../../../api/aiBuilderApi';
import { own } from '../../../../testSupport/romanBeside';
import { comingWords, doneWords, fullWords, outWords } from '../aiBuilderCopy';
import { countIn, placeChanges, refsAfter, rowWith, savedRefs, sentOf, wasWords } from '../romanDraft';

type Row = NonNullable<AiBuilderChange['after']>;
const row = (id: string, order: number, more: Partial<Row> = {}): Row => ({ exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 10, rest_seconds: 60, weight_lbs: null, superset_group_id: null, notes: null, ...more });
const change = (change_id: string, kind: AiBuilderChange['kind'], more: Partial<AiBuilderChange>): AiBuilderChange => ({ change_id, kind, op: {}, before: null, after: null, exercise: null, reason: `Why ${change_id}.`, warnings: [], ...more });
const add = (id: string, ref: string, order: number) => change(id, 'added', { op: { client_ref: ref }, after: row(`ex-${ref}`, order, { client_ref: ref }), exercise: { id: `ex-${ref}`, name: `New ${ref}`, thumbnail_url: null } });
const edit = (id: string, ref: string | undefined, before: Row, after: Partial<Row>) => change(id, 'changed', { op: { client_ref: ref }, before, after: { ...before, ...after } });
const remove = (id: string, before: Row) => change(id, 'removed', { before });
const order = (id: string, refs: string[]) => change(id, 'moved', { op: { ordered_client_refs: refs } });
const all = () => true;
const rows = [own('a', 'squat'), own('b', 'bench'), own('c', 'row')];
const at = (changes: AiBuilderChange[]) => placeChanges(rows, changes).lines.map((l) => [l.key, l.changes.map((c) => c.change_id)]);

describe('where a change stands', () => {
  it('a change stands in the row it names, a removal in its place, an addition at the end', () => {
    expect(at([edit('c0', 'legacy-1', row('bench', 1), { sets: 4 }), remove('c1', row('row', 2)), add('c2', 'n0', 2)])).toEqual([['a', []], ['b', ['c0']], ['c', ['c1']], ['c2', ['c2']]]);
  });
  it('`order` counts after the changes before it: once the first row is out, place 0 is the second', () => {
    expect(at([remove('c0', row('squat', 0)), edit('c1', 'legacy-1', row('bench', 0), { sets: 4 }), edit('c2', 'legacy-2', row('row', 1), { sets: 5 })])).toEqual([['a', ['c0']], ['b', ['c1']], ['c', ['c2']]]);
  });
  it('two changes of one row stand in it, also after its exercise was swapped, and one on a row that Roman adds stands in that one', () => {
    expect(at([edit('c0', undefined, row('bench', 1), { exercise_external_id: 'push-up' }), edit('c1', undefined, row('push-up', 1), { sets: 4 }), add('c2', 'n0', 3), edit('c3', 'n0', row('ex-n0', 3), { sets: 2 })]))
      .toEqual([['a', []], ['b', ['c0', 'c1']], ['c', []], ['c2', ['c2', 'c3']]]);
  });
  it('one that cannot be placed stands under the rows, on the row as the server had it, and is never left out', () => {
    const lost = edit('c0', 'x9', row('deadlift', 1), { sets: 4 }); // place 1 holds the bench: another phone has moved the workout on
    const draft = placeChanges(rows, [lost]);
    expect(draft.lines.every((l) => l.changes.length === 0)).toBe(true);
    expect(draft.under.map((l) => [l.key, l.own?.exercise_external_id, l.changes[0].change_id])).toEqual([['c0', 'deadlift', 'c0']]);
  });
  it('a name, minutes and a new order stand over the rows; the order is told in exercises, or not at all when one is not known', () => {
    const draft = placeChanges(rows, [change('c0', 'meta', { op: { name: 'Legs' } }), order('c1', ['legacy-2', 'legacy-0', 'legacy-1'])]);
    expect(draft.over.map((c) => c.change_id)).toEqual(['c0', 'c1']);
    expect(draft.orders.c1).toEqual({ was: ['squat', 'bench', 'row'], now: ['row', 'squat', 'bench'] });
    expect(placeChanges(rows, [order('c0', ['z1', 'legacy-0', 'legacy-1'])]).orders.c0).toBeNull();
  });
  it('"was" is the workout as the coach has it: what Roman adds, swaps or takes out in the same draft is not in it', () => {
    const changes = [edit('c0', 'legacy-0', row('squat', 0), { exercise_external_id: 'goblet' }), remove('c1', { ...row('bench', 1), client_ref: 'legacy-1' }), add('c2', 'n0', 2), order('c3', ['n0', 'legacy-2', 'legacy-0'])];
    expect(placeChanges(rows, changes).orders.c3).toEqual({ was: ['squat', 'bench', 'row'], now: ['ex-n0', 'row', 'goblet'] });
  });
  it('after an Apply the rows keep the names of that draft: a new order is told by them, and by none that the phone does not know', () => {
    const first = [remove('c0', { ...row('squat', 0), client_ref: 'legacy-0' }), add('c1', 'ai-1', 2), order('c2', ['ai-1', 'legacy-2', 'legacy-1'])];
    const refs = refsAfter(savedRefs(3), first);
    expect([refs, refsAfter(savedRefs(3), first.slice(0, 2))]).toEqual([['ai-1', 'legacy-2', 'legacy-1'], ['legacy-1', 'legacy-2', 'ai-1']]);
    const page = [own('x', 'ex-ai-1'), own('c', 'row'), own('b', 'bench')];
    const next = [order('c0', ['legacy-1', 'ai-1', 'legacy-2'])];
    expect([placeChanges(page, next, refs).orders.c0, placeChanges(page, next, null).orders.c0]).toEqual([{ was: ['ex-ai-1', 'row', 'bench'], now: ['bench', 'ex-ai-1', 'row'] }, null]);
  });
});

describe('which changes go out', () => {
  const [meta, first, second] = [change('c0', 'meta', { op: { name: 'Legs' } }), add('c1', 'n0', 3), edit('c2', 'n0', row('ex-n0', 3), { sets: 4 })];
  it('all of them, in the order they came', () => expect(sentOf([meta, first, second, order('c3', ['n0'])], all)).toEqual(['c0', 'c1', 'c2', 'c3']));
  it('with one out the new order is neither counted nor sent, as the server leaves it out; with all in it is back', () => {
    const list = [first, remove('c4', row('squat', 0)), order('c3', ['n0'])];
    expect([sentOf(list, (id) => id !== 'c4'), sentOf(list, all)]).toEqual([['c1'], ['c1', 'c4', 'c3']]);
  });
  it('a change on a row that Roman adds goes out with that row', () => expect(sentOf([meta, first, second], (id) => id !== 'c1')).toEqual(['c0']));
  it('and the row stays without the change', () => expect(sentOf([meta, first, second], (id) => id !== 'c2')).toEqual(['c0', 'c1']));
});

describe('what a row reads', () => {
  const [line] = placeChanges([own('a', 'squat', { weight_lbs: 185, notes: 'Slow down.' })], [
    edit('c0', undefined, row('squat', 0, { weight_lbs: 185, notes: 'Slow down.' }), { sets: 4, reps_or_duration_seconds: 5 }),
    edit('c1', undefined, row('squat', 0, { sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185, notes: 'Slow down.' }), { notes: 'Knees out.' }),
  ]).lines;
  const read = (isIn: (id: string) => boolean) => { const r = rowWith(line, isIn); return [r.sets, r.reps_or_duration_seconds, r.weight_lbs, r.notes]; };
  it('the changes that are in lie on the coach\'s own row, each by itself', () => {
    expect([read(all), read((id) => id === 'c1'), read(() => false)]).toEqual([[4, 5, 185, 'Knees out.'], [3, 10, 185, 'Knees out.'], [3, 10, 185, 'Slow down.']]);
  });
  it('and say what was', () => {
    const name = (id: string) => ({ squat: 'Back Squat' })[id];
    const swap = edit('c0', undefined, row('squat', 0, { sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185, rest_seconds: 150 }), { exercise_external_id: 'goblet', sets: 3, reps_or_duration_seconds: 10, weight_lbs: 60, rest_seconds: 90 });
    expect(wasWords(swap, name).shown).toBe('was Back Squat \u00b7 4 \u00d7 5 \u00b7 185 lb \u00b7 rest 2:30');
    expect(line.changes.map((c) => wasWords(c, name).shown)).toEqual(['was 3 \u00d7 10', 'was "Slow down."']);
  });
  it('the count over the rows follows: what is taken out is not counted, what is added is', () => {
    const draft = placeChanges(rows, [remove('c0', row('squat', 0)), add('c1', 'n0', 2), add('c2', 'n1', 3)]);
    expect([countIn(draft, all), countIn(draft, () => false), countIn(draft, (id) => id === 'c1')]).toEqual([4, 3, 4]);
  });
});

describe('what Roman says', () => {
  const blank = { blank: true, narrow: false };
  const rowsThere = { blank: false, narrow: false };
  it('in an empty workout Roman counts exercises', () => {
    expect([comingWords(3, 5, blank), fullWords(5, 45, blank), fullWords(5, null, blank)]).toEqual([
      'Here is your plan. Three of five are in.', 'Five exercises, about 45 minutes. Take out what you do not want.', 'Five exercises. Take out what you do not want.',
    ]);
    expect([comingWords(1, 5, { ...blank, narrow: true }), fullWords(5, 45, { ...blank, narrow: true })]).toEqual(['One of five is in.', 'Five exercises, 45 min.']);
  });
  it('in one with exercises Roman counts changes', () => {
    expect([comingWords(2, 4, rowsThere), fullWords(4, 45, rowsThere), fullWords(1, null, rowsThere)]).toEqual([
      'Two of four changes are in.', 'Here are 4 changes. Take out what you do not want.', 'Here is 1 change. Take out what you do not want.',
    ]);
  });
  it.each([
    ['Plank', 4, 'The plank is out. Four are left.'], ['Push-ups', 1, 'The push-ups are out. One is left.'], ['Bench Press', 2, 'The bench press is out. Two are left.'],
    ['Dumbbell Romanian Deadlift', 3, 'The dumbbell Romanian deadlift is out. Three are left.'], ['TRX Row', 0, 'The TRX row is out.'], [null, 3, 'That change is out. Three are left.'],
  ])('taken out: %s', (name, left, words) => expect(outWords(name, left)).toBe(words));
  it.each([[5, 5, 'Done. All five are in your plan.'], [2, 2, 'Done. Both are in your plan.'], [1, 1, 'Done. 1 exercise is in your plan.'], [4, undefined, 'Done. 4 changes are in your plan.'], [1, undefined, 'Done. 1 change is in your plan.']])(
    'done: %s, %s', (changed, exercises, words) => expect(doneWords(changed, exercises)).toBe(words));
});
