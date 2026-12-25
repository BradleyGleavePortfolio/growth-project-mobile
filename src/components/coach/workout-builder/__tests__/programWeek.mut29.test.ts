/** BUILDER-TOP-M: where a workout stands in its program, in words, and the seven days of its week. */
import type { ProgramDay } from '../../../../api/programsApi';
import { letterOf, placeOf, placeWords, weekOf } from '../programWeek';

jest.mock('../programWeek', () => jest.requireActual('../programWeek.mut29'));
const day = (week_index: number, day_index: number, name: string) => ({ week_index, day_index, name, plan_id: `${week_index}-${day_index}` }) as ProgramDay;
const WEEK = [day(2, 0, 'Upper'), day(2, 1, 'Full body A'), day(2, 3, 'Full body B'), day(2, 5, 'Full body C'), day(1, 1, 'Full body Z'), day(1, 6, 'Lower')];
const PLACE = { programId: 'p', week: 2, day: 1 };

it.each([
  ['Full body A', 'A'], ['Full body a', 'A'], ['Upper', 'U'], ['Upper body', 'U'], ['upper', 'U'], ['  Push  b ', 'B'], ['A', 'A'], ['Day 1', 'D'], ['5 by 5', '5'], ['(Heavy) legs', 'H'],
  ['\u00e9tirement', '\u00c9'], ['Jambes \u00e9', '\u00c9'], ['\u{1F525}', '\u{1F525}'], ['\u{1F525} Legs', 'L'], ['...', '.'], ['', ''], ['   ', ''],
])('"%s" is shown as "%s"', (name, letter) => {
  expect(letterOf(name)).toBe(letter);
});

it('the place comes from the server\'s own numbers, which start at 0; a saved workout has none', () => {
  expect(placeOf({ program_id: 'p', week_index: 2, day_index: 1 })).toEqual(PLACE);
  expect(placeWords(PLACE)).toBe('Week 3 \u00b7 Day 2');
  expect([undefined, {}, { program_id: null, week_index: null, day_index: null }, { program_id: 'p' }, { program_id: 'p', week_index: 0, day_index: null }].map((plan) => placeOf(plan))).toEqual(Array(5).fill(null));
  expect(placeOf({ program_id: 'p', week_index: 0, day_index: 0 })).toEqual({ programId: 'p', week: 0, day: 0 });
});

it('the week has seven days: the workouts of this week and no other, the days between them rest', () => {
  const week = weekOf(WEEK, PLACE, { planId: '2-1', name: 'Full body A' });
  expect(week.map((d) => d.letter)).toEqual(['U', 'A', '', 'B', '', 'C', '']);
  expect(week.map((d) => d.planId)).toEqual(['2-0', '2-1', null, '2-3', null, '2-5', null]);
  expect(week.map((d) => d.spoken)).toEqual([
    'Day 1, Upper', 'Day 2, Full body A', 'Day 3, rest day', 'Day 4, Full body B', 'Day 5, rest day', 'Day 6, Full body C', 'Day 7, rest day',
  ]);
});

it('the open day has the name that stands on the page, also when the program has not heard of it yet', () => {
  expect(weekOf(WEEK, PLACE, { planId: '2-1', name: ' Legs ' })[1]).toEqual({ planId: '2-1', letter: 'L', spoken: 'Day 2, Legs' });
  expect(weekOf(WEEK, PLACE, { planId: '2-1', name: '  ' })[1]).toMatchObject({ letter: 'A', spoken: 'Day 2, Full body A' }); // an empty box: it is still called so
  expect(weekOf([], PLACE, { planId: 'new', name: 'Pull' }).map((d) => d.planId)).toEqual([null, 'new', null, null, null, null, null]);
});

it('a week of seven workouts has no rest day', () => {
  const seven = weekOf(Array.from({ length: 7 }, (_, at) => day(2, at, `Day ${'ABCDEFG'[at]}`)), PLACE, { planId: '2-1', name: 'Day B' });
  expect(seven.map((d) => d.planId)).toEqual(['2-0', '2-1', '2-2', '2-3', '2-4', '2-5', '2-6']);
  expect(seven.map((d) => d.letter).join('')).toBe('ABCDEFG');
});

it('a workout that was moved to another day on another phone stands once, where it is now', () => {
  expect(weekOf(WEEK, PLACE, { planId: '2-3', name: 'Full body B' }).map((d) => d.planId)).toEqual(['2-0', '2-3', null, null, null, '2-5', null]);
});
