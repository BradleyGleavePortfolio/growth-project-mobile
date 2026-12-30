// @ts-nocheck -- a seat's own cases, not for the branch
import * as library from '@testing-library/react-native';
import { screen, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { PUSH, ROW, SQUAT, answer, begin, button, choose, end, move, away, onThisPhone, open, page, reopen, tap, typeIn, wait, world, writes } from '../../../../../testSupport/lineWorkoutLs';

let backs = [];
beforeEach(() => {
  begin(library); backs = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_n, cb) => { backs.push(cb); return { remove: () => { backs = backs.filter((one) => one !== cb); } }; }) as never);
});
afterEach(end);
const back = () => library.act(async () => { for (const cb of [...backs].reverse()) if (cb()) return; throw new Error('nobody took Back'); });
const says = (t) => !!screen.queryByText(t);
const NAMES = ['Goblet Squat', 'Dumbbell Row', 'Zed Press', 'Push-up', 'Side Plank', 'Cable Row'];
const front = () => [page(), screen.queryAllByRole('header').map((h) => h.props.children).flat().find((t) => NAMES.includes(t)), (screen.queryAllByText(/^(Set|Round) \d+ of \d+$/)[0]?.props.children)];
const go = async (entry) => { await tap('line-dots'); await tap('line-all'); await tap(`line-entry-${entry}`); };
const done = async () => { await tap('line-button'); if (page() === 'rest') await tap('line-button'); };
const typed = async (f, t) => { await tap(`line-${f}`); await typeIn(f, t); };
const sets = async () => (await onThisPhone()).map((e) => `${e.exerciseName}: ${e.sets.map((s) => `${s.weight}x${s.reps}${s.completed ? '*' : ''}`).join(' ')}`);
const S = (sets, rest = 0) => ({ ...SQUAT, sets, rest }); const R = (sets, rest = 0) => ({ ...ROW, sets, rest });
const PRESS = (sets, rest = 0) => ({ id: 'zz-press', name: 'Zed Press', weight: 20, sets, rest });
const rows = () => within(screen.getByTestId('line-sets')).queryAllByRole('button').map((b) => b.props.accessibilityLabel).slice(1);

/** Squat 1, Press 1 and 2 (whole), Row 1, back to the squat by the list; then the Press' sets by the list. */
const overPress = async (rest = 0) => {
  await open([S(3, rest), R(3, rest), PRESS(2, rest)]);
  await done(); await go(2); await done(); await done(); await go(1); await done(); await go(0);
  expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']);
};

it('L1 the LAST set of another exercise, opened over the picked one, is removed: what is in front', async () => {
  await overPress(); await go(2); await tap('line-set-2-1');
  await tap('line-dots'); await tap('line-remove-set'); await answer('Remove');
  console.log('L1 after the removal', front(), await sets());
  const here = front();
  await tap('line-dots'); await tap('line-change-set'); await tap('line-button');
  console.log('L1 then "Change set 1" and Done from there', here, '->', front());
  expect(await sets()).toEqual(['Goblet Squat: 35x10* 35x10 35x10', 'Dumbbell Row: 40x10* 40x10 40x10', 'Zed Press: 20x10*']);
  expect([here, front()]).toEqual([['now', 'Goblet Squat', 'Set 2 of 3'], ['now', 'Goblet Squat', 'Set 2 of 3']]);
});
it('L2 the first set of it is removed: the other moves up, and Done leads to the picked one', async () => {
  await overPress(); await go(2); await tap('line-set-2-0');
  await tap('line-dots'); await tap('line-remove-set'); await answer('Remove');
  expect(front()).toEqual(['now', 'Zed Press', 'Set 1 of 1']); await tap('line-button');
  expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']);
});
it('L3 a second tap on Done of a changed set does not mark the picked one that comes to the front', async () => {
  await overPress(); await tap('line-dots'); await tap('line-change-set'); await typed('weight', '45'); await tap('line-button');
  for (const ms of [40, 100, 200]) await tap('line-button', ms);
  expect([front(), (await sets())[0]]).toEqual([['now', 'Goblet Squat', 'Set 2 of 3'], 'Goblet Squat: 45x10* 35x10 35x10']);
});
it('L4 "Not done" of the opened set, then Back: the picked one, and the set waits; nothing is lost', async () => {
  await overPress(); await tap('line-dots'); await tap('line-change-set'); await typed('weight', '45'); await tap('line-not-done'); await back();
  expect([front(), (await sets())[0]]).toEqual([['now', 'Goblet Squat', 'Set 2 of 3'], 'Goblet Squat: 45x10 35x10 35x10']);
  await done(); await done(); await done(); expect((await sets())[0]).toBe('Goblet Squat: 45x10* 35x10* 35x10*');
});
it('L5 swapped away in a superset, "Not done", skipped, brought back by the list: the set is there and counts', async () => {
  world.catalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }];
  await open([{ ...ROW, sets: 2, rest: 0, superset: 'a' }, { ...PUSH, sets: 2, rest: 0, superset: 'a' }]);
  await typed('weight', '55'); await done(); await done(); await tap('line-dots'); await tap('line-swap'); await answer('Choose replacement'); await choose('Cable Row');
  await go(0); await tap('line-set-0-0'); await tap('line-not-done'); await tap('line-dots'); await tap('line-skip');
  expect(front()[1]).toBe('Cable Row'); await go(0);
  expect(front()[1]).toBe('Dumbbell Row'); await done(); expect((await sets())[0]).toBe('Dumbbell Row: 55x10*');
});
it('L6 all sets of the swapped away one "Not done", the app closed, the list: every set, and Finish sends only what is done', async () => {
  world.catalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }];
  const plan = [{ ...ROW, sets: 3, rest: 0, superset: 'a' }, { ...PUSH, sets: 3, rest: 0, superset: 'a' }];
  await open(plan); await typed('weight', '55'); await done(); await done(); await done(); await done();
  await tap('line-dots'); await tap('line-swap'); await answer('Choose replacement'); await choose('Cable Row');
  await go(0); expect(rows().length).toBe(2); await tap('line-set-0-1'); await tap('line-not-done'); await go(0); console.log('L6', rows());
  await tap('line-set-0-0'); await tap('line-not-done'); await reopen(plan); await go(0); expect(rows().length).toBe(2);
  await tap('line-set-0-1'); await done(); await tap('line-dots'); await tap('line-finish'); await tap('line-button'); await wait(100);
  expect(writes.queued.mock.calls.at(-1)[0].payload.exercises.map((e) => [e.exercise_name, e.weight_per_set, e.reps_per_set])).toEqual([['Dumbbell Row', [40], [10]], ['Push-up', [0, 0], [10, 10]]]);
});
it('L7 no clip: the keyboard goes and "Not done" is tapped at once', async () => {
  world.clip = null; await open([S(3)]); await done(); await tap('line-dots'); await tap('line-change-set'); await typed('weight', '45');
  const { Keyboard } = require('react-native'); void Keyboard;
  await tap('line-not-done', 700); const later = (await sets())[0];
  expect(later).toBe('Goblet Squat: 45x10 35x10 35x10');
});
it('L8 the same exercise twice: the opened set and the way back are of the right one, numbers stay apart', async () => {
  await open([S(3), R(2), S(3)]); await typed('weight', '50'); await done(); await go(2); await typed('weight', '60'); await done(); await go(1); await done(); await go(2);
  expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']); await typed('weight', '61'); await tap('line-dots'); await tap('line-change-set'); await typed('weight', '62'); await tap('line-button');
  expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']); await done();
  expect(await sets()).toEqual(['Goblet Squat: 50x10* 35x10 35x10', 'Dumbbell Row: 40x10* 40x10', 'Goblet Squat: 62x10* 61x10* 35x10']);
});
it('L9 the picked one is let go when its exercise moved while a done set lies over it; nothing moves with it', async () => {
  await overPress(); await tap('line-dots'); await tap('line-change-set'); await typed('weight', '45');
  await tap('line-dots'); await tap('line-all'); await tap('line-order'); await tap('line-down-0'); await tap('line-button'); await tap('line-cross');
  console.log('L9', front(), await sets()); expect((await sets()).sort()).toEqual(['Dumbbell Row: 40x10* 40x10 40x10', 'Goblet Squat: 45x10* 35x10 35x10', 'Zed Press: 20x10* 20x10*']);
});
it('L10 a hold that is picked, a done set changed over it: the whole hold is asked for again, nothing is written', async () => {
  await open([{ id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 40, sets: 3, rest: 0 }, R(3)]);
  await tap('line-button'); await wait(41000); await done(); await go(1); await done(); await go(0); await tap('line-button'); await wait(9000);
  await tap('line-dots'); await tap('line-change-set'); await tap('line-button'); expect([front(), button()]).toEqual([['now', 'Side Plank', 'Set 2 of 3'], 'Start']);
  expect((await sets())[0]).toBe('Side Plank: 0x40* 0x40 0x40');
});
it('L11 the last page came and went over a picked set with one under it: the old pick is not in front again', async () => {
  await overPress(); await tap('line-dots'); await tap('line-change-set'); await tap('line-dots'); await tap('line-finish'); expect(page()).toBe('done'); await tap('line-cross'); await answer('Keep training');
  console.log('L11', front()); expect(front()).toEqual(['now', 'Dumbbell Row', 'Set 2 of 3']);
});
it.each([0, 60, 140, 300, 499])('L12 a second tap %i ms after the page of a done set opened leaves it done; after 500 it counts', async (ms) => {
  await overPress(); await tap('line-dots'); await tap('line-change-set'); await tap('line-not-done', ms); expect((await sets())[0]).toMatch(/^Goblet Squat: 35x10\* /);
  await tap('line-not-done', 0); expect((await sets())[0]).toMatch(/^Goblet Squat: 35x10 /);
});
it('L13 over a running rest the same: the chip "Change set 1", a second tap at once', async () => {
  await open([S(3, 60), R(3)]); await tap('line-button'); expect(page()).toBe('rest'); await tap('line-change'); await tap('line-not-done', 140);
  expect((await sets())[0]).toMatch(/^Goblet Squat: 35x10\* /); await tap('line-button'); expect(page()).toBe('rest');
});
