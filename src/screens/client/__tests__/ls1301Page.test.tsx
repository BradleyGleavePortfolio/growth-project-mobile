/** RECIPE-PAGE-M: a recipe's own page. It is logged with one tap, its ingredients go to the grocery list, its allergens are said truly. */
import React from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RecipeDetailScreen from '../RecipeDetailScreen';

const mockOn: Record<string, (() => void)[]> = { blur: [], focus: [] };
const mockNav = { goBack: jest.fn(), navigate: jest.fn(), isFocused: () => true, addListener: (event: string, run: () => void) => { mockOn[event].push(run); return () => { mockOn[event] = mockOn[event].filter((own) => own !== run); }; } };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: { recipeId: 'r1' } }), useFocusEffect: () => undefined, useIsFocused: () => true }));
const mockApi = { recipe: jest.fn(), bulk: jest.fn(), create: jest.fn(), log: jest.fn() };
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, recipesApi: { getById: () => mockApi.recipe(), save: jest.fn(), unsave: jest.fn() }, listsApi: { bulkAdd: (...a: unknown[]) => mockApi.bulk(...a) },
  foodApi: { create: (...a: unknown[]) => mockApi.create(...a) }, logApi: { logFood: (...a: unknown[]) => mockApi.log(...a), deleteEntry: async () => ({ data: {} }) } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.useFakeTimers({ now: new Date(2026, 11, 4, 17, 42), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] }); // only Date is faked
afterAll(() => jest.useRealTimers());

const SOURCE = 'One-Pot Meals, November 2022, US Department of Veterans Affairs';
const LINES = [
  { name: 'olive oil', amount: '2 tbsp', note: null, size: null, grams: 27, quantity: 2, unit: 'tbsp' }, { name: 'onion', amount: '1/2 cup', note: 'diced', size: null, grams: 80, quantity: 0.5, unit: 'cup' },
  { name: 'black beans', amount: '1 can', note: '15 oz, drained', size: '15 oz', grams: 250, quantity: 1, unit: 'can' }, { name: 'water', amount: '1/2 cup', note: null, size: null, grams: 120, quantity: 0.5, unit: 'cup' },
];
/** As an older server sends a recipe a coach wrote. */
const coachs = { id: 'r1', title: 'Skillet', description: 'One pan.', prep_time_min: 20, cook_time_min: 25, servings: 4, calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4, tags: ['dinner', 'high-protein'], isSaved: false,
  ingredients: ['2 tbsp olive oil (27 g)', '1/2 cup onion (80 g), diced', '1 can black beans (250 g), 15 oz, drained', '1/2 cup water (120 g)'], instructions: ['Heat the oil.'], allergens: ['dairy'], allergens_declared: true, created_by_id: 'sam' };
const apps = { ...coachs, library_key: 'tgp/skillet', created_by_id: null, fiber: 10, source_name: SOURCE, allergens: ['dairy', 'gluten'], allergens_may_contain: ['gluten'], ingredient_lines: LINES };

let client: QueryClient;
async function open(recipe: object | null = apps) {
  if (recipe) mockApi.recipe.mockResolvedValue({ data: recipe });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>);
  if (recipe) await screen.findByRole('header', { name: 'Skillet' });
}
const clock = (hour: number, minute = 0, day = 4) => jest.setSystemTime(new Date(2026, 11, day, hour, minute));
const come = async () => act(async () => { [...mockOn.blur, ...mockOn.focus].forEach((run) => run()); });
const mockFront = new Set<(state: 'active') => void>();
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((event: string, run: () => void) => { if (event === 'change') mockFront.add(run); return { remove: () => mockFront.delete(run) }; }) as never);
  clock(17, 42);
  mockApi.create.mockResolvedValue({ data: { id: 'food-1' } });
  mockApi.log.mockResolvedValue({ data: { id: 'entry-1' } });
  mockApi.bulk.mockImplementation(async (_type, items: unknown[]) => ({ data: { added: items.length } }));
});


const refused = (code?: string) => Object.assign(new Error('x'), { response: { status: 404, data: { error: code } } });
const link = () => screen.getByRole('button', { name: 'Add ingredients to grocery list' });
it.skip('P1: the answer to a grocery add is lost after the server stored it: the words are not untrue and a second tap does not add twice', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockApi.bulk.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
  await open();
  await fireEvent.press(link());
  await waitFor(() => expect(alert).toHaveBeenCalled());
  await fireEvent.press(link());
  await screen.findByText('Added to Grocery List');
  expect({ said: alert.mock.calls[0][1], sent: mockApi.bulk.mock.calls.length }).toEqual({ said: 'the add may have arrived', sent: 1 });
});
it.skip('P2: the fiber the server has goes with the entry', async () => {
  await open();
  await fireEvent.press(screen.getByText("Add 1 serving to today's dinner"));
  await screen.findByText("Added to today's dinner.");
  expect(mockApi.create.mock.calls[0][0]).toMatchObject({ fiber_g: 10 });
});
it('P3: the coach changes the numbers while the page is open: back in view the tap logs the new ones', async () => {
  await open();
  mockApi.recipe.mockResolvedValue({ data: { ...apps, calories: 600, protein: 40 } });
  await come();
  await screen.findByText('600 kcal');
  await fireEvent.press(screen.getByText("Add 1 serving to today's dinner"));
  await screen.findByText("Added to today's dinner.");
  expect(mockApi.create.mock.calls[0][0]).toMatchObject({ calories: 600, protein_g: 40 });
});
it('P4: the page stands from before midnight in front: a tap at 12:05 AM goes to the new day', async () => {
  clock(23, 50); await open(); clock(0, 5, 5);
  await fireEvent.press(screen.getByText("Add 1 serving to today's snacks"));
  await screen.findByText("Added to today's snacks.");
  expect(mockApi.log.mock.calls[0][0]).toMatchObject({ date: '2026-12-05', meal_type: 'snack' });
});
it('P5: the recipe is taken out while the log is on its way: the page says so and does not fall over', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockApi.log.mockReturnValueOnce(new Promise((r) => { answer = r; }));
  await open();
  await fireEvent.press(screen.getByText("Add 1 serving to today's dinner"));
  mockApi.recipe.mockRejectedValue(refused());
  await come();
  await screen.findByText('This recipe is no longer available.');
  await act(async () => { answer({ data: { id: 'e' } }); });
  expect(mockApi.log).toHaveBeenCalledTimes(1);
});
it('P6: odd parts from the server do not break the page, and nothing is lost', async () => {
  const odd = [{ name: 5 }, { name: 'onion', quantity: 'x', unit: null, size: null }, null, { name: 'water', quantity: null, unit: '' }];
  await open({ ...apps, ingredient_lines: odd });
  await fireEvent.press(link());
  await screen.findByText('3 ingredients added to your grocery list.');
  expect(mockApi.bulk.mock.calls[0][1].map((i: { name: string }) => i.name)).toEqual([coachs.ingredients[0], 'onion', coachs.ingredients[2]]);
});
it('P7: the list knows the recipe, the server hides it since: until it answers the foot stands on the copy of the list', async () => {
  let refuse: (e: unknown) => void = () => undefined;
  mockApi.recipe.mockReturnValue(new Promise((_, no) => { refuse = no; }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(['recipes'], [coachs]);
  await render(<QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider>);
  expect(screen.queryByTestId('recipe-foot')).toBeTruthy();
  await act(async () => { refuse(refused('RECIPE_HIDDEN_FOR_ALLERGENS')); });
  await screen.findByText('This recipe is hidden because it lists an allergen saved on your profile.');
  expect(screen.queryByTestId('recipe-foot')).toBeNull();
});
it('P8: undeclared allergens are never read as free of them', async () => {
  await open({ ...coachs, allergens: [], allergens_declared: false });
  expect(screen.getByText('Allergens not declared.')).toBeTruthy();
  expect(screen.queryByText(/free of|none of/i)).toBeNull();
});
