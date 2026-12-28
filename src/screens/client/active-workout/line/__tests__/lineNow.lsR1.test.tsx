/**
 * LS-LINE-NOW-M-1, round 1 of growth-project-mobile#1327: what a field says while it is empty is what "Done" saves, and
 * Android's Back closes the numbers after the client went from the weight to the count. Red at 2e9133e8.
 */
import { DeviceEventEmitter } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { PUSH, SQUAT, begin, end, lastTime, onThisPhone, open, tap, typeIn, wait, world } from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);
const field = (name: 'weight' | 'reps') => screen.getByTestId(`line-${name}-field`);
/** What a person reads in a field: what is typed, else what stands there in its place. */
const reads = (name: 'weight' | 'reps') => Number(field(name).props.value || field(name).props.placeholder);

describe('B1: an emptied field says the number that Done saves', () => {
  it('35 from the coach, 30 last time: the client deletes the weight', async () => {
    world.history = lastTime('Goblet Squat', 30, 10);
    await open([SQUAT]);
    await wait(50);
    await tap('line-weight');
    await typeIn('weight', '');
    const shown = reads('weight');
    await tap('line-button');
    const [set] = (await onThisPhone())[0].sets;
    expect({ shown, completed: set.completed }).toEqual({ shown: set.weight, completed: true });
  });

  it('20 lb hung on last time, body weight today: the client deletes the 20', async () => {
    world.history = lastTime('Push-up', 20, 8);
    await open([{ ...PUSH, weight: null, reps: 8 }]);
    await wait(50);
    await tap('line-weight');
    await typeIn('weight', '');
    const shown = reads('weight');
    await tap('line-button');
    expect({ shown }).toEqual({ shown: (await onThisPhone())[0].sets[0].weight });
  });

  it('the count is deleted', async () => {
    world.history = lastTime('Goblet Squat', 30, 8);
    await open([SQUAT]);
    await wait(50);
    await tap('line-reps');
    await typeIn('reps', '');
    const shown = reads('reps');
    await tap('line-button');
    expect({ shown }).toEqual({ shown: (await onThisPhone())[0].sets[0].reps });
  });
});

describe('B2: Android\'s Back after both numbers were typed', () => {
  it('the keyboard never went between the two fields, so Android said "did show" once: the numbers close, the note is back', async () => {
    const keyboard = (name: 'keyboardDidShow' | 'keyboardDidHide') => act(async () => {
      DeviceEventEmitter.emit(name, { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 516, width: 393, height: 336 } });
    });
    await open([{ ...SQUAT, note: 'Slow on the way down.' }]);
    await tap('line-weight');
    await fireEvent(field('weight'), 'focus');
    await keyboard('keyboardDidShow');
    await typeIn('weight', '40');
    await tap('line-reps');
    await fireEvent(field('weight'), 'blur');
    await fireEvent(field('reps'), 'focus');
    await wait(300);
    await typeIn('reps', '12');
    await keyboard('keyboardDidHide');
    await wait(300);
    expect(screen.queryByTestId('line-reps-field')).toBeNull();
    expect(screen.getByText('Slow on the way down.')).toBeTruthy();
    expect(screen.getByTestId('line-numbers').props.accessibilityLabel).toBe('40 pounds, 12 times. Change');
  });
});
