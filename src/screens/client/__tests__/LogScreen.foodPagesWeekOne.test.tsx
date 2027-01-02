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

  it('a slow read of a sheet that was closed asks for no keyboard in the next one and does not end its loading', async () => {
    yesterday = [];
    await day();
    const answer: (() => void)[] = [];
    read = () => new Promise((done) => { answer.push(done); });
    await open();
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    const first = answer.splice(0);
    await open();
    expect([first.length, answer.length]).toEqual([7, 7]);
    await act(async () => first.forEach((done) => done()));
    await wait(1000);
    // The first sheet had nothing to choose; this one has not answered yet, so it says nothing and still shows that it reads.
    expect([keyboard(), !!screen.queryByText(NOTHING), !!screen.queryByTestId('food-browse-loading')]).toEqual([0, false, true]);
    await act(async () => answer.forEach((done) => done()));
    await wait(1000);
    expect([keyboard(), !!screen.queryByText(NOTHING), !!screen.queryByTestId('food-browse-loading')]).toEqual([1, true, false]);
  });

  it('while the week is read an empty list shows the small spinner; foods that stand there do not', async () => {
    await day();
    read = () => new Promise((done) => { setTimeout(done, 500); });
    const works = () => screen.queryByTestId('food-browse-loading');
    await open();
    expect([works()?.type, works()?.props.size]).toEqual(['ActivityIndicator', 'small']);
    await fireEvent.press(screen.getByText('Frequent'));
    expect(works()).toBeTruthy();
    await fireEvent.changeText(box(), 'eg');
    expect(works()).toBeNull();
    await fireEvent.changeText(box(), '');
    await wait(1000);
    expect(screen.getByLabelText(/^Rolled oats, /)).toBeTruthy();
    expect(works()).toBeNull();
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    await open();
    expect([!!screen.getByLabelText(/^Rolled oats, /), works()]).toEqual([true, null]);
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

// Fix round 1 (LO B2): a new client's second food met "No foods logged in the last 7 days" under "Added Eggs, whole.".
describe('the food just logged stands at the top of Recent', () => {
  /** Recent as it stands, from the top: each food with its portion. */
  const recent = () => screen.queryAllByLabelText(/^(Eggs, whole|Rolled oats|Bacon), .* kcal$/).map((row) => /^(Eggs, whole|Rolled oats|Bacon), ([^,]*)/.exec(row.props.accessibilityLabel)?.slice(1).join(': '));
  /** The server's own row of the eggs, once it has them: another id, the same food. */
  const kept = () => eaten({ ...egg, id: 'the-servers-own' }, 3, 'serving', 1.5);
  let today: unknown[];
  beforeEach(() => {
    today = [];
    jest.mocked(logApi.getDaily).mockImplementation(async (date) => {
      await read(date);
      return { data: { entries: date === '2026-11-05' ? today : date === '2026-11-04' ? yesterday : [] } } as never;
    });
    answered([{ ...egg, typed_servings: 2 }]);
  });
  /** Three eggs where the words said two: what was logged counts, not what was typed. */
  async function logEggs(button = 'quantity-add-another', signal = true) {
    await fireEvent.changeText(box(), '2 eggs');
    await wait(700);
    if (!signal) { mockOnline = false; mockWaiting = 1; read = async () => { throw new Error('Network Error'); }; }
    await fireEvent.press(await screen.findByLabelText(/^Eggs, whole, /));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '3');
    await fireEvent.press(screen.getByTestId(button));
    await waitFor(() => expect(mockOnline ? logApi.logFood : enqueue).toHaveBeenCalledTimes(1));
    await wait(100);
  }
  const reopen = async () => { await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose'); await open(); await wait(1000); };

  it.each(['online', 'offline'])('the first food of a new client, %s: at once, with the portion logged, and once when the server has it', async (how) => {
    yesterday = [];
    await day();
    await open('food-day-first-search');
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    await logEggs('quantity-add-another', how === 'online');
    expect([recent(), !!screen.queryByText(NOTHING)]).toEqual([['Eggs, whole: 3 servings'], false]);
    await fireEvent.press(screen.getByLabelText(/^Eggs, whole, /));
    expect([amount(), unit()]).toEqual(['3', 'serving']);
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    if (how === 'online') today = [kept()];
    await reopen();
    expect(recent()).toEqual(['Eggs, whole: 3 servings']); // offline: the week could not be read, the food stands
    // The signal is back and the server answers, first without the food that still waits on the phone, then with it.
    mockOnline = true;
    read = async () => undefined;
    if (how === 'offline') {
      await reopen();
      expect([recent(), !!screen.queryByText(NOTHING)]).toEqual([['Eggs, whole: 3 servings'], false]);
    }
    mockWaiting = 0;
    today = [kept()];
    await reopen();
    expect(recent()).toEqual(['Eggs, whole: 3 servings']);
    // Taken off the day again: the server's list is the truth, nothing lingers.
    today = [];
    await reopen();
    expect(recent()).toEqual([]);
  });

  it.each([['without', false], ['with', true]])('a read that is still on its way when the food is saved, and answers %s it', async (_, knows) => {
    await day();
    let answer = () => undefined as void;
    const gate = new Promise<void>((done) => { answer = done; });
    read = () => gate;
    await open();
    await logEggs();
    expect(recent()).toEqual(['Eggs, whole: 3 servings']);
    expect(screen.queryByTestId('food-browse-loading')).toBeNull();
    if (knows) today = [kept()];
    await act(async () => answer());
    await wait(1000);
    expect(recent()).toEqual(['Eggs, whole: 3 servings', 'Rolled oats: 60 g']);
    expect(keyboard()).toBe(0);
  });

  it('an older read that answers last does not take the food away again', async () => {
    yesterday = [];
    await day();
    let answer = () => undefined as void;
    const gate = new Promise<void>((done) => { answer = done; });
    const server = jest.mocked(logApi.getDaily).getMockImplementation()!;
    jest.mocked(logApi.getDaily).mockImplementation(async () => { await gate; return { data: { entries: [] } } as never; });
    await open();
    jest.mocked(logApi.getDaily).mockImplementation(server);
    await logEggs('quantity-log-food');
    today = [kept()];
    await open();
    await wait(1000);
    expect(recent()).toEqual(['Eggs, whole: 3 servings']);
    await act(async () => answer());
    await wait(1000);
    expect([recent(), !!screen.queryByText(NOTHING)]).toEqual([['Eggs, whole: 3 servings'], false]);
  });

  // MEAL-FOODS-BASE-M: the two faults of the week's read that the DECISION on growth-project-mobile#1184 names.
  it('an older read that fails last does not say that the foods could not load', async () => {
    yesterday = [];
    await day();
    let fail = () => undefined as void;
    const gate = new Promise<void>((_, no) => { fail = () => no(new Error('timeout')); });
    gate.catch(() => undefined);
    read = () => gate;
    await open();
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    read = async () => undefined;
    await open();
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    await act(async () => fail());
    await wait(1000);
    expect([!!screen.queryByText('Recent foods could not load'), !!screen.queryByText(NOTHING)]).toEqual([false, true]);
  });

  it('back online while the first food still waits on the phone: Recent holds it, so no keyboard comes over it', async () => {
    yesterday = [];
    await day();
    await open('food-day-add');
    await screen.findByText(NOTHING);
    await logEggs('quantity-log-food', false);
    mockOnline = true;
    read = async () => undefined;
    focus.mockClear();
    await open('food-day-add');
    await wait(1000);
    expect([recent(), keyboard()]).toEqual([['Eggs, whole: 3 servings'], 0]);
  });

  it('one day of the week could not be read: the food stays', async () => {
    await day();
    await open();
    await logEggs('quantity-log-food');
    read = async (date) => { if (date === '2026-11-05') throw new Error('Network Error'); };
    await open();
    await wait(1000);
    expect(recent()).toEqual(['Eggs, whole: 3 servings', 'Rolled oats: 60 g']);
  });

  it('a food that was in Recent moves to the top; one that was not saved does not stand there', async () => {
    yesterday = [eaten(egg, 1, 'serving', 0.5), eaten(oats, 60, 'g', 0.6)];
    await day();
    await open();
    await screen.findByLabelText(/^Rolled oats, /);
    expect(recent()).toEqual(['Rolled oats: 60 g', 'Eggs, whole: 1 serving']);
    await logEggs();
    expect(recent()).toEqual(['Eggs, whole: 3 servings', 'Rolled oats: 60 g']);
    await fireEvent.press(screen.getByLabelText(/^Eggs, whole, /));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '4');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await wait(100);
    expect(recent()).toEqual(['Eggs, whole: 4 servings', 'Rolled oats: 60 g']); // logged twice, it stands there once
    jest.mocked(logApi.logFood).mockRejectedValue(new Error('Network Error'));
    answered([bacon]);
    await search('bacon', 'Bacon');
    await fireEvent.press(screen.getByTestId('quantity-add-another'));
    await screen.findByTestId('portion-save-failure');
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    await fireEvent.changeText(box(), '');
    expect(recent()).toEqual(['Eggs, whole: 4 servings', 'Rolled oats: 60 g']);
  });
});

describe('parts 4 and 8: the amount a typed search opens with', () => {
  const slices = { parsed_quantity: 2, parsed_unit: 'slice' };
  it.each<[string, unknown[], Raw, Record<string, unknown>, [string, string]]>([
    ['2 slices bacon', [], bacon, slices, ['1', 'serving']],
    ['2 slices bacon', [], raw('strip', 'Bacon', 468, '1 cup', 100), slices, ['1', 'serving']],
    ['2 slices cheddar cheese', [], cheddar, slices, ['2', 'serving']],
    ['4 slices bacon', [], raw('strip', 'Bacon', 500, '2 PAN FRIED SLICES', 15), { ...slices, parsed_quantity: 4 }, ['2', 'serving']],
    ['60 g bacon', [], bacon, { parsed_quantity: 60, parsed_unit: 'g' }, ['60', 'g']],
    // MEAL-FOODS-BASE-M: how big a slice is, or what share of the pie it is, is not how many there are.
    ['2 slices velveeta', [], raw('velveeta', 'Reduced fat cheese product', 214, '1/4 inch slice', 28), slices, ['2', 'serving']],
    ['1 slice pumpkin pie', [], raw('pie', 'Pumpkin pie', 221, '0.2 OF PIE SLICE', 113), { ...slices, parsed_quantity: 1 }, ['1', 'serving']],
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

  it.each([['Bacon', bacon, 75], ['Cheddar cheese', cheddar, 226]] as const)('two slices of %s are what its serving words say: %#', async (name, found, kcal) => {
    answered([found], slices);
    await day();
    await open();
    await search(`2 slices ${name}`, name);
    expect(screen.getByTestId('portion-summary')).toHaveTextContent(new RegExp(`^${kcal} kcal, `));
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

it('part 2: a tap in the amount box selects the number, and another unit is the same food (LAST-MENDS-3)', async () => {
  answered([bacon]);
  await day();
  await open();
  await search('bacon', 'Bacon');
  await fireEvent.press(screen.getByLabelText('Portion unit g'));
  expect([amount(), unit()]).toEqual(['16', 'g']);
  expect(screen.getByLabelText('Food quantity').props.selectTextOnFocus).toBe(true);
  // One keyboard view lifts this page, the sheet's own (PortionSheet.keyboard); a second one would lift it twice.
  const views: { props: { style?: unknown } }[] = [];
  for (let n = screen.getByTestId('quantity-log-food').parent; n; n = n.parent) if (n.type === 'View' && n.props.onLayout) views.push(n as never);
  for (const v of views) await fireEvent(v as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } }, persist: () => undefined });
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: 553, width: 390, height: 291 }, duration: 0, easing: 'keyboard' }); });
  expect(views.filter((v) => (StyleSheet.flatten(v.props.style as never) as { paddingBottom?: number }).paddingBottom === 291).length).toBe(1);
});
