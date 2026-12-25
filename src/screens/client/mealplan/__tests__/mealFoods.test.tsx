/**
 * MEAL-FOODS-EAT-M on the plan's day page and the meal's own page: the foods, the door, "YOUR PORTION", and only a part of a
 * meal through the plan's own log button, with its Undo. The real pages, button, sheet and submitters; the network is made up.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ClientDailyMealPlanScreen from '../../ClientDailyMealPlanScreen';
import PlanMealScreen from '../PlanMealScreen';
import { foodApi, listsApi, logApi, recipesApi } from '../../../../services/api';
import { enqueue } from '../../../../services/foodLogQueue';
import { BOWL, food, many, planDay, planSlot } from '../../../../testSupport/planFoods';
import { getTodayString } from '../../../../utils/date';

const mockNavigate = jest.fn();
let mockParams: object | undefined;
let mockPlan: unknown;
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => {
  const navigation = { navigate: (...a: unknown[]) => mockNavigate(...a), goBack: jest.fn() };
  return { useRoute: () => ({ params: mockParams }), useNavigation: () => navigation, useFocusEffect: jest.fn(), NavigationContext: jest.requireActual('react').createContext(navigation) };
});
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('react-native/Libraries/Components/RefreshControl/RefreshControl', () => ({ __esModule: true, default: (p: object) => jest.requireActual('react').createElement('View', p) }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: null }) }));
jest.mock('../../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : { name: 'Sam Reid' } })) },
  recipesApi: { getById: jest.fn() }, listsApi: { bulkAdd: jest.fn() }, foodApi: { create: jest.fn() },
  logApi: { getDaily: jest.fn(), logFood: jest.fn(), deleteEntry: jest.fn() },
}));
jest.mock('../../../../services/foodLogQueue', () => ({ enqueue: jest.fn() }));
jest.mock('../../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn() }));
jest.mock('../../../../lib/analytics', () => ({ track: jest.fn() }));

const TODAY = getTodayString();
const netinfo = jest.requireMock('@react-native-community/netinfo');
const PART = 'Chicken breast, white rice and broccoli';
const page = async (Page: React.ComponentType, ...meals: ReturnType<typeof planSlot>[]) => {
  mockPlan = planDay(TODAY, meals);
  mockParams = Page === PlanMealScreen ? { date: TODAY, slotId: meals[0].id } : undefined;
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);
};
const entry = (name: string, slot = 's-l') => ({ id: 'e1', meal_type: 'lunch', plan_slot_id: slot, quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving', calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7,
  food_item: { id: 'f', name, calories: 508, protein_g: 55, carbs_g: 56, fat_g: 7, nutrient_basis: 'PER_SERVING' } });
const made = () => jest.mocked(foodApi.create).mock.calls.map(([x]) => { const { name, calories } = x as { name: string; calories: number }; return [name, calories]; });
const sheet = () => within(screen.getByTestId('part-of-meal-sheet'));

beforeEach(() => {
  jest.clearAllMocks();
  netinfo.__reset();
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as never);
  jest.mocked(foodApi.create).mockResolvedValue({ data: { id: 'food-new' } } as never);
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'entry-new' } } as never);
  jest.mocked(logApi.deleteEntry).mockResolvedValue({ data: {} } as never);
  jest.mocked(listsApi.bulkAdd).mockResolvedValue({ data: { added: 2 } } as never);
  jest.mocked(recipesApi.getById).mockResolvedValue({ data: { id: 'r1', title: 'Bowl', ingredients: ['600 g chicken', '300 g rice'], instructions: ['Cook it.'], allergens: [], allergens_declared: true, servings: 4 } } as never);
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
  expect(mockNavigate).toHaveBeenCalledWith('PlanMeal', { date: TODAY, slotId: 's-b' });
});

describe('point 3: the meal\'s page', () => {
  it('foods and a recipe: "YOUR PORTION" first, then the recipe as today, whose lines go to the grocery list', async () => {
    await page(PlanMealScreen, planSlot(BOWL, { recipe: 'r1' }));
    const mine = within(await screen.findByTestId('plan-meal-portion'));
    for (const words of ['YOUR PORTION', 'Avocado', '70 g']) expect(mine.getByText(words)).toBeTruthy();
    await screen.findByTestId('plan-meal-method');
    const order = JSON.stringify(screen.toJSON());
    expect(['plan-meal-portion', 'plan-meal-ingredients', 'plan-meal-allergens', 'plan-meal-method'].map((id) => order.indexOf(`"${id}"`))).toEqual(
      ['plan-meal-portion', 'plan-meal-ingredients', 'plan-meal-allergens', 'plan-meal-method'].map((id) => order.indexOf(`"${id}"`)).sort((a, b) => a - b));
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
  it('a part, its Undo, then the whole meal: one entry each', async () => {
    await page(Page, planSlot(BOWL));
    await fireEvent.press(await screen.findByText('Only part of it'));
    await fireEvent.press(sheet().getByRole('checkbox', { name: /^Avocado/ }));
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    expect(await screen.findByText("Added to today's lunch.")).toBeTruthy();
    expect(screen.queryByTestId('part-of-meal-sheet')).toBeNull();
    expect(screen.queryByText('Only part of it')).toBeNull();
    expect(made()).toEqual([[PART, 508]]);
    expect(logApi.logFood).toHaveBeenCalledWith(expect.objectContaining({ date: TODAY, meal_type: 'lunch', plan_slot_id: 's-l', quantity_multiplier: 1 }));
    await fireEvent.press(screen.getByText('Undo'));
    expect(logApi.deleteEntry).toHaveBeenCalledWith('entry-new');
    await fireEvent.press(await screen.findByText('Ate it as planned'));
    await screen.findByText("Added to today's lunch.");
    expect(made()).toEqual([[PART, 508], ['Chicken rice bowl', 620]]);
  });
  it('without a signal, and with one that is lost', async () => {
    netinfo.__setState({ isConnected: false });
    const away = await page(Page, planSlot(BOWL));
    await fireEvent.press(await screen.findByText('Only part of it'));
    await fireEvent.press(sheet().getByRole('checkbox', { name: /^Avocado/ }));
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    expect(await screen.findByText("Saved offline. It syncs to today's lunch when the connection returns.")).toBeTruthy();
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ food: expect.objectContaining({ name: PART }), log: expect.objectContaining({ plan_slot_id: 's-l' }) }), expect.anything());
    await away.unmount();
    netinfo.__reset();
    jest.mocked(foodApi.create).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    await page(Page, planSlot(BOWL));
    await fireEvent.press(await screen.findByText('Only part of it'));
    await fireEvent.press(sheet().getByRole('checkbox', { name: /^Avocado/ }));
    await fireEvent.press(sheet().getByText('Log 3 of 4 foods'));
    expect(await sheet().findByRole('alert')).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(sheet().getAllByRole('checkbox').map((r) => r.props.accessibilityState.checked)).toEqual([true, true, false, true]);
  });
});

it('points 5 and 10: every meal of the day page still to eat has it, one eaten or without numbers has not; another day has no button at all', async () => {
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [entry(PART)] } } as never);
  const day = await page(ClientDailyMealPlanScreen, planSlot(BOWL), planSlot(many(2), { id: 's-s', label: 'snack', name: 'Snack' }), planSlot(many(3), { id: 's-d', label: 'dinner', name: 'Dinner' }),
    planSlot([{ name: 'Milk', grams: 200 }, ...BOWL], { id: 's-p', label: 'postworkout', name: 'Shake' }));
  expect(await screen.findByText(`Logged with a change: ${PART}`)).toBeTruthy();
  await waitFor(() => expect(screen.getAllByText('Only part of it')).toHaveLength(2));
  await day.unmount();
  mockPlan = planDay('2027-01-05', [planSlot(BOWL)]);
  mockParams = { date: '2027-01-05', slotId: 's-l' };
  await render(<QueryClientProvider client={new QueryClient()}><PlanMealScreen /></QueryClientProvider>);
  await screen.findByTestId('plan-meal-ingredients');
  expect(screen.queryByText(/Ate it as planned|Only part of it/)).toBeNull();
});
