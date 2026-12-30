/**
 * RECIPE-PAGE-M: the plain functions under a recipe's own page: the numbers, the time, the rows of the ingredients, what goes
 * to the grocery list and the source. Every key of the app's own library is read as optional: an older server and the
 * list's copy on the phone send none, and the page is whole without them. No amount is ever worked out on the phone.
 */
import { recipeTime, type LibraryRecipe } from '../../lib/recipeLibrary';
import { AT_HOME } from './grocery/amounts';
import { BY_THE_PIECE } from './grocery/shopGroups';
import { groceryItems, type GroceryItem } from './mealplan/planMeal';

/** One line of `ingredients`, read into its parts by the server (GET /recipes/:id alone). */
interface IngredientLine {
  name: string;
  amount?: string | null;
  note?: string | null;
  /** How big one piece is, "28 oz": two sizes are two things to buy. */
  size?: string | null;
  grams?: number | null;
  quantity?: number | null;
  unit?: string | null;
}
export interface PageRecipe extends LibraryRecipe {
  description?: string | null;
  fiber?: number | null;
  ingredients: string[];
  instructions: string[];
  /** One for each line of `ingredients`, in its order. */
  ingredient_lines?: unknown;
  source_name?: string | null;
  isSaved?: boolean;
  /** When it was last changed on the server. */
  updated_at?: string;
}
const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** What one serving holds: "511" over "kcal", "36 g" over "Protein". A number that is missing leaves its place out. */
export function numbersOf(recipe: PageRecipe): [value: string, label: string][] {
  const all = [['kcal', recipe.calories], ['Protein', recipe.protein], ['Carbs', recipe.carbs], ['Fat', recipe.fat], ['Fiber', recipe.fiber]] as const;
  return all.flatMap(([label, n]): [string, string][] => {
    if (!isNumber(n)) return [];
    const whole = Math.round(n).toLocaleString('en-US');
    return [[label === 'kcal' ? whole : `${whole} g`, label]];
  });
}

/** "45 min"; for one that stands for hours before it can be eaten "5 min, then overnight". */
export function pageTime(recipe: PageRecipe): string {
  const time = recipeTime({ ...recipe, tags: [] });
  if (recipeTime(recipe) !== 'Overnight') return time;
  return time ? `${time}, then overnight` : 'Overnight';
}

export const servingsWords = (n: number | null | undefined): string => (isNumber(n) && n > 0 ? `${n} ${n === 1 ? 'serving' : 'servings'}` : '');
export function ingredientsTitle(recipe: PageRecipe): string {
  const servings = servingsWords(recipe.servings).toUpperCase();
  return servings ? `INGREDIENTS FOR ${servings}` : 'INGREDIENTS';
}

/** Each line as written, with its parts only where they are sure to be its own: no ingredient is lost or stands under another. */
function linesOf(recipe: PageRecipe): { raw: string; parts: IngredientLine | null }[] {
  const all = Array.isArray(recipe.ingredient_lines) && recipe.ingredient_lines.length === recipe.ingredients.length ? (recipe.ingredient_lines as (IngredientLine | null)[]) : [];
  return recipe.ingredients.map((line, i) => {
    const raw = line.trim();
    const name = all[i]?.name;
    return { raw, parts: typeof name === 'string' && name.trim() !== '' && raw.includes(name) ? all[i] : null };
  }).filter(({ raw }) => raw !== '');
}

/**
 * Whether this recipe names a food without an amount ("Salt"): the Prep guide's sums count such a line as one. undefined where a
 * line was not taken apart (an older server). The guide says "eggs" where two recipes say "egg" and "eggs".
 */
export function namesWithoutAmount(recipe: PageRecipe, food: string): boolean | undefined {
  const lines = linesOf(recipe);
  if (lines.some(({ parts }) => !parts)) return undefined;
  const name = food.trim().toLowerCase();
  return lines.some(({ parts }) => parts && !isNumber(parts.quantity) && ['', 's', 'es'].some((end) => parts.name.trim().toLowerCase() + end === name));
}

export interface IngredientRow { name: string; amount?: string; note?: string; grams?: string }
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The rows: name, amount, note and grams; a line that was not taken apart stands whole. */
export function ingredientRows(recipe: PageRecipe): IngredientRow[] {
  return linesOf(recipe).map(({ raw, parts }) => {
    if (!parts) return { name: raw };
    if (!parts.amount) return { name: capital(raw) };
    return { name: capital(parts.name), amount: parts.amount, note: parts.note ?? '', grams: isNumber(parts.grams) ? `${parts.grams} g` : '' };
  });
}

/** What the grocery list gets; without the parts the whole line is the name, as on the page of a plan meal. */
export function groceryOf(recipe: PageRecipe): GroceryItem[] {
  return linesOf(recipe).flatMap(({ raw, parts }): GroceryItem[] => {
    // The list keeps 1 for a food without an amount too: a counted 1 it would not know ("1 large egg", "1 8 inch tortilla") goes as the whole line.
    if (!parts || (parts.quantity === 1 && !parts.unit && !BY_THE_PIECE.has(parts.name.trim().toLowerCase()))) return groceryItems({ id: recipe.id, ingredients: [raw] }, null);
    if (AT_HOME.has(parts.name.trim().toLowerCase())) return [];
    return [{
      name: (parts.size ? `${parts.name}, ${parts.size}` : parts.name).slice(0, 200),
      ...(isNumber(parts.quantity) ? { quantity: Math.round(parts.quantity * 100) / 100 } : {}),
      ...(parts.unit ? { unit: parts.unit.slice(0, 50) } : {}),
      source_recipe_id: recipe.id,
    }];
  });
}

export function sourceWords(recipe: PageRecipe): string {
  const source = recipe.source_name?.trim();
  return source ? `From ${source}. The steps are written new for TGP. The agency does not endorse this app.` : '';
}
