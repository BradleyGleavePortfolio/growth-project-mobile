/**
 * LO lens round 2, on the page's own bench: FOOD-PAGES-WEEK-ONE-M: adding a food takes fewer taps. The real Food day, add sheet, portion step and seven day read
 * of Recent; only the server and the phone's signal are made up. The sheet opens on the foods, "Add another food"
 * starts afresh, and a typed amount opens the food at that amount. "2 slices" is today's answer of the server
 * (parsed_quantity 2, parsed_unit "slice"); typed_servings is the field FOOD-COUNT-BE will send, so its answers are
 * written by hand here.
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
jest.setTimeout(60000);
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });


const LOG = (text: string) => process.stdout.write(`LO2 ${text}\n`);
const yogurt = (id: string, calories: number, extra = {}): Raw => raw(id, 'Plain yogurt', calories, '1 cup (227g)', 227, { brand_or_restaurant: 'Fage', ...extra });
const rows = () => screen.queryAllByLabelText(/^Plain yogurt, .* kcal$/).map((r) => r.props.accessibilityLabel.replace('Plain yogurt, Fage, ', ''));
async function add(which: number, grams: string) {
  await fireEvent.press(screen.queryAllByLabelText(/^Plain yogurt, .* kcal$/)[which]);
  await fireEvent.press(screen.getAllByLabelText(/^Portion unit /).find((t) => t.props.accessibilityLabel === 'Portion unit g')!);
  await fireEvent.changeText(screen.getByLabelText('Food quantity'), grams);
  await fireEvent.press(screen.getByTestId('quantity-add-another'));
  await wait(100);
}

it.each([['the stored copy has the numbers of the list', 59], ['the stored copy has other numbers than the list', 63]])('a client with two yogurts of one name: %s', async (_, storedCalories) => {
  const list = yogurt('off_1', 59); const stored = yogurt('uuid-1', storedCalories, { tags: ['off:1'] }); const other = yogurt('uuid-2', 97, { tags: ['off:2'] });
  yesterday = [eaten(other, 200, 'g', 2)];
  await day();
  await open('food-day-first-dinner');
  await screen.findByLabelText(/^Plain yogurt, /);
  LOG(`recent at first: ${JSON.stringify(rows())}`);
  answered([list, other]);
  await fireEvent.changeText(box(), 'plain yogurt');
  const typed = rows();
  await wait(700);
  const found = rows();
  LOG(`typed ${JSON.stringify(typed)} answered ${JSON.stringify(found)}`);
  expect(typed).toEqual(['200 g, 20 g protein, 194 kcal']);
  expect(found).toEqual(['200 g, 20 g protein, 194 kcal', '100 g, 10 g protein, 59 kcal']);
  await add(1, '150');
  LOG(`recent after the second was logged: ${JSON.stringify(rows())}`);
  expect(rows()).toEqual(['150 g, 15 g protein, 89 kcal', '200 g, 20 g protein, 194 kcal']);
  answered([stored, other]);
  await fireEvent.changeText(box(), 'plain yogurt');
  await wait(700);
  LOG(`stored at ${storedCalories}, same sheet: ${JSON.stringify(rows())}`);
  if (storedCalories === 59) expect(rows()).toEqual(['150 g, 15 g protein, 89 kcal', '200 g, 20 g protein, 194 kcal']);
  await fireEvent.press(screen.getByLabelText('Plain yogurt, Fage, 200 g, 20 g protein, 194 kcal'));
  expect([amount(), unit()]).toEqual(['200', 'g']);
});

it('the sheet opened again reads the week: each yogurt once, on Recent and in the search', async () => {
  const [one, two] = [yogurt('uuid-1', 63), yogurt('uuid-2', 97)];
  yesterday = [eaten(one, 150, 'g', 1.5), eaten(two, 200, 'g', 2), eaten(one, 120, 'g', 1.2)];
  await day();
  await open('food-day-first-dinner');
  await screen.findAllByLabelText(/^Plain yogurt, /);
  const recent = rows();
  answered([two, one, yogurt('off_3', 63), yogurt('off_4', 120)]);
  await fireEvent.changeText(box(), 'plain yogurt');
  await wait(700);
  LOG(`week read: ${JSON.stringify(recent)} search ${JSON.stringify(rows())}`);
  expect(recent).toEqual(['120 g, 12 g protein, 76 kcal', '200 g, 20 g protein, 194 kcal']);
  expect(rows()).toEqual([...recent, '100 g, 10 g protein, 120 kcal']);
});
