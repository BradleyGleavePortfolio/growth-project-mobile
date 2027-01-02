/** FAST-FOOD-M, style B: how many days are asked for, and the widths of the strip. */
import type { RecordedFoodEntry } from '../../../../api/coachFoodReviewApi';
import { dateEdge, daySum, foodNumbers, mealNumbers, usableZone, weeksBack, windowFor, WEEKS } from '../clientFood';

it('a week is seven days that end with today', () => {
  expect(['2027-01-02', '2026-12-27', '2026-12-26', '2026-12-20', '2026-12-19'].map((d) => weeksBack(d, '2027-01-02'))).toEqual([0, 0, 1, 1, 2]);
});

it('the days asked for hold the whole strip, also for a client whose day is one behind the server\'s', () => {
  for (let week = 0; week < WEEKS; week += 1) expect(windowFor(week)).toBeGreaterThanOrEqual(7 * week + 7);
  expect([0, 1, 2, 3, 4, 11].map(windowFor)).toEqual([7, 14, 30, 30, 90, 90]);
});

it.each([320, 360, 390, 430])('at %s points wide each of the seven dates is at least 44 wide', (width) => {
  expect((width - 2 * dateEdge(width)) / 7).toBeGreaterThanOrEqual(44);
});

it('a line of numbers goes on to the next line at a comma only', () => {
  const food = { quantity_multiplier: 2, food_item: { calories: 600, protein_g: 6.3, carbs_g: null, fat_g: 4.8 } } as RecordedFoodEntry;
  const goal = { calories: 2200, protein: 165, carbs: null, fat: null };
  const pieces = [daySum([food], goal), foodNumbers(food), mealNumbers([food])].map((line) => line.split(' ').map((piece) => piece.replace(/\u00A0/g, ' ')));
  expect(pieces[0]).toEqual(['1,200 of 2,200 kcal,', '13 of 165 g protein']);
  expect(pieces[1]).toEqual(['12.6 g protein,', 'carbs not known,', '9.6 g fat']);
  expect(pieces[2].slice(0, 3)).toEqual(['13 g protein,', '0 g carbs,', '10 g fat.']);
});

it('a zone the phone cannot use is none', () => {
  expect([usableZone('America/Los_Angeles'), usableZone('Mars/Olympus'), usableZone(''), usableZone(null), usableZone(undefined)]).toEqual(['America/Los_Angeles', null, null, null, null]);
});
