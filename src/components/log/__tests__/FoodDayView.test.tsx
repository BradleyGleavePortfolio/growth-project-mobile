// The Food tab's day (UI-3, now drawn as C2 Style C): every tap on the coached plan day and the coachless usual day
// arrives somewhere real; the classic Food log stays when the flag is off or a read fails; a week with no usual
// meal is the first day (C_first).
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import { addDays, getTodayString } from '../../../utils/date';
import { weekday } from '../../../utils/log/foodDay';
import type { FoodLog } from '../../../types';

const mockGet = jest.fn();
const mockNavigate = jest.fn();
const mockDaily = jest.fn();
const mockMessageCoach = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: mockMessageCoach }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));

// FIX-930R2 (LO-930R2 B1 class): a fixed clock, never the real date, set before today is read below. Only Date is
// faked (and keeps ticking); timers stay real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();
const template = (name: string, kcal: number, items: unknown[] = []) => ({
  name, calories_kcal: kcal, protein_g: 30, carbs_g: 20, fats_g: 5, items,
});
const planDay = { date: today, assignments: [{ daily_meal_plan: { name: 'Lean week 2', notes: 'Protein first at lunch.', slots: [
  { id: 'b', slot_label: 'breakfast', order: 0, meal_template: template('Overnight oats', 390) },
  { id: 's', slot_label: 'snack', order: 0, meal_template: template('Greek yogurt and berries', 210, [{ name: 'Greek yogurt', grams: 250 }]) },
  { id: 'd', slot_label: 'dinner', order: 0, meal_template: template('Salmon and rice', 610) },
] } }] };
const log = (id: string, mealType: FoodLog['mealType'], foodName: string, calories: number, planSlotId?: string): FoodLog => ({
  id, userId: 'u', coachId: 'c', date: today, mealType, foodName, calories, protein: 20, carbs: 10, fat: 5,
  quantity: 1, unit: 'serving', createdAt: `${today}T08:00:00.000`, planSlotId,
});
const logs = [log('1', 'breakfast', 'Overnight oats', 390, 'b'), log('2', 'lunch', 'Coffee with milk', 30)];

function serve(plan: unknown, fail = false) {
  mockGet.mockImplementation(async (url: string) => {
    if (url.startsWith('/me/meal-plan/today')) {
      if (fail) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
      return { data: plan };
    }
    if (url === '/v1/clients/me/coach') return { data: { name: 'Jordan Hale' } };
    if (url.startsWith('/assignments/me')) return { data: { items: [], nextCursor: null } };
    throw new Error(`unexpected GET ${url}`);
  });
}

const props = {
  onDateChange: jest.fn(), onLogPlanned: jest.fn(), onRepeat: jest.fn(), onSomethingElse: jest.fn(), onEditFood: jest.fn(),
};
type Over = Partial<React.ComponentProps<typeof FoodDayGate>>;
async function show(over: Over = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (o: Over) => (
    <QueryClientProvider client={client}>
      <FoodDayGate on coached nowMin={13 * 60} selectedDate={today} foodLogs={logs} eaten={{ calories: 420, protein: 40 }}
        targets={{ calories: 1250, protein: 120 }} ready saving={false} notes={null} water={<Text>Water card</Text>}
        {...props} {...o}>
        <Text>Classic food log</Text>
      </FoodDayGate>
    </QueryClientProvider>
  );
  const view = await render(tree(over));
  return Object.assign(view, { client, update: (o: Over) => view.rerender(tree(o)) });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDaily.mockResolvedValue({ data: { entries: [] } });
});

it('shows the coach plan as the Style C day: masthead, timeline, now line, the next meal ready to log', async () => {
  serve(planDay);
  await show();
  expect(await screen.findByText("Jordan's plan for today")).toBeTruthy();
  expect(screen.queryByText("Today's meals")).toBeNull();
  expect(screen.getByText('\u201CProtein first at lunch.\u201D')).toBeTruthy();
  expect(screen.getByText('830 kcal and 80 g protein left.')).toBeTruthy();
  expect(screen.getByText('Logged as planned')).toBeTruthy();
  expect(screen.getByTestId('food-day-now')).toBeTruthy();
  expect(screen.getByText('UP NEXT, SNACK')).toBeTruthy();
  expect(screen.getByLabelText('Greek yogurt, 250 g')).toBeTruthy();
  expect(screen.getByText('EXTRAS, NOT IN THE PLAN')).toBeTruthy();
  expect(screen.getByText('Logged to lunch')).toBeTruthy();
  expect(screen.getByText('Water card')).toBeTruthy();
  expect(screen.queryByText('IF YOU EAT THE REST AS PLANNED')).toBeNull();
  expect(screen.queryByText('Classic food log')).toBeNull();
  expect(screen.queryAllByTestId(/^food-day-(tag|plan)-/)).toHaveLength(0);
});

// UI-3c (owner 10-19): a newer "Morning smoothies" plan on the same day as "Lean week 2", the newer one sent twice.
const smoothies = { id: 'smoothies', name: 'Morning smoothies', notes: 'Blend it the night before.', slots: [
  { id: 'm', slot_label: 'breakfast', order: 0, meal_template: template('Berry smoothie', 300) },
] };
const twoPlans = { date: today, assignments: [{ daily_meal_plan: smoothies }, { daily_meal_plan: { ...planDay.assignments[0].daily_meal_plan, id: 'lean' } },
  { daily_meal_plan: smoothies }] };

it('UI-3c: shows both plans in one card and one list, each meal tagged with its plan, and logs each meal to its own plan', async () => {
  serve(twoPlans);
  const view = await show();
  expect(await screen.findByText("Jordan's plans for today")).toBeTruthy();
  // One line per plan, newest first, each with its own note under it; the plan sent twice shows once.
  const rows = screen.getAllByTestId(/^food-day-plan-/);
  expect(rows.map((r) => r.props.testID)).toEqual(['food-day-plan-smoothies', 'food-day-plan-lean']);
  expect(within(rows[0]).getByText('Morning smoothies')).toBeTruthy();
  expect(within(rows[0]).getByText('\u201CBlend it the night before.\u201D')).toBeTruthy();
  expect(within(rows[1]).getByText('Lean week 2')).toBeTruthy();
  expect(within(rows[1]).getByText('\u201CProtein first at lunch.\u201D')).toBeTruthy();
  // The timeline: the done breakfast at its log time, the now line, then the meals with no time in plan order.
  expect(screen.getAllByText(/^(Berry smoothie|Overnight oats|Greek yogurt and berries|Salmon and rice)$/).map((t) => t.props.children))
    .toEqual(['Overnight oats', 'Berry smoothie', 'Greek yogurt and berries', 'Salmon and rice']);
  expect(screen.getByText('UP NEXT, BREAKFAST')).toBeTruthy();
  expect(within(screen.getByTestId('food-day-next')).getByTestId('food-day-tag-m')).toBeTruthy();
  expect(within(screen.getByTestId('food-day-tag-m')).getByText('Morning smoothies')).toBeTruthy();
  expect(['b', 's', 'd'].map((k) => within(screen.getByTestId(`food-day-tag-${k}`)).getByText('Lean week 2'))).toHaveLength(3);
  expect(screen.getByLabelText('8:00 am. Breakfast. Overnight oats. Logged as planned. 390 kcal. From Lean week 2.')).toBeTruthy();
  expect(screen.getByLabelText('Dinner. Salmon and rice. 610 kcal. From Lean week 2.')).toBeTruthy();
  expect(screen.getByText('EXTRAS, NOT IN THE PLAN')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('food-day-primary'));
  expect(props.onLogPlanned).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'm', name: 'Berry smoothie', plan: 'Morning smoothies' }));
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('breakfast', { planSlotId: 'm' });
  // The smoothie logged for its plan: both breakfasts are done, and the other plan's snack is up next with its tag.
  await view.update({ foodLogs: [...logs, log('3', 'breakfast', 'Berry smoothie', 300, 'm')], eaten: { calories: 720, protein: 60 } });
  expect(screen.getByText('UP NEXT, SNACK')).toBeTruthy();
  expect(screen.getByLabelText('8:00 am. Breakfast. Berry smoothie. Logged as planned. 300 kcal. From Morning smoothies.')).toBeTruthy();
  expect(within(screen.getByTestId('food-day-next')).getByText('Lean week 2')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('snack', { planSlotId: 's' });
});

it('sends every tap to a real Food log path', async () => {
  serve(planDay);
  await show();
  await fireEvent.press(await screen.findByTestId('food-day-primary'));
  expect(props.onLogPlanned).toHaveBeenCalledWith(expect.objectContaining({ name: 'Greek yogurt and berries', mealType: 'snack', kcal: 210 }));
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('snack', { planSlotId: 's' });
  await fireEvent.press(screen.getByLabelText('Coffee with milk, logged to lunch, 30 kcal'));
  expect(props.onEditFood).toHaveBeenLastCalledWith(logs[1]);
  await fireEvent.press(screen.getByTestId('food-day-slot-b'));
  await fireEvent.press(screen.getByLabelText('Overnight oats, 390 kcal'));
  expect(props.onEditFood).toHaveBeenLastCalledWith(logs[0]);
  await fireEvent.press(screen.getByLabelText('Previous day'));
  await fireEvent.press(screen.getByLabelText('Next day'));
  expect(props.onDateChange).toHaveBeenCalledTimes(2);
  // The now line's Add (1:00 pm) is an extra to the meal of the clock.
  await fireEvent.press(screen.getByTestId('food-day-add'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch');
  expect(screen.queryByTestId('food-day-bell')).toBeNull();
});

it('keeps an extra out of a day with every meal open, and lets Something else fill the meal up next', async () => {
  serve(planDay);
  const coffee = log('9', 'breakfast', 'Coffee with milk', 30);
  // Added through Extras "Add" under the plan meal's own name: no link, so still an extra.
  const oats = log('11', 'breakfast', 'Overnight oats', 390);
  const view = await show({ foodLogs: [], eaten: { calories: 0, protein: 0 } });
  await fireEvent.press(await screen.findByTestId('food-day-add'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch');
  await view.update({ foodLogs: [oats], eaten: { calories: 390, protein: 20 } });
  expect(screen.getByLabelText('Overnight oats, logged to breakfast, 390 kcal')).toBeTruthy();
  await view.update({ foodLogs: [coffee], eaten: { calories: 30, protein: 20 } });
  expect(screen.getByText('UP NEXT, BREAKFAST')).toBeTruthy();
  expect(screen.getByText('Logged to breakfast')).toBeTruthy();
  expect(screen.getByText('1,220 kcal and 100 g protein left.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('breakfast', { planSlotId: 'b' });
  await view.update({ foodLogs: [coffee, log('10', 'breakfast', 'Toast', 200, 'b')], eaten: { calories: 230, protein: 40 } });
  expect(await screen.findByText('Logged with a change: Toast')).toBeTruthy();
  expect(screen.getByText('UP NEXT, SNACK')).toBeTruthy();
  expect(screen.getByText('Logged to breakfast')).toBeTruthy();
});

it('rebuilds a done meal from the server rows alone: relaunch, sign-in again, cleared cache, another phone', async () => {
  serve(planDay);
  // A fresh QueryClient and nothing but the day's rows, as after any of those: the link is on the entry.
  await show({ foodLogs: [log('10', 'breakfast', 'Toast', 200, 'b')], eaten: { calories: 200, protein: 20 } });
  expect(await screen.findByText('Logged with a change: Toast')).toBeTruthy();
  expect(screen.getByText('UP NEXT, SNACK')).toBeTruthy();
});

it('stays calm over the target: how far above, protein against its target, tomorrow fresh (C_over)', async () => {
  serve(planDay);
  await show({ eaten: { calories: 1430, protein: 96 } });
  expect(await screen.findByText("180 kcal above today's target. Protein 96 of 120 g.")).toBeTruthy();
  expect(screen.getByText('Tomorrow starts fresh at 1,250 kcal.')).toBeTruthy();
  expect(screen.queryByText(/kcal and .* left\.$/)).toBeNull();
});

it('shows the day skeleton, not the classic log, while the plan is still loading', async () => {
  mockGet.mockReturnValue(new Promise(() => {}));
  await show();
  expect(screen.getByTestId('food-day-loading')).toBeTruthy();
  expect(screen.getByLabelText("Loading today's meals")).toBeTruthy();
  expect(screen.queryByText('Classic food log')).toBeNull();
});

it('keeps the meals of the day to be seen when the plan cannot load, with a working retry', async () => {
  serve(planDay, true);
  await show();
  expect(await screen.findByText('Your meal plan could not load. Check your connection, then try again.')).toBeTruthy();
  // FOOD-DAY-ONE-M: on the same page, not on the classic log.
  expect(within(screen.getByTestId('food-day-first-breakfast')).getByText('Overnight oats')).toBeTruthy();
  expect(screen.queryByText('Classic food log')).toBeNull();
  serve(planDay);
  await fireEvent.press(screen.getByTestId('food-day-plan-error-retry'));
  expect(await screen.findByText("Jordan's plan for today")).toBeTruthy();
});

it('shows the first day with no plan and no usual meal, and the classic log with the flag off', async () => {
  serve({ date: today, assignments: [] });
  const week = Array.from({ length: 7 }, (_, i) => [addDays(today, -(i + 1))]);
  // Each mount reads the seven days before today exactly once; wait until its week read has settled, then count.
  const oneWeek = async (view: Awaited<ReturnType<typeof show>>) => {
    await waitFor(() => expect([view.client.getQueryState(['food', 'usual-day', today])?.status, view.client.isFetching()])
      .toEqual(['success', 0]));
    expect(mockDaily.mock.calls.map(([d]) => [d])).toEqual(week);
    expect(await screen.findByText('Log what you eat today')).toBeTruthy();
    expect(screen.queryByText('Classic food log')).toBeNull();
    await view.unmount();
    mockDaily.mockClear();
  };
  // Coached with no plan (UI-3b) and coachless: both read the week once and, with no usual meal, get the first day.
  await oneWeek(await show());
  await oneWeek(await show({ coached: false }));
  await show({ on: false });
  expect(screen.getByText('Classic food log')).toBeTruthy();
  expect(mockDaily).not.toHaveBeenCalled();
  expect(mockGet.mock.calls.filter(([u]) => String(u).startsWith('/me/meal-plan/today'))).toHaveLength(1);
});

it('shows the first day: the meals with nothing yet, manual entry and search, all to the add sheet (C_first)', async () => {
  serve({ date: today, assignments: [] });
  await show({ coached: false, foodLogs: [], eaten: { calories: 0, protein: 0 }, targets: undefined });
  expect(await screen.findByText('Log what you eat today')).toBeTruthy();
  expect(screen.getByText('No target')).toBeTruthy();
  expect(screen.getByText('After a few days, this page builds your usual day from the meals you repeat.')).toBeTruthy();
  expect(screen.getAllByText('Nothing yet')).toHaveLength(3);
  await fireEvent.press(screen.getByTestId('food-day-first-lunch'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch');
  await fireEvent.press(screen.getByTestId('food-day-first-search'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch', undefined, false); // not manual: the search box itself
  await fireEvent.press(screen.getByTestId('food-day-first-manual'));
  // FIX-930R2 (LS-930R2 B2): Enter manually opens the sheet on its manual form, for the meal of the clock (MEAL-CLOCK).
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch', undefined, true);
});

const entry = (meal: string, id: string, name: string, kcal: number, qty: number, unit: string) => ({
  meal_type: meal, food_item_id: id, quantity_multiplier: 1, original_quantity: qty, original_unit: unit,
  food_item: { id, name, calories_per_serving: kcal, protein: 4, carbs: 20, fat: 8, nutrient_basis: 'PER_SERVING' },
});
const snack = [entry('snack', 'apple', 'Apple, medium', 95, 1, 'medium'), entry('snack', 'pb', 'Peanut butter', 95, 1, 'tbsp')];
const dinner = [entry('dinner', 'chili', 'Turkey chili', 450, 1, 'bowl'), entry('dinner', 'cheddar', 'Cheddar', 70, 20, 'g')];
const past: Record<string, unknown[]> = {
  [addDays(today, -1)]: snack, [addDays(today, -2)]: dinner, [addDays(today, -4)]: snack, [addDays(today, -5)]: dinner,
  [addDays(today, -6)]: [entry('lunch', 'soup', 'Lentil soup', 300, 1, 'bowl')],
};

it('builds the usual day for a client with no coach, ready to repeat', async () => {
  mockDaily.mockImplementation(async (date: string) => ({ data: { entries: past[date] ?? [] } }));
  await show({ coached: false, foodLogs: [logs[0]], eaten: { calories: 390, protein: 20 } });
  expect(await screen.findByText('Your usual day')).toBeTruthy();
  expect(screen.getByText('Built from the meals you logged this week. 1,250 kcal target.')).toBeTruthy();
  // LAST-MENDS-2: no usual breakfast, and the oats logged today are the breakfast, with nothing to repeat.
  expect(screen.getByLabelText('8:00 am. Breakfast. Overnight oats. 390 kcal')).toBeTruthy();
  expect(screen.queryByTestId('food-day-repeat-breakfast')).toBeNull();
  expect(screen.getByText('UP NEXT, YOUR USUAL SNACK')).toBeTruthy();
  expect(screen.getByText('Apple, medium and Peanut butter')).toBeTruthy();
  expect(screen.getByText(`Logged yesterday and on ${weekday(addDays(today, -4))}`)).toBeTruthy();
  expect(screen.getByText('Your usual: Turkey chili and Cheddar')).toBeTruthy();
  expect(screen.getByText(`Logged on ${weekday(addDays(today, -2))} and on ${weekday(addDays(today, -5))}`)).toBeTruthy();
  expect(screen.queryByText('Lentil soup')).toBeNull();
  expect(screen.queryByText('EXTRAS')).toBeNull();
  expect(screen.queryByTestId('food-day-projection')).toBeNull();
  expect(mockGet.mock.calls.filter(([u]) => String(u).startsWith('/me/meal-plan'))).toHaveLength(0);

  // The approved label is never cut: at large text it takes a second line (Sol B3 at 14e9b87f).
  expect(screen.getByText("Repeat yesterday's snack").props.numberOfLines).toBe(2);
  await fireEvent.press(screen.getByText("Repeat yesterday's snack"));
  expect(props.onRepeat).toHaveBeenCalledWith(expect.objectContaining({
    mealType: 'snack',
    usual: expect.objectContaining({ meal: expect.objectContaining({ date: addDays(today, -1), entries: [
      // LS-931 B3: each entry also carries what the day shows when it is repeated offline.
      { foodItemId: 'apple', name: 'Apple, medium', calories: 95, quantityMultiplier: 1, originalQuantity: 1, originalUnit: 'medium',
        shown: { name: 'Apple, medium', calories: 95, protein_g: 4, carbs_g: 20, fat_g: 8 } },
      { foodItemId: 'pb', name: 'Peanut butter', calories: 95, quantityMultiplier: 1, originalQuantity: 1, originalUnit: 'tbsp',
        shown: { name: 'Peanut butter', calories: 95, protein_g: 4, carbs_g: 20, fat_g: 8 } },
    ] }) }),
  }));
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('snack', { fillsUsualMeal: true });
  expect(screen.getByText('MEAL PLANS COME FROM A COACH')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Join a coach'));
  expect(mockMessageCoach).toHaveBeenCalledTimes(1);
});

// LAST-MENDS-2 (the walk, CLIENT 2), on purpose against #694: the egg added to breakfast is breakfast.
it('takes the meal a food was added to out of Up next, and keeps its usual one tap away where the meal stands', async () => {
  const four = [entry('breakfast', 'eggs', 'Eggs', 140, 2, 'large'), entry('lunch', 'soup', 'Lentil soup', 300, 1, 'bowl'), ...snack, ...dinner];
  mockDaily.mockImplementation(async (date: string) => ({ data: { entries: [addDays(today, -1), addDays(today, -3)].includes(date) ? four : [] } }));
  const coffee = log('9', 'breakfast', 'Coffee with milk', 30);
  const view = await show({ coached: false, foodLogs: [], eaten: { calories: 0, protein: 0 } });
  await fireEvent.press(await screen.findByTestId('food-day-add'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch');
  await view.update({ coached: false, foodLogs: [coffee], eaten: { calories: 30, protein: 20 } });
  expect(await screen.findByText('UP NEXT, YOUR USUAL LUNCH')).toBeTruthy();
  expect(screen.queryByText('EXTRAS')).toBeNull();
  expect(screen.getByLabelText('8:00 am. Breakfast. Coffee with milk. 30 kcal')).toBeTruthy();
  // At 360 with large letters the words take a second line, never past the edge: the link's box gives way to the row.
  const box = screen.getByTestId('food-day-repeat-breakfast').parent;
  expect(StyleSheet.flatten(box?.props.style)).toMatchObject({ flexShrink: 1 });
  await fireEvent.press(screen.getByLabelText("Repeat yesterday's breakfast"));
  expect(props.onRepeat).toHaveBeenLastCalledWith(expect.objectContaining({ mealType: 'breakfast',
    usual: expect.objectContaining({ meal: expect.objectContaining({ entries: [expect.objectContaining({ foodItemId: 'eggs' })] }) }) }));
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch', { fillsUsualMeal: true });
  const toast = { ...log('10', 'breakfast', 'Toast', 200), fillsUsualMeal: true };
  await view.update({ coached: false, foodLogs: [coffee, toast], eaten: { calories: 230, protein: 40 } });
  expect(await screen.findByText('UP NEXT, YOUR USUAL LUNCH')).toBeTruthy();
  expect(screen.getByLabelText('8:00 am. Breakfast. Coffee with milk and Toast. 2 foods. 230 kcal')).toBeTruthy();
  await view.unmount();

  // FOODLINK: a fresh QueryClient and the server rows alone (relaunch, sign-in again) give the same day, and with the
  // usual food in it, however it was logged, the usual breakfast is not offered again.
  const eggs = log('11', 'breakfast', 'Eggs', 140);
  await show({ coached: false, foodLogs: [toast, eggs], eaten: { calories: 340, protein: 40 } });
  expect(await screen.findByText('UP NEXT, YOUR USUAL LUNCH')).toBeTruthy();
  expect(screen.getByLabelText('8:00 am. Breakfast. Toast and Eggs. 2 foods. 340 kcal')).toBeTruthy();
  expect(screen.queryByLabelText("Repeat yesterday's breakfast")).toBeNull();
});

// UI-3b (owner 10-19, option 1): a coached client with no plan for the day gets the same usual day as a client with no coach.
describe('UI-3b: coached client with no plan for the day', () => {
  const noPlan = { date: today, assignments: [] };
  const usualPast = () => mockDaily.mockImplementation(async (date: string) => ({ data: { entries: past[date] ?? [] } }));

  it('builds the usual day from the seven-day read, with no join-a-coach card', async () => {
    serve(noPlan);
    usualPast();
    await show({ foodLogs: [logs[0]], eaten: { calories: 390, protein: 20 } });
    expect(await screen.findByText('Your usual day')).toBeTruthy();
    expect(screen.getByText('Built from the meals you logged this week. 1,250 kcal target.')).toBeTruthy();
    expect(screen.getByText('UP NEXT, YOUR USUAL SNACK')).toBeTruthy();
    expect(screen.getByText('Your usual: Turkey chili and Cheddar')).toBeTruthy();
    expect(mockDaily).toHaveBeenCalledTimes(7);
    expect(screen.queryByText('MEAL PLANS COME FROM A COACH')).toBeNull();
    expect(screen.queryByTestId('food-day-join')).toBeNull();
    expect(screen.queryByLabelText('Join a coach')).toBeNull();
    expect(screen.queryByTestId('food-day-projection')).toBeNull();
    expect(screen.queryByText('Classic food log')).toBeNull();
    expect(mockMessageCoach).not.toHaveBeenCalled();
  });

  it('sends Repeat, Something else and Extras Add to the same Food log paths as a client with no coach', async () => {
    serve(noPlan);
    usualPast();
    await show({ foodLogs: [], eaten: { calories: 0, protein: 0 } });
    await fireEvent.press(await screen.findByText("Repeat yesterday's snack"));
    expect(props.onRepeat).toHaveBeenCalledWith(expect.objectContaining({ mealType: 'snack', usual: expect.objectContaining({ days: [addDays(today, -1), addDays(today, -4)] }) }));
    await fireEvent.press(screen.getByTestId('food-day-something-else'));
    expect(props.onSomethingElse).toHaveBeenLastCalledWith('snack', { fillsUsualMeal: true });
    await fireEvent.press(screen.getByTestId('food-day-add'));
    expect(props.onSomethingElse).toHaveBeenLastCalledWith('lunch');
    expect(props.onLogPlanned).not.toHaveBeenCalled();
  });

  it('shows the first day when the week has no usual meal, and no join-a-coach card', async () => {
    serve(noPlan);
    await show();
    await waitFor(() => expect(mockDaily).toHaveBeenCalledTimes(7));
    expect(await screen.findByText('Log what you eat today')).toBeTruthy();
    expect(screen.queryByText('Classic food log')).toBeNull();
    expect(screen.queryByTestId('food-day-join')).toBeNull();
  });

  it('shows the first day when every day of the week fails to read', async () => {
    serve(noPlan);
    mockDaily.mockRejectedValue(new Error('Network Error'));
    await show();
    await waitFor(() => expect(mockDaily).toHaveBeenCalledTimes(7));
    expect(await screen.findByText('Log what you eat today')).toBeTruthy();
    expect(screen.queryByText('Classic food log')).toBeNull();
  });

  it('treats a plan with no meals as no plan', async () => {
    serve({ date: today, assignments: [{ daily_meal_plan: { id: 'empty', name: 'Empty week', slots: [] } }] });
    usualPast();
    await show();
    expect(await screen.findByText('Your usual day')).toBeTruthy();
    expect(screen.queryByText('Empty week')).toBeNull();
  });

  it('keeps the coach plan, and never reads the past week, on a day with a plan', async () => {
    serve(planDay);
    usualPast();
    await show();
    expect(await screen.findByText("Jordan's plan for today")).toBeTruthy();
    expect(screen.queryByText('Your usual day')).toBeNull();
    expect(screen.queryByTestId('food-day-join')).toBeNull();
    expect(mockDaily).not.toHaveBeenCalled();
  });

  it('shows the plan error over the day, and does not read the past week, when the plan cannot load', async () => {
    serve(noPlan, true);
    usualPast();
    await show();
    expect(await screen.findByTestId('food-day-plan-error')).toBeTruthy();
    expect(screen.queryByText('Classic food log')).toBeNull();
    expect(screen.queryByText('Your usual day')).toBeNull();
    expect(mockDaily).not.toHaveBeenCalled();
  });

  it('shows the day skeleton while the plan is loading, without reading the past week', async () => {
    mockGet.mockReturnValue(new Promise(() => {}));
    usualPast();
    await show();
    expect(screen.getByTestId('food-day-loading')).toBeTruthy();
    expect(mockDaily).not.toHaveBeenCalled();
  });

  it('moves from the usual day to the plan when the client changes to a day with a plan', async () => {
    mockGet.mockImplementation(async (url: string) => {
      if (url.startsWith('/me/meal-plan/today')) return { data: url.includes(addDays(today, 1)) ? { ...planDay, date: addDays(today, 1) } : noPlan };
      return { data: { name: 'Jordan Hale' } };
    });
    usualPast();
    const view = await show({ foodLogs: [], eaten: { calories: 0, protein: 0 } });
    expect(await screen.findByText('Your usual day')).toBeTruthy();
    await view.update({ selectedDate: addDays(today, 1) });
    // The default logs carry the planned breakfast, so the snack is up next on the plan day.
    expect(await screen.findByText('UP NEXT, SNACK')).toBeTruthy();
    expect(screen.getByText("Jordan's plan")).toBeTruthy();
    expect(screen.queryByText('Your usual day')).toBeNull();
  });

  it('still shows the join-a-coach card to a client with no coach', async () => {
    usualPast();
    await show({ coached: false });
    expect(await screen.findByText('MEAL PLANS COME FROM A COACH')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Join a coach'));
    expect(mockMessageCoach).toHaveBeenCalledTimes(1);
  });
});
