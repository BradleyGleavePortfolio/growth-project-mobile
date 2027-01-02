/** REFINE-REST: a time reads as a person says it, on every page that shows a timed row; what is stored stays seconds. */
import { formatRow } from '../../../components/coach/ai-builder/aiBuilderCopy';
import { numbersLine, numbersSpoken } from '../../../screens/client/active-workout/line/lineWords';
import { rowSetText, spokenSet } from '../../../screens/client/workouts/exerciseHistoryStyleC';
import { setsWords } from '../changeLine';
import { setsLine, timeSpoken, timeStep, timeText } from '../exerciseUnit';
import { formatLoggedSets } from '../workoutLogging';

it.each([
  [30, '30 sec', '30 seconds'], [59, '59 sec', '59 seconds'], [60, '1 min', '1 minute'], [90, '1 min 30 sec', '1 minute 30 seconds'],
  [1200, '20 min', '20 minutes'], [0, '0 sec', '0 seconds'],
])('%s seconds read "%s"', (seconds, shown, spoken) => {
  expect([timeText(seconds), timeSpoken(seconds)]).toEqual([shown, spoken]);
});

it('20 minutes of walking read "20 min" for the coach, for the client and in the history', () => {
  const row = { sets: 1, reps_or_duration_seconds: 1200, unit: 'seconds' as const };
  expect(setsWords(row)).toEqual({ shown: '1 × 20 min', spoken: '1 set of 20 minutes' });
  expect(setsLine(row)).toBe('1 set × 20 min');
  expect(formatRow(row)).toBe('1 x 20 min');
  const numbers = { weight: 0, reps: 1200, bw: true, timed: true, quiet: false };
  expect([numbersLine(numbers), numbersSpoken(numbers)]).toEqual(['20\u00a0min', '20 minutes']);
  expect(formatLoggedSets({ sets_completed: 1, weight_per_set: [0], reps_per_set: [1200], asked_unit: 'seconds' })).toBe('1 set · 20 min');
  const top = { weight_lbs: 0, reps: 1200, unit: 'seconds' as const };
  expect([rowSetText(top), spokenSet(top)]).toEqual(['BW × 20\u00a0min', 'body weight by 20 minutes']);
});

it('plus and minus go by 5 seconds under a minute, by 30 up to five minutes, by a minute from there', () => {
  const up = [30, 55, 58, 60, 90, 270, 285, 300, 1200].map((s) => timeStep(s, 1));
  expect(up).toEqual([35, 60, 60, 90, 120, 300, 300, 360, 1260]);
  const down = [1200, 360, 330, 300, 90, 80, 60, 30].map((s) => timeStep(s, -1));
  expect(down).toEqual([1140, 300, 300, 270, 60, 60, 55, 25]);
});
