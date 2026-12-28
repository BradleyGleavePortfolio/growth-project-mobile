/**
 * RECIPE-PAGE-M: the plain functions under a recipe's own page: what goes to the grocery list. The parts of a line are read as
 * optional: an older server and the list's copy on the phone send none. No amount is ever worked out on the phone.
 */
import { groceryItems, type GroceryItem } from '../mealplan/planMeal';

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
interface WithLines {
  id: string;
  ingredients: string[];
  /** One for each line of `ingredients`, in its order. */
  ingredient_lines?: unknown;
}
const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Each line as written, with its parts only where they are sure to be its own: no ingredient is lost or stands under another. */
function linesOf(recipe: WithLines): { raw: string; parts: IngredientLine | null }[] {
  const all = Array.isArray(recipe.ingredient_lines) && recipe.ingredient_lines.length === recipe.ingredients.length ? (recipe.ingredient_lines as (IngredientLine | null)[]) : [];
  return recipe.ingredients.map((line, i) => {
    const raw = line.trim();
    const name = all[i]?.name;
    return { raw, parts: typeof name === 'string' && name.trim() !== '' && raw.includes(name) ? all[i] : null };
  }).filter(({ raw }) => raw !== '');
}

/** What nobody buys for a recipe. "Tuna in water" is no water. */
const AT_HOME = new Set(['water', 'ice cubes', 'cooking spray']);

/** What the grocery list gets; without the parts the whole line is the name, as on the page of a plan meal. */
export function groceryOf(recipe: WithLines): GroceryItem[] {
  return linesOf(recipe).flatMap(({ raw, parts }): GroceryItem[] => {
    if (!parts) return groceryItems({ id: recipe.id, ingredients: [raw] }, null);
    if (AT_HOME.has(parts.name.trim().toLowerCase())) return [];
    return [{
      name: (parts.size ? `${parts.name}, ${parts.size}` : parts.name).slice(0, 200),
      ...(isNumber(parts.quantity) ? { quantity: Math.round(parts.quantity * 100) / 100 } : {}),
      ...(parts.unit ? { unit: parts.unit.slice(0, 50) } : {}),
      source_recipe_id: recipe.id,
    }];
  });
}
