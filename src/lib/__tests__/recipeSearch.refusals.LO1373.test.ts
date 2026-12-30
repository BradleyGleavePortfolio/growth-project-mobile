/**
 * LO-1373-r2 (seat LO, round 2): two ways to write that a food must stay away, for which the search still lists the dishes that hold it.
 * Over the 92 recipes of the app, each with its own list of allergens. "No matches" is an answer, the opposite is not.
 */
import library from '../__fixtures__/library92.json';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const NUTS = ['peanuts', 'tree_nuts'];
const CODES: Record<string, string[]> = { peanuts: ['peanuts'], nuts: NUTS, 'tree nuts': ['tree_nuts'], dairy: ['dairy'], milk: ['dairy'], eggs: ['eggs'], fish: ['fish'], shellfish: ['shellfish'], soy: ['soy'], sesame: ['sesame'], gluten: ['gluten'], wheat: ['gluten'] };
const FOODS = Object.keys(CODES);
const opposite = (words: string, foods: string[]) => withWords(LIBRARY, words).filter(({ allergens }) => foods.some((food) => (allergens ?? []).some((code) => CODES[food].includes(code)))).map(({ title }) => `${words}: ${title}`);

it.each(['and', 'or', '&'])('B1. a list with a comma before "%s", as US English writes it: no dish that lists one of them', (join) => {
  expect(FOODS.flatMap((a) => FOODS.filter((b) => b !== a).flatMap((b) => opposite(`${a}, ${join} ${b} free`, [a, b])))).toEqual([]);
  expect(FOODS.flatMap((a) => FOODS.filter((b) => b !== a).flatMap((b) => opposite(`${a}, ${b}, ${join} gluten free`, [a, b, 'gluten'])))).toEqual([]);
});
it.each(['no \u{1F95C}', '\u{1F95C} free', 'without \u{1F95C}', '\u{1F6AB} peanuts', 'peanuts \u{1F6AB}', '\u274C nuts'])('B2. "%s": no dish that lists nuts', (words) => {
  expect(opposite(words, ['nuts'])).toEqual([]);
});
it('B2. "\u2014peanuts": no dish that lists peanuts; it lists the dishes without them (RECIPE-SEARCH-M), and tree nuts are no peanuts', () => {
  expect(withWords(LIBRARY, '\u2014peanuts').length).toBeGreaterThan(50);
  expect(opposite('\u2014peanuts', ['peanuts'])).toEqual([]);
});
