/** LO lens on #1251: words. Never merge. */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GroceryListScreen from '../GroceryListScreen';
import { groceryItems, ingredientRows } from '../mealplan/planMeal';
import { listsApi } from '../../../services/api';
import { mapFoodItem } from '../../../utils/log/mapFoodItem';
import { buildPlanDay, foodsOf } from '../../../utils/log/foodDay';
import { withQueuedFoods } from '../../../utils/log/queuedDay';
import { eatenOf, joinShortNames, mealLine, mealSum } from '../../../utils/log/mealFoods';
import { planSlot } from '../../../testSupport/planFoods';

jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, listsApi: { getList: jest.fn() }, foodApi: {}, logApi: {}, prepGuideApi: {} }));

const line = (name: string, serving: string, grams: number, quantity = 1, unit = 'serving') => mealLine(mapFoodItem({ id: name, name, calories: 100, protein_g: 5, carbs_g: 5, fat_g: 5,
  serving_description: serving, serving_size_grams: grams, nutrient_basis: 'PER_100G' }), quantity, unit);

it.each([['About 15 chips'], ['ABOUT 1/2 CUP'], ['\u00BD cup (40 g)'], ['.5 cup'], ['One pouch (90 g)'], ['1/2 cup dry (40g)']])('LO grocery: "%s" is said once', async (serving) => {
  const lines = [line('Potato chips', serving, 28)];
  const items = groceryItems(null, lines);
  jest.mocked(listsApi.getList).mockImplementation(async (type) => ({ data: type !== 'grocery' ? [] : items.map((i, n) => (
    { id: `r${n}`, name: i.name, quantity: i.quantity ?? 1, unit: i.unit ?? null, is_checked: false, added_at: '2026-12-01' })) }) as never);
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GroceryListScreen /></QueryClientProvider>);
  await screen.findByText('Potato chips');
  const shown = (screen.getByText('Potato chips').parent!.children as { children: unknown[] }[])[1]?.children.join('') ?? '';
  console.log('LO-GROCERY', JSON.stringify([serving, ingredientRows(null, lines)[0].amount, shown]));
  expect(shown).toBe(ingredientRows(null, lines)[0].amount);
});

it('LO names: what a part of real meals is called, and what the day says of it', () => {
  const meals: [string | null, string[], number[]][] = [
    [null, ['Egg, whole, raw', 'Egg, white, raw', 'Bread, whole wheat'], [0]],
    [null, ['Chicken breast, grilled', 'White rice, cooked', 'Avocado', 'Broccoli, steamed'], [2]],
    [null, ['Oil, olive', 'Lettuce, romaine', 'Cheese, feta', 'Tomatoes, red, ripe'], [2]],
    ['Egg and bread', ['Egg, whole, raw', 'Bread, whole wheat', 'Butter'], [2]],
    [null, ['Milk, whole', 'Milk, skim'], [1]],
  ];
  for (const [name, foods, left] of meals) {
    const items = foods.map((f) => line(f, '1 serving (100g)', 100));
    const meal = name ?? joinShortNames(foods);
    const sum = mealSum(items)!;
    const slot = planSlot(items, { name: meal });
    const e = eatenOf({ name: meal, kcal: sum.calories_kcal, protein: sum.protein_g, carbs: sum.carbs_g, fat: sum.fats_g }, foodsOf(items), items.map((_, i) => !left.includes(i)));
    const pending = { id: 'pfl_1', kind: 'manual', createdAt: Date.now(), attempts: 0, food: { name: e.name, calories: e.kcal, protein_g: e.protein, carbs_g: e.carbs, fat_g: e.fat },
      log: { date: '2026-12-25', meal_type: 'lunch', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', plan_slot_id: 's-l' } };
    const day = withQueuedFoods([], { calories: 0, protein: 0, carbs: 0, fat: 0 }, [pending] as never, '2026-12-25', 'u');
    const x = buildPlanDay([{ id: 'p1', name: 'Day', slots: [slot] }] as never, day.foodLogs).slots[0];
    console.log('LO-NAME', JSON.stringify([meal, e.name, e.kcal, x.status, x.logs.length]));
    expect(x.status).toMatch(/^Logged with a change: /);
  }
});
