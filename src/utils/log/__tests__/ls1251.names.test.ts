/** LS lens, growth-project-mobile#1251 round 1: whatever foods a meal has, no part of it reads "Logged as planned", and a part is the sum of its ticked rows. */
import type { DailyMealPlan, MealTemplateItem } from '../../../api/mealTemplatesApi';
import type { FoodLog } from '../../../types';
import { food, planSlot } from '../../../testSupport/planFoods';
import { groceryItems } from '../../../screens/client/mealplan/planMeal';
import { buildPlanDay, foodsOf } from '../foodDay';
import { eatenOf, joinShortNames, mealLine } from '../mealFoods';
import { withQueuedFoods } from '../queuedDay';
import type { SearchResult } from '../types';

const status = (name: string, items: MealTemplateItem[], log: string) => buildPlanDay([{ id: 'p1', name: 'Day', slots: [planSlot(items, { name })] } as unknown as DailyMealPlan],
  [{ id: '1', mealType: 'lunch', planSlotId: 's-l', foodName: log, quantity: 1, unit: 'serving', calories: 1 } as FoodLog]).slots[0].status;

it('no part of any meal reads as planned, and the whole always does', () => {
  let seed = 7;
  const pick = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const NAMES = ['Egg, whole', 'Egg, white', 'egg', 'White rice, cooked', 'BBQ sauce', 'Mac and cheese', 'Salt and pepper', 'Water', ' Oats ', 'Cr\u00E8me fra\u00EEche', ', odd', 'x'.repeat(70), 'y'.repeat(119), 'Strasse', 'Stra\u00DFe', 'Part of Egg'];
  const bad: string[] = [];
  for (let run = 0; run < 4000; run += 1) {
    const items = Array.from({ length: 2 + pick(5) }, () => food(NAMES[pick(NAMES.length)], '1 cup', pick(300), pick(30), pick(30), pick(30)));
    const foods = foodsOf(items);
    const ticks = foods.map(() => pick(2) === 1);
    if (!ticks.some(Boolean) || ticks.every(Boolean)) continue;
    const short = (keep: (i: number) => boolean) => joinShortNames(items.filter((_, i) => keep(i)).map((f) => f.name));
    const name = [short(() => true), short((i) => ticks[i]), short((i) => ticks[i]).toUpperCase(), ` ${short((i) => ticks[i])} `, 'Bowl'][pick(5)];
    const meal = { name, kcal: 999, protein: 99, carbs: 99, fat: 99 };
    const eaten = eatenOf(meal, foods, ticks);
    const sum = (key: 'kcal' | 'protein_g' | 'carbs_g' | 'fats_g') => items.reduce((t, f, i) => t + (ticks[i] ? Number(f[key]) : 0), 0);
    if (status(name, items, eaten.name) === 'Logged as planned') bad.push(`${name} <- ${eaten.name}`);
    if (eaten.name.length > 200 || !eaten.name.trim()) bad.push(`length ${eaten.name.length}`);
    if ([eaten.kcal, eaten.protein, eaten.carbs, eaten.fat].join() !== [sum('kcal'), sum('protein_g'), sum('carbs_g'), sum('fats_g')].join()) bad.push('sum');
    if (eatenOf(meal, foods, foods.map(() => true)) !== meal || status(name, items, name.trim()) !== 'Logged as planned') bad.push(`whole ${name}`);
  }
  expect(bad.slice(0, 5)).toEqual([]);
});

it('a part that waits on the phone fills its own meal, reads as a change, and counts what was ticked', () => {
  const waiting = { id: 'pfl_1', kind: 'manual', queuedAt: 1, attempts: 0, food: { name: 'Egg and toast', calories: 210, protein_g: 12, carbs_g: 15, fat_g: 9, nutrient_basis: 'PER_SERVING', serving_description: '1 serving', serving_size_grams: 0 },
    log: { date: '2026-12-25', meal_type: 'lunch', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', plan_slot_id: 's-l' } };
  const { foodLogs, dailyTotals } = withQueuedFoods([], { calories: 0, protein: 0, carbs: 0, fat: 0 }, [waiting] as never, '2026-12-25', 'user') as unknown as { foodLogs: FoodLog[]; dailyTotals: { calories: number } };
  const [slot] = buildPlanDay([{ id: 'p1', name: 'Day', slots: [planSlot([food('Egg', '1', 1, 1, 1, 1)], { name: 'Breakfast bowl' })] } as unknown as DailyMealPlan], foodLogs).slots;
  expect([slot.status, slot.logs.length, dailyTotals?.calories]).toEqual(['Logged with a change: Egg and toast', 1, 210]);
});

it('C1 of the base, its whole class: a portion whose words begin with a fraction in one letter is said once too', () => {
  const oats: SearchResult = { id: 'f', name: 'Oats', calories: 380, protein: 13, carbs: 60, fat: 7, nutrient_basis: 'PER_100G', serving_size: '\u00BD cup dry (40g)', serving_size_grams: 40 } as SearchResult;
  const [row] = groceryItems(null, [mealLine(oats, 1, 'serving')]);
  // GroceryListScreen.tsx:266, with the 1 the server keeps for a row without a quantity (lists.service.ts).
  const says = /^\d/.test(row.unit ?? '') ? row.unit : `${row.quantity ?? 1} ${row.unit}`;
  expect(says).toBe('\u00BD cup dry (40g)');
});
