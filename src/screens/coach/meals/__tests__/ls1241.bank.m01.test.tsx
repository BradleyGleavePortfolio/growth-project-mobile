jest.mock('../../../../utils/log/quickLog', () => jest.requireActual('../../../../utils/log/quickLog_m01'));
/**
 * LS lens, round 1 on growth-project-mobile#1241, B1: the search of a coach's food page loses foods. Once a food stands in one of
 * the coach's meals, no other food of its name and brand is found again; and of two that were used, or typed, only the newer is.
 * The rows are real ones of the server's brand list (growth-project-backend test/fixtures/brand-foods-search/list-rows.jsonl.gz),
 * and its search sends both: another barcode is another food (food.service.ts, identityOf; test/food-true-be.spec.ts:553).
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import FoodSearchView from '../../../../components/log/FoodSearchView';
import { foodApi } from '../../../../services/api';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { foodsOfMeals, mealLine } from '../../../../utils/log/mealFoods';
import { useFoodBank } from '../useFoodBank';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: { search: jest.fn() }, logApi: {} }));
jest.mock('../../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const raw = (id: string, name: string, brand_or_restaurant: string, calories: number, protein_g: number, fat_g: number) => ({
  id, name, brand_or_restaurant, calories, protein_g, carbs_g: 0, fat_g, serving_description: '100 g', serving_size_grams: 100, nutrient_basis: 'PER_100G' as const, supports_volume_units: false,
});
type Raw = ReturnType<typeof raw>;
const withSkin = raw('off_0200305611837', 'Chicken thighs', 'Smart Chicken', 232, 17, 18.8);
const lean = raw('off_0202665108569', 'Chicken thighs', 'Smart Chicken', 116, 17.9, 4.5);
const beef = raw('off_0201648520374', '80% Lean Ground Beef 20% Fat', 'Signature Select', 248, 16.8, 19.5);
/** The same food typed wrong by somebody in the public file. */
const beefWrong = raw('off_0202494309687', '80% Lean Ground Beef 20% Fat', 'Signature Select', 9, 0.6, 0.7);

const meal = (created_at: string, food: Raw) => ({
  id: created_at, coach_id: 'c', name: 'Dinner', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at, archived_at: null,
  items: [mealLine(mapFoodItem(food), 100, 'g')],
});
let meals: ReturnType<typeof meal>[];
function Page() {
  const { recent, frequent } = React.useMemo(() => foodsOfMeals(meals), []);
  const { view } = useFoodBank(recent, frequent);
  return (
    <FoodSearchView {...view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={recent} frequentFoods={frequent}
      onSelectFood={() => undefined} emptyWords={{ title: 'No foods yet', line: 'Search above.' }} />
  );
}
const kcal = () => screen.queryAllByLabelText(/ kcal$/).map((r) => Number(/(\d+) kcal$/.exec(r.props.accessibilityLabel)?.[1]));
async function type(words: string, results: Raw[]) {
  jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results } })) as never);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), words);
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('B1: a coach who took the wrong row of a food finds the right one', async () => {
  meals = [meal('2026-12-01', beefWrong)];
  await render(<Page />);
  await type('ground beef', [beef, beefWrong]);
  expect(kcal()).toEqual([9, 248]);
});

it('B1: two foods of one name and brand that stand on Recent are both still there once their name is typed', async () => {
  meals = [meal('2026-12-01', withSkin), meal('2026-12-02', lean)];
  await render(<Page />);
  expect(kcal()).toEqual([116, 232]);
  await type('chicken thighs', [withSkin, lean]);
  expect(kcal()).toEqual([116, 232]);
});

it('B1: two foods a coach typed under one name, with other numbers, are both found (a typed food has no id)', async () => {
  const shake = (calories: number) => ({ ...raw('', 'Protein shake', '', calories, 30, 5), nutrient_basis: 'PER_SERVING' as const, serving_description: '1 glass' });
  meals = [meal('2026-12-01', shake(200) as never), meal('2026-12-02', shake(350) as never)];
  await render(<Page />);
  const both = kcal();
  expect(both).toHaveLength(2);
  await type('protein shake', []);
  expect(kcal()).toEqual(both);
});
