import { calcMacros } from './macros';
import type { SearchResult } from './types';

// MEAL-CLOCK: a drink or a bar is eaten by the piece ("1 bottle", "1 BAR (60 g)"), so it needs no mark: a live USDA row and a
// stored food carry none, and read by 100 g. The server sends 100 where a source gives a piece no weight: then it is not known.
const PIECE = /^\d+(?:\.\d+)?\s*(?:bottle|bar|can|carton|shake|drink)s?\b/i;

// FOOD-SEARCH-M: the one rule for "the server sent a label serving" ("1 bottle (340 ml)", 340). The operator's FOOD ROW
// CONTRACT keeps the per-100 g numbers and puts a label serving in the existing serving fields. FOOD-SEARCH-FIX-BE's
// CONTRACT (growth-project-backend#1292) marks that row label_serving: true: an Open Food Facts row that passed its
// check, and a USDA brand row may carry the mark too; no catalog or stored row does. The rule reads the mark alone
// (FOOD-SEARCH-M-R), but for a PIECE: any other unmarked row keeps today's line whatever its serving fields hold, and a
// marked row needs words and grams for one serving.
export function hasLabelServing(item: SearchResult): boolean {
  const words = item.serving_size?.trim();
  const grams = item.serving_size_grams;
  return item.nutrient_basis !== 'PER_SERVING' && !!words && (item.label_serving === true || (PIECE.test(words) && grams !== 100))
    && typeof grams === 'number' && Number.isFinite(grams) && grams > 0;
}

/**
 * A label row's portion words (as sent, but "1 BAR" as "1 bar") and one serving's numbers: the calcMacros call the
 * portion sheet makes for the default pick (1 serving), so the row shows what that pick logs. Null for any other row.
 */
export function labelServingFacts(item: SearchResult): { portion: string; calories: number; protein: number } | null {
  if (!hasLabelServing(item) || !item.serving_size) return null;
  const { calories, protein } = calcMacros(item, 1, 'serving');
  const words = item.serving_size;
  return { portion: /[a-z]/.test(words) ? words : words.toLowerCase(), calories, protein };
}
