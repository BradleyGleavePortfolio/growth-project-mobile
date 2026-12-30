/**
 * RECIPE-SEARCH-M, for LS C1 and C2 of #1373 (AUDIT 8216164490): a dish that a coach named with "no", "non", "0%" or a dash is found by its
 * own name, and adds no other dish; a dash between two foods joins them; mayonnaise and omelet stand for egg. In every doubt the one rule wins.
 */
import library from '../__fixtures__/library92.json';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = library.map((recipe) => ({ ...recipe, id: recipe.title, library_key: `tgp/${recipe.title}` }));
const dish = (title: string, allergens: string[] = [], ingredients: string[] = []): LibraryRecipe => ({ id: title, title, allergens, ingredients, allergens_declared: true, created_by_id: 'sam' });
const titles = (typed: string, list: LibraryRecipe[]) => withWords(list, typed).map(({ title }) => title);

const NAMES: [title: string, allergens: string[], food: string][] = [
  ['No-Bake Peanut Butter Bars', ['peanuts'], 'peanut'], ['No-Cook Tuna Salad', ['fish'], 'tuna'], ['0% Greek Yogurt Bowl', ['dairy'], 'yogurt'], ['Non-Stick Egg Cups', ['eggs'], 'egg'],
  ['Non-Dairy Yogurt', [], 'yogurt'], ['Salmon - Lemon and Dill', ['fish'], 'salmon'], ['Breakfast \u2013 Eggs and Toast', ['eggs', 'gluten'], 'eggs'], ['Never-Fail Cheese Bread', ['dairy', 'gluten'], 'cheese'],
];
it.each(NAMES)('"%s" is found by its own name, from the food on and to the end', (title, allergens, food) => {
  const list = [...LIBRARY, dish(title, allergens)];
  const from = title.toLowerCase().indexOf(food) + food.length;
  const missing = Array.from({ length: title.length - from + 1 }, (_, i) => title.slice(0, from + i)).flatMap((typed) => [typed, typed.toLowerCase(), `${typed} `]).filter((typed) => !titles(typed, list).includes(title));
  expect(missing).toEqual([]);
});
it.each(NAMES)('"%s" typed brings no other dish than before', (title, allergens) => {
  for (let i = 1; i <= title.length; i += 1) {
    const typed = title.slice(0, i);
    expect([typed, titles(typed, [...LIBRARY, dish(title, allergens)]).filter((one) => one !== title)]).toEqual([typed, titles(typed, LIBRARY)]);
  }
});
it('a name found by itself stands first, and once', () => {
  expect(titles('no bake peanut', [...LIBRARY, dish('No-Bake Peanut Bites')])[0]).toBe('No-Bake Peanut Bites');
  expect(titles('peanut butter', LIBRARY)).toEqual([...new Set(titles('peanut butter', LIBRARY))]);
});
it.each([
  ['No Egg Fried Rice', ['eggs'], 'no egg fried rice'], ['0 Dairy Latte', ['dairy'], '0 dairy latte'], ['Nut and Egg Free Bars', ['tree_nuts'], 'nut and egg free bars'], ['Nuts x Oats', ['tree_nuts'], 'nuts x oats'],
  ['Dairy Free Cheese Bread', ['dairy'], 'dairy free cheese bread'], ['No-Bake Peanut Butter Bars', ['peanuts'], 'bake no peanut'], ['No-Bake Peanut Butter Bars', ['peanuts'], 'no peanut'], ['No-Bake Peanut Butter Bars', ['peanuts'], 'no bake bars peanut'],
  ['Walnuts, Dates and Oats', ['tree_nuts'], 'walnuts - '],
])('"%s" (%p) is not shown for "%s": a food it lists is asked away, or it is not how the name begins', (title, allergens, typed) => {
  expect(titles(typed, [dish(title, allergens)])).toEqual([]);
});

it('a dash with a space on both sides joins two foods', () => {
  for (const [dashed, words] of [['chicken - rice', 'chicken rice'], ['eggs - spinach', 'eggs spinach'], ['eggs \u2014 spinach', 'eggs spinach'], ['walnuts - breakfast', 'walnuts breakfast']]) {
    expect([dashed, titles(dashed, LIBRARY)]).toEqual([dashed, titles(words, LIBRARY)]);
    expect([dashed, titles(dashed, LIBRARY).length > 0]).toEqual([dashed, true]);
  }
});
it.each(['eggs -', 'walnuts - f', 'walnuts - fr', 'walnuts - fre', '- breakfast walnuts', 'eggs - spinach, no dairy', 'walnuts - no', 'walnuts - allergy'])('"%s": the dash is no joint, nothing with the food', (typed) => {
  const foods = /\b(?:eggs?|walnuts?|pecans?|almonds?)\b/i;
  expect(withWords(LIBRARY, typed).filter(({ title, ingredients }) => foods.test([title, ...ingredients!].join(' '))).map(({ title }) => title)).toEqual([]);
});

it('"mayo", "mayonnaise" and "omelet" stand for egg beside an ask to stay away', () => {
  for (const egg of ['mayo', 'mayonnaise', 'omelet', 'omelette']) {
    expect([egg, withWords(LIBRARY, egg).length > 0]).toEqual([egg, true]);
    for (const typed of [`dairy free/${egg}`, `gluten free, ${egg}`, `no dairy ${egg}`, `n ${egg}`, `${egg} -`, `\u2014${egg}`]) expect([typed, titles(typed, LIBRARY)]).toEqual([typed, []]);
  }
});
it('"Egg Freezer Muffins" is no dish for "egg free"; one letter on it is found', () => {
  const muffins = { ...dish('Egg Freezer Muffins', ['gluten'], ['3 eggs']), allergens_declared: false };
  expect(['egg free', 'egg freez', 'egg freezer'].map((typed) => titles(typed, [muffins]))).toEqual([[], ['Egg Freezer Muffins'], ['Egg Freezer Muffins']]);
});
it('a coach who forgets an allergen: a dish for "no eggs" has no mayonnaise in it, for "no nuts" no walnuts', () => {
  const salad = dish('Potato Salad', [], ['2 tbsp mayonnaise']), oats = dish('Oats', [], ['1/4 cup walnuts']), poke = dish('Poke', [], ['5 oz salmon']), plain = dish('Rice', [], ['1 cup rice']);
  const list = [salad, oats, poke, plain];
  expect(['no eggs', 'nut free', 'no fish'].map((typed) => titles(typed, list))).toEqual([['Oats', 'Poke', 'Rice'], ['Potato Salad', 'Poke', 'Rice'], ['Potato Salad', 'Oats', 'Rice']]);
});

it('a recipe is read once, not again for each letter that is typed', () => {
  let reads = 0;
  const one = { id: 'r', title: 'Rice', get ingredients() { reads += 1; return ['1 cup rice']; } } as LibraryRecipe;
  expect(titles('rice', [one])).toEqual(['Rice']);
  const first = reads;
  for (const typed of ['r', 'ri', 'ric', 'rice b', 'no nuts', 'rice no eggs']) withWords([one], typed);
  expect(reads - first).toBeLessThanOrEqual(1); // the words of its foods, for the first "no nuts"
});
