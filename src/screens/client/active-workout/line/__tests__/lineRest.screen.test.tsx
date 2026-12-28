/**
 * LINE-NOW-M: the rest between two sets on the real workout screen. The time is the engine's, from the phone's clock: 30
 * seconds more move its end and the alert of a locked phone, a set that is changed meanwhile does not stop it, and a phone
 * that was away longer than the rest comes back to the next set.
 */
import * as library from '@testing-library/react-native';
import { screen } from '@testing-library/react-native';
import {
  PUSH, ROW, SQUAT, away, begin, button, end, lastTime, move, onThisPhone, open, page, tap, typeIn, wait, world, writes,
} from '../../../../../testSupport/lineWorkout';

beforeEach(() => begin(library));
afterEach(end);

const THREE = { ...SQUAT, sets: 3, rest: 60 };

it('says the time, what comes next, and the two things that can be done', async () => {
  await open([THREE]);
  await tap('line-button');
  expect(page()).toBe('rest');
  expect([screen.getByText('1:00'), screen.getByText('Goblet Squat, 35\u00a0lb, 10\u00a0times'), button()]).toHaveLength(3);
  expect(button()).toBe('Start set 2');
  expect([screen.getByText('+30 sec'), screen.getByText('Change set 1')]).toHaveLength(2);
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['More', 'Add 30 seconds to rest timer', 'Change set 1', 'Start set 2']);
  await wait(19_000);
  expect(screen.getByText('0:41')).toBeTruthy();
});

it('the button ends the rest at once, and 0:00 does by itself', async () => {
  await open([THREE]);
  await tap('line-button');
  await tap('line-button');
  expect([page(), !!screen.getByText('Set 2 of 3')]).toEqual(['now', true]);
  await tap('line-button');
  await wait(59_000);
  expect(page()).toBe('rest');
  await wait(1_000);
  expect([page(), !!screen.getByText('Set 3 of 3')]).toEqual(['now', true]);
});

it('30 seconds more move the end, and the alert of a phone that is put away', async () => {
  await open([THREE]);
  await tap('line-button');
  await wait(10_000);
  await tap('line-add', 0);
  expect(screen.getByText('1:20')).toBeTruthy();
  await move('background');
  expect(writes.alerts).toHaveBeenCalledTimes(1);
  expect(writes.alerts.mock.calls[0][0]).toMatchObject({ trigger: { seconds: 80 }, content: { body: 'Rest over. Next: Goblet Squat, set 2.', data: { type: 'rest_over' } } });
});

it('changing the set just done keeps the clock: Done goes back to the running rest', async () => {
  await open([THREE]);
  await tap('line-button');
  await wait(10_000);
  await tap('line-change', 0);
  expect([page(), button(), !!screen.getByText('Set 1 of 3')]).toEqual(['now', 'Done', true]);
  await tap('line-weight');
  await typeIn('weight', '45');
  await wait(9_000);
  await tap('line-button', 0);
  expect(page()).toBe('rest');
  expect(screen.getByText('0:40')).toBeTruthy();
  const [{ sets }] = await onThisPhone();
  expect(sets.map((s) => [s.weight, s.completed])).toEqual([[45, true], [35, false], [35, false]]);
});

it('back after five minutes: the next set, not a rest', async () => {
  await open([THREE]);
  await tap('line-button');
  await move('background');
  away(5 * 60_000);
  await move('active');
  expect([page(), !!screen.getByText('Set 2 of 3')]).toEqual(['now', true]);
});

it('before the next exercise: its name and its numbers, and set 1', async () => {
  world.history = lastTime('Dumbbell Row', 30, 12);
  await open([{ ...SQUAT, sets: 1, rest: 60 }, { ...ROW, weight: null, rest: 60, sets: 1 }, { ...PUSH, reps: 8 }]);
  await wait(50);
  await tap('line-button');
  expect([screen.getByText('Dumbbell Row, 30\u00a0lb, 10\u00a0times'), button()].at(-1)).toBe('Start set 1');
  await tap('line-button');
  await tap('line-button');
  expect(screen.getByText('Push-up, 8\u00a0times')).toBeTruthy(); // body weight has no pounds
});

it('a rest of 0 has no page', async () => {
  await open([{ ...THREE, rest: 0 }]);
  await tap('line-button');
  expect([page(), !!screen.getByText('Set 2 of 3')]).toEqual(['now', true]);
});

it('the clip of what comes next stands over its line; without one the line stands alone', async () => {
  await open([THREE]);
  await tap('line-button');
  expect(screen.getByTestId('line-clip')).toBeTruthy();
  world.clip = null;
  await wait(1_000);
  expect(screen.queryByTestId('line-clip')).toBeNull();
  expect(screen.getByText('Goblet Squat, 35\u00a0lb, 10\u00a0times')).toBeTruthy();
});

it('a weight nobody knows is not said as 0 lb', async () => {
  await open([{ ...THREE, weight: null, sets: 1 }, { ...ROW, weight: null }]);
  await tap('line-button');
  await tap('line-button');
  expect(screen.getByText('Dumbbell Row, 10\u00a0times')).toBeTruthy();
});
