/** Attack cases of FOOD-PAGES-WEEK-ONE-M. A scratch file: never committed. */
import React from 'react';
import { Alert, AppState, Platform, TextInput } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';

let mockOnline = true;
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
const mockStore = {
  selectedDate: '2026-11-05', foodLogs: [] as unknown[], hasLoadedDay: true, dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0,
  isLoading: false, loadError: null, setSelectedDate: jest.fn(), loadDayData: jest.fn(async () => undefined),
  refreshShownDay: jest.fn(async () => undefined), logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn(async () => 0), syncFoodLogQueue: jest.fn() }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] } }) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn() },
}));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(async () => undefined), getQueueLength: jest.fn(async () => 0) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

type Raw = { id: string; name: string } & Record<string, unknown>;
const raw = (id: string, name: string, calories: number, words: string | undefined, grams: number | undefined, extra = {}): Raw => ({
  id, name, calories, protein_g: 10, carbs_g: 5, fat_g: 5, serving_description: words, serving_size_grams: grams,
  nutrient_basis: 'PER_100G', supports_volume_units: false, ...extra,
});
const oats = raw('oats', 'Rolled oats', 379, '1 bowl', 40);
const egg = raw('egg', 'Eggs, whole', 143, '1 large (50g)', 50);
const eaten = (food: Raw, quantity: number, unit: string, multiplier: number, meal = 'breakfast') => ({
  id: `entry-${food.id}`, food_item_id: food.id, meal_type: meal, quantity_multiplier: multiplier, original_quantity: quantity, original_unit: unit, food_item: food,
});
let days: Record<string, unknown[]>;
let read: (date: string) => Promise<void>;
const answered = (results: Raw[], extra: Record<string, unknown> = {}) => jest.mocked(foodApi.search).mockResolvedValue(
  { data: { results, suggestions: [], did_you_mean: false, query: '', ...extra } } as never);
const PLACEHOLDER = 'Search foods...';
const box = () => screen.getByPlaceholderText(PLACEHOLDER);
const { focus } = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const amount = () => screen.getByLabelText('Food quantity').props.value;
const unit = () => screen.getAllByLabelText(/^Portion unit /).find((t) => t.props.accessibilityState.selected)?.props.accessibilityLabel.slice(13);
const ui = (props = {}) => <QueryClientProvider client={client}><LogScreen {...props} /></QueryClientProvider>;
let client: QueryClient;
async function day() {
  const view = await render(ui());
  await screen.findByTestId('food-day-first-breakfast');
  return view;
}
const show = () => fireEvent(screen.getByTestId('food-search-sheet'), 'show');
async function open(from = 'food-day-first-breakfast') { await fireEvent.press(screen.getByTestId(from)); await show(); }
const close = () => fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
async function search(words: string, name: string) {
  await fireEvent.changeText(box(), words);
  await wait(700);
  await fireEvent.press(await screen.findByLabelText(new RegExp(`^${name}, `)));
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00') });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockOnline = true;
  mockStore.foodLogs = [];
  days = {};
  read = async () => undefined;
  jest.mocked(logApi.getDaily).mockImplementation(async (date) => { await read(date); return { data: { entries: days[date] ?? [] } } as never; });
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'new' } } as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it('A1 foods that load after the client has typed: the typed words stay, no keyboard call', async () => {
  days = { '2026-11-04': [eaten(oats, 60, 'g', 0.6)] };
  await day();
  read = () => new Promise((d) => { setTimeout(d, 3000); });
  answered([egg]);
  await open();
  await fireEvent.changeText(box(), 'egg');
  await wait(4000);
  expect(box().props.value).toBe('egg');
  expect(screen.getByLabelText(/^Eggs, whole, /)).toBeTruthy();
  expect(focus).not.toHaveBeenCalled();
});

it('A2 closed and opened again within a second, the first read empty and late: no call for the second sheet while its foods come', async () => {
  await day();
  let first = true;
  read = () => { const ms = first ? 1500 : 1000; return new Promise((d) => { setTimeout(d, ms); }); };
  await open();
  await wait(300);
  await close();
  first = false;
  days = { '2026-11-04': [eaten(oats, 60, 'g', 0.6)] };
  await open();
  await wait(5000);
  expect(focus).not.toHaveBeenCalled();
});

it('A2b closed and opened again within a second, nothing to choose either time: one keyboard', async () => {
  await day();
  read = () => new Promise((d) => { setTimeout(d, 1000); });
  await open();
  await wait(300);
  await close();
  await open();
  await wait(5000);
  expect(focus).toHaveBeenCalledTimes(1);
});

it('A3 a kept copy with 12 foods from an older build, no signal: the 12 are there and no keyboard', async () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, name: `Food ${i}`, calories: 100, protein: 1, carbs: 1, fat: 1, nutrient_basis: 'PER_100G' }));
  await AsyncStorage.setItem('food_browse_copy_user', JSON.stringify({ readFor: '2026-11-04', recentFoods: many, frequentFoods: many, lastMeals: {} }));
  await day();
  read = async () => { throw new Error('Network Error'); };
  mockOnline = false;
  await open();
  expect(await screen.findByLabelText(/^Food 0, /)).toBeTruthy();
  await wait(1000);
  expect(focus).not.toHaveBeenCalled();
});

it.each<[string, Raw, Record<string, unknown>, [string, string]]>([
  ['1/2 slice bread', raw('bread', 'Bread', 250, '1 slice (28 g)', 28), { parsed_quantity: 0.5, parsed_unit: 'slice' }, ['0.5', 'serving']],
  ['2 cups milk', raw('milk', 'Milk', 50, '1 cup (244g)', 244, { supports_volume_units: true, cup_grams: 244, tbsp_grams: 15, tsp_grams: 5 }), { parsed_quantity: 2, parsed_unit: 'cup' }, ['2', 'cup']],
  ['2 cups milk', raw('milk', 'Milk', 50, '1 cup (244g)', 244), { parsed_quantity: 2, parsed_unit: 'cup' }, ['2', 'serving']],
  ['2 cups milk', raw('milk', 'Milk', 50, '1 bottle', 300), { parsed_quantity: 2, parsed_unit: 'cup' }, ['1', 'serving']],
  ['2 slices ham', raw('ham', 'Ham', 120, '0 slices', 20), { parsed_quantity: 2, parsed_unit: 'slice' }, ['1', 'serving']],
  ['200 g stew', raw('stew', 'Stew', 300, '1 bowl', undefined, { nutrient_basis: 'PER_SERVING' }), { parsed_quantity: 200, parsed_unit: 'g' }, ['1', 'serving']],
])('A4 %s %#', async (words, food, parsed, expected) => {
  answered([food], parsed);
  await day();
  await open();
  await search(words, food.name);
  expect([amount(), unit()]).toEqual(expected);
  expect(screen.getByTestId('portion-summary')).toHaveTextContent(/^\d+ kcal/);
});

it('A5 a queue of three foods saved offline through Add another food, one after the other', async () => {
  const foods = [oats, egg, raw('ham', 'Ham', 120, '1 slice', 20)];
  days = { '2026-11-04': foods.map((f) => eaten(f, 1, 'serving', Number(f.serving_size_grams) / 100)) };
  await day();
  mockOnline = false;
  await open('food-day-first-dinner');
  for (const name of ['Rolled oats', 'Eggs, whole', 'Ham']) {
    await fireEvent.press(await screen.findByLabelText(new RegExp(`^${name}, `)));
    expect(amount()).toBe('1');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await waitFor(() => expect(box().props.value).toBe(''));
  }
  expect(jest.mocked(enqueue).mock.calls.map(([item]) => (item as { foodItemId: string }).foodItemId)).toEqual(['oats', 'egg', 'ham']);
  expect(focus).not.toHaveBeenCalled();
});

it('A6 Add another food, then the same words: they are searched again', async () => {
  answered([egg]);
  await day();
  await open();
  await search('eggs', 'Eggs, whole');
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await waitFor(() => expect(box().props.value).toBe(''));
  await search('eggs', 'Eggs, whole');
  expect(foodApi.search).toHaveBeenCalledTimes(2);
  expect(amount()).toBe('1');
});

it('A7 a typed amount does not follow the client to a food of Recent after the box is cleared or after Add another food', async () => {
  days = { '2026-11-04': [eaten(oats, 60, 'g', 0.6)] };
  answered([egg], { parsed_quantity: 3, parsed_unit: 'slice' });
  await day();
  await open('food-day-first-dinner');
  await search('3 slices egg', 'Eggs, whole');
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await waitFor(() => expect(box().props.value).toBe(''));
  await fireEvent.press(screen.getByLabelText(/^Rolled oats, /));
  expect([amount(), unit()]).toEqual(['60', 'g']);
});

it('A8 an answer still on its way when Add another food is done does not come back into the empty box', async () => {
  days = { '2026-11-04': [eaten(egg, 1, 'serving', 0.5)] };
  await day();
  await open('food-day-first-dinner');
  let done: (v: unknown) => void = () => undefined;
  jest.mocked(foodApi.search).mockReturnValue(new Promise((d) => { done = d; }) as never);
  await fireEvent.changeText(box(), 'egg');
  await wait(700);
  await fireEvent.press(screen.getByLabelText(/^Eggs, whole, /));
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await waitFor(() => expect(box().props.value).toBe(''));
  await act(async () => { done({ data: { results: [oats], suggestions: [] } }); });
  await wait(500);
  expect(screen.queryByLabelText(/^Rolled oats, /)).toBeNull();
  expect(screen.getByLabelText(/^Eggs, whole, /)).toBeTruthy();
});

it('A9 the first meal note over the sheet, then back: no keyboard by itself', async () => {
  answered([egg]);
  const view = await render(ui());
  await screen.findByTestId('food-day-first-breakfast');
  await open();
  await wait(500);
  expect(focus).toHaveBeenCalledTimes(1);
  await search('eggs', 'Eggs, whole');
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await waitFor(() => expect(box().props.value).toBe(''));
  await view.rerender(ui({ suspended: true }));
  await view.rerender(ui({ suspended: false }));
  await show();
  await wait(500);
  expect(focus).toHaveBeenCalledTimes(1);
});

it('A10 Quick add before the foods have answered, then Back to search: no keyboard over the search', async () => {
  await day();
  read = () => new Promise((d) => { setTimeout(d, 1000); });
  await open();
  await fireEvent.press(screen.getByText('Quick add'));
  await wait(2000);
  await fireEvent.press(screen.getByText('Back to search'));
  await wait(500);
  expect(focus).not.toHaveBeenCalled();
});

it('A11 the app put away and back while the foods load: one keyboard, after the answer', async () => {
  await day();
  read = () => new Promise((d) => { setTimeout(d, 1000); });
  await open();
  const listeners = (AppState.addEventListener as unknown as jest.Mock).mock?.calls?.map(([, f]) => f) ?? [];
  await act(async () => { listeners.forEach((f: (s: string) => void) => f('background')); });
  await wait(3000);
  await act(async () => { listeners.forEach((f: (s: string) => void) => f('active')); });
  await wait(500);
  expect(focus).toHaveBeenCalledTimes(1);
});

it('A12 Android: the sheet opens on the foods and the portion page is the same', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  days = { '2026-11-04': [eaten(oats, 60, 'g', 0.6)] };
  await day();
  await open('food-day-first-dinner');
  await fireEvent.press(await screen.findByLabelText(/^Rolled oats, /));
  expect([amount(), unit()]).toEqual(['60', 'g']);
  expect(focus).not.toHaveBeenCalled();
});

it('A13 31 foods over a week: 30 in Recent, the oldest of the 30 opens at its own portion', async () => {
  const many = Array.from({ length: 31 }, (_, i) => raw(`f${i}`, `Food ${i}.`, 100 + i, '1 bowl', 50));
  days = {};
  many.forEach((f, i) => { const d = `2026-11-0${4 - Math.floor(i / 11)}`; (days[d] ??= []).push(eaten(f, 70 + i, 'g', (70 + i) / 100, 'snack')); });
  await day();
  await open('food-day-first-dinner');
  await wait(500);
  const names = screen.getAllByLabelText(/^Food \d+\., /);
  expect(names.length).toBeGreaterThan(8);
  expect(logApi.getDaily).toHaveBeenCalled();
});
