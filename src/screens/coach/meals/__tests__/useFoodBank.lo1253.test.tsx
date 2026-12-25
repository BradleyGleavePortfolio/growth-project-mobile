/** AUDIT LO round 1 on growth-project-mobile#1253: an own food comes back with the amount that was eaten, whatever the row of the day counts by. */
import { act, renderHook } from '@testing-library/react-native';
import { calcMacros } from '../../../../utils/log/macros';
import { mapFoodItem } from '../../../../utils/log/mapFoodItem';
import { unitOptionsFor, type SearchResult } from '../../../../utils/log/types';
import { useFoodBank } from '../useFoodBank';

const mockSearch = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, foodApi: { search: (...a: unknown[]) => mockSearch(...a) } }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));

/** One food of 5.9 kcal a gram, as the database may hold it from day to day; `portion`: what one serving weighs. */
const raw = (basis: 'PER_100G' | 'PER_SERVING', portion: number, spoons: boolean) => {
  const by = basis === 'PER_100G' ? 1 : portion / 100;
  return { id: 'f', name: 'Peanut butter', calories: 590 * by, protein_g: 22 * by, carbs_g: 22 * by, fat_g: 48 * by, nutrient_basis: basis, serving_description: `${portion} g`, serving_size_grams: portion,
    supports_volume_units: spoons, ...(spoons ? { cup_grams: 256, tbsp_grams: 16, tsp_grams: 5.33 } : {}) };
};
const SHAPES = [raw('PER_100G', 100, false), raw('PER_100G', 100, true), raw('PER_100G', 32, true), raw('PER_100G', 32, false), raw('PER_SERVING', 32, true), raw('PER_SERVING', 32, false), raw('PER_SERVING', 100, true)];
const spoon: Record<string, number> = { cup: 256, tbsp: 16, tsp: 5.33 };
const weight = (food: SearchResult, quantity: number, unit: string) => (unit === 'g' ? quantity : unit === 'oz' ? quantity * 28.3495 : unit === 'serving' ? quantity * (food.serving_size_grams ?? 100) : quantity * spoon[unit]);
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const comesBack = async (own: SearchResult, row: object) => {
  mockSearch.mockResolvedValue({ data: { results: [row] } });
  const { result, unmount } = await renderHook(() => useFoodBank([own], [own]));
  await act(async () => { result.current.view.onSearchChange('peanut'); });
  await act(async () => { await jest.advanceTimersByTimeAsync(700); });
  const [food] = result.current.view.searchResults;
  const first = result.current.first(food);
  await unmount();
  return { food, first };
};
it('LO 1a: every shape of the own food against every shape of the row, every unit, four amounts: the same weight and the same calories', async () => {
  const wrong: string[] = [];
  let tried = 0;
  for (const mine of SHAPES) for (const row of SHAPES) {
    const kept = mapFoodItem(mine as never);
    for (const unit of unitOptionsFor(kept)) for (const quantity of [0.5, 1, 2, 3.3]) {
      const own = { ...kept, last_quantity: quantity, last_unit: unit };
      const { food, first } = await comesBack(own, row);
      tried += 1;
      const eaten = weight(kept, quantity, unit);
      const now = calcMacros(food, first.quantity, first.unit).calories;
      if (Math.abs(weight(food, first.quantity, first.unit) - eaten) > 0.02 || Math.abs(now - eaten * 5.9) > 1 || !unitOptionsFor(food).includes(first.unit)) wrong.push(`${quantity} ${unit} of ${JSON.stringify(mine)} -> ${JSON.stringify(first)} ${now}`);
    }
  }
  expect(tried).toBeGreaterThan(500);
  expect(wrong).toEqual([]);
}, 120000);
it('LO 1b: an own food nobody weighed, or a row nobody weighed: the food stays as the meal kept it', async () => {
  const bottle = { ...mapFoodItem({ ...raw('PER_SERVING', 32, false), serving_size_grams: 0, serving_description: '1 bottle', calories: 150 } as never), last_quantity: 2, last_unit: 'serving' };
  expect(await comesBack(bottle, SHAPES[0])).toMatchObject({ food: { calories: 150 }, first: { quantity: 2, unit: 'serving' } });
  const spooned = { ...mapFoodItem(SHAPES[2] as never), last_quantity: 2, last_unit: 'tbsp' };
  expect(await comesBack(spooned, { ...SHAPES[4], serving_size_grams: 0 })).toMatchObject({ food: { calories: 590 }, first: { quantity: 2, unit: 'tbsp' } });
});
