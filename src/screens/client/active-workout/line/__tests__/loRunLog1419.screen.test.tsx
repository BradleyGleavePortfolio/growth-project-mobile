/**
 * RUN-LOG part 2: a run that has its numbers, or whose clock runs, is not thrown away without a word when the person ends the
 * workout from the dots. "It is kept from the first number on" (the drawing "Question by question", rule 6).
 */
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { SQUAT, asked, begin, end, open, page, tap, wait, writes } from '../../../../../testSupport/lineWorkout';

const RUN = { id: 'seed:cardio-008', name: 'Outdoor Run', sets: 3 };
const type = async (text: string) => { await fireEvent.changeText(screen.getByTestId('run-number'), text); await tap('line-button'); };
const sent = () => (writes.queued.mock.calls.at(-1)?.[0] as { payload: { exercises: Array<{ exercise_name: string }> } } | undefined)?.payload.exercises.map((e) => e.exercise_name);

beforeEach(() => begin(library));
afterEach(end);

it('28 min and 3.1 miles were given, only the feeling is open: "Finish workout" keeps the run', async () => {
  await open([{ ...SQUAT, sets: 1 }, RUN], true);
  await tap('line-button');
  await tap('run-answer-done');
  await type('28');
  await type('3.1');
  expect(screen.getByTestId('run-question').props.children).toBe('How did it feel?');
  await tap('line-dots');
  await tap('line-finish');
  expect(page()).toBe('done');
  await tap('line-button');
  expect(asked()).toEqual([]);
  expect(sent()).toEqual(['Goblet Squat', 'Outdoor Run']);
});

it('the clock ran for 28 minutes: "Finish workout" keeps the run, or asks', async () => {
  await open([{ ...SQUAT, sets: 1 }, RUN], true);
  await tap('line-button');
  await tap('run-answer-now');
  await wait(28 * 60_000);
  await tap('line-dots');
  await tap('line-finish');
  const said = asked().length;
  if (!said) await tap('line-button');
  expect(said > 0 || sent()?.includes('Outdoor Run')).toBe(true);
});
