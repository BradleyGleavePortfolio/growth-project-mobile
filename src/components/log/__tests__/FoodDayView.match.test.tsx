// FOOD-C2-MATCH-M (owner #DYN-E90 "this isnt what i chose in mockups"; "I also want the food logging to get a quick
// upgrade", 12-27): the Food day a round toward its picked C2 Style C drawing. First days: the drawn tools share the row's
// width, a logged meal has its calories and the serif name. Every day: the food's drawing beside a logged meal (C_first,
// C_usual, C_day .c-th), the drawn ground of the up-next card and at most two days in "Logged yesterday and on ...".
import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import { colors } from '../../../theme/tokens';
import { addDays, getTodayString } from '../../../utils/date';
import { weekday } from '../../../utils/log/foodDay';
import type { FoodLog } from '../../../types';

const mockGet = jest.fn();
const mockDaily = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
let mockWindow = { width: 393, height: 852, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

// A fixed clock, never the real date. Only Date is faked.
jest.useFakeTimers({ now: new Date('2026-11-05T17:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();

const NB = '\u00A0';
const H = { includeHiddenElements: true } as const;
const props = { onDateChange: jest.fn(), onLogPlanned: jest.fn(), onRepeat: jest.fn(), onSomethingElse: jest.fn(), onEditFood: jest.fn() };
type Over = Partial<React.ComponentProps<typeof FoodDayGate>>;
async function show(over: Over = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FoodDayGate on coached={false} selectedDate={today} foodLogs={[]} eaten={{ calories: 0, protein: 0 }} targets={null}
        ready saving={false} notes={null} water={<Text>Water card</Text>} nowMin={17 * 60} {...props} {...over}>
        <Text>Classic food log</Text>
      </FoodDayGate>
    </QueryClientProvider>,
  );
}
const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
/** The words of a Text and of the Texts inside it, as they are read on one line. */
const words = (node: unknown): string => (typeof node === 'string' ? node
  : ((node as { children?: unknown[] }).children ?? []).map(words).join(''));
const log = (id: string, mealType: FoodLog['mealType'], foodName: string, calories: number, hhmm: string, group?: string, extra: Partial<FoodLog> = {}): FoodLog => ({
  id, userId: 'u', coachId: '', date: today, mealType, foodName, calories, protein: 20, carbs: 30, fat: 10,
  quantity: 1, unit: 'serving', createdAt: `${today}T${hhmm}:00`,
  foodItem: { id: `f${id}`, name: foodName, calories, protein: 20, carbs: 30, fat: 10, ...(group ? { food_group: group } : {}) } as FoodLog['foodItem'],
  ...extra,
});
const DAIRY = 'Dairy and Egg Products';
const yogurt = log('1', 'breakfast', 'Greek yogurt with berries', 220, '08:05', DAIRY);
const drink = log('2', 'lunch', 'Protein drink, chocolate', 150, '12:40', 'Beverages');
const coffee = log('3', 'dinner', 'Coffee, brewed', 5, '16:30', 'Beverages');
const slot = (id: string, slot_label: string, name: string, kcal: number) => ({ id, slot_label, order: 0,
  meal_template: { name, calories_kcal: kcal, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } });
const PLAN = { date: today, assignments: [{ daily_meal_plan: { id: 'p1', name: 'Lean week 2', notes: null,
  slots: [slot('b', 'breakfast', 'Oats with berries', 410), slot('l', 'lunch', 'Chicken, rice, greens', 620), slot('d', 'dinner', 'Salmon and greens', 640)] } }] };
const entry = (date: string, meal: string, name: string, kcal: number) => ({ id: `${date}-${meal}`, user_id: 'u', food_item_id: name, meal_type: meal,
  quantity_multiplier: 1, logged_at: `${date}T12:40:00Z`,
  food_item: { id: name, name, calories: kcal, protein_g: 20, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 serving' } });
/** The last `days` days each had the same lunch and dinner. */
const usualWeek = (days: number) => mockDaily.mockImplementation(async (date: string) => ({
  data: { entries: date < today && date >= addDays(today, -days) ? [entry(date, 'breakfast', 'Overnight oats', 420), entry(date, 'lunch', 'Chicken, rice and greens', 620), entry(date, 'dinner', 'Salmon and potatoes', 640)] : [] },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockWindow = { width: 393, height: 852, scale: 3, fontScale: 1 };
  mockDaily.mockResolvedValue({ data: { entries: [] } });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/assignments/me') return { data: { items: [], nextCursor: null } };
    if (url.startsWith('/me/meal-plan/today')) return { data: PLAN };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Reid' } };
    throw new Error(`unexpected GET ${url}`);
  });
});

describe('first days: a logged meal reads as on every other day', () => {
  it('BREAKFAST 220 KCAL on one line, the serif name, the drawing of the food, and the calories in the spoken label', async () => {
    await show({ foodLogs: [yogurt] });
    const row = await screen.findByTestId('food-day-first-breakfast');
    expect(words(row)).toContain(`BREAKFAST 220${NB}KCAL`);
    expect(flat(within(row).getByText('Greek yogurt with berries'))).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 21, lineHeight: 27 });
    expect(within(row).getAllByTestId(/^food-drawing-/, H).map((x) => x.props.testID)).toEqual(['food-drawing-jar']);
    expect(row.props.accessibilityLabel).toBe('Breakfast. Greek yogurt with berries. 220 kcal');
  });

  it.each([['a protein drink', drink, 'lunch', 'glass'], ['a coffee', coffee, 'dinner', 'cup']] as const)('%s has its own drawing', async (_what, food, meal, kind) => {
    await show({ foodLogs: [food] });
    const row = await screen.findByTestId(`food-day-first-${meal}`);
    expect(within(row).getByTestId(`food-drawing-${kind}`, H)).toBeTruthy();
  });

  it('several foods: their calories together and the drawing of the one with the most', async () => {
    await show({ foodLogs: [log('5', 'breakfast', 'Coffee, brewed', 5, '08:00', 'Beverages'), yogurt] });
    const row = await screen.findByTestId('food-day-first-breakfast');
    expect(words(row)).toContain(`BREAKFAST 225${NB}KCAL`);
    expect(row.props.accessibilityLabel).toBe('Breakfast. Coffee, brewed and Greek yogurt with berries. 225 kcal');
    expect(within(row).getAllByTestId(/^food-drawing-/, H).map((x) => x.props.testID)).toEqual(['food-drawing-jar']);
  });

  it('a food waiting to sync keeps its line, on the page and in the label', async () => {
    await show({ foodLogs: [{ ...yogurt, offline: 'waiting' }] });
    const row = await screen.findByTestId('food-day-first-breakfast');
    expect(within(row).getByText('Saved offline. Greek yogurt with berries will sync when you reconnect.')).toBeTruthy();
    expect(row.props.accessibilityLabel).toBe('Breakfast. Greek yogurt with berries. 220 kcal. Saved offline. Greek yogurt with berries will sync when you reconnect.');
  });

  it('no drawing beside "Nothing yet" nor beside an extra', async () => {
    await show({ foodLogs: [log('6', 'snack', 'Flat white', 110, '10:15', 'Beverages')] });
    const extra = await screen.findByTestId('food-day-extra-6');
    expect(words(extra)).toContain(`EXTRAS 110${NB}KCAL`);
    expect(screen.getAllByText('Nothing yet')).toHaveLength(3);
    expect(screen.queryAllByTestId(/^food-drawing-|^food-day-tile/, H)).toHaveLength(0);
  });
});

describe('first days: the links under the search box', () => {
  it('with no photo to offer: "Enter manually" alone, and no word about a photo', async () => {
    await show();
    const row = await screen.findByTestId('food-day-first-tools');
    expect(within(row).getAllByRole('button').map(words)).toEqual(['Enter manually']);
    expect([screen.queryByText(/photo/i, H), screen.queryByLabelText(/photo/i, H)]).toEqual([null, null]);
  });

  it('with a photo to offer: "Photo of a meal" is a second link beside it; each opens the meal of the clock (5 pm)', async () => {
    const onPhotoOfMeal = jest.fn();
    await show({ foodLogs: [yogurt], onPhotoOfMeal });
    const row = await screen.findByTestId('food-day-first-tools');
    expect(flat(row)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    const [manual, photo] = within(row).getAllByRole('button');
    expect([manual, photo].map(words)).toEqual(['Enter manually', 'Photo of a meal']);
    for (const link of [manual, photo]) expect(flat(link).borderWidth).toBeUndefined();
    await fireEvent.press(photo);
    expect(onPhotoOfMeal.mock.calls).toEqual([['dinner']]);
    await fireEvent.press(manual);
    expect(props.onSomethingElse.mock.calls).toEqual([['dinner', undefined, true]]);
  });
});

describe('first days: the sentence about the usual day to come', () => {
  const sentence = () => screen.queryByText(/^After a few days/);
  it.each([['nothing logged yet', false, false, true], ['a meal today', true, false, false], ['a meal yesterday, nothing today', false, true, false]])(
    '%s', async (_what, now, before, shown) => {
      if (before) mockDaily.mockImplementation(async (date: string) => ({ data: { entries: date === addDays(today, -1) ? [entry(date, 'lunch', 'Chili', 450)] : [] } }));
      await show({ foodLogs: now ? [yogurt] : [] });
      expect(await screen.findByText('Log what you eat today')).toBeTruthy();
      expect(!!sentence()).toBe(shown);
    });
});

describe('the drawing beside a logged meal on the two other days', () => {
  it('usual day: beside the meal that is logged, not beside the next one or a later one', async () => {
    usualWeek(3);
    await show({ foodLogs: [log('7', 'breakfast', 'Overnight oats', 420, '08:05', 'Breakfast Cereals', { fillsUsualMeal: true })] });
    await screen.findByTestId('food-day-card');
    expect(screen.getAllByTestId('food-day-tile', H)).toHaveLength(1);
    expect(screen.getByTestId('food-drawing-bowl', H)).toBeTruthy();
    expect(within(screen.getByTestId('food-day-next')).queryByTestId('food-day-tile', H)).toBeNull();
  });

  it('plan day: beside each meal that is logged, not beside an extra; number and KCAL never part, on any row', async () => {
    await show({ coached: true, foodLogs: [log('8', 'breakfast', 'Oats with berries', 410, '08:12', undefined, { planSlotId: 'b' }),
      log('9', 'snack', 'Greek yogurt, almonds', 240, '16:30', DAIRY)] });
    const logged = await screen.findByTestId('food-day-slot-b');
    expect(within(logged).getByTestId('food-drawing-bowl', H)).toBeTruthy();
    expect(screen.getAllByTestId('food-day-tile', H)).toHaveLength(1);
    const page = words(screen.getByTestId('food-day-page'));
    expect(page.match(/\d+\sKCAL/g)).toEqual([`410${NB}KCAL`, `240${NB}KCAL`, `620${NB}KCAL`, `640${NB}KCAL`].sort((a, b) => page.indexOf(a) - page.indexOf(b)));
  });

  it('the tile: 52 in cream, corner 12, the drawing at 36, 8 from the row\'s top at the right edge; the words keep 62 free; a screen reader passes it by', async () => {
    await show({ foodLogs: [yogurt] });
    const row = await screen.findByTestId('food-day-first-breakfast');
    const tile = within(row).getByTestId('food-day-tile', H);
    expect(flat(tile)).toMatchObject({ position: 'absolute', right: 0, top: 8 });
    expect(flat(within(tile).getByTestId('food-tile-drawing', H))).toMatchObject({ width: 52, height: 52, borderRadius: 12, backgroundColor: colors.cream });
    expect(within(tile).getByTestId('food-drawing-jar', H).props).toMatchObject({ width: 36, height: 36 });
    expect(within(row).queryByTestId('food-tile-drawing')).toBeNull();
    const body = within(row).getByText('Greek yogurt with berries').parent;
    expect(flat(body as never).paddingRight).toBe(62);
  });

  it.each([[360, 1, 1], [320, 1, 1], [393, 1.3, 1], [360, 1.3, 0], [320, 1.3, 0], [412, 2, 0]])(
    '%s wide at %sx text: %s drawing, so the name keeps the room of 120 points of its own text size', async (width, fontScale, count) => {
      mockWindow = { ...mockWindow, width, fontScale };
      await show({ foodLogs: [yogurt] });
      const row = await screen.findByTestId('food-day-first-breakfast');
      expect(within(row).queryAllByTestId('food-day-tile', H)).toHaveLength(count);
      expect(flat(within(row).getByText('Greek yogurt with berries').parent as never).paddingRight ?? 0).toBe(count ? 62 : 0);
    });
});

describe('up next', () => {
  it('the usual day names the two newest days, on the card and on a later meal; the card has the drawn ground', async () => {
    usualWeek(5);
    await show();
    const card = await screen.findByTestId('food-day-card');
    const two = `Logged yesterday and on ${weekday(addDays(today, -2))}`;
    expect(within(card).getByText(two)).toBeTruthy();
    expect(screen.getAllByText(two)).toHaveLength(3);
    expect(flat(card).backgroundColor).toBe(colors.nextCard);
    expect(colors.nextCard).toBe(`#${['F5', 'EF', 'E4'].join('')}`);
  });
});
