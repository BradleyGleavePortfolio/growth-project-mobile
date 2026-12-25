/** MEAL-FOODS-BASE-M, point 6: the amount a tapped food opens with. The pages of LogScreen hold the same rule from the outside. */
import { firstPortion } from '../firstPortion';
import type { SearchResult } from '../types';

const food = (over: Partial<SearchResult> = {}): SearchResult => ({ id: 'a', name: 'Food', calories: 100, protein: 1, carbs: 1, fat: 1, nutrient_basis: 'PER_100G', serving_size_grams: 50, supports_volume_units: false, ...over });
const last = { last_quantity: 60, last_unit: 'g' };

describe('6: the first amount', () => {
  it.each<[string, SearchResult, number | null, string | null, number, string]>([
    ['nothing typed, never used', food(), null, null, 1, 'serving'],
    ['the last portion', food(last), null, null, 60, 'g'],
    ['a last portion in a unit the food does not offer', food({ last_quantity: 2, last_unit: 'cup' }), null, null, 1, 'serving'],
    ['"150 g chicken"', food(last), 150, 'g', 150, 'g'],
    ['"2 chicken"', food(last), 2, null, 2, 'serving'],
    ['a unit alone', food(last), null, 'oz', 1, 'oz'],
    ['"0 g"', food(last), 0, 'g', 1, 'g'],
    ['"4 slices bacon", two a serving', food({ serving_size: '2 slices (16g)' }), 4, 'slice', 2, 'serving'],
    ['"2 slices", a size and not a count', food({ serving_size: '1/4 inch slice' }), 2, 'slice', 2, 'serving'],
    ['"2 cups" of a food without cups', food({ serving_size: '1 cup', ...last }), 2, 'cup', 2, 'serving'],
    ['"2 eggs", counted by the server', food({ typed_servings: 2, ...last }), null, null, 2, 'serving'],
    ['a typed amount before the count of the server', food({ typed_servings: 2 }), 100, 'g', 100, 'g'],
  ])('%s', (_, tapped, quantity, unit, wanted, wantedUnit) => {
    expect(firstPortion(tapped, quantity, unit)).toEqual({ quantity: wanted, unit: wantedUnit });
  });
});
