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

// LS round 1 at #1387 (AUDIT 8218032913) and LS at #1389.
it('a word the coach writes as one, or a food that holds one of the nine, counts for "no eggs", "no nuts" and the like; three words do not', () => {
  const holds: [asked: string[], lines: string[]][] = [
    [['no eggs', 'egg free'], ['4 eggwhites', '2 tbsp aioli', '1 cup eggnog']], [['no nuts', 'nut free'], ['2 tbsp pesto', '1 tbsp Nutella', '2 tbsp peanutbutter']], [['no peanuts', 'peanut free'], ['2 tbsp peanutbutter']],
    [['no soy', 'soy free'], ['1 cup soymilk', '1 cup soya milk', '1 cup soya']], [['no fish', 'fish free'], ['2 fishcakes', '5 oz halibut']], [['no shellfish'], ['5 oz squid']],
  ];
  const rice = dish('Rice', [], ['1 cup rice']);
  for (const [asked, lines] of holds) for (const typed of asked) for (const line of lines) expect([typed, line, titles(typed, [dish('Forgotten', [], [line]), rice])]).toEqual([typed, line, ['Rice']]);
  const none = [dish('Pudding', [], ['1 pinch nutmeg']), dish('Popcorn', [], ['1 tbsp nutritional yeast']), dish('Bake', [], ['1 eggplant', '2 eggplants'])];
  for (const typed of ['no nuts', 'nut free', 'no eggs', 'egg free']) expect([typed, titles(typed, none)]).toEqual([typed, ['Pudding', 'Popcorn', 'Bake']]);
});
it('such a food beside another ask is asked away too, "x free" before it wants it', () => {
  for (const [food, allergen] of [['aioli', 'eggs'], ['eggwhites', 'eggs'], ['pesto', 'tree_nuts'], ['halibut', 'fish'], ['fishcakes', 'fish'], ['squid', 'shellfish'], ['soymilk', 'soy'], ['soya', 'soy'], ['nutella', 'tree_nuts'], ['peanutbutter', 'peanuts']]) {
    const one = [{ ...dish(`Bowl with ${food}`, [allergen]), tags: ['dairy-free'] }];
    for (const typed of [`no dairy ${food}`, `dairy free, ${food}`, `n ${food}`, `on ${food}`]) expect([typed, titles(typed, one)]).toEqual([typed, []]);
    expect([food, titles(food, one).length, titles(`dairy free ${food}`, one).length]).toEqual([food, 1, 1]);
  }
});
it('a minus stuck to a food, whatever sign or hidden letter stands between', () => {
  const toast = { ...dish('Breakfast - Eggs and Toast', ['eggs'], ['2 eggs']), tags: ['breakfast'] };
  for (const typed of ['breakfast -eggs', 'breakfast (-eggs)', 'breakfast -\u200beggs', 'breakfast \u200b-eggs', 'breakfast \uff0deggs', 'breakfast -*eggs*', 'breakfast;-eggs', 'breakfast \u2014"eggs"', 'breakfast -[eggs']) expect([typed, titles(typed, [toast])]).toEqual([typed, []]);
  expect(['Breakfast - Eggs', 'breakfast eggs'].map((typed) => titles(typed, [toast]))).toEqual([[toast.title], [toast.title]]);
  expect(titles('breakfast -eggs', [dish('Breakfast -Eggs and Toast', ['eggs'])])).toEqual(['Breakfast -Eggs and Toast']); // the coach writes it so
  for (const [typed, same] of [['dinner - (eggs)', 'dinner no eggs'], ['1%-fat milk', '1% fat milk'], ['egg -(free)', 'egg free'], ['egg (-free)', 'egg free']]) {
    expect([typed, titles(typed, LIBRARY)]).toEqual([typed, titles(same, LIBRARY)]);
    expect([typed, titles(typed, LIBRARY).length > 0]).toEqual([typed, true]);
  }
});
it('a dish named after its minutes is found by its name, also where it takes longer', () => {
  const slow = (title: string): LibraryRecipe => ({ ...dish(title), prep_time_min: 15, cook_time_min: 30 });
  const list = [slow('15-Minute Chicken Bowl'), slow('10 Minute Tacos'), slow('20-Min Beef Stir Fry'), slow('12min Rolls'), slow('Chicken Stew')];
  for (const { title } of list.slice(0, 4)) for (const typed of [title, title.toLowerCase(), title.replace('-', ' ')]) expect([typed, titles(typed, list)]).toEqual([typed, [title]]);
  expect([titles('30 minute meals', list), titles('45 minute meals', list).length]).toEqual([[], 5]);
});
