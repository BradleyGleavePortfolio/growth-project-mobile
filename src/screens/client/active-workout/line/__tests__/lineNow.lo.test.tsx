/**
 * LO-LINE-NOW-M-1 on growth-project-mobile#1327: a client in the gym with one thumb and a weak signal, on the real workout
 * screen. B1 is red at 2e9133e8 until it is mended; C1 and C2 are named in the audit and red too; the walk is green.
 */
import { Keyboard, type KeyboardEvent, type KeyboardEventName } from 'react-native';
import * as library from '@testing-library/react-native';
import { act, screen } from '@testing-library/react-native';
import { ROW, SQUAT, begin, button, end, lastTime, onThisPhone, open, page, tap, typeIn, wait, world } from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);
const numbers = () => screen.getByTestId('line-numbers').props.accessibilityLabel as string;
const field = (name: 'weight' | 'reps') => screen.queryByTestId(`line-${name}-field`);
/** Which fields stand on the page, as words: an element itself is too large to print when a case is red. */
const fields = () => (['weight', 'reps'] as const).filter((name) => !!field(name));

/** The phone's keyboard, as Android tells of it: only when it comes or goes, never when it stays for the next field (ReactRootView.checkForKeyboardEvents). */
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

it('B1: from the weight to the count, then Android\'s Back: the numbers close, the clip and the note come back', async () => {
  const keyboard = phoneKeyboard();
  await open([{ ...SQUAT, note: 'Slow on the way down.' }]);
  await tap('line-weight');
  await keyboard('keyboardDidShow');
  await typeIn('weight', '40');
  await tap('line-reps');
  await typeIn('reps', '8');
  await keyboard('keyboardDidHide');
  await wait(300);
  expect(fields()).toEqual([]);
  expect([!!screen.queryByText('Slow on the way down.'), !!screen.queryByTestId('line-clip'), numbers()]).toEqual([true, true, '40 pounds, 8 times. Change']);
});

it('C1: "Last time" says every number a tap on it changes', async () => {
  world.history = lastTime('Goblet Squat', 30, 12);
  await open([SQUAT]);
  await wait(50);
  const said = String(screen.getByText(/^Last time/).props.children);
  await tap('line-last');
  // Today's count is 10. Either the line says 12, or the count stays.
  expect(said.includes('12') || numbers() === '30 pounds, 10 times. Change').toBe(true);
});

it('C2: last time comes late, over a weak signal: a field that is already open is not filled behind the cursor', async () => {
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

it('a walk: the second set changed over its rest, the rest ends meanwhile, the third with its own count, the next exercise, the end', async () => {
  await open([{ ...SQUAT, sets: 3, rest: 60 }, { ...ROW, sets: 1, rest: 60 }]);
  await tap('line-button');
  expect(page()).toBe('rest');
  await tap('line-button');
  await tap('line-weight'); await typeIn('weight', '40'); await tap('line-button');
  await tap('line-change');
  await tap('line-reps'); await typeIn('reps', '9');
  await wait(70_000);
  expect(screen.getByText('Set 2 of 3')).toBeTruthy(); // nothing goes away under the finger
  await tap('line-button');
  expect(screen.getByText('Set 3 of 3')).toBeTruthy();
  await tap('line-reps'); await typeIn('reps', '7'); await tap('line-button');
  expect([page(), !!screen.getByText('Dumbbell Row, 40\u00a0lb, 10\u00a0times')]).toEqual(['rest', true]);
  await wait(60_000);
  await tap('line-button');
  expect(page()).toBe('done');
  expect((await onThisPhone()).map((e) => e.sets.map((s) => [s.weight, s.reps, s.completed]))).toEqual([
    [[35, 10, true], [40, 9, true], [35, 7, true]], [[40, 10, true]],
  ]);
});
