/**
 * RECIPES-READY-M, fix round 1. What stands first over the 92 recipes: the dish that is named so; then the dish that holds the food
 * itself, before one that holds only its oil, its flakes or a pinch of it; and each as it was typed before its other form.
 */
import library from '../__fixtures__/library92.json';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const found = (words: string) => withWords(LIBRARY, words);
const first = (words: string, n: number) => found(words).slice(0, n).map(({ title }) => title);
/** The first dishes, each with whether one of its lines or its title says it so. */
const say = (words: string, says: RegExp, n: number) => found(words).slice(0, n).filter(({ title, ingredients }) => [title, ...(ingredients ?? [])].some((line) => says.test(line))).length;

it.each(['olives', 'olive'])('"%s": the one dish with olives first, then those with olive oil', (words) => {
  expect(first(words, 1)).toEqual(['Mediterranean Lentil Salad']);
  expect(found(words).length).toBeGreaterThan(30);
});
it('"peppers" and "pepper": each as it was typed, then its other form, and black pepper and flakes last', () => {
  expect(first('peppers', 2)).toEqual(['Spinach and Pepper Frittata', 'Unstuffed Pepper Skillet']);
  const all = found('peppers'), vegetable = all.filter(({ title, ingredients }) => /pepper/i.test(title) || (ingredients ?? []).some((line) => /peppers|bell pepper/i.test(line))).length;
  expect(vegetable).toBeGreaterThan(12);
  for (const words of ['peppers', 'pepper']) expect([words, say(words, /peppers|bell pepper|pepper (?:frittata|skillet)/i, vegetable)]).toEqual([words, vegetable]);
  expect(say('peppers', /pepper (?:frittata|skillet)|peppers/i, 7)).toBe(7);
});
it.each<[string, RegExp, number]>([
  ['garlic', /cloves? garlic/, 10], ['onion', /onion/, 10], ['lemon', /lemon/i, 4], ['corn', /corn(?!starch)/i, 5], ['chicken', /chicken (?:breast|tenders|sausage)|ground chicken/, 13], ['tomatoes', /tomatoes|Tomato/, 15],
  ['beef', /ground beef/, 2], ['ginger', /fresh ginger/, 4], ['milk', /milk/, 10], ['eggs', /\beggs\b/, 10],
])('"%s": the food itself first', (words, says, n) => expect(say(words, says, n)).toBe(n));
it('"nut": every dish with a nut before the one with nutritional yeast', () => {
  const all = found('nut');
  expect(all.length).toBeGreaterThan(5);
  expect(all.map(({ ingredients }) => (ingredients ?? []).some((line) => /nuts?\b/i.test(line))).lastIndexOf(true)).toBeLessThan(all.findIndex(({ ingredients }) => !(ingredients ?? []).some((line) => /nuts?\b/i.test(line))));
});
it('a dish with the food before one with its broth, its powder or a pinch of it; the order they came in stays among equals', () => {
  const dish = (title: string, ...ingredients: string[]): LibraryRecipe => ({ id: title, title, created_by_id: null, ingredients });
  const list = [dish('A', '1 cup celery broth'), dish('B', '1 tsp ground celery'), dish('C', '1 cup celery, diced'), dish('D', '2 tbsp celery powder'), dish('E', '1 bag carrots and celery'), dish('F', '1 dash of celery'), dish('G', '3 celeries'), dish('H', '1 cup celery (100 g)'), dish('I', '1 cup celery-root mash')];
  expect(withWords(list, 'celery').map(({ title }) => title).join('')).toBe('CEHGABDFI');
  expect(withWords(list, 'celeries').map(({ title }) => title).join('')).toBe('GCEHABDFI');
});
