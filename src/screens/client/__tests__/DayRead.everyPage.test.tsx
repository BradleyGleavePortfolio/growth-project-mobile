/**
 * DAY-READ-REST-M (after growth-project-mobile#1362): every page reads the day the same way, so a meal that is saved is never offered
 * again and no page says less than was eaten. The cases are the review's own of #1362 (T1, T2, T4 and T5 of the LS seat, C1 and the
 * follow-ups 1 to 4 of the LO seat), each red at 9167509a; the two "in between" cases hold what the mend of T2 must not break.
 *
 * Real pieces: the meal plan page, a plan meal's own page, the Kitchen with "Save a meal from today", Food this week, Macro targets, the
 * button, the save, the day store and the app's query client. The network is held: a call first ARRIVES (the server does it, a read takes
 * its picture there) and its answer LANDS later, or is lost. Names are fictional.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClientProvider, dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query';
import ClientDailyMealPlanScreen from '../ClientDailyMealPlanScreen';
import ClientMacrosScreen from '../ClientMacrosScreen';
import PlanMealScreen from '../mealplan/PlanMealScreen';
import KitchenScreen from '../kitchen/KitchenScreen';
import FoodWeekScreen from '../foodweek/FoodWeekScreen';
import { queryClient, serializePersistedClient } from '../../../services/queryClient';
import { foodApi, logApi } from '../../../services/api';
import { useClientStore } from '../../../store/clientStore';
import { drawn } from '../../../testSupport/answers';
import { getTodayString } from '../../../utils/date';

const mockDay = getTodayString();
const tmpl = (id: string, name: string, kcal: number, p: number, c: number, f: number) => ({
  id, coach_id: 'coach', name, description: null, calories_kcal: kcal, protein_g: p, carbs_g: c, fats_g: f,
  fiber_g: null, items: null, created_at: '2026-10-01', archived_at: null,
});
const mockPlan = {
  date: mockDay,
  assignments: [{
    id: 'a1', daily_meal_plan_id: 'dp', client_id: 'client', assigned_by_coach_id: 'coach', starts_on: '2026-10-01', ends_on: null, created_at: '2026-10-01',
    daily_meal_plan: { id: 'dp', coach_id: 'coach', name: 'Weekday plan', notes: null, created_at: '2026-10-01', archived_at: null,
      slots: [
        { id: 's-bre', daily_meal_plan_id: 'dp', meal_template_id: 'm-bre', slot_label: 'breakfast', order: 0, time_of_day: null, meal_template: tmpl('m-bre', 'Overnight oats', 420, 24, 55, 12) },
        { id: 's-lun', daily_meal_plan_id: 'dp', meal_template_id: 'm-lun', slot_label: 'lunch', order: 1, time_of_day: null, meal_template: tmpl('m-lun', 'Chicken salad', 520, 42, 30, 22) },
      ] },
  }],
  changes_today: [],
};
const mockTarget = { id: 't1', client_id: 'client', coach_id: 'coach', calories_kcal: 2000, protein_g: 150, carbs_g: 200,
  fats_g: 60, fiber_g: 30, notes: null, effective_from: '2026-10-01', macro_display_mode: 'full' };

type Food = { id: string; name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; nutrient_basis: string; serving_size_grams: number };
type Entry = { id: string; date: string; food_item_id: string; user_id: string; meal_type: string; quantity_multiplier: number; original_quantity?: number;
  original_unit?: string; logged_at: string; plan_slot_id: string | null; client_uuid?: string; food_item: Food };
const server = { foods: new Map<string, Food>(), entries: [] as Entry[] };
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', isAxiosError: true });

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: Object.fromEntries(Object.keys(real.featureFlags).map((k) => [k, true])) };
});
const mockPhone = { online: true, queue: [] as unknown[] };
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  const Door = R.createContext(undefined);
  const nav = { navigate: jest.fn(), goBack: jest.fn(), getParent: () => null, isFocused: () => true, addListener: () => () => undefined };
  return {
    ...jest.requireActual('@react-navigation/native'), Door, useNavigation: () => nav, useRoute: () => ({ params: R.useContext(Door) }), useIsFocused: () => true,
    useFocusEffect: (cb: () => void | (() => void)) => { R.useEffect(cb, [cb]); },
  };
});
const { Door } = jest.requireMock<{ Door: React.Context<unknown> }>('@react-navigation/native');
const mockUser = { id: 'client', coach_id: 'coach' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacros', () => ({
  useCurrentMacrosForSelf: () => ({ data: mockTarget, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full', reportMacroDisplay: jest.fn() }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({
    data: url.startsWith('/me/meal-plan/today') ? mockPlan : url === '/v1/clients/me/coach' ? { id: 'coach', name: 'Maya Brooks' } : [],
  })) },
  foodApi: { search: jest.fn(() => new Promise(() => undefined)), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn(), getWeekly: jest.fn(async () => ({ data: [] })) },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 0, logs: [] } })), log: jest.fn(), deleteEntry: jest.fn() },
  listsApi: { bulkAdd: jest.fn(), getList: jest.fn(async () => ({ data: [] })) },
  recipesApi: { getById: jest.fn(), list: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('../../../services/foodLogQueue', () => ({
  ...jest.requireActual('../../../services/foodLogQueue'), readQueue: async () => [...mockPhone.queue], readSent: async () => [], getQueueLength: async () => mockPhone.queue.length,
  readWaterWeight: async () => ({ queue: [], sent: [] }), flush: async () => ({ flushed: 0, remaining: 0, parked: 0, days: [] }),
  enqueue: async (item: object, id: string) => { mockPhone.queue.push({ ...item, id, createdAt: Date.now() }); },
}));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

type Call = { kind: 'read' | 'save' | 'remove'; run: () => unknown; out?: { v: unknown }; ok: (v: unknown) => void; no: (e: Error) => void };
let net: Call[] = [];
const send = (kind: Call['kind'], run: () => unknown) => new Promise<unknown>((ok, no) => { net.push({ kind, run, ok, no }); });
/** The server does it now; what it answers is on its way. */
const arrive = (c: Call) => { c.out ??= { v: c.run() }; return c; };
const rest = async () => { await act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); }); await drawn(queryClient); };
const land = async (c: Call) => { net = net.filter((x) => x !== c); arrive(c); await act(async () => { c.ok(c.out!.v); }); await rest(); };
const lose = async (c: Call) => { net = net.filter((x) => x !== c); await act(async () => { c.no(lost()); }); await rest(); };
const out = (kind: Call['kind']) => net.filter((c) => c.kind === kind).at(-1)!;
const reads = () => net.filter((c) => c.kind === 'read');
/** Every read that is out, and the ones asked because of it, gets its answer, or none of them does. */
const allReads = async (how: typeof land, but?: Call) => { for (let c; (c = reads().find((x) => x !== but));) await how(c); };

const PAGES = {
  plan: <ClientDailyMealPlanScreen />, meal: <PlanMealScreen />, kitchen: <KitchenScreen />, week: <FoodWeekScreen />, macros: <ClientMacrosScreen />,
};
type Page = keyof typeof PAGES;
let show: (...pages: Page[]) => Promise<void>;
function App({ first }: { first: Page[] }) {
  const [pages, set] = React.useState(first);
  show = async (...next) => { await act(async () => { set(next); }); await rest(); };
  return (
    <QueryClientProvider client={queryClient}>
      {pages.map((p) => <Door.Provider key={p} value={p === 'meal' ? { date: mockDay, slotId: 's-bre' } : undefined}><View testID={p}>{PAGES[p]}</View></Door.Provider>)}
    </QueryClientProvider>
  );
}
const open = async (...first: Page[]) => { await render(<App first={first} />); await rest(); };
const on = (p: Page) => within(screen.getByTestId(p));
const OATS = 'Log this meal: Overnight oats';
const tap = async (p: Page, label = OATS) => { await act(async () => { fireEvent.press(on(p).getByLabelText(label)); }); await rest(); };
/** The meal's mark on the plan page is filled: its fill is its ring's color (planStyleC TimelineRow). */
const eaten = (slot = 's-bre') => {
  const st = StyleSheet.flatten(on('plan').getByTestId(`daily-meal-plan-mark-${slot}`, { includeHiddenElements: true }).props.style);
  return st.backgroundColor === st.borderColor;
};
const next = () => within(on('plan').getByTestId('daily-meal-plan-next-card'));
const rows = () => server.entries.filter((e) => e.plan_slot_id === 's-bre');
const store = () => useClientStore.getState();
const eatenBefore = (): Entry => ({ id: 'old', date: mockDay, food_item_id: 'oats', user_id: 'client', meal_type: 'breakfast', quantity_multiplier: 1,
  original_quantity: 1, original_unit: 'serving', logged_at: `${mockDay}T08:00:00Z`, plan_slot_id: 's-bre',
  food_item: { id: 'oats', name: 'Overnight oats', calories: 420, protein_g: 24, carbs_g: 55, fat_g: 12, nutrient_basis: 'PER_SERVING', serving_size_grams: 0 } });

const defaults = queryClient.getDefaultOptions();
beforeEach(() => {
  jest.clearAllMocks();
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retry: false } });
  queryClient.clear();
  store().reset();
  net = [];
  Object.assign(mockPhone, { online: true, queue: [] });
  server.foods.clear();
  server.entries = [];
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let n = 0;
  jest.mocked(foodApi.create).mockImplementation((async (food: Omit<Food, 'id'>) => {
    n += 1;
    server.foods.set(`food-${n}`, { ...food, id: `food-${n}` });
    return { data: { id: `food-${n}` } };
  }) as unknown as typeof foodApi.create);
  // As the server does: one row for one key, whose second send answers the row it holds.
  jest.mocked(logApi.logFood).mockImplementation(((log: Omit<Entry, 'id' | 'user_id' | 'food_item' | 'logged_at'>) => send('save', () => {
    const had = server.entries.find((e) => e.client_uuid === log.client_uuid);
    if (had) return { data: { ...had } };
    n += 1;
    const entry = { ...log, id: `e${n}`, user_id: 'client', logged_at: `${mockDay}T12:00:00Z`, plan_slot_id: log.plan_slot_id ?? null, food_item: server.foods.get(log.food_item_id)! };
    server.entries.push(entry);
    return { data: { ...entry } };
  })) as unknown as typeof logApi.logFood);
  jest.mocked(logApi.deleteEntry).mockImplementation(((id: string) => send('remove', () => {
    server.entries = server.entries.filter((e) => e.id !== id);
    return { data: {} };
  })) as unknown as typeof logApi.deleteEntry);
  jest.mocked(logApi.getDaily).mockImplementation(((date: string) => send('read', () => {
    const entries = server.entries.filter((e) => e.date === date).map((e) => ({ ...e }));
    const sum = (k: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') => entries.reduce((t, e) => t + e.food_item[k] * e.quantity_multiplier, 0);
    return { data: { entries, total_calories: sum('calories'), total_protein_g: sum('protein_g'), total_carbs_g: sum('carbs_g'), total_fat_g: sum('fat_g') } };
  })) as unknown as typeof logApi.getDaily);
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  queryClient.clear();
  queryClient.setDefaultOptions(defaults);
});
/** The Food page's Remove of the breakfast, taken by the server; the day is read again. */
const takeOut = async () => {
  const [row] = rows();
  server.entries = server.entries.filter((e) => e !== row);
  await act(async () => { store().removeFoodLogLocally(row.id); void store().refreshShownDay('client', mockDay, true); });
  await allReads(land);
  expect(eaten()).toBe(false);
};
/** Breakfast is eaten on the plan page and saved, and no read after it gets an answer. */
const eatAndLoseTheReads = async () => { await tap('plan'); await land(out('save')); await allReads(lose); };

describe('one reader: the first read of the day is the one of another page, was asked before the save, and lands last', () => {
  it.each(['kitchen', 'week'] as const)('%s: the meal stays eaten, with its Undo, and is not offered again', async (page) => {
    await open(page);
    const early = arrive(reads().at(-1)!);
    for (const c of reads().filter((x) => x !== early)) await land(c); // Food this week reads its six other days
    await show(page, 'plan');
    await tap('plan');
    await land(out('save'));
    await allReads(land, early);
    expect(eaten()).toBe(true);
    await land(early);
    await allReads(land);
    expect(eaten()).toBe(true);
    expect(on('plan').getByText('Undo')).toBeTruthy();
    expect(next().getByLabelText('Log this meal: Chicken salad')).toBeTruthy();
    expect(rows()).toHaveLength(1);
  });
});

describe('the save is answered and no read after it is: every page says what was eaten', () => {
  it('the Kitchen has lunch up next, Food this week counts the meal, Macro targets its numbers', async () => {
    await open('plan', 'kitchen', 'week', 'macros');
    await allReads(land);
    expect(on('kitchen').getByTestId('kitchen-plan-card')).toHaveTextContent(/Overnight oats/);
    expect(on('macros').getByText('0 kcal eaten today')).toBeTruthy();
    await eatAndLoseTheReads();
    expect(eaten()).toBe(true);
    expect(on('kitchen').getByTestId('kitchen-plan-card')).toHaveTextContent(/Chicken salad/);
    expect(on('week').getAllByTestId('food-week-dot-done', { includeHiddenElements: true })).toHaveLength(1);
    expect(on('macros').getByText('420 kcal eaten today')).toBeTruthy();
    expect(on('macros').getByText(/^24g eaten/)).toBeTruthy();
  });

  it('"Save a meal from today" lists the food just eaten, once, and can save it', async () => {
    server.entries.push({ ...eatenBefore(), plan_slot_id: null, id: 'early', food_item: { ...eatenBefore().food_item, name: 'Banana', calories: 90 } });
    await open('plan', 'kitchen');
    await allReads(land);
    await eatAndLoseTheReads();
    await act(async () => { fireEvent.press(on('kitchen').getByTestId('kitchen-save-way')); });
    await allReads(lose);
    expect(screen.getAllByTestId(/^save-food-/).map((f) => f.props.accessibilityLabel)).toEqual(['Banana, 1 serving, 90 kcal', 'Overnight oats, 1 serving, 420 kcal']);
    expect(screen.getAllByTestId(/^save-food-/)[1].props.accessibilityState.disabled).toBe(false);
  });

  it('the app is closed and opened again with no signal: the meal is eaten, and one taken out before stays out', async () => {
    await open('plan');
    await allReads(land);
    const reopened = async () => {
      const file = serializePersistedClient({ timestamp: Date.now(), buster: '', clientState: dehydrate(queryClient, { shouldDehydrateQuery: (q) => q.state.status !== 'pending' }) }); // queryClient.ts hasAnswer
      await cleanup();
      queryClient.clear();
      store().reset();
      hydrate(queryClient, (JSON.parse(file) as { clientState: DehydratedState }).clientState);
      await open('plan');
      await act(async () => { void queryClient.invalidateQueries({ queryKey: ['food', 'log'] }); });
      await allReads(lose);
    };
    await eatAndLoseTheReads();
    await reopened();
    expect(eaten()).toBe(true);
    expect(on('plan').getByText('1,580 kcal and 126 g protein left.')).toBeTruthy();
    await act(async () => { store().removeFoodLogLocally(rows()[0].id); void store().refreshShownDay('client', mockDay, true); }); // the Food page's Remove, taken by the server
    await allReads(lose);
    await reopened();
    expect(eaten()).toBe(false);
    expect(on('plan').getByText('2,000 kcal and 150 g protein left.')).toBeTruthy();
  });
});

describe('the first read of the day is overtaken by a save, and the one asked again is lost', () => {
  it('what it held stands, with the meal just saved; a later read of the Food page takes its place', async () => {
    server.entries.push(eatenBefore());
    await open('plan');
    const early = arrive(reads()[0]);
    await tap('plan', 'Log this meal: Chicken salad');
    await land(out('save'));
    await allReads(lose, early);
    await land(early);
    await allReads(lose);
    expect([eaten(), eaten('s-lun')]).toEqual([true, true]);
    expect(on('plan').getByText('1,060 kcal and 84 g protein left.')).toBeTruthy();
  });

  it.each(['after', 'before'])('a read of the Food page that began in between and lands %s it: the meal stays eaten', async (order) => {
    await open('plan');
    const early = arrive(reads()[0]);
    await tap('plan');
    await land(out('save'));
    const foodPage = arrive(reads().find((c) => c !== early)!);
    if (order === 'before') await land(foodPage);
    await land(early);
    await allReads(lose, foodPage);
    expect(eaten()).toBe(true);
    if (order === 'after') await land(foodPage);
    await allReads(lose);
    expect(store().answeredFoods).toEqual([]);
    expect(eaten()).toBe(true);
    expect(rows()).toHaveLength(1);
  });
});

describe('a save that is still on its way', () => {
  it.each([['the meal\'s own page is opened over it', 'meal', ['plan', 'meal']], ['the plan page is left and opened again', 'plan', ['plan']]] as Array<[string, Page, Page[]]>)(
    '%s, the meal is tapped there: one save, one row, and both say so', async (_what, page, pages) => {
      await open('plan');
      await allReads(land);
      await tap('plan');
      await show();
      await show(...pages);
      await allReads(land);
      await tap(page);
      expect(net.filter((c) => c.kind === 'save')).toHaveLength(2);
      while (net.length) await land(net[0]);
      expect(rows()).toHaveLength(1);
      expect(on(page).getByText("Added to today's breakfast.")).toBeTruthy();
      expect(eaten()).toBe(true);
      // The answer is known: nothing is left to tap under the eaten meal. Taken out on the Food page it is open again, and eaten then
      // it is a save of its own.
      const first = rows()[0];
      await show();
      await show('plan');
      await allReads(land);
      expect(on('plan').queryByLabelText(OATS)).toBeNull();
      await takeOut();
      await tap('plan');
      while (net.length) await land(net[0]);
      expect(rows()).toHaveLength(1);
      expect(rows()[0].client_uuid).not.toBe(first.client_uuid);
    });
});

it('the line under the button goes once the meal is eaten: a save whose answer was lost, and an Undo before the meal is eaten on the Food page', async () => {
  await open('plan');
  await allReads(land);
  await tap('plan');
  await lose(arrive(out('save'))); // the server has it
  expect(on('plan').getByText(/^The service could not be reached/)).toBeTruthy();
  const readAgain = async () => { await act(async () => { void store().refreshShownDay('client', mockDay, true); }); await allReads(land); };
  await readAgain();
  expect(on('plan').getByText('Logged as planned')).toBeTruthy();
  expect(on('plan').queryByText(/^The service could not be reached/)).toBeNull();
  await takeOut();
  await tap('plan');
  await land(out('save'));
  await allReads(land);
  await tap('plan', "Undo, remove Overnight oats from today's food log");
  await land(out('remove'));
  await allReads(land);
  expect(on('plan').getByText("Removed from today's breakfast.")).toBeTruthy();
  expect(on('plan').getByLabelText(OATS)).toBeTruthy();
  server.entries.push(eatenBefore());
  await readAgain();
  expect(on('plan').getByText('Logged as planned')).toBeTruthy();
  expect(on('plan').queryByText("Removed from today's breakfast.")).toBeNull();
});

it('a food taken out while an older read of the Food page is out, and no read after it: the Food page counts it no more', async () => {
  await open('plan');
  await allReads(land);
  await tap('plan');
  await land(out('save'));
  await allReads(land);
  await act(async () => { void store().loadDayData('client', mockDay); });
  await rest();
  const early = arrive(reads()[0]);
  await act(async () => { store().removeFoodLogLocally(rows()[0].id); void store().refreshShownDay('client', mockDay, true); });
  await rest();
  await allReads(lose, early);
  await land(early);
  expect([store().foodLogs, store().dailyTotals.calories]).toEqual([[], 0]);
  expect(eaten()).toBe(false);
});

it('a meal saved with no signal counts in what is left of the day, and the other pages count it too', async () => {
  await open('plan', 'kitchen', 'macros');
  await allReads(land);
  mockPhone.online = false;
  await tap('plan');
  await allReads(lose);
  expect(on('plan').getByText(/^Saved offline/)).toBeTruthy();
  expect(eaten()).toBe(true);
  expect(on('plan').getByText('1,580 kcal and 126 g protein left.')).toBeTruthy();
  expect(on('kitchen').getByTestId('kitchen-plan-card')).toHaveTextContent(/Chicken salad/);
  expect(on('macros').getByText('420 kcal eaten today')).toBeTruthy();
});
