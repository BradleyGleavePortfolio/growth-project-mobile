/**
 * MEAL-FOODS-BASE-M, points 1 to 5: what one food of a coach's meal is, how a meal adds up, what its portion and its name
 * say, a coach's own foods, and what is sent. The foods are rows of the search as the server sends them, through its mapper.
 */
import type { MealTemplate, MealTemplateItem } from '../../../api/mealTemplatesApi';
import { calcMacros } from '../macros';
import { mapFoodItem, type RawFoodItem } from '../mapFoodItem';
import { foodOfLine, foodsLine, foodsOfMeals, itemsToSend, joinShortNames, mealLine, mealSum, portionWords, shortName, unbroken } from '../mealFoods';
import { unitOptionsFor, type SearchResult } from '../types';

const row = (over: RawFoodItem): SearchResult => mapFoodItem({
  id: 'a', name: 'Food', calories: 100, protein_g: 10, carbs_g: 10, fat_g: 2, serving_description: '100 g', serving_size_grams: 100, nutrient_basis: 'PER_100G',
  brand_or_restaurant: null, image_url: null, category: 'generic', supports_volume_units: false, ...over,
});
const chicken = row({ id: 'chicken', name: 'Chicken breast, cooked', calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 });
const rice = row({ id: 'rice', name: 'White rice, cooked', calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, serving_description: '1 cup', serving_size_grams: 158,
  supports_volume_units: true, cup_grams: 158, tbsp_grams: 10, tsp_grams: 3 });
const egg = row({ id: 'egg', name: 'Eggs, whole', calories: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5, serving_description: '1 large (50g)', serving_size_grams: 50, tags: ['category:eggs'] });
/** Volume by its category alone, as the server sends a food it has no gram weights for. */
const oats = row({ id: 'oats', name: 'Rolled oats', calories: 379, protein_g: 13.2, carbs_g: 67.7, fat_g: 6.5, category: 'oats', supports_volume_units: true });
const shake = row({ id: 'off_0123', name: 'Protein Shake', brand_or_restaurant: 'Fairlife', calories: 44, protein_g: 8.8, carbs_g: 1.2, fat_g: 0.7, serving_description: '1 bottle (340 ml)',
  serving_size_grams: 340, label_serving: true, image_url: 'https://example.com/shake.jpg', typed_servings: 2 });
/** A food somebody typed in: its numbers are for the portion it names, and nobody weighed it. */
const own = row({ id: 'own', name: 'Lunch bowl', nutrient_basis: 'PER_SERVING', calories: 620, protein_g: 41.5, carbs_g: 70, fat_g: 18, serving_description: '1 bowl', serving_size_grams: undefined });
const FOODS: [string, SearchResult][] = [['a food without a portion of its own', chicken], ['a food with one', egg], ['a food with cups', rice], ['a food with cups by its category', oats],
  ['a label food', shake], ['a food per portion', own], ['a food per portion that was weighed', { ...own, serving_size_grams: 420 }]];

const server = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
/** As the database gives it back: the same fields in another order. */
const shuffled = (value: unknown): unknown => (Array.isArray(value) ? value.map(shuffled)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, shuffled(v)])) : value);
const meal = (created_at: string, items: MealTemplateItem[] | null): MealTemplate => ({
  id: created_at, coach_id: 'c', name: created_at, description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, items, created_at, archived_at: null,
});

describe('1: the line', () => {
  it('one food is saved with its words, its whole numbers, its amount and a copy of what the search gave', () => {
    expect(server(mealLine(chicken, 150, 'g'))).toEqual({
      name: 'Chicken breast, cooked', portion: '150 g', grams: 150, kcal: 248, protein_g: 47, carbs_g: 0, fats_g: 5, quantity: 150, unit: 'g',
      food: { id: 'chicken', name: 'Chicken breast, cooked', calories: 165, protein: 31, carbs: 0, fat: 3.6, nutrient_basis: 'PER_100G', serving_size: '100 g',
        serving_size_grams: 100, supports_volume_units: false, food_category: 'generic' },
    });
    expect(server(mealLine(shake, 1, 'serving'))).toEqual({
      name: 'Protein Shake', portion: '1 bottle (340 ml)', kcal: 150, protein_g: 30, carbs_g: 4, fats_g: 2, quantity: 1, unit: 'serving',
      food: { id: 'off_0123', name: 'Protein Shake', brand: 'Fairlife', calories: 44, protein: 8.8, carbs: 1.2, fat: 0.7, nutrient_basis: 'PER_100G', serving_size: '1 bottle (340 ml)',
        serving_size_grams: 340, label_serving: true, supports_volume_units: false, food_category: 'generic', from_open_food_facts: true },
    });
    expect(mealLine(egg, 2, 'serving').food).toMatchObject({ food_group: 'eggs' });
  });

  it.each(FOODS.flatMap(([what, food]) => unitOptionsFor(food).map((unit) => [what, unit, food] as const)))(
    '%s, in %s: there and back through the server the copy counts as the row of the search did', (_, unit, food) => {
      const line = server(mealLine(food, 1.5, unit));
      const back = foodOfLine(line)!;
      expect(unitOptionsFor(back)).toEqual(unitOptionsFor(food));
      for (const quantity of [0.33, 1, 2, 150, 999]) expect(calcMacros(back, quantity, unit)).toEqual(calcMacros(food, quantity, unit));
      expect([back.last_quantity, back.last_unit]).toEqual([1.5, unit]);
      expect('grams' in line).toBe(unit === 'g');
      expect(mealLine(back, 1.5, unit)).toEqual(mealLine(food, 1.5, unit));
    });

  it('its grams have two decimals at most, as its words do', () => {
    expect([1 / 3, 33.335, 150].map((quantity) => { const { grams, portion } = mealLine(chicken, quantity, 'g'); return [grams, portion]; })).toEqual([[0.33, '0.33 g'], [33.34, '33.34 g'], [150, '150 g']]);
  });

  it('nothing of a person and no picture is in it', () => {
    const line = mealLine({ ...shake, last_quantity: 3, last_unit: 'g', from_log: true }, 1, 'serving');
    expect(JSON.stringify(line)).not.toMatch(/last_|from_log|typed_|image|example/);
  });

  it('a food with a brand and no name goes by its brand', () => {
    const line = server(mealLine({ ...shake, name: ' ' }, 1, 'serving'));
    expect([line.name, foodOfLine(line)?.name]).toEqual(['Fairlife', 'Fairlife']);
  });
});

describe('2: the numbers', () => {
  it.each(FOODS.flatMap(([what, food]) => unitOptionsFor(food).map((unit) => [what, unit, food] as const)))('%s, in %s: the line says what the portion page shows', (_, unit, food) => {
    for (const quantity of [1 / 3, 1, 2.5, 137]) {
      const page = calcMacros(food, quantity, unit);
      expect(mealLine(food, quantity, unit)).toMatchObject({ kcal: Math.round(page.calories), protein_g: Math.round(page.protein), carbs_g: Math.round(page.carbs), fats_g: Math.round(page.fat) });
    }
  });

  it('a meal is the sum of its lines, so 20 rounded rows add up to what stands over them', () => {
    const lines = Array.from({ length: 20 }, (_, i) => mealLine(FOODS[i % FOODS.length][1], 1 + i * 0.37, 'serving'));
    const sum = mealSum(server(lines));
    expect(sum).toEqual({
      calories_kcal: lines.reduce((n, l) => n + l.kcal!, 0), protein_g: lines.reduce((n, l) => n + l.protein_g!, 0),
      carbs_g: lines.reduce((n, l) => n + l.carbs_g!, 0), fats_g: lines.reduce((n, l) => n + l.fats_g!, 0),
    });
    expect(Object.values(sum!).every(Number.isInteger)).toBe(true);
    // 0.5 g three times is three rows that say 1 g: the meal says 3 and not 2.
    const half = mealLine(row({ protein_g: 0.5 }), 100, 'g');
    expect(mealSum([half, half, half])?.protein_g).toBe(3);
  });

  it('a food with 0 kcal is a number and counts', () => {
    const water = mealLine(row({ name: 'Water', calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }), 500, 'g');
    expect(mealSum([water, mealLine(chicken, 150, 'g')])).toEqual({ calories_kcal: 248, protein_g: 47, carbs_g: 0, fats_g: 5 });
  });

  it.each<[string, MealTemplateItem]>([
    ['a name alone, written by hand', { name: 'Olive oil' }], ['a name and grams, as before', { name: 'Oats', grams: 60 }],
    ['one number missing', { name: 'Oats', kcal: 227, protein_g: 8, carbs_g: 41 }], ['numbers as text', { name: 'Oats', kcal: '227', protein_g: 8, carbs_g: 41, fats_g: 4 } as never],
    ['nothing at all', null as never],
  ])('a line without all four numbers makes no sum, never a 0: %s', (_, line) => {
    expect(mealSum([mealLine(chicken, 150, 'g'), line])).toBeNull();
  });

  it('a food nobody knows a number of has a line without it, so it makes no sum either', () => {
    const line = mealLine(row({ name: 'Mystery', fat_g: undefined }), 100, 'g');
    expect([server(line), mealSum([line])]).toEqual([expect.not.objectContaining({ fats_g: expect.anything() }), null]);
  });

  it.each([[[]], [null], [undefined]])('a meal without foods has no counted numbers: %p', (items) => expect(mealSum(items)).toBeNull());
});

describe('3: the portion words', () => {
  it.each<[SearchResult, number, string, string]>([
    [chicken, 150, 'g', '150 g'], [chicken, 6, 'oz', '6 oz'], [rice, 1, 'cup', '1 cup'], [rice, 1 / 3, 'cup', '0.33 cup'], [oats, 2, 'tbsp', '2 tbsp'], [oats, 1.5, 'tsp', '1.5 tsp'],
    [egg, 1, 'serving', '1 large (50g)'], [egg, 2, 'serving', '2 x 1 large (50g)'], [egg, 0.5, 'serving', '0.5 x 1 large (50g)'], [shake, 1, 'serving', '1 bottle (340 ml)'],
    [own, 1, 'serving', '1 bowl'], [own, 1.25, 'serving', '1.25 x 1 bowl'], [{ ...own, serving_size: undefined }, 1, 'serving', '1 serving'], [{ ...own, serving_size: undefined }, 2, 'serving', '2 servings'],
    // 100 g is never "1 serving": no portion of its own, only its weight, or words nobody weighed.
    [chicken, 1, 'serving', '100 g'], [chicken, 2, 'serving', '200 g'], [{ ...chicken, serving_size: undefined, serving_size_grams: undefined }, 1.5, 'serving', '150 g'],
    [{ ...chicken, serving_size: '28g', serving_size_grams: 28 }, 2, 'serving', '56 g'], [{ ...chicken, serving_size: '1 cup', serving_size_grams: undefined }, 1, 'serving', '100 g'],
    [{ ...egg, serving_size_grams: 0 }, 2, 'serving', '0 g'],
  ])('case %#', (food, quantity, unit, words) => {
    expect(portionWords(food, quantity, unit)).toBe(words);
    expect(mealLine(food, quantity, unit).portion).toBe(words);
  });
});

describe('4: the names', () => {
  it.each([['Chicken breast, cooked', 'Chicken breast'], ['Broccoli', 'Broccoli'], ['1/8" slice "Extra", smoked', '1/8" slice "Extra"'], [' Milk , 2%', 'Milk'], [', raw', ', raw'], ['', '']])(
    'the short name of %p is %p', (name, short) => expect(shortName(name)).toBe(short));

  it.each<[string[], string]>([
    [['Chicken breast, cooked', 'White rice, cooked', 'Broccoli, raw'], 'Chicken breast, white rice and broccoli'], [['eggs, whole', 'Toast'], 'Eggs and toast'], [['Rolled oats'], 'Rolled oats'], [[], ''],
    // A name of its own keeps its letters.
    [['Eggs', 'BBQ sauce', 'Protein Shake', "McDonald's fries", '2% milk'], "Eggs, BBQ sauce, Protein Shake, McDonald's fries and 2% milk"],
    // One food twice, or two kinds of it, is named once.
    [['Eggs, whole', 'Eggs, white only', 'Toast'], 'Eggs and toast'],
  ])('joined: %j', (names, joined) => expect(joinShortNames(names)).toBe(joined));

  it('whole names only, up to 120 letters: what does not fit is left out whole', () => {
    const long = `Mediterranean ${'very '.repeat(38)}long`;
    expect(long).toHaveLength(208);
    expect(joinShortNames([long, 'white rice', 'Broccoli'])).toBe('White rice and broccoli');
    // None fits: the first one as far as whole words go, for a meal needs a name; one word alone is cut in its letters.
    expect(joinShortNames([long])).toBe(`Mediterranean ${'very '.repeat(21)}`.trim());
    expect(joinShortNames([long, 'x'.repeat(130)]).length).toBeLessThanOrEqual(120);
    expect(joinShortNames([`${'a'.repeat(119)} bc`])).toBe('A' + 'a'.repeat(118));
    expect(joinShortNames([`${'a'.repeat(117)} bc`, `${long}`])).toHaveLength(120);
    expect(joinShortNames([long], Infinity)).toBe(long);
    const twenty = Array.from({ length: 20 }, (_, i) => `Food number ${String.fromCharCode(97 + i)}`);
    const name = joinShortNames(twenty);
    expect(name.length).toBeLessThanOrEqual(120);
    expect(name).toMatch(/^Food number a, food number b, .* and food number g$/);
    expect(joinShortNames(['x'.repeat(120)])).toHaveLength(120);
    expect(joinShortNames(['x'.repeat(121)])).toHaveLength(120);
  });
});

describe("5: a coach's own foods, and what is sent", () => {
  const line = mealLine;
  it('recent: the newest meal first, each food once with the amount used last; frequent: the one in most meals first', () => {
    const meals = server([
      meal('2026-10-01T08:00:00.000Z', [line(chicken, 200, 'g'), line(rice, 1, 'cup'), line(oats, 60, 'g')]),
      meal('2026-12-03T08:00:00.000Z', [line(egg, 2, 'serving'), line(oats, 80, 'g')]),
      meal('2026-11-02T08:00:00.000Z', [line(rice, 150, 'g'), line(rice, 3, 'cup'), line(oats, 70, 'g'), line(rice, 2, 'cup')]), meal('2026-12-04T08:00:00.000Z', null),
    ]);
    const { recent, frequent } = foodsOfMeals(meals);
    expect(recent.map((f) => [f.id, f.last_quantity, f.last_unit])).toEqual([['oats', 80, 'g'], ['egg', 2, 'serving'], ['rice', 2, 'cup'], ['chicken', 200, 'g']]);
    expect(frequent.map((f) => f.id)).toEqual(['oats', 'rice', 'egg', 'chicken']); // rice three times in one meal is one meal
    expect(meals.map((m) => m.created_at)).toEqual(['2026-10-01T08:00:00.000Z', '2026-12-03T08:00:00.000Z', '2026-11-02T08:00:00.000Z', '2026-12-04T08:00:00.000Z']);
  });

  it('one food is one row: when its numbers moved in the database, and when the database gave it another id; two foods of one name are two', () => {
    const now = { ...chicken, calories: 166 };
    const stored = { ...rice, id: 'stored' };
    const { recent, frequent } = foodsOfMeals(server([meal('2026-10-01', [line(chicken, 100, 'g'), line({ ...rice, id: 'usda_1' }, 1, 'cup')]), meal('2026-10-02', [line(now, 120, 'g'), line(stored, 2, 'cup')])]));
    expect([recent.map((f) => [f.id, f.calories, f.last_quantity]), frequent]).toEqual([[['stored', 130, 2], ['chicken', 166, 120]], recent]);
    const lunch = (calories: number) => line({ ...own, id: '', name: 'Lunch', calories }, 1, 'serving');
    expect(foodsOfMeals([meal('2026-10-01', [lunch(500), lunch(700), lunch(500)])]).recent.map((f) => f.calories)).toEqual([500, 700]);
  });

  it.each<[string, unknown]>([
    ['a name alone', { name: 'Olive oil' }], ['numbers as text', { ...mealLine(oats, 60, 'g'), food: { ...oats, calories: '379' } }], ['a number missing', { name: 'Oats', food: { name: 'Oats', calories: 1 } }],
    ['no name anywhere', { ...mealLine(oats, 60, 'g'), name: '', food: { ...oats, name: '' } }], ['nothing', null], ['text', 'Oats'], ['a food that is text', { name: 'Oats', food: 'Oats' }],
  ])('a line written another way is no food to choose: %s', (_, item) => {
    expect(foodOfLine(item as MealTemplateItem)).toBeNull();
    expect(foodsOfMeals([meal('2026-10-01', [item as MealTemplateItem])])).toEqual({ recent: [], frequent: [] });
  });

  it.each([[0, 'g'], [-1, 'g'], ['60', 'g'], [1, 'cup'], [1, undefined], [NaN, 'g']])('an amount that cannot be is no last amount: %p %p', (quantity, unit) => {
    const food = foodOfLine({ ...mealLine(chicken, 1, 'g'), quantity, unit } as MealTemplateItem)!;
    expect([food.id, 'last_quantity' in food, 'last_unit' in food]).toEqual(['chicken', false, false]);
  });

  it('nothing is sent while the foods are the same, in another order of keys too; else the whole list, and [] when the last one is gone', () => {
    const before = [line(chicken, 150, 'g'), line(rice, 1, 'cup')];
    expect(itemsToSend(before, before)).toBeUndefined();
    expect(itemsToSend(shuffled(server(before)) as MealTemplateItem[], before)).toBeUndefined();
    expect(itemsToSend(before, [...before.slice(0, 1), { ...line(rice, 1, 'cup'), grams: undefined }])).toBeUndefined();
    // Changed and changed back, and a meal that never had foods: a notice to every client on its plans otherwise.
    expect([itemsToSend(null, []), itemsToSend(undefined, []), itemsToSend([], [])]).toEqual([undefined, undefined, undefined]);
    expect(itemsToSend(before, [])).toEqual([]);
    expect(itemsToSend(null, before)).toEqual(before);
    expect(itemsToSend(before, [before[1], before[0]])).toEqual([before[1], before[0]]);
    expect(itemsToSend(before, [before[0], line(rice, 2, 'cup')])).toEqual([before[0], line(rice, 2, 'cup')]);
    // An older line a coach never touched keeps what it holds.
    expect(itemsToSend([{ name: 'Olive oil', grams: 5 }], [{ grams: 5, name: 'Olive oil' }])).toBeUndefined();
  });

  it('300 meals of 20 foods are read in the time of a tap', () => {
    const many = Array.from({ length: 300 }, (_, m) => meal(new Date(1.79e12 + m * 1e7).toISOString(),
      Array.from({ length: 20 }, (__, i) => line({ ...FOODS[i % 5][1], id: `f${(m * 7 + i) % 900}`, name: `Food ${(m * 7 + i) % 900}` }, 1 + (i % 9), 'serving'))));
    const from = performance.now();
    const { recent, frequent } = foodsOfMeals(many);
    const took = performance.now() - from;
    process.stdout.write(`300 meals of 20 foods: ${recent.length} foods in ${took.toFixed(1)} ms\n`);
    expect([recent.length, frequent.length]).toEqual([900, 900]);
    expect(took).toBeLessThan(1000);
  });
});

it('MEAL-FOODS-PLAN-M: the foods of a meal in one line, by their short names, however many; nothing without foods', () => {
  const lines = ['Chicken breast, grilled', 'White rice, cooked', 'Avocado', 'Broccoli, steamed'].map((name) => ({ name }));
  expect([foodsLine(lines), foodsLine([]), foodsLine(null), foodsLine(undefined), foodsLine({} as never)]).toEqual(['Chicken breast, white rice, avocado, broccoli', '', '', '', '']);
  expect(foodsLine(Array.from({ length: 20 }, (_, i) => ({ name: `Food with a long name ${i}, baked` }))).split(', ')).toHaveLength(20);
  expect(foodsLine([{ name: 'Egg, boiled' }, { name: 'Egg, fried' }])).toBe('Egg'); // each name once
});

it('MEAL-FOODS-PLAN-M: a line of numbers breaks between two of them, never inside one or before a dot', () => {
  expect(unbroken('620 kcal · P 56 · C 62 · F 17').split(' ')).toEqual(['620\u00a0kcal\u00a0·', 'P\u00a056\u00a0·', 'C\u00a062\u00a0·', 'F\u00a017']);
});
