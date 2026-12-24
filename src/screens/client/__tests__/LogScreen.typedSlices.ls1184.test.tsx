/**
 * The review of growth-project-mobile#1184 (LS lens, round 1): an amount typed in slices or pieces must open the food at
 * that amount, with the serving words the server really sends. "1 oz slice (28g)" is the built-in Cheddar cheese; "1 FRIED
 * SLICE", "1 PAN FRIED SLICE" and "2 PAN FRIED SLICES" are the labels of bacon in the server's own kept USDA answers. The
 * number in front of the words counts slices there, so "2 slices" of the first is 2 servings.
 */
import React from 'react';
import { Alert, TextInput } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';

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
const bacon = raw('bacon', 'Bacon', 468, '2 slices (16g)', 16);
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

describe('an amount typed in slices, against the serving words the server sends', () => {
  const slice = (n: number) => ({ parsed_quantity: n, parsed_unit: 'slice' });
  it.each<[string, Raw, number, string, number]>([
    ['2 slices cheddar cheese', raw('cheddar', 'Cheddar cheese', 403, '1 oz slice (28g)', 28), 2, '2', 226],
    ['2 slices bacon', raw('usda_1', 'BACON', 500, '1 FRIED SLICE', 17), 2, '2', 170],
    ['2 slices bacon', raw('usda_2', 'BACON', 500, '1 PAN FRIED SLICE', 13), 2, '2', 130],
    ['4 slices bacon', raw('usda_3', 'BACON', 500, '2 PAN FRIED SLICES', 15), 4, '2', 150],
  ])('%s, case %#: the amount, its calories and what is logged', async (words, found, typed, servings, kcal) => {
    answered([found], slice(typed));
    await day();
    await open();
    await search(words, found.name);
    expect([amount(), unit(), screen.getByTestId('portion-summary').props.children.split(',')[0]]).toEqual([servings, 'serving', `${kcal}\u00A0kcal`]);
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
    expect(jest.mocked(logApi.logFood).mock.calls[0][0]).toEqual(expect.objectContaining({ original_quantity: Number(servings), original_unit: 'serving' }));
  });
});
