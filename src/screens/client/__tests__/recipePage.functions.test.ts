/** RECIPE-PAGE-M: the plain functions under a recipe's own page (points 5, 6, 7 and 9) and the allergen sentence (point 8). */
import { groceryOf, ingredientRows, ingredientsTitle, numbersOf, pageTime, servingsWords, sourceWords, type PageRecipe } from '../recipePage';
import { recipeAllergenDetail, recipeAllergenSummary, type RecipeAllergenFields } from '../../../lib/recipeAllergens';

const LINES: [string, object][] = [
  ['2 tbsp olive oil (27 g)', { name: 'olive oil', amount: '2 tbsp', note: null, size: null, grams: 27, quantity: 2, unit: 'tbsp' }],
  ['1 1/2 cups onion (240 g), diced', { name: 'onion', amount: '1 1/2 cups', note: 'diced', size: null, grams: 240, quantity: 1.5, unit: 'cup' }],
  ['1/3 cup rice (62 g)', { name: 'rice', amount: '1/3 cup', note: null, size: null, grams: 62, quantity: 1 / 3, unit: 'cup' }],
  ['1/2 tsp ground coriander', { name: 'ground coriander', amount: '1/2 tsp', note: null, size: null, grams: null, quantity: 0.5, unit: 'tsp' }],
  ['1 sweet potato (425 g), large', { name: 'sweet potato', amount: '1', note: 'large', size: null, grams: 425, quantity: 1, unit: '' }],
  ['1 can crushed tomatoes (794 g), 28 oz', { name: 'crushed tomatoes', amount: '1 can', note: '28 oz', size: '28 oz', grams: 794, quantity: 1, unit: 'can' }],
  ['1 can crushed tomatoes (411 g), 14.5 oz, no salt added', { name: 'crushed tomatoes', amount: '1 can', note: '14.5 oz, no salt added', size: '14.5 oz', grams: 411, quantity: 1, unit: 'can' }],
  ['1/2 cup water (120 g)', { name: 'water', amount: '1/2 cup', note: null, size: null, grams: 120, quantity: 0.5, unit: 'cup' }],
  ['1 can tuna in water (113 g), 5 oz', { name: 'tuna in water', amount: '1 can', note: '5 oz', size: '5 oz', grams: 113, quantity: 1, unit: 'can' }],
  ['cooking spray (1 g), for the pan', { name: 'cooking spray', amount: null, note: 'for the pan', size: null, grams: 1, quantity: null, unit: '' }],
];
const recipe = (more: object = {}) => ({ id: 'r1', title: 'Skillet', calories: 1511.4, protein: 35.9, carbs: 43.4, fat: 22.4, fiber: 10, prep_time_min: 20, cook_time_min: 25, servings: 4, tags: ['dinner'],
  ingredients: LINES.map(([raw]) => raw), instructions: [], ingredient_lines: LINES.map(([, line]) => line), ...more }) as PageRecipe;
const old = (more: object = {}) => recipe({ ingredient_lines: undefined, ...more });

it('5: the numbers of one serving, fiber only when the server gives it, a missing one left out', () => {
  const four = [['1,511', 'kcal'], ['36 g', 'Protein'], ['43 g', 'Carbs'], ['22 g', 'Fat']];
  expect(numbersOf(recipe())).toEqual([...four, ['10 g', 'Fiber']]);
  for (const fiber of [undefined, null]) expect(numbersOf(recipe({ fiber }))).toEqual(four);
  expect(numbersOf(recipe({ calories: null, carbs: 0, fiber: 0 }))).toEqual([['36 g', 'Protein'], ['0 g', 'Carbs'], ['22 g', 'Fat'], ['0 g', 'Fiber']]);
});
it.each([
  [{}, '45 min'], [{ cook_time_min: 69 }, '89 min'], [{ cook_time_min: 175 }, '3 hr 15 min'], [{ prep_time_min: null }, ''],
  [{ prep_time_min: 5, cook_time_min: 0, tags: ['overnight'] }, '5 min, then overnight'], [{ prep_time_min: null, tags: ['overnight'] }, 'Overnight'],
])('5: the time of %j is "%s"', (more, words) => { expect(pageTime(recipe(more))).toBe(words); });
it('5: one serving is one, and no number no words', () => {
  expect([1, 4, 0, null, undefined].map((n) => servingsWords(n))).toEqual(['1 serving', '4 servings', '', '', '']);
  expect([1, 4, null].map((servings) => ingredientsTitle(recipe({ servings })))).toEqual(['INGREDIENTS FOR 1 SERVING', 'INGREDIENTS FOR 4 SERVINGS', 'INGREDIENTS']);
});

it('6: ten lines in rows: a capital, the amount as written, the note under the name, the grams under the amount', () => {
  const rows = ingredientRows(recipe());
  expect(rows).toHaveLength(10);
  expect(rows[0]).toEqual({ name: 'Olive oil', amount: '2 tbsp', note: '', grams: '27 g' });
  expect(rows[1]).toEqual({ name: 'Onion', amount: '1 1/2 cups', note: 'diced', grams: '240 g' });
  expect(rows[3]).toEqual({ name: 'Ground coriander', amount: '1/2 tsp', note: '', grams: '' });
  expect(rows[6]).toEqual({ name: 'Crushed tomatoes', amount: '1 can', note: '14.5 oz, no salt added', grams: '411 g' });
  expect(rows[9]).toEqual({ name: 'Cooking spray (1 g), for the pan' }); // a line without an amount stands whole
});
it('6 and 11: without the parts, with fewer of them, or with parts of another line every line stands whole: no ingredient is lost', () => {
  const whole = LINES.map(([name]) => ({ name }));
  const parts = recipe().ingredient_lines as object[];
  for (const ingredient_lines of [undefined, null, 'x', [], parts.slice(1)]) expect(ingredientRows(recipe({ ingredient_lines }))).toEqual(whole);
  const turned = ingredientRows(recipe({ ingredient_lines: [parts[1], parts[0], null, { name: ' ' }, ...parts.slice(4)] }));
  expect(turned.slice(0, 4)).toEqual(whole.slice(0, 4));
  expect(turned[4]).toMatchObject({ name: 'Sweet potato', amount: '1' });
});

it('7: what the grocery list gets: the name with its size, two digits after the point, the unit, the recipe; no water, no spray', () => {
  const from = { source_recipe_id: 'r1' };
  expect(groceryOf(recipe())).toEqual([
    { name: 'olive oil', quantity: 2, unit: 'tbsp', ...from }, { name: 'onion', quantity: 1.5, unit: 'cup', ...from }, { name: 'rice', quantity: 0.33, unit: 'cup', ...from },
    { name: 'ground coriander', quantity: 0.5, unit: 'tsp', ...from }, { name: 'sweet potato', quantity: 1, ...from },
    { name: 'crushed tomatoes, 28 oz', quantity: 1, unit: 'can', ...from }, { name: 'crushed tomatoes, 14.5 oz', quantity: 1, unit: 'can', ...from },
    { name: 'tuna in water, 5 oz', quantity: 1, unit: 'can', ...from },
  ]);
  const ice = { ingredients: ['1/2 cup Ice cubes (120 g)', 'salt'], ingredient_lines: [{ name: 'Ice cubes', amount: '1/2 cup', quantity: 0.5, unit: 'cup' }, { name: 'salt', amount: null, quantity: null, unit: '' }] };
  expect(groceryOf(recipe(ice))).toEqual([{ name: 'salt', ...from }]);
});
it('7: without the parts the whole line is the name, as on the page of a plan meal', () => {
  expect(groceryOf(old({ ingredients: ['1 cup rice', ' ', `${'long '.repeat(50)}`] }))).toEqual([{ name: '1 cup rice', source_recipe_id: 'r1' }, { name: 'long '.repeat(50).slice(0, 200), source_recipe_id: 'r1' }]);
});

describe('8: allergens', () => {
  const apps = (allergens: unknown, may: unknown, more: object = {}) => ({ library_key: 'tgp/x', allergens, allergens_may_contain: may, allergens_declared: true, ...more }) as RecipeAllergenFields;
  it.each([
    ['contains and may contain', apps(['dairy', 'gluten'], ['gluten']), 'Contains dairy. May contain gluten.'],
    ['contains alone', apps(['dairy', 'eggs', 'fish'], []), 'Contains dairy, eggs and fish.'],
    ['may contain alone', apps(['soy', 'gluten'], ['soy', 'gluten']), 'May contain soy and gluten.'],
    ['neither', apps([], []), 'Lists none of the 9 common allergens.'],
    ['a server without the second list: all of them are said to be in it', apps(['tree_nuts', 'soy'], undefined), 'Contains tree nuts and soy.'],
    ['a code nobody knows', apps(['mustard_seed', 'lupin'], ['lupin']), 'Contains mustard seed. May contain lupin.'],
    ['may contain that is not in the list', apps(['dairy'], ['sesame']), 'Contains dairy. May contain sesame.'],
    ['may contain and no list at all', apps(null, ['sesame']), 'May contain sesame.'],
    ['a code twice', apps(['dairy', 'dairy'], []), 'Contains dairy.'],
  ])("an app's recipe, %s, the same on the row and the page", (_, fields, words) => {
    expect([recipeAllergenSummary(fields), recipeAllergenDetail(fields)]).toEqual([words, words]);
  });
  it.each([['no list', apps(undefined, undefined)], ['an empty one that is not confirmed', apps([], [], { allergens_declared: false })]])(
    "an app's recipe with %s never says that it holds none", (_, fields) => {
      expect(recipeAllergenDetail(fields)).toBe('Allergens not declared.');
    });
  it("an app's recipe whose list is not confirmed names all of both lists, and says that there may be others", () => {
    expect(recipeAllergenDetail(apps(['dairy'], ['soy'], { allergens_declared: false }))).toBe('Contains dairy and soy; other allergens not declared.');
  });
  it.each([
    [{ allergens: ['peanuts', 'dairy'], allergens_declared: true }, 'Contains peanuts and dairy', 'Contains peanuts and dairy.'],
    [{ allergens: [], allergens_declared: true }, 'Lists none of the 9 common allergens.', 'The author lists no peanuts, tree nuts, dairy, eggs, fish, shellfish, soy, sesame or gluten.'],
    [{ allergens: ['dairy'], allergens_declared: false }, 'Contains dairy; other allergens not declared', 'Contains dairy; other allergens not declared.'],
    [{}, 'Allergens not declared', 'Allergens not declared.'],
  ])('a recipe a person wrote keeps its words: %j', (fields, row, page) => {
    for (const own of [fields, { ...fields, library_key: null }]) expect([recipeAllergenSummary(own), recipeAllergenDetail(own)]).toEqual([row, page]);
  });
});

it('9: the source and that the agency does not endorse the app, only where the server names one', () => {
  expect(sourceWords(recipe({ source_name: 'One-Pot Meals, November 2022, US Department of Veterans Affairs' }))).toBe(
    'From One-Pot Meals, November 2022, US Department of Veterans Affairs. The steps are written new for TGP. The agency does not endorse this app.');
  for (const source_name of [undefined, null, ' ']) expect(sourceWords(recipe({ source_name }))).toBe('');
});
