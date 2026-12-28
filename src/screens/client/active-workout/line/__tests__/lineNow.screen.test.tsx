/**
 * LINE-NOW-M: one set at a time on the real workout screen: Done, the rest, the next set by itself; a number is typed, taken
 * from last time or asked for once; and what Home counts (RINGS-TODAY-M reads the workout saved on this phone) stays true.
 */
import { Keyboard, StyleSheet, type KeyboardEvent, type KeyboardEventName } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  PUSH, ROW, SQUAT, begin, button, end, focused, lastTime, onThisPhone, open, page, tap, told, typeIn, wait, world, writes,
} from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);

const numbers = () => screen.getByTestId('line-numbers').props.accessibilityLabel as string;
const field = (name: 'weight' | 'reps') => screen.getByTestId(`line-${name}-field`);
/** The keyboard closes: the field in use lets go. */
const close = async (name: 'weight' | 'reps') => { await fireEvent(field(name), 'blur'); await wait(300); };
const marks = async () => (await onThisPhone()).map((e) => e.sets.map((s) => s.completed));

describe('Done, the rest, the next set', () => {
  it('eight exercises with nothing but Done: every rest ends by itself, and the last page opens', async () => {
    const names = ['Goblet Squat', 'Dumbbell Row', 'Leg Press', 'Lat Pulldown', 'Face Pull', 'Hip Thrust', 'Calf Raise', 'Dead Bug'];
    await open(names.map((name, i) => ({ id: `ex-${i}`, name, weight: 20 + i, sets: 2, rest: 60 })));
    let taps = 0;
    for (const name of names) for (const set of [1, 2]) {
      expect(page()).toBe('now');
      expect([screen.getByText(`Set ${set} of 2`), screen.getByText(name)]).toHaveLength(2);
      expect(button()).toBe('Done');
      await tap('line-button');
      taps += 1;
      if (taps < 16) {
        expect(page()).toBe('rest');
        await wait(60_000);
      }
    }
    expect(page()).toBe('done');
    // What Home's ring reads: every set of every movement is marked, on this phone.
    expect((await marks()).flat()).toEqual(Array(16).fill(true));
  });

  it('a tap in the moment the rest ends by itself was meant for "Start set 2": it does not mark the set', async () => {
    await open([{ ...SQUAT, sets: 3, rest: 60 }]);
    await tap('line-button');
    await wait(60_000);
    expect(button()).toBe('Done');
    await tap('line-button', 100);
    expect([page(), !!screen.getByText('Set 2 of 3')]).toEqual(['now', true]);
    await tap('line-weight', 0);
    expect(screen.queryByTestId('line-weight-field')).toBeNull();
    expect(await marks()).toEqual([[true, false, false]]);
    await tap('line-button');
    expect(page()).toBe('rest');
  });

  it('two fast taps mark one set', async () => {
    await open([{ ...SQUAT, sets: 3, rest: 0 }]);
    await tap('line-button');
    await tap('line-button', 0);
    expect(screen.getByText('Set 2 of 3')).toBeTruthy();
    expect(await marks()).toEqual([[true, false, false]]);
  });

  it('a movement is done on this phone when its last set is, not before, and a changed set stays done', async () => {
    await open([{ ...SQUAT, rest: 30 }, ROW]);
    await tap('line-button');
    expect(await marks()).toEqual([[true, false], [false, false]]);
    await tap('line-change');
    await tap('line-weight');
    await typeIn('weight', '45');
    expect(await marks()).toEqual([[true, false], [false, false]]);
    await tap('line-button');
    await tap('line-button');
    await tap('line-button');
    const [squat, row] = await onThisPhone();
    expect(squat.sets.map((s) => [s.weight, s.completed])).toEqual([[45, true], [35, true]]);
    expect(row.sets.some((s) => s.completed)).toBe(false);
  });
});

describe('the numbers', () => {
  it('are read as one sentence, and stand in one line with their units', async () => {
    await open([SQUAT, { ...ROW, reps: 1 }]);
    expect(numbers()).toBe('35 pounds, 10 times. Change');
    expect([screen.getByText('35'), screen.getByText('lb,'), screen.getByText('10'), screen.getByText('times')]).toHaveLength(4);
    await tap('line-button');
    await tap('line-button');
    expect(numbers()).toBe('40 pounds, 1 time. Change');
    expect([screen.getByText('1'), screen.getByText('time')]).toHaveLength(2);
  });

  it('a tap opens the number keyboard with the old number selected; 37,5 is saved as 37.5 and goes on to the later sets', async () => {
    await open([{ ...SQUAT, weight: null, sets: 3, reps: 8 }]);
    await tap('line-reps');
    await tap('line-weight');
    expect(focused()).toEqual(['line-reps-field', 'line-weight-field']);
    expect(field('weight').props).toMatchObject({ keyboardType: 'decimal-pad', selectTextOnFocus: true, accessibilityLabel: 'Set 1 weight in pounds' });
    expect(screen.queryByTestId('line-numbers')).toBeNull();
    await typeIn('weight', '37,');
    expect(field('weight').props.value).toBe('37.'); // the point stays while the client types on
    await typeIn('weight', '37,5');
    expect(field('weight').props.value).toBe('37.5');
    expect(button()).toBe('Done');
    await tap('line-button');
    expect(numbers()).toBe('37.5 pounds, 8 times. Change');
    expect((await onThisPhone())[0].sets.map((s) => [s.weight, s.completed])).toEqual([[37.5, true], [37.5, false], [37.5, false]]);
  });

  it('shows the old number in the field, and only what is typed changes it', async () => {
    await open([SQUAT]);
    await tap('line-reps');
    expect(focused()).toEqual(['line-reps-field']);
    expect(field('reps').props).toMatchObject({ value: '10', keyboardType: 'number-pad', accessibilityLabel: 'Set 1 reps' });
    expect(field('weight').props.value).toBe('35');
    await typeIn('reps', '12x');
    expect(field('reps').props.value).toBe('12');
    await close('reps');
    expect(numbers()).toBe('35 pounds, 12 times. Change');
    expect(await marks()).toEqual([[false, false]]); // closing the keyboard marks nothing
  });

  it('from the weight to the count the keyboard stays: the clip and the note are away until it closes', async () => {
    await open([{ ...SQUAT, note: 'Slow on the way down.' }]);
    expect([screen.getByTestId('line-clip'), screen.getByText('Slow on the way down.')]).toHaveLength(2);
    await tap('line-weight');
    await fireEvent(field('weight'), 'focus');
    expect(screen.queryByTestId('line-clip')).toBeNull();
    expect(screen.queryByText('Slow on the way down.')).toBeNull();
    await fireEvent.press(screen.getByTestId('line-reps'));
    expect(focused()).toEqual(['line-weight-field', 'line-reps-field']);
    await fireEvent(field('weight'), 'blur');
    await fireEvent(field('reps'), 'focus');
    await wait(300);
    expect(field('reps')).toBeTruthy();
    await close('reps');
    expect([screen.getByTestId('line-clip'), screen.getByText('Slow on the way down.')]).toHaveLength(2);
  });

  it('the field that was told to come into use is the one that stays when the clip steps aside', async () => {
    await open([{ ...SQUAT, note: 'Slow on the way down.' }]);
    await tap('line-weight');
    const [field1] = told();
    await typeIn('weight', '4');
    await typeIn('weight', '40');
    expect(told()).toHaveLength(1);
    expect(field1.props.value).toBe('40'); // a field that was made anew would leave this one at 35
  });

  it.each([['goes', true], ['comes', false]])('a clip that %s while a number is typed leaves the field in use', async (_how, first) => {
    const { clip } = world;
    world.clip = first ? clip : null;
    await open([SQUAT]);
    await tap('line-weight');
    const [field1] = told();
    world.clip = first ? null : clip;
    await typeIn('weight', '4');
    await typeIn('weight', '40');
    expect([told().length, field1.props.value]).toEqual([1, '40']); // a field made anew is not in use, and leaves this one behind
  });

  it('an emptied field of a set that is done says 0, which is what is saved', async () => {
    world.history = lastTime('Goblet Squat', 30, 8);
    await open([{ ...SQUAT, rest: 60 }]);
    await wait(50);
    await tap('line-button');
    await tap('line-change');
    await tap('line-weight');
    await typeIn('weight', '');
    expect(field('weight').props).toMatchObject({ value: '', placeholder: '0' });
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 0, reps: 10, completed: true });
  });

  it('Android\'s Back puts the keyboard away and leaves the field in use: the numbers close all the same, and keep what was typed', async () => {
    const heard: Array<[KeyboardEventName, (event: KeyboardEvent) => void]> = [];
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: KeyboardEventName, tell: (event: KeyboardEvent) => void) => {
      const one: (typeof heard)[number] = [name, tell];
      heard.push(one);
      return { remove: () => { heard.splice(heard.indexOf(one), 1); } };
    }) as never);
    const keyboard = (name: KeyboardEventName) => act(async () => {
      heard.filter(([on]) => on === name).forEach(([, tell]) => tell({ duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 516, width: 393, height: 336 } } as KeyboardEvent));
    });
    await open([SQUAT]);
    await tap('line-weight');
    await keyboard('keyboardDidHide'); // the last keyboard going, not this one
    expect(field('weight')).toBeTruthy();
    await keyboard('keyboardDidShow');
    await typeIn('weight', '40');
    await keyboard('keyboardDidHide');
    expect(screen.queryByTestId('line-weight-field')).toBeNull();
    expect(numbers()).toBe('40 pounds, 10 times. Change');
    expect(screen.getByTestId('line-clip')).toBeTruthy();
  });

  it('the set after a typed one begins closed, with its own numbers', async () => {
    await open([{ ...SQUAT, sets: 2 }, ROW]);
    await tap('line-weight');
    await typeIn('weight', '50');
    await tap('line-button');
    expect(screen.queryByTestId('line-weight-field')).toBeNull();
    expect(numbers()).toBe('35 pounds, 10 times. Change');
  });
});

describe('last time', () => {
  it('a tap takes its numbers; the weight alone when the count was the same or more', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([SQUAT]);
    await wait(50);
    expect(screen.getByText('Last time 30\u00a0lb')).toBeTruthy();
    expect(screen.getByTestId('line-last').props.accessibilityLabel).toBe('Last time 30 pounds, 10 times');
    await tap('line-last');
    expect(numbers()).toBe('30 pounds, 10 times. Change');
    expect(await marks()).toEqual([[false, false]]);
  });

  it('a typed 0 is still a 0 after the dots were opened', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, weight: null }]);
    await wait(50);
    await tap('line-weight');
    await typeIn('weight', '0');
    await close('weight');
    await tap('line-dots');
    expect(page()).toBe('menu');
    await tap('line-cross');
    expect(numbers()).toBe('0 pounds, 10 times. Change');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 0, reps: 10, completed: true });
  });

  it('can be tapped while a number is typed: it takes the place of what was typed, and the keyboard closes', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await open([SQUAT]);
    await wait(50);
    await tap('line-weight');
    await typeIn('weight', '0');
    await tap('line-last');
    expect(dismiss).toHaveBeenCalled();
    expect(screen.queryByTestId('line-weight-field')).toBeNull();
    expect(numbers()).toBe('30 pounds, 10 times. Change');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 30, reps: 10, completed: true });
  });

  it('says the count too when it was less', async () => {
    world.history = lastTime('Goblet Squat', 30, 8);
    await open([SQUAT]);
    await wait(50);
    expect(screen.getByText('Last time 30\u00a0lb, 8\u00a0times')).toBeTruthy();
    await tap('line-last');
    expect(numbers()).toBe('30 pounds, 8 times. Change');
  });

  it('a tap gives only what the line names: the count stays, a typed 0 too; a weight stays when last time had none', async () => {
    world.history = [...lastTime('Goblet Squat', 30, 12), ...lastTime('Dumbbell Row', 0, 9)];
    await open([{ ...SQUAT, sets: 1 }, ROW]);
    await wait(50);
    await tap('line-reps');
    await typeIn('reps', '0');
    expect(screen.getByText('Last time 30\u00a0lb')).toBeTruthy();
    await tap('line-last');
    expect(numbers()).toBe('30 pounds, 0 times. Change');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 30, reps: 0, completed: true });
    expect(screen.getByText('Last time 9\u00a0times')).toBeTruthy();
    await tap('line-last');
    expect(numbers()).toBe('40 pounds, 9 times. Change');
  });

  it('that comes late stands in an open field that is empty, as its placeholder, and is what Done saves', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { workoutApi } = jest.requireMock('../../../../../services/api') as { workoutApi: { getAll: jest.Mock } };
    workoutApi.getAll.mockImplementationOnce(() => new Promise((yes) => { answer = yes; }));
    await open([{ ...SQUAT, weight: null }]);
    await tap('line-button');
    await act(async () => { answer({ data: lastTime('Goblet Squat', 30, 10) }); });
    await wait(50);
    expect(field('weight').props).toMatchObject({ value: '', placeholder: '30' });
    await tap('line-reps');
    expect(field('weight').props.value).toBe('30');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 30, reps: 10, completed: true });
  });

  it('a typed 0 is of one set: the same exercise later in the workout has its own numbers', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, weight: null, sets: 1 }, { ...ROW, sets: 1 }, { ...SQUAT, weight: null, sets: 1 }]);
    await wait(50);
    await tap('line-weight');
    await typeIn('weight', '0');
    await tap('line-button');
    await tap('line-button');
    expect([!!screen.queryByText('Goblet Squat'), numbers()]).toEqual([true, '30 pounds, 10 times. Change']);
    await tap('line-button');
    expect((await onThisPhone()).map((e) => e.sets[0].weight)).toEqual([0, 40, 30]);
  });

  it('body weight and seconds have their count; without a last time the line is not there', async () => {
    world.history = lastTime('Push-up', 0, 9);
    await open([PUSH, SQUAT]);
    await wait(50);
    expect(screen.getByText('Last time 9\u00a0times')).toBeTruthy();
    await tap('line-button');
    await tap('line-button');
    expect(screen.getByText('Goblet Squat')).toBeTruthy();
    expect(screen.queryByTestId('line-last')).toBeNull();
  });

  it('seconds: 40 sec, spoken 40 seconds, last time in seconds', async () => {
    world.history = lastTime('Side Plank', 0, 30, 'seconds');
    await open([{ id: 'plank', name: 'Side Plank', weight: 0, reps: 40, unit: 'seconds' }]);
    await wait(50);
    expect(numbers()).toBe('40 seconds. Change');
    expect([screen.getByText('40'), screen.getByText('sec'), screen.getByText('Last time 30\u00a0sec')]).toHaveLength(3);
  });

  it('stands in for a blank and is what Done saves, but a 0 the client typed stays a 0', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, weight: null }]);
    await wait(50);
    expect(numbers()).toBe('30 pounds, 10 times. Change');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 30, reps: 10, completed: true });
    await tap('line-weight');
    await typeIn('weight', '0');
    await close('weight');
    expect(numbers()).toBe('0 pounds, 10 times. Change');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[1]).toMatchObject({ weight: 0, reps: 10, completed: true });
  });

  it('is not offered on a set that is done', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, rest: 60 }]);
    await wait(50);
    await tap('line-button');
    await tap('line-change');
    expect(page()).toBe('now');
    expect(screen.queryByTestId('line-last')).toBeNull();
  });
});

describe('a weight nobody knows', () => {
  it('is asked for once: Add weight opens the number, the next tap is Done', async () => {
    await open([{ ...SQUAT, weight: null, sets: 1 }, ROW]);
    expect([button(), numbers()]).toEqual(['Add weight', '10 times. Change']); // no 0 lb that nobody said
    await tap('line-button');
    expect(focused()).toEqual(['line-weight-field']);
    expect(button()).toBe('Done');
    expect(await marks()).toEqual([[false], [false, false]]);
    await typeIn('weight', '55');
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 55, completed: true });
  });

  it('is asked for once too when the coach\'s weight was deleted', async () => {
    await open([{ ...SQUAT, sets: 1 }, ROW]);
    await tap('line-weight');
    expect(button()).toBe('Done');
    await typeIn('weight', '');
    expect(button()).toBe('Add weight');
    await tap('line-button');
    expect([field('weight').props.value, button()]).toEqual(['', 'Done']);
    expect(await marks()).toEqual([[false], [false, false]]);
    await tap('line-button');
    expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 0, completed: true });
  });

  it('is not asked for twice, and not for body weight; a load can still be added to it', async () => {
    await open([{ ...SQUAT, weight: null, sets: 1 }, { ...PUSH, reps: 8 }]);
    await tap('line-button');
    await tap('line-button'); // nothing typed: as today, the set is done as it is
    expect(screen.getByText('Push-up')).toBeTruthy();
    expect([numbers(), button()]).toEqual(['8 times. Change', 'Done']);
    expect(screen.queryByText('lb,')).toBeNull();
    await tap('line-reps');
    expect(focused().at(-1)).toBe('line-reps-field');
    expect(field('weight').props).toMatchObject({ value: '', placeholder: '0' });
    await typeIn('weight', '20');
    await close('reps');
    expect(numbers()).toBe('20 pounds, 8 times. Change');
  });
});

describe('the page', () => {
  it('has the coach\'s note, never the client\'s own, and no note where there is none', async () => {
    await open([{ ...SQUAT, sets: 1, note: 'Slow on the way down.' }, ROW]);
    expect(screen.getByText('Slow on the way down.')).toBeTruthy();
    await tap('line-button');
    expect(screen.getByText('Dumbbell Row')).toBeTruthy();
    expect(screen.queryByTestId('line-coach')).toBeNull();
    expect(writes.queued).not.toHaveBeenCalled();
  });

  it('without a clip the numbers take its place, one to a line; they are still one sentence, and each opens its own field', async () => {
    world.clip = null;
    await open([SQUAT]);
    expect(screen.queryByTestId('line-clip')).toBeNull();
    const size = (text: string) => StyleSheet.flatten(screen.getByText(text, { includeHiddenElements: true }).props.style).fontSize as number;
    expect([size('35'), size('10')].every((one) => one > 100)).toBe(true);
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['More', '35 pounds, 10 times. Change', 'Done']);
    await tap('line-reps');
    expect(focused()).toEqual(['line-reps-field']);
    await close('reps');
    await tap('line-weight');
    expect(focused()).toEqual(['line-reps-field', 'line-weight-field']);
    expect(size('lb,')).toBeLessThan(100); // the two fields stand in one line
  });
});
