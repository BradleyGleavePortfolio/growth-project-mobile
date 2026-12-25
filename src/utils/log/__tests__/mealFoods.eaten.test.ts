/** MEAL-FOODS-EAT-M: the plain rules of a meal eaten whole or in part: which meal, which numbers, which name. */
import type { DailyMealPlan, MealTemplateItem } from '../../../api/mealTemplatesApi';
import type { FoodLog } from '../../../types';
import { BOWL, food, many, planSlot } from '../../../testSupport/planFoods';
import { buildPlanDay, foodsOf } from '../foodDay';
import { eatenOf, hasParts, joinShortNames } from '../mealFoods';

const foods = foodsOf(BOWL);
const bowl = { name: 'Chicken rice bowl', kcal: 620, protein: 56, carbs: 62, fat: 17 };
const all = (list: unknown[], ...left: number[]) => list.map((_, i) => !left.includes(i));
const day = (name: string, meal = 'Chicken rice bowl') => buildPlanDay([{ id: 'p1', name: 'Day', slots: [planSlot(BOWL, { name: meal })] } as unknown as DailyMealPlan],
  [{ id: '1', mealType: 'lunch', planSlotId: 's-l', foodName: name, quantity: 1, unit: 'serving', calories: 508 } as FoodLog]).slots[0].status;

it('point 1: the foods of a meal are its lines with a name, each with its amount', () => {
  expect(foods.map((f) => [f.name, f.portion])).toEqual([['Chicken breast, grilled', '150 g'], ['White rice, cooked', '1 cup'], ['Avocado', '70 g'], ['Broccoli, steamed', '1 cup']]);
  // A line of an older meal, one without a name, none at all.
  const old = [{ name: ' Banana ', portion: ' ' , grams: 118 }, { name: ' ' }, null, { name: 'Water' }] as unknown as MealTemplateItem[];
  expect(foodsOf(old).map((f) => [f.name, f.portion])).toEqual([['Banana', '118 g'], ['Water', '']]);
  expect([foodsOf(null), foodsOf(undefined), foodsOf([]), foodsOf({} as never)]).toEqual([[], [], [], []]);
});

it('point 5: a part can be logged of two foods or more, each with its four numbers', () => {
  expect([[], BOWL.slice(0, 1), BOWL.slice(0, 2), BOWL, many(6), many(7), many(20)].map((list) => hasParts(foodsOf(list)))).toEqual([false, false, true, true, true, true, true]);
  for (const key of ['kcal', 'protein_g', 'carbs_g', 'fats_g'] as const) for (const bad of [undefined, null, NaN, '5']) {
    expect(hasParts(foodsOf([...BOWL, { ...BOWL[0], [key]: bad } as unknown as MealTemplateItem]))).toBe(false);
  }
  expect(hasParts(foodsOf([food('Water', '1 cup', 0, 0, 0, 0), food('Black coffee', '1 cup', 0, 0, 0, 0)]))).toBe(true);
});

it('points 6 and 7: all ticked is the meal itself; a part is the sum of its foods under their short names', () => {
  expect(eatenOf(bowl, foods, all(foods))).toEqual(bowl);
  expect(eatenOf(bowl, foods, all(foods, 2))).toEqual({ name: 'Chicken breast, white rice and broccoli', kcal: 508, protein: 55, carbs: 56, fat: 7 });
  expect(eatenOf(bowl, foods, all(foods, 1, 2, 3))).toEqual({ name: 'Chicken breast', kcal: 248, protein: 47, carbs: 0, fat: 5 });
  expect(eatenOf(bowl, foods, foods.map(() => false))).toMatchObject({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  // The coach's own number for the whole meal stands, whatever its lines add up to: it is what one tap logs.
  expect(eatenOf({ ...bowl, kcal: 650 }, foods, all(foods)).kcal).toBe(650);
});

it('point 7: a part whose name is the meal\'s own is "Part of" it, letters large or small, and reads as a change', () => {
  const pair = foodsOf([BOWL[0], BOWL[1], food('Water', '1 cup', 0, 0, 0, 0)]);
  for (const meal of ['Chicken breast and white rice', ' CHICKEN BREAST AND WHITE RICE ']) {
    const name = eatenOf({ ...bowl, name: meal }, pair, all(pair, 2)).name;
    expect(name).toBe(`Part of ${meal.trim()}`);
    expect(day(name, meal)).toBe(`Logged with a change: ${name}`);
  }
  expect(day('Chicken breast and white rice', 'Chicken breast and white rice')).toBe('Logged as planned');
  // Every part of the bowl reads as a change, never as the meal itself.
  for (let bits = 1; bits < 15; bits += 1) expect(day(eatenOf(bowl, foods, foods.map((_, i) => ((bits >> i) & 1) === 1)).name)).toMatch(/^Logged with a change: /);
});

it('point 7: a name of 120 letters stands, a longer one is "Part of" the meal, never a list with a food left out', () => {
  const of = (letters: number) => foodsOf([food('a'.repeat(60), '1 g', 1, 1, 1, 1), food('b'.repeat(letters - 65), '1 g', 1, 1, 1, 1), BOWL[2]]);
  expect(eatenOf(bowl, of(120), [true, true, false]).name).toHaveLength(120);
  expect(eatenOf(bowl, of(121), [true, true, false]).name).toBe('Part of Chicken rice bowl');
  const long = foodsOf([...many(20), food(`Beef "Mom's", ${'x'.repeat(180)}`, '1 g', 1, 1, 1, 1)]);
  expect(joinShortNames(long.map((f) => f.name)).length).toBeLessThanOrEqual(120);
  expect(eatenOf(bowl, long, all(long, 0)).name).toBe('Part of Chicken rice bowl');
  expect(eatenOf(bowl, long, all(long, ...many(20).map((_, i) => i))).name).toBe('Beef "Mom\'s"');
});
