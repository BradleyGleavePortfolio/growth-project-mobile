/**
 * MEAL-FOODS-BASE-M: what one food of a coach's meal is. A meal's items (mealTemplatesApi) hold a line for each food: its
 * words, its four numbers, its amount, and a small copy of the food as the search gave it, so the portion page can open it
 * again and count the same. Plain functions, no page in here.
 */
import type { MealTemplate, MealTemplateItem } from '../../api/mealTemplatesApi';
import { joinNames, same, type DaySlot, type MealFood } from './foodDay';
import { calcMacros } from './macros';
import { formatPortion } from './quickLog';
import { unitOptionsFor, type SearchResult } from './types';

/** All that is kept of a food: nothing of a person (no last amount, nobody's log) and no picture. */
const KEPT = [
  'id', 'name', 'brand', 'calories', 'protein', 'carbs', 'fat', 'nutrient_basis', 'serving_size', 'serving_size_grams', 'label_serving', 'supports_volume_units',
  'cup_grams', 'tbsp_grams', 'tsp_grams', 'food_category', 'food_group', 'from_open_food_facts',
] as const;
export type FoodCopy = Partial<Pick<SearchResult, (typeof KEPT)[number]>>;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isThere = (value: unknown) => (typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string' ? value.trim() !== '' : value != null);
const copyOf = (food: Partial<SearchResult>): FoodCopy => Object.fromEntries(KEPT.filter((key) => isThere(food[key])).map((key) => [key, food[key]]));

/** 1: one food as a meal keeps it. A number nobody knows is left out, never a 0; `grams` only when the amount is in grams. */
export function mealLine(food: SearchResult, quantity: number, unit: string): MealTemplateItem {
  const { calories, protein, carbs, fat } = calcMacros(food, quantity, unit);
  const numbers = { kcal: calories, protein_g: protein, carbs_g: carbs, fats_g: fat };
  return {
    name: food.name.trim() || (food.brand ?? '').trim(),
    portion: portionWords(food, quantity, unit),
    ...(unit === 'g' ? { grams: Math.round(quantity * 100) / 100 } : {}),
    ...Object.fromEntries(Object.entries(numbers).filter(([, n]) => isNumber(n)).map(([key, n]) => [key, Math.round(n)])),
    quantity,
    unit,
    food: copyOf(food),
  };
}

/** The food of a saved line for the search and the portion page, with its amount as the last one; null for a line without one. */
export function foodOfLine(line: MealTemplateItem | null | undefined): SearchResult | null {
  const kept = line?.food;
  if (!line || !kept || typeof kept !== 'object') return null;
  const { calories, protein, carbs, fat } = kept;
  const name = [kept.name, line.name, kept.brand].find((words) => typeof words === 'string' && words.trim());
  if (!name || !isNumber(calories) || !isNumber(protein) || !isNumber(carbs) || !isNumber(fat)) return null;
  const food: SearchResult = { ...copyOf(kept), name, calories, protein, carbs, fat };
  const { quantity, unit } = line;
  return isNumber(quantity) && quantity > 0 && unit && unitOptionsFor(food).includes(unit) ? { ...food, last_quantity: quantity, last_unit: unit } : food;
}

export interface MealNumbers { calories_kcal: number; protein_g: number; carbs_g: number; fats_g: number }

/** 2: a meal's numbers are the sum of its lines as they stand there. Null without lines, or when one of them lacks a number. */
export function mealSum(lines: readonly MealTemplateItem[] | null | undefined): MealNumbers | null {
  const sum: MealNumbers = { calories_kcal: 0, protein_g: 0, carbs_g: 0, fats_g: 0 };
  for (const line of lines ?? []) {
    if (!line || !isNumber(line.kcal) || !isNumber(line.protein_g) || !isNumber(line.carbs_g) || !isNumber(line.fats_g)) return null;
    sum.calories_kcal += line.kcal;
    sum.protein_g += line.protein_g;
    sum.carbs_g += line.carbs_g;
    sum.fats_g += line.fats_g;
  }
  return lines?.length ? sum : null;
}

const ONLY_GRAMS = /^\s*[\d.]+\s*g(rams?)?\s*$/i;

/** 3: "150 g", "1 cup", "1 large (50g)", "2 x 1 large (50g)". A food per 100 g without a portion of its own says the grams. */
export function portionWords(food: SearchResult, quantity: number, unit: string): string {
  if (unit !== 'serving') return formatPortion(quantity, unit);
  const words = food.serving_size?.trim();
  const perServing = food.nutrient_basis === 'PER_SERVING';
  // A portion somebody typed in and nobody weighed has the weight 0 (logSubmit.ts): that is no weight.
  const grams = perServing ? food.serving_size_grams || undefined : food.serving_size_grams ?? 100;
  // Words nobody weighed ("1 cup" of a food per 100 g) are not what the numbers count.
  const own = !!words && (perServing || (food.serving_size_grams ?? 0) > 0) && !(grams != null && ONLY_GRAMS.test(words));
  if (own) return Math.round(quantity * 100) === 100 ? words : `${Math.round(quantity * 100) / 100} x ${words}`;
  return perServing && (grams == null || !words) ? formatPortion(quantity, unit) : formatPortion(quantity * (grams ?? 100), 'g');
}

/** 4: a food's name up to its first comma. */
export const shortName = (name: string) => name.split(',')[0].trim() || name.trim();

/** The most letters the server takes for a meal's name. */
const NAME_LETTERS = 120;

/**
 * "Chicken breast, white rice and broccoli": whole short names, each once; one that does not fit in `letters` is left out whole.
 * Where not one of them fits, the first goes as far as its whole words do: a meal of foods is never without a name.
 */
export function joinShortNames(names: readonly string[], letters = NAME_LETTERS, join = joinNames): string {
  let kept: string[] = [];
  const short = names.map(shortName).filter(Boolean);
  for (const name of short) {
    // "White rice" goes on small in the middle of a line; "BBQ sauce" and "Protein Shake" are written their own way.
    const word = kept.length === 0 ? name[0].toUpperCase() + name.slice(1) : /^[A-Z][^A-Z]*$/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
    if (kept.some((k) => k.toLowerCase() === word.toLowerCase())) continue;
    if (join([...kept, word]).length <= letters) kept = [...kept, word];
  }
  if (kept.length || !short.length) return join(kept);
  const cut = (short[0][0].toUpperCase() + short[0].slice(1)).slice(0, letters + 1);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : letters).trim();
}

/** A number stays on the line of its letter ("F 10"), and no line starts with a dot. */
export const unbroken = (numbers: string) => numbers.replace(/ (?=[\dk·])/g, '\u00a0');

/** MEAL-FOODS-PLAN-M: the foods of a meal in one line, "Chicken breast, white rice, avocado, broccoli"; "" without foods. */
export const foodsLine = (items: readonly MealTemplateItem[] | null | undefined) => joinShortNames((Array.isArray(items) ? items : []).map((food) => food?.name ?? ''), Infinity, (names) => names.join(', '));

/** MEAL-FOODS-EAT-M: what is logged of a meal, under its name; a slot of the day is its whole meal. */
export type Eaten = Pick<DaySlot, 'name' | 'kcal' | 'protein' | 'carbs' | 'fat'>;

/** A part can be logged of a meal with two foods or more, each with its four numbers. */
export const hasParts = (foods: readonly MealFood[]) => foods.length > 1 && mealSum(foods) !== null;

/**
 * What the ticked foods of a meal are. All of them are the meal itself; a part is their sum under their short names. The Food
 * day calls an entry with the meal's own name "Logged as planned", so a part that would bear it is "Part of" the meal, and so
 * is one whose names are too long: never a list that leaves a food out.
 */
export function eatenOf(meal: Eaten, foods: readonly MealFood[], ticks: readonly boolean[]): Eaten {
  const ate = foods.filter((_, i) => ticks[i]);
  if (ate.length === foods.length) return meal;
  const sum = mealSum(ate);
  const names = joinShortNames(ate.map((f) => f.name), Infinity);
  return {
    name: names.length > NAME_LETTERS || same(names, meal.name) ? `Part of ${meal.name.trim()}` : names,
    kcal: sum?.calories_kcal ?? 0, protein: sum?.protein_g ?? 0, carbs: sum?.carbs_g ?? 0, fat: sum?.fats_g ?? 0,
  };
}

/**
 * 5: a coach's own foods, from the meals they made. Recent: the newest meal first, each food once with the amount used last.
 * Frequent: the food in most meals first, the newest of two alike. One food is one id, or one name with the same numbers
 * (the database keeps a found food under an id of its own).
 */
export function foodsOfMeals(meals: readonly MealTemplate[]): { recent: SearchResult[]; frequent: SearchResult[] } {
  const foods: { food: SearchResult; meals: number; last: MealTemplate | null }[] = [];
  const byKey = new Map<string, (typeof foods)[number]>();
  const newest = [...meals].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  for (const meal of newest) {
    for (const line of Array.isArray(meal.items) ? [...meal.items].reverse() : []) {
      const id = line?.food?.id;
      let row = id ? byKey.get(id) : undefined;
      if (!row) {
        const food = foodOfLine(line);
        if (!food) continue;
        const alike = [food.name, food.brand, food.calories, food.protein, food.carbs, food.fat, food.serving_size].join('|').toLowerCase();
        row = byKey.get(alike) ?? { food, meals: 0, last: null };
        if (row.meals === 0) foods.push(row);
        byKey.set(alike, row);
        if (id) byKey.set(id, row);
      }
      if (row.last !== meal) row.meals += 1;
      row.last = meal;
    }
  }
  return { recent: foods.map((row) => row.food), frequent: [...foods].sort((a, b) => b.meals - a.meals).map((row) => row.food) };
}

/** A value with its keys in one order; the database gives a line back with its keys in another. */
const inOrder = (_: string, value: unknown) => (value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);

/**
 * What a saved meal sends as its items: nothing while its foods are the same, for the server tells every client on the
 * coach's plans when a list came that differs; [] when the last food is gone, never null.
 */
export function itemsToSend(before: readonly MealTemplateItem[] | null | undefined, after: readonly MealTemplateItem[]): MealTemplateItem[] | undefined {
  return JSON.stringify(before ?? [], inOrder) === JSON.stringify(after, inOrder) ? undefined : [...after];
}
