/**
 * MEAL-AGAIN-M (after growth-project-mobile#1328): a meal the server has saved is not up next again on the meal plan page, nor offered on
 * a plan meal's own page, when the read of the day after the save gets no answer. #1328 holds that on the Food page: a food the server
 * has answered counts in its day until a read that began after the answer lands (utils/log/answeredFood). Here the two pages that read
 * the day by themselves follow the same rule, both ways round: a food taken out does not count again because an old read still holds it.
 *
 * P1 to P3 are the review's own cases (LS of #1328, round 2), red on main as well. The small "Log this meal" under an eaten meal of the
 * plan page is main's design (GOAL-927) and stays; what is offered here is the big button, "Ate it as planned".
 * Real pieces: LogScreen with the Food day, both plan pages, the button, the day store, the save itself and the app's query client. The
 * server is played: it keeps what is logged, and `reads`, `writes` and `removes` say whether a call gets an answer. Names are fictional.
 */
import React from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import ClientDailyMealPlanScreen from '../ClientDailyMealPlanScreen';
import PlanMealScreen from '../mealplan/PlanMealScreen';
import { queryClient } from '../../../services/queryClient';
import { foodApi, logApi } from '../../../services/api';
import { runSessionWrite } from '../../../services/sessionFence';
import { useClientStore } from '../../../store/clientStore';
import { allAnswered } from '../../../testSupport/answers';
import { addDays, getTodayString } from '../../../utils/date';

const mockDay = getTodayString();
const tmpl = (id: string, name: string, kcal: number, p: number, c: number, f: number) => ({
  id, coach_id: 'coach', name, description: null, calories_kcal: kcal, protein_g: p, carbs_g: c, fats_g: f,
  fiber_g: null, items: null, created_at: '2026-10-01', archived_at: null,
});
const mockPlan = {
  date: mockDay,
  assignments: [{
    id: 'a1', daily_meal_plan_id: 'dp', client_id: 'client', assigned_by_coach_id: 'coach',
    starts_on: '2026-10-01', ends_on: null, created_at: '2026-10-01',
    daily_meal_plan: { id: 'dp', coach_id: 'coach', name: 'Weekday plan', notes: null, created_at: '2026-10-01', archived_at: null,
      slots: [
        { id: 's-bre', daily_meal_plan_id: 'dp', meal_template_id: 'm-bre', slot_label: 'breakfast', order: 0, time_of_day: null,
          meal_template: tmpl('m-bre', 'Overnight oats', 420, 24, 55, 12) },
        { id: 's-lun', daily_meal_plan_id: 'dp', meal_template_id: 'm-lun', slot_label: 'lunch', order: 1, time_of_day: null,
          meal_template: tmpl('m-lun', 'Chicken salad', 520, 42, 30, 22) },
      ] },
  }],
  changes_today: [],
};
const mockTarget = { id: 't1', client_id: 'client', coach_id: 'coach', calories_kcal: 2000, protein_g: 150, carbs_g: 200,
  fats_g: 60, fiber_g: 30, notes: null, effective_from: '2026-10-01', macro_display_mode: 'full' };

type Food = { id: string; name: string; calories: number; protein_g: number; carbs_g: number; fat_g: number; nutrient_basis: string; serving_size_grams: number };
type Entry = { id: string; date: string; food_item_id: string; user_id: string; meal_type: string; quantity_multiplier: number;
  original_quantity?: number; original_unit?: string; plan_slot_id: string | null; client_uuid?: string; food_item: Food };
const server = { foods: new Map<string, Food>(), entries: [] as Entry[], reads: true, writes: true, removes: true, user: 'client' };
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', isAxiosError: true });

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: Object.fromEntries(Object.keys(real.featureFlags).map((k) => [k, true])) };
});
const mockFocus = new Set<() => void>();
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  // What the page that stands under a Door reads as its route.
  const Door = R.createContext(undefined);
  const nav = {
    navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true,
    addListener: (event: string, cb: () => void) => {
      if (event !== 'focus') return () => undefined;
      mockFocus.add(cb);
      return () => mockFocus.delete(cb);
    },
  };
  return {
    ...jest.requireActual('@react-navigation/native'),
    Door,
    useNavigation: () => nav,
    useRoute: () => ({ params: R.useContext(Door) }),
    useIsFocused: () => true,
    // A page's focus effect runs at mount and again on each focus the case fires.
    useFocusEffect: (cb: () => void | (() => void)) => {
      R.useEffect(() => {
        let undo = cb();
        const again = () => { if (typeof undo === 'function') undo(); undo = cb(); };
        mockFocus.add(again);
        return () => { mockFocus.delete(again); if (typeof undo === 'function') undo(); };
      }, [cb]);
    },
  };
});
const { Door } = jest.requireMock<{ Door: React.Context<unknown> }>('@react-navigation/native');
let mockUser: { id: string; coach_id: string } = { id: 'client', coach_id: 'coach' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useMacros', () => ({
  useCurrentMacrosForSelf: () => ({ data: mockTarget, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({
  recentFoods: [], frequentFoods: [], lastMeals: {}, loadBrowseFoods: jest.fn().mockResolvedValue(undefined),
}) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full', reportMacroDisplay: jest.fn() }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({
    data: url.startsWith('/me/meal-plan/today') ? mockPlan
      : url === '/v1/clients/me/coach' ? { name: 'Maya Brooks' } : { items: [], nextCursor: null },
  })) },
  foodApi: { search: jest.fn(() => new Promise(() => undefined)), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn() },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 0, logs: [] } })), log: jest.fn(), deleteEntry: jest.fn() },
  listsApi: { bulkAdd: jest.fn() },
  recipesApi: { getById: jest.fn() },
}));
jest.mock('../../../services/foodLogQueue', () => ({
  ...jest.requireActual('../../../services/foodLogQueue'), readQueue: async () => [], readSent: async () => [],
  readWaterWeight: async () => ({ queue: [], sent: [] }), flush: async () => ({ flushed: 0, remaining: 0, parked: 0, days: [] }),
}));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => mockUser }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

/** Every read is answered and drawn: the pages' own (the query client) and the Food page's (the store). */
const rest = async () => {
  await allAnswered(queryClient);
  await waitFor(() => expect(useClientStore.getState().isLoading).toBe(false));
  await allAnswered(queryClient);
};
type Pages = { plan?: { date?: string } | true; meal?: { date: string; slotId: string }; food?: false };
let show: (pages: Pages) => void = () => undefined;
function App({ first }: { first: Pages }) {
  const [pages, setPages] = React.useState(first);
  show = setPages;
  return (
    <QueryClientProvider client={queryClient}>
      {pages.food === false ? null : <LogScreen />}
      {pages.plan ? <Door.Provider value={pages.plan === true ? undefined : pages.plan}><View testID="plan-page"><ClientDailyMealPlanScreen /></View></Door.Provider> : null}
      {pages.meal ? <Door.Provider value={pages.meal}><View testID="meal-page"><PlanMealScreen /></View></Door.Provider> : null}
    </QueryClientProvider>
  );
}
const start = async (first: Pages) => { await render(<App first={first} />); await rest(); };
const turnTo = async (pages: Pages) => { await act(async () => { show(pages); }); await rest(); };
/** The client taps the tab of these pages again: they gain focus. */
const comeBack = async () => { await act(async () => { [...mockFocus].forEach((cb) => cb()); }); await rest(); };
const BREAKFAST = { date: mockDay, slotId: 's-bre' };
const OATS = 'Log this meal: Overnight oats';
const planPage = () => within(screen.getByTestId('plan-page'));
const mealPage = () => within(screen.getByTestId('meal-page'));
/** Breakfast's big button: in the next meal's card of the plan page, at the foot of the meal's own page. */
const bigButton = () => {
  const card = screen.queryByTestId('daily-meal-plan-next-card') ?? screen.queryByTestId('plan-meal-log');
  return card && within(card).queryByLabelText(OATS);
};
const tapBig = async () => { const button = bigButton(); if (button) { await fireEvent.press(button); await rest(); } };
/** The meal's mark on the plan page is filled: its fill is its ring's color (planStyleC TimelineRow). */
const marked = (slot: string) => {
  const st = StyleSheet.flatten(planPage().getByTestId(`daily-meal-plan-mark-${slot}`, { includeHiddenElements: true }).props.style);
  return st.backgroundColor === st.borderColor;
};
/** The plan page says breakfast is eaten and lunch is next; a tap on breakfast's big button, if it stood there, writes nothing more. */
const planPageHasItOnce = async () => {
  expect(planPage().getByText('Logged as planned')).toBeTruthy();
  expect([marked('s-bre'), marked('s-lun')]).toEqual([true, false]);
  expect(within(planPage().getByTestId('daily-meal-plan-next-card')).getByLabelText('Log this meal: Chicken salad')).toBeTruthy();
  expect(planPage().getByText('1,580 kcal and 126 g protein left.')).toBeTruthy();
  await tapBig();
  expect(breakfasts()).toHaveLength(1);
};
const mealPageHasItOnce = async () => {
  expect(mealPage().getByTestId('plan-meal-status')).toHaveTextContent('Logged as planned');
  expect(mealPage().queryByLabelText(OATS)).toBeNull();
  expect(breakfasts()).toHaveLength(1);
};
const eatOnFoodPage = async () => { await fireEvent.press(await screen.findByTestId('food-day-primary')); await rest(); };
/** On the Food page: breakfast opened, its food opened, Delete entry, Delete. */
const removeOnFoodPage = async () => {
  await fireEvent.press(await screen.findByTestId('food-day-slot-s-bre'));
  await fireEvent.press(await screen.findByLabelText(/^Overnight oats, /));
  await fireEvent.press(within(await screen.findByTestId('log-edit-sheet')).getByText('Delete entry'));
  await rest();
};
const breakfasts = () => server.entries.filter((e) => e.plan_slot_id === 's-bre');
const dayNow = (date: string) => {
  const entries = server.entries.filter((e) => e.date === date && e.user_id === server.user).map((e) => ({ ...e }));
  const sum = (k: 'calories' | 'protein_g') => entries.reduce((t, e) => t + e.food_item[k] * e.quantity_multiplier, 0);
  return { data: { entries, total_calories: sum('calories'), total_protein_g: sum('protein_g') } };
};
const eatenBefore = (): Entry => ({ id: 'old', date: mockDay, food_item_id: 'oats', user_id: 'client', meal_type: 'breakfast', quantity_multiplier: 1,
  original_quantity: 1, original_unit: 'serving', plan_slot_id: 's-bre',
  food_item: { id: 'oats', name: 'Overnight oats', calories: 420, protein_g: 24, carbs_g: 55, fat_g: 12, nutrient_basis: 'PER_SERVING', serving_size_grams: 0 } });

const defaults = queryClient.getDefaultOptions();
beforeEach(() => {
  jest.clearAllMocks();
  // The app asks a read three times before it gives up; the cases see the end of that at once.
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retry: false } });
  queryClient.clear();
  useClientStore.getState().reset();
  mockFocus.clear();
  mockUser = { id: 'client', coach_id: 'coach' };
  server.foods.clear();
  Object.assign(server, { entries: [], reads: true, writes: true, removes: true, user: 'client' });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === 'Delete')?.onPress?.(); });
  let n = 0;
  jest.mocked(foodApi.create).mockImplementation((async (food: Omit<Food, 'id'>) => {
    n += 1;
    server.foods.set(`food-${n}`, { ...food, id: `food-${n}` });
    return { data: { id: `food-${n}` } };
  }) as unknown as typeof foodApi.create);
  jest.mocked(logApi.logFood).mockImplementation((async (log: Omit<Entry, 'id' | 'user_id' | 'food_item'>) => {
    if (!server.writes) throw lost();
    const entry = { ...log, id: `entry-${log.food_item_id}`, user_id: server.user, plan_slot_id: log.plan_slot_id ?? null, food_item: server.foods.get(log.food_item_id)! };
    server.entries.push(entry);
    return { data: { ...entry } };
  }) as unknown as typeof logApi.logFood);
  jest.mocked(logApi.deleteEntry).mockImplementation((async (id: string) => {
    if (!server.removes) throw lost();
    server.entries = server.entries.filter((e) => e.id !== id);
    return { data: {} };
  }) as unknown as typeof logApi.deleteEntry);
  jest.mocked(logApi.getDaily).mockImplementation((async (date: string) => {
    if (!server.reads) throw lost();
    return dayNow(date);
  }) as unknown as typeof logApi.getDaily);
});
afterEach(() => {
  jest.restoreAllMocks();
  queryClient.clear();
  queryClient.setDefaultOptions(defaults);
});

describe('the meal plan page: the save is answered, no read after it is', () => {
  it('P1 eaten on the Food page, the plan page open behind it', async () => {
    await start({ plan: true });
    server.reads = false;
    await eatOnFoodPage();
    await comeBack();
    await planPageHasItOnce();
  });

  it('P2 the same, the plan page opened only after it', async () => {
    await start({});
    server.reads = false;
    await eatOnFoodPage();
    await turnTo({ plan: true });
    await planPageHasItOnce();
  });

  it('P3 eaten on the plan page: the Food page moves on too, and so does the plan page opened anew', async () => {
    await start({ plan: true });
    server.reads = false;
    await tapBig();
    expect(planPage().getByText("Added to today's breakfast.")).toBeTruthy();
    await planPageHasItOnce();
    expect(within(screen.getByTestId('food-day-next')).queryByText('Overnight oats')).toBeNull();
    await turnTo({});
    await turnTo({ plan: true });
    await planPageHasItOnce();
  });

  it('the page\'s first read was asked before the save and lands last, after the Food page\'s: breakfast stays eaten', async () => {
    await start({ food: false });
    let land: () => void = () => undefined;
    const before = dayNow(mockDay);
    jest.mocked(logApi.getDaily).mockImplementationOnce((() => new Promise((r) => { land = () => r(before); })) as unknown as typeof logApi.getDaily);
    await act(async () => { show({ food: false, plan: true }); });
    // No answer yet, so no meal is up next: main's small link.
    await fireEvent.press(await planPage().findByLabelText(OATS));
    await planPage().findByText("Added to today's breakfast.");
    await waitFor(() => expect(useClientStore.getState().serverDay?.logs).toHaveLength(1));
    server.reads = false;
    await act(async () => { land(); });
    await rest();
    await planPageHasItOnce();
  });
});

describe('the page of one plan meal: the save is answered, no read after it is', () => {
  it('opened after breakfast was eaten on the Food page', async () => {
    await start({});
    server.reads = false;
    await eatOnFoodPage();
    await turnTo({ meal: BREAKFAST });
    await mealPageHasItOnce();
  });

  it('open behind the Food page while breakfast is eaten there', async () => {
    await start({ meal: BREAKFAST });
    expect(bigButton()).toBeTruthy();
    server.reads = false;
    await eatOnFoodPage();
    await mealPageHasItOnce();
    await comeBack();
    await mealPageHasItOnce();
  });

  it('eaten on it: its own line with Undo stands alone; opened anew it says eaten', async () => {
    await start({ meal: BREAKFAST });
    server.reads = false;
    await tapBig();
    await comeBack();
    expect(mealPage().getByText('Undo')).toBeTruthy();
    expect(mealPage().queryByTestId('plan-meal-status')).toBeNull();
    await turnTo({});
    await turnTo({ meal: BREAKFAST });
    await mealPageHasItOnce();
  });
});

describe('what must still be offered', () => {
  const PAGES: Array<['plan' | 'meal', Pages]> = [['plan', { plan: true }], ['meal', { meal: BREAKFAST }]];

  it.each(PAGES)('a save that failed: the %s page offers it still, and the next tap writes it once', async (_which, pages) => {
    await start(pages);
    server.writes = false;
    server.reads = false;
    await tapBig();
    expect(breakfasts()).toHaveLength(0);
    expect(screen.queryByText('Logged as planned')).toBeNull();
    expect(bigButton()).toBeTruthy();
    server.writes = true;
    await tapBig();
    expect(breakfasts()).toHaveLength(1);
    const keys = jest.mocked(logApi.logFood).mock.calls.map(([sent]) => (sent as { client_uuid?: string }).client_uuid);
    expect([keys.length, new Set(keys).size]).toEqual([2, 1]);
  });

  it.each(PAGES)('a food removed on the Food page, no read after it: the %s page offers it again', async (which, pages) => {
    server.entries.push(eatenBefore());
    await start(pages);
    expect(bigButton()).toBeNull();
    server.reads = false;
    await removeOnFoodPage();
    expect(breakfasts()).toHaveLength(0);
    await comeBack();
    expect(screen.queryByText('Logged as planned')).toBeNull();
    if (which === 'plan') expect([marked('s-bre'), !!planPage().queryByText('2,000 kcal and 150 g protein left.')]).toEqual([false, true]);
    await tapBig();
    expect(breakfasts()).toHaveLength(1);
  });

  it('a Remove the server did not take: still eaten on both pages', async () => {
    server.entries.push(eatenBefore());
    await start({ plan: true, meal: BREAKFAST });
    server.reads = false;
    server.removes = false;
    await removeOnFoodPage();
    await comeBack();
    await planPageHasItOnce();
    await mealPageHasItOnce();
  });

  it.each(PAGES)('eaten on the %s page and taken back with Undo, no read after it', async (_which, pages) => {
    await start(pages);
    await tapBig();
    expect(breakfasts()).toHaveLength(1);
    server.reads = false;
    await fireEvent.press(screen.getByText('Undo'));
    await rest();
    expect(screen.getByText("Removed from today's breakfast.")).toBeTruthy();
    expect(breakfasts()).toHaveLength(0);
    await tapBig();
    expect(breakfasts()).toHaveLength(1);
  });

  it.each(PAGES)('eaten on the %s page with a good signal: its line with Undo stands, and comes back to nothing else', async (which, pages) => {
    await start(pages);
    await tapBig();
    await comeBack();
    expect(breakfasts()).toHaveLength(1);
    if (which === 'plan') expect(screen.getByText('Undo')).toBeTruthy();
    else await mealPageHasItOnce();
    expect(bigButton()).toBeNull();
  });

  it.each(PAGES)('a Remove still on its way while the %s page reads the day, no read after it: offered again', async (_which, pages) => {
    server.entries.push(eatenBefore());
    await start(pages);
    let answer: () => void = () => undefined;
    const remove = jest.mocked(logApi.deleteEntry).getMockImplementation()!;
    jest.mocked(logApi.deleteEntry).mockImplementationOnce((async (id: string) => {
      await new Promise<void>((r) => { answer = r; });
      return remove(id);
    }) as unknown as typeof logApi.deleteEntry);
    await removeOnFoodPage();
    await comeBack();
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ['food', 'log', mockDay] }); });
    server.reads = false;
    await act(async () => { answer(); });
    await comeBack();
    expect(screen.queryByText('Logged as planned')).toBeNull();
    await tapBig();
    expect(breakfasts()).toHaveLength(1);
  });

  it.each(PAGES)('eaten on the %s page, then removed on the Food page', async (_which, pages) => {
    await start(pages);
    await tapBig();
    server.reads = false;
    await removeOnFoodPage();
    await comeBack();
    expect(breakfasts()).toHaveLength(0);
    expect(screen.queryByText('Undo')).toBeNull();
    await tapBig();
    expect(breakfasts()).toHaveLength(1);
  });

  it('taken out on another phone: a later read of the plan page settles it, the Food page need not read that day', async () => {
    await start({ plan: true });
    server.reads = false;
    await eatOnFoodPage();
    await act(async () => { useClientStore.getState().setSelectedDate(addDays(mockDay, -1)); });
    await turnTo({ plan: true, food: false });
    await planPageHasItOnce();
    server.entries = [];
    server.reads = true;
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ['food', 'log', mockDay] }); });
    await rest();
    expect(planPage().queryByText('Logged as planned')).toBeNull();
    expect(bigButton()).toBeTruthy();
  });

  it('the same meal of another day', async () => {
    await start({});
    await turnTo({ plan: { date: addDays(mockDay, 1) } });
    server.reads = false;
    await eatOnFoodPage();
    expect([marked('s-bre'), planPage().queryByText('Logged as planned')]).toEqual([false, null]);
    expect(planPage().getByText('2,000 kcal and 150 g protein left.')).toBeTruthy();
    expect(planPage().getByLabelText(OATS)).toBeTruthy();
  });

  it('the next account on this phone sees nothing of the first, also when the save is answered after the sign-out', async () => {
    await start({ plan: true });
    server.reads = false;
    await eatOnFoodPage();
    let answer: () => void = () => undefined;
    const save = jest.mocked(logApi.logFood).getMockImplementation()!;
    jest.mocked(logApi.logFood).mockImplementationOnce((async (log: Parameters<typeof save>[0]) => {
      await new Promise<void>((r) => { answer = r; });
      return save(log);
    }) as unknown as typeof logApi.logFood);
    await fireEvent.press(within(planPage().getByTestId('daily-meal-plan-next-card')).getByLabelText('Log this meal: Chicken salad'));
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(2));
    await turnTo({ food: false });
    // Sign-out and the next sign-in (authActions): the session moves on; the store and the kept answers are emptied.
    await act(async () => { await runSessionWrite(undefined, async () => undefined); useClientStore.getState().reset(); queryClient.clear(); });
    await act(async () => { answer(); });
    mockUser = { id: 'other', coach_id: 'coach' };
    Object.assign(server, { user: 'other', reads: true });
    await turnTo({ plan: true });
    server.reads = false;
    await comeBack();
    expect(useClientStore.getState().answeredFoods).toEqual([]);
    expect([marked('s-bre'), marked('s-lun'), screen.queryByText('Logged as planned')]).toEqual([false, false, null]);
    expect(planPage().getByText('2,000 kcal and 150 g protein left.')).toBeTruthy();
    expect(bigButton()).toBeTruthy();
    await turnTo({ meal: BREAKFAST });
    expect(bigButton()).toBeTruthy();
  });
});
