/**
 * SHOP-V1-M: what the page of the one list says (OneListScreen.tsx), out of the list as the server gives it: one line for one food,
 * why it is there, what of it most kitchens have, and where all of it comes from.
 */
import { joinNames } from '../../../utils/log/foodDay';
import { formatDate } from '../../../utils/date';
import { SLOT_NAME } from '../mealplan/planMeal';
import { readItem } from './amounts';
import { linesOf, type GroceryLine } from './lines';
import type { OneList, PlannedMeal, ShopItem } from './oneList';
import { nameKey } from './shopGroups';

/** What most kitchens have: it is offered under the list and not counted, until the client says it is needed. */
const CUPBOARD: ReadonlySet<string> = new Set(['salt', 'black pepper', 'olive oil', 'canola oil', 'all-purpose flour', 'sugar', 'baking powder', 'garlic powder', 'paprika', 'ground cinnamon'].map(nameKey));
/** The name a food of the cupboard is kept under, null for every other food and for what a person typed. */
export const cupboardKey = (line: Pick<GroceryLine, 'typed' | 'name'>): string | null => (!line.typed && CUPBOARD.has(nameKey(line.name)) ? nameKey(line.name) : null);

/** `done`: bought. It stands crossed out in its place for a moment (`fresh`), and only then among the checked ones (`checked`). */
export type ShopLine = GroceryLine & { done: boolean };
export interface ShopLines { lines: ShopLine[]; home: GroceryLine[]; left: number }

const NONE: ReadonlySet<string> = new Set();
export function shopLines(list: OneList, needed: ReadonlySet<string>, fresh: ReadonlySet<string> = NONE): ShopLines {
  const bought = new Set(list.items.filter((item) => item.is_checked).map(({ id }) => id));
  const all = linesOf(list.items.map((item) => ({
    id: item.id, name: item.name, quantity: item.quantity ?? 1, unit: item.unit, is_checked: item.is_checked && !fresh.has(item.id), added_at: item.added_at ?? '',
    source_recipe_id: item.recipe_id, source_plan_slot_id: item.meal_id, food: item.meal_id || item.recipe_id ? readItem(item) : undefined,
  }))).map((line): ShopLine => ({ ...line, done: line.rows.every(({ id }) => bought.has(id)) }));
  const atHome = (line: ShopLine) => { const key = cupboardKey(line); return key !== null && !line.done && !needed.has(key); };
  const lines = all.filter((line) => !atHome(line));
  return { lines, home: all.filter(atHome), left: lines.filter((line) => !line.done).length };
}

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "Sun and Mon". */
const daysOf = (meals: PlannedMeal[]) => [...new Set(meals.map(({ day }) => day))].sort();
const weekdays = (meals: PlannedMeal[]) => joinNames(daysOf(meals).map((day) => formatDate(day, 'shortDay').split(',')[0]));
const titleOf = (title: string | null) => title?.trim() || 'A recipe';

/** Why a food stands on the list: "Pork Fried Rice on Sat, Sun and Mon", "2 planned meals and 2 recipes"; what was typed needs none. */
export function reasonOf(list: OneList, { typed, rows }: GroceryLine): string | null {
  if (typed) return null;
  const its = new Set(rows.flatMap((row) => [row.source_plan_slot_id, row.source_recipe_id]));
  const meals = list.meals.filter(({ id }) => its.has(id));
  const recipes = list.recipes.filter(({ id }) => its.has(id));
  const chosen = recipes.length === 1 ? titleOf(recipes[0].title) : recipes.length ? count(recipes.length, 'recipe') : null;
  const planned = meals.length === 0 ? null : !chosen && new Set(meals.map(({ name }) => name)).size === 1 ? `${meals[0].name} on ${weekdays(meals)}` : count(meals.length, 'planned meal');
  return [planned, chosen].filter(Boolean).join(' and ') || null;
}

/** One thing that food comes from and that can be taken off: a chosen recipe, or one dish of the plan with all its days. */
export interface Source { id: string; name: string; line: string | null; ids: string[] }
/** `days`: of the plan, as far as it brings food. */
export interface Sources { recipes: Source[]; meals: Source[]; days: string[] }

export function whereFrom(list: OneList): Sources {
  const rowsOf = (is: (item: ShopItem) => boolean) => list.items.filter(is).map(({ id }) => id);
  const recipes = list.recipes.map(({ id, title, servings }): Source => ({ id, name: titleOf(title), line: servings ? count(servings, 'serving') : null, ids: rowsOf((item) => item.recipe_id === id) }))
    .filter(({ ids }) => ids.length > 0);
  const brings = new Set(list.items.map(({ meal_id }) => meal_id));
  const meals = list.meals.filter(({ id }) => brings.has(id));
  const dishes = new Map<string, PlannedMeal[]>();
  for (const meal of meals) { const key = `${meal.slot_label}|${meal.name}`; dishes.set(key, [...(dishes.get(key) ?? []), meal]); }
  return {
    recipes, days: daysOf(meals),
    meals: [...dishes].map(([id, its]): Source => ({ id, name: its[0].name, line: `${SLOT_NAME[its[0].slot_label as keyof typeof SLOT_NAME] ?? 'Meal'} on ${weekdays(its)}`, ids: its.map((meal) => meal.id) })),
  };
}
/** "From 2 recipes and 5 days of your plan". */
export const fromWords = ({ recipes, days }: Sources): string =>
  `From ${[recipes.length ? count(recipes.length, 'recipe') : '', days.length ? `${count(days.length, 'day')} of your plan` : ''].filter(Boolean).join(' and ')}`;
/** "Your plan, Thu, Jan 28 to Mon, Feb 1". */
export const planWords = (days: string[]): string => `Your plan, ${[...new Set([days[0], days[days.length - 1]])].map((day) => formatDate(day, 'shortDay')).join(' to ')}`;
