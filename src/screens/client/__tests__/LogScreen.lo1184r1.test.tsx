/**
 * LO round 1 of growth-project-mobile#1184. B1: "2 slices cheddar cheese" opens the built-in Cheddar cheese (its serving is
 * "1 oz slice (28g)") at one slice, half of what was typed; main opens it at two. B2: a new client who taps "Add another
 * food" after the very first food reads "No foods logged in the last 7 days" under "Added ...". The harness is
 * LogScreen.foodPagesWeekOne.test.tsx.
 */
import React from 'react';
import { Alert } from 'react-native';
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
const raw = (id: string, name: string, calories: number, words: string | undefined, grams: number, extra = {}): Raw => ({
  id, name, calories, protein_g: 10, carbs_g: 5, fat_g: 5, serving_description: words, serving_size_grams: grams,
  nutrient_basis: 'PER_100G', supports_volume_units: false, ...extra,
});
const oats = raw('oats', 'Rolled oats', 379, '1 bowl', 40);
const egg = raw('egg', 'Eggs, whole', 143, '1 large (50g)', 50);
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


/** The server's built-in food, word for word (growth-project-backend prisma/data/seed-foods.json). */
const cheddar = raw('cheddar', 'Cheddar cheese', 403, '1 oz slice (28g)', 28);
const bread = raw('bread', 'Bread, white', 265, '1 slice (28g)', 28);

describe('B1: a typed count of slices', () => {
  it.each([['2 slices bread', bread, 148], ['2 slices cheddar cheese', cheddar, 226]] as const)('%s opens at two of them', async (words, found, kcal) => {
    answered([found], { parsed_quantity: 2, parsed_unit: 'slice' });
    await day();
    await open();
    await search(words, found.name);
    expect([amount(), unit()]).toEqual(['2', 'serving']);
    expect(screen.getByTestId('portion-summary')).toHaveTextContent(new RegExp(`^${kcal} kcal, `));
  });
});

describe('B2: the first meal of a new client', () => {
  it.each(['online', 'offline'])('"Add another food" after the first food, %s: the sheet does not say that nothing was logged', async (how) => {
    yesterday = [];
    const today: unknown[] = [];
    jest.mocked(logApi.getDaily).mockImplementation(async (date) => {
      if (!mockOnline) throw new Error('Network Error');
      return { data: { entries: date === '2026-11-05' ? today : [] } } as never;
    });
    jest.mocked(logApi.logFood).mockImplementation(async () => { today.push(eaten(egg, 1, 'serving', 0.5)); return { data: { id: 'new' } } as never; });
    answered([egg]);
    await day();
    await open('food-day-first-search');
    await fireEvent.changeText(box(), 'egg');
    await wait(700);
    mockOnline = how === 'online';
    await fireEvent.press(await screen.findByLabelText(/^Eggs, whole, /));
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await waitFor(() => expect(how === 'offline' ? enqueue : logApi.logFood).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(box().props.value).toBe(''));
    await wait(2000);
    if (how === 'online') expect(screen.getByText('Added Eggs, whole.')).toBeTruthy();
    expect(screen.queryByText(NOTHING)).toBeNull();
  });
});
