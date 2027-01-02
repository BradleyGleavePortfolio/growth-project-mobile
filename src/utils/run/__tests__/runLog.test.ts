/** RUN-LOG-M: the numbers, the words and the saved form of a run, and the clock that is the time since its start. */
import { formatLoggedSets } from '../../workout/workoutLogging';
import {
  MORE_KINDS, RUN_KINDS, farText, halfHoursOf, hourText, lastHalfHours, longText, paceText, readRun, readRunExercise, readWords, runKind, runPayload, runSentence,
  toMeters, unitFor, type LoggedRunRow, type Run, type SavedRun,
} from '../runLog';
import { clockSeconds, goesOn, nextStep, paused, runOf, whenAnswer, withAnswer, type RunAnswers, type Step } from '../runAnswers';

const run = RUN_KINDS[0];
const began = new Date(2027, 0, 1, 18, 30).getTime();
const now = new Date(2027, 0, 1, 21, 12).getTime();
const jan1: Run = { kind: run, day: '2027-01-01', began, seconds: 1680, meters: toMeters(3.1, 'mi'), felt: 6, words: '' };

describe('the numbers', () => {
  it('reads back what two numbers say: a slipped point is plain to see', () => {
    expect(paceText(run, 1680, toMeters(3.1, 'mi'), 'mi')).toBe('9:02 a mile');
    expect(paceText(run, 1680, toMeters(31, 'mi'), 'mi')).toBe('0:54 a mile');
    expect(paceText(run, 1500, toMeters(5, 'km'), 'km')).toBe('5:00 a km');
    expect(paceText(RUN_KINDS[3], 3600, toMeters(14.2, 'mi'), 'mi')).toBe('14.2 miles an hour');
    expect(paceText(RUN_KINDS[5], 1200, toMeters(1000, 'yd'), 'yd')).toBe('2:00 for 100 yards');
    expect(paceText(RUN_KINDS[4], 480, 2000, 'm')).toBe('2:00 for 500 meters');
    expect(paceText(run, 1680, null, 'mi')).toBe('');
  });
  it('miles, or kilometers by the setting; a pool in yards or meters, a rowing machine in meters', () => {
    expect(['road', 'pool', 'machine'].map((way) => [unitFor({ way } as never, 'imperial'), unitFor({ way } as never, 'metric')])).toEqual([['mi', 'km'], ['yd', 'm'], ['m', 'm']]);
    expect([farText(toMeters(3.1, 'mi'), 'mi'), farText(toMeters(1, 'mi'), 'mi'), farText(toMeters(1650, 'yd'), 'yd'), farText(5000, 'km')]).toEqual(['3.1 miles', '1 mile', '1,650 yards', '5 km']);
    expect([longText(1680), longText(3900), longText(7200), longText(40)]).toEqual(['28 min', '1 h 5 min', '2 h', '40 sec']);
  });
});

it('every exercise of our list with a way and a time is a kind, and nothing that is counted is one', () => {
  expect([...RUN_KINDS, ...MORE_KINDS].map(({ exercise }) => runKind(exercise)?.exercise)).toEqual([...RUN_KINDS, ...MORE_KINDS].map(({ exercise }) => exercise));
  expect(runKind('outdoor run')).toBe(run);
  expect(['Barbell Bench Press', 'Plank', 'Jump Rope', '', undefined].map(runKind)).toEqual(Array(5).fill(undefined));
});

describe('saved', () => {
  const body = runPayload(jan1, 'imperial');
  it('one exercise, one set, nothing counted; the numbers in the new fields and in words', () => {
    expect(body).toEqual({
      date: '2027-01-01', started_at: new Date(began).toISOString(), workout_name: 'Outdoor run, 3.1 miles, 28 min', workout_type: 'cardio', duration_minutes: 28, notes: '',
      exercises: [{
        exercise_name: 'Outdoor Run', muscle_group: 'cardio', sets_completed: 1, reps_per_set: [], weight_per_set: [], rpe: 6,
        notes: '3.1 miles, 28 min, began 6:30 pm', duration_seconds: 1680, distance_meters: 4988.97,
      }],
    });
  });
  it('versions 11 and 12 read it without "times"', () => {
    const [exercise] = body.exercises as never[];
    expect(formatLoggedSets(exercise)).toBe('1 set');
  });
  it('is read again from the fields, and from its words where a server keeps none', () => {
    const row = { id: 'w1', created_at: new Date(2027, 0, 1, 21, 13).toISOString(), ...body, date: '2027-01-01T00:00:00.000Z' } as never;
    expect(readRun(row)).toEqual({ ...jan1, id: 'w1', key: null, beganAt: '6:30 pm', writtenAt: '9:13 pm' });
    const [{ duration_seconds: _s, distance_meters: _m, ...words }] = body.exercises as Array<Record<string, unknown>>;
    const old = { ...(row as object), started_at: undefined, exercises: [words] };
    expect(readRun(old as never)).toEqual({ ...jan1, id: 'w1', key: null, beganAt: '6:30 pm', writtenAt: null });
  });
  it('the coach reads the clock where it was run', () => {
    // 6:30 pm in a place five hours behind UTC, read on a phone anywhere.
    const row = {
      id: 'w1', date: '2027-01-01', started_at: '2027-01-01T23:30:00.000Z', created_at: '2027-01-02T02:13:00.000Z',
      exercises: [{ exercise_name: 'Outdoor Run', sets_completed: 1, reps_per_set: [], weight_per_set: [], notes: '3.1 miles, 28 min, began 6:30 pm' }],
    };
    expect(readRun(row)).toMatchObject({ beganAt: '6:30 pm', writtenAt: '9:13 pm' });
  });
  it('only the time is known, or nothing but that it was: a whole entry', () => {
    const walk = { ...jan1, kind: RUN_KINDS[2], seconds: 2100, meters: null, felt: null };
    expect(runPayload(walk, 'imperial')).toMatchObject({ workout_name: 'Walk, 35 min', exercises: [{ notes: '35 min, began 6:30 pm' }] });
    const none = runPayload({ ...walk, seconds: null, began: null }, 'imperial');
    expect(none).toMatchObject({ workout_name: 'Walk', started_at: null, exercises: [{ notes: '', sets_completed: 1 }] });
    expect(none).not.toHaveProperty('duration_minutes');
    expect(readRun({ id: 'w', ...none } as never)).toMatchObject({ kind: RUN_KINDS[2], seconds: null, meters: null, began: null });
  });
  it('a workout with sets is none, and neither is a run that was counted in "times"', () => {
    const set = { exercise_name: 'Outdoor Run', sets_completed: 3, reps_per_set: [10, 10, 10], weight_per_set: [0, 0, 0] };
    expect(readRunExercise(set)).toBeNull();
    expect(readRunExercise({ exercise_name: 'Outdoor Run', sets_completed: 1, reps_per_set: [], weight_per_set: [], plan_assignment_id: 'a' })).toBeNull();
    expect(readRun({ id: 'w', date: '2027-01-01', exercises: [set] })).toBeNull();
    expect(readRun({ id: 'w', date: '2027-01-01', exercises: (body.exercises as never[]).concat(set as never) })).toBeNull();
  });
  it("the client's own words behind the numbers stay words", () => {
    expect(readWords('3.1 miles, 28 min, began 6:30 pm. Windy, 2 miles uphill')).toEqual({ meters: toMeters(3.1, 'mi'), seconds: 1680, beganAt: '6:30 pm', note: 'Windy, 2 miles uphill' });
    expect(readWords('1,650 yards, 1 h 5 min')).toMatchObject({ meters: toMeters(1650, 'yd'), seconds: 3900, beganAt: null });
    expect(readWords('28 minutes of pain')).toEqual({ meters: null, seconds: null, beganAt: null, note: '28 minutes of pain' });
  });
  it('what was written to the run in a workout is its words: read, and sent again after one answer was changed', () => {
    const note = 'Left knee hurt from mile 2.';
    const row = (notes: string): LoggedRunRow => ({ id: 'w', date: '2027-01-01', notes, exercises: [{ ...(body.exercises as object[])[0], notes: `3.1 miles, 28 min, began 6:30 pm. ${note}` }] });
    const again = (run: SavedRun) => readRun({ id: 'w', ...runPayload({ ...run, meters: 5000 }, 'imperial') } as LoggedRunRow);
    expect(readRun(row(''))!.words).toBe(note);
    expect(again(readRun(row(''))!)).toMatchObject({ meters: 5000, words: note });
    expect(again(readRun(row('Short on time'))!)!.words).toBe(`Short on time\n${note}`);
    // Longer than the server takes for a whole workout: none of it is cut, and nothing is refused.
    const long = runPayload({ ...jan1, words: 'a'.repeat(1900) + 'b'.repeat(900) }, 'imperial') as { notes: string; exercises: Array<{ notes: string }> };
    expect([long.notes.length, long.exercises[0].notes]).toEqual([2000, `3.1 miles, 28 min, began 6:30 pm. ${'b'.repeat(800)}`]);
  });
  it('the sentence of the coach', () => {
    expect(runSentence(jan1, 'imperial')).toBe('3.1 miles in 28 min, 9:02 a mile');
    expect(runSentence({ ...jan1, meters: null }, 'imperial')).toBe('28 min');
  });
});

describe('only half hours that can be true', () => {
  it('28 min that were over by 9:12 pm began at 8:30 pm at the latest', () => {
    expect(lastHalfHours(now, null)[0]).toBe(new Date(2027, 0, 1, 21, 0).getTime());
    expect(lastHalfHours(now, 1680).map((at) => hourText(at))).toEqual(['8:30 pm', '8:00 pm', '7:30 pm', '7:00 pm', '6:30 pm', '6:00 pm', '5:30 pm', '5:00 pm', '4:30 pm']);
    const today = halfHoursOf('2027-01-01', now, 1680).flatMap(({ hours }) => hours);
    expect(today).toHaveLength(42);
    expect(today.every((at) => at + 1680_000 <= now)).toBe(true);
    expect(halfHoursOf('2026-12-31', now, 1680).map(({ part, hours }) => [part, hours.length])).toEqual([['Morning', 14], ['Afternoon', 12], ['Evening', 12], ['Night', 10]]);
  });
  it('a longer run takes back an hour that it has made impossible', () => {
    const a: RunAnswers = { kind: 'Outdoor Run', when: 'earlier', seconds: 1680, hour: { day: '2027-01-01', began: new Date(2027, 0, 1, 20, 30).getTime() } };
    expect(withAnswer(a, { seconds: 1800 }, now).hour).toBeDefined();
    const longer = withAnswer(a, { seconds: 3600 }, now);
    expect(longer.hour).toBeUndefined();
    expect(nextStep(longer)).toBe('hour');
  });
});

describe('the questions', () => {
  const walk = (answers: Array<Partial<RunAnswers>>) => {
    let a: RunAnswers = {};
    const asked: Array<Step | null> = [nextStep(a)];
    answers.forEach((patch) => { a = withAnswer(a, patch, now); asked.push(nextStep(a)); });
    return { a, asked };
  };
  it('how long comes before the hour, for a run that was earlier', () => {
    expect(walk([{ kind: 'Walk' }, whenAnswer('earlier', now), { seconds: 2100 }, { hour: { day: '2027-01-01', began } }, { meters: null }, { felt: null }]).asked)
      .toEqual(['kind', 'when', 'long', 'hour', 'far', 'felt', null]);
  });
  it('a run that just finished began its length ago', () => {
    const { a, asked } = walk([{ kind: 'Outdoor Run' }, whenAnswer('done', now), { seconds: 1680 }, { meters: 5000 }, { felt: 3 }]);
    expect(asked).toEqual(['kind', 'when', 'long', 'far', 'felt', null]);
    expect(runOf(a, '', now)).toMatchObject({ began: now - 1680_000, day: '2027-01-01' });
  });
  it('stairs have no way to ask for', () => {
    expect(walk([{ kind: 'Stair Climber' }, whenAnswer('done', now), { seconds: 600 }]).asked.at(-1)).toBe('felt');
  });
});

it('the clock is the time since the start, less the pauses', () => {
  const clock = { startedAt: now, pausedMs: 0 };
  expect(clockSeconds(clock, now + 768_000)).toBe(768); // the phone was locked, the app was closed: nothing counted
  const still = paused(clock, now + 60_000);
  expect(clockSeconds(still, now + 600_000)).toBe(60);
  const again = goesOn(still, now + 120_000);
  expect(clockSeconds(again, now + 180_000)).toBe(120);
  expect(clockSeconds({ ...again, stoppedAt: now + 180_000 }, now + 900_000)).toBe(120);
});
