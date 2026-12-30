/**
 * LINE-MENU-M: what stands behind the dots, on the real workout screen. Every row does what today's card does, "Skip" leaves an
 * exercise of the coach out and keeps it, and what was not done reaches the coach with its number on the plan.
 */
import * as library from '@testing-library/react-native';
import { fireEvent, screen, within } from '@testing-library/react-native';
import {
  PUSH, ROW, SQUAT, answer, asked, begin, button, choose, end, onThisPhone, open, page, reopen, tap, typeIn, wait, world, writes,
} from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);

const three = (row: typeof SQUAT) => ({ ...row, sets: 3, rest: 60 });
const A = { ...ROW, sets: 3, rest: 60, superset: 'a' };
const B = { ...PUSH, sets: 3, rest: 60, superset: 'a' };
const LEG = { id: 'seed:legs-004', name: 'Leg Press', weight: 90, sets: 3, rest: 60 };
const catalog = [
  { id: 'seed:arms-001', name: 'Barbell Curl', muscle: 'biceps', equipment: 'barbell' }, { id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' },
  { id: 'dip', name: 'Bench Dip', muscle: 'triceps', equipment: '' },
];
const heading = () => screen.getByTestId('line-heading').props.children as string;
const bar = () => screen.getByTestId('line-bar').props.accessibilityValue.now as number;
/** The words of each row, from the top. */
const rows = () => within(screen.getByTestId('line-menu')).getAllByRole('button').map((one) => one.props.accessibilityLabel as string).slice(1);
const says = (...words: string[]) => words.forEach((one) => expect(screen.getByText(one.replace(/ lb/g, '\u00a0lb').replace(/ times/g, '\u00a0times'))).toBeTruthy());
/** The dots, and one row behind them. */
const more = async (row: string) => { await tap('line-dots'); await tap(row); };
/** What the coach is told of each exercise. */
const sent = () => (writes.queued.mock.calls[0][0] as { assignment: { input: { completion_payload: { exercises: Array<{ exerciseName: string; plan_order?: number; asked_sets?: number; sets: Array<{ status: string }> }> } } } })
  .assignment.input.completion_payload.exercises.map((e) => [e.exerciseName, e.plan_order, e.asked_sets, e.sets.map((s) => s.status[0]).join('')]);

it('every row in the drawn order, for the exercise in front and then for the workout', async () => {
  await open([three(SQUAT), three(ROW)]);
  await tap('line-button');
  await tap('line-button');
  await tap('line-dots');
  expect([page(), heading()]).toEqual(['menu', 'Goblet Squat']);
  expect(rows()).toEqual([
    'How to do it', 'Swap', 'Change set 1', 'Add set', 'Remove set 2', 'Exercise notes', 'Skip', expect.stringMatching(/^All exercises, 0:0\d, 1\u00a0of\u00a06\u00a0sets$/), 'Notes', 'Save for later', 'Finish workout',
  ]);
  expect(screen.getAllByRole('radio').map((one) => [one.props.accessibilityLabel, one.props.accessibilityState.checked])).toEqual([['Rest 60 seconds', true], ['Rest 90 seconds', false], ['Rest 120 seconds', false]]);
});

describe('Skip', () => {
  it('asks nothing, starts no rest, and the next exercise stands in front; brought back it goes on at the same set', async () => {
    await open([three(SQUAT), three(ROW)]);
    await tap('line-button');
    await tap('line-button');
    await tap('line-dots');
    await tap('line-skip');
    expect([page(), asked()]).toEqual(['now', []]);
    says('Dumbbell Row', 'Set 1 of 3');
    expect(bar()).toBe(50); // nothing is left of the skipped one
    expect((await onThisPhone()).map((e) => [e.exerciseName, e.skipped, e.sets.filter((s) => s.completed).length])).toEqual([['Goblet Squat', true, 1], ['Dumbbell Row', undefined, 0]]);
    await tap('line-button');
    expect(page()).toBe('rest');
    await more('line-all');
    await tap('line-entry-0');
    expect(page()).toBe('now');
    says('Goblet Squat', 'Set 2 of 3');
    expect((await onThisPhone())[0].skipped).toBeUndefined();
  });

  it('a rest that runs goes on', async () => {
    await open([three(SQUAT), three(ROW)]);
    await tap('line-button');
    await wait(9_000);
    await more('line-skip');
    expect([page(), !!screen.getByText('0:49'), button()]).toEqual(['rest', true, 'Start set 1']);
    says('Dumbbell Row, 40 lb, 10 times');
  });

  it('one of a superset: the other goes on alone, with the superset\'s rest after each set; brought back they are a superset again', async () => {
    await open([A, B]);
    await tap('line-button');
    expect(page()).toBe('pair');
    await more('line-skip'); // the lit one is Push-up
    expect(page()).toBe('now');
    says('Dumbbell Row', 'Set 2 of 3');
    expect(bar()).toBe(33); // the rounds of the one that is left fill both parts
    await tap('line-button');
    expect(page()).toBe('rest');
    await more('line-all');
    expect(screen.queryByText('Dumbbell Row, then Push-up')).toBeNull();
    await tap('line-entry-1');
    expect(page()).toBe('pair');
    says('Push-up', 'Round 1 of 3');
  });

  it('one of three back to back, skipped after a late set: "Change set 1" on Rest opens that set on the page of the superset, and "Not done" brings it back', async () => {
    await open([A, B, { ...SQUAT, sets: 3, rest: 60, superset: 'a' }]);
    await tap('line-button');
    await tap('line-button');
    await more('line-skip'); // Goblet Squat, before its first set
    says('Dumbbell Row', 'Round 2 of 3', 'Then Push-up, 10 times');
    await tap('line-button');
    await tap('line-button');
    expect(page()).toBe('rest');
    await more('line-all');
    await tap('line-entry-2');
    says('Goblet Squat', 'Round 1 of 3');
    await tap('line-button');
    await more('line-skip'); // and again, with one set done
    expect([page(), button()]).toEqual(['rest', 'Start set 3']);
    await tap('line-change');
    expect(page()).toBe('pair');
    says('Goblet Squat', 'Round 1 of 3', 'Not done');
    expect([screen.queryByText(/^Then/), screen.queryByTestId('line-tie')]).toEqual([null, null]);
    await tap('line-not-done');
    says('Goblet Squat', 'Round 1 of 3');
    expect((await onThisPhone()).map((e) => [e.exerciseName, e.sets.filter((one) => one.completed).length, !!e.skipped])).toEqual([['Dumbbell Row', 2, false], ['Push-up', 2, false], ['Goblet Squat', 0, false]]);
  });

  it('the last one left: the last page opens and says what was left out, its part of the bar stays pale, and the coach is told', async () => {
    await open([{ ...SQUAT, sets: 1 }, three(ROW)]);
    await tap('line-button');
    await more('line-skip');
    expect(page()).toBe('done');
    says('1\u00a0of\u00a04\u00a0sets');
    expect(bar()).toBe(50);
    await tap('line-button');
    expect(sent()).toEqual([['Goblet Squat', 1, 1, 'c'], ['Dumbbell Row', 2, 3, 'sss']]);
    expect(JSON.stringify(writes.queued.mock.calls)).not.toContain('"skipped":true');
  });

  it('everything, with nothing done: the list stands, and nothing is sent', async () => {
    await open([three(SQUAT), three(ROW)]);
    await more('line-skip');
    await more('line-skip');
    expect(page()).toBe('list');
    await tap('line-cross'); // leaves the workout, nothing to log
    expect([asked(), writes.queued.mock.calls]).toEqual([[], []]);
  });

  it('is kept when the app is closed; with the rest done the workout opens on its last page', async () => {
    const day = [three(SQUAT), { ...ROW, sets: 1 }];
    await open(day);
    await more('line-skip');
    await reopen(day);
    expect(page()).toBe('now');
    says('Dumbbell Row', 'Set 1 of 1');
    await tap('line-button');
    expect(page()).toBe('done');
    await reopen(day);
    expect(page()).toBe('done');
    says('1\u00a0of\u00a04\u00a0sets');
  });

  it('a mark taken back on a skipped one takes it in again', async () => {
    await open([{ ...SQUAT, sets: 1 }, three(ROW)]);
    await tap('line-button');
    await tap('line-button');
    await more('line-skip');
    await tap('line-cross');
    await answer('Keep training'); // the set done last, of the skipped one
    await tap('line-not-done');
    says('Dumbbell Row', 'Set 1 of 3');
    expect((await onThisPhone())[1]).toMatchObject({ skipped: undefined, sets: [{ completed: false }, { completed: false }, { completed: false }] });
    expect(bar()).toBe(50);
  });

  it('is not offered once every set is done, nor for one that is skipped; Add set takes it in again', async () => {
    await open([{ ...SQUAT, sets: 1 }, three(ROW)]);
    await tap('line-button');
    await tap('line-button');
    await more('line-skip');
    await tap('line-cross');
    await answer('Keep training'); // the set done last, of the skipped one
    says('Dumbbell Row', 'Set 1 of 3');
    await tap('line-dots');
    expect(rows()).not.toContain('Skip');
    await tap('line-add-set');
    expect(page()).toBe('now');
    says('Set 4 of 4');
    expect((await onThisPhone())[1].skipped).toBeUndefined();
    await more('line-all');
    await tap('line-entry-0');
    await tap('line-set-0-0');
    await tap('line-dots');
    expect(rows()).not.toContain('Skip');
  });
});

describe('Skip on what the coach assigned, Remove on what the client added', () => {
  beforeEach(() => { world.catalog = catalog; });
  /** The row under Rest, for the exercise in front. */
  const last = () => rows()[5];

  it('the coach\'s own and one swapped in for it: Skip; one the client added: Remove', async () => {
    await open([{ ...SQUAT, sets: 1 }, three(ROW)]);
    await tap('line-dots');
    expect(rows()[4]).toBe('Skip'); // one set: none to remove
    await tap('line-swap');
    await choose('All');
    await choose('Cable Row');
    await tap('line-dots');
    expect([heading(), rows()[4]]).toEqual(['Cable Row', 'Skip']);
    await tap('line-all');
    await tap('line-button');
    await choose('Bench Dip');
    await tap('line-entry-2');
    says('Bench Dip', 'Set 1 of 3');
    await tap('line-dots');
    expect(last()).toBe('Remove');
  });

  it('a removed one is not told to the coach at all, and asks first when a set of it was done', async () => {
    await open([{ ...SQUAT, sets: 1 }, { ...ROW, sets: 1 }]);
    await more('line-all');
    await tap('line-button');
    await choose('Bench Dip');
    await tap('line-entry-2');
    await tap('line-button'); // nobody knows its weight: "Add weight" first
    if (page() === 'now') await tap('line-button');
    await more('line-all');
    await tap('line-entry-2');
    await tap('line-dots');
    await tap('line-remove');
    expect(asked()).toEqual(['Remove Bench Dip?']);
    expect(page()).toBe('menu');
    await answer('Remove');
    expect(page()).not.toBe('menu');
    await more('line-all');
    await tap('line-entry-0');
    await tap('line-button');
    await more('line-skip');
    await tap('line-button');
    expect(sent()).toEqual([['Goblet Squat', 1, 1, 'c'], ['Dumbbell Row', 2, 1, 's']]);
  });

  it('a Quick Workout: every exercise is the client\'s own', async () => {
    await open([three(SQUAT), three(ROW)], true);
    await tap('line-dots');
    expect(last()).toBe('Remove');
    await tap('line-remove');
    expect([page(), asked()]).toEqual(['now', []]);
    says('Dumbbell Row');
  });
});

describe('one exercise', () => {
  it('Add set: the page says it at once, and on a done exercise the new set stands in front', async () => {
    await open([{ ...SQUAT, sets: 1 }, three(ROW)]);
    await more('line-add-set');
    says('Set 1 of 2');
    await tap('line-button');
    await tap('line-button');
    says('Dumbbell Row');
    await more('line-all');
    await tap('line-entry-0');
    await tap('line-set-0-1');
    await more('line-add-set');
    says('Goblet Squat', 'Set 3 of 3');
    expect(button()).toBe('Done');
  });

  it('Remove set N: at once while it is open, with today\'s question when it was done; the last open one gone, the last page opens', async () => {
    await open([{ ...SQUAT, sets: 2, rest: 60 }]);
    await tap('line-button');
    await tap('line-change');
    await tap('line-dots');
    await tap('line-remove-set');
    expect([asked(), page()]).toEqual([['Remove set 1?'], 'menu']);
    await answer('Remove');
    expect(page()).toBe('now');
    says('Set 1 of 1');
    await tap('line-dots');
    expect(rows()).not.toContain('Remove set 1'); // the only one
    await tap('line-add-set');
    await tap('line-button');
    await more('line-remove-set');
    expect(page()).toBe('done');
    says('1\u00a0of\u00a02\u00a0sets'); // the coach asked for two
  });

  it('a 0 that was typed goes with its set when the one before it is removed', async () => {
    world.history = [{ id: 'last', exercises: [{ exercise_name: 'Goblet Squat', muscle_group: 'legs', sets_completed: 3, weight_per_set: [30, 30, 30], reps_per_set: [8, 8, 8] }] }];
    await open([{ ...SQUAT, weight: null, sets: 3 }, ROW]);
    await wait(50);
    const numbers = () => screen.getByTestId('line-numbers').props.accessibilityLabel as string;
    await tap('line-button'); // set 1, 30 lb
    await tap('line-weight');
    await typeIn('weight', '0');
    await tap('line-button'); // set 2, 0 lb
    await tap('line-button'); // set 3, 30 lb
    const set = async (n: number) => { await more('line-all'); await tap('line-entry-0'); await tap(`line-set-0-${n}`); };
    await set(0);
    await more('line-remove-set');
    await answer('Remove');
    await set(0);
    await tap('line-not-done');
    expect(numbers()).toBe('0 pounds, 10 times. Change'); // open again, it is still the 0 and no blank for last time's 30
    await tap('line-button');
    await set(1);
    await tap('line-not-done');
    expect(numbers()).toBe('30 pounds, 10 times. Change');
    expect((await onThisPhone())[0].sets.map((s) => s.weight)).toEqual([0, 30]);
  });

  it('Rest: three to choose from, and the coach\'s own number stays while the page is open; for both of a superset', async () => {
    await open([{ ...A, rest: 75 }, { ...B, rest: 75 }]);
    await tap('line-dots');
    const chips = () => screen.getAllByRole('radio').map((one) => `${(one.props.accessibilityLabel as string).split(' ')[1]}${one.props.accessibilityState.checked ? '*' : ''}`).join(' ');
    expect(chips()).toBe('60 75* 90 120');
    await tap('line-rest-90');
    expect([page(), chips()]).toEqual(['menu', '60 75 90* 120']);
    expect((await onThisPhone()).map((e) => e.restSec)).toEqual([90, 90]);
  });

  it('How to do it opens today\'s page; Exercise notes and Notes are kept with each letter', async () => {
    await open([three(SQUAT), three(ROW)]);
    await more('line-exercise-notes');
    expect([page(), heading()]).toEqual(['notes', 'Exercise notes']);
    const field = () => screen.getByTestId('line-note-field');
    expect([field().props.maxLength, field().props.accessibilityLabel]).toEqual([1000, 'Exercise notes, Goblet Squat']);
    await fireEvent.changeText(field(), 'Left knee');
    expect((await onThisPhone()).map((e) => e.notes)).toEqual(['Left knee', undefined]);
    await tap('line-button');
    expect(page()).toBe('now');
    await more('line-notes-row');
    expect([heading(), field().props.maxLength, field().props.value]).toEqual(['Notes', 2000, '']);
    await fireEvent.changeText(field(), 'Slept badly');
    await wait(600);
    expect(writes.saved.mock.calls.at(-1)![1]).toMatchObject({ workoutNotes: 'Slept badly' });
    await tap('line-cross');
    expect(page()).toBe('now');
    await more('line-exercise-notes');
    expect(field().props.value).toBe('Left knee');
  });

  it('LINE-ON-M: words written on the last page while no coach was there stand under Notes once there is one', async () => {
    world.needsCoach = true;
    await open([{ ...SQUAT, sets: 1 }]);
    await tap('line-button');
    expect([page(), button()]).toEqual(['done', 'Finish workout']);
    await fireEvent.changeText(screen.getByPlaceholderText('Add your own words'), 'Slept badly');
    world.needsCoach = false; // joined, before the workout was sent
    await reopen([{ ...SQUAT, sets: 1 }]);
    expect([page(), button()]).toEqual(['done', 'Send to Sam']);
    await tap('line-cross');
    await answer('Keep training');
    await more('line-notes-row');
    expect(screen.getByTestId('line-note-field').props.value).toBe('Slept badly');
  });

  it('Swap opens the list on the muscle of the exercise, with that chip beside All; the new one stands in front where it was picked', async () => {
    world.catalog = catalog;
    await open([three(SQUAT), { id: 'seed:arms-002', name: 'Dumbbell Curl', weight: 20, sets: 3 }]);
    await more('line-all');
    await tap('line-entry-1');
    await more('line-swap');
    await wait(20);
    expect([screen.getByText('Choose replacement'), screen.getByText('Barbell Curl')]).toHaveLength(2);
    expect(screen.queryByText('Cable Row')).toBeNull();
    expect(screen.getAllByText(/^(All|Biceps|Chest|Back)$/).map((one) => one.props.children)).toEqual(['All', 'Biceps', 'Chest', 'Back']);
    await choose('All');
    await choose('Cable Row');
    expect(page()).toBe('now');
    says('Cable Row', 'Set 1 of 3'); // not back to the first exercise
  });

  it('Swap with a set done asks as today; an exercise that no chip has opens the list on All', async () => {
    world.catalog = catalog;
    await open([{ id: 'own-1', name: 'My Own Move', weight: 10, sets: 3 }]);
    await tap('line-button');
    await more('line-swap');
    expect(asked()).toEqual(['Swap remaining sets?']);
    await answer('Choose replacement');
    await choose('Bench Dip');
    says('Bench Dip', 'Set 1 of 2');
  });

  it('Swap of one that was picked with a set done: the new one, behind that set, stands in front', async () => {
    world.catalog = catalog;
    await open([three(SQUAT), three(LEG)]);
    await more('line-all');
    await tap('line-entry-1');
    await tap('line-button');
    await more('line-all');
    await tap('line-entry-1');
    says('Leg Press', 'Set 2 of 3');
    await more('line-swap');
    await answer('Choose replacement');
    await choose('All');
    await choose('Cable Row');
    says('Cable Row', 'Set 1 of 2'); // not back to the first exercise
    expect((await onThisPhone()).map((e) => [e.exerciseName, e.sets.length])).toEqual([['Goblet Squat', 3], ['Leg Press', 1], ['Cable Row', 2]]);
  });

  it('Swap back to the exercise the coach planned, under another id than the list has: it stands in front again', async () => {
    world.catalog = [...catalog, { id: ROW.id, name: ROW.name, muscle: 'back', equipment: 'dumbbell' }];
    await open([three(SQUAT), { ...three(ROW), id: 'coach-own-id' }]);
    await more('line-all');
    await tap('line-entry-1');
    for (const name of ['Cable Row', ROW.name]) {
      await more('line-swap');
      await choose('All');
      await choose(name);
      says(name, 'Set 1 of 3');
    }
    expect((await onThisPhone()).map((e) => [e.exerciseId, e.planOrder])).toEqual([[SQUAT.id, 1], ['coach-own-id', 2]]);
  });

  it('Swap over a rest: the rest goes on, and what comes next is the new one', async () => {
    world.catalog = catalog;
    await open([three(SQUAT), three(LEG)]);
    await tap('line-button');
    await more('line-swap');
    await answer('Choose replacement');
    await choose('All');
    await choose('Cable Row');
    expect([page(), button()]).toEqual(['rest', 'Start set 1']);
    await tap('line-button');
    says('Cable Row', 'Set 1 of 2');
  });

  it('Swap of an exercise whose muscle has no chip opens the list on All', async () => {
    world.catalog = catalog;
    await open([{ id: 'seed:arms-012', name: 'Reverse Curl', weight: 20, sets: 3 }]);
    await more('line-swap');
    await wait(20);
    expect([screen.getByText('Cable Row'), screen.getByText('Bench Dip')]).toHaveLength(2);
    expect(screen.queryByText('Forearms')).toBeNull();
  });
});

describe('the workout', () => {
  it('Finish workout says what it says today with nothing done, and opens the last page with something done', async () => {
    await open([three(SQUAT)]);
    await more('line-finish');
    expect([asked(), page()]).toEqual([['No sets completed'], 'menu']);
    await tap('line-cross');
    await tap('line-button');
    await tap('line-button');
    await more('line-finish');
    expect(page()).toBe('done');
    says('1\u00a0of\u00a03\u00a0sets');
  });

  it('Save for later keeps the workout and closes it, with the skipped one skipped', async () => {
    await open([three(SQUAT), three(LEG)]);
    await more('line-skip');
    await more('line-later');
    expect(JSON.stringify(writes.saved.mock.calls.at(-1))).toMatch(/"skipped":true.*"savedForLaterAtMs"/);
  });
});
