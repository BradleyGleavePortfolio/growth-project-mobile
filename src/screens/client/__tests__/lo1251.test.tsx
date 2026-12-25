/** LO lens on #1251: attacks. Never merge. */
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

const LOST = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const decimals = () => { const m = planSlot(BOWL); Object.assign(m.meal_template, { calories_kcal: 620.25, protein_g: 56.25, carbs_g: 61.96, fats_g: 17.04 }); return m; };

it('LO 1: the whole meal through its button and through "Log all 4 foods" is one and the same request, field by field, on all three pages', async () => {
  const sent: unknown[] = [];
  for (const [where, Page] of [['tab', LogScreen], ['day', ClientDailyMealPlanScreen], ['meal', PlanMealScreen]] as const) {
    for (const way of ['button', 'sheet'] as const) {
      const tree = where === 'tab' ? await show(decimals()) : await page(Page, decimals());
      if (way === 'button') await fireEvent.press(await screen.findByText('Ate it as planned'));
      else { await open(); await press('Log all 4 foods'); }
      await waitFor(() => expect(logApi.logFood).toHaveBeenCalledTimes(1));
      sent.push(writes());
      await tree.unmount();
      jest.mocked(foodApi.create).mockClear(); jest.mocked(logApi.logFood).mockClear();
    }
  }
  console.log('LO-WHOLE', JSON.stringify(sent[0]));
  for (const one of sent) expect(one).toEqual(sent[0]);
});

it('LO 2: a day in the past keeps its own day for a part', async () => {
  const past = addDays(mockToday, -2);
  Object.assign(mockStore, { selectedDate: past, selectedOn: mockToday });
  await show();
  await logThree();
  await waitFor(() => expect(logApi.logFood).toHaveBeenCalledWith(expect.objectContaining({ date: past, plan_slot_id: 's-l' })));
});

it('LO 3: the answer is lost, then other foods are ticked: how many keys are sent', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.mocked(logApi.logFood).mockRejectedValueOnce(LOST());
  await show();
  await logThree();
  await sheet().findByRole('alert');
  await tap(/^Broccoli/);
  await press('Log 2 of 4 foods');
  await screen.findByText('Chicken breast and white rice added to Lunch.');
  const keys = jest.mocked(logApi.logFood).mock.calls.map(([x]) => x.client_uuid);
  console.log('LO-LOST-THEN-OTHER keys', new Set(keys).size);
  expect(keys).toHaveLength(2);
});

it('LO 4: the reason of a failure goes when the sheet is closed and opened again, and does not stand under the button', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  for (const [where, Page] of [['tab', LogScreen], ['day', ClientDailyMealPlanScreen], ['meal', PlanMealScreen]] as const) {
    jest.mocked(logApi.logFood).mockRejectedValueOnce(LOST());
    const tree = where === 'tab' ? await show() : await page(Page, planSlot(BOWL));
    await logThree();
    const why = String((await sheet().findByRole('alert')).props.children);
    await press('Cancel');
    expect(screen.queryByText(why)).toBeNull();
    await open();
    expect(sheet().queryByRole('alert')).toBeNull();
    expect(ticks()).toEqual([true, true, true, true]);
    await tree.unmount();
  }
});

it('LO 5: two taps on a slow line write one entry, on each page', async () => {
  for (const [where, Page] of [['tab', LogScreen], ['day', ClientDailyMealPlanScreen], ['meal', PlanMealScreen]] as const) {
    let answer: (v: unknown) => void = () => undefined;
    jest.mocked(foodApi.create).mockImplementationOnce(() => new Promise((done) => { answer = done; }) as never);
    const tree = where === 'tab' ? await show() : await page(Page, planSlot(BOWL));
    await open();
    await tap(/^Avocado/);
    const button = sheet().getByTestId('part-of-meal-log');
    await fireEvent.press(button);
    await fireEvent.press(button);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => answer({ data: { id: 'food-new' } }));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    console.log('LO-TWO-TAPS', where, jest.mocked(foodApi.create).mock.calls.length, jest.mocked(logApi.logFood).mock.calls.length);
    expect(jest.mocked(logApi.logFood).mock.calls).toHaveLength(1);
    await tree.unmount();
    jest.mocked(foodApi.create).mockClear(); jest.mocked(logApi.logFood).mockClear();
  }
});

it('LO 6: a client with no coach sees the usual day as before: no foods, no door, no part', async () => {
  mockPlan = { date: mockToday, assignments: [], changes_today: [] };
  await draw(LogScreen);
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(screen.queryByText(/Only part of it|Foods and grocery list|^Show all/)).toBeNull();
});

it('LO 7: the button of the page behind is not pressed through the sheet, and Back on Android closes it', async () => {
  await show();
  await open();
  type Node = { props: Record<string, unknown>; children: unknown[] | null };
  const find = (x: unknown): Node[] => (Array.isArray(x) ? x.flatMap(find) : x && typeof x === 'object' ? [...(typeof (x as Node).props?.onRequestClose === 'function' ? [x as Node] : []), ...find((x as Node).children ?? [])] : []);
  const modal = find(screen.toJSON())[0];
  await act(async () => { (modal.props.onRequestClose as () => void)(); });
  expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
  expect(logApi.logFood).not.toHaveBeenCalled();
});
