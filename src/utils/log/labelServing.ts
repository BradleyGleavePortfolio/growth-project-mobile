import { calcMacros } from './macros';
import type { SearchResult } from './types';

// FOOD-SEARCH-M: the one rule for "the server sent a serving of its own" ("1 bottle (340 ml)", 340). The operator's FOOD ROW
// CONTRACT keeps the per-100 g numbers and puts the serving in the serving fields; growth-project-backend#1292 marks a label
// serving it checked label_serving: true (Open Food Facts and the brand list). MEAL-CLOCK: a live USDA bottle or bar carries no
// mark and says its piece. FOOD-FIRST: so does every everyday food with a portion of its own ("1 cup", 234): a tap opens the
// page on one of it (firstPortion), so the row says "1 cup" and 166, not "100 g" and 71. The server sends 100 where a source
// gives a portion no weight, or has none: without the mark, 100 grams stays "100 g".
export function hasLabelServing(item: SearchResult): boolean {
  const words = item.serving_size?.trim();
  const grams = item.serving_size_grams;
  return item.nutrient_basis !== 'PER_SERVING' && !!words
    && typeof grams === 'number' && Number.isFinite(grams) && grams > 0 && (item.label_serving === true || grams !== 100);
}

/**
 * The row's portion words (as sent, but "1 BAR" as "1 bar") and one serving's numbers: the calcMacros call the portion
 * sheet makes for the default pick (1 serving, firstPortion.ts), so the row shows what that pick logs. Null for a row of 100 g.
 */
export function labelServingFacts(item: SearchResult): { portion: string; calories: number; protein: number } | null {
  if (!hasLabelServing(item) || !item.serving_size) return null;
  const { calories, protein } = calcMacros(item, 1, 'serving');
  const words = item.serving_size;
  return { portion: /[a-z]/.test(words) ? words : words.toLowerCase(), calories, protein };
}
