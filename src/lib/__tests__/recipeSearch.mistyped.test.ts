/**
 * RECIPES-SMALL-M: what is left of a mistyped "no" or "free" beside one of the nine foods, also by its own name, shows no dish with that
 * food; and a case for each condition of the search that no other test held (each was taken out once). Over the 92 recipes and the 16.
 */
import library92 from '../__fixtures__/library92.json';
import libraryNew16 from '../__fixtures__/libraryNew16.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = [...library92, ...libraryNew16].map((one) => ({ ...one, id: one.title, library_key: `tgp/${one.title}` }));
const dish = (title: string, ingredients: string[] = [], allergens: string[] = []): LibraryRecipe => ({ id: title, title, ingredients, allergens, allergens_declared: true, created_by_id: 'sam' });
const titles = (typed: string, list = LIBRARY) => withWords(list, typed).map(({ title }) => title);

const NINE: [food: string, listed: RegExp][] = [['eggs', /\beggs\b/], ['egg', /\beggs\b/], ['nuts', /nuts/], ['peanuts', /peanuts/], ['dairy', /dairy/], ['milk', /dairy/], ['gluten', /gluten/], ['fish', /\bfish\b/],
  ['soy', /\bsoy\b/], ['sesame', /sesame/]];
const BY_ITS_OWN_NAME: [food: string, listed: RegExp][] = [['salmon', /\bfish\b/], ['tuna', /\bfish\b/], ['shrimp', /shellfish/], ['cheese', /dairy/], ['yogurt', /dairy/], ['tofu', /\bsoy\b/]];
const wrong = (ways: string[], foods: [string, RegExp][]) => foods.flatMap(([food, listed]) => ways.map((way) => way.split('%').join(food)).flatMap((typed) =>
  withWords(LIBRARY, typed).filter((one) => listed.test(listedAllergens(one).join('\n'))).map(({ title }) => `${typed}: ${title}`)));

it('each food is in a dish, so that a case can fail', () => {
  expect([...NINE, ...BY_ITS_OWN_NAME].filter(([food]) => titles(food).length === 0)).toEqual([]);
});
it('one letter more on a "no" or a "free", also where "no" and "free" stand in a dish: "nos eggs", "eggs frees"', () => {
  const ways = ['nos %', 'no\'s %', 'chicken nos %', 'healthy nos %', 'nos % dinner', '% frees', 'healthy % frees', '% frees dinner', '% gree', '% ree', 'nots %', 'withouts %'];
  expect(wrong(ways, [...NINE, ...BY_ITS_OWN_NAME])).toEqual([]);
});
it('a letter or two that no dish has, beside a food by its own name: "healthy o salmon", "co cheese"', () => {
  expect(wrong(['healthy o %', 'chicken o %', 'co %', 'healthy lo %', 'noe %', 'to % dinner', '% fr e', '% fres'], BY_ITS_OWN_NAME)).toEqual([]);
  for (const typed of ['tuna in water', 'salmon in water', 'mac n cheese', 'edamame in the pod', 'salmon with rice', 'ham and cheese']) expect([typed, titles(typed).length > 0]).toEqual([typed, true]);
});
it.each(['nor salmon', 'salmon nor rice', 'salmon on', 'cheese nor', 'egg on', 'eggs on toast', 'salmon on rice', 'cheese on toast', 'low fat eggs', 'no dairy pean', 'no eggs glut', 'sal or eggs', 'eggs a dinner'])('"%s" may be a refusal: nothing', (typed) => {
  expect(titles(typed)).toEqual([]);
});
it('a food behind "x free" is wanted, from its second letter on', () => {
  expect(titles('dairy free eg')).toEqual(titles('dairy free eggs'));
  expect(titles('dairy free eg').length).toBeGreaterThan(0);
});
it('a word that stands in a dish is no refusal, though it is one letter away from one: "mild" (milk), "nog" (not)', () => {
  expect(titles('no nuts mild', [dish('Taco bowl', ['1 cup mild salsa'])])).toEqual(['Taco bowl']);
  const nori = [dish('Rice bowl', ['1 sheet nori', '4 oz salmon'], ['fish'])];
  expect([titles('salmon nor', nori), titles('salmon nori', nori)]).toEqual([[], ['Rice bowl']]); // but "nor" is one
  expect(titles('egg nog', [dish('Winter shake', ['1 cup egg nog'], ['eggs'])])).toEqual(['Winter shake']);
});
it('"no nuts": a list that names them counts though no line does; nutmeg is no nut', () => {
  for (const typed of ['no nuts', 'nut free', 'no nut']) expect([typed, titles(typed, [dish('Power bars', ['2 bars'], ['tree_nuts']), dish('Rice pudding', ['1 pinch nutmeg'])])]).toEqual([typed, ['Rice pudding']]);
});
it('"30 minute meals": the dishes that can be eaten within that time, beside a food too; never one that stands overnight', () => {
  const timed = (title: string, prep_time_min: number | null, cook_time_min: number | null, tags: string[] = []): LibraryRecipe => ({ ...dish(title, ['1 lb salmon (30 g)'], ['fish']), prep_time_min, cook_time_min, tags });
  const list = [timed('Bowl', 10, 0), timed('Skillet', 10, 20), timed('Bake', 10, 21), timed('Stew', 20, 180), timed('Oats', 5, 0, ['overnight']), timed('Old', null, null)];
  for (const typed of ['30 minute meals', '30-minute meals', '30 min', '30 mins', '30 minutes', '30 min salmon', 'salmon 30 minutes', 'no eggs 30 min']) expect([typed, titles(typed, list)]).toEqual([typed, ['Bowl', 'Skillet']]);
  expect(['10 min', '45 minute salmon', '60 min'].map((typed) => titles(typed, list))).toEqual([['Bowl'], ['Bowl', 'Skillet', 'Bake'], ['Bowl', 'Skillet', 'Bake']]);
  for (const typed of ['30min', '30min salmon', 'salmon in 30 minutes', 'salmon in 30min', 'salmon under 30 minutes', 'salmon in under 30 minutes', 'salmon within 30 minutes', '34 min']) expect([typed, titles(typed, list)]).toEqual([typed, ['Bowl', 'Skillet']]);
  const steps = [timed('Five', 5, 0), ...[10, 30, 45, 50, 55, 60].map((minutes) => timed(`Made in ${minutes}`, minutes, 0))]; // "5" is the start of "50"
  expect(['5 min', '5 minute meals', '12 min', '45 min', '90 minutes', '4 min'].map((typed) => titles(typed, steps).length)).toEqual([1, 1, 2, 4, 7, 0]);
  expect(titles('5 min', steps.slice(1))).toEqual([]); // nor is it a slip of "50"
  for (const typed of ['salmon under 30', 'max 30', 'max30m', 'ma', 'under']) expect([typed, titles(typed, list)]).toEqual([typed, []]); // without "minutes" it is no time, though a line says "(30 g)"
  for (const typed of ['no salmon 30 min', '30 min salmon free', 'on 30 min salmon']) expect([typed, titles(typed, list)]).toEqual([typed, []]);
});
it('kebab, kebob, kabob: one word, one of it and many', () => {
  const list = [dish('Turkey Kofta Kebabs'), dish('Chicken Kabobs')];
  for (const typed of ['kebab', 'kebabs', 'kabob', 'kabobs', 'kebob', 'kebobs']) expect([typed, titles(typed, list).sort()]).toEqual([typed, ['Chicken Kabobs', 'Turkey Kofta Kebabs']]);
  expect([titles('chicken kebabs', list), titles('turkey kabob', list)]).toEqual([['Chicken Kabobs'], ['Turkey Kofta Kebabs']]);
});
it('"tomatos", "potatos", "curry" and "non-fat milk"', () => {
  expect([titles('tomatos'), titles('potatos'), titles('chicken tomatos')]).toEqual([titles('tomatoes'), titles('potatoes'), titles('chicken tomatoes')]);
  expect(titles('curry')).toEqual(['Curried Chicken Salad', 'Cottage Cheese Herb Dip', 'Slow Cooker Butter Chicken']);
  expect(titles('curry powder')).toHaveLength(3);
  expect(titles('non-fat milk')).toEqual(titles('low fat milk'));
  expect([titles('tomatos').length, titles('potatos').length, titles('non-fat milk').length, titles('non fat greek yogurt').length].every((n) => n > 0)).toBe(true);
  expect(titles('non milk')).toEqual(titles('no milk')); // that is an ask
});
it('a dish that a coach named with "no" is found with a mark behind its name too', () => {
  for (const typed of ['no-bake peanut!', 'No-Bake Peanut Butter Bars.', 'no bake peanut butter,']) expect([typed, titles(typed, [dish('No-Bake Peanut Butter Bars', [], ['peanuts'])])]).toEqual([typed, ['No-Bake Peanut Butter Bars']]);
});
