import { calcMacros } from './macros';
import type { SearchResult } from './types';

// FOOD-SEARCH-M: the one rule for "the server sent a label serving" ("1 bottle (340 ml)", 340). The operator's FOOD ROW
// CONTRACT keeps the per-100 g numbers and puts a label serving in the existing serving fields. Until
// FOOD-SEARCH-FIX-BE's CONTRACT names its own rule, it is an Open Food Facts row (id off_) whose serving is not the
// '100g' and 100 the server at e7bc67f1 sends for every such row (food.service.ts:965-970): no row that server sends
// changes, and a USDA row that already carries its package serving keeps today's line.
export function hasLabelServing(item: SearchResult): boolean {
  const words = item.serving_size?.trim();
  const grams = item.serving_size_grams;
  return !!item.id?.startsWith('off_') && item.nutrient_basis !== 'PER_SERVING' && !!words && words !== '100g'
    && typeof grams === 'number' && Number.isFinite(grams) && grams > 0 && grams !== 100;
}

/**
 * A label row's portion words (as sent) and one serving's numbers: the calcMacros call the portion sheet makes for
 * the default pick (1 serving, LogScreen.tsx:350-351), so the row shows what that pick logs. Null for any other row.
 */
export function labelServingFacts(item: SearchResult): { portion: string; calories: number; protein: number } | null {
  if (!hasLabelServing(item) || !item.serving_size) return null;
  const { calories, protein } = calcMacros(item, 1, 'serving');
  return { portion: item.serving_size, calories, protein };
}
