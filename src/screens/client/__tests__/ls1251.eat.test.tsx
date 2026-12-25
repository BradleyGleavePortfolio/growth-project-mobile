/**
 * LS lens, growth-project-mobile#1251 round 1: attacks on a meal logged in part. The head is the builder's own (mealFoods.test.tsx).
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

import { reached, type Drawn } from '../../../testSupport/voiceOver';

/** Point 4: what one tap on the whole meal sends, the same with and without foods. */
const WHOLE = [
  [expect.objectContaining({ name: 'Chicken rice bowl', serving_description: '1 serving', nutrient_basis: 'PER_SERVING', calories: 620, protein_g: 56, carbs_g: 62, fat_g: 17 })],
  [{ date: mockToday, meal_type: 'lunch', food_item_id: 'food-new', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', plan_slot_id: 's-l', client_uuid: 'key' }],
];
const lost = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });

describe('LS: the right meal, the right day', () => {
  it.each([['preworkout', 'snack'], ['postworkout', 'snack'], ['dinner', 'dinner'], ['breakfast', 'breakfast']])('a part of a %s goes to %s under its own slot, from all three pages', async (label, meal) => {
    const mine = planSlot(BOWL, { id: 's-x', label, name: 'Bowl X' });
    const tab = await show(mine);
    await logThree();
    await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
    await tab.unmount();
    for (const Page of [ClientDailyMealPlanScreen, PlanMealScreen]) {
      const one = await page(Page, mine);
      await logThree();
      await screen.findByText(/^Added to today's/);
      await one.unmount();
    }
    expect(jest.mocked(logApi.logFood).mock.calls.map(([x]) => [x.meal_type, x.plan_slot_id, x.date])).toEqual([1, 2, 3].map(() => [meal, 's-x', mockToday]));
    expect(jest.mocked(foodApi.create).mock.calls.map(([x]) => x.name)).toEqual([PART, PART, PART]);
  });
  it('two meals of the day page: ticks of one never stand in the sheet of the other, and each logs its own', async () => {
    await page(ClientDailyMealPlanScreen, planSlot(BOWL), planSlot(many(4), { id: 's-d', label: 'dinner', name: 'Dinner' }));
    await fireEvent.press(await screen.findByLabelText('Only part of it: Chicken rice bowl'));
    await tap(/^Avocado/);
    await press('Cancel');
    await fireEvent.press(screen.getByLabelText('Only part of it: Dinner'));
    expect(ticks()).toEqual([true, true, true, true]);
    await tap(/^Food 4/);
    await press('Log 3 of 4 foods');
    await screen.findByText("Added to today's dinner.");
    expect(writes()).toEqual([[expect.objectContaining({ name: 'Food 1, food 2 and food 3', calories: 30, protein_g: 3, carbs_g: 3, fat_g: 0 })], [expect.objectContaining({ plan_slot_id: 's-d', meal_type: 'dinner' })]]);
    await fireEvent.press(screen.getByLabelText('Only part of it: Chicken rice bowl'));
    expect(ticks()).toEqual([true, true, true, true]);
  });
  it('a failed part, cancelled, then the whole meal: the whole is main\'s request to the letter and the reason is gone', async () => {
    for (const Page of [ClientDailyMealPlanScreen, PlanMealScreen]) {
      jest.mocked(foodApi.create).mockClear();
      jest.mocked(logApi.logFood).mockClear();
      jest.mocked(foodApi.create).mockRejectedValueOnce(lost());
      const one = await page(Page, planSlot(BOWL));
      await logThree();
      await sheet().findByRole('alert');
      await press('Cancel');
      expect(screen.queryByText(/could not be reached/)).toBeNull();
      await fireEvent.press(screen.getByText('Ate it as planned'));
      await screen.findByText("Added to today's lunch.");
      const [foods, entries] = writes();
      expect([foods[1], entries]).toEqual([WHOLE[0][0], WHOLE[1]]);
      await one.unmount();
    }
  });
});

it('LS: whole meal, every field as main sends it, from all three pages with foods', async () => {
  const tab = await show();
  await fireEvent.press(card().getByText('Ate it as planned'));
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
  await tab.unmount();
  for (const Page of [ClientDailyMealPlanScreen, PlanMealScreen]) {
    const one = await page(Page, planSlot(BOWL));
    await fireEvent.press(await screen.findByText('Ate it as planned'));
    await screen.findByText("Added to today's lunch.");
    await one.unmount();
  }
  const food1 = { name: 'Chicken rice bowl', brand_or_restaurant: null, category: 'generic', serving_description: '1 serving', serving_size_grams: 0, nutrient_basis: 'PER_SERVING', calories: 620, protein_g: 56, carbs_g: 62, fat_g: 17, tags: [], search_aliases: [] };
  expect(writes()).toEqual([[food1, food1, food1], [WHOLE[1][0], WHOLE[1][0], WHOLE[1][0]]]);
});

it('LS: a lost answer, then other ticks: one entry for one meal', async () => {
  jest.mocked(logApi.logFood).mockRejectedValueOnce(lost());
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await show();
  await logThree();
  await sheet().findByRole('alert');
  await tap(/^Broccoli/);
  await press('Log 2 of 4 foods');
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(2));
  expect(new Set(jest.mocked(logApi.logFood).mock.calls.map(([x]) => x.client_uuid)).size).toBe(1);
});

it('LS: the meal is logged on another phone while the sheet stands: it is not logged a second time', async () => {
  await show(planSlot(BOWL), planSlot(null, { id: 's-d', label: 'dinner', name: 'Chilli' }));
  await open();
  mockStore.foodLogs = [eaten('Chicken rice bowl')];
  await act(() => client.invalidateQueries());
  await tap(/^Avocado/);
  await press('Log 3 of 4 foods');
  await act(async () => { await Promise.resolve(); });
  expect(logApi.logFood).not.toHaveBeenCalled();
});

it('LS: VoiceOver on the sheet: one stop a food, with its state, then the sum, the button and Cancel', async () => {
  await show();
  await open();
  await tap(/^Avocado/);
  const root = screen.getByTestId('part-of-meal-sheet') as unknown as Drawn;
  expect(reached(root).map((x) => [x.says.replace(/\u00A0/g, ' '), x.role])).toEqual([
    ['Only part of it', undefined], ['Chicken rice bowl', 'header'], ['Tap what you did not eat.', undefined],
    ['Chicken breast, grilled, 150 g, 248 kcal', 'checkbox'], ['White rice, cooked, 1 cup, 205 kcal', 'checkbox'], ['Avocado, 70 g, 112 kcal', 'checkbox'], ['Broccoli, steamed, 1 cup, 55 kcal', 'checkbox'],
    ['508 kcal, 55 g protein, 56 g carbs, 7 g fat.', undefined], ['Log 3 of 4 foods', 'button'], ['Cancel', expect.stringMatching(/button|link/)],
  ]);
});

it('LS: with 7 foods, "Show all" of one day is not carried to the next meal once this one is eaten', async () => {
  const tab = await show(planSlot(many(7)), planSlot(many(9), { id: 's-d', label: 'dinner', name: 'Chilli' }));
  await fireEvent.press(card().getByText('Show all 7'));
  mockStore.foodLogs = [eaten(PART)];
  mockPlan = planDay(mockToday, [planSlot(many(7)), planSlot(many(9), { id: 's-d', label: 'dinner', name: 'Chilli', })]);
  await tab.rerender(<QueryClientProvider client={client}><LogScreen suspended /></QueryClientProvider>);
  await act(() => client.invalidateQueries());
  expect(card().getByText('Chilli')).toBeTruthy();
  expect(rows()).toHaveLength(5);
});
