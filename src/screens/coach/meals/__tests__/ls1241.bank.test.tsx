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

const yogurt = (id: string, calories: number, protein_g: number) => ({ id, name: 'Plain yogurt', calories, protein_g, carbs_g: 5, fat_g: 4, serving_description: '100g', serving_size_grams: 100, nutrient_basis: 'PER_100G' as const, supports_volume_units: false });
const thin = yogurt('off_0019962501210', 76, 3.5);
const rich = yogurt('off_0019962501319', 173, 8);
const meal = (created_at: string, raw: typeof thin) => ({ id: created_at, coach_id: 'c', name: 'M', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, created_at, archived_at: null,
  items: [mealLine(mapFoodItem(raw), 100, 'g')] });
let meals: ReturnType<typeof meal>[];
function Page() {
  const { recent, frequent } = React.useMemo(() => foodsOfMeals(meals), []);
  const { view } = useFoodBank(recent, frequent);
  return <FoodSearchView {...view} recentTab="recent" onRecentTabChange={() => undefined} recentFoods={recent} frequentFoods={frequent} onSelectFood={() => undefined} emptyWords={{ title: 'a', line: 'b' }} />;
}
const rows = () => screen.queryAllByLabelText(/ kcal$/).map((r) => r.props.accessibilityLabel);
beforeEach(() => { jest.useFakeTimers(); jest.mocked(foodApi.search).mockImplementation((async () => ({ data: { results: [thin, rich] } })) as never); });
afterEach(() => jest.useRealTimers());

it('B1: two yogurts of one name that a coach has used both stand on Recent, and both are still there once the name is typed', async () => {
  meals = [meal('2026-12-01', thin), meal('2026-12-02', rich)];
  await render(<Page />);
  const both = ['Plain yogurt, 100 g, 8 g protein, 173 kcal', 'Plain yogurt, 100 g, 4 g protein, 76 kcal'];
  expect(rows()).toEqual(both);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'plain yogurt');
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  expect(rows()).toEqual(both);
});

it('C1: a coach used one of them: the other one is found in the catalog', async () => {
  meals = [meal('2026-12-01', thin)];
  await render(<Page />);
  await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'plain yogurt');
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  expect(rows()).toEqual(['Plain yogurt, 100 g, 4 g protein, 76 kcal', 'Plain yogurt, 100 g, 8 g protein, 173 kcal']);
});
