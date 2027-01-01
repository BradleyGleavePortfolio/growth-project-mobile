/**
 * FREE-WORKOUT: a workout of the client's own that nothing plans, the way a person goes: exercises picked as they come, sets one
 * by one with no number made up, any order, and an end when the client says so.
 */
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { begin, button, end, lastTime, onThisPhone, open, page, reopen, answer, asked, tap, typeIn, wait, world, writes, away } from '../../../../../testSupport/lineWorkout';
import { PICKER_ROWS, exerciseByName } from '../../../../../utils/workout/exerciseSearch';
import { workoutBuilderApi } from '../../../../../api/workoutBuilderApi';

beforeEach(() => begin(library));
afterEach(end);

const idOf = (name: string) => exerciseByName(PICKER_ROWS, name)!.id;
/** Types a name and ticks the exercise. */
const tick = async (name: string) => {
  await fireEvent.changeText(screen.getByTestId('line-search'), name);
  await fireEvent.press(screen.getByTestId(`line-pick-${idOf(name)}`));
};
const second = () => screen.getByTestId('line-second').props.accessibilityLabel as string;
const says = (...words: string[]) => words.forEach((one) => expect(screen.getAllByText(one).length).toBeGreaterThan(0));
/** One set: its numbers, and Done. */
const set = async (reps: string, weight?: string) => {
  await tap('line-button');
  if (weight !== undefined) { await typeIn('weight', weight); await tap('line-button'); }
  await typeIn('reps', reps);
  expect(button()).toBe('Done');
  await tap('line-button');
};
type Sent = { clientKey: string; sessionName: string; assignment: unknown; payload: { workout_name: string; exercises: Array<{ exercise_name: string; sets_completed: number; reps_per_set: number[]; weight_per_set: number[] }> } };
const queued = () => (writes.queued.mock.calls.at(-1)![0] as Sent);
const sent = () => queued().payload.exercises.map((e) => [e.exercise_name, e.reps_per_set, e.weight_per_set]);

it('three exercises with 2, 4 and 1 sets: picked in one go, and no number that nobody typed', async () => {
  await open([], true);
  expect(page()).toBe('add-page');
  says('Add an exercise');
  expect(screen.queryByTestId('line-button')).toBeNull();
  await tick('Pull Up');
  await tick('Push Up');
  await tick('Barbell Curl');
  expect(button()).toBe('Add 3 exercises');
  await tap('line-button');

  expect([page(), button()]).toEqual(['now', 'Log this set']);
  says('Set 1', 'Pull Up');
  expect(screen.queryByText(/ of /)).toBeNull();
  expect(screen.getByTestId('line-numbers', { includeHiddenElements: true }).props.accessibilityLabel).toBe('No number yet. Change');
  await set('8');
  expect([page(), button(), second()]).toEqual(['rest', 'One more set', 'Next exercise']);
  says('Pull Up, 8\u00a0times', '1\u00a0set done');

  await tap('line-button');
  says('Set 2', 'Pull Up');
  expect(button()).toBe('Done');
  await tap('line-button');
  await tap('line-second');
  says('Set 1', 'Push Up');
  await set('12');
  for (const _ of [2, 3, 4]) { await tap('line-button'); await tap('line-button'); }
  says('4\u00a0sets done');
  await tap('line-second');
  says('Set 1', 'Barbell Curl');
  // It takes a weight: that is asked for first, then the count.
  await tap('line-button');
  await typeIn('weight', '30');
  expect(button()).toBe('Next');
  await tap('line-button');
  await typeIn('reps', '10');
  await tap('line-button');

  expect(page()).toBe('rest');
  await tap('line-finish-top');
  expect([page(), button()]).toEqual(['free-done', 'Save workout']);
  says('All done', '7\u00a0sets', 'Pull Up', '2\u00a0sets', '4\u00a0sets', '1\u00a0set');
  await tap('line-button');
  expect(sent()).toEqual([['Pull Up', [8, 8], [0, 0]], ['Push Up', [12, 12, 12, 12], [0, 0, 0, 0]], ['Barbell Curl', [10], [30]]]);
  expect(queued().assignment).toBeNull();
});

it('last time is a hint, and one tap takes it', async () => {
  world.history = lastTime('Goblet Squat', 35, 7);
  await open([], true);
  says('Last used', 'Last time 35\u00a0lb, 7\u00a0times');
  await fireEvent.press(screen.getByTestId(`line-pick-${idOf('Goblet Squat')}`));
  expect(button()).toBe('Add 1 exercise');
  await tap('line-button');
  expect(button()).toBe('Log this set');
  says('Last time 35\u00a0lb, 7\u00a0times');
  await tap('line-last');
  expect(button()).toBe('Done');
  await tap('line-button');
  expect((await onThisPhone())[0].sets).toMatchObject([{ weight: 35, reps: 7, completed: true }]);
});

it('a number without a last time stays away: an empty field, and Done only with something in it', async () => {
  await open([], true);
  await tick('Pull Up');
  await tap('line-button');
  const figure = screen.getByText('00', { includeHiddenElements: true });
  expect(StyleSheet.flatten(figure.props.style).opacity).toBe(0);
  await tap('line-button');
  const field = screen.getByTestId('line-reps-field');
  expect([field.props.value, field.props.placeholder, button()]).toEqual(['', '', 'Done']);
  await tap('line-button');
  expect(page()).toBe('now');
  await typeIn('reps', '6');
  await tap('line-button');
  expect(page()).toBe('rest');
});

it('the rest starts by itself, can be passed, and the two ways stay when it is over', async () => {
  await open([], true);
  await tick('Pull Up');
  await tap('line-button');
  await set('5');
  says('1:00');
  away(61_000);
  await wait(1000);
  expect([page(), button(), second()]).toEqual(['rest', 'One more set', 'Next exercise']);
  expect(screen.queryByText('0:00')).toBeNull();
  says('1\u00a0set done', 'Pull Up');
  await tap('line-button');
  says('Set 2');
  await tap('line-button');
  says('1:00');
  // With nothing that waits, "Next exercise" is the page to add one; its cross leads back.
  await tap('line-second');
  expect(page()).toBe('add-page');
  await tap('line-cross');
  expect(page()).toBe('rest');
});

it('any order: one more set of an earlier exercise, one in the middle, one taken out', async () => {
  await open([], true);
  await tick('Pull Up');
  await tick('Push Up');
  await tap('line-button');
  await set('5');
  await tap('line-second');
  await set('9');
  // Back to the first one.
  await tap('line-dots');
  await tap('line-all');
  await tap('line-entry-0');
  expect([page(), button()]).toEqual(['sets', 'One more set']);
  await tap('line-button');
  says('Set 2', 'Pull Up');
  await tap('line-button');
  // One in the middle, done at once.
  await tap('line-dots');
  await tap('line-add');
  await tick('Plank');
  await tap('line-button');
  says('Set 1', 'Plank');
  await set('30');
  expect((await onThisPhone()).map((e) => [e.exerciseName, e.sets.length])).toEqual([['Pull Up', 2], ['Plank', 1], ['Push Up', 1]]);
  await tap('line-dots');
  await tap('line-remove');
  expect(asked().at(-1)).toBe('Remove Plank?');
  await answer('Remove');
  expect((await onThisPhone()).map((e) => e.exerciseName)).toEqual(['Pull Up', 'Push Up']);
});

it('the app is closed in the middle: every set is there, with the two ways on', async () => {
  await open([], true);
  await tick('Pull Up');
  await tick('Push Up');
  await tap('line-button');
  await set('5');
  await tap('line-button');
  await reopen([], true);
  expect([page(), button(), second()]).toEqual(['rest', 'One more set', 'Next exercise']);
  // The second set that was open is that one more set, not a third.
  await tap('line-button');
  says('Set 2', 'Pull Up');
  await tap('line-button');
  await tap('line-second');
  says('Set 1', 'Push Up');
  await tap('line-finish-top');
  await tap('line-button');
  expect(sent()).toEqual([['Pull Up', [5, 5], [0, 0]]]);
});

it('no signal: kept on the phone, and the page says so', async () => {
  world.server = (_body, { onError }) => onError(new Error('Network Error'));
  await open([], true);
  await tick('Pull Up');
  await tap('line-button');
  await set('5');
  await tap('line-finish-top');
  await tap('line-button');
  await wait(20);
  expect([page(), button()]).toEqual(['done', 'Try again']);
  says('Not sent yet', 'Your sets are safe on this phone. They are sent when the connection is back, or you can try now.');
  expect(sent()).toEqual([['Pull Up', [5], [0]]]);
});

describe('the last page', () => {
  const finished = async () => {
    await open([], true);
    await tick('Pull Up');
    await tick('Goblet Squat');
    await tap('line-button');
    await set('5');
    await tap('line-second');
    await set('8', '40');
    await tap('line-finish-top');
  };
  const weekday = () => new Date().toLocaleDateString('en-US', { weekday: 'long' });

  it('a name of its own: the day and the muscles; the client\'s words win', async () => {
    await finished();
    const field = () => screen.getByTestId('line-name-field').props;
    expect([field().value, field().placeholder]).toEqual(['', `${weekday()}, back and legs`]);
    await fireEvent.changeText(screen.getByTestId('line-name-field'), 'Garage day ');
    await tap('line-button');
    expect([queued().payload.workout_name, queued().sessionName]).toEqual(['Garage day', 'Garage day']);
  });

  it('with no name typed it is saved under its own', async () => {
    await finished();
    await tap('line-button');
    expect(queued().payload.workout_name).toBe(`${weekday()}, back and legs`);
  });

  it('"Save as a routine": what was done, as it was done; without an answer it says so and can be tapped again', async () => {
    await finished();
    world.routine.mockRejectedValueOnce(new Error('Network Error'));
    await tap('line-save-routine');
    says('The routine was not saved. Try again');
    await tap('line-save-routine');
    says('Saved as a routine');
    expect(world.routine.mock.calls.at(-1)![0]).toMatchObject({
      name: `${weekday()}, back and legs`,
      exercises: [{ exercise_name: 'Pull Up', default_sets: 1, default_reps: 5, order_index: 0 }, { exercise_name: 'Goblet Squat', default_sets: 1, default_reps: 8, order_index: 1 }],
    });
  });
});

it('with a coach it is the client\'s own: no planned workout is completed by it', async () => {
  world.server = (_body, { onSuccess }) => onSuccess({ id: 'saved' });
  await open([], true);
  await tick('Pull Up');
  await tap('line-button');
  await set('5');
  await tap('line-finish-top');
  await tap('line-button');
  await wait(20);
  expect(queued().assignment).toBeNull();
  expect(JSON.stringify(queued().payload)).not.toMatch(/plan_assignment_id|plan_order/);
  expect(workoutBuilderApi.completeMyAssignment).not.toHaveBeenCalled();
});
