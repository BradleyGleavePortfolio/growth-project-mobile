/**
 * MEAL-FOODS-EAT-M on the Food tab (sheet 47, frames 7 and 8): the foods of the next meal, the door to the meal's page, the
 * whole meal in one tap, and only a part of it. The real screen, day view, sheet and submitters; the network and the store are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';
import { BOWL, food, many, planDay, planSlot } from '../../../testSupport/planFoods';
import { addDays, getTodayString } from '../../../utils/date';

const mockToday = getTodayString();
const mockStore: Record<string, any> = {
  hasLoadedDay: true, dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0, isLoading: false, loadError: null, setSelectedDate: jest.fn(),
  loadDayData: jest.fn().mockResolvedValue(undefined), refreshShownDay: jest.fn().mockResolvedValue(undefined), logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
let mockPlan: unknown;
let mockOnline = true;
const mockNavigate = jest.fn();
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => {
  const real = jest.requireActual('@react-navigation/native');
  return { ...real, useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn(), NavigationContext: jest.requireActual('react').createContext({ navigate: (...a: unknown[]) => mockNavigate(...a), addListener: () => () => undefined, isFocused: () => true }) };
});
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user', coach_id: 'coach' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn().mockResolvedValue(undefined) }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : url === '/assignments/me' ? { items: [], nextCursor: null } : { name: 'Sam Reid' } })) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn() },
}));
jest.mock('../../../services/foodLogQueue', () => ({ flush: jest.fn(), enqueue: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../services/foodLogSync', () => ({ ...jest.requireActual('../../../services/foodLogSync'), notifyPendingFoodLogs: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

let client: QueryClient;
const show = (...meals: ReturnType<typeof planSlot>[]) => showPlans(meals.length ? meals : [planSlot(BOWL)]);
const showPlans = async (...plans: ReturnType<typeof planSlot>[][]) => {
  mockPlan = planDay(mockToday, ...plans);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = await render(<QueryClientProvider client={client}><LogScreen /></QueryClientProvider>);
  await screen.findByTestId('food-day-next');
  return page;
};
const card = () => within(screen.getByTestId('food-day-next'));
const sheet = () => within(screen.getByTestId('part-of-meal-sheet'));
const rows = () => card().queryAllByTestId('plan-food').map((r) => r.props.accessibilityLabel);
const ticks = () => sheet().getAllByRole('checkbox').map((r) => r.props.accessibilityState.checked);
const open = () => fireEvent.press(card().getByText('Only part of it'));
const tap = (name: RegExp) => fireEvent.press(sheet().getByRole('checkbox', { name }));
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
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('point 1: the foods stand in the next meal\'s card', () => {
  it('one food a row, its name and its amount', async () => {
    await show();
    expect(rows()).toEqual(['Chicken breast, grilled, 150 g', 'White rice, cooked, 1 cup', 'Avocado, 70 g', 'Broccoli, steamed, 1 cup']);
    for (const words of ['Chicken breast, grilled', '150 g', 'Avocado', '70 g']) expect(card().getByText(words)).toBeTruthy();
    expect(card().queryByText(/^Show all/)).toBeNull();
  });
  it('six stand as they are, seven as five and "Show all 7", twenty as five and "Show all 20", which shows them', async () => {
    const page = await show(planSlot(many(6)));
    expect([rows().length, card().queryByText(/^Show all/)]).toEqual([6, null]);
    await page.unmount();
    for (const count of [7, 20]) {
      const one = await show(planSlot(many(count)));
      expect(rows()).toHaveLength(5);
      await fireEvent.press(card().getByRole('button', { name: `Show all ${count}` }));
      expect(rows()).toHaveLength(count);
      expect(card().queryByText(/^Show all/)).toBeNull();
      await one.unmount();
    }
  });
  it('a food picked as a meal says its amount alone, one with another name its name too, and neither has a part', async () => {
    const page = await show(planSlot([food('Overnight oats', '1 jar (250g)', 420, 24, 55, 12)], { name: 'overnight oats' }));
    expect(card().getByText('1 jar (250g)')).toBeTruthy();
    expect(card().getAllByText(/overnight oats/i)).toHaveLength(1);
    expect(card().queryByText('Only part of it')).toBeNull();
    await page.unmount();
    await show(planSlot([food('Overnight oats', '1 jar (250g)', 420, 24, 55, 12)], { name: 'Quick breakfast' }));
    expect(rows()).toEqual(['Overnight oats, 1 jar (250g)']);
    expect(card().queryByText('Only part of it')).toBeNull();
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
    const page = await show(planSlot(items));
    await fireEvent.press(card().getByText('Ate it as planned'));
    expect(await screen.findByText('Chicken rice bowl added to Lunch.')).toBeTruthy();
    expect(writes()).toEqual(WHOLE);
    await page.unmount();
    jest.mocked(foodApi.create).mockClear();
    jest.mocked(logApi.logFood).mockClear();
  }
  mockStore.foodLogs = [eaten('Chicken rice bowl')];
  await show(planSlot(BOWL), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
  expect(screen.getByText('Logged as planned')).toBeTruthy();
});

it('point 5: "Only part of it" stands beside "Something else" for two foods or more, not where one lacks a number, nor on a meal eaten', async () => {
  const page = await show();
  expect(card().getByRole('button', { name: 'Only part of it' })).toBeTruthy();
  expect(card().getByRole('button', { name: 'Something else' })).toBeTruthy();
  await page.unmount();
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
  it('all ticked writes what point 4 writes', async () => {
    await show();
    await open();
    await fireEvent.press(sheet().getByText('Log all 4 foods'));
    expect(await screen.findByText('Chicken rice bowl added to Lunch.')).toBeTruthy();
    expect(writes()).toEqual(WHOLE);
  });
  it('closed and opened again, for the same meal or another one, all foods are ticked', async () => {
    const page = await show();
    await open();
    await tap(/^Avocado/);
    await fireEvent.press(sheet().getByText('Cancel'));
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    await open();
    expect(ticks()).toEqual([true, true, true, true]);
    await tap(/^Avocado/);
    await fireEvent.press(sheet().getByText('Cancel'));
    mockStore.foodLogs = [eaten('Chicken rice bowl')];
    await page.unmount();
    await show(planSlot(BOWL), planSlot(many(3), { id: 's-d', label: 'dinner', name: 'Chilli' }));
    await open();
    expect(ticks()).toEqual([true, true, true]);
    expect(foodApi.create).not.toHaveBeenCalled();
  });
});

describe('points 7 to 9: a part is logged', () => {
  const PART_WRITES = [[expect.objectContaining({ name: PART, calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7, serving_description: '1 serving' })], WHOLE[1]];
  it('writes one entry for the same meal and slot, with the sum and the names of what was eaten; the meal then reads as changed', async () => {
    const page = await show();
    await open();
    await tap(/^Avocado/);
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    expect(await screen.findByText(`${PART} added to Lunch.`)).toBeTruthy();
    expect(writes()).toEqual(PART_WRITES);
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    mockStore.foodLogs = [eaten(PART)];
    await page.unmount();
    await show(planSlot(BOWL), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
    expect(screen.getByText(`Logged with a change: ${PART}`)).toBeTruthy();
    // Point 9: the rest is added as today.
    expect(screen.getByTestId('food-day-add')).toBeTruthy();
    expect(foodApi.create).toHaveBeenCalledTimes(1);
  });
  it('without a signal waits on the phone with its slot, name and numbers, and says so', async () => {
    mockOnline = false;
    await show();
    await open();
    await tap(/^Avocado/);
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'manual', food: expect.objectContaining({ name: PART, calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7 }),
      log: expect.objectContaining({ date: mockToday, meal_type: 'lunch', plan_slot_id: 's-l' }) }), expect.stringMatching(/^pfl_/));
    expect(Alert.alert).toHaveBeenCalledWith('Saved offline', `${PART} will sync when you reconnect.`);
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    expect(logApi.logFood).not.toHaveBeenCalled();
  });
  it('a failure keeps the sheet with its ticks and says why there; the next try logs it once', async () => {
    jest.mocked(logApi.logFood).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await show();
    await open();
    await tap(/^Avocado/);
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    expect(await sheet().findByRole('alert')).toHaveTextContent(/connection/i);
    expect(ticks()).toEqual([true, true, false, true]);
    expect(Alert.alert).not.toHaveBeenCalled();
    jest.mocked(logApi.logFood).mockClear();
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    expect(await screen.findByText(`${PART} added to Lunch.`)).toBeTruthy();
    expect(writes()[1]).toEqual(PART_WRITES[1]);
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
    await fireEvent.press(sheet().getByText('Cancel'));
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
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    await waitFor(() => expect(writes()).toEqual(PART_WRITES));
  });
  it('point 10: past midnight a part goes to the new day, as the whole meal does', async () => {
    const yesterday = addDays(mockToday, -1);
    Object.assign(mockStore, { selectedDate: yesterday, selectedOn: yesterday });
    await show();
    await open();
    await tap(/^Avocado/);
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledWith(expect.objectContaining({ date: mockToday, plan_slot_id: 's-l' })));
  });
  it('two plans on one day: each part goes to its own meal', async () => {
    mockStore.foodLogs = [eaten(PART)];
    await showPlans([planSlot(BOWL)], [planSlot(many(3), { id: 's-2', name: 'Second bowl' })]);
    await open();
    await tap(/^Food 2/);
    await fireEvent.press(sheet().getByText('Log 2 of 3 foods'));
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledWith(expect.objectContaining({ plan_slot_id: 's-2' })));
    expect(foodApi.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Food 1 and food 3', calories: 20 }));
  });
});
