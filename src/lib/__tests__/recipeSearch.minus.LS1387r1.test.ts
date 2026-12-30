/** LS round 1 at #1387: a minus asks a food away. It does so beside a coach's title and behind a sign too. */
import library from '../__fixtures__/library92.json';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe, i) => ({ ...recipe, id: `r${i}`, library_key: `tgp/${i}` }));
const ofCoach = (title: string, ingredients: string[], allergens: string[]): LibraryRecipe =>
  ({ id: title, title, ingredients, allergens, allergens_declared: true, tags: ['breakfast', 'dinner'] });
const COACH = [
  ofCoach('Breakfast - Eggs and Toast', ['2 eggs', '2 slices toast'], ['eggs', 'gluten']),
  ofCoach('Dinner - Salmon and Rice', ['1 salmon fillet', '1 cup rice'], ['fish']),
  ofCoach('Snack \u2013 Nuts and Fruit', ['1 handful mixed nuts', '1 apple'], ['tree_nuts', 'peanuts']),
];
const listing = (search: string, codes: string[]) =>
  withWords([...COACH, ...LIBRARY], search).filter(({ allergens }) => codes.some((code) => (allergens ?? []).includes(code))).map(({ title }) => title);

it.each([
  ['breakfast -eggs', ['eggs']],
  ['Breakfast -egg', ['eggs']],
  ['dinner -salmon', ['fish']],
  ['snack \u2013nuts', ['tree_nuts', 'peanuts']],
])('a coach title with a dash in it is no way around the minus: %s', (search, codes) => {
  expect(listing(search, codes)).toEqual([]);
});

it.each([
  'dinner (-eggs)', 'dinner,-eggs', 'dinner: (-eggs)', 'dinner -(eggs)', 'dinner -"eggs"', 'dinner (!eggs)', 'easy meals (-eggs)', '"-eggs"',
])('a minus behind or before a sign asks the food away too: %s', (search) => {
  expect(listing(search, ['eggs'])).toEqual([]);
});

it('and the dish is still found by its own name, as it is written', () => {
  for (const { title } of COACH) expect(withWords([...COACH, ...LIBRARY], title).map((dish) => dish.title)).toContain(title);
});
