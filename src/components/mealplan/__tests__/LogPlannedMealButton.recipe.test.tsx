/** RECIPE-PAGE-M points 1 to 4: the plan meal's button with words, a servings row and a source of its own, for a recipe. */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';
import { track } from '../../../lib/analytics';
import LogPlannedMealButton, { type OwnMeal, type PlannedMeal } from '../LogPlannedMealButton';

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../services/api', () => ({ foodApi: { create: jest.fn() }, logApi: { logFood: jest.fn(), deleteEntry: jest.fn() } }));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn() }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn() }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: { getState: () => ({ selectedDate: '2026-12-04', refreshShownDay: jest.fn() }) } }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jordan' }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
let mockToday = '2026-12-04';
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => mockToday }));
const netinfo = jest.requireMock('@react-native-community/netinfo');

const OWN: OwnMeal = { button: "Add 1 serving to today's dinner", link: 'Another meal or amount', source: 'recipe', day: '2026-12-04',
  sheet: "Adds one entry to today's food log. The numbers follow the servings; change any that differ." };
const skillet: PlannedMeal = { name: 'Turkey Sweet Potato Skillet', calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4 };
const show = (meal: PlannedMeal = skillet, own: OwnMeal = OWN, slot = 'dinner') => render(<LogPlannedMealButton meal={meal} slot={slot} own={own} />);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
/** Ten taps before the page is drawn again. */
const tenTaps = (name: string) => { const { onClick } = screen.getByRole('button', { name }).props; return act(async () => { for (let i = 0; i < 10; i += 1) onClick({ stopPropagation: () => undefined, persist: () => undefined }); }); };
const ONE = "Add 1 serving to today's dinner: Turkey Sweet Potato Skillet";
const values = () => ['Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)'].map((label) => screen.getByLabelText(label).props.value);
const servings = () => screen.getByTestId('meal-servings').props.children;

beforeEach(() => {
  jest.clearAllMocks();
  netinfo.__reset();
  mockToday = '2026-12-04';
  jest.mocked(foodApi.create).mockResolvedValue({ data: { id: 'food-1' } } as never);
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'entry-1' } } as never);
  jest.mocked(logApi.deleteEntry).mockResolvedValue({ data: {} } as never);
});

it('1: one tap logs one serving, field by field, and counts it as a recipe; Undo takes it back and the link returns', async () => {
  await show();
  await press(ONE);
  await screen.findByText("Added to today's dinner.");
  expect(screen.queryByText(OWN.link)).toBeNull();
  expect(jest.mocked(foodApi.create).mock.calls).toEqual([[{ name: 'Turkey Sweet Potato Skillet', brand_or_restaurant: null, category: 'generic', serving_description: '1 serving', serving_size_grams: 0,
    nutrient_basis: 'PER_SERVING', calories: 511, protein_g: 35.9, carbs_g: 43.4, fat_g: 22.4, tags: [], search_aliases: [] }]]);
  expect(jest.mocked(logApi.logFood).mock.calls).toEqual([[{ date: '2026-12-04', meal_type: 'dinner', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving',
    food_item_id: 'food-1', client_uuid: expect.stringMatching(/^pfl_/) }]]);
  expect(track).toHaveBeenCalledWith('meal_logged', { meal_type: 'dinner', source: 'recipe' });
  await press("Undo, remove Turkey Sweet Potato Skillet from today's food log");
  await screen.findByText("Removed from today's dinner.");
  expect(logApi.deleteEntry).toHaveBeenCalledWith('entry-1');
  expect([screen.getByText(OWN.button), screen.getByText(OWN.link)]).toHaveLength(2);
});
it('1: ten taps before the page is drawn again log once', async () => {
  await show();
  await tenTaps(ONE);
  await screen.findByText("Added to today's dinner.");
  expect([jest.mocked(foodApi.create).mock.calls.length, jest.mocked(logApi.logFood).mock.calls.length]).toEqual([1, 1]);
});
it('1: without a connection it waits in the queue once, with the words of today and no Undo', async () => {
  netinfo.__setState({ isConnected: false });
  await show();
  await tenTaps(ONE);
  await screen.findByText("Saved offline. It syncs to today's dinner when the connection returns.");
  expect(jest.mocked(enqueue).mock.calls).toEqual([[{ kind: 'manual', food: expect.objectContaining({ calories: 511, protein_g: 35.9, carbs_g: 43.4, fat_g: 22.4 }),
    log: { date: '2026-12-04', meal_type: 'dinner', quantity_multiplier: 1, original_quantity: 1, original_unit: 'serving' } }, expect.stringMatching(/^pfl_/)]]);
  expect([screen.queryByText('Undo') === null, screen.queryByText(OWN.link) === null]).toEqual([true, true]);
});
it('1: the answer is lost after the server has logged: the next tap sends the same key, so it is one entry', async () => {
  jest.mocked(logApi.logFood).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
  await show();
  await press(ONE);
  await screen.findByText('The service could not be reached. Check your connection and try again.');
  await press(ONE);
  await screen.findByText("Added to today's dinner.");
  const [first, second] = jest.mocked(logApi.logFood).mock.calls.map(([body]) => (body as { client_uuid?: string }).client_uuid);
  expect(second).toBe(first);
});
it('1: logged at 11:59 PM, undone at 12:01 AM: the right entry goes, and nothing says today', async () => {
  const page = await show(skillet, OWN, 'snack');
  await press(ONE);
  await screen.findByText("Added to today's snacks.");
  mockToday = '2026-12-05';
  await page.rerender(<LogPlannedMealButton meal={skillet} slot="snack" own={OWN} />); // the page draws again when the day turns
  expect(screen.getByText("Added to yesterday's snacks.")).toBeTruthy();
  await fireEvent.press(screen.getByText('Undo'));
  await screen.findByText("Removed from yesterday's snacks.");
  expect(logApi.deleteEntry).toHaveBeenCalledWith('entry-1');
});
it('1: back on the page at another meal or on another day the button stands again; the same meal keeps its Undo', async () => {
  const page = await show();
  const back = (slot: string, day = OWN.day) => page.rerender(<LogPlannedMealButton meal={skillet} slot={slot} own={{ ...OWN, day }} />);
  await press(ONE);
  await screen.findByText('Undo');
  await back('dinner');
  expect(screen.getByText('Undo')).toBeTruthy();
  await back('snack');
  expect([screen.queryByText('Undo') === null, screen.queryByText(OWN.button) !== null]).toEqual([true, true]);
  await press(ONE);
  await screen.findByText('Undo');
  await back('snack', '2026-12-05');
  expect(screen.queryByText('Undo')).toBeNull();
});

it('2: the link opens the sheet at one serving, with the meal of now and the four numbers', async () => {
  await show();
  await press(OWN.link);
  expect(screen.getByText(OWN.sheet)).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Dinner' }).props.accessibilityState).toEqual({ checked: true });
  expect([servings(), values()]).toEqual(['1', ['511', '35.9', '43.4', '22.4']]);
  expect(foodApi.create).not.toHaveBeenCalled();
});
it('2: from 1/2 to 10 in halves; calories whole, grams with one digit; the ends stop', async () => {
  await show();
  await press(OWN.link);
  await press('Fewer servings');
  expect([servings(), values()]).toEqual(['1/2', ['256', '18', '21.7', '11.2']]);
  expect(screen.getByRole('button', { name: 'Fewer servings' })).toBeDisabled();
  await press('More servings');
  await press('More servings');
  expect([servings(), values()]).toEqual(['1 1/2', ['767', '53.9', '65.1', '33.6']]);
  for (let i = 0; i < 17; i += 1) await press('More servings');
  expect([servings(), values()]).toEqual(['10', ['5110', '359', '434', '224']]);
  expect(screen.getByRole('button', { name: 'More servings' })).toBeDisabled();
});
it.each([[0, 1, '1', 511, 35.9], [-1, 0.5, '0.5', 256, 18], [1, 1.5, '1.5', 767, 53.9], [18, 10, '10', 5110, 359]])(
  '2: %i steps from one: the entry holds the sum for the servings, and the quantity only says what was eaten', async (steps, quantity, words, calories, protein) => {
    await show();
    await press(OWN.link);
    for (let i = 0; i < Math.abs(steps); i += 1) await press(steps < 0 ? 'Fewer servings' : 'More servings');
    await fireEvent.press(screen.getByRole('radio', { name: 'Lunch' }));
    await fireEvent.press(screen.getByText('Log to lunch'));
    await screen.findByText("Added to today's lunch.");
    expect(jest.mocked(foodApi.create).mock.calls[0][0]).toMatchObject({ calories, protein_g: protein, serving_description: `${words} serving`, nutrient_basis: 'PER_SERVING' });
    expect(jest.mocked(logApi.logFood).mock.calls[0][0]).toMatchObject({ meal_type: 'lunch', quantity_multiplier: 1, original_quantity: quantity, original_unit: 'serving' });
  });
it('2: a number changed by hand is sent, and stays until the servings change; the sheet opens fresh each time', async () => {
  await show();
  await press(OWN.link);
  await fireEvent.changeText(screen.getByLabelText('Calories'), '480');
  expect(values()[0]).toBe('480');
  await press('More servings');
  expect(values()[0]).toBe('767');
  await fireEvent.changeText(screen.getByLabelText('Calories'), '700');
  await press('Cancel');
  await press(OWN.link);
  expect([servings(), values()[0]]).toEqual(['1', '511']);
  await fireEvent.changeText(screen.getByLabelText('Calories'), '500');
  await fireEvent.press(screen.getByText('Log to dinner'));
  await screen.findByText("Added to today's dinner.");
  expect(jest.mocked(foodApi.create).mock.calls[0][0]).toMatchObject({ calories: 500, protein_g: 35.9 });
});
it('4: with a number missing the button asks: "Log this meal" opens the sheet, and no second link stands under it', async () => {
  await show({ ...skillet, fat: null });
  expect([screen.queryByText(OWN.button) === null, screen.queryByText(OWN.link) === null]).toEqual([true, true]);
  await press('Log this meal: Turkey Sweet Potato Skillet');
  expect(screen.getByText('Enter protein, carbs and fat. Use 0 if there is none.')).toBeTruthy();
  expect(values()).toEqual(['511', '35.9', '43.4', '']);
  expect(foodApi.create).not.toHaveBeenCalled();
});
it('3: without the words of its own the plan button is as before: its words, its sheet, its source, no servings row, no link', async () => {
  await render(<LogPlannedMealButton meal={{ ...skillet, calories: 511.4 }} slot="09:30" planSlotId="s1" />);
  await press('Log this meal: Turkey Sweet Potato Skillet');
  expect(screen.getByText("Adds one entry to today's food log. Values come from your meal plan; change any that differ.")).toBeTruthy();
  expect([screen.queryByText('Servings') === null, screen.queryByText(OWN.link) === null, values()[0]]).toEqual([true, true, '511.4']);
  await fireEvent.press(screen.getByRole('radio', { name: 'Dinner' }));
  await fireEvent.press(screen.getByText('Log to dinner'));
  await waitFor(() => expect(track).toHaveBeenCalledWith('meal_logged', { meal_type: 'dinner', source: 'meal_plan' }));
  mockToday = '2026-12-05';
  await screen.rerender(<LogPlannedMealButton meal={skillet} slot="09:30" planSlotId="s1" />);
  expect(screen.getByText("Added to today's dinner.")).toBeTruthy();
});
