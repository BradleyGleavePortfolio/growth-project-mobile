/**
 * LS lens, round 3 on growth-project-mobile#1241: two tablespoons on a day the server knows no tablespoon. The label "2 tbsp (32 g)"
 * of a live Open Food Facts row gives its cup, tbsp and tsp weights (growth-project-backend food.service.ts, portionFields); the
 * brand list's row of the same id says "100 g" and has none. The weight is known on both sides: 32 g.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import FoodSearchView from '../../../../components/log/FoodSearchView';
import { foodApi } from '../../../../services/api';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import type { SearchResult } from '../../../../utils/log/types';
import { useFoodBank } from '../useFoodBank.m20';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: { search: jest.fn() }, logApi: {} }));
jest.mock('../../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const spread = { id: 'off_0012345678905', name: 'Peanut Spread', brand_or_restaurant: 'Northpeak', calories: 590, protein_g: 22, carbs_g: 22, fat_g: 48, nutrient_basis: 'PER_100G' as const };
const live = { ...spread, serving_description: '2 tbsp (32 g)', serving_size_grams: 32, label_serving: true, supports_volume_units: true, cup_grams: 256, tbsp_grams: 16, tsp_grams: 5.3 };
const listed = { ...spread, serving_description: '100 g', serving_size_grams: 100, supports_volume_units: false };

let own: SearchResult[];
let tapped: { food: SearchResult; quantity: number; unit: string };
function Page() {
  const bank = useFoodBank(own, own);
  return <FoodSearchView {...bank.view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={own} frequentFoods={own} onSelectFood={(food) => { tapped = { food, ...bank.first(food) }; }} />;
}
afterEach(() => jest.useRealTimers());

it('two tablespoons stay 32 g on a day the server knows no tablespoon', async () => {
  jest.useFakeTimers();
  const line = mealLine(mapFoodItem(live), 2, 'tbsp');
  own = foodsOfMeals([{ id: 'm', coach_id: 'c', name: 'Breakfast', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-12-01', archived_at: null, items: [line] }]).recent;
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: [listed] } })) as never);
  await render(<Page />);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'peanut spread');
  const typed = screen.getAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  const answered = screen.getAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
  await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
  const next = mealLine(tapped.food, tapped.quantity, tapped.unit);
  process.stdout.write(`LS3 MEASURE ${JSON.stringify({ used: [line.portion, line.kcal], typed, answered, next: [next.portion, next.kcal] })}\n`);
  expect([next.portion, next.kcal]).toEqual(['32 g', line.kcal]);
});
