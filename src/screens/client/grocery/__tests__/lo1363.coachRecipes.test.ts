/**
 * Seat LO, round 1, finding B1: two recipes a coach wrote, put on the list from the recipe's own page as GET /recipes/:id of server
 * main sends them (`ingredient_lines`). The list must ask for as many as both recipes need together.
 */
import { groceryOf, type PageRecipe } from '../../recipePage';
import { groceryItems } from '../../mealplan/planMeal';
import { linesOf, type ListItem } from '../lines';

let n = 0;
/** A row as lists.service.ts bulkAddItems stores it. */
const stored = (item: { name: string; quantity?: number; unit?: string; source_recipe_id?: string }): ListItem => ({ id: `r${(n += 1)}`, is_checked: false, added_at: '', ...item, quantity: item.quantity ?? 1, unit: item.unit ?? null });
/** [the line, its parts as readIngredientLine of server main f80b09b8 gives them] */
const page = (id: string, line: string, name: string, quantity: number) => ({
  id, ingredients: [line], ingredient_lines: [{ name, amount: String(quantity), note: null, size: null, grams: null, quantity, unit: '' }],
}) as unknown as PageRecipe;

it.each([
  ['1 large egg', 'large egg', 1, '2 large eggs', 'large eggs', 2, 'Large eggs', '3'],
  ['1 orange', 'orange', 1, '2 oranges', 'oranges', 2, 'Oranges', '3'],
  ['1 medium banana', 'medium banana', 1, '2 medium bananas', 'medium bananas', 2, 'Medium bananas', '3'],
  ['1 rotisserie chicken', 'rotisserie chicken', 1, '1 rotisserie chicken', 'rotisserie chicken', 1, 'Rotisserie chicken', '2'],
  ['1 burger bun', 'burger bun', 1, '1 burger bun', 'burger bun', 1, 'Burger bun', '2'],
] as const)('"%s" (%s, %i) and "%s": the list asks for all of them', (lineA, nameA, qA, lineB, nameB, qB, food, words) => {
  const byPage = linesOf([...groceryOf(page('a', lineA, nameA, qA)), ...groceryOf(page('b', lineB, nameB, qB))].map(stored));
  const byGuide = linesOf([...groceryItems({ id: 'a', ingredients: [lineA] }, null), ...groceryItems({ id: 'b', ingredients: [lineB] }, null)].map(stored));
  expect(byGuide.map((l) => [l.name, l.amount])).toEqual([[food, words]]);
  expect(byPage.map((l) => [l.name, l.amount])).toEqual([[food, words]]);
});
