/**
 * LO-LINE-NOW-M-1: a client in the gym, one thumb, bad signal, on the real workout screen: what is on the page is what is
 * saved, and what was put away comes back.
 */
import { Keyboard, type KeyboardEvent, type KeyboardEventName } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, screen } from '@testing-library/react-native';
import { ROW, SQUAT, begin, button, end, lastTime, onThisPhone, open, page, tap, typeIn, wait, world } from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);
const numbers = () => screen.getByTestId('line-numbers').props.accessibilityLabel as string;
const field = (name: 'weight' | 'reps') => screen.queryByTestId(`line-${name}-field`);

/** The phone's keyboard, as Android tells of it: only when it comes or goes, never when it stays for the next field. */
function phoneKeyboard() {
  const heard: Array<[KeyboardEventName, (event: KeyboardEvent) => void]> = [];
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: KeyboardEventName, tell: (event: KeyboardEvent) => void) => {
    const one: (typeof heard)[number] = [name, tell];
    heard.push(one);
    return { remove: () => { heard.splice(heard.indexOf(one), 1); } };
  }) as never);
  return (name: KeyboardEventName) => act(async () => {
    heard.filter(([on]) => on === name).forEach(([, tell]) => tell({ duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 516, width: 393, height: 336 } } as KeyboardEvent));
  });
}

describe('Android\'s Back while typing', () => {
  it('B: from the weight to the count, then Back: the numbers close, the clip and the note come back', async () => {
    const keyboard = phoneKeyboard();
    await open([{ ...SQUAT, note: 'Slow on the way down.' }]);
    await tap('line-weight');
    await keyboard('keyboardDidShow');
    await typeIn('weight', '40');
    await tap('line-reps');
    await typeIn('reps', '8');
    await keyboard('keyboardDidHide');
    await wait(300);
    expect([!!field('weight'), !!field('reps')]).toEqual([false, false]);
    expect(screen.getByText('Slow on the way down.')).toBeTruthy();
    expect(numbers()).toBe('40 pounds, 8 times. Change');
  });
});

describe('last time', () => {
  it('Q: what the line says is what a tap gives', async () => {
    world.history = lastTime('Goblet Squat', 30, 12);
    await open([SQUAT]);
    await wait(50);
    expect(screen.getByText('Last time 30\u00a0lb')).toBeTruthy();
    await tap('line-last');
    expect(numbers()).toBe('30 pounds, 10 times. Change');
  });

  it('Q: last time comes late, over a weak signal: a field that is already open stays as it was', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { workoutApi } = jest.requireMock('../../../../../services/api') as { workoutApi: { getAll: jest.Mock } };
    workoutApi.getAll.mockImplementationOnce(() => new Promise((yes) => { answer = yes; }));
    await open([{ ...SQUAT, weight: null }]);
    expect(button()).toBe('Add weight');
    await tap('line-button');
    expect(field('weight')!.props.value).toBe('');
    await act(async () => { answer({ data: lastTime('Goblet Squat', 30, 10) }); });
    await wait(50);
    expect(field('weight')!.props.value).toBe('');
  });
});

describe('a walk', () => {
  it('W: three sets, the second changed on the way, the third with its own count, no rest after the last', async () => {
    await open([{ ...SQUAT, sets: 3, rest: 60 }, { ...ROW, sets: 1, rest: 60 }]);
    await tap('line-button');
    expect(page()).toBe('rest');
    await tap('line-button');
    await tap('line-weight'); await typeIn('weight', '40'); await tap('line-button');
    await tap('line-change');
    expect(screen.getByText('Set 2 of 3')).toBeTruthy();
    await tap('line-reps'); await typeIn('reps', '9');
    // the rest ends while the set is changed: nothing jumps away under the finger
    await wait(70_000);
    expect(screen.getByText('Set 2 of 3')).toBeTruthy();
    await tap('line-button');
    expect(screen.getByText('Set 3 of 3')).toBeTruthy();
    await tap('line-reps'); await typeIn('reps', '7'); await tap('line-button');
    expect(page()).toBe('rest');
    expect(screen.getByText('Dumbbell Row, 40\u00a0lb, 10\u00a0times')).toBeTruthy();
    await wait(60_000);
    await tap('line-button');
    expect(page()).toBe('done');
    const [squat, row] = await onThisPhone();
    expect(squat.sets.map((s) => [s.weight, s.reps, s.completed])).toEqual([[35, 10, true], [40, 9, true], [35, 7, true]]);
    expect(row.sets.map((s) => [s.weight, s.reps, s.completed])).toEqual([[40, 10, true]]);
  });

  it('W: a coach\'s number deleted and nothing typed, then Done', async () => {
    await open([{ ...SQUAT, sets: 2, rest: 60 }]);
    await tap('line-weight'); await typeIn('weight', ''); await tap('line-button');
    const [squat] = await onThisPhone();
    console.log('deleted weight', JSON.stringify(squat.sets));
    await tap('line-button');
    await tap('line-reps'); await typeIn('reps', ''); await tap('line-button');
    console.log('deleted reps', JSON.stringify((await onThisPhone())[0].sets), page());
  });

  it('W: the same exercise twice, a typed 0 in the first', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([{ ...SQUAT, weight: null, sets: 1 }, { ...ROW, sets: 1 }, { ...SQUAT, weight: null, sets: 1 }]);
    await wait(50);
    await tap('line-weight'); await typeIn('weight', '0'); await tap('line-button');
    await tap('line-button');
    console.log('second of the same', numbers());
    await tap('line-button');
    console.log((await onThisPhone()).map((e) => JSON.stringify(e.sets)).join('\n'));
  });
});
