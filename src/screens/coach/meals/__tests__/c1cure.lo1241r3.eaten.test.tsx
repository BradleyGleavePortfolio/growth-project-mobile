/**
 * LO lens, round 3 on growth-project-mobile#1241: the amount a coach gave is the amount that goes into the next meal, on a day the
 * server says another portion for the same food. One Open Food Facts id comes with its label's portion while that site answers and
 * as "100 g" from the server's own list while it refuses (growth-project-backend food.service.ts, mapOpenFoodFactsProduct and
 * mapBrandFood). A label in spoons or cups offers spoons and cups on the first day only.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import FoodSearchView from '../../../../components/log/FoodSearchView';
import { foodApi } from '../../../../services/api';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import type { SearchResult } from '../../../../utils/log/types';
import { useFoodBank } from '../useFoodBank_c1cure';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: { search: jest.fn() }, logApi: {} }));
jest.mock('../../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const row = (name: string, calories: number, words: string, grams: number, volume: object = { supports_volume_units: false }) => ({
  id: 'off_0051500255162', name, brand_or_restaurant: 'Northpeak', calories, protein_g: 10, carbs_g: 10, fat_g: 10, serving_description: words, serving_size_grams: grams,
  nutrient_basis: 'PER_100G' as const, ...volume, ...(grams === 100 ? {} : { label_serving: true }),
});
type Raw = ReturnType<typeof row>;
const listed = (food: Raw) => row(food.name, food.calories, '100 g', 100);
const shake = row('Oat shake', 44, '1 bottle (340 ml)', 340);
const butter = row('Peanut butter', 594, '2 tbsp (32 g)', 32, { supports_volume_units: true, cup_grams: 256, tbsp_grams: 16, tsp_grams: 5.33 });
const flakes = row('Corn flakes', 378, '1 cup (28 g)', 28, { supports_volume_units: true, cup_grams: 28, tbsp_grams: 1.75, tsp_grams: 0.58 });
const bar = row('Protein bar', 360, '1 bar (60 g)', 60);

let own: SearchResult[];
let next: ReturnType<typeof mealLine> | undefined;
function Page() {
  const bank = useFoodBank(own, own);
  return <FoodSearchView {...bank.view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={own} frequentFoods={own}
    onSelectFood={(food) => { const { quantity, unit } = bank.first(food); next = mealLine(food, quantity, unit); }} />;
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it.each([
  ['one bottle, then a day with 100 g', shake, 1, 'serving', listed(shake)],
  ['100 g, then a day with the bottle', listed(shake), 1, 'serving', shake],
  ['150 g', bar, 150, 'g', listed(bar)],
  ['two servings', bar, 2, 'serving', listed(bar)],
  ['half a serving', bar, 0.5, 'serving', listed(bar)],
  ['three ounces', bar, 3, 'oz', listed(bar)],
  ['one cup on two days with cups', flakes, 1, 'cup', { ...flakes, serving_description: '3/4 cup (21 g)', serving_size_grams: 21 }],
  ['one cup, then a day with 100 g', flakes, 1, 'cup', listed(flakes)],
  ['two spoons, then a day with 100 g', butter, 2, 'tbsp', listed(butter)],
])('LO: the next meal gets what the last one got: %s', async (what, used, quantity, unit, today) => {
  const line = mealLine(mapFoodItem(used as Raw), quantity, unit);
  own = foodsOfMeals([{ id: 'm', coach_id: 'c', name: 'Breakfast', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-12-01', archived_at: null, items: [line] }]).recent;
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: [today] } })) as never);
  await render(<Page />);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), line.name);
  const rows = () => screen.getAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
  const typed = rows();
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  const answered = rows();
  await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
  process.stdout.write(`LO3 ${JSON.stringify({ what, line: [line.portion, line.kcal], typed, answered, next: [next?.portion, next?.kcal, next?.quantity, next?.unit] })}\n`);
  expect([answered.length, next?.kcal]).toEqual([1, line.kcal]);
});
