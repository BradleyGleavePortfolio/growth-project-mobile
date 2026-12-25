import { typedServings, unitOptionsFor, type SearchResult } from './types';

/**
 * MEAL-FOODS-BASE-M: the amount a tapped food opens with. A portion typed into the search wins; otherwise a food from the
 * person's own list starts at the portion used last time, and any other at one serving.
 * FOOD-PAGES-WEEK-ONE-M (parts 4 and 8): a typed unit this food does not offer ("2 slices") is counted in its own servings;
 * with no unit typed, the server's count of its portions ("2 eggs") comes before the last portion.
 */
export function firstPortion(food: SearchResult, parsedQuantity: number | null, parsedUnit: string | null): { quantity: number; unit: string } {
  const allowed = unitOptionsFor(food);
  const typed = parsedQuantity && parsedQuantity > 0 ? parsedQuantity : null;
  const typedUnit = parsedUnit && allowed.includes(parsedUnit) ? parsedUnit : null;
  const servings = typed != null && parsedUnit
    ? (typedUnit ? undefined : typedServings(typed, parsedUnit, food.serving_size)) : food.typed_servings;
  if (servings != null) return { quantity: servings, unit: 'serving' };
  if (typed == null && typedUnit == null && food.last_quantity && food.last_unit && allowed.includes(food.last_unit)) {
    return { quantity: food.last_quantity, unit: food.last_unit };
  }
  return { quantity: typed ?? 1, unit: typedUnit ?? 'serving' };
}
