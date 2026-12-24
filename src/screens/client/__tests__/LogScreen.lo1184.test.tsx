/** LO round 1 of growth-project-mobile#1184: four meals a day, one hand on the fork. The harness is LogScreen.foodPagesWeekOne.test.tsx. */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Platform, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { SafeAreaProvider } from 'react-native-safe-area-context';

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
    jest.mocked(logApi.getDaily).mockImplementation(async (date) => ({ data: { entries: date === '2026-11-05' ? today : [] } }) as never);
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

describe('the list under the finger', () => {
  it('"2 eggs" with eggs in the log: the row that stands at once keeps its place and its words when the server answers', async () => {
    yesterday = [eaten(egg, 1, 'serving', 0.5), eaten(raw('salad', 'Eggs salad', 200, '1 cup', 100), 1, 'cup', 1)];
    jest.mocked(foodApi.search).mockImplementation(async () => {
      await new Promise((done) => { setTimeout(done, 2500); });
      return { data: { results: [raw('noodle', 'Eggs noodles', 138, '1 cup', 160), { ...egg, typed_servings: 2 }], suggestions: [], did_you_mean: false, query: '' } } as never;
    });
    await day();
    await open();
    await screen.findAllByLabelText(/^Eggs, whole, /);
    await fireEvent.changeText(box(), '2 eggs');
    const rows = () => screen.getAllByLabelText(/, .* kcal$/).map((r) => r.props.accessibilityLabel);
    const before = rows();
    await wait(3400);
    const after = rows();
    expect(before.length).toBe(2);
    expect(after.slice(0, 2)).toEqual(before);
    expect(after[2]).toMatch(/^Eggs noodles/);
    await fireEvent.press(screen.getByLabelText(/^Eggs, whole, /));
    expect([amount(), unit()]).toEqual(['2', 'serving']);
  });

  it('a tap on the row before the answer: the portion logged last, and nothing changes behind it when the answer comes', async () => {
    yesterday = [eaten(egg, 1, 'serving', 0.5)];
    jest.mocked(foodApi.search).mockImplementation(async () => {
      await new Promise((done) => { setTimeout(done, 2500); });
      return { data: { results: [{ ...egg, typed_servings: 2 }], suggestions: [], did_you_mean: false, query: '' } } as never;
    });
    await day();
    await open();
    await screen.findAllByLabelText(/^Eggs, whole, /);
    await fireEvent.changeText(box(), '2 eggs');
    await wait(700);
    await fireEvent.press(screen.getByLabelText(/^Eggs, whole, /));
    expect([amount(), unit()]).toEqual(['1', 'serving']);
    await wait(4000);
    expect([amount(), unit()]).toEqual(['1', 'serving']);
  });
});

describe('the keyboard nobody asked for', () => {
  it.each(['food-day-first-manual', 'food-day-add'])('a new client at %s goes to Quick add and back while the foods are read (a screen reader sends no touch): none', async (door) => {
    yesterday = [];
    await day();
    read = () => new Promise((done) => { setTimeout(done, 1500); });
    await open(door);
    if (door === 'food-day-add') await fireEvent.press(screen.getByLabelText('Quick add, enter a food manually'));
    await wait(2500);
    await fireEvent.press(screen.getByText(/^Back to/));
    expect(box()).toBeTruthy();
    await wait(1000);
    expect(keyboard()).toBe(0);
  });

  it('Android: the same doors, the same answer', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await day();
    await open('food-day-add');
    await screen.findByLabelText(/^Rolled oats, /);
    expect(keyboard()).toBe(0);
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    await open('food-day-first-search');
    expect(keyboard()).toBe(1);
  });
});

// The portion page over the number pad, laid out by the phone's own engine: the sheet's own keyboard view gets its place from the phone.
const PHONES = [[320, 568, 20, 0, 216], [360, 640, 24, 0, 216], [375, 667, 20, 0, 216], [390, 844, 47, 34, 291]] as const;
it.each(PHONES.flatMap((p) => [1, 1.3, 2].map((t) => [...p, t] as const)))('%i by %i (insets %i, %i, pad %i, text %f): Log and "Add another food" come above the number pad', async (width, height, top, bottom, pad, fontScale) => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  answered([bacon]);
  await day();
  await open();
  await search('bacon', 'Bacon');
  const views: never[] = [];
  for (let n = screen.getByTestId('quantity-log-food').parent; n; n = n.parent) if (n.type === 'View' && n.props.onLayout) views.push(n as never);
  for (const v of views) await fireEvent(v, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } }, persist: () => undefined });
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: height - pad, width, height: pad }, duration: 0, easing: 'keyboard' }); });
  const find = (part: Part | string): Part | undefined => (typeof part === 'string' ? undefined
    : part.props?.testID === 'food-search-sheet' ? part : (part.children ?? []).map(find).find(Boolean));
  const json = screen.toJSON() as unknown as Part | Part[];
  const sheet = (Array.isArray(json) ? json : [json]).map(find).find(Boolean)!;
  let all: Placed[] = [];
  try { all = onPhone([sheet], phone); } catch (err) { throw new Error(`engine: ${(err as Error).message}`); }
  const at = (id: string) => all.find((p) => p.part.props.testID === id)!;
  const list = all.filter((p) => /ScrollView/.test(p.part.type)).pop()!;
  const add = at('quantity-add-another'); const log = at('quantity-log-food');
  const inside = all.filter((p) => all.indexOf(p) > all.indexOf(list));
  const most = Math.max(...inside.map((p) => p.y + p.height)) - (list.y + list.height); // how far it scrolls
  const out = { list: [list.y, list.y + list.height], pad: height - pad, log: log.y + log.height, add: add.y + add.height, most, tall: add.height };
  expect({ ...out, listAbove: out.list[1] <= out.pad + 0.5, addIn: out.add - Math.max(0, most) <= out.list[1] + 0.5, room: list.height > add.height + 60 })
    .toMatchObject({ listAbove: true, addIn: true, room: true });
  Dimensions.set({ window: { width: 750, height: 1334, scale: 2, fontScale: 2 }, screen: { width: 750, height: 1334, scale: 2, fontScale: 2 } });
});

// How much of Recent a client sees on opening, and after "Add another food", with no keyboard: whole rows of 61 points in the list's own room.
it.each([['open', 'food-day-first-dinner'], ['open, a meal to repeat', 'food-day-first-breakfast'], ['after Add another food', 'food-day-first-dinner']])('%s: a whole row of Recent is in sight on every phone and text size', async (what, door) => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const none: string[] = [];
  const said: string[] = [];
  for (const [width, height, top, bottom] of PHONES) for (const fontScale of [1, 1.3, 2]) {
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    answered([bacon]);
    const page = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider></SafeAreaProvider>,
    );
    await screen.findByTestId('food-day-first-breakfast');
    await open(door);
    await screen.findByLabelText(/^Rolled oats, /);
    if (what.startsWith('after')) {
      await search('bacon', 'Bacon');
      await fireEvent.press(screen.getByTestId('quantity-add-another'));
      await waitFor(() => expect(box().props.value).toBe(''));
    }
    const find = (part: Part | string): Part | undefined => (typeof part === 'string' ? undefined
      : part.props?.testID === 'food-search-sheet' ? part : (part.children ?? []).map(find).find(Boolean));
    const json = screen.toJSON() as unknown as Part | Part[];
    const all = onPhone([(Array.isArray(json) ? json : [json]).map(find).find(Boolean)!], phone);
    const list = all.filter((p) => /ScrollView/.test(p.part.type)).pop()!;
    const room = Math.min(list.y + list.height, height) - list.y;
    said.push(`${width}x${height} ${fontScale}: list from ${Math.round(list.y)}, room ${Math.round(room)}`);
    if (room < 61) none.push(said[said.length - 1]);
    await page.unmount();
  }
  expect({ none, said }).toEqual({ none: [], said });
});
