/**
 * The made-up data of the store frames 07 to 09: a planned week as one shopping list, one recipe, and the coach's open times.
 * The week is the one of the plan (fixtures.ts), from today on; the recipe is one of the app's own library, as the server gives it.
 */
import type { InternalAxiosRequestConfig } from 'axios';
import type { BookingDates, OpenSlotsPayload } from '../api/schedulingApi';
import type { OneList, PlannedMeal, ShopItem } from '../screens/client/grocery/oneList';
import type { PageRecipe } from '../screens/client/recipePage';
import { addDays, getTodayString } from '../utils/date';
import { DEMO_MEAL_PLAN_TODAY, DEMO_USER } from './fixtures';

// ─── 07: GET /me/shopping-list ───────────────────────────────────────────────
type Food = [name: string, quantity: number, unit: string, grams: number];
/** What each meal of the plan brings, in the client's portion, and the days ahead it is planned on. */
const WEEK: Record<string, { days: number[]; foods: Food[] }> = {
  'Oats with berries': { days: [1, 2, 3, 4], foods: [['rolled oats', 0.5, 'cup', 45], ['frozen berries', 1, 'cup', 140]] },
  'Chicken, rice, greens': { days: [1, 2, 3], foods: [['chicken breast', 6, 'oz', 170], ['instant brown rice', 0.5, 'cup', 95], ['salad greens', 2, 'cup', 60]] },
  'Greek yogurt, almonds': { days: [1, 3], foods: [['plain nonfat Greek yogurt', 1, 'cup', 227], ['almonds', 0.25, 'cup', 35]] },
  'Salmon, sweet potato, asparagus': { days: [0, 2, 4], foods: [['salmon fillet', 1, '', 170], ['sweet potato', 1, '', 200], ['asparagus', 4, 'oz', 113]] },
};
/** In the basket already. */
const BOUGHT = new Set(['rolled oats', 'frozen berries', 'instant brown rice', 'salad greens', 'almonds']);

export function shoppingList(): Omit<OneList, 'began'> {
  const date = getTodayString();
  const plan = DEMO_MEAL_PLAN_TODAY.assignments[0].daily_meal_plan;
  const meals: PlannedMeal[] = [];
  const items: ShopItem[] = [];
  for (const { id, slot_label, meal_template: { name } } of plan.slots) {
    for (const ahead of WEEK[name].days) {
      const day = addDays(date, ahead);
      const meal = `plan.${day}.${id}`;
      meals.push({ id: meal, day, slot_label, name, recipe_id: null, servings: null, off: false });
      items.push(...WEEK[name].foods.map(([food, quantity, unit, grams]): ShopItem => ({ id: `${meal}.${food}`, name: food, quantity, unit, size: null, grams, words: null,
        is_checked: BOUGHT.has(food), meal_id: meal, recipe_id: null, added_at: null })));
    }
  }
  return { date, meals, recipes: [], items };
}

// ─── 08: GET /recipes/:id ────────────────────────────────────────────────────
/** "Salmon Rice Bowl" of the library (growth-project-backend prisma/data/library-recipes.json, tgp/salmon-rice-bowl), word for word. */
export const DEMO_RECIPE_ID = 'demo-salmon-rice-bowl';
const line = (amount: string, quantity: number, unit: string, name: string, grams: number, note: string | null = null) => ({ name, amount, note, size: null, grams, quantity, unit });
const ingredientLines = [
  line('2 tbsp', 2, 'tbsp', 'reduced-sodium soy sauce', 32), line('1 tbsp', 1, 'tbsp', 'rice vinegar', 15), line('2 tsp', 2, 'tsp', 'honey', 14),
  line('2 tsp', 2, 'tsp', 'toasted sesame oil', 10), line('10 oz', 10, 'oz', 'salmon fillets', 284, '2 pieces'), line('1 1/2 cups', 1.5, 'cup', 'cooked brown rice', 293),
  line('1 cup', 1, 'cup', 'frozen shelled edamame', 118, 'thawed'), line('1 cup', 1, 'cup', 'cucumber', 104, 'sliced'), line('1', 1, '', 'carrot', 61, 'shredded'),
];
export const DEMO_RECIPE = {
  id: DEMO_RECIPE_ID, library_key: 'tgp/salmon-rice-bowl', title: 'Salmon Rice Bowl', created_by_id: null, source_name: null, image_url: null,
  description: 'Baked salmon with cucumber, carrot and edamame in a soy and honey dressing.',
  prep_time_min: 15, cook_time_min: 15, servings: 2, calories: 635, protein: 41.7, carbs: 53.4, fat: 28.4, fiber: 6.4,
  ingredients: ingredientLines.map(({ amount, name, grams, note }) => `${amount} ${name} (${grams} g)${note ? `, ${note}` : ''}`),
  ingredient_lines: ingredientLines,
  instructions: [
    'Heat the oven to 400\u00B0F and line a baking sheet with parchment. Stir the soy sauce, vinegar, honey and sesame oil.',
    'Lay the salmon on the sheet and spoon 1 tbsp of the dressing over it.',
    'Bake for 12 to 15 minutes, until it reaches 145\u00B0F and flakes with a fork.',
    'Meanwhile warm the rice and edamame in the microwave until steaming hot.',
    'Divide the rice between two bowls. Top it with the salmon, edamame, cucumber and carrot, and pour the rest of the dressing over it.',
  ],
  tags: ['lunch', 'pescatarian', 'dairy-free', 'high-protein'],
  allergens: ['fish', 'soy', 'sesame', 'gluten'], allergens_may_contain: [], allergens_declared: true, isSaved: false, updated_at: '2026-04-20T09:00:00Z',
} satisfies PageRecipe;

// ─── 09: the coach books Riley's next weekly call ────────────────────────────
const at = (ahead: number, hour: number) => new Date(`${addDays(getTodayString(), ahead)}T${String(hour).padStart(2, '0')}:00:00`);
/** Riley's weekly call stands two days ahead (doing.ts); this is the one a week later, at the same hour. */
export const bookParams = () => ({ clientId: DEMO_USER.id, startAt: at(9, 10).toISOString() });
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const halfHour = (start: Date) => ({ start_at: start.toISOString(), end_at: new Date(start.getTime() + 30 * 60_000).toISOString() });

export function bookingDates({ params }: InternalAxiosRequestConfig): BookingDates {
  return { timezone: zone(), client_time_zone: zone(), dates: [{ ...halfHour(new Date(params.start_at)), state: 'open', skipped: false, taken_by: null }] };
}
/** Nine to five on the weekdays of the next two weeks, every full hour. */
export function openSlots(config: InternalAxiosRequestConfig): OpenSlotsPayload {
  const days = Array.from({ length: 14 }, (_, n) => n + 1).filter((n) => ![0, 6].includes(at(n, 12).getDay()));
  return { coach_id: DEMO_USER.coach_id!, timezone: zone(), generated_at: new Date().toISOString(), session_type_id: config.params?.session_type_id ?? null, duration_minutes: 30,
    slots: days.flatMap((day) => [9, 10, 11, 12, 13, 14, 15, 16].map((hour) => halfHour(at(day, hour)))) };
}
