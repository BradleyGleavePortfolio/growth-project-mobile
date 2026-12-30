/** MEAL-FOODS-EAT-M: the grocery list says the amount of a meal's food once. Taken over from the LO lens's test of #1241, with its ten foods. */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GroceryListScreen from '../GroceryListScreen';
import { groceryItems, ingredientRows } from '../mealplan/planMeal';
import { listsApi } from '../../../services/api';
import { mapFoodItem } from '../../../utils/log/mapFoodItem';
import { mealLine } from '../../../utils/log/mealFoods';

jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, listsApi: { getList: jest.fn() }, foodApi: {}, logApi: {}, prepGuideApi: {} }));

/** A food of the server's list per 100 g with the words and the weight of its portion, and two amounts a coach gives. */
const TEN: [string, string, number, [number, string], [number, string]][] = [
  ['Chicken breast, cooked, roasted', '4 oz cooked (113g)', 113, [150, 'g'], [6, 'oz']], ['Rice, white, long-grain, cooked', '1 cup cooked (158g)', 158, [1, 'cup'], [200, 'g']],
  ['Egg, whole, raw', '1 large (50g)', 50, [2, 'serving'], [3, 'serving']], ['Oats, rolled, dry', '1/2 cup dry (40g)', 40, [1, 'serving'], [60, 'g']],
  ['Whey protein powder', '1 scoop (30g)', 30, [1, 'serving'], [1.5, 'serving']], ['Olive oil, extra virgin', '1 tbsp (14g)', 14, [1, 'tbsp'], [2, 'tsp']],
  ['Banana, raw', '1 medium (118g)', 118, [1, 'serving'], [100, 'g']], ['Greek yogurt, plain, nonfat', '3/4 cup (170 g)', 170, [1, 'serving'], [2, 'serving']],
  ['Bread, whole wheat', '1 slice (28g)', 28, [2, 'serving'], [1, 'serving']], ['Broccoli, raw', '1 cup chopped (91g)', 91, [1, 'cup'], [150, 'g']],
];
/** The words beside each row's name on the real page; the server keeps `quantity ?? 1` and `unit ?? null` (lists.service.ts bulkAddItems). */
async function words(items: { quantity?: number; unit?: string; source_plan_slot_id?: string }[]) {
  jest.mocked(listsApi.getList).mockImplementation(async (type) => ({ data: type !== 'grocery' ? [] : items.map((i, n) => (
    { id: `r${n}`, name: `Row ${n}`, quantity: i.quantity ?? 1, unit: i.unit ?? null, source_plan_slot_id: i.source_plan_slot_id ?? null, is_checked: false, added_at: '2026-12-01' })) }) as never);
  const page = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GroceryListScreen /></QueryClientProvider>);
  await screen.findByText('Row 0');
  const out = items.map((_, n) => (screen.getByText(`Row ${n}`).parent!.children as { children: unknown[] }[])[1]?.children.join('') ?? '');
  await page.unmount();
  return out;
}

it('says each amount once: ten foods, two amounts each, as the meal\'s own page says them', async () => {
  const lines = TEN.flatMap(([name, serving, grams, ...amounts]) => amounts.map(([quantity, unit]) => mealLine(mapFoodItem({ id: name, name, calories: 100, protein_g: 5, carbs_g: 5, fat_g: 5,
    serving_description: serving, serving_size_grams: grams, nutrient_basis: 'PER_100G' }), quantity, unit)));
  expect(lines).toHaveLength(20);
  // Five at a time: a longer list is drawn as it scrolls.
  // With the meal's slot, as PlanMealScreen sends them, and without it, as version 1.0.0 did.
  for (const slot of ['slot-1', undefined]) for (const at of [0, 5, 10, 15]) expect(await words(groceryItems(null, lines.slice(at, at + 5), slot))).toEqual(ingredientRows(null, lines.slice(at, at + 5)).map((r) => r.amount));
});

// GROCERY-PAGE-M, point 1: "unit" is no word for a shop; the number stands alone.
it('any other row reads as before, and "unit" is never said', async () => {
  expect(await words([{ quantity: 2, unit: 'litres' }, { quantity: 1, unit: 'can' }, { quantity: 2, unit: '6 oz' }, { quantity: 3 }, {}])).toEqual(['2 litres', '1 can', '2 6 oz', '3', '']);
});

it("an amount in words that begins with a fraction sign or with About is said once, without the list's own 1", async () => {
  const said = ['\u00BD cup (43 g)', '\u2153 cup', 'About 12 chips'];
  expect(await words(said.map((unit) => ({ unit })))).toEqual(said);
  expect(await words([{ quantity: 2, unit: '\u00BD cup' }, { unit: 'cup' }])).toEqual(['2 \u00BD cup', '1 cup']);
});
