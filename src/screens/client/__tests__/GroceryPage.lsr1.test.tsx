/**
 * LS lens, round 1 on growth-project-mobile#1363. A plan's food goes to the list as PlanMealScreen sends it, with its slot, and is
 * drawn on the real page. groceryAmounts.test.tsx leaves the slot out, so its rows are read as typed ones.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GroceryListScreen from '../GroceryListScreen';
import { readRow, sumWords } from '../grocery/amounts';
import type { ListItem } from '../grocery/lines';
import { groceryItems, ingredientRows } from '../mealplan/planMeal';
import { groceryOf, type PageRecipe } from '../recipePage';
import { listsApi, recipesApi } from '../../../services/api';
import { mapFoodItem } from '../../../utils/log/mapFoodItem';
import { mealLine } from '../../../utils/log/mealFoods';

jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() },
  listsApi: { getList: jest.fn(), addItem: jest.fn(), bulkAdd: jest.fn(), updateItem: jest.fn(), deleteItem: jest.fn(), clearChecked: jest.fn() }, recipesApi: { getById: jest.fn() }, foodApi: {}, logApi: {}, prepGuideApi: {} }));

let n = 0;
let server: ListItem[] = [];
const row = (name: string, more: Partial<ListItem> = {}): ListItem => ({ id: `r${(n += 1)}`, name, quantity: 1, unit: null, is_checked: false, added_at: '2026-12-28T10:00:00Z', ...more });
const page = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><GroceryListScreen /></QueryClientProvider>);
/** One serving of a food as the food search gives it: its words and its grams. */
const serving = (name: string, words: string, grams: number) => mealLine(mapFoodItem({ id: name + words, name, calories: 100, protein_g: 5, carbs_g: 5, fat_g: 5,
  serving_description: words, serving_size_grams: grams, nutrient_basis: 'PER_100G' }), 1, 'serving');

beforeEach(() => {
  server = [];
  jest.mocked(listsApi.getList).mockImplementation(async (type) => ({ data: type === 'grocery' ? server.map((r) => ({ ...r })) : [] }) as never);
  jest.mocked(recipesApi.getById).mockResolvedValue({ data: { title: 'Omelette' } } as never);
  jest.mocked(listsApi.updateItem).mockImplementation(async (id, d) => { server = server.map((r) => (r.id === id ? { ...r, ...d } : r)); return {} as never; });
  jest.mocked(listsApi.deleteItem).mockImplementation(async (id) => { server = server.filter((r) => r.id !== id); return {} as never; });
  jest.mocked(listsApi.bulkAdd).mockImplementation(async (_t, items) => { server = [...items.map((i) => row(i.name, i as Partial<ListItem>)), ...server]; return {} as never; });
  // lists.service.ts addItem: an open row of the same name and unit is counted up, whoever put it there.
  jest.mocked(listsApi.addItem).mockImplementation(async (_t, item) => {
    const same = server.find((r) => !r.is_checked && r.name.toLowerCase() === item.name.toLowerCase() && (r.unit || null) === (item.unit || null));
    server = same ? server.map((r) => (r === same ? { ...r, quantity: r.quantity + (item.quantity ?? 1) } : r)) : [row(item.name, item as Partial<ListItem>), ...server];
    return {} as never;
  });
});

describe('B1: a plan\'s pack or piece keeps its size', () => {
  it.each([
    ['Sparkling water', '1 can (330 ml)', 330], ['Greek yogurt', '1 container (150 g)', 150], ['Tuna', '1 pouch (74 g)', 74], ['Bread, whole wheat', '1 slice (28g)', 28],
    ['Whey protein powder', '1 scoop (30g)', 30],
  ])('%s, %s: the list says what the meal\'s own page says', async (name, words, grams) => {
    const items = [serving(name, words, grams)];
    expect(ingredientRows(null, items)[0].amount).toBe(words);
    server = groceryItems(null, items, 'slot-1').map((i) => row(i.name, i as Partial<ListItem>));
    const view = await page();
    await view.findByText(name);
    expect(view.queryByText(words)).not.toBeNull();
  });

  it('two sizes of a can are never added to "2 cans"', async () => {
    const items = [serving('Sparkling water', '1 can (330 ml)', 330), serving('Sparkling water', '1 can (500 ml)', 500)];
    server = groceryItems(null, items, 'slot-1').map((i) => row(i.name, i as Partial<ListItem>));
    const view = await page();
    await view.findByText('Sparkling water');
    expect(view.queryByText('2 cans')).toBeNull();
  });
});

it('C1: a food typed while the Undo of "Take off" stands is on the list, and stays there', async () => {
  server = [row('eggs', { quantity: 4, source_recipe_id: 'omelette' })];
  jest.useFakeTimers();
  try {
    const pass = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
    const view = await page(); await pass(50); await pass(50);
    await fireEvent.press(view.getByLabelText('Take off Omelette')); await pass(3000);
    await fireEvent.changeText(view.getByPlaceholderText('Add item…'), 'Eggs');
    await fireEvent.press(view.getByLabelText('Add item')); await pass(100);
    const during = view.queryAllByRole('checkbox').length;
    await pass(6000); await pass(100);
    expect({ during, server: server.map((r) => r.name) }).toEqual({ during: 1, server: ['Eggs'] });
    await view.unmount();
  } finally { jest.useRealTimers(); }
});

it('C2: a tick taken back does not bring back what was bought before', async () => {
  server = [row('onion', { id: 'last-week', quantity: 1, unit: 'cup', is_checked: true, source_recipe_id: 'a' }), row('onion', { id: 'today', quantity: 2, unit: 'cup', source_recipe_id: 'b' })];
  const view = await page();
  await fireEvent.press(await view.findByLabelText('Check Onion'));
  await view.findByText('All items checked.');
  await fireEvent.press(view.getByLabelText('Uncheck Onion'));
  await waitFor(() => expect(server.find((r) => r.id === 'today')?.is_checked).toBe(false));
  expect(server.find((r) => r.id === 'last-week')?.is_checked).toBe(true);
});

it.each([['1 8 inch whole wheat tortilla', '8 inch whole wheat tortilla'], ['1 90 calorie wrap', '90 calorie wrap']])('C3: %s, sent by the recipe\'s page with the server\'s parts, is one', (line, name) => {
  const recipe = { id: 'r', ingredients: [line], ingredient_lines: [{ name, amount: '1', note: null, size: null, grams: null, quantity: 1, unit: '' }] } as unknown as PageRecipe;
  const food = readRow({ quantity: 1, ...groceryOf(recipe)[0] });
  expect([food.name, [null, '1'].includes(sumWords([food]))]).toEqual([name, true]);
});
