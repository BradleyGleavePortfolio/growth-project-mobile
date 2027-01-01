import { MealType } from '../../types';
import { densityGramsFor } from './macros';

// Imported foods use per-100g nutrition. Custom foods may instead describe
// one whole portion, so their declared PER_SERVING basis must be preserved.
export type NutrientBasis = 'PER_100G' | 'PER_SERVING';

export interface SearchResult {
  id?: string;
  name: string;
  // Macros on the declared nutrient_basis.
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  serving_size?: string;
  // Grams in one "serving" of this food (e.g. 28 for almonds, 118 for a
  // medium banana). Used by calcMacros when the user picks unit='serving'.
  serving_size_grams?: number;
  // FOOD-SEARCH-M-R: true only on a row whose serving fields hold the label's own serving, checked by the server
  // (FOOD-SEARCH-FIX-BE's CONTRACT, growth-project-backend#1292): an Open Food Facts row, and a USDA brand row may
  // carry it too. Absent on every other row.
  label_serving?: boolean;
  brand?: string | null;
  image_url?: string | null;

  // Set by the backend mapper. Always 'PER_100G' for newly imported foods;
  // legacy rows may still surface 'PER_SERVING'. calcMacros honors both.
  nutrient_basis?: NutrientBasis;

  // True when the backend knows a density for this food's category and can
  // therefore convert cup/tbsp/tsp to grams. When false, the picker hides
  // those chips to avoid producing wrong numbers.
  supports_volume_units?: boolean;

  // Optional precomputed gram weights for one cup / tablespoon / teaspoon of
  // this food (backend-provided when supports_volume_units is true). If the
  // backend omits them, mobile falls back to a category-keyed density table
  // (see densityGramsFor() in macros.ts).
  cup_grams?: number;
  tbsp_grams?: number;
  tsp_grams?: number;

  // Food category (e.g. 'oats', 'milk', 'oil'). Used as the fallback key for
  // the local density table when the backend doesn't ship explicit gram
  // weights for cup/tbsp/tsp.
  food_category?: string;

  // FOOD-IMAGES-M (#192-E6): the food group the server sends (a stored row's category: tag, a live USDA hit's
  // category), set by the mappers; the add sheet draws its line drawing from it. Never food_category's value.
  food_group?: string;

  // BRAND-FOODS-M: true on an Open Food Facts food, live or stored, set by the mappers; a list that shows one shows
  // its credit line (OpenFoodFactsCredit). Absent on every other food and in a copy an older app version kept.
  from_open_food_facts?: boolean;

  // BOWL-PHONE: the chain's key on a meal this client built at its counter. Absent on every other food.
  built_at?: string;

  // FOOD-PAGES-WEEK-ONE-M: how many of this food's own portions the typed words ask for, as the server counted them (2 for
  // "2 eggs" on "1 large (50g)"). On a found food only; it opens the portion there and is saved nowhere.
  typed_servings?: number;

  // Set for foods taken from the client's own log: the portion logged last
  // time (prefilled in the quantity picker) and whether this result came
  // from the log rather than the catalog search.
  last_quantity?: number;
  last_unit?: string;
  from_log?: boolean;
}

export const MEAL_SECTIONS: { type: MealType; label: string; icon: string }[] = [
  { type: 'breakfast', label: 'Breakfast', icon: 'sunny-outline' },
  { type: 'lunch', label: 'Lunch', icon: 'restaurant-outline' },
  { type: 'dinner', label: 'Dinner', icon: 'moon-outline' },
  { type: 'snack', label: 'Snacks', icon: 'cafe-outline' },
];

// Mass-based chips are always available. Volume chips (cup/tbsp/tsp) are
// gated behind FoodItem.supports_volume_units — see unitOptionsFor() below.
export const MASS_UNIT_OPTIONS = ['serving', 'g', 'oz'] as const;
export const VOLUME_UNIT_OPTIONS = ['cup', 'tbsp', 'tsp'] as const;
export const UNIT_OPTIONS: readonly string[] = [
  ...MASS_UNIT_OPTIONS,
  ...VOLUME_UNIT_OPTIONS,
];

// Offer only conversions the app can actually calculate.
export function unitOptionsFor(food: Partial<SearchResult> | null | undefined): readonly string[] {
  if (food?.nutrient_basis === 'PER_SERVING' && !(food.serving_size_grams && food.serving_size_grams > 0)) {
    return ['serving'];
  }
  const volumeUnits = !food || food.supports_volume_units === false
    ? []
    : VOLUME_UNIT_OPTIONS.filter((unit) => {
        const grams = densityGramsFor(food, unit);
        return grams != null && grams > 0;
      });
  return [...MASS_UNIT_OPTIONS, ...volumeUnits];
}

const UNIT_WORDS: Record<string, string> = { gram: 'g', ounce: 'oz', tablespoon: 'tbsp', tb: 'tbsp', teaspoon: 'tsp', pc: 'piece' };
const unitWord = (word: string) => {
  const one = word.toLowerCase().replace(/s$/, '');
  return UNIT_WORDS[one] ?? one;
};
// "2 slices (16g)", "1/2 cup dry", "1 PAN FRIED SLICE": a number, and the words after it up to a figure, a comma or a bracket.
const SERVING_WORDS = /^\s*(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*([a-z]+(?:[\s.-]+[a-z]+)*)/i;
// A measure or a pack that stands before the unit is what the number counts: "1 cup slices", "3 oz spiral slice".
const COUNTED_FIRST = /^(cup|tbsp|tsp|m?l|k?g|fl|oz|lb|pound|serving|portion|order|pack(age|et)?|pkg|pouch|bag|box|container|can|jar|bottle|tub|tray|bowl|dozen|half)$/;
const LENGTH = /^(in|inch|inches|cm|mm)$/i;

/**
 * FOOD-PAGES-WEEK-ONE-M: servings for an amount typed in a unit the food does not offer ("4 slices" of a food whose
 * serving is "2 slices (16g)" is 2). Where its serving words do not count that unit it is 1 serving, never a guess.
 */
export function typedServings(quantity: number, unit: string, servingWords: string | undefined): number {
  const [, count, parts = '1', after = ''] = SERVING_WORDS.exec(servingWords ?? '') ?? [];
  const number = Number(count) / Number(parts);
  const words = after.split(/[\s.-]+/);
  const what = unitWord(unit);
  const at = words.findIndex((word) => unitWord(word) === what);
  // How big one slice is ("1/4 inch slice", "4.3 oz slice"), or its share of the whole ("1/8 pizza slice"), counts none.
  const size = /^(slice|piece)$/.test(what) && at > 0
    && (LENGTH.test(words[0]) || (at === 1 && unitWord(words[0]) === 'oz'));
  const each = number > 0 && (size || (what === 'slice' && at > 0 && number < 1)) ? 1 : number;
  // "1 oz slice" is one slice; "2 oz slices" and "1 oz pieces" are ounces of them.
  const ounceEach = each === 1 && !/s$/i.test(words[at] ?? '');
  const countsElse = words.slice(0, Math.max(at, 0)).map(unitWord).some((word) => COUNTED_FIRST.test(word) && !(ounceEach && word === 'oz'));
  if (at < 0 || countsElse || !(each > 0 && each < Infinity)) return 1;
  return Math.max(0.01, Math.round((quantity / each) * 100) / 100);
}
