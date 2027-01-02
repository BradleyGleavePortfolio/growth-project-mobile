/**
 * RUN-LOG-M: a run inside a workout of one's own, on the real workout page: it is asked as a run, nobody asks for "times" of
 * it; what the coach planned stays as the coach wrote it; a workout left open in an app before this asks the questions too.
 */
import * as library from '@testing-library/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { SQUAT, answer, asked, begin, end, onThisPhone, open, page, reopen, tap, wait, world, writes } from '../../../../../testSupport/lineWorkout';
import { endRuns } from '../../runExercise';
import { loggedWorkoutEditPayload, loggedWorkoutExercises, type LoggedWorkout } from '../../sessionQuality';

const RUN = { id: 'seed:cardio-008', name: 'Outdoor Run', sets: 3 };
const question = () => screen.getByTestId('run-question').props.children as string;
const type = async (text: string) => { await fireEvent.changeText(screen.getByTestId('run-number'), text); };
const sent = () => (writes.queued.mock.calls.at(-1)![0] as { payload: { exercises: unknown[] } }).payload.exercises;

beforeEach(() => begin(library));
afterEach(end);

it('is asked as a run, comes back after the app was closed, and is saved with its numbers and no sets of ten', async () => {
  await open([RUN, { ...SQUAT, sets: 1 }], true);
  expect([page(), question()]).toEqual(['', 'When?']);
  expect(screen.getAllByTestId(/^run-answer-/).map((one) => one.props.accessibilityLabel)).toEqual(['I am starting now', 'I just finished']);
  await tap('run-answer-done');
  await type('28');
  await tap('line-button');
  await reopen([RUN, { ...SQUAT, sets: 1 }], true);
  expect(question()).toBe('How far?');
  await type('3.1');
  await tap('line-button');
  await tap('run-answer-6');
  expect(page()).toBe('now');
  await tap('line-button');
  await tap('line-button');
  expect(sent()).toMatchObject([
    { exercise_name: 'Outdoor Run', sets_completed: 1, reps_per_set: [], weight_per_set: [], rpe: 6, duration_seconds: 1680, distance_meters: 4988.97 },
    { exercise_name: 'Goblet Squat', reps_per_set: [10] },
  ]);
});

it('the clock runs in the workout too, and the dots stay', async () => {
  await open([RUN], true);
  await tap('run-answer-now');
  await wait(60_000);
  expect(screen.getByTestId('run-clock-face').props.children).toBe('1:00');
  await tap('line-dots');
  expect(page()).toBe('menu');
  await tap('line-cross');
  await tap('run-stop');
  expect(question()).toBe('How far?');
});

describe('"Finish workout" from the dots', () => {
  const finish = async () => { await tap('line-dots'); await tap('line-finish'); expect(page()).toBe('done'); };

  it('keeps a run that has its numbers, when only the feeling is open', async () => {
    await open([{ ...SQUAT, sets: 1 }, RUN], true);
    await tap('line-button');
    await tap('run-answer-done');
    await type('28');
    await tap('line-button');
    await type('3.1');
    await tap('line-button');
    expect(question()).toBe('How did it feel?');
    await finish();
    expect(screen.getByText('2 sets')).toBeTruthy();
    await tap('line-button');
    expect(sent()).toMatchObject([{ exercise_name: 'Goblet Squat' }, { exercise_name: 'Outdoor Run', sets_completed: 1, duration_seconds: 1680, distance_meters: 4988.97 }]);
    expect(sent()[1]).not.toHaveProperty('rpe');
  });

  it('stops a clock that runs: its time is the run\'s, also when the run is the whole workout', async () => {
    await open([RUN], true);
    await tap('run-answer-now');
    await wait(28 * 60_000);
    await finish();
    expect(asked()).toEqual([]);
    // Back from the last page the questions go on where they were.
    await tap('line-cross');
    await answer('Keep training');
    expect(question()).toBe('How far?');
    await type('3.1');
    await tap('line-button');
    await wait(5 * 60_000);
    await finish();
    await tap('line-button');
    expect(sent()).toMatchObject([{ exercise_name: 'Outdoor Run', duration_seconds: expect.any(Number), distance_meters: 4988.97 }]);
    expect(Math.round((sent()[0] as { duration_seconds: number }).duration_seconds / 60)).toBe(28);
  });

  it('a done run whose clock was let run on again keeps its time; what was skipped stays skipped', () => {
    const clock = { startedAt: 1000, pausedMs: 0 };
    const done = { exerciseId: 'r', exerciseName: 'Outdoor Run', sets: [{ weight: 0, reps: 0, completed: true, doneOrder: 4 }], run: { kind: 'Outdoor Run', when: 'now' as const, clock, meters: 5000 } };
    const [run, skipped] = endRuns([done, { ...done, sets: [{ weight: 0, reps: 0, completed: false }], skipped: true as const }], 61_000);
    expect(run).toMatchObject({ sets: [{ completed: true, doneOrder: 4 }], run: { seconds: 60, meters: 5000, clock: { stoppedAt: 61_000 } } });
    expect(skipped).toMatchObject({ sets: [{ completed: false }], run: { clock } });
  });

  it('a run without a number is left out, as a set that was not done', async () => {
    await open([{ ...SQUAT, sets: 1 }, RUN], true);
    await tap('line-button');
    await tap('run-answer-done');
    await finish();
    expect(screen.getByText('1 of 2 sets')).toBeTruthy();
    await tap('line-button');
    expect(sent()).toMatchObject([{ exercise_name: 'Goblet Squat' }]);
    expect(sent()).toHaveLength(1);
  });
});

it('a run of the coach\'s plan stays as the coach wrote it', async () => {
  await open([RUN]);
  expect(page()).toBe('now');
  expect(screen.queryByTestId('run-question')).toBeNull();
});

it('a workout left open in an app before this, with "times" of a run, opens the questions', async () => {
  const times = { weight: 0, reps: 10, completed: false };
  world.saved = { isStale: false, session: {
    version: 1, startedAtMs: Date.now() - 60_000, updatedAtMs: Date.now(), routineName: 'Quick Workout', exercisesJson: '[]', idempotencyKey: 'k', workoutNotes: '',
    sessionExercises: [{ exerciseId: 'seed:cardio-008', exerciseName: 'Outdoor Run', muscleGroup: 'cardio', restSec: 60, sets: [times, times, times] }],
  } };
  await open([], true);
  expect(question()).toBe('When?');
  expect((await onThisPhone())[0].sets).toHaveLength(1);
});

it('a corrected workout keeps the run\'s numbers, also when its note goes; another number in the note is taken', () => {
  const saved = (extra: object): LoggedWorkout => ({ id: 'w', workout_name: 'Mine', notes: '', duration_minutes: 50, exercises: [
    { exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, reps_per_set: [], weight_per_set: [], notes: '3.1 miles, 28 min', ...extra } as never] });
  const numbers = (workout: LoggedWorkout, notes: string) => {
    const [e] = loggedWorkoutEditPayload(workout, loggedWorkoutExercises(workout).map((one) => ({ ...one, notes })), '').exercises;
    return [e.duration_seconds, e.distance_meters, e.reps_per_set];
  };
  const exact = saved({ duration_seconds: 1693, distance_meters: 4990 });
  expect(numbers(exact, '3.1 miles, 28 min')).toEqual([1693, 4990, []]);
  expect(numbers(exact, '')).toEqual([1693, 4990, []]);
  expect(numbers(exact, '3.1 miles, 30 min')).toEqual([1800, 4990, []]);
  expect(numbers(saved({}), '3.1 miles, 28 min')).toEqual([1680, 4988.97, []]);
});
