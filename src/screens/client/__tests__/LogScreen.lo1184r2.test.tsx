/**
 * LO-1184 round 2, attack cases of the LO seat on the page: what is saved for typed slices, foods logged one after the other,
 * two foods of one name, the keyboard while the first food still waits on the phone, and the number of requests. Red at
 * 7a1f4ff2, both notes and no B: "two foods of one name" (N1) and "the first food still waits on the phone" (N2).
 */
import React from 'react';
import { Alert, DeviceEventEmitter, StyleSheet, TextInput } from 'react-native';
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
  selectedDate: '2026-11-05', foodLogs: [], hasLoadedDay: true, dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0,
  isLoading: false, loadError: null, setSelectedDate: jest.fn(), loadDayData: jest.fn(async () => undefined),
  refreshShownDay: jest.fn(async () => undefined), logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
let mockWaiting = 0;
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => mockWaiting }));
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
const raw = (id: string, name: string, calories: number, words: string | undefined, grams: number, extra = {}): Raw => ({
  id, name, calories, protein_g: 10, carbs_g: 5, fat_g: 5, serving_description: words, serving_size_grams: grams,
  nutrient_basis: 'PER_100G', supports_volume_units: false, ...extra,
});
const oats = raw('oats', 'Rolled oats', 379, '1 bowl', 40);
const egg = raw('egg', 'Eggs, whole', 143, '1 large (50g)', 50);
const bacon = raw('bacon', 'Bacon', 468, '2 slices (16g)', 16);
/** The server's built-in food, word for word. */
const cheddar = raw('cheddar', 'Cheddar cheese', 403, '1 oz slice (28g)', 28);
/** One food of yesterday's breakfast. One day alone is no usual meal, so today draws the first day. */
const eaten = (food: Raw, quantity: number, unit: string, multiplier: number) => ({
  id: `entry-${food.id}`, food_item_id: food.id, meal_type: 'breakfast', quantity_multiplier: multiplier,
  original_quantity: quantity, original_unit: unit, food_item: food,
});

let yesterday: unknown[];
/** What a read of one day does before it answers: nothing, a wait, or a fault. */
let read: (date: string) => Promise<void>;
const answered = (results: Raw[], extra: Record<string, unknown> = {}) => jest.mocked(foodApi.search).mockResolvedValue(
  { data: { results, suggestions: [], did_you_mean: false, query: '', ...extra } } as never);

const PLACEHOLDER = 'Search foods...';
const NOTHING = 'No foods logged in the last 7 days';
const box = () => screen.getByPlaceholderText(PLACEHOLDER);
const { focus } = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype;
/** How often the search box took the keyboard without a tap on it. */
const keyboard = () => focus.mock.instances.filter((field) => (field as { props: { placeholder?: string } }).props.placeholder === PLACEHOLDER).length
  + (screen.queryByPlaceholderText(PLACEHOLDER)?.props.autoFocus ? 1 : 0);
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const amount = () => screen.getByLabelText('Food quantity').props.value;
const unit = () => screen.getAllByLabelText(/^Portion unit /).find((tab) => tab.props.accessibilityState.selected)?.props.accessibilityLabel.slice(13);

async function day() {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>,
  );
  await screen.findByTestId('food-day-first-breakfast');
}
/** Opens the sheet from the first day; the phone says so once it stands. */
async function open(from = 'food-day-first-breakfast') {
  await fireEvent.press(screen.getByTestId(from));
  await fireEvent(screen.getByTestId('food-search-sheet'), 'show');
}
async function search(words: string, name: string) {
  await fireEvent.changeText(box(), words);
  await wait(700);
  await fireEvent.press(await screen.findByLabelText(new RegExp(`^${name}, `)));
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00') });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockOnline = true;
  mockWaiting = 0;
  yesterday = [eaten(oats, 60, 'g', 0.6)];
  read = async () => undefined;
  jest.mocked(logApi.getDaily).mockImplementation(async (date) => {
    await read(date);
    return { data: { entries: date === '2026-11-04' ? yesterday : [] } } as never;
  });
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'new' } } as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });


const recentRows = () => screen.queryAllByLabelText(/ kcal$/).map((row) => String(row.props.accessibilityLabel).replace(/, \d+ g protein.*$/, ''));
let today: unknown[];
beforeEach(() => {
  today = [];
  jest.mocked(logApi.getDaily).mockImplementation(async (date) => {
    await read(date);
    return { data: { entries: date === '2026-11-05' ? today : date === '2026-11-04' ? yesterday : [] } } as never;
  });
});

it.each<[string, Raw, number, string, number, number]>([
  ['2 slices cheddar cheese', cheddar, 2, 'slice', 2, 0.56],
  ['4 slices bacon', bacon, 4, 'slice', 2, 0.32],
  ['1 slice bacon', bacon, 1, 'slice', 0.5, 0.08],
  ['2 oz oats', oats, 2, 'oz', 2, 0.567],
])('%s: what is saved for it (%#)', async (words, found, q, u, servings, multiplier) => {
  yesterday = [];
  answered([found], { parsed_quantity: q, parsed_unit: u });
  await day();
  await open();
  await screen.findByText(NOTHING);
  await search(words, found.name);
  expect(amount()).toBe(String(servings));
  await fireEvent.press(screen.getByTestId('quantity-log-food'));
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
  const sent = jest.mocked(logApi.logFood).mock.calls[0][0] as unknown as Record<string, number>;
  expect([sent.original_quantity, Math.round(sent.quantity_multiplier * 1000) / 1000]).toEqual([servings, multiplier]);
});

it.each([true, false])('a meal of three foods from Recent, one after the other, signal %s: the last one first, no request more, no keyboard', async (signal) => {
  yesterday = [eaten(oats, 60, 'g', 0.6), eaten(egg, 1, 'serving', 0.5), eaten(bacon, 1, 'serving', 0.16)];
  await day();
  await open('food-day-first-dinner');
  await screen.findByLabelText(/^Bacon, /);
  const asked = jest.mocked(logApi.getDaily).mock.calls.length;
  mockOnline = signal; // read as the portion page opens
  for (const [n, food] of [oats, egg, bacon].entries()) {
    await fireEvent.press(await screen.findByLabelText(new RegExp(`^${food.name}, `)));
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await waitFor(() => expect(signal ? logApi.logFood : enqueue).toHaveBeenCalledTimes(n + 1));
    await wait(100);
  }
  expect(recentRows()).toEqual(['Bacon, 1 serving', 'Eggs, whole, 1 serving', 'Rolled oats, 60 g']);
  expect(jest.mocked(logApi.getDaily).mock.calls.length).toBe(asked);
  expect(keyboard()).toBe(0);
});

it('two foods of one name (two Quick adds called "Lunch"): the other one stays in Recent after one is logged again', async () => {
  const lunch = (id: string, kcal: number) => raw(id, 'Lunch', kcal, '1 serving', 100);
  yesterday = [eaten(lunch('monday', 500), 1, 'serving', 1), eaten(lunch('tuesday', 700), 1, 'serving', 1)];
  await day();
  await open('food-day-first-dinner');
  await screen.findAllByLabelText(/^Lunch, /);
  expect(screen.getAllByLabelText(/^Lunch, /)).toHaveLength(2);
  await fireEvent.press(screen.getByLabelText(/^Lunch, .* 700 kcal$/));
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
  await wait(100);
  expect(screen.getAllByLabelText(/^Lunch, /)).toHaveLength(2);
});

it('the first food still waits on the phone, the signal is back: the sheet shows it and brings no keyboard over it', async () => {
  yesterday = [];
  answered([egg]);
  await day();
  await open('food-day-first-search');
  await screen.findByText(NOTHING);
  await fireEvent.changeText(box(), 'eggs');
  await wait(700);
  mockOnline = false;
  mockWaiting = 1;
  await fireEvent.press(await screen.findByLabelText(/^Eggs, whole, /));
  await fireEvent.press(screen.getByTestId('quantity-log-food'));
  await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
  await wait(100);
  mockOnline = true;
  focus.mockClear();
  await open('food-day-add');
  await wait(1000);
  expect(recentRows()).toEqual(['Eggs, whole, 1 serving']);
  expect(keyboard()).toBe(0);
});

it('after "Add another food" the same food is found again by its name and opens at the portion just logged', async () => {
  yesterday = [];
  answered([{ ...egg, typed_servings: 2 }]);
  await day();
  await open();
  await screen.findByText(NOTHING);
  await search('2 eggs', 'Eggs, whole');
  await fireEvent.changeText(screen.getByLabelText('Food quantity'), '3');
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await wait(100);
  answered([egg]);
  await search('egg', 'Eggs, whole');
  expect([amount(), unit()]).toEqual(['3', 'serving']);
  await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
  answered([{ ...egg, typed_servings: 2 }]);
  await fireEvent.changeText(box(), '');
  await search('2 eggs', 'Eggs, whole');
  expect([amount(), unit()]).toEqual(['2', 'serving']);
});

it('the manual form still says "Added ..." over it after a food was added', async () => {
  answered([egg]);
  await day();
  await open();
  await search('eggs', 'Eggs, whole');
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await screen.findByText('Added Eggs, whole.');
  await fireEvent.press(screen.getByLabelText('Quick add, enter a food manually'));
  expect(screen.getAllByText('Added Eggs, whole.')).toHaveLength(1);
});
