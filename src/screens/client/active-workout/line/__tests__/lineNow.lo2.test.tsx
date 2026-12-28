/** LO-LINE-NOW-M-1, round 2 of growth-project-mobile#1327: what the mends of round 1 could have broken. */
import { Keyboard, type KeyboardEvent, type KeyboardEventName } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, screen } from '@testing-library/react-native';
import { PUSH, SQUAT, begin, button, end, lastTime, onThisPhone, open, tap, told, typeIn, wait, world } from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);
const numbers = () => screen.getByTestId('line-numbers').props.accessibilityLabel as string;
const field = (name: 'weight' | 'reps') => screen.getByTestId(`line-${name}-field`);
const fields = () => (['weight', 'reps'] as const).filter((name) => !!screen.queryByTestId(`line-${name}-field`));

it('the coach\'s weight deleted, "Add weight": the same field stays in use, and one more tap saves what is typed then', async () => {
  await open([{ ...SQUAT, sets: 1 }, PUSH]);
  await tap('line-weight');
  await typeIn('weight', '');
  await tap('line-button');
  await wait(300);
  expect([told().length, fields(), button()]).toEqual([1, ['weight', 'reps'], 'Done']);
  await typeIn('weight', '30');
  await tap('line-button');
  expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 30, reps: 10, completed: true });
});

it('both numbers emptied: the fields say last time\'s, and "Last time" gives the same', async () => {
  world.history = lastTime('Goblet Squat', 30, 8);
  await open([{ ...SQUAT, sets: 1 }, PUSH]);
  await wait(50);
  await tap('line-weight');
  await typeIn('weight', '0');
  await tap('line-reps');
  await typeIn('reps', '');
  expect([field('weight').props.value, field('reps').props.value, field('reps').props.placeholder]).toEqual(['0', '', '8']);
  await tap('line-last');
  await tap('line-button');
  const [set] = (await onThisPhone())[0].sets;
  expect([set.reps, set.completed]).toEqual([8, true]);
  expect(set.weight).toBe(30);
});

it('last time comes late while a number is typed: what is typed stays and is saved', async () => {
  let answer: (value: unknown) => void = () => undefined;
  const { workoutApi } = jest.requireMock('../../../../../services/api') as { workoutApi: { getAll: jest.Mock } };
  workoutApi.getAll.mockImplementationOnce(() => new Promise((yes) => { answer = yes; }));
  await open([{ ...SQUAT, weight: null, sets: 1 }, PUSH]);
  await tap('line-button');
  await typeIn('weight', '4');
  await act(async () => { answer({ data: lastTime('Goblet Squat', 30, 10) }); });
  await wait(50);
  expect(field('weight').props.value).toBe('4');
  await typeIn('weight', '45');
  await tap('line-button');
  expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 45, reps: 10, completed: true });
});

it('a load hung on body weight stays when "Last time" names a count alone', async () => {
  world.history = lastTime('Push-up', 0, 9);
  await open([{ ...PUSH, reps: 12, sets: 1 }, SQUAT]);
  await wait(50);
  await tap('line-reps');
  await typeIn('weight', '20');
  await tap('line-last');
  expect(numbers()).toBe('20 pounds, 9 times. Change');
  await tap('line-button');
  expect((await onThisPhone())[0].sets[0]).toMatchObject({ weight: 20, reps: 9, completed: true });
});

it('Android\'s Back closes the numbers each time, not the first time only', async () => {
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
  for (const [first, then] of [['weight', 'reps'], ['reps', 'weight']] as const) {
    await tap(`line-${first}`);
    await keyboard('keyboardDidHide'); // a late word of the keyboard that went before
    expect(fields()).toHaveLength(2);
    await keyboard('keyboardDidShow');
    await tap(`line-${then}`);
    await keyboard('keyboardDidHide');
    expect(fields()).toEqual([]);
  }
  expect(heard.filter(([name]) => name.startsWith('keyboardDid'))).toHaveLength(0);
});

it('the same exercise twice, back to back: a typed 0 of the second is not of the first, and stays with its set', async () => {
  world.history = lastTime('Goblet Squat', 30, 10);
  await open([{ ...SQUAT, weight: null, sets: 1, rest: 60 }, { ...SQUAT, weight: null, sets: 2, rest: 60 }]);
  await wait(50);
  await tap('line-button');
  await wait(60_000);
  await tap('line-weight');
  await typeIn('weight', '0');
  await tap('line-button');
  await tap('line-change');
  await tap('line-weight');
  expect(field('weight').props.value).toBe('0');
  await tap('line-button');
  expect((await onThisPhone()).map((e) => e.sets[0].weight)).toEqual([30, 0]);
});
