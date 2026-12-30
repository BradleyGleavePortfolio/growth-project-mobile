/**
 * Seat LO, round 1, finding B2: a food a coach picks for a meal in servings has the words of the app's own mealLine ("2 x 1 large
 * (50g)"). The same food on seven days is one amount to buy, not the same words seven times.
 */
import { mealLine } from '../../../../utils/log/mealFoods';
import type { SearchResult } from '../../../../utils/log/types';
import { groceryItems } from '../../mealplan/planMeal';
import { linesOf, type ListItem } from '../lines';

const EGG = { id: 'egg', name: 'Egg, whole', calories: 72, protein: 6, carbs: 0, fat: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 large (50g)', serving_size_grams: 50 } as unknown as SearchResult;
/** The meal's food put on the list from each day's meal page, as lists.service.ts bulkAddItems stores it. */
const week = (...eggs: number[]) => linesOf(eggs.flatMap((many, day) => groceryItems(null, [mealLine(EGG, many, 'serving')], `slot-${day}`)
  .map((item): ListItem => ({ id: `r${day}`, is_checked: false, added_at: '', ...item, quantity: item.quantity ?? 1, unit: item.unit ?? null })))).map((line) => line.amount);

it.each([[[2, 2, 2, 2, 2, 2, 2], /^14 large/], [[1, 2], /^3 large/], [[1, 1], /^2 large/]])('eggs for the days %j are one amount', (eggs, words) => {
  const [amount, ...more] = week(...eggs);
  expect(more).toEqual([]);
  expect(amount).toMatch(words);
});
