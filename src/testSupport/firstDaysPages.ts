/** THIRTY-DAYS: the drawn page of day 12, for the tests. Fictional numbers. */
import type { FirstDays, FirstDaysWeek } from '../api/firstDaysApi';
import { addDays } from '../utils/date';

const DAY_1 = '2027-01-04';
export const GOAL = { calories: 1844, protein_g: 133, carbs_g: 190, fat_g: 61 };
const EATEN = [[1780, 128, 182, 60], [1826, 131, 186, 62], [1819, 134, 188, 59], [1851, 126, 195, 63], [1808, 133, 184, 60]];

/** Week 2 is the one that runs: four of its days are over. */
export function week(n: number, over: Partial<FirstDaysWeek> = {}): FirstDaysWeek {
  const from = addDays(DAY_1, (n - 1) * 7);
  const days = n === 2 ? 4 : n === 5 ? 2 : 7;
  const [calories, protein_g, carbs_g, fat_g] = EATEN[n - 1];
  const empty_days = n === 1 ? ['2027-01-10'] : [];
  return {
    week: n, from, to: addDays(from, n === 5 ? 1 : 6), days, workouts: n === 2 ? { done: 1, due: 1, planned: 2 } : { done: 2, due: 2, planned: 2 },
    food: { days: days - empty_days.length, of: days, empty_days, average: { calories, protein_g, carbs_g, fat_g } }, goal: GOAL, ...over,
  };
}

export function firstDaysPage(over: Partial<FirstDays> = {}): FirstDays {
  return {
    day: 12, of: 30, done: false, from: DAY_1, to: '2027-02-02', today: '2027-01-15',
    package: { id: 'p1', name: 'Twelve weeks', description: 'Your workouts, meals and check-ins.\n\nRefunds: ask me within 7 days.', purchase_id: 'b1' },
    shares: { workouts: true, food: true, weight: true },
    workouts: { done: 3, due: 3, planned: 9 }, today_workout: { id: 'a1', name: 'Session B', done: false }, food: { days: 10, of: 11 }, goal: GOAL,
    weeks: [week(1), week(2)],
    scans: { first: { day: '2027-01-05', body_fat_pct: 38.2, lean_mass_lb: 104 }, second: null, second_from: '2027-02-02' },
    ...over,
  };
}

/** All 30 days, with both scans. */
export const allThirty = (over: Partial<FirstDays> = {}): FirstDays => firstDaysPage({
  day: 30, done: true, today: '2027-02-03', today_workout: null, workouts: { done: 8, due: 9, planned: 9 }, food: { days: 28, of: 30 },
  weeks: [week(1), week(2, { days: 7, workouts: { done: 2, due: 2, planned: 2 } }), week(3), week(4), week(5)],
  scans: { first: { day: '2027-01-05', body_fat_pct: 38.2, lean_mass_lb: 104 }, second: { day: '2027-02-02', body_fat_pct: 37.1, lean_mass_lb: 104.6 }, second_from: '2027-02-02' },
  ...over,
});
