/** THIRTY-DAYS: what the pages say of the first 30 days. Fictional numbers. */
import type { FirstDays, FirstDaysWeek } from '../../../api/firstDaysApi';
import * as words from '../firstDaysWords';
import { firstDaysPage, week } from '../../../testSupport/firstDaysPages';

const page = (over: Partial<FirstDays> = {}) => firstDaysPage(over);

describe('the client', () => {
  it('Home says what was done and logged, and never a zero', () => {
    expect(words.homeLine(page())).toBe('3 workouts, 10 days of food');
    expect(words.homeLine(page({ workouts: { done: 1, due: 1, planned: 9 }, food: { days: 1, of: 2 } }))).toBe('1 workout, 1 day of food');
    expect(words.homeLine(page({ day: 1, workouts: { done: 0, due: 0, planned: 9 }, food: { days: 0, of: 0 } }))).toBe('Starts today');
    expect(words.homeLine(page({ day: 4, workouts: null, food: { days: 0, of: 3 } }))).toBe('Nothing logged yet');
  });

  it('workouts: those whose day has come, and how many there are in all', () => {
    expect(words.workoutsTold(page())).toEqual({ line: 'All done so far. 9 are planned in your 30 days.', value: '3 of 3' });
    expect(words.workoutsTold(page({ workouts: { done: 1, due: 2, planned: 9 } }))).toEqual({ line: 'Done so far. 9 are planned in your 30 days.', value: '1 of 2' });
    expect(words.workoutsTold(page({ workouts: { done: 0, due: 0, planned: 1 } }))).toEqual({ line: '1 is planned in your 30 days.', value: null });
    expect(words.workoutsTold(page({ workouts: { done: 0, due: 0, planned: 0 } }))).toEqual({ line: 'None planned yet.', value: null });
    expect(words.workoutsTold(page({ done: true, workouts: { done: 8, due: 9, planned: 9 } }))).toEqual({ line: null, value: '8 of 9' });
  });

  it('food: the last empty day is the one to add food for', () => {
    expect(words.foodTold(page())).toEqual({ value: '10 of 11', line: 'No food added for Sunday, January 10.', add: '2027-01-10' });
    const two = [week(1, { food: { ...week(1).food!, empty_days: ['2027-01-06', '2027-01-10'] } })];
    expect(words.foodTold(page({ weeks: two }))).toMatchObject({ line: 'No food added for 2 days, the last one Sunday, January 10.', add: '2027-01-10' });
    expect(words.foodTold(page({ weeks: [] }))).toMatchObject({ line: 'Every day so far.', add: null });
    expect(words.foodTold(page({ food: { days: 0, of: 0 } }))).toEqual({ line: 'A day counts once it is over.', value: null, add: null });
  });

  it('an average after the first full week: the newest stretch with food, and its name while it lasts', () => {
    expect(words.averageTold(page({ day: 7 }))).toEqual({ says: 'Comes after your first full week.' });
    const told = words.averageTold(page());
    expect('week' in told && words.weekName(told.week, true)).toBe('Week 2, so far');
    // Day 8: nothing of week 2 is over yet.
    const fresh = [week(1), week(2, { days: 0, food: { days: 0, of: 0, empty_days: [], average: null } })];
    const first = words.averageTold(page({ day: 8, weeks: fresh }));
    expect('week' in first && words.weekName(first.week, true)).toBe('Week 1');
    expect(words.averageTold(page({ weeks: [] }))).toEqual({ says: 'No food added yet.' });
    expect(words.weekName(week(5), true)).toBe('Days 29, 30');
  });

  it('each number beside the goal of its week; what an average leaves out is said', () => {
    expect(words.fourOf(week(2)).map((n) => [n.label, n.is, n.goal])).toEqual([
      ['Calories', '1,826', 'goal 1,844'], ['Protein', '131 g', 'goal 133 g'], ['Carbs', '186 g', 'goal 190 g'], ['Fat', '62 g', 'goal 61 g'],
    ]);
    expect(words.fourOf(week(2, { goal: null }))[0]).toMatchObject({ is: '1,826', goal: null });
    expect(words.leftOut([week(1)])).toBeNull();
    const open = { food: { ...week(1).food!, foods_without_number: { carbs_g: 1, fat_g: 0 } } } as Partial<FirstDaysWeek>;
    expect(words.leftOut([week(1, open), week(2)])).toBe('Carbs of 1 food are not known.');
  });

  it('a goal that was changed says of which day it is', () => {
    expect(words.goalName(page(), 'Your goal')).toBe('Your goal');
    const changed = [week(1, { goal: { calories: 2000, protein_g: 133, carbs_g: 190, fat_g: 61 } }), week(2)];
    expect(words.goalName(page({ weeks: changed }), 'Your goal')).toBe('Your goal today');
    expect(words.goalName(page({ weeks: changed, done: true }), 'Your goal')).toBe('Your goal on day 30');
  });

  it('a scan that is not better is told in the same words', () => {
    expect([words.changeWords(38.2, 37.1), words.changeWords(38.2, 38.4), words.changeWords(104, 104)]).toEqual(['1.1 less', '0.2 more', 'the same']);
    expect(words.scanLine({ day: '2027-01-05', body_fat_pct: 38.25, lean_mass_lb: null })).toBe('38.25% body fat');
  });
});

describe('the coach', () => {
  it('a row of the list, with what is not shared said', () => {
    const row = { client: { id: 'c', name: 'Dana' }, day: 16, done: false, from: '2026-12-31', to: '2027-01-29' };
    expect(words.rowLines({ ...row, workouts: { done: 2, due: 6, planned: 12 }, food: null, scans: { first: false, second: false } }))
      .toEqual(['Workouts: 2 of 6', 'Food: not shared with you', 'No scan yet']);
    expect(words.rowLines({ ...row, workouts: null, food: { days: 29, of: 30 }, scans: null })).toEqual(['Workouts: not shared with you', 'Days of food: 29 of 30']);
  });

  it('a week of one client: today is named, an empty day too', () => {
    const at = { today_workout: { id: 'w', name: 'Session B', done: false } };
    expect(words.weekLines(week(2), at, 'Margaret')).toEqual(['Workouts: 1 of 1. Today: Session B.', 'Food: 4 of 4 days']);
    expect(words.weekLines(week(1), at, 'Margaret')).toEqual(['Workouts: 2 of 2', 'Food: 6 of 7 days, nothing on Sunday']);
    expect(words.weekLines(week(1, { workouts: null, food: null }), at, 'Dana')).toEqual(['Workouts: Dana does not share them with you', 'Food: Dana does not share it with you']);
    expect([words.weekDays(week(2)), words.weekDays(week(1)), words.weekDays(week(2, { days: 0 }))]).toEqual(['Jan 11 to 14', 'Jan 4 to 10', 'From today']);
    expect(words.spanWords('2027-01-04', '2027-02-02', true)).toBe('January 4 to February 2');
  });

  it('the goal is the answer of the sign-up, in its own words', () => {
    expect([words.goalWords('fat_loss'), words.goalWords('nothing known'), words.goalWords(null)]).toEqual(['lose body fat', null, null]);
  });
});
