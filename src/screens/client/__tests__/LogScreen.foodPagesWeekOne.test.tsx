/**
 * FOOD-PAGES-WEEK-ONE-M: adding a food takes fewer taps. The real Food day, add sheet, portion step and seven day read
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

describe('part 1: the sheet opens on the foods', () => {
  it.each([['a meal to repeat', 'breakfast'], ['a recent food', 'dinner']])('with %s there is no keyboard over the list', async (_, meal) => {
    await day();
    await open(`food-day-first-${meal}`);
    expect(await screen.findByLabelText(/^Rolled oats, /)).toBeTruthy();
    await wait(1000);
    expect(keyboard()).toBe(0);
  });

  // DECISION on growth-project-mobile#1184: a box that says "Search foods..." brings the keyboard; the Add button shows the foods.
  it.each([
    ['food-day-first-search', 'foods in Recent', 1], ['food-day-first-search', 'a failed read', 1], ['food-day-add', 'foods in Recent', 0],
  ])('the first day, %s with %s: the keyboard comes %i times', async (door, what, times) => {
    await day();
    read = async () => {
      await new Promise((done) => { setTimeout(done, 500); });
      if (what === 'a failed read') throw new Error('Network Error');
    };
    await open(door);
    expect(keyboard()).toBe(times); // at once, and the foods that come later ask for no second one
    await wait(1000);
    expect(keyboard()).toBe(times);
  });

  it.each(['food-day-add', 'food-day-first-breakfast'])('%s with nothing to choose: the keyboard comes once the foods have answered', async (from) => {
    yesterday = [];
    await day();
    let answer = () => undefined as void;
    const gate = new Promise<void>((done) => { answer = done; });
    read = () => gate;
    await open(from);
    await wait(1000);
    expect([keyboard(), !!screen.queryByText(NOTHING)]).toEqual([0, false]);
    await act(async () => answer());
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    expect(keyboard()).toBe(1);
  });

  it('waits for the sheet to stand when the foods answer first: a phone brings no keyboard to a sheet on its way up', async () => {
    yesterday = [];
    await day();
    await fireEvent.press(screen.getByTestId('food-day-first-search'));
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    expect(keyboard()).toBe(0);
    await fireEvent(screen.getByTestId('food-search-sheet'), 'show');
    await wait(1000);
    expect(keyboard()).toBe(1);
  });

  const nothing = async () => undefined;
  it.each<[string, (date: string) => Promise<void>, () => Promise<unknown>]>([
    ['the foods could not be read', async () => { throw new Error('Network Error'); }, nothing],
    ['one day of the seven could not be read', async (date) => { if (date === '2026-11-02') throw new Error('Network Error'); }, nothing],
    ['the client has touched the sheet', nothing, () => fireEvent(screen.getByTestId('food-search-frame'), 'touchStart', { nativeEvent: { pageY: 300 } })],
    ['the client has typed', nothing, () => fireEvent.changeText(box(), 'o')],
    ['the client has chosen a tab', nothing, () => fireEvent.press(screen.getByText('Frequent'))],
    ['the sheet is closed again', nothing, () => fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose')],
  ])('nothing to choose, but %s: no keyboard', async (_, fault, does) => {
    yesterday = [];
    await day();
    read = async (date) => { await new Promise((done) => { setTimeout(done, 500); }); await fault(date); };
    await open();
    await does();
    await wait(2000);
    expect(keyboard()).toBe(0);
  });

  it('opened empty, closed, and opened again after a food was logged: it looks again, and says "nothing" only of what it has read', async () => {
    yesterday = [];
    await day();
    await open();
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    yesterday = [eaten(oats, 60, 'g', 0.6)];
    read = () => new Promise((done) => { setTimeout(done, 500); });
    await open();
    expect(!!screen.queryByText(NOTHING)).toBe(false);
    expect(await screen.findByLabelText(/^Rolled oats, /)).toBeTruthy();
  });

  it('dragging the foods or the results puts the keyboard away; a tap on a row still counts while it is up', async () => {
    answered([egg]);
    await day();
    await open();
    for (const name of [/^Rolled oats, /, /^Eggs, whole, /]) {
      let list = (await screen.findByLabelText(name)).parent;
      while (list && !list.props.keyboardShouldPersistTaps) list = list.parent;
      expect([list?.props.keyboardDismissMode, list?.props.keyboardShouldPersistTaps]).toEqual(['on-drag', 'handled']);
      await fireEvent.changeText(box(), 'egg');
      await wait(700);
    }
  });
});

describe('part 3: "Add another food" starts afresh', () => {
  it.each(['online', 'offline', 'failed'])('%s', async (how) => {
    mockOnline = how !== 'offline';
    if (how === 'failed') jest.mocked(logApi.logFood).mockRejectedValue(new Error('Network Error'));
    answered([oats]);
    await day();
    await open();
    await fireEvent.press(await screen.findByText('Frequent'));
    await search('oats', 'Rolled oats');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    if (how === 'failed') {
      await screen.findByTestId('portion-save-failure');
      await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
      expect(box().props.value).toBe('oats');
      return;
    }
    await waitFor(() => expect(how === 'offline' ? enqueue : logApi.logFood).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(box().props.value).toBe(''));
    expect(screen.getByRole('tab', { name: 'Recent' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText(/^Rolled oats, /)).toBeTruthy();
    if (how === 'online') expect(screen.getByText('Added Rolled oats.')).toBeTruthy();
    await wait(1000);
    expect(keyboard()).toBe(0);
  });
});

describe('parts 4 and 8: the amount a typed search opens with', () => {
  const slices = { parsed_quantity: 2, parsed_unit: 'slice' };
  it.each<[string, unknown[], Raw, Record<string, unknown>, [string, string]]>([
    ['2 slices bacon', [], bacon, slices, ['1', 'serving']],
    ['2 slices bacon', [], raw('strip', 'Bacon', 468, '1 cup', 100), slices, ['1', 'serving']],
    ['60 g bacon', [], bacon, { parsed_quantity: 60, parsed_unit: 'g' }, ['60', 'g']],
    ['2 eggs', [], { ...egg, typed_servings: 2 }, {}, ['2', 'serving']],
    ['1/2 egg', [], { ...egg, typed_servings: 0.5 }, {}, ['0.5', 'serving']],
    ['2 eggs', [eaten(egg, 1, 'serving', 0.5)], { ...egg, typed_servings: 2 }, {}, ['2', 'serving']],
    ['2 eggs', [eaten(egg, 100, 'g', 1)], { ...egg, id: 'other', serving_description: '1 cup, chopped', typed_servings: 2 }, {}, ['100', 'g']],
    ['2 eggs', [eaten(egg, 100, 'g', 1)], egg, {}, ['100', 'g']],
    ['2 slices bacon', [], { ...bacon, typed_servings: 2 }, slices, ['1', 'serving']],
  ])('%s, case %#', async (words, before, found, parsed, [quantity, chosen]) => {
    yesterday = before;
    answered([found], parsed);
    await day();
    await open();
    await search(words, found.name);
    expect([amount(), unit()]).toEqual([quantity, chosen]);
  });

  it('two slices of bacon are one serving: 75 kcal, not 150', async () => {
    answered([bacon], slices);
    await day();
    await open();
    await search('2 slices bacon', 'Bacon');
    expect(screen.getByTestId('portion-summary')).toHaveTextContent(/^75 kcal, /);
  });

  it.each([true, false])('the server\'s count is not kept with the food: signal %s', async (signal) => {
    yesterday = [eaten(egg, 1, 'serving', 0.5)];
    answered([{ ...egg, typed_servings: 2 }]);
    await day();
    await open();
    await search('2 eggs', 'Eggs, whole');
    mockOnline = signal;
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    await fireEvent.press(await screen.findByLabelText(/^Eggs, whole, /));
    await fireEvent.press(screen.getByTestId('quantity-log-food'));
    const save = signal ? logApi.logFood : enqueue;
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const kept = await AsyncStorage.getItem('food_browse_copy_user');
    expect(kept).toContain('Eggs, whole');
    expect(JSON.stringify(jest.mocked(save).mock.calls) + kept).not.toContain('typed_servings');
    expect(JSON.stringify(jest.mocked(save).mock.calls)).toContain('"original_quantity":2');
  });
});

it('part 2: a tap in the amount box selects the number, and a unit does not change it', async () => {
  answered([bacon]);
  await day();
  await open();
  await search('bacon', 'Bacon');
  await fireEvent.press(screen.getByLabelText('Portion unit g'));
  expect([amount(), unit()]).toEqual(['1', 'g']);
  expect(screen.getByLabelText('Food quantity').props.selectTextOnFocus).toBe(true);
  // One keyboard view lifts this page, the sheet's own (PortionSheet.keyboard); a second one would lift it twice.
  const views: { props: { style?: unknown } }[] = [];
  for (let n = screen.getByTestId('quantity-log-food').parent; n; n = n.parent) if (n.type === 'View' && n.props.onLayout) views.push(n as never);
  for (const v of views) await fireEvent(v as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } }, persist: () => undefined });
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: 553, width: 390, height: 291 }, duration: 0, easing: 'keyboard' }); });
  expect(views.filter((v) => (StyleSheet.flatten(v.props.style as never) as { paddingBottom?: number }).paddingBottom === 291).length).toBe(1);
});
