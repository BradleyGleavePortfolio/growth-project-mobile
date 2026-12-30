/**
 * MEAL-FOODS-EAT-M (sheet 47, frames 7 and 8) where a client eats: the Food tab, the plan's day page and the meal's own page.
 * The foods, the door, "YOUR PORTION", the whole meal in one tap, and only a part of it. The real pages, sheet and submitters;
 * the network and the store are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import ClientDailyMealPlanScreen from '../ClientDailyMealPlanScreen';
import PlanMealScreen from '../mealplan/PlanMealScreen';
import { foodApi, listsApi, logApi, recipesApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';
import { BOWL, food, many, planDay, planSlot } from '../../../testSupport/planFoods';
import { addDays, getTodayString } from '../../../utils/date';

// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
const mockToday = getTodayString();
const mockStore: Record<string, any> = {
  hasLoadedDay: true, dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0, isLoading: false, loadError: null, setSelectedDate: jest.fn(),
  loadDayData: jest.fn().mockResolvedValue(undefined), refreshShownDay: jest.fn().mockResolvedValue(undefined), logWater: jest.fn(), removeFoodLogLocally: jest.fn(), queuedFoods: [], sentFoods: [],
};
let mockPlan: unknown;
let mockOnline = true;
let mockParams: object | undefined;
const mockNavigate = jest.fn();
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => {
  const navigation = { navigate: (...a: unknown[]) => mockNavigate(...a), goBack: jest.fn(), addListener: () => () => undefined, isFocused: () => true };
  return { ...jest.requireActual('@react-navigation/native'), useRoute: () => ({ params: mockParams }), useNavigation: () => navigation, useFocusEffect: jest.fn(),
    NavigationContext: jest.requireActual('react').createContext(navigation) };
});
jest.mock('react-native/Libraries/Components/RefreshControl/RefreshControl', () => ({ __esModule: true, default: (p: object) => jest.requireActual('react').createElement('View', p) }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign((pick?: (s: object) => unknown) => (pick ? pick(mockStore) : mockStore), { getState: () => mockStore }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user', coach_id: 'coach' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: null }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn().mockResolvedValue(undefined) }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : url === '/assignments/me' ? { items: [], nextCursor: null } : { name: 'Sam Reid' } })) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn() }, recipesApi: { getById: jest.fn() }, listsApi: { bulkAdd: jest.fn() },
}));
jest.mock('../../../services/foodLogQueue', () => ({ flush: jest.fn(), getQueueLength: jest.fn().mockResolvedValue(0), enqueue: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../services/foodLogSync', () => ({ ...jest.requireActual('../../../services/foodLogSync'), notifyPendingFoodLogs: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

let client: QueryClient;
type Meal = ReturnType<typeof planSlot>;
const draw = (Page: React.ComponentType) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
};
/** The plan's day page, or the first meal's own page. */
const page = (Page: React.ComponentType, ...meals: Meal[]) => {
  mockPlan = planDay(mockToday, meals);
  mockParams = Page === PlanMealScreen ? { date: mockToday, slotId: meals[0].id } : undefined;
  return draw(Page);
};
/** The Food tab, with its next meal. */
const show = (...meals: Meal[]) => showPlans(meals.length ? meals : [planSlot(BOWL)]);
const showPlans = async (...plans: Meal[][]) => {
  mockPlan = planDay(mockToday, ...plans);
  const tab = await draw(LogScreen);
  await screen.findByTestId('food-day-next');
  return tab;
};
const card = () => within(screen.getByTestId('food-day-next'));
const sheet = () => within(screen.getByTestId('part-of-meal-sheet'));
const rows = () => card().queryAllByTestId('plan-food').map((r) => r.props.accessibilityLabel);
const ticks = () => sheet().getAllByRole('checkbox').map((r) => r.props.accessibilityState.checked);
const open = async () => fireEvent.press(await screen.findByText('Only part of it'));
const tap = (name: RegExp) => fireEvent.press(sheet().getByRole('checkbox', { name }));
const press = (words: string) => fireEvent.press(sheet().getByText(words));
/** Three of the bowl's four foods, all but the avocado. */
const logThree = async () => { await open(); await tap(/^Avocado/); await press('Log 3 of 4 foods'); };
/** What the server is asked to keep: the food that is made, and the entry of it. */
const writes = () => [jest.mocked(foodApi.create).mock.calls.map(([x]) => x), jest.mocked(logApi.logFood).mock.calls.map(([x]) => ({ ...x, client_uuid: 'key' }))];
const eaten = (foodName: string, over = {}) => ({ id: foodName, userId: 'user', coachId: 'coach', date: mockToday, mealType: 'lunch', foodName, calories: 508, protein: 55, carbs: 56, fat: 7,
  quantity: 1, unit: 'serving', createdAt: `${mockToday}T12:35:00.000`, planSlotId: 's-l', ...over });
const PART = 'Chicken breast, white rice and broccoli';

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockStore, { foodLogs: [], selectedDate: mockToday, selectedOn: mockToday });
  mockOnline = true;
  jest.mocked(foodApi.create).mockResolvedValue({ data: { id: 'food-new' } } as never);
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'entry-new' } } as never);
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as never);
  jest.mocked(logApi.deleteEntry).mockResolvedValue({ data: {} } as never);
  jest.mocked(listsApi.bulkAdd).mockResolvedValue({ data: { added: 2 } } as never);
  jest.mocked(recipesApi.getById).mockResolvedValue({ data: { id: 'r1', title: 'Bowl', ingredients: ['600 g chicken', '300 g rice'], instructions: ['Cook it.'], allergens: [], allergens_declared: true, servings: 4 } } as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('point 1: the foods stand in the next meal\'s card', () => {
  it('one a row, name and amount; over six the first five and "Show all", which shows them', async () => {
    const bowl = await show();
    expect(rows()).toEqual(['Chicken breast, grilled, 150 g', 'White rice, cooked, 1 cup', 'Avocado, 70 g', 'Broccoli, steamed, 1 cup']);
    for (const words of ['Chicken breast, grilled', '150 g']) expect(card().getByText(words)).toBeTruthy();
    await bowl.unmount();
    for (const [count, first] of [[6, 6], [7, 5], [20, 5]]) {
      const tab = await show(planSlot(many(count)));
      expect([rows().length, !!card().queryByText(/^Show all/)]).toEqual([first, first < count]);
      if (first < count) await fireEvent.press(card().getByRole('button', { name: `Show all ${count}` }));
      expect([rows().length, card().queryByText(/^Show all/)]).toEqual([count, null]);
      await tab.unmount();
    }
  });
  it('a food picked as a meal says its amount alone, one with another name its name too; neither has a part', async () => {
    for (const [name, list] of [['overnight oats', []], ['Quick breakfast', ['Overnight oats, 1 jar (250g)']]] as const) {
      const tab = await show(planSlot([food('Overnight oats', '1 jar (250g)', 420, 24, 55, 12)], { name }));
      expect(rows()).toEqual(list);
      expect(card().getByText('1 jar (250g)')).toBeTruthy();
      expect(card().getAllByText(/overnight oats/i)).toHaveLength(1);
      expect(card().queryByText('Only part of it')).toBeNull();
      await tab.unmount();
    }
  });
  it.each([null, []])('a meal without foods (%j) looks as today: no row, no door, no part', async (items) => {
    await show(planSlot(items));
    expect(rows()).toEqual([]);
    expect(card().queryByText(/grocery list|Only part of it|Show all/)).toBeNull();
    expect(card().getByText('Something else')).toBeTruthy();
  });
});

it('point 2: the door stands under a meal eaten, the next one and a later one, never beside the recipe\'s, and opens the same page', async () => {
  mockStore.foodLogs = [eaten('Porridge', { mealType: 'breakfast', planSlotId: 's-b' })];
  await show(planSlot([BOWL[2]], { id: 's-b', label: 'breakfast', name: 'Porridge' }), planSlot(BOWL), planSlot(BOWL, { id: 's-d', label: 'dinner', name: 'Chilli', recipe: 'r1' }), planSlot(BOWL, { id: 's-p', label: 'postworkout', name: 'Shake' }));
  for (const [id, name] of [['s-b', 'Porridge'], ['s-l', 'Chicken rice bowl'], ['s-p', 'Shake']]) {
    const door = screen.getByTestId(`food-day-foods-${id}`);
    expect(door).toHaveTextContent('Foods and grocery list');
    expect(door.props.accessibilityLabel).toBe(`Foods and grocery list for ${name}`);
    expect(screen.queryByTestId(`food-day-recipe-${id}`)).toBeNull();
  }
  expect(screen.getByTestId('food-day-recipe-s-d')).toHaveTextContent('Recipe and grocery list');
  expect(screen.queryByTestId('food-day-foods-s-d')).toBeNull();
  await fireEvent.press(screen.getByTestId('food-day-foods-s-l'));
  expect(mockNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'PlanMeal', params: { date: mockToday, slotId: 's-l' }, initial: false });
});

/** Point 4: what one tap on the whole meal sends, the same with and without foods. */
const WHOLE = [
  [expect.objectContaining({ name: 'Chicken rice bowl', serving_description: '1 serving', nutrient_basis: 'PER_SERVING', calories: 620, protein_g: 56, carbs_g: 62, fat_g: 17 })],
  [{ date: mockToday, meal_type: 'lunch', food_item_id: 'food-new', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', plan_slot_id: 's-l', client_uuid: 'key' }],
];
it('point 4: "Ate it as planned" writes one entry with the meal\'s name and numbers, foods or not', async () => {
  for (const items of [null, BOWL]) {
    const tab = await show(planSlot(items));
    await fireEvent.press(card().getByText('Ate it as planned'));
    expect(await screen.findByText('Chicken rice bowl added to Lunch.')).toBeTruthy();
    expect(writes()).toEqual(WHOLE);
    await tab.unmount();
    jest.mocked(foodApi.create).mockClear();
    jest.mocked(logApi.logFood).mockClear();
  }
  mockStore.foodLogs = [eaten('Chicken rice bowl')];
  await show(planSlot(BOWL), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
  expect(screen.getByText('Logged as planned')).toBeTruthy();
});

it('point 5: "Only part of it" stands beside "Something else" for two foods or more, not where one lacks a number, nor on a meal eaten', async () => {
  const tab = await show();
  expect(card().getByRole('button', { name: 'Only part of it' })).toBeTruthy();
  expect(card().getByRole('button', { name: 'Something else' })).toBeTruthy();
  await tab.unmount();
  const old = await show(planSlot([...BOWL, { name: 'Lemon', portion: 'a slice' }]));
  expect([rows().length, card().queryByText('Only part of it')]).toEqual([5, null]);
  await old.unmount();
  // Logged in part on another phone: the day read brings it, and nothing offers it a second time.
  mockStore.foodLogs = [eaten(PART)];
  await show(planSlot(BOWL), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
  expect(screen.getByText(`Logged with a change: ${PART}`)).toBeTruthy();
  expect(screen.queryByText('Only part of it')).toBeNull();
});

describe('point 6: the sheet', () => {
  it('starts with all foods ticked; the sum, the button and the words follow the ticks', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
    await show();
    await open();
    for (const words of ['Only part of it', 'Chicken rice bowl', 'Tap what you did not eat.', '620 kcal, 56 g protein, 62 g carbs, 17 g fat.', 'Log all 4 foods', 'Cancel']) expect(sheet().getByText(words)).toBeTruthy();
    expect(sheet().getAllByRole('checkbox').map((r) => r.props.accessibilityLabel)).toEqual(['Chicken breast, grilled, 150 g, 248 kcal', 'White rice, cooked, 1 cup, 205 kcal', 'Avocado, 70 g, 112 kcal', 'Broccoli, steamed, 1 cup, 55 kcal']);
    expect(ticks()).toEqual([true, true, true, true]);
    expect(said).not.toHaveBeenCalled();
    await tap(/^Avocado/);
    expect(ticks()).toEqual([true, true, false, true]);
    expect(sheet().getByText('508 kcal, 55 g protein, 56 g carbs, 7 g fat.')).toBeTruthy();
    expect(sheet().getByRole('button', { name: 'Log 3 of 4 foods' })).toBeEnabled();
    if (Platform.OS === 'ios') expect(String(said.mock.calls[0][0]).replace(/\u00A0/g, ' ')).toBe('508 kcal, 55 g protein, 56 g carbs, 7 g fat.');
    for (const one of [/^Chicken/, /^White/, /^Broccoli/]) await tap(one);
    expect(sheet().getByText('0 kcal, 0 g protein, 0 g carbs, 0 g fat.')).toBeTruthy();
    expect(sheet().getByRole('button', { name: 'Log 0 of 4 foods' })).toBeDisabled();
    await fireEvent.press(sheet().getByRole('button', { name: 'Log 0 of 4 foods' }));
    expect(foodApi.create).not.toHaveBeenCalled();
    said.mockRestore();
  });
  it('closed and opened again all foods are ticked, and that writes what point 4 writes', async () => {
    await show();
    await open();
    await tap(/^Avocado/);
    await press('Cancel');
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    await open();
    expect(ticks()).toEqual([true, true, true, true]);
    await press('Log all 4 foods');
    expect(await screen.findByText('Chicken rice bowl added to Lunch.')).toBeTruthy();
    expect(writes()).toEqual(WHOLE);
  });
});

/** Points 7 and 8: what a part sends, and what waits on the phone. */
const PART_WRITES = [[expect.objectContaining({ name: PART, calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7, serving_description: '1 serving' })], WHOLE[1]];
const WAITING = [expect.objectContaining({ kind: 'manual', food: PART_WRITES[0][0], log: expect.objectContaining({ date: mockToday, meal_type: 'lunch', plan_slot_id: 's-l' }) }), expect.stringMatching(/^pfl_/)] as const;
describe('points 7 to 9: a part is logged', () => {
  it('writes one entry for the same meal and slot, with the sum and the names of what was eaten; the meal then reads as changed', async () => {
    const tab = await show();
    await logThree();
    expect(await screen.findByText(`${PART} added to Lunch.`)).toBeTruthy();
    expect(writes()).toEqual(PART_WRITES);
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    mockStore.foodLogs = [eaten(PART)];
    await tab.unmount();
    await show(planSlot(BOWL), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
    expect(screen.getByText(`Logged with a change: ${PART}`)).toBeTruthy();
    // Point 9: the rest is added as today.
    expect(screen.getByTestId('food-day-add')).toBeTruthy();
    expect(foodApi.create).toHaveBeenCalledTimes(1);
  });
  it('without a signal waits on the phone with its slot, name and numbers, and says so', async () => {
    mockOnline = false;
    await show();
    await logThree();
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
    expect(enqueue).toHaveBeenCalledWith(...WAITING);
    expect(Alert.alert).toHaveBeenCalledWith('Saved offline', `${PART} will sync when you reconnect.`);
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    expect(logApi.logFood).not.toHaveBeenCalled();
  });
  it('a failure keeps the sheet with its ticks and says why there; the next try logs it once', async () => {
    jest.mocked(logApi.logFood).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await show();
    await logThree();
    expect(await sheet().findByRole('alert')).toHaveTextContent(/connection/i);
    expect(ticks()).toEqual([true, true, false, true]);
    expect(Alert.alert).not.toHaveBeenCalled();
    await press('Log 3 of 4 foods');
    expect(await screen.findByText(`${PART} added to Lunch.`)).toBeTruthy();
    // The answer was lost, not the food: the second try carries the first one's key, so the server keeps one entry.
    expect(new Set(jest.mocked(logApi.logFood).mock.calls.map(([x]) => x.client_uuid)).size).toBe(1);
    expect(writes()[1]).toEqual([PART_WRITES[1][0], PART_WRITES[1][0]]);
  });
  it('two fast taps write one; while it is sent nothing in the sheet can be changed or closed', async () => {
    let answer: (v: unknown) => void = () => undefined;
    jest.mocked(foodApi.create).mockImplementationOnce(() => new Promise((done) => { answer = done; }) as never);
    await show();
    await open();
    await tap(/^Avocado/);
    const button = sheet().getByTestId('part-of-meal-log');
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(sheet().getByText('Saving\u2026')).toBeTruthy();
    await tap(/^Broccoli/);
    await press('Cancel');
    await fireEvent.press(screen.getByLabelText('Close', { includeHiddenElements: true }));
    expect(ticks()).toEqual([true, true, false, true]);
    await act(async () => answer({ data: { id: 'food-new' } }));
    expect(await screen.findByText(`${PART} added to Lunch.`)).toBeTruthy();
    expect(writes()).toEqual(PART_WRITES);
  });
  it('the coach changes the meal while the sheet stands: what was ticked is what is logged', async () => {
    await show();
    await open();
    await tap(/^Avocado/);
    mockPlan = planDay(mockToday, [planSlot(many(2), { name: 'Soup' })]);
    await act(() => client.invalidateQueries());
    expect(await screen.findByText('Soup')).toBeTruthy();
    expect(ticks()).toEqual([true, true, false, true]);
    await press('Log 3 of 4 foods');
    await waitFor(() => expect(writes()).toEqual(PART_WRITES));
  });
  it('point 10: past midnight a part goes to the new day, as the whole meal does', async () => {
    const yesterday = addDays(mockToday, -1);
    Object.assign(mockStore, { selectedDate: yesterday, selectedOn: yesterday });
    await show();
    await logThree();
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledWith(expect.objectContaining({ date: mockToday, plan_slot_id: 's-l' })));
  });
  it('two plans on one day: each part goes to its own meal', async () => {
    mockStore.foodLogs = [eaten(PART)];
    await showPlans([planSlot(BOWL)], [planSlot(many(3), { id: 's-2', name: 'Second bowl' })]);
    await open();
    await tap(/^Food 2/);
    await press('Log 2 of 3 foods');
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledWith(expect.objectContaining({ plan_slot_id: 's-2' })));
    expect(foodApi.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Food 1 and food 3', calories: 20 }));
  });
});

it('points 1 and 2: the day page shows every food of every meal and one door each; a meal without foods has neither', async () => {
  await page(ClientDailyMealPlanScreen, planSlot(many(12), { id: 's-b', label: 'breakfast', name: 'Big breakfast' }), planSlot(BOWL, { recipe: 'r1' }),
    planSlot([food('Greek yogurt', '3/4 cup (170 g)', 90, 16, 6, 0)], { id: 's-s', label: 'snack', name: 'Greek yogurt' }), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
  await screen.findByText('Big breakfast');
  expect(screen.getAllByTestId('plan-food')).toHaveLength(12 + 4);
  expect(screen.queryByText(/^Show all/)).toBeNull();
  expect(screen.getAllByText('Greek yogurt')).toHaveLength(1);
  expect(screen.getByText('3/4 cup (170 g)')).toBeTruthy();
  expect(['s-b', 's-l', 's-s', 's-d'].map((id) => [!!screen.queryByTestId(`daily-meal-plan-recipe-${id}`), !!screen.queryByTestId(`daily-meal-plan-foods-${id}`)]))
    .toEqual([[false, true], [true, false], [false, true], [false, false]]);
  const door = screen.getByTestId('daily-meal-plan-foods-s-b');
  expect(door).toHaveTextContent('Foods and grocery list');
  expect(door.props.accessibilityLabel).toBe('Foods and grocery list for Big breakfast');
  await fireEvent.press(door);
  expect(mockNavigate).toHaveBeenCalledWith('PlanMeal', { date: mockToday, slotId: 's-b' });
});

describe('point 3: the meal\'s page', () => {
  it('foods and a recipe: the allergens first (RECIPE-PAGE-M), "YOUR PORTION" next, then the recipe, whose lines go to the grocery list', async () => {
    await page(PlanMealScreen, planSlot(BOWL, { recipe: 'r1' }));
    const mine = within(await screen.findByTestId('plan-meal-portion'));
    for (const words of ['YOUR PORTION', 'Avocado', '70 g']) expect(mine.getByText(words)).toBeTruthy();
    await screen.findByTestId('plan-meal-method');
    const order = JSON.stringify(screen.toJSON());
    expect(['plan-meal-allergens', 'plan-meal-portion', 'plan-meal-ingredients', 'plan-meal-method'].map((id) => order.indexOf(`"${id}"`))).toEqual(
      ['plan-meal-allergens', 'plan-meal-portion', 'plan-meal-ingredients', 'plan-meal-method'].map((id) => order.indexOf(`"${id}"`)).sort((a, b) => a - b));
    expect(within(screen.getByTestId('plan-meal-ingredients')).queryByText('Avocado')).toBeNull();
    await fireEvent.press(screen.getByText('Add ingredients to grocery list'));
    expect(listsApi.bulkAdd).toHaveBeenCalledWith('grocery', ['600 g chicken', '300 g rice'].map((name) => ({ name, source_recipe_id: 'r1' })));
  });
  it('the foods stand there when the recipe cannot be read; foods alone, or a recipe alone, are as today', async () => {
    jest.mocked(recipesApi.getById).mockRejectedValueOnce(new Error('Network Error'));
    const failed = await page(PlanMealScreen, planSlot(BOWL, { recipe: 'r1' }));
    await screen.findByTestId('plan-meal-recipe-error');
    expect(screen.getByTestId('plan-meal-portion')).toBeTruthy();
    await failed.unmount();
    const foods = await page(PlanMealScreen, planSlot(BOWL));
    expect(within(await screen.findByTestId('plan-meal-ingredients')).getByText('INGREDIENTS')).toBeTruthy();
    expect(screen.queryByText('YOUR PORTION')).toBeNull();
    await foods.unmount();
    await page(PlanMealScreen, planSlot(null, { recipe: 'r1' }));
    await screen.findByTestId('plan-meal-method');
    expect(screen.queryByText('YOUR PORTION')).toBeNull();
  });
});

describe.each([['the day page', ClientDailyMealPlanScreen], ['the meal\'s page', PlanMealScreen]] as const)('points 5 to 8 on %s', (_, Page) => {
  it('a part, its Undo, then the whole meal: one entry each; foods the coach changes meanwhile change nothing of it', async () => {
    await page(Page, planSlot(BOWL));
    await open();
    mockPlan = planDay(mockToday, [planSlot(many(2))]);
    await act(() => client.invalidateQueries());
    await tap(/^Avocado/);
    await press('Log 3 of 4 foods');
    expect(await screen.findByText("Added to today's lunch.")).toBeTruthy();
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    expect(screen.queryByText('Only part of it')).toBeNull();
    expect(writes()).toEqual(PART_WRITES);
    await fireEvent.press(screen.getByText('Undo'));
    expect(logApi.deleteEntry).toHaveBeenCalledWith('entry-new');
    await fireEvent.press(await screen.findByText('Ate it as planned'));
    await screen.findByText("Added to today's lunch.");
    expect(writes()).toEqual([[...PART_WRITES[0], ...WHOLE[0]], [...PART_WRITES[1], ...WHOLE[1]]]);
  });
  it('without a signal, and with one that is lost', async () => {
    mockOnline = false;
    const away = await page(Page, planSlot(BOWL));
    await logThree();
    expect(await screen.findByText("Saved offline. It syncs to today's lunch when the connection returns.")).toBeTruthy();
    expect(enqueue).toHaveBeenCalledWith(...WAITING);
    await away.unmount();
    mockOnline = true;
    jest.mocked(foodApi.create).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    await page(Page, planSlot(BOWL));
    await logThree();
    // Why, once, in the sheet.
    expect(screen.getAllByText((await sheet().findByRole('alert')).props.children)).toHaveLength(1);
    expect(ticks()).toEqual([true, true, false, true]);
  });
});

it('points 5 and 10: every meal of the day page still to eat has it with all foods ticked, one eaten or without numbers has not; another day has no button at all', async () => {
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [{ id: 'e1', meal_type: 'lunch', plan_slot_id: 's-l', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7,
    food_item: { id: 'f', name: PART, calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7, nutrient_basis: 'PER_SERVING' } }] } } as never);
  const day = await page(ClientDailyMealPlanScreen, planSlot(BOWL), planSlot(many(2), { id: 's-s', label: 'snack', name: 'Snack' }), planSlot(many(3), { id: 's-d', label: 'dinner', name: 'Dinner' }),
    planSlot([{ name: 'Milk', grams: 200 }, ...BOWL], { id: 's-p', label: 'postworkout', name: 'Shake' }));
  expect(await screen.findByText(`Logged with a change: ${PART}`)).toBeTruthy();
  await waitFor(() => expect(screen.getAllByText('Only part of it')).toHaveLength(2));
  await fireEvent.press(screen.getByLabelText('Only part of it: Snack'));
  await tap(/^Food 1/);
  await press('Cancel');
  await fireEvent.press(screen.getByLabelText('Only part of it: Dinner'));
  expect(ticks()).toEqual([true, true, true]);
  await day.unmount();
  mockPlan = planDay('2027-01-05', [planSlot(BOWL)]);
  mockParams = { date: '2027-01-05', slotId: 's-l' };
  await draw(PlanMealScreen);
  await screen.findByTestId('plan-meal-ingredients');
  expect(screen.queryByText(/Ate it as planned|Only part of it/)).toBeNull();
});
