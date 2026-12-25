/**
 * LS lens, round 2 on growth-project-mobile#1241, C1: one food under two ids whose numbers were edited at the source. The log
 * stored it with the numbers its source has today; the answer the server keeps for a day still has the row it was found by.
 * Main shows it once.
 */
import { mapFoodItem, mapLogEntryToFood, type RawFoodItem } from '../mapFoodItem';
import { matchLoggedFoods, mergeWithLoggedMatches } from '../quickLog';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, logApi: {} }));

it('C1: one food under the id it was found by and under its stored one, edited since, stands once', () => {
  const found: RawFoodItem = { id: 'off_0001', name: 'Oat Shake', brand_or_restaurant: 'Northpeak', calories: 100, protein_g: 5, carbs_g: 10, fat_g: 4, serving_description: '100 g', serving_size_grams: 100, nutrient_basis: 'PER_100G', tags: [] };
  const logged = mapLogEntryToFood({ food_item: { ...found, id: '5b0b6c1e-0000-4000-8000-000000000007', calories: 110, tags: ['off:0001'] } })!;
  expect(mergeWithLoggedMatches(matchLoggedFoods('oat shake', [logged]), [mapFoodItem(found)]).map((f) => f.calories)).toEqual([110]);
});
