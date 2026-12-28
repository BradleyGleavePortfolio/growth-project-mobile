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
jest.setTimeout(120000);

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
  readSent: async () => [], readWaterWeight: async () => ({ queue: mockWaterQueue, sent: [] }) }));
let mockWaterQueue: unknown[] = [];
const mockGet = jest.fn();
const mockDaily = jest.fn();
const mockLog = jest.fn();
const mockWater = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockWaterDaily = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn(async () => ({ data: { id: 'made' } })) },
  logApi: { getDaily: (...a: unknown[]) => mockDaily(...a), logFood: (...a: unknown[]) => mockLog(...a), updateEntry: (...a: unknown[]) => mockUpdate(...a), deleteEntry: (...a: unknown[]) => mockDelete(...a) },
  waterApi: { getDaily: (...a: unknown[]) => mockWaterDaily(...a), log: (...a: unknown[]) => mockWater(...a), deleteEntry: jest.fn() },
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
  mockWaterQueue = [];
  glasses = {};
  mockWaterDaily.mockImplementation(async (date: string) => { const logs = glasses[date] ?? []; return { data: { total_ml: logs.reduce((t, g) => t + g.amount_ml, 0), logs } }; });
  // As backend main and live store it (src/water/water.service.ts:19): the glass's logged_at is midnight UTC of its day.
  mockWater.mockImplementation(async (d: { amount_ml: number; date: string }) => { const g = { id: `g${Math.random()}`, amount_ml: d.amount_ml, logged_at: new Date(d.date).toISOString() }; (glasses[d.date] ??= []).push(g); return { data: g }; });
  // A server that keeps what it is told; a food's logged_at is the moment of the write (schema default now()).
  mockLog.mockImplementation(async (d: { date: string; meal_type: string; food_item_id: string; quantity_multiplier: number }) => { const e = { ...entry(d.date, d.meal_type, 'Rolled oats', 379, 13, new Date().toISOString()), id: 'made-1', quantity_multiplier: d.quantity_multiplier, original_quantity: 1, original_unit: 'serving' }; (days[d.date] ??= []).push(e as never); return { data: e }; });
  mockUpdate.mockImplementation(async (id: string, d: object) => { for (const k of Object.keys(days)) days[k] = days[k].map((e) => ((e as unknown as { id: string }).id === id ? { ...e, ...d } : e)); return { data: {} }; });
  mockDelete.mockImplementation(async (id: string) => { for (const k of Object.keys(days)) days[k] = days[k].filter((e) => (e as unknown as { id: string }).id !== id); return { data: {} }; });
  useClientStore.getState().reset();
});
let glasses: Record<string, { id: string; amount_ml: number; logged_at: string }[]> = {};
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


const refusedGlass = (date: string) => ({ id: 'pwq_1', kind: 'water', createdAt: Date.now() - 3 * 3600e3, parkedAt: Date.now() - 2 * 3600e3, log: { date, amount_ml: 473 } });
const row = () => words(screen.getByTestId('water-row')).replace(/\u00A0/g, ' ');

describe('LO: a refused glass, with the time the server really gives a glass', () => {
  it.each([['today', today], ['yesterday', yesterday]])('%s: the next saved glass brings the total back', async (_w, date) => {
    mockWaterQueue = [refusedGlass(date)];
    await open(date);
    await waitFor(() => expect(row()).toContain("Couldn't log water"));
    await fireEvent.press(screen.getByLabelText('Add 16 ounces of water'));
    await waitFor(() => expect(mockWater).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(row()).toBe('Water16 of 100 oz+ 8 oz+ 16 oz');
  });
  it('and the page opened again later', async () => {
    mockWaterQueue = [refusedGlass(today)];
    glasses = { [today]: [{ id: 'g1', amount_ml: 473, logged_at: `${today}T00:00:00.000Z` }, { id: 'g2', amount_ml: 473, logged_at: `${today}T00:00:00.000Z` }] };
    await open();
    await waitFor(() => expect(row()).toContain('of 100 oz'));
  });
});

describe('LO: a client\'s evening', () => {
  it('forgot yesterday\'s dinner: adds it, corrects it, moves it, deletes it; it is on yesterday all the time', async () => {
    await open();
    await fireEvent.press(await screen.findByLabelText('Previous day'));
    await fireEvent.press(await screen.findByTestId('food-day-first-dinner'));
    expect(screen.getByTestId('food-search-title')).toHaveTextContent('Add to Dinner');
    expect(await logOats()).toMatchObject({ date: yesterday, meal_type: 'dinner' });
    await waitFor(() => expect(words(screen.getByTestId('food-day-first-dinner'))).toContain('Rolled oats'));
    const one = words(screen.getByTestId('food-day-first-dinner'));
    console.log('added:', one, '|', words(screen.getByTestId('food-day-masthead')), '|', page().match(/Carbs.*?Add/)?.[0]);
    expect(one.startsWith('Evening')).toBe(true);
    await fireEvent.press(screen.getByTestId('food-day-first-dinner'));
    await waitFor(() => expect(there('edit-log-save', 'edit-food-save').length + screen.queryAllByText(/Save/).length).toBeGreaterThan(0));
    const lunch = screen.queryAllByRole('radio', { name: 'Lunch' }).concat(screen.queryAllByRole('tab', { name: 'Lunch' }), screen.queryAllByRole('button', { name: 'Lunch' }));
    if (lunch[0]) await fireEvent.press(lunch[0]);
    await fireEvent.press(screen.getAllByText(/^Save/)[0]);
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    console.log('update:', JSON.stringify(mockUpdate.mock.calls[0]), 'lunch controls', lunch.length);
    await waitFor(() => expect(words(screen.getByTestId('food-day-first-dinner'))).toContain('Nothing yet'));
    expect(words(screen.getByTestId('food-day-first-lunch'))).toContain('Rolled oats');
    expect(words(screen.getByTestId('food-day-masthead'))).toContain('NOVEMBER 4');
    // Lunch has two foods now: the row opens to one line each, the food's own line opens the edit sheet, Delete takes it off.
    await fireEvent.press(screen.getByTestId('food-day-first-lunch'));
    await fireEvent.press(screen.getByLabelText(/^Rolled oats, /));
    await fireEvent.press((await screen.findAllByText(/^(Delete|Remove)/))[0]);
    const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2];
    await act(async () => { await buttons[1].onPress(); });
    await waitFor(() => expect(words(screen.getByTestId('food-day-first-lunch'))).not.toContain('Rolled oats'));
    console.log('after delete:', page());
    expect(mockDaily.mock.calls.filter(([d]) => d === yesterday).length).toBeGreaterThan(3);
    expect(days[today]).toBeUndefined();
    expect(days[yesterday]).toHaveLength(2);
  });

  it('then looks at tomorrow\'s plan and ticks a meal: it is on tomorrow', async () => {
    mockUser = { id: 'client', coach_id: 'coach' };
    planned = true;
    await open(yesterday);
    expect(await screen.findByText("Sam's plan")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Next day'));
    expect(await screen.findByText("Sam's plan for today")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Next day'));
    expect(await screen.findByText("Sam's plan")).toBeTruthy();
    expect(words(screen.getByTestId('food-day-masthead'))).toContain('FRIDAY, NOVEMBER 6');
    console.log('tomorrow:', page());
    await fireEvent.press(screen.getByTestId('food-day-primary'));
    await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(1));
    expect(mockLog.mock.calls[0][0]).toMatchObject({ date: tomorrow, meal_type: 'breakfast' });
  });

  it('water on yesterday and tomorrow lands there, from the row and from the card', async () => {
    await open(yesterday);
    await fireEvent.press(await screen.findByLabelText('Add 8 ounces of water'));
    await fireEvent.press(screen.getByLabelText('Add 16 ounces of water'));
    await waitFor(() => expect(mockWater).toHaveBeenCalledTimes(2));
    await fireEvent.press(screen.getByLabelText('Next day'));
    await waitFor(() => expect(screen.getByText('Log what you eat today')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Next day'));
    await waitFor(() => expect(screen.getByText('Food log')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
    await waitFor(() => expect(mockWater).toHaveBeenCalledTimes(3));
    expect(mockWater.mock.calls.map(([d]) => d.date)).toEqual([yesterday, yesterday, tomorrow]);
  });
});

describe('LO: midnight passes while the page stands open', () => {
  afterEach(() => jest.setSystemTime(new Date('2026-11-05T17:00:00')));
  it('opened on Thursday before midnight; at 00:05 the page says what, and where does a tap on Dinner go', async () => {
    jest.setSystemTime(new Date('2026-11-05T23:58:00'));
    days = { [today]: twoMeals(today) };
    await open();
    expect(await screen.findByText('Log what you eat today')).toBeTruthy();
    jest.setSystemTime(new Date('2026-11-06T00:05:00'));
    await act(async () => { useClientStore.setState({}); useClientStore.getState().showQueuedFoods([]); });
    console.log('after midnight, untouched:', page());
    await fireEvent.press(screen.getByTestId('food-day-first-dinner'));
    const sent = await logOats();
    console.log('dinner went to', sent.date);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    console.log('page now:', page());
    expect(['2026-11-05', '2026-11-06']).toContain(sent.date);
  });
  it('a chosen yesterday stays yesterday over midnight', async () => {
    jest.setSystemTime(new Date('2026-11-05T23:58:00'));
    await open(yesterday);
    jest.setSystemTime(new Date('2026-11-06T00:05:00'));
    await fireEvent.press(screen.getByTestId('food-day-first-dinner'));
    expect((await logOats()).date).toBe(yesterday);
  });
});

describe('LO: numbers and far days', () => {
  const T = TARGETS;
  it.each([
    ['only protein over', T, () => ({ [yesterday]: [entry(yesterday, 'dinner', 'Shake', 500, 200, '19:00')] }), yesterday],
    ['two foods in a meal, one snack', T, () => ({ [yesterday]: [...twoMeals(yesterday), entry(yesterday, 'lunch', 'Bread', 90, 3, '12:50'), entry(yesterday, 'snack', 'Almonds', 200, 6, '16:00')] }), yesterday],
    ['next year', T, () => ({}), '2027-12-31'],
  ])('%s', async (what, target, make, date) => {
    mockTargets = target as never; days = make() as never;
    await open(date as string);
    console.log(what, '=>', page());
    chosenLook();
  });
  it('a day that did not load: what does the portion sheet say is left', async () => {
    down.add(yesterday);
    days = { [yesterday]: [entry(yesterday, 'dinner', 'Lasagna', 2100, 96, '19:00')] };
    await open(yesterday);
    await screen.findByTestId('log-day-data-error');
    await fireEvent.press(screen.getByTestId('food-day-first-search'));
    await fireEvent.press(await screen.findByText('Rolled oats'));
    console.log('portion sheet on an unread day:', words(screen.queryByTestId('portion-after-plate') ?? 'no line'));
  });
});

describe('LO: a glass saved offline after the refused one, then sent', () => {
  it('says what', async () => {
    mockWaterQueue = [refusedGlass(today), { id: 'pwq_2', kind: 'water', createdAt: Date.now() - 1000, log: { date: today, amount_ml: 237 } }];
    glasses = {};
    const { waterApi } = jest.requireMock('../../../services/api');
    void waterApi;
    await open();
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    console.log('waiting after refused:', row());
    // The sync sent it: it leaves the phone and the server has it, at midnight UTC of its day.
    glasses = { [today]: [{ id: 'srv', amount_ml: 237, logged_at: `${today}T00:00:00.000Z` }] };
    mockWaterQueue = [mockWaterQueue[0]];
    await act(async () => { useClientStore.getState().showQueuedWaterWeight({ queue: mockWaterQueue as never, sent: [] }); await useClientStore.getState().refreshShownDay('client', today); });
    console.log('after the sync:', row());
  });
});

describe('LO: more', () => {
  it('says its zone', () => console.log('zone', new Intl.DateTimeFormat().resolvedOptions().timeZone, new Date('2026-11-05T17:00:00').toISOString()));
  it('today did not load, 5 pm: which meal the ways to log open for', async () => {
    down.add(today);
    await open(today);
    await screen.findByTestId('log-day-data-error');
    await fireEvent.press(screen.getByTestId('food-day-first-search'));
    console.log('unread day opens for:', words(screen.getByTestId('food-search-title')));
  });
  it('a dinner logged last night at 11 pm Pacific stands at its time, on its own day', async () => {
    days = { [yesterday]: [entry(yesterday, 'dinner', 'Pasta', 700, 20, new Date(`${yesterday}T23:10:00`).toISOString())] };
    await open(yesterday);
    expect(words(screen.getByTestId('food-day-first-dinner'))).toContain('11:10 pm');
  });
  it('a lost answer: the food is on yesterday once, the second tap carries the same key', async () => {
    await open(yesterday);
    await fireEvent.press(screen.getByTestId('food-day-first-dinner'));
    const real = mockLog.getMockImplementation() as (d: object) => Promise<unknown>;
    mockLog.mockImplementationOnce(async (d: object) => { await real(d); throw noAnswer(); });
    await fireEvent.press(await screen.findByText('Rolled oats'));
    await act(async () => { fireEvent.press(screen.getByTestId('quantity-log-food')); });
    await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(1));
    await act(async () => { fireEvent.press(screen.getByTestId('quantity-log-food')); });
    await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(2));
    const [a, b] = mockLog.mock.calls.map(([d]) => d);
    expect([a.date, b.date]).toEqual([yesterday, yesterday]);
    expect(a.client_uuid).toBeTruthy();
    expect(a.client_uuid).toBe(b.client_uuid);
  });
});
