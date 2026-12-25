import type { MealTemplate, MealTemplateItem } from '../../../api/mealTemplatesApi';
import { calcMacros } from '../macros';
import { mapFoodItem, type RawFoodItem } from '../mapFoodItem';
import { foodOfLine, foodsOfMeals, itemsToSend, joinShortNames, mealLine, mealSum, portionWords } from '../mealFoods';
import { matchLoggedFoods, mergeWithLoggedMatches } from '../quickLog';
import { firstPortion } from '../firstPortion';
import { typedServings, unitOptionsFor, type SearchResult } from '../types';
import { groceryItems, ingredientRows } from '../../../screens/client/mealplan/planMeal';
import { buildPlanDay } from '../foodDay';

const out = (s: string) => process.stdout.write(`LS1241 ${s}\n`);
const row = (over: RawFoodItem): SearchResult => mapFoodItem({
  id: 'a', name: 'Food', calories: 100, protein_g: 10, carbs_g: 10, fat_g: 2, serving_description: '100 g', serving_size_grams: 100, nutrient_basis: 'PER_100G',
  brand_or_restaurant: null, image_url: null, category: 'generic', supports_volume_units: false, ...over,
});
/** Two rows of the server's own brand list (Open Food Facts), one name, no brand. */
const thin = row({ id: 'off_0019962501210', name: 'Plain yogurt', calories: 76, protein_g: 3.5, carbs_g: 5, fat_g: 4 });
const rich = row({ id: 'off_0019962501319', name: 'Plain yogurt', calories: 173, protein_g: 8, carbs_g: 11, fat_g: 11 });
const server = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const jsonb = (v: unknown): unknown => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, x]) => [k, jsonb(x)])) : v);
const meal = (created_at: string, items: MealTemplateItem[] | null): MealTemplate => ({
  id: created_at, coach_id: 'c', name: created_at, description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, items, created_at, archived_at: null,
});

describe('B1: two foods of one name and brand', () => {
  it('a coach used two: both stand on Recent, and both are found by their name', () => {
    const { recent, frequent } = foodsOfMeals(server([meal('2026-12-01', [mealLine(thin, 170, 'g')]), meal('2026-12-02', [mealLine(rich, 170, 'g')])]));
    expect(recent.map((f) => f.calories)).toEqual([173, 76]);
    expect(matchLoggedFoods('plain yogurt', recent, frequent).map((f) => f.calories)).toEqual([173, 76]);
  });
  it('a client logged one last week and the other just now: both are found, as on main', () => {
    const stored = { ...thin, id: '5b0b6c1e-0000-4000-8000-000000000001', last_quantity: 170, last_unit: 'g' };
    const now = { ...rich, last_quantity: 100, last_unit: 'g' };
    expect(matchLoggedFoods('plain yogurt', [now], [stored]).map((f) => f.calories)).toEqual([173, 76]);
  });
  it('C: a coach used one: the catalog row of the other product is still offered', () => {
    const own = matchLoggedFoods('plain yogurt', foodsOfMeals([meal('2026-12-01', [mealLine(thin, 170, 'g')])]).recent);
    expect(mergeWithLoggedMatches(own, [thin, rich]).map((f) => f.calories)).toEqual([76, 173]);
  });
});

it('C2: a typed portion nobody weighed (0 g on the server, logSubmit.ts) is never "0 g"', () => {
  const typed = row({ id: 'mine', name: 'Curry', nutrient_basis: 'PER_SERVING', calories: 500, serving_description: '200 grams', serving_size_grams: 0 });
  expect(unitOptionsFor(typed)).toEqual(['serving']);
  const line = mealLine(typed, 1, 'serving');
  expect([line.kcal, line.portion]).toEqual([500, '200 grams']);
});

describe('6: changed and changed back', () => {
  const FOODS: [string, SearchResult][] = [
    ['plain', row({ id: 'usda_1', name: ' Chicken breast, cooked ', calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 })],
    ['cups', row({ name: 'White rice, cooked', calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, serving_description: '1 cup', serving_size_grams: 158, supports_volume_units: true, cup_grams: 158, tbsp_grams: 10, tsp_grams: 3 })],
    ['label', row({ id: 'off_1', name: 'Shake', brand_or_restaurant: ' Fairlife ', calories: 44, serving_description: ' 1 bottle (340 ml) ', serving_size_grams: 340, label_serving: true })],
    ['own', row({ id: '', name: 'Bowl', nutrient_basis: 'PER_SERVING', serving_description: '1 bowl', serving_size_grams: undefined })],
    ['server nulls', row({ id: 'x', name: 'Nulls', serving_description: null, serving_size_grams: null, cup_grams: null, supports_volume_units: null, category: null } as never)],
    ['brand and no name', row({ id: 'off_2', name: '', brand_or_restaurant: 'Fairlife' })],
  ];
  it.each(FOODS.flatMap(([what, f]) => unitOptionsFor(f).map((u) => [what, u, f] as const)))('%s in %s: opened, changed, changed back sends nothing', (_, unit, food) => {
    const before = jsonb(server([mealLine(food, 1.5, unit)])) as MealTemplateItem[];
    const again = foodOfLine(before[0])!;
    expect(firstPortion(again, null, null)).toEqual({ quantity: 1.5, unit });
    expect(itemsToSend(before, [mealLine(again, 2, unit)])).toHaveLength(1);
    expect(itemsToSend(before, [mealLine(again, 1.5, unit)])).toBeUndefined();
  });
});

describe('6: the first amount is the rule LogScreen had', () => {
  /** LogScreen.tsx:378-398 of main 85f4b37e, word for word. */
  function main(food: SearchResult, parsedQuantity: number | null, parsedUnit: string | null) {
    const allowedUnits = unitOptionsFor(food);
    const typedQty = parsedQuantity && parsedQuantity > 0 ? parsedQuantity : null;
    const typedUnit = parsedUnit && allowedUnits.includes(parsedUnit) ? parsedUnit : null;
    const servings = typedQty != null && parsedUnit
      ? (typedUnit ? undefined : typedServings(typedQty, parsedUnit, food.serving_size)) : food.typed_servings;
    const useLast = servings == null && typedQty == null && typedUnit == null && !!food.last_quantity && !!food.last_unit
      && allowedUnits.includes(food.last_unit);
    const unit = servings != null ? 'serving' : useLast ? (food.last_unit as string) : typedUnit ?? 'serving';
    const qty = servings != null ? String(servings) : useLast ? String(food.last_quantity) : typedQty != null ? String(typedQty) : '1';
    return [qty, unit];
  }
  it('for every mix of food, typed amount, unit and last amount', () => {
    let n = 0;
    for (const nutrient_basis of ['PER_100G', 'PER_SERVING', undefined] as const) for (const serving_size_grams of [undefined, 0, 50]) for (const cup_grams of [undefined, 158])
      for (const serving_size of [undefined, '1 large (50g)', '2 slices (16g)', '1/4 inch slice']) for (const typed_servings of [undefined, 0.5, 2])
        for (const [last_quantity, last_unit] of [[undefined, undefined], [0, 'g'], [60, 'g'], [2, 'cup'], [3, 'serving'], [2, undefined]] as const)
          for (const q of [null, 0, -1, 2, 0.333, 150]) for (const u of [null, '', 'g', 'oz', 'cup', 'slice', 'serving', 'large']) {
            const food = { id: 'a', name: 'F', calories: 1, protein: 1, carbs: 1, fat: 1, nutrient_basis, serving_size_grams, cup_grams, serving_size, typed_servings, last_quantity, last_unit } as SearchResult;
            const got = firstPortion(food, q, u);
            if (String(got.quantity) !== main(food, q, u)[0] || got.unit !== main(food, q, u)[1]) throw new Error(JSON.stringify([food, q, u, got, main(food, q, u)]));
            n += 1;
          }
    out(`first amount: ${n} mixes the same`);
  });
});

it('2: six foods and amounts', () => {
  const six: [SearchResult, number, string][] = [
    [row({ name: 'Chicken breast, cooked', calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 }), 150, 'g'],
    [row({ name: 'White rice, cooked', calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, serving_description: '1 cup', serving_size_grams: 158, supports_volume_units: true, cup_grams: 158, tbsp_grams: 10, tsp_grams: 3 }), 1, 'cup'],
    [row({ name: 'Eggs, whole', calories: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5, serving_description: '1 large (50g)', serving_size_grams: 50 }), 2, 'serving'],
    [row({ name: 'Protein shake', calories: 44, protein_g: 8.8, carbs_g: 1.2, fat_g: 0.7, serving_description: '1 bottle (340 ml)', serving_size_grams: 340, label_serving: true }), 1, 'serving'],
    [row({ name: 'Lunch bowl', nutrient_basis: 'PER_SERVING', calories: 620, protein_g: 41.5, carbs_g: 70, fat_g: 18, serving_description: '1 bowl', serving_size_grams: undefined }), 1.25, 'serving'],
    [row({ name: 'Almonds', calories: 579, protein_g: 21.2, carbs_g: 21.6, fat_g: 49.9, serving_description: '1 oz (28g)', serving_size_grams: 28 }), 1, 'oz'],
  ];
  const lines = six.map(([f, q, u]) => mealLine(f, q, u));
  six.forEach(([f, q, u], i) => {
    const p = calcMacros(f, q, u); const l = lines[i];
    out(`table | ${f.name} | ${q} ${u} | ${[p.calories, p.protein, p.carbs, p.fat].map(Math.round).join(', ')} | ${l.portion} | ${l.kcal}, ${l.protein_g}, ${l.carbs_g}, ${l.fats_g} | day ${JSON.stringify(ingredientRows(null, [l]))} | shop ${JSON.stringify(groceryItems(null, [l]))}`);
    expect([l.kcal, l.protein_g, l.carbs_g, l.fats_g]).toEqual([p.calories, p.protein, p.carbs, p.fat].map(Math.round));
  });
  out(`table sum ${JSON.stringify(mealSum(lines))}`);
  const t = { ...meal('m', lines), name: 'Bowl' };
  const day = buildPlanDay([{ id: 'p', name: 'P', slots: [{ id: 's', slot_label: 'lunch', order: 0, meal_template: t }] }] as never, []);
  expect(day.slots[0].foods.map((f) => f.portion)).toEqual(ingredientRows(null, lines).map((r) => r.amount));
});

it('3, 4: words and names at the edges', () => {
  for (const [w, g, q] of [['1 serving', 100, 1], ['1 serving', 100, 2], ['28GRM', 28, 2], ['240 ml', 240, 2], ['1 cup (240 ml)', 240, 0.5], ['100 g', 100, 1], ['100g', 100, 3], ['30 grams', 30, 1], ['1 1/2 cup', 90, 2], ['30.0g', 30, 1]] as const)
    out(`words ${w} ${g} x${q}: ${portionWords(row({ serving_description: w, serving_size_grams: g }), q, 'serving')}`);
  for (const names of [['x'.repeat(200)], ['Yogurt "Extra", plain', "M&M's", 'O\'Brien, potatoes'], ['a, b', 'A, c'], ['', ' ', ',']]) out(`name ${JSON.stringify(names).slice(0, 60)}: ${joinShortNames(names)}`);
  for (const [q, u, w] of [[2, 'slice', '1/2 large slice'], [2, 'slice', '0.5 THICK SLICE'], [2, 'slice', '2 inch slices'], [2, 'slice', '3/4 cup slices'], [2, 'piece', '1/2 large piece'], [2, 'slice', '2 oz slices'], [2, 'slice', '1 inch thick slice'], [2, 'slices', '4 thin slices']] as const)
    out(`typed ${q} ${u} of "${w}": ${typedServings(q, u, w)}`);
});

it('7: the time of one letter with a coach\'s own foods', () => {
  for (const n of [50, 200, 900]) {
    const foods = Array.from({ length: n }, (_, i) => row({ id: `off_${i}`, name: `Food number ${i}`, brand_or_restaurant: `Brand ${i % 40}` }));
    matchLoggedFoods('zz', foods, foods);
    const from = performance.now(); const got = matchLoggedFoods('fo', foods, foods); const took = performance.now() - from;
    out(`one letter over ${n} own foods, all of them a match: ${took.toFixed(1)} ms, ${got.length} shown`);
  }
});
