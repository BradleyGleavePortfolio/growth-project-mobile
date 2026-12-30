/**
 * LINE-MENU-M: all exercises of the workout, on the real workout screen: how far each is, the way to any of them, the sets of a
 * done one, their order, one more, and the list of a workout with nothing in it.
 */
import * as library from '@testing-library/react-native';
import { screen, within } from '@testing-library/react-native';
import {
  PUSH, ROW, SQUAT, answer, begin, button, choose, end, onThisPhone, open, page, tap, typeIn, world,
} from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);

const A = { ...ROW, sets: 3, superset: 'a' };
const B = { ...PUSH, sets: 3, reps: 8, superset: 'a' };
const SLIDE = { id: 'x-slide', name: 'Wall Slide', weight: 0, sets: 1, reps: 6 };
const PLANK = { id: 'seed:core-002', name: 'Side Plank', weight: 0, sets: 2, reps: 30, unit: 'seconds' as const };
const CALF = { id: 'seed:legs-013', name: 'Calf Raise', weight: 50, sets: 3 };
/** The day of the drawing. */
const DAY = [{ ...SQUAT, sets: 3 }, A, B, PLANK, CALF];
const list = async () => { await tap('line-dots'); await tap('line-all'); };
/** Each entry as it is read out, a hard space as a space. */
const entries = () => within(screen.getByTestId('line-list')).queryAllByTestId(/^line-entry-/).map((one) => (one.props.accessibilityLabel as string).replace(/\u00a0/g, ' '));
const go = async (entry: number) => { await list(); await tap(`line-entry-${entry}`); };
const says = (...words: string[]) => words.forEach((one) => expect(screen.getByText(one)).toBeTruthy());
const names = async () => (await onThisPhone()).map((e) => e.exerciseName);

it('says of each what is asked and how far it is: a superset is one entry', async () => {
  await open([SLIDE, ...DAY]);
  await tap('line-button');
  await tap('line-button');
  await list();
  expect(entries()).toEqual([
    'Wall Slide. 1 set, 6 times. Done', 'Goblet Squat. 3 sets, 35 lb. 1 of 3', 'Dumbbell Row, then Push-up. 3 rounds', 'Side Plank. 2 sets, 30 sec', 'Calf Raise. 3 sets, 50 lb',
  ]);
  expect([screen.getByText('1\u00a0of\u00a03'), screen.getByTestId('line-tick')]).toHaveLength(2);
  expect(button()).toBe('Add exercise');
});

it('any exercise in any order: the third first, then the workout goes on after it and comes round', async () => {
  await open([{ ...SQUAT, sets: 1 }, { ...ROW, sets: 1 }, { ...CALF, sets: 1 }, { ...PLANK, sets: 1 }]);
  await go(2);
  const seen: string[] = [];
  while (page() === 'now') {
    seen.push(['Goblet Squat', 'Dumbbell Row', 'Calf Raise', 'Side Plank'].find((name) => screen.queryByText(name))!);
    if (button() === 'Start') await tap('line-button'); // a hold: the phone counts, then "Done"
    await tap('line-button');
  }
  expect([seen, page()]).toEqual([['Calf Raise', 'Side Plank', 'Goblet Squat', 'Dumbbell Row'], 'done']);
});

it('a set that is removed while its hold counts takes the hold with it', async () => {
  await open([{ ...PLANK, sets: 2 }, CALF]);
  await tap('line-button');
  expect(button()).toBe('Done'); // it counts
  await tap('line-dots');
  await tap('line-remove-set');
  expect([page(), button()]).toEqual(['now', 'Start']); // the set after it begins anew
});

it('a superset opens on its next set; its rounds are counted when they are whole', async () => {
  await open(DAY);
  await go(1);
  expect(page()).toBe('pair');
  await tap('line-button'); // the first of round 1
  await go(1);
  says('Push-up', 'Round 1 of 3');
  await tap('line-button');
  await list();
  expect(entries()[1]).toBe('Dumbbell Row, then Push-up. 3 rounds. 1 of 3');
});

it('a skipped one says so and what it was, or how much of it was done; a tap brings it back on its next set', async () => {
  await open(DAY);
  await tap('line-button');
  const skip = async () => { await tap('line-dots'); await tap('line-skip'); };
  await skip(); // the squat, after one set
  await skip(); // the row
  await skip(); // the push-up: with both gone they are two entries
  await go(4);
  await skip();
  await list();
  expect(entries()).toEqual([
    'Goblet Squat. 1 of 3 sets. Skipped. Bring back', 'Dumbbell Row. 3 sets, 40 lb. Skipped. Bring back', 'Push-up. 3 sets, 8 times. Skipped. Bring back', 'Side Plank. 2 sets, 30 sec',
    'Calf Raise. 3 sets, 50 lb. Skipped. Bring back',
  ]);
  expect(screen.getAllByText('Skipped')).toHaveLength(4);
  await tap('line-entry-2');
  says('Push-up', 'Set 1 of 3'); // the row is still out
  await list();
  expect(entries().slice(1, 3)).toEqual(['Dumbbell Row. 3 sets, 40 lb. Skipped. Bring back', 'Push-up. 3 sets, 8 times']);
  await tap('line-entry-1');
  expect(page()).toBe('pair');
  await list();
  expect(entries()[1]).toBe('Dumbbell Row, then Push-up. 3 rounds');
});

describe('a done exercise', () => {
  it('its sets stand on a page of their own, one opens with "Not done", which takes the mark back', async () => {
    await open([{ ...SQUAT, sets: 2 }, CALF]);
    await tap('line-weight');
    await typeIn('weight', '40');
    await tap('line-button');
    await tap('line-button');
    await go(0);
    expect(page()).toBe('sets');
    says('Goblet Squat', 'Set\u00a01, 40\u00a0lb, 10\u00a0times', 'Set\u00a02, 35\u00a0lb, 10\u00a0times');
    await tap('line-cross');
    expect(page()).toBe('list');
    await tap('line-entry-0');
    await tap('line-set-0-0');
    expect([page(), button()]).toEqual(['now', 'Done']);
    says('Set 1 of 2', 'Not done');
    await tap('line-not-done');
    says('Set 1 of 2');
    expect(screen.queryByText('Not done')).toBeNull();
    expect((await onThisPhone())[0].sets.map((s) => s.completed)).toEqual([false, true]);
    await tap('line-button');
    expect((await onThisPhone())[0].sets.map((s) => s.completed)).toEqual([true, true]);
    says('Calf Raise'); // and on
  });

  it('a set that is done stays done with "Done", also the one changed over a rest', async () => {
    await open([{ ...SQUAT, sets: 2, rest: 60 }]);
    await tap('line-button');
    await tap('line-change');
    says('Not done');
    await tap('line-button');
    expect([page(), (await onThisPhone())[0].sets[0].completed]).toEqual(['rest', true]);
  });

  it('the sets of a superset stand under each of its exercises', async () => {
    await open([{ ...A, sets: 1 }, { ...B, sets: 1 }, CALF]);
    await tap('line-button');
    await tap('line-button');
    await go(0);
    expect(screen.getAllByTestId('line-heading').map((one) => one.props.children)).toEqual(['Dumbbell Row', 'Push-up']);
    says('Set\u00a01, 40\u00a0lb, 10\u00a0times', 'Set\u00a01, 8\u00a0times');
    await tap('line-set-1-0');
    says('Push-up', 'Not done');
    expect(page()).toBe('pair');
    await tap('line-not-done');
    expect(screen.queryByText('Not done')).toBeNull();
    expect((await onThisPhone()).map((one) => one.sets[0].completed)).toEqual([true, false, false]);
  });

  it('one that was swapped away after a set keeps its row and its sets', async () => {
    world.catalog = [{ id: 'dip', name: 'Bench Dip', muscle: 'triceps', equipment: '' }];
    await open([A, B]);
    await tap('line-button');
    await tap('line-button');
    await tap('line-dots');
    await tap('line-swap');
    await answer('Choose replacement');
    await tap('line-dots').catch(() => undefined);
    await choose('All');
    await choose('Bench Dip');
    if (page() !== 'list') { if (page() !== 'menu') await tap('line-dots'); await tap('line-all'); }
    expect(entries()).toEqual(['Dumbbell Row. 1 set, 40 lb. Done', 'Bench Dip, then Push-up. 3 rounds. 1 of 3']);
  });
});

describe('Change order', () => {
  it('arrows in place of what was done; a superset goes whole, and Done ends it', async () => {
    await open(DAY);
    await list();
    await tap('line-order');
    expect(button()).toBe('Done');
    const arrows = screen.getAllByTestId(/^line-(up|down)-/).map((one) => [one.props.accessibilityLabel, one.props.accessibilityState.disabled]);
    expect(arrows.slice(0, 4)).toEqual([['Move Goblet Squat up', true], ['Move Goblet Squat down', false], ['Move Dumbbell Row, then Push-up up', false], ['Move Dumbbell Row, then Push-up down', false]]);
    expect(arrows.at(-1)).toEqual(['Move Calf Raise down', true]);
    await tap('line-down-1');
    expect(await names()).toEqual(['Goblet Squat', 'Side Plank', 'Dumbbell Row', 'Push-up', 'Calf Raise']);
    await tap('line-up-2');
    await tap('line-up-1');
    expect(await names()).toEqual(['Dumbbell Row', 'Push-up', 'Goblet Squat', 'Side Plank', 'Calf Raise']);
    await tap('line-button');
    expect([page(), button()]).toEqual(['list', 'Add exercise']);
  });

  it('a skipped one moves too, and stays skipped', async () => {
    await open([{ ...SQUAT, sets: 3 }, CALF]);
    await tap('line-dots');
    await tap('line-skip');
    await list();
    await tap('line-order');
    await tap('line-down-0');
    expect((await onThisPhone()).map((e) => [e.exerciseName, !!e.skipped])).toEqual([['Calf Raise', false], ['Goblet Squat', true]]);
  });

  it('is not there for one entry alone', async () => {
    await open([A, B]);
    await list();
    expect(screen.queryByTestId('line-order')).toBeNull();
  });
});

it('one more: it stands at the end of the list, which stays open', async () => {
  world.catalog = [{ id: 'dip', name: 'Bench Dip', muscle: 'triceps', equipment: '' }];
  await open([CALF]);
  await list();
  await tap('line-button');
  await choose('Bench Dip');
  expect([page(), entries()]).toEqual(['list', ['Calf Raise. 3 sets, 50 lb', 'Bench Dip. 3 sets, 10 times']]);
});

it('a Quick Workout with nothing in it: what to do, and the way to do it', async () => {
  world.catalog = [{ id: 'dip', name: 'Bench Dip', muscle: 'triceps', equipment: '' }];
  await open([], true);
  expect([page(), button(), entries()]).toEqual(['list', 'Add exercise', []]);
  says('No exercises yet. Add the first one below.');
  await tap('line-button');
  await choose('Bench Dip');
  expect(page()).toBe('now');
});
