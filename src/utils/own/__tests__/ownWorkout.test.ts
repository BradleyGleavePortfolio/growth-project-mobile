/** OWN-WORKOUT-M: what an own workout is saved as and read from, and what its pages offer. */
import { previousSets, type LoggedWorkout } from '../../../screens/client/active-workout/sessionQuality';
import { addFar, addLong, addRound, beginOwn, fixed, offered, ranFor, take } from '../ownSteps';
import { KNOWN, OWN_TYPE, mostDone, ownPayload, readOwn, readRounds, saidOf, takesWeight, unitOf, type OwnRow, type OwnWorkout, type Round } from '../ownWorkout';

const r = (x: string, n: number | null, lb: number | null = null): Round => ({ x, n, lb });
const workout = (rounds: Round[], more: Partial<OwnWorkout> = {}): OwnWorkout => ({ key: 'k', id: null, live: false, day: '2027-01-01', from: null, rounds, min: null, words: '', ...more });
const back = (w: OwnWorkout, drop: string[] = []) => {
  const body = JSON.parse(JSON.stringify(ownPayload(w, 'imperial'))) as OwnRow & { exercises: Record<string, unknown>[] };
  for (const e of body.exercises) for (const field of drop) delete e[field];
  return readOwn(body);
};

it('asks a weight of what is loaded, seconds of what is held, and minutes of a run', () => {
  expect(KNOWN.map((x) => [x, unitOf(x)])).toEqual([
    ['Bench Press', 'lb'], ['Biceps Curl', 'lb'], ['Bodyweight Squat', 'n'], ['Goblet Squat', 'lb'], ['Jumping Jack', 'n'], ['Lunge', 'n'], ['Plank', 'sec'], ['Pull Up', 'n'],
    ['Push Up', 'n'], ['Shoulder Press', 'lb'], ['Sit Up', 'n'], ['Wall Sit', 'sec'],
  ]);
  expect(['Side Plank', 'Dead Hang', 'Hamstring Stretch', 'Outdoor Run', 'Walk', 'Tire Flip'].map(unitOf)).toEqual(['sec', 'sec', 'sec', 'run', 'run', 'n']);
  expect(['Pull Up', 'Tire Flip', 'Jumping Jack', 'Plank'].map(takesWeight)).toEqual([true, true, false, false]);
});

it('comes back as it was, also from a server that has the holds only in words', () => {
  const rounds = [r('Pull Up', 8), r('Pull Up', null), r('Goblet Squat', 12, 35), r('Goblet Squat', 10, 40), r('Goblet Squat', 9), r('Goblet Squat', null, 40), r('Plank', 45), r('Plank', null), r('Pull Up', 5)];
  const w = workout(rounds, { min: 31, words: 'Felt good' });
  expect(back(w)).toMatchObject({ rounds, min: 31, words: 'Felt good', day: '2027-01-01' });
  expect(back(w, ['seconds_per_set'])).toMatchObject({ rounds });
  const sent = ownPayload(w, 'imperial') as { exercises: Array<{ reps_per_set: number[]; weight_per_set: number[]; notes: string }> };
  // No number of it is a 0 that anybody would read as one.
  expect(sent.exercises.flatMap((e) => [...e.reps_per_set, ...e.weight_per_set])).not.toContain(0);
  expect(sent.exercises.map((e) => e.notes)).toEqual(['', 'Not counted', '', '', '40 lb, not counted', '45 seconds, not timed', '']);
});

it('a run: minutes and how far in their fields and in words, and read again from the words alone', () => {
  const run: Round = { x: 'Outdoor Run', n: null, lb: null, run: { seconds: 1680, meters: 4988.97 } };
  expect(ownPayload(workout([run]), 'imperial')).toMatchObject({
    workout_type: OWN_TYPE, workout_name: 'Outdoor Run', exercises: [{ sets_completed: 1, reps_per_set: [], weight_per_set: [], duration_seconds: 1680, distance_meters: 4988.97, notes: '3.1 miles, 28 min' }],
  });
  const both = back(workout([r('Sit Up', 20), run, { ...run, run: { seconds: null, meters: null } }]), ['duration_seconds', 'distance_meters']);
  expect(both?.rounds.map(({ run: one }) => one)).toEqual([undefined, { seconds: 1680, meters: 4988.97 }, { seconds: null, meters: null }]);
  expect(saidOf(both?.rounds ?? [], [1, 2])).toBe('3.1 miles, 28 min');
  expect(saidOf(both?.rounds ?? [], [1], 'metric')).toBe('4.99 km, 28 min');
});

it('asks how far only where anybody can know it, and offers the last time', () => {
  const begun = take(beginOwn('k', true, 0), 'Outdoor Run', 'pick');
  expect(begun.ask?.what).toBe('long');
  expect(addLong(begun, 1680, 0)).toMatchObject({ page: 'number', ask: { what: 'far' } });
  expect(addFar(addLong(begun, 1680, 0), { meters: 5000 }, 0)).toMatchObject({ page: 'rest', w: { rounds: [{ run: { seconds: 1680, meters: 5000 } }] } });
  expect(addLong(take(beginOwn('k', true, 0), 'Stair Climber', 'pick'), null, 0)).toMatchObject({ page: 'rest', w: { rounds: [{ run: { seconds: null, meters: null } }] } });
  const past = [{ id: 'w', day: '2026-12-30', rounds: [{ x: 'Outdoor Run', n: null, lb: null, run: { seconds: 1800, meters: 5000 } }] }];
  expect(offered(begun, past, 'long')).toEqual({ value: 1800, last: true });
  // "Run 10 times" of an app before this is nothing to offer.
  expect(readRounds({ exercises: [{ exercise_name: 'Outdoor Run', sets_completed: 3, reps_per_set: [10, 10, 10] }] })).toEqual([]);
});

it('says what was done in plain words', () => {
  const rounds = [r('Goblet Squat', 12, 35), r('Goblet Squat', 12, 35), r('Goblet Squat', 8, 40), r('Pull Up', 1), r('Pull Up', null), r('Plank', null), r('Plank', null)];
  expect(saidOf(rounds, [0, 1, 2])).toBe('35 lb, 12 and 12 times, then 40 lb, 8 times');
  expect(saidOf(rounds, [3, 4])).toBe('1 time, 1 not counted');
  expect(saidOf(rounds, [5, 6])).toBe('twice, not timed');
});

it('a workout of the coach, or of an app before this, is not an own one, and still tells the last time', () => {
  const row: OwnRow = { id: 'w', date: '2026-12-30', workout_type: 'strength', exercises: [{ exercise_name: 'Barbell Bench Press', sets_completed: 2, reps_per_set: [8, 8], weight_per_set: [135, 135] }] };
  expect(readOwn(row)).toBeNull();
  const past = [{ id: 'w', day: '2026-12-30', rounds: readRounds(row) }];
  const open = take(beginOwn('k', true, 0), 'Bench Press', 'pick');
  expect(offered(open, past, 'lb')).toEqual({ value: 135, last: true });
  expect(mostDone(past)).toEqual(['Barbell Bench Press']);
  expect(readOwn({ ...row, workout_type: OWN_TYPE })?.rounds).toHaveLength(2);
});

it("what was not known of an own workout is not the last time of the coach's: the one before it is", () => {
  const lastOf = (x: string, ...rounds: Round[][]) =>
    previousSets(rounds.map((one) => ownPayload(workout(one), 'imperial') as unknown as LoggedWorkout), x).map(({ weight, reps }) => [weight, reps]);
  expect(lastOf('Bench Press', [r('Bench Press', 8)], [r('Bench Press', null, 135)], [r('Bench Press', 6, 135)])).toEqual([[135, 6]]);
  expect(lastOf('Pull Up', [r('Pull Up', 8)])).toEqual([[0, 8]]);
});

it('a corrected weight goes for the rounds that stood with it, a number for its own', () => {
  const rounds = [r('Goblet Squat', 12, 35), r('Pull Up', 8), r('Goblet Squat', 12, 35), r('Goblet Squat', 8, 50)];
  expect(fixed(rounds, 'fixLb', 0, 40).map(({ lb }) => lb)).toEqual([40, null, 40, 50]);
  expect(fixed(rounds, 'fixN', 2, 11).map(({ n }) => n)).toEqual([12, 8, 11, 8]);
});

it('offers the minutes it ran, and not the night it was left open', () => {
  const start = Date.UTC(2027, 0, 1, 20, 0);
  const min = 60_000;
  const open = addRound(take(beginOwn('k', true, start), 'Pull Up', 'pick'), 8, start + 20 * min);
  expect(ranFor(open, start + 31 * min)).toBe(31);
  expect(ranFor(open, start + 9 * 60 * min)).toBe(20);
  expect(ranFor(beginOwn('k', false, start), start + 31 * min)).toBeNull();
  // A run that was just finished: its own time, not the minute it took to write it down.
  const run: Round = { x: 'Outdoor Run', n: null, lb: null, run: { seconds: 1680, meters: null } };
  expect(ranFor({ ...open, w: { ...open.w, rounds: [run] } }, start + min)).toBe(28);
  expect(ranFor({ ...open, w: { ...open.w, rounds: [run, r('Sit Up', 20)] } }, start + 31 * min)).toBe(31);
});
