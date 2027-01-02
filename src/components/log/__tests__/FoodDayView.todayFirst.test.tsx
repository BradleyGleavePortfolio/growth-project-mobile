// FOOD-DAYS: for a person with no coach's plan the Food day waited for the seven days before it. Today is shown and can be used
// as soon as today is there; the week fills in behind it, in the places kept for it.
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import { addDays, getTodayString } from '../../../utils/date';
import type { FoodLog } from '../../../types';

const mockGet = jest.fn();
const mockDaily = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));

// A fixed clock, never the real date. Only Date is faked.
jest.useFakeTimers({ now: new Date('2026-11-05T10:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();

const oats = (date: string) => ({ id: `e-${date}`, food_item_id: 'oats', meal_type: 'breakfast', quantity_multiplier: 1,
  logged_at: `${date}T08:00:00`, food_item: { id: 'oats', name: 'Rolled oats', calories: 300 } });
/** The days before `day`, as the phone holds them from a read of that day. */
const week = (day: string, entries: (date: string) => object[]) =>
  Array.from({ length: 7 }, (_, i) => addDays(day, -(i + 1))).map((date) => ({ date, entries: entries(date) }));
const eggs: FoodLog = { id: 'l1', userId: 'u', coachId: '', date: today, mealType: 'breakfast', foodName: 'Two eggs', calories: 155,
  protein: 12, carbs: 1, fat: 11, quantity: 1, unit: 'serving', createdAt: `${today}T08:10:00` };

/** The week's answers wait until the test lets them go. */
let answer: (read: (date: string) => object[]) => Promise<void>;
let fail: () => Promise<void>;
const props = { onDateChange: jest.fn(), onLogPlanned: jest.fn(), onRepeat: jest.fn(), onSomethingElse: jest.fn(), onEditFood: jest.fn(), onAsked: jest.fn() };
type Over = Partial<React.ComponentProps<typeof FoodDayGate>>;
async function show(over: Over = {}, held?: ReturnType<typeof week>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (held) client.setQueryData(['food', 'usual-day', addDays(today, -1)], held);
  return render(
    <QueryClientProvider client={client}>
      <FoodDayGate on coached={false} selectedDate={today} foodLogs={[]} eaten={{ calories: 0, protein: 0 }} targets={null}
        ready saving={false} notes={null} water={<Text>Water card</Text>} nowMin={10 * 60} {...props} {...over}>
        <Text>Classic food log</Text>
      </FoodDayGate>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockResolvedValue({ data: { items: [], nextCursor: null } });
  const waiting: Array<{ date: string; ok: (v: unknown) => void; no: (e: Error) => void }> = [];
  mockDaily.mockImplementation((date: string) => new Promise((ok, no) => { waiting.push({ date, ok, no }); }));
  // The first day is asked for alone, then the six before it.
  const each = async (say: (w: (typeof waiting)[number]) => void) => { for (const _ of [1, 2]) await act(async () => { waiting.splice(0).forEach(say); }); };
  answer = (read) => each((w) => w.ok({ data: { entries: read(w.date) } }));
  fail = () => each((w) => w.no(new Error('Network Error')));
});

it('shows today while the week is on its way: the meals logged, Add, the water and the day can be used', async () => {
  await show({ foodLogs: [eggs], eaten: { calories: 155, protein: 12 } });
  expect(screen.queryByTestId('food-day-loading')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Breakfast. Two eggs. 155 kcal'));
  expect(props.onEditFood).toHaveBeenCalledWith(eggs);
  await fireEvent.press(screen.getByTestId('food-day-add'));
  expect(props.onSomethingElse).toHaveBeenCalledWith('breakfast');
  await fireEvent.press(screen.getByLabelText('Previous day'));
  expect(props.onDateChange).toHaveBeenCalledWith(addDays(today, -1));
  expect(screen.getByText('Water card')).toBeTruthy();
});

it('says nothing it does not know yet: no "Nothing yet", no first day, no time; the place of the week is kept and read once', async () => {
  await show();
  expect(screen.getByLabelText("Loading today's meals")).toBeTruthy();
  for (const words of ['Nothing yet', 'Log what you eat today', 'Your usual day', 'Morning', '8:00 am', /After a few days/]) {
    expect(screen.queryByText(words, { includeHiddenElements: true })).toBeNull();
  }
  expect(screen.queryByTestId('food-day-first-search')).toBeNull();
  // The next meal of the usual day stands above the now line at ten in the morning, so the now line has its place already.
  const drawn = JSON.stringify(screen.toJSON());
  expect(drawn.indexOf('food-day-place-breakfast')).toBeGreaterThan(-1);
  expect(drawn.indexOf('food-day-place-breakfast')).toBeLessThan(drawn.indexOf('food-day-now'));
  expect(drawn.indexOf('food-day-now')).toBeLessThan(drawn.indexOf('food-day-place-lunch'));
  await answer((d) => [oats(d)]);
  expect(await screen.findByText('Your usual day')).toBeTruthy();
  expect(screen.queryByLabelText("Loading today's meals")).toBeNull();
  expect(screen.queryByTestId('food-day-place-lunch')).toBeNull();
});

it('a week with nothing in it ends in the first day', async () => {
  await show();
  await answer(() => []);
  expect(await screen.findByTestId('food-day-first-search')).toBeTruthy();
  expect(screen.getAllByText('Nothing yet')).toHaveLength(3);
});

it('the days the phone holds from yesterday draw the usual day at once; the answer then corrects it', async () => {
  await show({}, week(addDays(today, -1), (d) => [oats(d)]));
  expect(screen.getByText('Your usual day')).toBeTruthy();
  expect(screen.getByText('Rolled oats')).toBeTruthy();
  await answer((d) => [oats(d)]);
  expect(await screen.findByLabelText("Repeat yesterday's breakfast")).toBeTruthy();
});

it('held days with no usual meal draw the first day at once', async () => {
  await show({}, week(addDays(today, -1), () => []));
  expect(screen.getByTestId('food-day-first-search')).toBeTruthy();
});

it('held days of too long ago do not decide what the day is', async () => {
  await show({}, week(addDays(today, -5), () => []));
  expect(screen.getByLabelText("Loading today's meals")).toBeTruthy();
});

it('a day that cannot be read keeps what the phone holds of it, so the usual day stays', async () => {
  await show({}, week(addDays(today, -1), (d) => [oats(d)]));
  await fail();
  expect(screen.getByText('Your usual day')).toBeTruthy();
});

it('the meal Home asked for waits for the week, then goes where it went before', async () => {
  await show({ askedMeal: 'breakfast' });
  expect(props.onSomethingElse).not.toHaveBeenCalled();
  await answer((d) => [oats(d)]);
  expect(await screen.findByTestId('food-day-primary')).toBeTruthy();
  expect(props.onAsked).toHaveBeenCalledTimes(1);
  expect(props.onSomethingElse).not.toHaveBeenCalled();
});

describe('the week in one answer', () => {
  const days = (date: string) => Array.from({ length: 6 }, (_, i) => addDays(date, -(i + 1))).map((d) => ({ date: d, entries: [oats(d)] }));

  it('a server that knows `days` is asked once, and its answer is the week', async () => {
    mockDaily.mockImplementation(async (date: string) => ({ data: { entries: [oats(date)], before: days(date) } }));
    await show();
    expect(await screen.findByLabelText("Repeat yesterday's breakfast")).toBeTruthy();
    expect(mockDaily.mock.calls).toEqual([[addDays(today, -1), 7]]);
  });

  it('a server that does not know it is asked for the other days one by one', async () => {
    mockDaily.mockImplementation(async (date: string) => ({ data: { entries: date === addDays(today, -1) ? [] : [oats(date)] } }));
    await show();
    expect(await screen.findByText('Your usual day')).toBeTruthy();
    expect(mockDaily.mock.calls.map(([date]) => date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(today, -(i + 1))));
  });

  it('a first day that fails does not keep the others away', async () => {
    mockDaily.mockImplementation(async (date: string) => { if (date === addDays(today, -1)) throw new Error('timeout'); return { data: { entries: [oats(date)] } }; });
    await show();
    expect(await screen.findByText('Your usual day')).toBeTruthy();
  });
});
