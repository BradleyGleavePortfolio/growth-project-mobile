/**
 * LINE-FIX-SET-M: a set that is done can be changed at any time in the workout (LS C1 on LINE-ON-M), on the real workout screen. The
 * way stands behind the dots; the tap that goes back to the exercise under way stays one tap.
 */
import * as library from '@testing-library/react-native';
import { screen, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { PUSH, ROW, SQUAT, answer, begin, button, choose, end, onThisPhone, open, page, reopen, tap, typeIn, wait, world, type LineRow } from '../../../../../testSupport/lineWorkout';

let backs: Array<() => boolean> = [];
beforeEach(() => {
  begin(library);
  backs = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, cb: () => boolean) => {
    backs.push(cb);
    return { remove: () => { backs = backs.filter((one) => one !== cb); } };
  }) as never);
});
afterEach(end);
/** Android's Back: the one that listens last is asked first. */
const back = () => library.act(async () => { [...backs].reverse().some((cb) => cb()); });

const three = (row: LineRow): LineRow => ({ ...row, sets: 3, rest: 60 });
const PLANK: LineRow = { id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 40, sets: 1, rest: 60 };
const A = { ...three(ROW), superset: 'a' };
const B = { ...three(PUSH), superset: 'a' };
const said = (id: string) => within(screen.getByTestId(id)).queryAllByRole('button').map((one) => (one.props.accessibilityLabel as string).replace(/\u00a0/g, ' '));
const says = (text: string) => !!screen.queryByText(text.replace(/ (lb|times|sec)/g, '\u00a0$1'));
const weights = async (at = 0) => (await onThisPhone())[at].sets.map((s) => [s.weight, s.completed]);
/** "Done", and the rest passed over. */
const doneSet = async () => { await tap('line-button'); if (page() === 'rest') await tap('line-button'); };
const typed = async (field: 'weight' | 'reps', text: string) => { await tap(`line-${field}`); await typeIn(field, text); };

it('350 typed for 35 in set 1 and seen during set 2: the dots, "Change set 1", the right number, "Done", and set 2 stands in front', async () => {
  await open([three(SQUAT), three(ROW)]);
  await typed('weight', '350');
  await doneSet();
  expect([says('Set 2 of 3'), await weights()]).toEqual([true, [[350, true], [35, false], [35, false]]]);
  await tap('line-dots');
  expect(said('line-menu').slice(1, 6)).toEqual(['How to do it', 'Swap', 'Change set 1', 'Add set', 'Remove set 2']);
  await tap('line-change-set');
  expect([page(), says('Set 1 of 3'), !!screen.queryByTestId('line-not-done'), button()]).toEqual(['now', true, true, 'Done']);
  await typed('weight', '35');
  await tap('line-button');
  expect([page(), says('Set 2 of 3'), await weights()]).toEqual(['now', true, [[35, true], [35, false], [35, false]]]);
});

it('with more than one done: its done sets with their numbers, and a tap opens the one that is wrong', async () => {
  await open([three(SQUAT), three(ROW)]);
  await typed('weight', '350');
  await doneSet();
  await typed('weight', '40');
  await doneSet();
  expect(says('Set 3 of 3')).toBe(true);
  await tap('line-dots');
  expect(said('line-menu')).toContain('Change set');
  await tap('line-change-set');
  expect([page(), said('line-sets').slice(1)]).toEqual(['sets', ['Set 1, 350 lb, 10 times', 'Set 2, 40 lb, 10 times']]);
  await tap('line-cross');
  expect([page(), says('Set 3 of 3')]).toEqual(['now', true]);
  await tap('line-dots');
  await tap('line-change-set');
  await tap('line-set-0-0');
  await typed('weight', '35');
  await tap('line-button');
  expect([says('Set 3 of 3'), await weights()]).toEqual([true, [[35, true], [40, true], [35, false]]]);
});

it('two exercises back to back: the done sets of both, also of the one that is not lit', async () => {
  await open([A, B]);
  await doneSet();
  await tap('line-dots'); // Push-up is lit, and only Dumbbell Row has a done set
  expect(said('line-menu')).toContain('Change set');
  await tap('line-change-set');
  expect(said('line-sets').slice(1)).toEqual(['Set 1, 40 lb, 10 times']);
  expect(screen.getAllByTestId('line-heading').map((one) => one.props.children)).toEqual(['Dumbbell Row']);
  await tap('line-cross');
  await doneSet();
  await tap('line-dots'); // Dumbbell Row again, round 2
  await tap('line-change-set');
  expect(screen.getAllByTestId('line-heading').map((one) => one.props.children)).toEqual(['Dumbbell Row', 'Push-up']);
  await tap('line-set-1-0');
  await typed('reps', '7');
  await tap('line-button');
  expect([page(), (await onThisPhone())[1].sets[0]]).toEqual(['pair', expect.objectContaining({ reps: 7, completed: true })]);
});

it('the usual tap: from the list the exercise under way opens at its next set, as before', async () => {
  await open([three(SQUAT), three(ROW)]);
  await doneSet();
  await tap('line-dots');
  await tap('line-all');
  await tap('line-entry-0');
  expect([page(), says('Set 2 of 3')]).toEqual(['now', true]);
});

it('an exercise left half done for another: the list goes to its next set, and from there to the one that is wrong', async () => {
  await open([three(SQUAT), three(ROW)]);
  await doneSet();
  await tap('line-dots');
  await tap('line-all');
  await tap('line-entry-1');
  expect(says('Dumbbell Row')).toBe(true);
  await tap('line-dots');
  expect(screen.queryByTestId('line-change-set')).toBeNull(); // nothing of Dumbbell Row is done
  await tap('line-all');
  await tap('line-entry-0');
  await tap('line-dots');
  await tap('line-change-set');
  await typed('reps', '9');
  await tap('line-button');
  expect((await onThisPhone())[0].sets[0]).toEqual(expect.objectContaining({ reps: 9, completed: true }));
});

it('one of the two was skipped after a set: that set can be changed, and it stays skipped', async () => {
  await open([A, B]);
  await doneSet(); // Dumbbell Row, round 1
  await doneSet(); // Push-up, round 1
  await tap('line-dots');
  await tap('line-skip'); // Dumbbell Row
  await tap('line-dots');
  await tap('line-change-set');
  await tap('line-set-0-0');
  await typed('reps', '9');
  await tap('line-button');
  const [row] = await onThisPhone();
  expect([row.skipped, row.sets.map((s) => [s.reps, s.completed])]).toEqual([true, [[9, true], [10, false], [10, false]]]);
  expect(says('Push-up')).toBe(true);
});

it('"Not done" on a set reached this way puts it in front again', async () => {
  await open([three(SQUAT), three(ROW)]);
  await doneSet();
  await tap('line-dots');
  await tap('line-change-set');
  await tap('line-not-done');
  expect([page(), says('Set 1 of 3'), button(), (await onThisPhone())[0].sets.map((s) => s.completed)]).toEqual(['now', true, 'Done', [false, false, false]]);
});

it('stands there only when there is another set to change', async () => {
  await open([three(SQUAT), three(ROW)]);
  const offered = async () => { await tap('line-dots'); const is = !!screen.queryByTestId('line-change-set'); await tap('line-cross'); return is; };
  expect(await offered()).toBe(false);
  await tap('line-button');
  expect([page(), await offered()]).toEqual(['rest', true]);
  await tap('line-change'); // set 1 itself, the only one that is done
  expect(await offered()).toBe(false);
});

it('while the rest runs, and after the app was closed', async () => {
  const rows = [three(SQUAT), three(ROW)];
  await open(rows);
  await tap('line-button');
  await wait(9_000);
  await tap('line-dots');
  await tap('line-change-set');
  await typed('reps', '8');
  await tap('line-button');
  expect([page(), (await onThisPhone())[0].sets[0].reps]).toEqual(['rest', 8]);
  await reopen(rows);
  await tap('line-dots');
  await tap('line-change-set');
  expect(says('Set 1 of 3')).toBe(true);
});

it('"Add set" after a hold that was stopped early asks for the coach\'s seconds, not for the ones held', async () => {
  await open([PLANK, three(ROW)]);
  await tap('line-button');
  await wait(9_000);
  await tap('line-button');
  await tap('line-change'); // from Rest, over the hold that was stopped
  await tap('line-dots');
  await tap('line-add-set');
  expect([says('Set 2 of 2'), button(), says('40'), (await onThisPhone())[0].sets.map((s) => [s.reps, s.completed])]).toEqual([true, 'Start', true, [[10, true], [40, false]]]);
});

it('swapped away in a superset, and its old set "Not done": the list still leads to that set, and "Done" marks it again', async () => {
  world.catalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }];
  await open([A, B]);
  await typed('weight', '55');
  await doneSet(); // Dumbbell Row, round 1
  await doneSet(); // Push-up, round 1
  await tap('line-dots');
  await tap('line-swap'); // Dumbbell Row
  await answer('Choose replacement');
  await choose('Cable Row');
  const old = async () => { await tap('line-dots'); await tap('line-all'); await tap('line-entry-0'); return [page(), said('line-sets').slice(1)]; };
  expect(await old()).toEqual(['sets', ['Set 1, 55 lb, 10 times']]);
  await tap('line-set-0-0');
  await tap('line-not-done');
  await back();
  expect(says('Cable Row')).toBe(true); // the workout goes on without it
  await tap('line-dots');
  await tap('line-change-set'); // from the dots only what is done
  expect(said('line-sets').slice(1)).toEqual(['Set 1, 10 times']);
  await tap('line-cross');
  expect(await old()).toEqual(['sets', ['Set 1, 55 lb, 10 times']]);
  await tap('line-set-0-0');
  await tap('line-button');
  expect((await onThisPhone())[0].sets.map((s) => [s.weight, s.reps, s.completed])).toEqual([[55, 10, true]]);
});

it('everything else is done, and that old set is in front: a look at another one leads back to it, and its "Done" to the last page', async () => {
  world.catalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }];
  await open([{ ...A, sets: 1 }, { ...B, sets: 1 }]);
  await doneSet(); // Dumbbell Row
  await tap('line-dots'); // Push-up is lit
  await tap('line-change-set');
  await tap('line-set-0-0');
  await tap('line-dots');
  await tap('line-swap');
  await answer('Choose replacement');
  await choose('Cable Row');
  await tap('line-button'); // "Add weight"
  await typeIn('weight', '30');
  await doneSet();
  await doneSet();
  expect(page()).toBe('done');
  await tap('line-cross');
  await answer('Keep training');
  await tap('line-dots');
  await tap('line-all');
  await tap('line-entry-0');
  await tap('line-set-0-0');
  await tap('line-not-done');
  await tap('line-dots');
  await tap('line-change-set');
  await tap('line-set-2-0');
  expect([says('Push-up'), !!screen.queryByTestId('line-not-done')]).toEqual([true, true]);
  await tap('line-button');
  expect([page(), says('Dumbbell Row'), !!screen.queryByTestId('line-not-done')]).toEqual(['pair', true, false]);
  await tap('line-button');
  expect([page(), (await onThisPhone()).map((e) => e.sets.every((one) => one.completed))]).toEqual(['done', [true, true, true]]);
});

it('a second tap within half a second lands on "Not done" of the page that opened: the set stays done', async () => {
  await open([A, B]);
  await doneSet();
  await doneSet();
  await tap('line-dots');
  await tap('line-change-set');
  await tap('line-set-1-0');
  await tap('line-not-done', 140);
  await tap('line-not-done', 340);
  expect((await onThisPhone())[1].sets[0].completed).toBe(true);
  await tap('line-not-done', 0); // more than half a second later it does what it says
  expect((await onThisPhone())[1].sets[0].completed).toBe(false);
});

describe('two exercises in turn: a set changed over the one the client went to by the list', () => {
  const PRESS = { ...three(SQUAT), id: 'zz-press', name: 'Zed Press', sets: 1 };
  /** Goblet Squat 1, the rack is taken, Dumbbell Row 1, and back to the squat by the list, its set 2 half typed. */
  const inTurn = async (press = false) => {
    await open([three(SQUAT), three(ROW), ...(press ? [PRESS] : [])]);
    await typed('weight', '350');
    await doneSet();
    if (press) { await go(2); await doneSet(); }
    await go(1);
    await doneSet();
    await go(0);
    await typed('weight', '45');
  };
  const go = async (entry: number) => { await tap('line-dots'); await tap('line-all'); await tap(`line-entry-${entry}`); };
  const front = () => [page(), ['Goblet Squat', 'Dumbbell Row', 'Zed Press'].find(says), ['Set 1 of 3', 'Set 2 of 3', 'Set 3 of 3', 'Set 1 of 2', 'Set 2 of 2', 'Set 1 of 1'].find(says)];
  const UNDER_WAY = ['now', 'Goblet Squat', 'Set 2 of 3'];

  it('"Change set 1", "Done": the squat is in front again, with what was typed there', async () => {
    await inTurn();
    await tap('line-dots');
    await tap('line-change-set');
    await typed('weight', '35');
    await tap('line-button');
    expect([front(), await weights()]).toEqual([UNDER_WAY, [[35, true], [45, false], [35, false]]]);
    // Done here is Done as ever: the rest, and then the squat goes on.
    await doneSet();
    expect(front()).toEqual(['now', 'Goblet Squat', 'Set 3 of 3']);
  });

  it('the same with Android\'s Back, once; a second one leaves the set that was picked, as before', async () => {
    await inTurn();
    await tap('line-dots');
    await tap('line-change-set');
    await back();
    expect(front()).toEqual(UNDER_WAY);
    await back();
    expect(front()).toEqual(['now', 'Dumbbell Row', 'Set 2 of 3']);
    // From one to do to another one to do: Back goes to the next set of the workout, not from one to the other.
    await go(0);
    await go(1);
    await back();
    expect(front()).toEqual(['now', 'Dumbbell Row', 'Set 2 of 3']);
  });

  it('two sets looked at one after the other, one by the list: still the squat', async () => {
    await inTurn(true);
    await tap('line-dots');
    await tap('line-change-set'); // Goblet Squat 1
    await go(2); // Zed Press is done: the page of its sets
    await tap('line-set-2-0');
    expect(front()).toEqual(['now', 'Zed Press', 'Set 1 of 1']);
    await tap('line-button');
    expect(front()).toEqual(UNDER_WAY);
  });

  it('over a rest that still runs: the squat, not the rest', async () => {
    await open([three(SQUAT), three(ROW)]);
    await doneSet();
    await go(1);
    await tap('line-button');
    expect(page()).toBe('rest');
    await go(0);
    await tap('line-dots');
    await tap('line-change-set');
    await tap('line-button');
    expect(front()).toEqual(UNDER_WAY);
  });

  it('the set opened over it is removed: the one under way moved up, and it is the one in front', async () => {
    await inTurn();
    await tap('line-dots');
    await tap('line-change-set');
    await tap('line-dots');
    await tap('line-remove-set');
    await answer('Remove');
    expect([front(), await weights()]).toEqual([['now', 'Goblet Squat', 'Set 1 of 2'], [[45, false], [35, false]]]);
    await back(); // it is one set, so one Back leaves it
    expect(front()).toEqual(['now', 'Dumbbell Row', 'Set 2 of 3']);
  });

  it('one of two done sets is removed: "Done" on the other leads to the one under way, in its new place', async () => {
    await inTurn();
    await doneSet(); // Goblet Squat 2
    await go(1);
    await doneSet(); // Dumbbell Row 2
    await go(0); // Goblet Squat 3
    await tap('line-dots');
    await tap('line-change-set');
    await tap('line-set-0-0');
    await tap('line-dots');
    await tap('line-remove-set');
    await answer('Remove');
    expect(front()).toEqual(['now', 'Goblet Squat', 'Set 1 of 2']); // done, 45 lb
    await tap('line-button');
    expect([front(), await weights()]).toEqual([['now', 'Goblet Squat', 'Set 2 of 2'], [[45, true], [35, false]]]);
  });

  it('"Not done" and "Done" on it is a set done like any other: the rest, and what comes after it', async () => {
    await inTurn();
    await tap('line-dots');
    await tap('line-change-set');
    await tap('line-not-done');
    await tap('line-button');
    expect(page()).toBe('rest');
    await tap('line-button');
    expect(front()).toEqual(UNDER_WAY);
  });
});
