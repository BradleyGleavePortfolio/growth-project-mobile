import { calcMacros } from './macros';
import type { SearchResult } from './types';

// FOOD-SEARCH-M: the one rule for "the server sent a serving of its own" ("1 bottle (340 ml)", 340). The operator's FOOD ROW
// CONTRACT keeps the per-100 g numbers and puts the serving in the serving fields; growth-project-backend#1292 marks a label
// serving it checked label_serving: true (Open Food Facts and the brand list). FOOD-FIRST: the everyday foods come without
// the mark and with a portion of their own ("1 cup", 234), and a tap opens the page on one of it (firstPortion), so their row
// says it too: "1 cup" and 166, not "100 g" and 71. Without the mark, 100 grams is the 100 g a row gets when it has no portion.
export function hasLabelServing(item: SearchResult): boolean {
  const words = item.serving_size?.trim();
  const grams = item.serving_size_grams;
  return item.nutrient_basis !== 'PER_SERVING' && !!words
    && typeof grams === 'number' && Number.isFinite(grams) && grams > 0 && (item.label_serving === true || grams !== 100);
}

/**
 * The row's portion words (as sent) and one serving's numbers: the calcMacros call the portion sheet makes for the
 * default pick (1 serving, firstPortion.ts), so the row shows what that pick logs. Null for a row of 100 g.
 */
export function labelServingFacts(item: SearchResult): { portion: string; calories: number; protein: number } | null {
  if (!hasLabelServing(item) || !item.serving_size) return null;
  const { calories, protein } = calcMacros(item, 1, 'serving');
  return { portion: item.serving_size, calories, protein };
}
