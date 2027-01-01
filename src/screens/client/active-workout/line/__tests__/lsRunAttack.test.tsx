// LS 1419, red at 76f688251: the run's 28 min and 3.1 miles are not in what Finish saves.
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { SQUAT, begin, end, open, page, tap, wait, writes } from '../../../../../testSupport/lineWorkout';

const RUN = { id: 'seed:cardio-008', name: 'Outdoor Run', sets: 3 };
const question = () => screen.queryByTestId('run-question')?.props.children as string;
const type = async (text: string) => { await fireEvent.changeText(screen.getByTestId('run-number'), text); };
const sent = () => (writes.queued.mock.calls.at(-1)?.[0] as { payload: { exercises: Array<{ exercise_name: string }> } } | undefined)?.payload.exercises;

beforeEach(() => begin(library));
afterEach(end);

it('a run with its time and its way given is saved, also when the workout is finished from the dots at the last question', async () => {
  await open([{ ...SQUAT, sets: 1 }, RUN], true);
  expect(page()).toBe('now');
  await tap('line-button');
  expect(question()).toBe('When?');
  await tap('run-answer-now');
  await wait(28 * 60_000);
  await tap('run-stop');
  await type('3.1');
  await tap('line-button');
  expect(question()).toBe('How did it feel?');
  await tap('line-dots');
  await tap('line-finish');
  await tap('line-button');
  await wait(50);
  expect(sent()!.map((e) => e.exercise_name)).toEqual(['Goblet Squat', 'Outdoor Run']);
});
