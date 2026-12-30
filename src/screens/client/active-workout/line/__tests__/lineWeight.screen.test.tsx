/**
 * LINE-WEIGHT-CARRY-M: a number that stands in front of the client does not change by itself: not when last time's numbers
 * arrive late, not after the app was closed and opened again. On the real workout screen, from what the phone kept.
 */
import * as library from '@testing-library/react-native';
import { screen } from '@testing-library/react-native';
import { ROW, SQUAT, answer, begin, button, choose, end, lastTime, onThisPhone, open, page, reopen, tap, typeIn, wait, world, writes, type LineRow } from '../../../../../testSupport/lineWorkout';
import { workoutApi } from '../../../../../services/api';

beforeEach(() => begin(library));
afterEach(end);

/** No weight from the coach, no rest: what a set shows is typed, carried or last time's. */
const free = (sets: number, more: Partial<LineRow> = {}): LineRow => ({ ...SQUAT, weight: null, sets, rest: 0, ...more });
const says = (text: string) => !!screen.queryByText(text.replace(/ (lb|times|sec)/g, '\u00a0$1'));
const numbers = () => (screen.getByTestId('line-numbers').props.accessibilityLabel as string).replace(/\u00a0/g, ' ').replace('. Change', '');
const weights = async (at = 0) => (await onThisPhone())[at].sets.map((s) => `${s.weight}${s.completed ? '*' : ''}`).join(' ');
/** The number keyboard for one number, whether the set has one yet ("Add weight") or not. */
const typed = async (field: 'weight' | 'reps', text: string) => { await tap(screen.queryByTestId(`line-${field}`) ? `line-${field}` : 'line-button'); await typeIn(field, text); };
/** The keyboard is put away. */
const away = async () => { await library.fireEvent(screen.getByTestId('line-weight-field'), 'blur'); await wait(200); };
const menu = async (row: string) => { await tap('line-dots'); await tap(row); };
/** By the list of exercises: the next set to do of one, or, when all of it is done, one of its sets. */
const go = async (entry: number, set = 0) => { await menu('line-all'); await tap(`line-entry-${entry}`); if (page() === 'sets') await tap(`line-set-${entry}-${set}`); };
/** Last time's workout is still on its way, on a slow signal; the returned call lets it arrive. */
const slow = () => {
  let arrive: (value: unknown) => void = () => undefined;
  (workoutApi.getAll as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => { arrive = resolve; }));
  return () => library.act(async () => { arrive({ data: world.history }); });
};
/** What goes out: the client's own log, and what the coach reads. */
const sent = async () => {
  await menu('line-finish');
  await tap('line-button');
  await wait(100);
  const { payload, assignment } = writes.queued.mock.calls.at(-1)![0] as { payload: { exercises: Array<{ weight_per_set: number[]; reps_per_set: number[] }> }; assignment: { input: { completion_payload: { exercises: Array<{ sets: object[] }> } } } };
  return { log: payload.exercises, coach: assignment.input.completion_payload.exercises };
};

describe('the weight the client chose stands', () => {
  /** Four sets, last time had three with 40: 60 typed in set 1 goes on to set 4 alone, and set 4 moves up to a place last time had. */
  const sixty = async (plan: LineRow[]) => {
    world.history = lastTime('Goblet Squat', 40, 10);
    await open(plan);
    await typed('weight', '60');
    await tap('line-button');
    expect(await weights()).toBe('60* 0 0 60');
  };

  it.each<[string, () => Promise<void>, string]>([
    ['a set removed', () => menu('line-remove-set'), '60* 0 60'],
    ['a set removed and one added', async () => { await menu('line-remove-set'); await menu('line-add-set'); }, '60* 0 60 60'],
    ['the set the weight came from removed', async () => { await menu('line-change-set'); await menu('line-remove-set'); await answer('Remove'); }, '0 0 60'],
    ['a set removed and the other exercise swapped', async () => {
      await menu('line-remove-set');
      await go(1);
      await menu('line-swap');
      await choose('Cable Row');
      await go(0);
    }, '60* 0 60'],
  ])('%s, the app closed and opened again: 60 is still there', async (_name, act, kept) => {
    const plan = [free(4), { ...ROW, sets: 2 }];
    world.catalog = [{ id: 'row', name: 'Cable Row', muscle: 'back', equipment: 'cable' }];
    await sixty(plan);
    await act();
    expect(await weights()).toBe(kept);
    await reopen(plan);
    expect(await weights()).toBe(kept);
    for (const own of kept.split(' ')) if (own === '0') await tap('line-button'); // nothing chosen there: last time's own
    expect([numbers(), says('Last time 40 lb')]).toEqual(['60 pounds, 10 times', true]);
    await tap('line-button');
    expect(await weights()).toBe(kept.replace(/\b0\b/g, '40*').replace(/60(?!\*)/, '60*'));
  });

  it('last time\'s numbers arrive after the first set is done: 60 stays in front, and one tap takes last time\'s', async () => {
    world.history = lastTime('Goblet Squat', 40, 10);
    const arrive = slow();
    await open([free(3)]);
    await typed('weight', '60');
    await tap('line-button');
    expect([numbers(), says('Last time 40 lb')]).toEqual(['60 pounds, 10 times', false]);
    await arrive();
    expect([numbers(), says('Last time 40 lb'), await weights()]).toEqual(['60 pounds, 10 times', true, '60* 60 60']);
    await tap('line-button');
    expect(await weights()).toBe('60* 60* 60');
    await tap('line-last');
    expect([numbers(), await weights()]).toEqual(['40 pounds, 10 times', '60* 60* 40']);
  });

  it('closed and opened again on a slow signal: 60 stays, and a correction of set 1 still moves on to it', async () => {
    world.history = lastTime('Goblet Squat', 40, 10);
    const never = slow();
    await open([free(3)]);
    await typed('weight', '600');
    await tap('line-button');
    const arrive = slow();
    await reopen([free(3)]);
    await arrive();
    await never();
    expect([numbers(), await weights()]).toEqual(['600 pounds, 10 times', '600* 600 600']);
    await menu('line-change-set');
    await typed('weight', '60');
    await tap('line-button');
    expect([numbers(), await weights()]).toEqual(['60 pounds, 10 times', '60* 60 60']);
  });

  it('nothing chosen yet: last time\'s own number is offered, also after 60 in set 1 and after opening again', async () => {
    const plan = [free(4)];
    await sixty(plan);
    expect(numbers()).toBe('40 pounds, 10 times');
    await reopen(plan);
    expect([numbers(), await weights()]).toEqual(['40 pounds, 10 times', '60* 0 0 60']);
  });
});

describe('a 0 the client typed is a number', () => {
  it('closed and opened again: it stands, "Done" saves it, and "Not done" does not bring last time\'s back', async () => {
    world.history = lastTime('Goblet Squat', 40, 10);
    await open([free(2)]);
    await typed('weight', '0');
    await away();
    const before = numbers();
    expect(before).toBe('0 pounds, 10 times');
    await reopen([free(2)]);
    expect(numbers()).toBe(before);
    await tap('line-button');
    expect(await weights()).toBe('0* 0');
    await reopen([free(2)]);
    await menu('line-change-set');
    await tap('line-not-done');
    expect(numbers()).toBe(before);
    await tap('line-button');
    expect(await weights()).toBe('0* 0');
  });

  it('the field emptied again: nothing stands there, and last time\'s is offered as before', async () => {
    world.history = lastTime('Goblet Squat', 40, 10);
    await open([free(2)]);
    await typed('weight', '0');
    await typeIn('weight', '');
    await away();
    expect(numbers()).toBe('40 pounds, 10 times');
    await reopen([free(2)]);
    expect(numbers()).toBe('40 pounds, 10 times');
  });

  it('the weight of a set that is done does not go over it', async () => {
    await open([free(3)]);
    await typed('weight', '60');
    await tap('line-button');
    await typed('weight', '0');
    await tap('line-button');
    await menu('line-change-set');
    if (page() === 'sets') await tap('line-set-0-1');
    await tap('line-not-done');
    await menu('line-change-set');
    await tap('line-not-done');
    await tap('line-button');
    expect(await weights()).toBe('60* 0 60');
  });

  it('a set added after it has it too, where last time had a set', async () => {
    world.history = lastTime('Goblet Squat', 40, 10);
    await open([free(2)]);
    await tap('line-button');
    await typed('weight', '0');
    await menu('line-add-set');
    await tap('line-button');
    expect([says('Set 3 of 3'), numbers()]).toEqual([true, '0 pounds, 10 times']);
    await tap('line-button');
    expect(await weights()).toBe('40* 0* 0*');
  });

  it('it moves up with its set, also after opening again', async () => {
    world.history = lastTime('Goblet Squat', 40, 10);
    await open([free(3)]);
    await tap('line-button');
    await typed('weight', '0');
    await menu('line-change-set');
    await menu('line-remove-set');
    await answer('Remove');
    expect(numbers()).toBe('0 pounds, 10 times');
    await reopen([free(3)]);
    expect(numbers()).toBe('0 pounds, 10 times');
    await tap('line-button');
    expect([numbers(), await weights()]).toEqual(['40 pounds, 10 times', '0* 0']);
  });
});

it('no done set and no number that goes out changes when the app is closed and opened again, last time\'s numbers late too', async () => {
  const plan = [free(6), { ...ROW, weight: null, sets: 3, rest: 0 }];
  /** Typed, carried, last time's own and a typed 0 are done; two that carry the 60 are still open, one where last time had a set. */
  const train = async () => {
    world.history = [...lastTime('Goblet Squat', 40, 8), ...lastTime('Dumbbell Row', 30, 8)];
    await open(plan);
    await typed('weight', '60');
    await typed('reps', '12');
    await tap('line-button');
    await menu('line-remove-set');
    await menu('line-remove-set');
    await tap('line-button');
    await go(1);
    await typed('weight', '0');
    await tap('line-button');
    await tap('line-button');
    const all = (await onThisPhone()).map((e) => e.sets.map((s) => `${s.weight}x${s.reps}${s.completed ? '*' : ''}`).join(' '));
    expect(all).toEqual(['60x12* 60x10* 60x10 60x10', '0x10* 30x10* 0x10']);
  };
  await train();
  const here = await onThisPhone();
  const whole = await sent();
  expect(whole.log).toMatchObject([{ weight_per_set: [60, 60], reps_per_set: [12, 10] }, { weight_per_set: [0, 30], reps_per_set: [10, 10] }]);
  await end();
  begin(library);
  await train();
  for (let i = 0; i < 3; i += 1) {
    const arrive = slow();
    await reopen(plan);
    await arrive();
  }
  expect(await onThisPhone()).toEqual(here);
  const again = await sent();
  expect(again).toEqual(whole);
  expect(JSON.stringify(again)).not.toMatch(/typed0|carriedFrom/);
});

describe('a second quick tap', () => {
  /** The coach's 35, last time 30: 45 is typed and done, and then it was not done after all. */
  const undone = async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, sets: 2, rest: 0 }]);
    await typed('weight', '45');
    await tap('line-button');
    await menu('line-change-set');
    await tap('line-not-done');
  };

  it.each([60, 140, 300, 480])('on "Not done", after %i ms: "Last time 30 lb" has come up in its place and takes nothing', async (ms) => {
    await undone();
    await tap('line-last', ms);
    expect([numbers(), await weights()]).toEqual(['45 pounds, 10 times', '45 35']);
  });

  it('half a second later a tap on it takes last time\'s, as before', async () => {
    await undone();
    await tap('line-last', 520);
    expect([numbers(), await weights()]).toEqual(['30 pounds, 10 times', '30 35']);
  });

  it('on a set in the list: its page has just opened, and "Last time" takes nothing', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, sets: 2, rest: 0 }]);
    await typed('weight', '45');
    await go(0);
    await tap('line-last', 140);
    expect([numbers(), await weights()]).toEqual(['45 pounds, 10 times', '45 35']);
  });
});

describe('the last set of an exercise, opened over what stood in front, is removed', () => {
  const front = () => [page(), ...['Goblet Squat', 'Dumbbell Row', 'Zed Press'].filter((name) => screen.queryByRole('header', { name })), screen.queryAllByText(/^Set \d of \d$/)[0]?.props.children];
  const removeLast = async () => { await menu('line-remove-set'); await answer('Remove'); };

  it('the set that was picked is in front again, and "Done" of a changed set leads there too', async () => {
    await open([{ ...SQUAT, sets: 3, rest: 0 }, { ...ROW, sets: 3, rest: 0 }, { id: 'zz-press', name: 'Zed Press', weight: 20, sets: 2, rest: 0 }]);
    await tap('line-button');
    await go(2);
    await tap('line-button');
    await tap('line-button');
    await go(1);
    await tap('line-button'); // the row is under way
    await go(0);
    expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']);
    await go(2, 1);
    await removeLast();
    expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']);
    await menu('line-change-set');
    await tap('line-button');
    expect(front()).toEqual(['now', 'Goblet Squat', 'Set 2 of 3']);
  });

  it('a rest that still runs is in front again, as after "Done"', async () => {
    await open([{ ...SQUAT, sets: 2, rest: 60 }, { ...ROW, sets: 2, rest: 60 }]);
    for (let i = 0; i < 3; i += 1) await tap('line-button'); // both sets of the squat
    await tap('line-change');
    await menu('line-change-set');
    await tap('line-not-done');
    await tap('line-button'); // the first one is the one done last now
    expect(page()).toBe('rest');
    await tap('line-change');
    await menu('line-change-set');
    expect(says('Set 2 of 2')).toBe(true);
    await removeLast();
    expect([page(), await weights()]).toEqual(['rest', '35*']);
  });
});
