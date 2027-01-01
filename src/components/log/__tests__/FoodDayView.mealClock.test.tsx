// MEAL-CLOCK: the owner added a shake at 6:58 pm and the sheet said "Add at 6:58 pm, Breakfast". A food added without
// a meal being named (the now line, the search, Enter manually, Photo of a meal) goes to the meal of the clock on every
// kind of today; a meal's own row and a planned meal's own button keep that meal; another day, which has no clock, is as it was.
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import { addDays, getTodayString } from '../../../utils/date';
import { mealOfClock } from '../../../utils/log/foodTimeline';

const mockGet = jest.fn();
const mockDaily = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));

jest.useFakeTimers({ now: new Date('2026-11-05T18:58:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();
const EVENING = 18 * 60 + 58;

const plan = { date: today, assignments: [{ daily_meal_plan: { id: 'p', name: 'Lean week 2', notes: null, slots: [
  { id: 'b', slot_label: 'breakfast', order: 0, meal_template: { name: 'Overnight oats', calories_kcal: 390, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } },
  { id: 'd', slot_label: 'dinner', order: 1, meal_template: { name: 'Salmon and rice', calories_kcal: 610, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } },
] } }] };
const oats = { meal_type: 'breakfast', food_item_id: 'oats', quantity_multiplier: 1, original_quantity: 1, original_unit: 'bowl',
  food_item: { id: 'oats', name: 'Rolled oats', calories_per_serving: 300, protein: 10, carbs: 54, fat: 6, nutrient_basis: 'PER_SERVING' } };

const add = jest.fn();
const photo = jest.fn();
/** One day of Food with nothing logged: the first day, the usual day (oats every morning) or the coach's plan. */
async function show(kind: 'first' | 'usual' | 'plan', date = today) {
  mockGet.mockImplementation(async (url: string) => ({ data: url.startsWith('/me/meal-plan/today') ? plan
    : url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { name: 'Jordan Hale' } }));
  mockDaily.mockResolvedValue({ data: { entries: kind === 'usual' ? [oats] : [] } });
  const noop = jest.fn();
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FoodDayGate on coached={kind === 'plan'} nowMin={EVENING} selectedDate={date} foodLogs={[]} eaten={{ calories: 0, protein: 0 }}
        targets={null} ready saving={false} notes={null} water={null} onDateChange={noop} onLogPlanned={noop} onRepeat={noop}
        onSomethingElse={add} onEditFood={noop} onPhotoOfMeal={photo}>
        <Text>Classic food log</Text>
      </FoodDayGate>
    </QueryClientProvider>,
  );
  await screen.findByTestId('food-day-add');
}

beforeEach(() => jest.clearAllMocks());

it('to 11 breakfast, to 4 pm lunch, then dinner', () => {
  expect([0, 659, 660, 959, 960, EVENING, 1439].map(mealOfClock)).toEqual(
    ['breakfast', 'breakfast', 'lunch', 'lunch', 'dinner', 'dinner', 'dinner']);
});

it('a first day at 6:58 pm: the now line, the search, Enter manually and the photo go to dinner, Breakfast\'s own row to breakfast', async () => {
  await show('first');
  await fireEvent.press(screen.getByLabelText('Add food at 6:58 pm'));
  await fireEvent.press(screen.getByTestId('food-day-first-search'));
  await fireEvent.press(screen.getByTestId('food-day-first-manual'));
  await fireEvent.press(screen.getByTestId('food-day-first-breakfast'));
  expect(add.mock.calls).toEqual([['dinner'], ['dinner', undefined, false], ['dinner', undefined, true], ['breakfast']]);
  await fireEvent.press(screen.getByText('Photo of a meal'));
  expect(photo).toHaveBeenLastCalledWith('dinner');
});

it.each([
  ['usual', { fillsUsualMeal: true }],
  ['plan', { planSlotId: 'b' }],
] as const)('a %s day at 6:58 pm with breakfast still up next: the now line goes to dinner, Something else stays breakfast', async (kind, link) => {
  await show(kind);
  await fireEvent.press(screen.getByTestId('food-day-add'));
  await fireEvent.press(screen.getByTestId('food-day-something-else'));
  expect(add.mock.calls).toEqual([['dinner'], ['breakfast', link]]);
});

it('yesterday has no clock: its Add goes to the first meal with nothing logged, as before', async () => {
  await show('first', addDays(today, -1));
  await fireEvent.press(screen.getByTestId('food-day-add'));
  expect(add.mock.calls).toEqual([['breakfast']]);
});
