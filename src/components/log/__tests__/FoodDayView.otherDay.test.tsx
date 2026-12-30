// FOOD-DAY-ONE-M (owner #ALM-E206 "past day food logs pages - approved"): "I go back to yesterday and it is the same page."
// Every day of Food has the chosen look: a day with no plan and no usual day is the first-day page for its own date, a day
// that did not load keeps the green top and every way to log, a plan that did not load leaves the day's meals to be seen,
// and the day's carbs and fat stand in one quiet line under the last meal. Real page and store; only the network is mocked.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../../../screens/client/LogScreen';
import { useClientStore } from '../../../store/clientStore';
import { addDays, getTodayString } from '../../../utils/date';

// A fixed clock, never the real date. Only Date is faked: Thursday, 5:00 pm.
jest.useFakeTimers({ now: new Date('2026-11-05T17:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();
const yesterday = addDays(today, -1);
const tomorrow = addDays(today, 1);

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true, offlineFoodInDay: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
let mockUser: { id: string; coach_id?: string } | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const TARGETS = { calories: 2200, protein: 165, carbs: 230, fat: 70 };
let mockTargets: typeof TARGETS | null = null;
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => mockTargets }));
let mockMode = 'full';
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => mockMode }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ syncFoodLogQueue: jest.fn(), notifyPendingFoodLogs: jest.fn() }));
const mockOats = { id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5, serving_size_grams: 40, nutrient_basis: 'PER_100G', supports_volume_units: false };
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [mockOats], frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn(async () => false) }) }));
let mockQueue: unknown[] = [];
jest.mock('../../../services/foodLogQueue', () => ({ ...jest.requireActual('../../../services/foodLogQueue'), readQueue: async () => mockQueue,
  readSent: async () => [], readWaterWeight: async () => ({ queue: [], sent: [] }) }));
const mockGet = jest.fn();
const mockDaily = jest.fn();
const mockLog = jest.fn();
const mockWater = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn(async () => ({ data: { id: 'made' } })) },
  logApi: { getDaily: (...a: unknown[]) => mockDaily(...a), logFood: (...a: unknown[]) => mockLog(...a), updateEntry: jest.fn(), deleteEntry: jest.fn() },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 1981, logs: [] } })), log: (...a: unknown[]) => mockWater(...a), deleteEntry: jest.fn() },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

const H = { includeHiddenElements: true } as const;
const NB = '\u00A0';
type Entry = { food_item: { calories: number; protein_g: number; carbs_g: number; fat_g: number } };
const entry = (date: string, meal: string, name: string, kcal: number, protein: number, at: string, group = 'Dairy and Egg Products', more: object = {}) => ({
  id: `${date}-${name}`, user_id: 'client', food_item_id: name, meal_type: meal, quantity_multiplier: 1, logged_at: at.includes('T') ? at : `${date}T${at}:00`,
  food_item: { id: name, name, calories: kcal, protein_g: protein, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 serving', tags: [`category:${group}`] }, ...more,
});
const totals = (entries: Entry[]) => {
  const sum = (k: keyof Entry['food_item']) => entries.reduce((t, e) => t + e.food_item[k], 0);
  return { entries, total_calories: sum('calories'), total_protein_g: sum('protein_g'), total_carbs_g: sum('carbs_g'), total_fat_g: sum('fat_g') };
};
/** The meals of the goal picture, on this date. */
const twoMeals = (date: string) => [entry(date, 'breakfast', 'Greek yogurt with berries', 220, 20, '08:05'), entry(date, 'lunch', 'Protein drink, chocolate', 150, 30, '12:40', 'Beverages')];
const PLAN = { daily_meal_plan: { id: 'p1', name: 'Lean week 2', notes: null, slots: [['b', 'breakfast', 'Oats with berries'], ['l', 'lunch', 'Chicken, rice, greens'], ['d', 'dinner', 'Salmon and greens']]
  .map(([id, slot_label, name], order) => ({ id, slot_label, order, meal_template: { name, calories_kcal: 400, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } })) } };

/** What the server has, by date; a date in `down` answers nothing. */
let days: Record<string, Entry[]> = {};
let down = new Set<string>();
let planDown = false;
let planned = false;
const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const DAY_MESSAGE = 'Food and water data could not refresh. Check your connection and try again.';
const PLAN_MESSAGE = 'Your meal plan could not load. Check your connection, then try again.';

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockUser = { id: 'client' };
  mockTargets = TARGETS;
  mockMode = 'full';
  mockQueue = [];
  days = { [yesterday]: twoMeals(yesterday) };
  down = new Set();
  planDown = false;
  planned = false;
  mockDaily.mockImplementation(async (date: string) => { if (down.has(date)) throw noAnswer(); return { data: totals(days[date] ?? []) }; });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/assignments/me') return { data: { items: [], nextCursor: null } };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Reid' } };
    if (planDown) throw noAnswer();
    return { data: { date: today, assignments: planned ? [PLAN] : [] } };
  });
  mockLog.mockResolvedValue({ data: { id: 'new' } });
  mockWater.mockResolvedValue({ data: { id: 'w', amount_ml: 237, logged_at: `${today}T17:00:00Z` } });
  useClientStore.getState().reset();
});
afterEach(() => jest.restoreAllMocks());

const open = async (date = today) => {
  useClientStore.getState().setSelectedDate(date);
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
  await waitFor(() => expect(there('food-day-loading')).toEqual([]));
};
/** The words of a part on one line, without the letters the icons are drawn with. */
const words = (node: unknown): string => (typeof node === 'string' ? node.replace(/[\uE000-\uF8FF]/g, '') : ((node as { children?: unknown[] }).children ?? []).map(words).join(''));
const page = () => words(screen.getByTestId('food-day')).replace(/\u00A0/g, ' ');
/** What of these is on the page; never a part itself in an assertion: a failing one would print the whole tree. */
const there = (...ids: string[]) => ids.filter((id) => !!screen.queryByTestId(id));
const says = (...lines: (string | RegExp)[]) => lines.filter((line) => screen.queryAllByText(line).length > 0);
const chosenLook = () => expect(there('food-day', 'food-log-page')).toEqual(['food-day']);
/** From the open sheet: the food logged last, at its portion. */
const logOats = async () => {
  await fireEvent.press(await screen.findByText('Rolled oats'));
  await act(async () => { fireEvent.press(screen.getByTestId('quantity-log-food')); });
  await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(1));
  return mockLog.mock.calls[0][0];
};

describe('yesterday, with no plan and no usual day', () => {
  it('is the first-day page for its own date: the date, "Food log", what is left, the meals with their numbers and drawings, water', async () => {
    await open();
    await fireEvent.press(await screen.findByLabelText('Previous day'));
    expect(await screen.findByText('Food log')).toBeTruthy();
    chosenLook();
    expect(words(screen.getByTestId('food-day-masthead'))).toBe('WEDNESDAY, NOVEMBER\u00a04Food log1,830 kcal and 115 g protein left.');
    const breakfast = screen.getByTestId('food-day-first-breakfast');
    expect(words(breakfast)).toBe(`8:05 amBREAKFAST 220${NB}KCALGreek yogurt with berries`);
    expect(within(breakfast).getByTestId('food-drawing-jar', H)).toBeTruthy();
    const lunch = screen.getByTestId('food-day-first-lunch');
    expect(words(lunch)).toBe(`12:40 pmLUNCH 150${NB}KCALProtein drink, chocolate`);
    expect(within(lunch).getByTestId('food-drawing-glass', H)).toBeTruthy();
    expect(words(screen.getByTestId('food-day-first-dinner'))).toBe('EveningDINNERNothing yet');
    expect(within(screen.getByTestId('food-day-page')).getByText('Carbs 40 of 230 g. Fat 10 of 70 g.')).toBeTruthy();
    expect(screen.getByLabelText("Water, 67 of 100 ounces. Show this day's water")).toBeTruthy();
    // No now line, and nothing about a usual day to come.
    expect(there('food-day-now')).toEqual([]);
    expect(says(/After a few days/, 'Log what you eat today')).toEqual([]);
  });

  it('"Add" at the end of the line and "Enter manually" log to yesterday', async () => {
    await open(yesterday);
    await fireEvent.press(await screen.findByRole('button', { name: 'Add' }));
    expect(screen.getByTestId('food-search-sheet')).toBeTruthy();
    expect(await logOats()).toMatchObject({ date: yesterday, meal_type: 'dinner', food_item_id: 'oats' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Enter manually' }));
    await fireEvent.changeText(screen.getByPlaceholderText('Food name'), 'Tomato soup');
    for (const number of screen.getAllByPlaceholderText('0')) await fireEvent.changeText(number, '10');
    await fireEvent.press(screen.getByTestId('manual-log-food'));
    await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(2));
    expect(mockLog.mock.calls[1][0]).toMatchObject({ date: yesterday });
  });

  it('a photo of yesterday\'s meal, and of a food in no meal, stand beside them as today\'s do (FOOD-PHOTO-M)', async () => {
    const photo = (name: string) => ({ photo: { url: `https://storage.example.test/${name}.jpg`, width: 3024, height: 4032, expires_at: new Date(Date.now() + 15 * 60000).toISOString() } });
    days = { [yesterday]: [entry(yesterday, 'breakfast', 'Greek yogurt with berries', 220, 20, '08:05', undefined, photo('k1')), entry(yesterday, 'snack', 'Flat white', 120, 8, '10:15', undefined, photo('k2'))] };
    await open(yesterday);
    expect(screen.getByRole('button', { name: 'Photo of Breakfast. Opens large' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Photo of Flat white. Opens large' })).toBeTruthy();
    expect(screen.getAllByTestId('meal-photo-image', H).map((i) => i.props.source.uri)).toEqual(['k1', 'k2'].map((x) => `https://storage.example.test/${x}.jpg`));
  });

  it('nothing logged: every meal says "Nothing yet" and opens the search for that meal and that day', async () => {
    days = {};
    await open(yesterday);
    chosenLook();
    expect(screen.getAllByText('Nothing yet')).toHaveLength(3);
    expect(screen.getByText('2,200 kcal and 165 g protein left.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('food-day-first-lunch'));
    expect(screen.getByTestId('food-search-title')).toHaveTextContent('Add to Lunch');
    expect(await logOats()).toMatchObject({ date: yesterday, meal_type: 'lunch' });
  });

  it('over the target: no word calls it today\'s', async () => {
    days = { [yesterday]: [entry(yesterday, 'dinner', 'Lasagna', 2380, 96, '19:00')] };
    await open(yesterday);
    expect(screen.getByText('180 kcal above the target. Protein 96 of 165 g.')).toBeTruthy();
    expect(says(/today/i)).toEqual([]);
  });

  it('with no target the day still says what was eaten, as the older page did', async () => {
    mockTargets = null;
    await open(yesterday);
    expect(screen.getByText('370 kcal and 50 g protein eaten.')).toBeTruthy();
    expect(screen.getByText('Carbs 40 g. Fat 10 g.')).toBeTruthy();
  });

  it('a food written down the next morning has no time of that day: its meal\'s word stands there, in its place', async () => {
    days = { [yesterday]: [...twoMeals(yesterday), entry(yesterday, 'dinner', 'Salmon and potatoes', 640, 42, `${today}T07:30:00`)] };
    await open(yesterday);
    expect(words(screen.getByTestId('food-day-first-dinner'))).toBe(`EveningDINNER 640${NB}KCALSalmon and potatoes`);
    expect(page().indexOf('LUNCH')).toBeLessThan(page().indexOf('DINNER'));
    expect(says('7:30 am')).toEqual([]);
  });

  it('an afternoon snack stands before the dinner, eaten or not: a meal with no time is in its own part of the day', async () => {
    const snack = entry(yesterday, 'snack', 'Flat white', 120, 8, '15:10');
    const inOrder = () => ['LUNCH', '3:10 pm', 'Evening'].map((w) => page().indexOf(w));
    days = { [yesterday]: [...twoMeals(yesterday), snack] };
    await open(yesterday);
    expect(words(screen.getByTestId('food-day-first-dinner'))).toBe('EveningDINNERNothing yet');
    expect(inOrder()).toEqual([...inOrder()].sort((a, b) => a - b));
    // The dinner is written down this morning.
    days[yesterday].push(entry(yesterday, 'dinner', 'Salmon and potatoes', 640, 42, `${today}T07:30:00`));
    await act(() => useClientStore.getState().loadDayData('client', yesterday));
    await waitFor(() => expect(page()).toContain('Salmon and potatoes'));
    expect(inOrder()).not.toContain(-1);
    expect(inOrder()).toEqual([...inOrder()].sort((a, b) => a - b));
  });
});

it('tomorrow opens on the same page and takes a food', async () => {
  days = {};
  await open();
  await fireEvent.press(await screen.findByLabelText('Next day'));
  expect(await screen.findByText('Food log')).toBeTruthy();
  chosenLook();
  await fireEvent.press(screen.getByTestId('food-day-first-breakfast'));
  expect(await logOats()).toMatchObject({ date: tomorrow, meal_type: 'breakfast' });
});

it('before the phone has read who is signed in, the day waits as its skeleton: never the older page, and nothing read for nobody', async () => {
  mockUser = null;
  useClientStore.getState().setSelectedDate(today);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => <QueryClientProvider client={client}><LogScreen /></QueryClientProvider>;
  const view = await render(tree());
  expect(there('food-log-page', 'food-day-loading')).toEqual(['food-day-loading']);
  expect([mockGet.mock.calls, mockDaily.mock.calls]).toEqual([[], []]);
  mockUser = { id: 'client' };
  await view.rerender(tree());
  expect(await screen.findByText('Log what you eat today')).toBeTruthy();
  chosenLook();
});

describe('the day did not load', () => {
  it.each([['today', today], ['yesterday', yesterday]])('%s: the message once with "Try again", every way to log, no meals and no numbers', async (_what, date) => {
    down.add(date);
    days = { [date]: twoMeals(date) };
    await open(date);
    expect(await screen.findByTestId('log-day-data-error')).toBeTruthy();
    chosenLook();
    expect(screen.getAllByText(DAY_MESSAGE)).toHaveLength(1);
    expect(words(screen.getByTestId('food-day-masthead'))).toMatch(/Food log$/);
    expect([/Nothing yet/, /left/, /KCAL/i, /Carbs/, /No target/, /After a few days/].filter((x) => x.test(page()))).toEqual([]);
    expect(there('water-row', 'food-day-now', 'food-day-add', 'food-day-end')).toEqual([]);
    expect(screen.getByTestId('food-day-first-search')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Enter manually' }));
    expect(screen.getByPlaceholderText('Food name')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close food search'));
    // Try again reads the day again.
    down.clear();
    const before = mockDaily.mock.calls.filter(([d]) => d === date).length;
    await fireEvent.press(screen.getByTestId('log-day-data-error-retry'));
    expect(await screen.findByText('Greek yogurt with berries')).toBeTruthy();
    expect(mockDaily.mock.calls.filter(([d]) => d === date)).toHaveLength(before + 1);
    expect(says(DAY_MESSAGE)).toEqual([]);
  });

  it('with the coach\'s plan down too (no connection): one message, the day\'s; the plan\'s comes once the day is read', async () => {
    mockUser = { id: 'client', coach_id: 'coach' };
    planned = true;
    planDown = true;
    down.add(today);
    await open();
    expect(await screen.findByText(DAY_MESSAGE)).toBeTruthy();
    await waitFor(() => expect(mockGet.mock.calls.some(([u]) => String(u).startsWith('/me/meal-plan/today'))).toBe(true));
    expect(says(PLAN_MESSAGE)).toEqual([]);
    expect(screen.getAllByText('Try again')).toHaveLength(1);
    down.clear();
    await fireEvent.press(screen.getByTestId('log-day-data-error-retry'));
    expect(await screen.findByText(PLAN_MESSAGE)).toBeTruthy();
    expect(says(DAY_MESSAGE)).toEqual([]);
  });

  it('a food saved offline on that day stays to be seen, with its line, and no meal is called empty', async () => {
    mockQueue = [{ id: 'pfl_1', kind: 'search', foodItemId: 'oats', createdAt: Date.parse(`${yesterday}T08:00:00`), shown: { name: 'Rolled oats', calories: 150, protein_g: 5, carbs_g: 27, fat_g: 3 },
      log: { date: yesterday, meal_type: 'breakfast', quantity_multiplier: 1 } }];
    down.add(yesterday);
    await open(yesterday);
    const row = await screen.findByTestId('food-day-first-breakfast');
    expect(within(row).getByText('Rolled oats')).toBeTruthy();
    expect(within(row).getByText('Saved offline. Rolled oats will sync when you reconnect.')).toBeTruthy();
    chosenLook();
    expect(says('Nothing yet')).toEqual([]);
    expect(words(row)).not.toMatch(/KCAL/);
    expect(row.props.accessibilityLabel).not.toMatch(/kcal/);
  });
});

describe('a day already on screen keeps its page when something goes wrong', () => {
  it('a refresh that fails, and a glass that was not saved: the message above the same meals and numbers', async () => {
    await open(yesterday);
    down.add(yesterday);
    await act(async () => { await useClientStore.getState().refreshShownDay('client', yesterday); });
    expect(screen.getAllByText(DAY_MESSAGE)).toHaveLength(1);
    chosenLook();
    expect(screen.getByText('Greek yogurt with berries')).toBeTruthy();
    expect(screen.getByText('1,830 kcal and 115 g protein left.')).toBeTruthy();
    down.clear();
    await fireEvent.press(screen.getByTestId('log-day-data-error-retry'));
    await waitFor(() => expect(there('log-day-data-error')).toEqual([]));
    mockWater.mockRejectedValueOnce(noAnswer());
    await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
    expect(await screen.findByText('8 oz of water was not saved. Check the connection, then add it again.')).toBeTruthy();
    chosenLook();
    expect(screen.getByLabelText(/^Water, 67 of 100 ounces\./)).toBeTruthy();
  });

  it('the coach\'s plan stays too', async () => {
    mockUser = { id: 'client', coach_id: 'coach' };
    planned = true;
    await open();
    expect(await screen.findByText("Sam's plan for today")).toBeTruthy();
    down.add(today);
    await act(async () => { await useClientStore.getState().refreshShownDay('client', today); });
    expect(screen.getAllByText(DAY_MESSAGE)).toHaveLength(1);
    expect(screen.getByText("Sam's plan for today")).toBeTruthy();
    expect(screen.getByTestId('food-day-card')).toBeTruthy();
  });
});

describe('the plan did not load', () => {
  it.each([['today', today, 'Log what you eat today'], ['yesterday', yesterday, 'Food log']])('%s: the message and the meals of the day together; "Try again" brings the plan', async (_what, date, title) => {
    mockUser = { id: 'client', coach_id: 'coach' };
    planned = true;
    planDown = true;
    days = { [date]: twoMeals(date) };
    await open(date);
    expect(await screen.findByTestId('food-day-plan-error')).toBeTruthy();
    chosenLook();
    expect(screen.getAllByText(PLAN_MESSAGE)).toHaveLength(1);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText('Greek yogurt with berries')).toBeTruthy();
    expect(screen.getByText('Carbs 40 of 230 g. Fat 10 of 70 g.')).toBeTruthy();
    // This client has a coach's plan: the page does not speak of a usual day, and the message stands over the buttons.
    expect(says(/After a few days/)).toEqual([]);
    expect(page().indexOf(PLAN_MESSAGE)).toBeLessThan(page().indexOf('Enter manually'));
    planDown = false;
    await fireEvent.press(screen.getByTestId('food-day-plan-error-retry'));
    expect(await screen.findByText(date === today ? "Sam's plan for today" : "Sam's plan")).toBeTruthy();
    expect(says(PLAN_MESSAGE)).toEqual([]);
  });
});

describe('the day\'s carbs and fat', () => {
  const LINE = 'Carbs 40 of 230 g. Fat 10 of 70 g.';
  const plan = () => { mockUser = { id: 'client', coach_id: 'coach' }; planned = true; };
  /** The same two foods, logged for the usual meals of the week before. */
  const usual = () => {
    const week = [1, 2, 3].map((i) => addDays(today, -i));
    days = Object.fromEntries([today, ...week].map((d) => [d, twoMeals(d).map((e) => ({ ...e, fills_usual_meal: true }))]));
  };
  const first = () => { days = { [today]: twoMeals(today) }; };

  it.each([['first day', first, 'Log what you eat today'], ['usual day', usual, 'Your usual day'], ['plan day', plan, "Sam's plan for today"]])(
    'a %s: one line under the last meal and over the water', async (_what, set, title) => {
      days = { [today]: twoMeals(today) };
      set();
      await open();
      expect(await screen.findByText(title)).toBeTruthy();
      expect(within(screen.getByTestId('food-day-page')).getAllByText(LINE)).toHaveLength(1);
      expect(page().lastIndexOf('KCAL')).toBeLessThan(page().indexOf(LINE));
      expect(page().indexOf(LINE)).toBeLessThan(page().indexOf('Water67 of 100 oz'));
    });

  it.each([['first day', first], ['plan day', plan]])('a %s without targets: the two amounts alone', async (_what, set) => {
    days = { [today]: twoMeals(today) };
    set();
    mockTargets = null;
    await open();
    expect(await screen.findByText('Carbs 40 g. Fat 10 g.')).toBeTruthy();
  });

  it.each([['first day', first], ['plan day', plan]])('a %s in the lighter start: no line, and yesterday keeps its "Add"', async (_what, set) => {
    days = { [today]: twoMeals(today), [yesterday]: twoMeals(yesterday) };
    set();
    mockMode = 'simple';
    await open();
    expect(says(/Carbs/)).toEqual([]);
    await fireEvent.press(screen.getByLabelText('Previous day'));
    expect(await screen.findByRole('button', { name: 'Add' })).toBeTruthy();
    expect(says(/Carbs/)).toEqual([]);
  });

  it.each([['today', today, "Loading today's meals"], ['yesterday', yesterday, "Loading this day's meals"]])('no line while %s is still being read, and its rest says so for its own day', async (_what, date, spoken) => {
    mockDaily.mockReturnValue(new Promise(() => {}));
    useClientStore.getState().setSelectedDate(date);
    await render(<QueryClientProvider client={new QueryClient()}><LogScreen /></QueryClientProvider>);
    expect(screen.getByTestId('food-day-loading').props.accessibilityLabel).toBe(spoken);
    expect(says(/Carbs/)).toEqual([]);
  });
});
