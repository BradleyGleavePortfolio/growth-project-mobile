/**
 * LS seat, round 2 of growth-project-mobile#1184: attack cases on the real Food day, add sheet and seven day read. The
 * made-up server and phone are those of LogScreen.foodPagesWeekOne.test.tsx.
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

/** Recent as it stands, from the top: each food with its portion. */
const rows = () => screen.queryAllByLabelText(/ kcal$/).map((row) => String(row.props.accessibilityLabel).split(', ').slice(0, 2).join(': '));
const close = () => fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
let today: unknown[];
beforeEach(() => {
  today = [];
  jest.mocked(logApi.getDaily).mockImplementation(async (date) => {
    await read(date);
    return { data: { entries: date === '2026-11-05' ? today : date === '2026-11-04' ? yesterday : [] } } as never;
  });
});

// Serving words of real labels (the public USDA brand file the server's brand list is built from).
describe('a length, a weight or a share before one slice is not a count of slices', () => {
  it.each<[string, string, string, number, string, number, number]>([
    ['1 slice pumpkin pie', 'Pumpkin pie', '0.2 OF PIE SLICE', 113, 'slice', 221, 1],
    ['2 slices velveeta', 'Reduced fat pasteurized recipe cheese product', '1/4 inch slice', 28, 'slice', 214, 2],
    ['2 slices velveeta', 'Original pasteurized recipe cheese product', '1/2 inch slice', 28, 'slice', 250, 2],
    ['2 slices french bread', 'Soft French bread', '2.75 INCH SLICE', 57, 'slice', 246, 2],
    ['2 slices baguette', 'Baguette twin pack', '4 INCH SLICE', 56, 'slice', 250, 2],
    ['2 slices cheese pizza', '5 cheese pizza', '4.3 oz slice', 120, 'slice', 242, 2],
  ])('%s, "%s" of %s', async (words, name, serving, grams, unitTyped, calories, wanted) => {
    answered([raw('label', name, calories, serving, grams)], { parsed_quantity: wanted, parsed_unit: unitTyped });
    await day();
    await open();
    await search(words, name);
    expect([amount(), unit()]).toEqual([String(wanted), 'serving']);
  });
});

describe('the food just logged', () => {
  async function log(words: string, name: string, button = 'quantity-add-another') {
    await search(words, name);
    await fireEvent.press(screen.getByTestId(button));
    await wait(100);
  }

  it('back online with that food still waiting on the phone: Recent holds it, so no keyboard comes over it', async () => {
    yesterday = [];
    answered([egg]);
    await day();
    await open('food-day-add');
    await screen.findByText(NOTHING);
    focus.mockClear();
    await fireEvent.changeText(box(), 'eggs');
    await wait(700);
    mockOnline = false; mockWaiting = 1;
    await fireEvent.press(await screen.findByLabelText(/^Eggs, whole, /));
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
    mockOnline = true;
    await open('food-day-add');
    await wait(1000);
    expect(rows()).toHaveLength(1);
    expect(keyboard()).toBe(0);
  });

  it('an older read that fails last does not say that a new client\'s foods could not load', async () => {
    yesterday = [];
    await day();
    let fail = () => undefined as void;
    const gate = new Promise<void>((_, no) => { fail = () => no(new Error('timeout')); });
    gate.catch(() => undefined);
    read = () => gate;
    await open();
    await close();
    read = async () => undefined;
    await open();
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    await act(async () => fail());
    await wait(1000);
    expect(!!screen.queryByText('Recent foods could not load')).toBe(false);
  });

  it('another food of the same name: the one eaten before keeps its row in Recent', async () => {
    yesterday = [eaten(raw('bacon-a', 'Bacon', 468, '2 slices (16g)', 16), 1, 'serving', 0.16)];
    answered([raw('bacon-b', 'Bacon', 541, '1 cup', 100)], { parsed_quantity: 2, parsed_unit: 'slice' });
    await day();
    await open();
    await screen.findByLabelText(/^Bacon, /);
    await log('2 slices bacon', 'Bacon');
    expect(rows()).toHaveLength(2);
  });

  it('typed again after it was logged under the row of the catalog: the food stands once in the results', async () => {
    yesterday = [eaten({ ...egg, id: 'the-servers-own' }, 1, 'serving', 0.5)];
    answered([egg]);
    await day();
    await open();
    await screen.findByLabelText(/^Eggs, whole, /);
    await log('2 large eggs', 'Eggs, whole');
    await fireEvent.changeText(box(), 'eggs');
    await wait(700);
    expect(rows()).toHaveLength(1);
  });

  it('three foods one after the other, two taps on the button: each is saved once per tap page, Recent holds the three once, newest first', async () => {
    await day();
    await open();
    for (const [food, words, name] of [[egg, 'eggs', 'Eggs, whole'], [bacon, 'bacon', 'Bacon'], [cheddar, 'cheddar', 'Cheddar cheese']] as const) {
      answered([food]);
      await search(words, name);
      const button = screen.getByTestId('quantity-add-another');
      await act(async () => { fireEvent.press(button); });
      await wait(100);
    }
    expect(logApi.logFood).toHaveBeenCalledTimes(3);
    expect(rows().map((r) => r.replace(/:.*/, ''))).toEqual(['Cheddar cheese', 'Bacon', 'Eggs', 'Rolled oats']);
  });

  it('a slow save: nothing typed meanwhile is lost, and the portion page holds the sheet until the answer', async () => {
    answered([egg]);
    let done = () => undefined as void;
    jest.mocked(logApi.logFood).mockImplementation(() => new Promise((ok) => { done = () => ok({ data: { id: 'new' } } as never); }));
    await day();
    await open();
    await search('eggs', 'Eggs, whole');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await close();
    expect(screen.queryByPlaceholderText(PLACEHOLDER)).toBeNull();
    await act(async () => done());
    await wait(100);
    expect(box().props.value).toBe('');
    expect(rows()[0]).toBe('Eggs: whole');
  });

  it('the portion logged, not the portion typed: a changed unit follows into Recent and is logged the same again', async () => {
    answered([{ ...egg, typed_servings: 2 }]);
    await day();
    await open();
    await search('2 eggs', 'Eggs, whole');
    expect([amount(), unit()]).toEqual(['2', 'serving']);
    await fireEvent.press(screen.getByLabelText('Portion unit g'));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '110');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await wait(100);
    await fireEvent.press(screen.getByLabelText(/^Eggs, whole, /));
    expect([amount(), unit()]).toEqual(['110', 'g']);
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    await wait(100);
    const sent = jest.mocked(logApi.logFood).mock.calls.map(([body]) => body as Record<string, unknown>);
    expect(sent.map((b) => [b.quantity_multiplier, b.original_quantity, b.original_unit])).toEqual([[1.1, 110, 'g'], [1.1, 110, 'g']]);
  });

  it('typed "2 slices" again for a food just logged: the words win over the portion logged', async () => {
    answered([cheddar], { parsed_quantity: 2, parsed_unit: 'slice' });
    await day();
    await open();
    await log('2 slices cheddar', 'Cheddar cheese');
    expect(rows()[0]).toBe('Cheddar cheese: 2 servings');
    answered([cheddar], { parsed_quantity: 3, parsed_unit: 'slice' });
    await search('3 slices cheddar', 'Cheddar cheese');
    expect([amount(), unit()]).toEqual(['3', 'serving']);
  });

  it('an answer that lands after the food was logged changes nothing: no row, no typed amount', async () => {
    let land = () => undefined as void;
    answered([egg]);
    await day();
    await open();
    await fireEvent.changeText(box(), 'oats');
    jest.mocked(foodApi.search).mockImplementation(() => new Promise((ok) => {
      land = () => ok({ data: { results: [bacon], suggestions: [], parsed_quantity: 7, parsed_unit: 'slice', corrected_query: 'bacon', more_coming: true } } as never);
    }));
    await wait(700);
    await fireEvent.press(await screen.findByLabelText(/^Rolled oats, /));
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await wait(100);
    await act(async () => land());
    await wait(5000);
    expect(foodApi.search).toHaveBeenCalledTimes(1);
    expect([box().props.value, rows()]).toEqual(['', ['Rolled oats: 60 g']]);
    await fireEvent.press(screen.getByLabelText(/^Rolled oats, /));
    expect([amount(), unit()]).toEqual(['60', 'g']);
  });

  it('another day on the screen: the read of that day decides, the food of today does not stay in it', async () => {
    yesterday = [];
    answered([egg]);
    await day();
    await open();
    await log('eggs', 'Eggs, whole', 'quantity-log-food');
    today = [];
    await open();
    await wait(1000);
    expect(rows()).toEqual([]);
  });

  it('Frequent after the first food says nothing that is not true', async () => {
    yesterday = [];
    answered([egg]);
    await day();
    await open();
    await log('eggs', 'Eggs, whole');
    await fireEvent.press(screen.getByText('Frequent'));
    expect(!!screen.queryByText(NOTHING)).toBe(false);
    expect(screen.getByText('No frequent foods yet')).toBeTruthy();
  });
});
