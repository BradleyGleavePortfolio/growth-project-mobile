/** LO lens, growth-project-mobile#1241 round 1: ten foods a coach uses, each at two amounts, from the search to what the client reads. */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DailyMealPlan, MealTemplate, MealTemplateItem } from '../../../api/mealTemplatesApi';
import QuantityPickerModal from '../../../components/log/QuantityPickerModal';
import { foodRowFacts } from '../../../components/log/FoodSearchView';
import GroceryListScreen from '../../../screens/client/GroceryListScreen';
import { groceryItems, ingredientRows } from '../../../screens/client/mealplan/planMeal';
import { listsApi } from '../../../services/api';
import { firstPortion } from '../firstPortion';
import { buildPlanDay } from '../foodDay';
import { calcMacros, parseQuantityInput } from '../macros';
import { mapFoodItem, type RawFoodItem } from '../mapFoodItem';
import { foodOfLine, foodsOfMeals, itemsToSend, joinShortNames, mealLine, mealSum, portionWords } from '../mealFoods';
import { matchLoggedFoods, mergeWithLoggedMatches } from '../quickLog';
import { unitOptionsFor, type SearchResult } from '../types';

jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn() },
  listsApi: { getList: jest.fn(), addItem: jest.fn(), bulkAdd: jest.fn(), updateItem: jest.fn(), deleteItem: jest.fn(), clearChecked: jest.fn() },
  foodApi: {}, logApi: {}, prepGuideApi: {},
}));

/** Rows as the server's own seed list and its portion rules send them (seed-foods.json, food-density.ts volumeWeightsFor). */
const seed = (name: string, kcal: number, p: number, c: number, f: number, words: string, grams: number, category: string, cups: [number, number, number] | null, over: RawFoodItem = {}): SearchResult => mapFoodItem({
  id: `id-${name}`, name, brand_or_restaurant: null, category: 'generic', calories: kcal, protein_g: p, carbs_g: c, fat_g: f, serving_description: words, serving_size_grams: grams, nutrient_basis: 'PER_100G',
  tags: [`category:${category}`, 'seed:common-foods'], image_url: null, supports_volume_units: !!cups, ...(cups ? { cup_grams: cups[0], tbsp_grams: cups[1], tsp_grams: cups[2] } : {}), ...over,
});
const TEN: [SearchResult, [string, string][]][] = [
  [seed('Chicken breast, cooked, roasted', 165, 31, 0, 3.6, '4 oz cooked (113g)', 113, 'Poultry Products', null), [['150', 'g'], ['6', 'oz']]],
  [seed('Rice, white, long-grain, cooked', 130, 2.7, 28.2, 0.3, '1 cup cooked (158g)', 158, 'Cereal Grains and Pasta', [158, 9.9, 3.3]), [['1', 'cup'], ['200', 'g']]],
  [seed('Egg, whole, raw', 143, 12.6, 0.7, 9.5, '1 large (50g)', 50, 'Dairy and Egg Products', null), [['2', 'serving'], ['3', 'serving']]],
  [seed('Oats, rolled, dry', 379, 13.2, 67.7, 6.5, '1/2 cup dry (40g)', 40, 'Cereal Grains and Pasta', [80, 5, 1.7]), [['1', 'serving'], ['60', 'g']]],
  [seed('Whey protein powder', 387, 80, 8.5, 3.3, '1 scoop (30g)', 30, 'Dairy and Egg Products', null), [['1', 'serving'], ['1.5', 'serving']]],
  [seed('Olive oil, extra virgin', 884, 0, 0, 100, '1 tbsp (14g)', 14, 'Fats and Oils', [224, 14, 4.7]), [['1', 'tbsp'], ['2', 'tsp']]],
  [seed('Banana, raw', 89, 1.1, 22.8, 0.3, '1 medium (118g)', 118, 'Fruits and Fruit Juices', null), [['1', 'serving'], ['100', 'g']]],
  [seed('Greek yogurt, plain, nonfat', 53, 9.4, 3.5, 0, '3/4 cup (170 g)', 170, 'generic', [226.7, 14.2, 4.7], { id: 'off_0818290013002', brand_or_restaurant: 'Chobani', label_serving: true, tags: [] }), [['1', 'serving'], ['2', 'serving']]],
  [seed('Bread, whole wheat', 247, 13, 41, 3.5, '1 slice (28g)', 28, 'Baked Products', null), [['2', 'serving'], ['1', 'serving']]],
  [seed('Broccoli, raw', 34, 2.8, 6.6, 0.4, '1 cup chopped (91g)', 91, 'Vegetables and Vegetable Products', [91, 5.7, 1.9]), [['1', 'cup'], ['150', 'g']]],
];
const jsonb = (v: unknown): unknown => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, x]) => [k, jsonb(x)])) : v);
/** There and back: JSON over the wire, the keys in the order Postgres jsonb keeps (shorter first). */
const server = <T,>(v: T): T => jsonb(JSON.parse(JSON.stringify(v))) as T;
const nothing = () => undefined;
const template = (items: MealTemplateItem[]): MealTemplate => ({ id: 'm', coach_id: 'c', name: 'Bowl', description: null, calories_kcal: 1, protein_g: 1, carbs_g: 1, fats_g: 1, fiber_g: null, items, created_at: '2026-12-01', archived_at: null });
const say = (s: string) => process.stdout.write(`${s}\n`);

describe('ten foods, two amounts', () => {
  const all = TEN.flatMap(([food, amounts]) => amounts.map(([typed, unit]) => ({ food, typed, unit })));
  it.each(all.map((a) => [a.food.name, a.typed, a.unit, a.food] as const))('%s, %s %s: the page, the line, the client, next year', async (name, typed, unit, food) => {
    expect(unitOptionsFor(food)).toContain(unit);
    const line = server(mealLine(food, parseQuantityInput(typed)!, unit));
    await render(<QuantityPickerModal visible selectedFood={food} quantityInput={typed} selectedUnit={unit} onQuantityChange={nothing} onUnitChange={nothing} onConfirm={nothing} onCancel={nothing} />);
    const page = String(screen.getByTestId('portion-summary').props.children).replace(/\u00A0/g, ' ');
    expect(page).toBe(`${line.kcal} kcal, ${line.protein_g} g protein, ${line.carbs_g} g carbs, ${line.fats_g} g fat.`);
    const plan = { id: 'p', name: 'Day', slots: [{ id: 's', daily_meal_plan_id: 'p', meal_template_id: 'm', slot_label: 'lunch', order: 0, meal_template: template([line]) }] } as unknown as DailyMealPlan;
    const tab = buildPlanDay([plan], []);
    const foodTab = tab.kind === 'plan' ? tab.slots[0].foods[0].portion : '';
    const mealPage = ingredientRows(null, [line])[0].amount;
    const g = groceryItems(null, [line])[0];
    // Opened next year with nothing but the line: the same amount stands there, another one counts as the food's row does.
    const back = foodOfLine(line)!;
    expect(firstPortion(back, null, null)).toEqual({ quantity: Number(typed), unit });
    for (const u of unitOptionsFor(food)) for (const q of [0.5, 1, 3, 175]) expect(calcMacros(back, q, u)).toEqual(calcMacros(food, q, u));
    expect(itemsToSend([line], [mealLine(back, parseQuantityInput(String(line.quantity))!, unit)])).toBeUndefined();
    expect(itemsToSend([line], [mealLine(foodOfLine(server(mealLine(back, 7, unit)))!, Number(typed), unit)])).toBeUndefined();
    say(`ROW | ${name} | ${typed} ${unit} | ${line.portion} | ${page} | meal page: ${mealPage} | Food tab: ${foodTab} | grocery row: ${g.quantity ?? 1} ${g.unit} | own row: ${foodRowFacts(back).line}, ${foodRowFacts(back).kcal}`);
  });

  it('the sum and the name', () => {
    const lines = TEN.map(([food, [[q, u]]]) => mealLine(food, Number(q), u));
    say(`SUM ${JSON.stringify(mealSum(server(lines)))} of ${lines.map((l) => l.kcal).join('+')}`);
    say(`NAME ${joinShortNames(lines.map((l) => l.name))}`);
    say(`NAME3 ${joinShortNames(['Chicken breast, cooked, roasted', 'Greek yogurt, plain, nonfat', 'Brussels sprouts, raw'])}`);
    say(`SIZE of 20 lines ${JSON.stringify([...lines, ...lines]).length} bytes`);
    expect(mealSum(server(lines))).not.toBeNull();
  });
});

describe('the grocery list of a meal made of foods, on the real page', () => {
  it('says each amount once', async () => {
    const lines = [mealLine(TEN[0][0], 150, 'g'), mealLine(TEN[2][0], 2, 'serving'), mealLine(TEN[5][0], 1, 'tbsp'), mealLine(TEN[0][0], 6, 'oz')];
    // As lists.service.ts bulkAddItems stores them: quantity ?? 1, unit ?? null.
    const rows = groceryItems(null, server(lines)).map((i, n) => ({ id: `r${n}`, name: i.name, quantity: i.quantity ?? 1, unit: i.unit ?? null, is_checked: false, added_at: '2026-12-01' }));
    jest.mocked(listsApi.getList).mockImplementation(async (type) => ({ data: type === 'grocery' ? rows : [] }) as never);
    await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GroceryListScreen /></QueryClientProvider></SafeAreaProvider>);
    await screen.findByText('Egg, whole, raw');
    const texts: string[] = [];
    const walk = (n: unknown): void => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { const { type, children } = n as { type: string; children: unknown[] | null }; if (type === 'Text') texts.push((children ?? []).filter((c) => typeof c === 'string').join('')); (children ?? []).forEach(walk); } };
    walk(screen.toJSON());
    say(`GROCERY ${JSON.stringify(texts)}`);
    expect(texts.filter((t) => /^\d+ \d/.test(t))).toEqual([]);
  });
});

describe('edges', () => {
  it('an own copy with old numbers beside the row the catalog has mended', () => {
    const old = mealLine(TEN[1][0], 1, 'cup');
    const own = foodsOfMeals([template([old])]).recent;
    const now = { ...TEN[1][0], calories: 140 };
    const found = mergeWithLoggedMatches(matchLoggedFoods('rice', own, own), [now]);
    say(`STALE rows offered: ${found.map((f) => f.calories).join(', ')}`);
  });
  it('the words of a food somebody typed in, and of a per 100 g food called a serving', () => {
    const mine = mapFoodItem({ id: 'x', name: 'Pancakes', calories: 300, protein_g: 20, carbs_g: 30, fat_g: 9, serving_description: '1 serving', serving_size_grams: 0, nutrient_basis: 'PER_SERVING' });
    const bar = seed('Bar', 400, 30, 40, 12, '1 serving', 60, 'generic', null);
    say(`WORDS own 1: ${portionWords(mine, 1, 'serving')} | own 2: ${portionWords(mine, 2, 'serving')} | per 100 g, 60 g a serving: ${portionWords(bar, 1, 'serving')} | ${portionWords(bar, 2, 'serving')}`);
    say(`UNITS own ${unitOptionsFor(mine).join(',')}`);
  });
  it('a meal with a line nobody counted makes no sum, whichever number is missing, in whichever place', () => {
    const good = mealLine(TEN[0][0], 150, 'g');
    for (const key of ['kcal', 'protein_g', 'carbs_g', 'fats_g'] as const) for (const bad of [undefined, null, NaN, '5', Infinity]) {
      const line = { ...good, [key]: bad } as unknown as MealTemplateItem;
      expect([mealSum([line]), mealSum([good, line]), mealSum([line, good, good])]).toEqual([null, null, null]);
    }
  });
  it('20 foods of 200 letters with quotes and commas: names, sum and what is sent', () => {
    const names = Array.from({ length: 20 }, (_, i) => `${'"Mom\'s" '.repeat(i)}Food ${i}, a "b", c${'x'.repeat(200 - 8 * i)}`);
    const lines = names.map((name) => mealLine({ ...TEN[0][0], name }, 10, 'g'));
    expect(joinShortNames(names).length).toBeLessThanOrEqual(120);
    expect(itemsToSend(server(lines), lines)).toBeUndefined();
    expect(itemsToSend(server(lines), [...lines.slice(1), lines[0]])).toHaveLength(20);
    say(`LONG ${joinShortNames(names)}`);
  });
});
