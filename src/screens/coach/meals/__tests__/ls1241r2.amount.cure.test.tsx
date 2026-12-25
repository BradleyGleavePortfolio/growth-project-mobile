jest.mock('../useFoodBank', () => jest.requireActual('../useFoodBank_cure'));
/**
 * LS lens, round 2 on growth-project-mobile#1241: a coach's own food keeps its last amount when its row comes with another
 * portion. The server sends one food (one id) as "1 bottle (340 ml)" while Open Food Facts answers and as "100 g" out of its
 * own brand list while Open Food Facts refuses (growth-project-backend test/brand-foods-search.spec.ts, "the live row with its
 * label serving still shows once the live source answers again"). "1 serving" is then another amount.
 */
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

const shake = { id: 'off_0012345678912', name: 'Oat Shake', brand_or_restaurant: 'Northpeak', calories: 44, protein_g: 8.8, carbs_g: 1.2, fat_g: 0.7, nutrient_basis: 'PER_100G' as const, supports_volume_units: false };
const live = { ...shake, serving_description: '1 bottle (340 ml)', serving_size_grams: 340, label_serving: true };
const listed = { ...shake, serving_description: '100 g', serving_size_grams: 100 };

let own: SearchResult[];
let bank: ReturnType<typeof useFoodBank>;
let tapped: { food: SearchResult; quantity: number; unit: string };
function Page() {
  bank = useFoodBank(own, own);
  return <FoodSearchView {...bank.view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={own} frequentFoods={own} onSelectFood={(food) => { tapped = { food, ...bank.first(food) }; }} />;
}
/** The food as the coach used it, then a search on another day: what its row says, and the line the tap makes of it. */
async function again(used: typeof live | typeof listed, quantity: number, unit: string, today: typeof live | typeof listed) {
  const line = mealLine(mapFoodItem(used), quantity, unit);
  own = foodsOfMeals([{ id: 'm', coach_id: 'c', name: 'Breakfast', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at: '2026-12-01', archived_at: null, items: [line] }]).recent;
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: [today] } })) as never);
  await render(<Page />);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'oat shake');
  const typed = screen.getAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  const answered = screen.getAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
  await fireEvent.press(screen.getAllByLabelText(/ kcal$/)[0]);
  const next = mealLine(tapped.food, tapped.quantity, tapped.unit);
  process.stdout.write(`AMOUNT ${JSON.stringify({ used: [line.portion, line.kcal], typed, answered, next: [next.portion, next.kcal] })}\n`);
  return { before: line.kcal, rows: answered.length, after: next.kcal };
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('B1: one bottle stays one bottle on a day the server knows no bottle', async () => {
  expect(await again(live, 1, 'serving', listed)).toEqual({ before: 150, rows: 1, after: 150 });
});
it('B1: 100 g stay 100 g on a day the server knows the bottle', async () => {
  expect(await again(listed, 1, 'serving', live)).toEqual({ before: 44, rows: 1, after: 44 });
});
it('the same portion on both days, and an amount in grams, stay', async () => {
  expect(await again(live, 2, 'serving', live)).toEqual({ before: 299, rows: 1, after: 299 });
  await screen.unmount();
  expect(await again(live, 200, 'g', listed)).toEqual({ before: 88, rows: 1, after: 88 });
});
