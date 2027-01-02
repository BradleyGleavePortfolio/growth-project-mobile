// Macro math for the food logger.
//
// Canonical basis: every SearchResult carries per-100g macros (calories,
// protein_g, carbs_g, fat_g). The backend normalizes USDA / OpenFoodFacts
// rows to this basis at import time and sets `nutrient_basis: 'PER_100G'`.
//
// `quantityMultiplier(food, qty, unit)` produces a single scalar to multiply
// those per-100g macros by. The math:
//   g     →  qty / 100
//   oz    →  (qty * 28.3495) / 100
//   serving → (qty * food.serving_size_grams) / 100      (28g almonds → 0.28)
//   cup / tbsp / tsp → (qty * gramsPerVolumeUnit) / 100
//
// For volume units we prefer backend-supplied gram weights on the FoodItem
// (`cup_grams`, `tbsp_grams`, `tsp_grams`). If absent, we look up a small
// category-keyed density table — graceful degradation rather than the
// previous silent `multiplier = qty` fall-through that produced 2-4× errors.
//
// PER_SERVING rows (including custom foods) belong to one described portion.
// Serving counts scale directly; mass and volume use that portion's gram
// weight when it is known.

import type { SearchResult } from './types';

const OZ_TO_GRAMS = 28.3495;

// Category-keyed densities for the picker's cup/tbsp/tsp chips. Values are
// grams per US cup, tablespoon, and teaspoon — derived from USDA reference
// densities (rounded to whole grams). Kept small on purpose: the backend is
// the source of truth for densities and will ship explicit gram weights on
// the FoodItem for foods whose category lives outside this table.
//
// Volumes are US customary: 1 cup = 16 tbsp = 48 tsp.
const CATEGORY_DENSITY_GRAMS: Record<string, { cup: number; tbsp: number; tsp: number }> = {
  // Liquids
  water: { cup: 237, tbsp: 15, tsp: 5 },
  milk: { cup: 244, tbsp: 15, tsp: 5 },
  juice: { cup: 248, tbsp: 16, tsp: 5 },
  oil: { cup: 218, tbsp: 14, tsp: 5 },
  // Dry pantry staples
  oats: { cup: 81, tbsp: 5, tsp: 2 },
  rice_dry: { cup: 185, tbsp: 12, tsp: 4 },
  rice_cooked: { cup: 158, tbsp: 10, tsp: 3 },
  flour: { cup: 125, tbsp: 8, tsp: 3 },
  sugar: { cup: 200, tbsp: 13, tsp: 4 },
  // Generic catch-alls
  cereal: { cup: 30, tbsp: 2, tsp: 1 },
  yogurt: { cup: 245, tbsp: 15, tsp: 5 },
};

// Resolves grams for one unit of the requested volume. Prefers the explicit
// per-food values when present, falls back to the category density table,
// returns null when neither is available so the caller can decide what to do.
export function densityGramsFor(
  food: Pick<SearchResult, 'cup_grams' | 'tbsp_grams' | 'tsp_grams' | 'food_category'>,
  unit: 'cup' | 'tbsp' | 'tsp',
): number | null {
  if (unit === 'cup' && typeof food.cup_grams === 'number') return food.cup_grams;
  if (unit === 'tbsp' && typeof food.tbsp_grams === 'number') return food.tbsp_grams;
  if (unit === 'tsp' && typeof food.tsp_grams === 'number') return food.tsp_grams;
  const cat = food.food_category?.toLowerCase();
  if (cat && CATEGORY_DENSITY_GRAMS[cat]) {
    return CATEGORY_DENSITY_GRAMS[cat][unit];
  }
  return null;
}

/**
 * "4 oz (113g)": an ounce of this food is a fourth of its own 113 g, so a serving of it is 4 oz, not 3.99, with the same
 * calories. Only where the label rounds 28 to 28.35 g an ounce to whole grams; any other food is weighed by the plain ounce.
 */
function ounceGrams(food: Weighed | null | undefined): number {
  const ounces = Number(/(\d+(?:\.\d+)?)\s*(?:oz|ounces?)\b/i.exec(food?.serving_size ?? '')?.[1]);
  const grams = servingGrams(food);
  return ounces > 0 && grams != null && grams >= ounces * 28 - 0.5 && grams <= ounces * OZ_TO_GRAMS + 0.5 ? grams / ounces : OZ_TO_GRAMS;
}

// Returns the scalar to multiply the food's per-100g macros by. Falls back to
// qty (legacy behaviour) for unrecognised units rather than throwing, so the
// UI never wedges on a malformed input.
export function quantityMultiplier(
  food: (Weighed & Pick<SearchResult, 'cup_grams' | 'tbsp_grams' | 'tsp_grams' | 'food_category'>) | null | undefined,
  qty: number,
  unit: string,
): number {
  const u = (unit || '').trim().toLowerCase();
  const perServing = food?.nutrient_basis === 'PER_SERVING';
  const basisGrams = perServing ? food?.serving_size_grams : 100;
  // A per-serving food can be weighed only when the serving's weight is known.
  // The picker hides weight units otherwise.
  if (u === 'g') return basisGrams ? qty / basisGrams : qty;
  if (u === 'oz') return basisGrams ? (qty * ounceGrams(food)) / basisGrams : qty;
  if (u === 'serving') {
    if (perServing) return qty;
    const grams = food?.serving_size_grams ?? 100;
    return (qty * grams) / 100;
  }
  if (u === 'cup' || u === 'tbsp' || u === 'tsp') {
    const grams = food ? densityGramsFor(food, u) : null;
    if (grams != null && basisGrams) return (qty * grams) / basisGrams;
    // No density: treat one unit as one 100g portion. Picker should have
    // hidden these chips when supports_volume_units is false; this branch
    // exists only as a defensive fall-back.
    return qty;
  }
  return qty;
}

type Weighed = Pick<SearchResult, 'nutrient_basis' | 'serving_size' | 'serving_size_grams' | 'label_serving'>;
const WEIGHT_IN_WORDS = /(\d+(?:\.\d+)?)\s*g(?:rams?)?\b/i;

/**
 * LAST-MENDS-3: what one serving weighs, or null where nobody knows. Per 100 g the server sends 100 for a portion without a
 * weight (labelServing.ts), so 100 is a weight only where the label or the words say it, or where the food has no portion of its own.
 */
export function servingGrams(food: Weighed | null | undefined): number | null {
  const grams = food?.serving_size_grams;
  const known = typeof grams === 'number' && grams > 0 ? grams : null;
  if (!food || food.nutrient_basis === 'PER_SERVING' || food.label_serving) return known;
  if (grams != null && grams !== 100) return known;
  const words = food.serving_size?.trim();
  return !words || Number(WEIGHT_IN_WORDS.exec(words)?.[1]) === 100 ? 100 : null;
}

const shownGrams = (grams: number) => (grams < 10 ? Math.round(grams * 10) / 10 : Math.round(grams));

/** "1 serving = 1 scoop, 30 g": the serving in its own words, and its grams where they are known and not in the words. */
export function servingLine(food: Weighed | null | undefined): string | null {
  const words = food?.serving_size?.trim();
  const grams = servingGrams(food);
  const weight = grams != null && !(words && WEIGHT_IN_WORDS.test(words)) ? `${shownGrams(grams)} g` : '';
  const said = [words, weight].filter(Boolean).join(', ');
  return said && `1 serving = ${said}`;
}

/**
 * LAST-MENDS-3: the same amount of a food in another unit (120 g of a breast of 172 g is 0.7 servings), or null where the weight
 * of a serving is not known. `multiplierOf` is the rule the page counts with.
 */
export function amountIn(
  food: Weighed | null | undefined, quantity: number, from: string, to: string, multiplierOf: (quantity: number, unit: string) => number,
): number | null {
  const servings = from === 'serving' || to === 'serving';
  if (servings && food?.nutrient_basis !== 'PER_SERVING' && servingGrams(food) == null) return null;
  const amount = multiplierOf(quantity, from) / multiplierOf(1, to);
  if (!Number.isFinite(amount)) return null;
  return (to === 'g' ? shownGrams(amount) : Math.round(amount * 100) / 100) || null;
}

export interface MacroBundle {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function calcMacros(food: SearchResult, qty: number, unit: string): MacroBundle {
  const multiplier = quantityMultiplier(food, qty, unit);
  // B4: NaN-safe — when an upstream macro is unknown the bundle exposes NaN
  // so the caller (logSubmit / UI) can refuse the save instead of writing 0.
  const scale = (v: number) =>
    Number.isFinite(v) ? Math.round(v * multiplier) : NaN;
  const scale1 = (v: number) =>
    Number.isFinite(v) ? Math.round(v * multiplier * 10) / 10 : NaN;
  return {
    calories: scale(food.calories),
    protein: scale1(food.protein),
    carbs: scale1(food.carbs),
    fat: scale1(food.fat),
  };
}

// B4: parse a user-typed quantity string ("1.5", "0,75", " 2 ") into a
// finite number, or null when the input cannot be turned into a positive
// quantity. Accepts comma-as-decimal for locales that use it. Centralising
// this means manual entry, search-log, and the AI-prefill path all agree on
// what "no value" means.
export function parseQuantityInput(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  const trimmed = pointNumber(raw);
  if (!trimmed) return null;
  const n = Number.parseFloat(trimmed);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * What was typed in a number box, with a point for its decimals. A comma before each three digits marks the thousands
 * ("1,200" is twelve hundred), one before one or two digits, or after a 0, the decimals ("10,5", "0,375"). Any other
 * comma is "NaN": the box is then said to be wrong, never read as its first digits.
 */
export function pointNumber(raw: string): string {
  const typed = raw.trim();
  if (!typed.includes(',')) return typed;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(typed)) return typed.replace(/,/g, '');
  return /^(\d*,\d{0,2}|0,\d+)$/.test(typed) ? typed.replace(',', '.') : 'NaN';
}
