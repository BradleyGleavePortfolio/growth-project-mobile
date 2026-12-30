/**
 * LO, LINE-PAIR-M: "Log it for Monday" (MISSED-DAY-LOG-M) opens the workout of a day that has passed. Nobody holds a plank then:
 * the set is written down as on today's page, with one tap, and it keeps the coach's seconds or the ones the client typed.
 */
import * as library from '@testing-library/react-native';
import { begin, button, end, onThisPhone, open, page, tap, typeIn, world, type LineRow } from '../../../../../testSupport/lineWorkout';

const PLANK: LineRow = { id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 40, sets: 2, rest: 60 };
/** The harness opens the workout of today; the missed-day card hands the day over beside it (train/useWorkoutStart). */
const forMonday = () => {
  let params: Record<string, unknown> = {};
  Object.defineProperty(world, 'params', { configurable: true, enumerable: true, get: () => params, set: (next: Record<string, unknown>) => { params = { ...next, logDay: '2027-01-11' }; } });
};
const first = async () => { const [{ sets }] = await onThisPhone(); return [sets[0].reps, sets[0].completed]; };

beforeEach(() => { begin(library); forMonday(); });
afterEach(end);

it('a timed set of a missed day is done with one tap, with the seconds the coach wrote', async () => {
  await open([PLANK]);
  await tap('line-button');
  expect([page(), await first()]).toEqual(['rest', [40, true]]);
});

it('the seconds the client typed are the ones that are saved, and no clock counts them again', async () => {
  await open([PLANK]);
  await tap('line-reps');
  await typeIn('reps', '35');
  expect(button()).toBe('Done');
  await tap('line-button');
  expect([page(), await first()]).toEqual(['rest', [35, true]]);
});

it('the button from set to set never writes seconds that nobody held', async () => {
  await open([PLANK]);
  for (let taps = 0; taps < 8 && page() !== 'done'; taps += 1) await tap('line-button', 1500);
  expect((await onThisPhone())[0].sets.map((s) => [s.reps, s.completed])).toEqual([[40, true], [40, true]]);
});
