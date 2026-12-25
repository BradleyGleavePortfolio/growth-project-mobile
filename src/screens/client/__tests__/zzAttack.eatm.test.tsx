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


const WHOLE = 0;
const say = (n: string, v: unknown) => process.stdout.write(`ATTACK ${n}: ${JSON.stringify(v)}\n`);
it('the coach takes the meal out while the sheet stands, on three pages', async () => {
  const tab = await show(planSlot(BOWL), planSlot(many(2), { id: 's-d', label: 'dinner', name: 'Chilli' }));
  await open(); await tap(/^Avocado/);
  mockPlan = planDay(mockToday, [planSlot(many(2), { id: 's-d', label: 'dinner', name: 'Chilli' })]);
  await act(() => client.invalidateQueries());
  await waitFor(() => expect(screen.queryByText('UP NEXT, LUNCH')).toBeNull());
  say('Food tab, meal gone: sheet stands', [!!screen.queryByTestId('part-of-meal-sheet')]);
  await press('Log 3 of 4 foods');
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalled());
  say('Food tab, meal gone: written', writes());
  await tab.unmount();
  for (const Page of [ClientDailyMealPlanScreen, PlanMealScreen]) {
    jest.mocked(foodApi.create).mockClear();
    const it_ = await page(Page, planSlot(BOWL), planSlot(many(2), { id: 's-d', label: 'dinner', name: 'Chilli' }));
    await open(); await tap(/^Avocado/);
    mockPlan = planDay(mockToday, [planSlot(many(2), { id: 's-d', label: 'dinner', name: 'Chilli' })]);
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull());
    say(`${Page.name}, meal gone: sheet closed, written`, jest.mocked(foodApi.create).mock.calls.length);
    await it_.unmount();
  }
});
it('foods of 0 kcal; names with commas, quotes and 200 letters', async () => {
  const zero = await show(planSlot([food('Water', '1 cup', 0, 0, 0, 0), food('Black coffee, brewed', '1 cup', 0, 0, 0, 0), food('Tea', '1 cup', 0, 0, 0, 0)]));
  await open(); await tap(/^Tea/);
  expect(sheet().getByRole('button', { name: 'Log 2 of 3 foods' })).toBeEnabled();
  await press('Log 2 of 3 foods');
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalled());
  say('0 kcal', writes()[0]);
  await zero.unmount(); jest.mocked(foodApi.create).mockClear(); jest.mocked(logApi.logFood).mockClear();
  await show(planSlot([food(`Mom's "best", ${'x'.repeat(200)}`, '1 "big" cup, heaped', 100, 1, 1, 1), food('y'.repeat(200), '1 g', 50, 1, 1, 1), food('Tea', '1 cup', 0, 0, 0, 0)]));
  await open(); await tap(/^Tea/); await press('Log 2 of 3 foods');
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalled());
  say('200 letters', writes()[0]);
});
it('the page is left while a part is on its way; the sheet of a meal on a day read again', async () => {
  let answer: (v: unknown) => void = () => undefined;
  jest.mocked(foodApi.create).mockImplementationOnce(() => new Promise((done) => { answer = done; }) as never);
  const tab = await show(); await logThree(); await tab.unmount();
  await act(async () => answer({ data: { id: 'food-new' } }));
  say('left while sent', writes()[1]);
});
