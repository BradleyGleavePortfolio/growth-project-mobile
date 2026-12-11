import { calcMacros } from './macros';
import type { SearchResult } from './types';

// FOOD-SEARCH-M: the one rule for "the server sent a label serving" ("1 bottle (340 ml)", 340). The operator's FOOD ROW
// CONTRACT keeps the per-100 g numbers and puts a label serving in the existing serving fields. FOOD-SEARCH-FIX-BE's
// CONTRACT (growth-project-backend#1292) marks that row label_serving: true and no other (USDA, catalog and stored
// rows, and an Open Food Facts row that failed its check), so the rule reads the mark (FOOD-SEARCH-M-R): an unmarked
// row keeps today's line whatever its serving fields hold, and a marked row needs words and grams for one serving.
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
