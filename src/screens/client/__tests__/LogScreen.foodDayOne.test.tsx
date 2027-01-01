// FOOD-DAY-ONE-M, fix round 1 (growth-project-mobile#1328): what the page knows when the server took a write and the day could not be
// read again. A food the server answered counts until a read of the day lands, by every way of logging it; an unread today chooses its
// meal by the clock and claims no number; the page moves on at midnight; a glass that was not saved is said at the water row.
// Real page, real store, real submitters; only the network is a stand-in, and it answers as the real server does.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { useClientStore } from '../../../store/clientStore';
import { runSessionWrite } from '../../../services/sessionFence';
import { submitManualLogOnlineWithId } from '../../../utils/log/logSubmit';
import { addDays, getTodayString } from '../../../utils/date';

jest.useFakeTimers({ now: new Date('2026-11-05T17:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();
const yesterday = addDays(today, -1);

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true, offlineFoodInDay: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
let mockUser: { id: string; coach_id?: string } | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2200, protein: 165, carbs: 230, fat: 70 }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
let mockPending = 0;
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => mockPending }));
jest.mock('../../../services/foodLogSync', () => ({ syncFoodLogQueue: jest.fn(), notifyPendingFoodLogs: jest.fn() }));
const mockOats = { id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5, serving_size_grams: 40, nutrient_basis: 'PER_100G', supports_volume_units: false };
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [mockOats], frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn(async () => false) }) }));
let mockQueue: unknown[] = [];
jest.mock('../../../services/foodLogQueue', () => ({ ...jest.requireActual('../../../services/foodLogQueue'), readQueue: async () => mockQueue,
  readSent: async () => [], readWaterWeight: async () => ({ queue: [], sent: [] }), flush: async () => ({ flushed: 0, remaining: 0, parked: 0, days: [] }) }));
const mockGet = jest.fn();
const mockDaily = jest.fn();
const mockLog = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockWater = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn(async (f: { name: string }) => ({ data: { ...f, id: f.name } })) },
  logApi: { getDaily: (...a: unknown[]) => mockDaily(...a), logFood: (...a: unknown[]) => mockLog(...a),
    updateEntry: (...a: unknown[]) => mockUpdate(...a), deleteEntry: (...a: unknown[]) => mockDelete(...a) },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 0, logs: [] } })), log: (...a: unknown[]) => mockWater(...a), deleteEntry: jest.fn() },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const FOODS: Record<string, [number, number]> = { oats: [379, 13], 'Oats with berries': [400, 30], 'Chicken, rice, greens': [400, 30], Eggs: [300, 10], Toast: [120, 10] };
const stored = (id: string, date: string, meal: string, food: string, more: object = {}) => ({
  id, user_id: 'client', food_item_id: food, meal_type: meal, quantity_multiplier: 1, logged_at: `${date}T12:00:00`, client_uuid: null as string | null,
  food_item: { id: food, name: food === 'oats' ? 'Rolled oats' : food, calories: FOODS[food][0], protein_g: FOODS[food][1], carbs_g: 20, fat_g: 5,
    nutrient_basis: 'PER_SERVING', serving_size: '1 serving', tags: [] }, ...more,
});
type Entry = ReturnType<typeof stored>;
const sum = (entries: Entry[], k: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') => entries.reduce((t, e) => t + Math.round(e.food_item[k] * e.quantity_multiplier), 0);
const answer = (entries: Entry[]) => ({ data: { entries, total_calories: sum(entries, 'calories'), total_protein_g: sum(entries, 'protein_g'), total_carbs_g: sum(entries, 'carbs_g'), total_fat_g: sum(entries, 'fat_g') } });
const PLAN = { daily_meal_plan: { id: 'p1', name: 'Lean week 2', notes: null, slots: [['b', 'breakfast', 'Oats with berries'], ['l', 'lunch', 'Chicken, rice, greens']]
  .map(([id, slot_label, name], order) => ({ id, slot_label, order, meal_template: { name, calories_kcal: 400, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } })) } };

let days: Record<string, Entry[]> = {};
let down = false;
let planned = false;
beforeEach(() => {
  jest.clearAllMocks();
  jest.setSystemTime(new Date('2026-11-05T17:00:00'));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockUser = { id: 'client' };
  mockQueue = [];
  mockPending = 0;
  days = {};
  down = false;
  planned = false;
  mockDaily.mockImplementation(async (date: string) => { if (down) throw noAnswer(); return answer(days[date] ?? []); });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/assignments/me') return { data: { items: [], nextCursor: null } };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Reid' } };
    return { data: { date: today, assignments: planned ? [PLAN] : [] } };
  });
  // log.service.ts of the server: the stored entry with its food; a key it knows answers the entry it already has.
  mockLog.mockImplementation(async (b: { date: string; meal_type: string; food_item_id: string; quantity_multiplier: number; client_uuid: string; plan_slot_id?: string; fills_usual_meal?: boolean }) => {
    const row = stored(`row${mockLog.mock.calls.length}`, b.date, b.meal_type, b.food_item_id, { quantity_multiplier: b.quantity_multiplier,
      client_uuid: b.client_uuid, plan_slot_id: b.plan_slot_id ?? null, fills_usual_meal: b.fills_usual_meal === true, logged_at: new Date().toISOString() });
    (days[b.date] ??= []).push(row);
    return { data: row };
  });
  mockDelete.mockImplementation(async (id: string) => { for (const d of Object.keys(days)) days[d] = days[d].filter((e) => e.id !== id); });
  mockWater.mockImplementation(async ({ amount_ml, date }: { amount_ml: number; date: string }) => ({ data: { id: `w${mockWater.mock.calls.length}`, amount_ml, logged_at: new Date(date).toISOString() } }));
  useClientStore.getState().reset();
});
afterEach(() => jest.restoreAllMocks());

const open = async (date = today) => {
  useClientStore.getState().setSelectedDate(date);
  const view = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
  await waitFor(() => expect(screen.queryByTestId('food-day-loading')).toBeNull());
  return view;
};
const words = (node: unknown): string => (typeof node === 'string' ? node.replace(/[\uE000-\uF8FF]/g, '') : ((node as { children?: unknown[] }).children ?? []).map(words).join(''));
const page = () => words(screen.getByTestId('food-day')).replace(/\u00A0/g, ' ');
const said = () => screen.queryByTestId('log-day-data-error') != null;
const press = async (id: string) => { await act(async () => { fireEvent.press(screen.getByTestId(id)); }); };
const logOats = async () => {
  await fireEvent.press(await screen.findByText('Rolled oats'));
  await act(async () => { fireEvent.press(screen.getByTestId('quantity-log-food')); });
};
/** The meal the open sheet files a food under. */
const chosenMeal = async () => within(await screen.findByTestId('food-search-meals')).getAllByRole('radio')
  .find((r) => r.props.accessibilityState?.checked)?.props.accessibilityLabel;
/** The buttons of the last box, by their word. */
const answerBox = async (word: string) => {
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
  await act(async () => { await buttons.find((b) => b.text === word)?.onPress?.(); });
};
const water = () => String(screen.getByLabelText(/^Water, /).props.accessibilityLabel);

describe('B1: the server took it, the day could not be read again', () => {
  beforeEach(() => { mockUser = { id: 'client', coach_id: 'coach' }; planned = true; });
  const eatBreakfast = async () => {
    await open();
    down = true;
    await press('food-day-primary');
    await waitFor(() => expect(said()).toBe(true));
  };

  it('the plan meal is eaten: in its place, in the numbers, and the next meal is the one offered', async () => {
    await eatBreakfast();
    expect(page()).toContain('Logged as planned');
    expect(page()).toContain('1,800 kcal and 135 g protein left.');
    expect(within(screen.getByTestId('food-day-next')).getByText('Chicken, rice, greens')).toBeTruthy();
    // Nothing of it is called "Saved offline": it is on the server.
    expect(page()).not.toMatch(/offline/i);
  });

  it('the next read that lands takes over: the meal stands once, and goes when the server no longer has it', async () => {
    await eatBreakfast();
    down = false;
    await act(async () => { await useClientStore.getState().refreshShownDay('client', today); });
    expect(useClientStore.getState().foodLogs.map((f) => f.id)).toEqual(['row1']);
    expect(page()).toContain('1,800 kcal and 135 g protein left.');
    days[today] = [];
    await act(async () => { await useClientStore.getState().refreshShownDay('client', today); });
    expect(within(screen.getByTestId('food-day-next')).getByText('Oats with berries')).toBeTruthy();
    expect(page()).toContain('2,200 kcal and 165 g protein left.');
  });

  it('it can be opened, changed and taken out as any food of the server, by its own id', async () => {
    await eatBreakfast();
    await press('food-day-slot-b');
    await act(async () => { fireEvent.press(screen.getAllByText('Oats with berries').at(-1) as never); });
    expect(await screen.findByTestId('log-edit-sheet')).toBeTruthy();
    await act(async () => { fireEvent.press(within(screen.getByTestId('log-edit-sheet')).getByText('Delete entry')); });
    await answerBox('Delete');
    expect(mockDelete.mock.calls).toEqual([['row1']]);
    expect(page()).toContain('2,200 kcal and 165 g protein left.');
    expect(within(screen.getByTestId('food-day-next')).getByText('Oats with berries')).toBeTruthy();
  });

  it('a Remove the server did not take, and no read after it: the meal stays eaten', async () => {
    days[today] = [stored('row0', today, 'breakfast', 'Oats with berries', { plan_slot_id: 'b' })];
    await open();
    down = true;
    mockDelete.mockRejectedValue(noAnswer());
    await press('food-day-slot-b');
    await act(async () => { fireEvent.press(screen.getAllByText('Oats with berries').at(-1) as never); });
    await act(async () => { fireEvent.press(within(await screen.findByTestId('log-edit-sheet')).getByText('Delete entry')); });
    await answerBox('Delete');
    await waitFor(() => expect(said()).toBe(true));
    expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe("Couldn't remove food");
    expect(page()).toContain('Logged as planned');
    expect(page()).toContain('1,800 kcal and 135 g protein left.');
    expect(within(screen.getByTestId('food-day-next')).getByText('Chicken, rice, greens')).toBeTruthy();
  });

  it('a Remove that fails after a sign-out: the food never stands in the day of the next person', async () => {
    days[today] = [stored('row0', today, 'breakfast', 'Oats with berries', { plan_slot_id: 'b' })];
    const view = await open();
    let fail: (e: Error) => void = () => undefined;
    mockDelete.mockImplementation(() => new Promise((_, no) => { fail = no; }));
    await press('food-day-slot-b');
    await act(async () => { fireEvent.press(screen.getAllByText('Oats with berries').at(-1) as never); });
    await act(async () => { fireEvent.press(within(await screen.findByTestId('log-edit-sheet')).getByText('Delete entry')); });
    const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
    let removing: unknown;
    await act(async () => { removing = buttons.find((b) => b.text === 'Delete')?.onPress?.(); });
    expect(mockDelete).toHaveBeenCalledTimes(1);
    // Signed out while it waits, and another person signs in on this phone; their day cannot be read.
    view.unmount();
    await runSessionWrite(undefined, async () => undefined);
    useClientStore.getState().reset();
    mockUser = { id: 'next' };
    days = {};
    down = true;
    await open();
    await waitFor(() => expect(said()).toBe(true));
    await act(async () => { fail(noAnswer()); await removing; });
    expect(useClientStore.getState().answeredFoods).toEqual([]);
    expect(page()).not.toContain('Oats');
  });

  it('a food from the search sheet, for a plan meal: that meal is eaten too', async () => {
    await open();
    await press('food-day-something-else');
    down = true;
    await logOats();
    await waitFor(() => expect(said()).toBe(true));
    expect(mockLog).toHaveBeenCalledTimes(1);
    expect(within(screen.getByTestId('food-day-next')).getByText('Chicken, rice, greens')).toBeTruthy();
  });

  it('a meal logged on the meal plan page counts here, and its Undo takes it out here', async () => {
    await open();
    down = true;
    let entryId: string | null = null;
    await act(async () => {
      ({ entryId } = await submitManualLogOnlineWithId({ foodName: 'Oats with berries', calories: '400', protein: '30', carbs: '20', fat: '5', quantity: '1', unit: 'serving',
        date: today, mealType: 'breakfast', link: { planSlotId: 'b' } }));
      await useClientStore.getState().refreshShownDay('client', today, true);
    });
    expect(entryId).toBe('row1');
    expect(within(screen.getByTestId('food-day-next')).getByText('Chicken, rice, greens')).toBeTruthy();
    await act(async () => { useClientStore.getState().removeFoodLogLocally('row1'); });
    expect(within(screen.getByTestId('food-day-next')).getByText('Oats with berries')).toBeTruthy();
    expect(page()).toContain('2,200 kcal and 165 g protein left.');
  });
});

describe('today when it was not read', () => {
  it.each([['07:30', 'Breakfast'], ['10:59', 'Breakfast'], ['11:00', 'Lunch'], ['15:59', 'Lunch'], ['16:00', 'Dinner'], ['21:10', 'Dinner']])('at %s "Search foods..." opens for %s', async (at, meal) => {
    jest.setSystemTime(new Date(`2026-11-05T${at}:00`));
    down = true;
    await open();
    await press('food-day-first-search');
    expect(await chosenMeal()).toBe(meal);
  });

  it('a day of another date still starts with its first meal', async () => {
    down = true;
    await open(yesterday);
    await press('food-day-first-search');
    expect(await chosenMeal()).toBe('Breakfast');
  });

  it('the portion sheet says no "left" of a day it does not know, and says it again of one that was read', async () => {
    down = true;
    const view = await open();
    await press('food-day-first-search');
    await fireEvent.press(await screen.findByText('Rolled oats'));
    expect(await screen.findByTestId('quantity-log-food')).toBeTruthy();
    expect(screen.queryByText(/left/)).toBeNull();
    await view.unmount();
    down = false;
    await open();
    await press('food-day-first-search');
    await fireEvent.press(await screen.findByText('Rolled oats'));
    expect(await screen.findByText(/kcal left/)).toBeTruthy();
  });

  it('a food saved offline is in "this log"; no total is named where none stands', async () => {
    const food = (id: string, date: string) => ({ id, kind: 'manual', createdAt: Date.now(), food: { name: 'Soup', calories: 200, protein_g: 10, carbs_g: 20, fat_g: 5 }, log: { date, meal_type: 'lunch', quantity_multiplier: 1 } });
    mockQueue = [food('q1', today)];
    mockPending = 1;
    down = true;
    const view = await open();
    expect(words(screen.getByTestId('log-offline-pending-in-day'))).toBe('1 food saved offline is in this log. Pull down to sync it now.');
    await view.unmount();
    mockQueue = [food('q1', yesterday)];
    await open();
    expect(words(screen.getByTestId('log-offline-pending'))).toBe('1 food saved offline is not in this log yet. Pull down to sync it now.');
  });
});

describe('Food left open over midnight', () => {
  /** Every minute clock that runs now. */
  let minutes: Map<unknown, () => void>;
  beforeEach(() => {
    minutes = new Map();
    const [start, stop] = [global.setInterval, global.clearInterval];
    jest.spyOn(global, 'setInterval').mockImplementation(((run: () => void, ms?: number) => {
      const id = start(run, ms);
      if (ms === 60 * 1000) minutes.set(id, run);
      return id;
    }) as never);
    jest.spyOn(global, 'clearInterval').mockImplementation(((id: never) => { minutes.delete(id); stop(id); }) as never);
    jest.setSystemTime(new Date('2026-11-05T23:58:00'));
  });
  const at = async (iso: string) => {
    jest.setSystemTime(new Date(iso));
    await act(async () => { [...minutes.values()].forEach((run) => run()); });
    await waitFor(() => expect(screen.queryByTestId('food-day-loading')).toBeNull());
  };

  it('a page left on today is the new today at the first minute after it', async () => {
    days[today] = [stored('row0', today, 'dinner', 'Eggs')];
    await open();
    await at('2026-11-05T23:59:00');
    expect([useClientStore.getState().selectedDate, page().includes('Eggs')]).toEqual([today, true]);
    await at('2026-11-06T00:00:10');
    expect(useClientStore.getState().selectedDate).toBe('2026-11-06');
    expect(page()).toContain('TODAY, FRIDAY, NOVEMBER 6');
    expect(page()).not.toContain('Eggs');
  });

  it('a yesterday that was chosen stays', async () => {
    await open();
    await act(async () => { fireEvent.press(screen.getByLabelText('Previous day')); });
    await waitFor(() => expect(screen.queryByTestId('food-day-loading')).toBeNull());
    await at('2026-11-06T00:00:10');
    expect(useClientStore.getState().selectedDate).toBe(yesterday);
    expect(page()).toContain('WEDNESDAY, NOVEMBER 4');
  });

  it('not under an open sheet: it moves once the sheet is closed', async () => {
    await open();
    await press('food-day-first-search');
    await at('2026-11-06T00:00:10');
    expect(useClientStore.getState().selectedDate).toBe(today);
    await act(async () => { fireEvent.press(screen.getByLabelText('Close food search')); });
    await at('2026-11-06T00:01:10');
    expect(useClientStore.getState().selectedDate).toBe('2026-11-06');
  });
});

it('a glass that was not saved is said at the water row, beside the total, until the next one is saved', async () => {
  await open();
  mockWater.mockRejectedValueOnce(noAnswer());
  await act(async () => { fireEvent.press(screen.getByLabelText('Add 8 ounces of water')); });
  await waitFor(() => expect(said()).toBe(true));
  expect(water()).toBe("Water, 0 of 100 ounces. Couldn't log water. Show today's water");
  expect(within(screen.getByTestId('water-row')).getByText("Couldn't log water")).toBeTruthy();
  await act(async () => { fireEvent.press(screen.getByLabelText('Add 8 ounces of water')); });
  await waitFor(() => expect(water()).toBe("Water, 8 of 100 ounces. Show today's water"));
  expect(said()).toBe(false);
});

it('LAST-MENDS-2: "Try again" under a glass that was not saved adds that glass, once', async () => {
  await open();
  mockWater.mockRejectedValueOnce(noAnswer());
  await act(async () => { fireEvent.press(screen.getByLabelText('Add 8 ounces of water')); });
  await waitFor(() => expect(said()).toBe(true));
  await act(async () => { fireEvent.press(screen.getByTestId('log-day-data-error-retry')); });
  await waitFor(() => expect(water()).toBe("Water, 8 of 100 ounces. Show today's water"));
  expect(said()).toBe(false);
  expect(mockWater).toHaveBeenCalledTimes(2);
  expect(mockWater.mock.calls[1]).toEqual(mockWater.mock.calls[0]); // the same glass with the same key
});
