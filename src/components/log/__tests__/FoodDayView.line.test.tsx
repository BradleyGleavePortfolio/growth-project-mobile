// FOOD-C2-MATCH-M: the day's dotted line runs through the middle of its marks on all three days, and the gold rule starts
// there; what stands beside a logged meal keeps off its name, and a lone tool is as wide as the page. Measured with the
// phone's own layout engine (testSupport/phoneLayout).
import React from 'react';
import { StyleSheet, Text, type ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import DayTools from '../day/DayTools';
import WaterRow from '../day/WaterRow';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Part } from '../../../testSupport/phoneLayout';
import { layout } from '../../../theme/tokens';
import { addDays, getTodayString } from '../../../utils/date';
import type { FoodLog } from '../../../types';

const mockGet = jest.fn();
const mockDaily = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
// An icon is a box of its size: its font is not one of the app's text fonts.
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size }: { size: number }) =>
  require('react').createElement(require('react-native').View, { style: { width: size, height: size } }) }));
let mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.useFakeTimers({ now: new Date('2026-11-05T17:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
beforeAll(buildPhoneLayout, 60000);
afterAll(() => { removePhoneLayout(); jest.useRealTimers(); });

const today = getTodayString();
const log = (id: string, mealType: FoodLog['mealType'], foodName: string, hhmm: string, extra: Partial<FoodLog> = {}): FoodLog => ({
  id, userId: 'u', coachId: '', date: today, mealType, foodName, calories: 380, protein: 20, carbs: 30, fat: 10,
  quantity: 1, unit: 'serving', createdAt: `${today}T${hhmm}:00`, ...extra,
});
const slot = (id: string, slot_label: string, name: string) => ({ id, slot_label, order: 0, recipe_id: 'r1',
  meal_template: { name, calories_kcal: 400, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } });
const PLAN = { date: today, assignments: [{ daily_meal_plan: { id: 'p1', name: 'Lean week 2', notes: null,
  slots: [slot('b', 'breakfast', 'Oats with berries'), slot('l', 'lunch', 'Chicken, rice, greens'), slot('d', 'dinner', 'Salmon and greens')] } }] };
const WORKOUT = { id: 'w', scheduled_for: `${today}T00:00:00.000Z`, scheduled_date: today, scheduled_time: '18:00', workout_plan: { name: 'Upper body' } };
const entry = (date: string, meal: string, name: string) => ({ id: `${date}-${meal}`, user_id: 'u', food_item_id: name, meal_type: meal,
  quantity_multiplier: 1, logged_at: `${date}T12:40:00Z`, food_item: { id: name, name, calories: 400, protein_g: 20, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 serving' } });

const DAYS = {
  first: { coached: false, foodLogs: [log('1', 'breakfast', 'Greek yogurt with berries', '08:05'), log('2', 'breakfast', 'Coffee', '08:06'), log('3', 'snack', 'Flat white', '10:15')] },
  usual: { coached: false, foodLogs: [log('1', 'breakfast', 'Overnight oats', '08:05', { fillsUsualMeal: true }), log('3', 'snack', 'Flat white', '10:15')] },
  plan: { coached: true, foodLogs: [log('1', 'breakfast', 'Oats with berries', '08:05', { planSlotId: 'b' }), log('3', 'snack', 'Flat white', '10:15')] },
};
type Day = keyof typeof DAYS;
async function show(day: Day, over: object = {}) {
  mockDaily.mockImplementation(async (date: string) => ({ data: { entries: day === 'usual' && date < today && date >= addDays(today, -3)
    ? [entry(date, 'breakfast', 'Overnight oats'), entry(date, 'lunch', 'Chicken, rice and greens'), entry(date, 'dinner', 'Salmon and potatoes')] : [] } }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <FoodDayGate on selectedDate={today} eaten={{ calories: 0, protein: 0 }} targets={null} ready saving={false} notes={null}
        water={<Text>Water card</Text>} nowMin={17 * 60} onDateChange={jest.fn()} onLogPlanned={jest.fn()} onRepeat={jest.fn()}
        onSomethingElse={jest.fn()} onEditFood={jest.fn()} onOpenPlanMeal={jest.fn()} {...DAYS[day]} {...over}>
        <Text>Classic food log</Text>
      </FoodDayGate>
    </QueryClientProvider>,
  );
  // The workout of the day is today's: another day has none.
  await screen.findByTestId('selectedDate' in over ? 'food-day-end' : 'food-day-workout');
}
beforeEach(() => {
  jest.clearAllMocks();
  mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/assignments/me') return { data: { items: [WORKOUT], nextCursor: null } };
    if (url.startsWith('/me/meal-plan/today')) return { data: PLAN };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Reid' } };
    throw new Error(`unexpected GET ${url}`);
  });
});

const styleOf = (part: { props: Record<string, unknown> }) => (StyleSheet.flatten(part.props.style as ViewStyle) ?? {}) as ViewStyle;
const partsOf = (part: Part): Part[] => [part, ...part.children.flatMap((c) => (typeof c === 'string' ? [] : partsOf(c as Part)))];
const roomOf = () => mockWindow.width - 2 * layout.gutter;
const framesOf = (part: unknown) => phoneLayout(part as Part, mockWindow.fontScale, undefined, { width: roomOf(), height: -1 });
/** What a row draws on its rail, by its shape: the dotted line and the round or square marks. */
const rail = (row: unknown): Array<[string, number]> => {
  const frames = framesOf(row);
  return partsOf(row as Part).flatMap((part): Array<[string, number]> => {
    const st = styleOf(part);
    const mark = st.width === st.height && [8, 14, 22].includes(st.width as number);
    const f = frames.get(part)!;
    // The line is a box with a left border of 1.5 and nothing in it.
    return st.borderStyle === 'dotted' ? [['line', f.x + 0.75]] : mark ? [[`mark ${String(st.width)}`, f.x + f.width / 2]] : [];
  });
};

it.each([['first'], ['usual'], ['plan']] as [Day][])('%s day: the line, the dots, the ring, the now dot and the workout mark share one middle', async (day) => {
  await show(day);
  if (day === 'first') await fireEvent.press(screen.getByTestId('food-day-first-breakfast'));
  if (day === 'plan') await fireEvent.press(screen.getByTestId('food-day-slot-b'));
  if (day === 'usual') await fireEvent.press(screen.getAllByTestId(/^food-day-slot-/)[0]);
  const rows = (screen.getByTestId('food-day-now').parent as unknown as Part).children as Part[];
  // Opened foods and links stand inside a meal's own block, under its row: each is one row of its own.
  const single = rows.flatMap((r) => (r.props.testID ? [r] : r.children as Part[])).map((r) => (styleOf(r).flexDirection === 'row' ? r
    : (r.children[0] as Part)));
  const seen = single.map(rail);
  expect(seen.length).toBeGreaterThan(5);
  // Gutter 56, the rail 8 after it, its middle at 8: within half a pixel, as the phone rounds a box to its pixels.
  for (const [kind, x] of seen.flat()) expect([kind, Math.abs(x - 72) < 1 / 6 + 0.01, x]).toEqual([kind, true, x]);
  const kinds = new Set(seen.flat().map(([kind]) => kind));
  expect(kinds).toEqual(new Set(['line', 'mark 8', 'mark 14', ...(day === 'first' ? [] : ['mark 22'])]));
  expect(seen.every((found) => found[0]?.[0] === 'line')).toBe(true);
  // The gold rule starts in the middle of its dot.
  const now = screen.getByTestId('food-day-now');
  const rule = partsOf(now as unknown as Part).find((x) => styleOf(x).height === 1.5)!;
  expect(framesOf(now).get(rule)!.x).toBeCloseTo(72, 1);
});

it.each([[412, 1], [360, 1], [393, 1.3]])('%s wide at %sx text: the tile stands at the right edge, 8 from the top, 10 clear of the words', async (width, fontScale) => {
  mockWindow = { ...mockWindow, width, fontScale };
  await show('plan');
  const row = screen.getByTestId('food-day-slot-b');
  const frames = framesOf(row);
  const tile = frames.get(within(row).getByTestId('food-day-tile', { includeHiddenElements: true }))!;
  const name = frames.get(within(row).getByText('Oats with berries'))!;
  expect(tile).toMatchObject({ x: roomOf() - 52, y: 8, width: 52, height: 52 });
  expect(name.x + name.width).toBeLessThanOrEqual(tile.x - 10);
  expect(name.width).toBeGreaterThanOrEqual(120);
});

it.each([[360, 1], [412, 1], [360, 1.3]])('%s wide at %sx text: the search box is as wide as the page, the two links stand side by side under it, 44 tall', async (width, fontScale) => {
  mockWindow = { ...mockWindow, width, fontScale };
  await show('first', { onPhotoOfMeal: jest.fn() });
  const page = framesOf(screen.getByTestId('food-day-page'));
  expect(page.get(screen.getByTestId('food-day-first-search'))!.width).toBe(roomOf());
  const tools = screen.getByTestId('food-day-first-tools');
  const frames = framesOf(tools);
  const [manual, photo] = within(tools).getAllByRole('button').map((b) => frames.get(b)!);
  expect(manual.x).toBe(0);
  expect(photo.x).toBeGreaterThanOrEqual(manual.width + 16);
  expect(photo.x + photo.width).toBeLessThanOrEqual(roomOf());
  expect([manual.y, photo.y]).toEqual([0, 0]);
  expect(Math.min(manual.height, photo.height)).toBeGreaterThanOrEqual(44);
});

it.each([[412, 1], [360, 1.3]])('%s wide at %sx text: the glyphs of a row stand at one height, also where the words of one take a second line', async (width, fontScale) => {
  mockWindow = { ...mockWindow, width, fontScale };
  await render(<DayTools testID="tools" tools={[{ label: 'Photo of a meal', glyph: 'camera', onPress: jest.fn() }, { label: 'Quick add', glyph: 'bolt', onPress: jest.fn() }]} />);
  const tools = screen.getByTestId('tools');
  const frames = framesOf(tools);
  const parts = within(tools).getAllByRole('button').map((b) => (b as unknown as Part).children.map((c) => frames.get(c as Part)!));
  const [photo, quick] = parts.map(([, words]) => words.height);
  expect(photo > quick).toBe(fontScale > 1);
  // 1 of border and 10.5 of room over them, to the pixel.
  for (const [glyph] of parts) expect(Math.abs(glyph.y - 11.5)).toBeLessThan(1 / 6 + 0.01);
});

/** FOOD-DAY-ONE-M (LS C3 of growth-project-mobile#1313): at the largest text of an iPhone the second amount ran past the edge. */
it.each([320, 360, 393].flatMap((width) => [1, 1.3, 2, 3.1].flatMap((fontScale) => [['oz', 'lbs'], ['ml', 'kg']].map(([unit, set]) => [width, fontScale, unit, set] as const))))(
  '%s wide at %sx text, in %s: both water amounts stand inside the page, 44 high and 8 apart', async (width, fontScale, unit, set) => {
    mockWindow = { ...mockWindow, width, fontScale };
    await AsyncStorage.setItem('gp_client_settings', JSON.stringify({ unit: set }));
    await render(<WaterRow today currentOz={67} onAdd={jest.fn()} />);
    await screen.findByLabelText(unit === 'oz' ? /^Water, .* ounces/ : /^Water, .* milliliters/);
    const row = screen.getByTestId('water-row');
    const frames = framesOf(row);
    const [words, small, large] = within(row).getAllByRole('button').map((b) => frames.get(b)!);
    for (const f of [words, small, large]) {
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x + f.width).toBeLessThanOrEqual(roomOf() + 0.01);
      expect(f.height).toBeGreaterThanOrEqual(44);
    }
    // Beside each other while they fit, else one under the other.
    const beside = Math.abs(large.y - small.y) < 0.5;
    expect(beside ? large.x - small.x - small.width : large.y - small.y - small.height).toBeCloseTo(8, 0);
    if (fontScale <= 1.3) expect(beside).toBe(true);
  });

/** What stands under the last meal: the carbs and fat, and on another day the "Add" that the now line carries today. */
it.each([[412, 1], [360, 1], [360, 1.3], [320, 2]])('%s wide at %sx text: the carbs and fat stand in line with the names, "Add" at the right edge, nothing past it', async (width, fontScale) => {
  mockWindow = { ...mockWindow, width, fontScale };
  const day = addDays(today, -1);
  await show('first', { selectedDate: day, foodLogs: [], totals: { carbs: 140, fat: 110, targets: { carbs: 230, fat: 170 }, mode: 'full' } });
  const end = screen.getByTestId('food-day-end');
  const frames = framesOf(end);
  const amounts = within(end).getByText('Carbs 140 of 230 g. Fat 110 of 170 g.');
  const line = frames.get(amounts)!;
  const over = Number(styleOf(amounts).paddingVertical ?? 0);
  const add = frames.get(within(end).getByRole('button', { name: 'Add' }))!;
  const gutter = Math.round(56 * Math.min(fontScale, 1.6));
  expect(line.x).toBeCloseTo(gutter + 8 + 26, 0);
  expect(line.x + line.width).toBeLessThanOrEqual(roomOf() + 0.01);
  expect(add.x + add.width).toBeCloseTo(roomOf(), 0);
  expect(add.height).toBeGreaterThanOrEqual(44);
  // It is never squeezed by the "Add": one line for each amount at most, and at 2x, where an amount has no room at all, two.
  expect(line.height - 2 * over).toBeLessThanOrEqual((fontScale > 1.3 ? 4 : 2) * 18 * fontScale + 1);
  // And the letters keep off the meal's words above, also when they take two lines (the row itself starts 9 up).
  expect(line.y + over).toBeGreaterThanOrEqual(-1);
  // Beside the line while the longer amount has its room there, else under it: they never lie over each other.
  expect(add.y >= line.y + line.height - 0.5).toBe(fontScale > 1);
  expect(fontScale > 1 || add.x >= line.x + line.width).toBe(true);
  // On today the now line has the "Add": here stands the line alone, in the middle of a row as high as with it.
  await screen.unmount();
  await show('first', { totals: { carbs: 140, fat: 110, targets: null, mode: 'full' } });
  const alone = screen.getByTestId('food-day-end');
  expect(within(alone).queryByRole('button')).toBeNull();
  const own = framesOf(alone);
  const [row, words] = [own.get(alone)!, own.get(within(alone).getByText('Carbs 140 g. Fat 110 g.'))!];
  expect(row.height).toBeGreaterThanOrEqual(44);
  expect(words.y + words.height / 2).toBeCloseTo(row.y + row.height / 2, 0);
});
