/** A coach's plan day with meals made of foods, as the server sends it to a client (MEAL-FOODS-EAT-M). Test code only. */
import type { MealTemplateItem } from '../api/mealTemplatesApi';

export const food = (name: string, portion: string, kcal: number, protein_g: number, carbs_g: number, fats_g: number): MealTemplateItem =>
  ({ name, portion, kcal, protein_g, carbs_g, fats_g });
/** The meal of sheet 47: 620 kcal, 56 g protein, 62 g carbs, 17 g fat; without the avocado 508, 55, 56 and 7. */
export const BOWL = [
  food('Chicken breast, grilled', '150 g', 248, 47, 0, 5), food('White rice, cooked', '1 cup', 205, 4, 45, 1),
  food('Avocado', '70 g', 112, 1, 6, 10), food('Broccoli, steamed', '1 cup', 55, 4, 11, 1),
];
export const many = (count: number) => Array.from({ length: count }, (_, i) => food(`Food ${i + 1}, plain`, `${i + 1} g`, 10, 1, 1, 0));

export interface MealOver { id?: string; label?: string; name?: string; recipe?: string | null; time?: string | null; note?: string | null; numbers?: [number, number, number, number] }
/** One meal of a plan: the bowl for lunch, unless told otherwise. */
export function planSlot(items: unknown, { id = 's-l', label = 'lunch', name = 'Chicken rice bowl', recipe = null, time = null, note = null, numbers = [620, 56, 62, 17] }: MealOver = {}) {
  const [calories_kcal, protein_g, carbs_g, fats_g] = numbers;
  return { id, daily_meal_plan_id: 'p1', meal_template_id: `t-${id}`, slot_label: label, order: 0, time_of_day: time, recipe_id: recipe, swaps: [],
    meal_template: { id: `t-${id}`, coach_id: 'sam', name, description: note, calories_kcal, protein_g, carbs_g, fats_g, fiber_g: null, items, created_at: '2026-12-01', archived_at: null } };
}
/** The answer of GET /me/meal-plan/today with one plan for each list of meals. */
export const planDay = (date: string, ...plans: ReturnType<typeof planSlot>[][]) => ({
  date, changes_today: [],
  assignments: plans.map((slots, i) => ({ id: `a${i + 1}`, starts_on: '2026-01-01', ends_on: null,
    daily_meal_plan: { id: `p${i + 1}`, coach_id: 'sam', name: i === 0 ? 'Training day' : `Plan ${i + 1}`, notes: null, slots } })),
});
