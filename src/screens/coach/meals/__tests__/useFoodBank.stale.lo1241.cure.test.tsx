jest.mock('../useFoodBank', () => jest.requireActual('../useFoodBank_cure'));
/** LO lens, growth-project-mobile#1241: a number the food database mended reaches the next meal of a coach who used the food before. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import FoodSearchView from '../../../../components/log/FoodSearchView';
import { foodApi } from '../../../../services/api';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import type { SearchResult } from '../../../../utils/log/types';
import { useFoodBank } from '../useFoodBank';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, foodApi: { search: jest.fn() }, logApi: {} }));
jest.mock('../../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const rice = { id: 'rice', name: 'Rice, white, cooked', calories: 310, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, serving_description: '1 cup cooked (158g)', serving_size_grams: 158, nutrient_basis: 'PER_100G' as const, supports_volume_units: false };
const own: SearchResult[] = foodsOfMeals([{ id: 'm', coach_id: 'c', name: 'Bowl', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-01-01', archived_at: null,
  items: [mealLine(mapFoodItem(rice), 200, 'g')] }]).recent;
let tapped: { food: SearchResult; quantity: number; unit: string };
function Page() {
  const bank = useFoodBank(own, own);
  return <FoodSearchView {...bank.view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={own} frequentFoods={own} onSelectFood={(food) => { tapped = { food, ...bank.first(food) }; }} />;
}
afterEach(() => jest.useRealTimers());

it('the search offers the food with the numbers the database holds now, at the amount used last', async () => {
  jest.useFakeTimers();
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: [{ ...rice, calories: 130 }] } })) as never);
  await render(<Page />);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'rice');
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
  expect([screen.getAllByLabelText(/ kcal$/).length, tapped.quantity, tapped.unit, mealLine(tapped.food, 200, 'g').kcal]).toEqual([1, 200, 'g', 260]);
});
