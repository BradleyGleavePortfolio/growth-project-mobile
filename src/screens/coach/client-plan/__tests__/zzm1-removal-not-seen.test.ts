/** PLAN-DAY-LATER-M: which later days a change can go to. Six weeks with squats on Tuesday and Friday, read on Tue, Oct 13. */
jest.mock('../planLater', () => jest.requireActual('../zzm1planLater'));
import { addRow, changeRow, moveRow, openDraft, removeRow, setNote, swapRow, type PlanDraft } from '../planDraft';
import { keepsItsOwn, laterChoices, tooManyAhead } from '../planLater';
import { laterWords } from '../planSend';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';
import { plusDays } from '../planWeek';

type Ahead = NonNullable<PlanWeek['ahead']>[number];
const row = (order: number, key: string, id = key): PlanRow => ({
  order, exercise_external_id: id, key, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 100, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false,
});
const TUE: PlanDay = {
  id: 'tue1', day: '2026-10-13', name: 'Full body A', type: 'strength', program: { id: 'p', name: 'Base', week: 1, weeks: 6 }, program_day: 2, state: 'open',
  can_change: true, version: 'v1', note: null, kept_earlier: false, exercises: [row(1, 'squat', 'old-squat'), row(2, 'bench'), row(3, 'row')], removed: [],
};
const ahead = (id: string, day: string, keys: string[], program_id: string | null = 'p', program_day: number | null = 2): Ahead => ({ id, day, program_id, program_day, keys });
const weeks = [0, 1, 2, 3, 4, 5];
const TUES = weeks.map((w) => ahead(`tue${w + 1}`, plusDays('2026-10-13', 7 * w), ['squat', 'bench', 'row']));
const FRIS = weeks.map((w) => ahead(`fri${w + 1}`, plusDays('2026-10-16', 7 * w), ['squat', 'press'], 'p', 5));
const SIX = [...TUES, ...FRIS];
const week = (days: Ahead[] = SIX, more: Partial<PlanWeek> = {}): PlanWeek => ({ week_start: '2026-10-12', today: '2026-10-13', can: ['save', 'later'], days: [], ahead: days, ahead_complete: true, ...more });

const NAMES: Record<string, string> = { 'old-squat': 'Back squat', bench: 'Bench press' };
const at = (draft: PlanDraft, key: string) => draft.rows.find((r) => r.exercise_external_id === key)!.key;
const reps = (id = 'old-squat') => (d: PlanDraft) => changeRow(d, at(d, id), { reps_or_duration_seconds: 8 });
const swap = (d: PlanDraft) => swapRow(d, at(d, 'old-squat'), 'leg-press');
/** What the coach reads for a change: every choice in one line, with its days. */
const read = (change: (d: PlanDraft) => PlanDraft, w = week(), day = TUE) => laterChoices(w, change(openDraft(day)))
  .map((c) => { const { title, under } = laterWords(c, (id) => NAMES[id] ?? id); return `${title} | ${under} | ${c.ids.join(' ')}`; });

const TUESDAYS = 'Every Tuesday from now on | 5 later workouts, until Nov 17 | tue2 tue3 tue4 tue5 tue6';
const EVERY = (what: string) => `Every workout with ${what} | 11 later workouts, until Nov 20 | fri1 fri2 fri3 fri4 fri5 fri6 tue2 tue3 tue4 tue5 tue6`;

it.each<[string, (d: PlanDraft) => PlanDraft, string[]]>([
  ['other reps', reps(), [TUESDAYS, EVERY('Back squat')]],
  ['another rest', (d) => changeRow(d, at(d, 'old-squat'), { rest_seconds: 60 }), [TUESDAYS, EVERY('Back squat')]],
  ['another weight', (d) => changeRow(d, at(d, 'old-squat'), { weight_lbs: 90 }), [TUESDAYS, EVERY('Back squat')]],
  ['its note', (d) => changeRow(d, at(d, 'old-squat'), { notes: 'Slow' }), [TUESDAYS, EVERY('Back squat')]],
  ['a swap has the name of the one before', swap, [TUESDAYS, EVERY('Back squat')]],
  ['taken out', (d) => removeRow(d, at(d, 'old-squat')), [TUESDAYS, EVERY('Back squat')]],
  ['an exercise that is on Tuesdays only reaches no more days', reps('bench'), [TUESDAYS]],
  ['two exercises, together on Tuesdays only', (d) => reps('bench')(reps()(d)), [TUESDAYS]],
  ['one added', (d) => addRow(d, 'curl'), [TUESDAYS]],
  ['one added beside another change', (d) => addRow(reps()(d), 'curl'), [TUESDAYS]],
  ['another order', (d) => moveRow(d, at(d, 'old-squat'), 'down'), [TUESDAYS]],
  ['another order beside another change', (d) => moveRow(reps()(d), at(d, 'old-squat'), 'down'), [TUESDAYS]],
  ['one added and taken out again beside another change', (d) => { const a = addRow(reps()(d), 'curl'); return removeRow(a, at(a, 'curl')); }, [TUESDAYS, EVERY('Back squat')]],
  ['the note of the day alone', (d) => setNote(d, 'Easy today'), []],
  ['the note of the day beside another change', (d) => setNote(reps()(d), 'Easy today'), [TUESDAYS, EVERY('Back squat')]],
  ['nothing', (d) => d, []],
])('changed: %s', (_, change, lines) => { expect(read(change)).toEqual(lines); });

it('the only exercise is taken out and another one added: the added one counts, whatever is left of the order', () => {
  const only = { ...TUE, exercises: [row(1, 'squat', 'old-squat')] };
  expect(read((d) => removeRow(addRow(d, 'curl'), d.rows[0].key), week(), only)).toEqual([TUESDAYS]);
});
it('two exercises that stand together on more days are "these exercises"', () => {
  const both = week([...TUES, ...FRIS.map((d) => ({ ...d, keys: ['bench', 'squat'] }))]);
  expect(read((d) => reps('bench')(reps()(d)), both)).toEqual([TUESDAYS, EVERY('these exercises')]);
});
it('one exercise that stands twice, under an old and a new id, is one', () => {
  const twice = { ...TUE, exercises: [row(1, 'squat', 'old-squat'), row(2, 'squat', 'new-squat')] };
  expect(read((d) => reps('new-squat')(reps()(d)), week(), twice)).toEqual([TUESDAYS, EVERY('Back squat')]);
});
it('a single workout has no Tuesdays, and a workout of the same day is not a later one', () => {
  const single = { ...TUE, id: 'one', program: null, program_day: null };
  const others = [ahead('one', '2026-10-13', ['squat'], null, null), ahead('same', '2026-10-13', ['squat'], null, null)];
  expect(read(reps(), week([...others, ahead('x', '2026-10-21', ['squat'], null, null), ahead('y', '2026-10-22', ['bench'], null, null)]), single))
    .toEqual(['Every workout with Back squat | 1 later workout, until Oct 21 | x']);
  expect(read(reps(), week(others), single)).toEqual([]);
});
it('one later workout moved to another weekday: the words name no weekday', () => {
  expect(read(reps(), week(TUES.map((d) => (d.id === 'tue3' ? { ...d, day: '2026-10-28' } : d))))).toEqual(['This workout in later weeks | 5 later workouts, until Nov 17 | tue2 tue3 tue4 tue5 tue6']);
  expect(read(reps(), week(TUES), { ...TUE, day: '2026-10-14' })[0]).toMatch(/^This workout in later weeks/);
});
it('two programs at once: the weekday is of this program, the exercise of every one', () => {
  const other = [ahead('q1', '2026-10-20', ['squat'], 'q', 2), ahead('q2', '2026-12-01', ['squat'], 'q', 2)];
  expect(read(reps(), week([...TUES, ...other]))).toEqual([TUESDAYS, 'Every workout with Back squat | 7 later workouts, until Dec 1 | q1 q2 tue2 tue3 tue4 tue5 tue6']);
});
it('the edited day is never a later one, also when the client has moved it on meanwhile', () => {
  expect(read(reps(), week(TUES.map((d) => (d.id === 'tue1' ? { ...d, day: '2026-10-15' } : d))))).toEqual([TUESDAYS]);
});
it('the last week has nothing after it; the week before has one', () => {
  const last = (n: number) => ({ ...TUE, id: `tue${n}`, day: TUES[n - 1].day });
  expect(read(reps(), week(TUES), last(6))).toEqual([]);
  expect(read(reps(), week(TUES), last(5))).toEqual(['Every Tuesday from now on | 1 later workout, until Nov 17 | tue6']);
});
it('200 ahead are counted; with 201 the server names the first 200 only: no choice, and the page says why', () => {
  const many = Array.from({ length: 200 }, (_, i) => ahead(`d${i}`, plusDays('2026-10-14', i), ['squat'], null, null));
  const draft = reps()(openDraft(TUE));
  expect(read(reps(), week(many))).toEqual([expect.stringMatching(/^Every workout with Back squat \| 200 later workouts, until May 1 /)]);
  expect(tooManyAhead(week(many), draft)).toBe(false);
  const cut = week(many, { ahead_complete: false });
  expect([read(reps(), cut), tooManyAhead(cut, draft), tooManyAhead(cut, setNote(openDraft(TUE), 'Easy'))]).toEqual([[], true, false]);
});
describe('a workout keeps its own numbers: said only where the server keeps every weight', () => {
  const to = (n: number, unit?: 'seconds') => (d: PlanDraft) => changeRow(d, at(d, 'old-squat'), { reps_or_duration_seconds: n, unit });
  it.each<[string, boolean, (d: PlanDraft) => PlanDraft]>([
    ['fewer reps', true, to(3)], ['a quarter more', true, to(12)], ['more than a quarter more', false, to(13)], ['seconds in place of reps', false, to(10, 'seconds')],
    ['other sets, rest and weight', true, (d) => changeRow(d, at(d, 'old-squat'), { sets: 5, rest_seconds: 60, weight_lbs: 90 })],
    ['one taken out', false, (d) => removeRow(d, at(d, 'bench'))], ['one added', true, (d) => addRow(d, 'curl')], ['another order', true, (d) => moveRow(d, at(d, 'bench'), 'up')],
    ['a swap', false, swap], ['a swap beside another change', false, (d) => reps('bench')(swap(d))],
    ['one taken out beside another change', false, (d) => removeRow(reps()(d), at(d, 'bench'))], ['taken out and added again', false, (d) => addRow(removeRow(d, at(d, 'old-squat')), 'squat')],
  ])('%s: %s', (_, said, change) => { expect(keepsItsOwn(change(openDraft(TUE)))).toBe(said); });
  it('4 to 5, 8 to 10, 12 to 15 and fewer fit; 3 to 5, 5 to 8 and 3 to 10 do not', () => {
    const from = (n: number) => ({ ...TUE, exercises: [{ ...row(1, 'squat', 'old-squat'), reps_or_duration_seconds: n }] });
    expect([[4, 5], [8, 10], [12, 15], [8, 5], [3, 5], [5, 8], [3, 10]].map(([n, next]) => keepsItsOwn(to(next)(openDraft(from(n)))))).toEqual([true, true, true, true, false, false, false]);
  });
});
it('a read without the days ahead gives no choice', () => {
  expect(read(reps(), week([], { ahead: undefined, ahead_complete: undefined }))).toEqual([]);
});
it('the same days in another order are the same choice', () => {
  expect(read(reps(), week([...SIX].reverse()))).toEqual(read(reps()));
});
