/** COACH-BUILDS: what a new exercise starts with in the workout builder. */
import { EXERCISE_LIST } from '../../../data/exerciseList';
import { otherCount, startingCount, swappedCount } from '../startingCount';

const HOLDS = [
  ['seed:core-001', 'Plank'], ['seed:bw-092', 'Side Plank'], ['seed:bw-089', 'Knee Plank'], ['seed:bw-090', 'High Plank'], ['seed:bw-093', 'Knee Side Plank'],
  ['seed:bw-094', 'Copenhagen Plank'], ['seed:bw-063', 'L Sit'], ['seed:bw-098', 'Hollow Hold'], ['seed:bw-097', 'Tuck Hollow Hold'], ['seed:bw-029', 'Dead Hang'],
  ['seed:bw-031', 'Flexed Arm Hang'], ['seed:bw-019', 'Handstand Hold'], ['seed:bw-116', 'Wall Handstand Hold'], ['seed:bw-066', 'Wall Sit'], ['seed:bw-024', 'Dip Support Hold'],
  ['seed:bw-055', 'Front Lever'], ['seed:bw-115', 'Back Lever'], ['seed:bw-061', 'Planche'], ['seed:bw-059', 'Planche Lean'], ['seed:pull-038', 'Neck Isometric Hold'],
  ['seed:mob-020', 'Deep Squat Hold'],
];
const STEADY = [
  ['seed:cardio-003', 'Rowing Machine'], ['seed:cardio-008', 'Outdoor Run'], ['seed:cardio-002', 'Stationary Bike'], ['seed:cardio-023', 'Stair Climber'], ['seed:cardio-022', 'Elliptical'],
  ['seed:cardio-015', 'Walk'], ['seed:cardio-020', 'Air Bike'], ['seed:cardio-029', 'Recumbent Bike'], ['seed:cardio-019', 'Outdoor Cycling'], ['seed:cardio-021', 'Ski Machine'],
  ['seed:cardio-024', 'Swimming'], ['seed:cardio-009', 'Easy Run'], ['seed:cardio-010', 'Long Run'], ['seed:cardio-011', 'Tempo Run'], ['seed:cardio-016', 'Hiking'],
  ['seed:cardio-001', 'Treadmill Run'], ['seed:cardio-018', 'Incline Treadmill Walk'],
];
const nameOf = (id: string) => EXERCISE_LIST.find((r) => r.id === id)?.name;
const REPS = { sets: 3, reps_or_duration_seconds: 8 };
const HOLD = { sets: 3, reps_or_duration_seconds: 30, unit: 'seconds' };
const CARDIO = { sets: 1, reps_or_duration_seconds: 1200, unit: 'seconds' };

it.each(HOLDS)('%s is %s, and starts at 3 holds of 30 seconds', (id, name) => {
  expect([nameOf(id), startingCount(id)]).toEqual([name, HOLD]);
});
it.each(STEADY)('%s is %s, and starts at one set of 20 minutes', (id, name) => {
  expect([nameOf(id), startingCount(id)]).toEqual([name, CARDIO]);
});
it('every other exercise of the list, and one the coach made himself, starts at 3 by 8 with no unit named', () => {
  const timed = new Set([...HOLDS, ...STEADY].map(([id]) => id));
  const rest = EXERCISE_LIST.filter((r) => !timed.has(r.id)).map((r) => r.id);
  expect(rest).toHaveLength(EXERCISE_LIST.length - 38);
  for (const id of [...rest, '5b0c7a52-0000-4000-8000-000000000001', 'Coach hold', '']) expect(startingCount(id)).toEqual(REPS);
});
it('an older plan keeps an exercise by its name: it is the same one', () => {
  expect(startingCount('plank')).toEqual(HOLD);
});

it('the other unit: 30 seconds; for reps 8 in place of a number the app itself gave for seconds, else the number that stood there', () => {
  expect([otherCount('seconds', 8), otherCount('seconds', 12), otherCount('reps', 30), otherCount('reps', 1200), otherCount('reps', 10)]).toEqual([30, 30, 8, 8, 10]);
});

describe('swapped for another exercise', () => {
  const row = (exercise_external_id: string, more: object = {}) => ({ exercise_external_id, superset_group_id: null, ...startingCount(exercise_external_id), ...more });
  it('a row nobody touched takes the start of the new one; in a superset the rounds stay', () => {
    expect(swappedCount(row('seed:core-001'), 'seed:push-001')).toEqual({ ...REPS, unit: 'reps' });
    expect(swappedCount(row('seed:push-001'), 'seed:cardio-018')).toEqual(CARDIO);
    expect(swappedCount(row('seed:push-001', { superset_group_id: 'g' }), 'seed:cardio-018')).toEqual({ reps_or_duration_seconds: 1200, unit: 'seconds' });
  });
  it('one the coach has set, or one that starts the same way, keeps its numbers', () => {
    for (const own of [{ sets: 4 }, { reps_or_duration_seconds: 45 }, { unit: 'reps' as const }]) expect(swappedCount(row('seed:core-001', own), 'seed:push-001')).toBeNull();
    expect(swappedCount(row('seed:push-001', { unit: 'reps' as const }), 'seed:legs-001')).toBeNull();
  });
});
