/** LS lens, round 1 on #1184: attack cases. */
import React from 'react';
import { Alert, TextInput } from 'react-native';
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

describe('the search that is still on its way', () => {
  it.each([true, false])('lands after "Add another food" (signal %s): Recent stays, and its typed amount follows no food', async (signal) => {
    await day();
    await open();
    let land = (_: unknown) => undefined as void;
    jest.mocked(foodApi.search).mockReturnValue(new Promise((done) => { land = done as never; }) as never);
    await fireEvent.changeText(box(), 'oats');
    await wait(700);
    expect(foodApi.search).toHaveBeenCalledTimes(1);
    await fireEvent.press(await screen.findByLabelText(/^Rolled oats, /));
    mockOnline = signal;
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '70');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await waitFor(() => expect(box().props.value).toBe(''));
    await act(async () => land({ data: { results: [bacon], suggestions: [egg], parsed_quantity: 2, parsed_unit: 'slice', more_coming: true, corrected_query: 'oat' } }));
    await wait(10000);
    expect(foodApi.search).toHaveBeenCalledTimes(1);
    expect([!!screen.queryByLabelText(/^Bacon, /), !!screen.queryByLabelText(/^Eggs, /), !!screen.queryByTestId('food-search-corrected')]).toEqual([false, false, false]);
    expect(keyboard()).toBe(0);
    await fireEvent.press(await screen.findByLabelText(/^Rolled oats, /));
    expect([amount(), unit()]).toEqual(['60', 'g']);
  });

  it('more_coming true: one request, as today, and no word of it on screen', async () => {
    answered([bacon], { more_coming: true });
    await day();
    await open();
    await fireEvent.changeText(box(), 'bacon');
    await wait(20000);
    expect(foodApi.search).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^Bacon, /)).toBeTruthy();
    answered([], { more_coming: true });
    await fireEvent.changeText(box(), 'zzz');
    await wait(20000);
    expect(foodApi.search).toHaveBeenCalledTimes(2);
    expect(screen.getByText('No results found')).toBeTruthy();
  });

  it('typed again while the first answer is on its way: the first answer changes nothing', async () => {
    await day();
    await open();
    const lands: ((_: unknown) => void)[] = [];
    jest.mocked(foodApi.search).mockImplementation((() => new Promise((done) => { lands.push(done); })) as never);
    await fireEvent.changeText(box(), '2 slices bacon');
    await wait(700);
    await fireEvent.changeText(box(), 'bacon');
    await wait(700);
    await act(async () => lands[1]({ data: { results: [bacon] } }));
    await act(async () => lands[0]({ data: { results: [egg], parsed_quantity: 2, parsed_unit: 'slice' } }));
    await fireEvent.press(await screen.findByLabelText(/^Bacon, /));
    expect([amount(), unit()]).toEqual(['1', 'serving']);
  });
});

describe('two fast taps, and a save that fails', () => {
  it.each([true, false])('"Add another food" twice in one breath (signal %s): one save, by its key', async (signal) => {
    answered([bacon], { parsed_quantity: 2, parsed_unit: 'slice' });
    await day();
    await open();
    await search('2 slices bacon', 'Bacon');
    mockOnline = signal;
    await fireEvent.press(screen.getByLabelText('Portion unit g'));
    const press = screen.getByTestId('quantity-add-another');
    await act(async () => { void fireEvent.press(press); void fireEvent.press(press); });
    await waitFor(() => expect(box().props.value).toBe(''));
    await wait(1000);
    const keys = signal ? jest.mocked(logApi.logFood).mock.calls.map((c) => (c[0] as { client_uuid?: string }).client_uuid)
      : jest.mocked(enqueue).mock.calls.map((c) => c[1]);
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(1);
    expect(keyboard()).toBe(0);
  });

  it('failed, then the portion closed: the search and its typed amount stand; cleared, a food of Recent opens at its own last portion', async () => {
    jest.mocked(logApi.logFood).mockRejectedValue(new Error('Network Error'));
    answered([bacon], { parsed_quantity: 4, parsed_unit: 'slice' });
    await day();
    await open();
    await search('4 slices bacon', 'Bacon');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await screen.findByTestId('portion-save-failure');
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    await fireEvent.press(await screen.findByLabelText(/^Bacon, /));
    expect([amount(), unit()]).toEqual(['2', 'serving']);
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    await fireEvent.press(screen.getByLabelText('Clear food search'));
    await fireEvent.press(await screen.findByLabelText(/^Rolled oats, /));
    expect([amount(), unit()]).toEqual(['60', 'g']);
  });
});

describe('the keyboard and a read that comes late', () => {
  it('a slow read of the sheet that was closed brings no keyboard to the next one, which has foods', async () => {
    yesterday = [];
    await day();
    let first = true;
    const gates: (() => void)[] = [];
    jest.mocked(logApi.getDaily).mockImplementation(((date: string) => (first
      ? new Promise((done) => { gates.push(() => done({ data: { entries: [] } } as never)); })
      : Promise.resolve({ data: { entries: date === '2026-11-04' ? [eaten(oats, 60, 'g', 0.6)] : [] } }))) as never);
    await open();
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    first = false;
    await open();
    expect(await screen.findByLabelText(/^Rolled oats, /)).toBeTruthy();
    await act(async () => gates.forEach((g) => g()));
    await wait(1000);
    expect(keyboard()).toBe(0);
  });

  it('Enter manually on the first day with nothing recent: the form is not left and no box takes the keyboard', async () => {
    yesterday = [];
    await day();
    await open('food-day-first-manual');
    await wait(1000);
    expect(focus).not.toHaveBeenCalled();
  });

  it('a food is chosen before the week has answered with nothing: no keyboard over the portion page', async () => {
    yesterday = [];
    answered([bacon]);
    await day();
    read = () => new Promise((done) => { setTimeout(done, 5000); });
    await open();
    await search('bacon', 'Bacon');
    await wait(10000);
    expect(keyboard()).toBe(0);
    expect(amount()).toBe('1');
  });
});
