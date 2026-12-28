// FOOD-PHOTO-M, part C: a photo the client took of a meal stands beside that meal on the Food day, in the drawing's place, and
// opens large. The day comes from GET /log/daily through the app's own map (foodLogFromDailyEntry); a photo's link is good for
// 15 minutes. Where it ran out or does not load the drawing shows. Made-up links only.
import React from 'react';
import { StyleSheet, Text, type ViewStyle } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import { foodLogFromDailyEntry, type DailyLogEntry } from '../../../utils/log/dailyEntry';
import { photoArrived } from '../../../utils/log/mealPhotoLinks';
import { authEvents } from '../../../utils/authEvents';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Part } from '../../../testSupport/phoneLayout';
import { layout } from '../../../theme/tokens';
import { getTodayString } from '../../../utils/date';

const mockGet = jest.fn();
const mockDaily = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size, name }: { size: number; name: string }) =>
  require('react').createElement(require('react-native').View, { style: { width: size, height: size }, testID: `icon-${name}` }) }));
let mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.useFakeTimers({ now: new Date('2026-11-05T17:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
beforeAll(buildPhoneLayout, 60000);
afterAll(() => { removePhoneLayout(); jest.useRealTimers(); });

const today = getTodayString();
const H = { includeHiddenElements: true } as const;
const T0 = new Date('2026-11-05T17:00:00').getTime();
const ends = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const link = (name: string, token = 'a') => `https://storage.example.test/${name}.jpg?token=${token}`;
const photo = (url: string | null, minutes = 15) => ({ url, width: 3024, height: 4032, expires_at: ends(minutes) });
const entry = (id: string, meal: DailyLogEntry['meal_type'], name: string, hhmm: string, over: Partial<DailyLogEntry> = {}): DailyLogEntry => ({
  id, food_item_id: `f${id}`, user_id: 'u', meal_type: meal, quantity_multiplier: 1, logged_at: `${today}T${hhmm}:00`,
  food_item: { id: `f${id}`, name, calories: 380, protein_g: 20, carbs_g: 30, fat_g: 10, nutrient_basis: 'PER_SERVING', serving_size: '1 serving' } as unknown as DailyLogEntry['food_item'],
  ...over,
});
const slot = (id: string, slot_label: string, name: string) => ({ id, slot_label, order: 0, recipe_id: 'r1',
  meal_template: { name, calories_kcal: 400, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } });
const PLAN = { date: today, assignments: [{ daily_meal_plan: { id: 'p1', name: 'Lean week 2', notes: null,
  slots: [slot('b', 'breakfast', 'Oats with berries'), slot('l', 'lunch', 'Chicken, rice, greens'), slot('d', 'dinner', 'Salmon and greens')] } }] };

const onEditFood = jest.fn();
const page = (client: QueryClient, entries: DailyLogEntry[], over: object) => (
  <QueryClientProvider client={client}>
    <FoodDayGate on coached={false} selectedDate={today} foodLogs={entries.map((e) => foodLogFromDailyEntry(e, today))} eaten={{ calories: 0, protein: 0 }}
      targets={null} ready saving={false} notes={null} water={<Text>Water card</Text>} nowMin={17 * 60} onDateChange={jest.fn()} onLogPlanned={jest.fn()}
      onRepeat={jest.fn()} onSomethingElse={jest.fn()} onEditFood={onEditFood} onOpenPlanMeal={jest.fn()} {...over}>
      <Text>Classic food log</Text>
    </FoodDayGate>
  </QueryClientProvider>
);
/** The day with these foods; `again` is the same page after another read of the day. */
async function show(entries: DailyLogEntry[], over: object = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(page(client, entries, over));
  await screen.findByTestId('food-day-page');
  return { again: async (next: DailyLogEntry[]) => { await view.rerender(page(client, next, over)); } };
}
/** The meal's own block: its row and what stands with it. */
const block = (): Part => {
  let at = screen.getByTestId('food-day-first-breakfast').parent!;
  while (!within(at).queryByTestId('meal-photo-image', H)) at = at.parent!;
  return at as unknown as Part;
};
const button = (meal: string) => screen.queryByRole('button', { name: `Photo of ${meal}. Opens large` });
const picture = () => screen.queryByTestId('meal-photo-image', H);
const shown = () => (picture()?.props.source as { uri: string } | undefined)?.uri ?? null;
const fails = async () => { await act(async () => { picture()!.props.onError?.({ nativeEvent: { error: 'gone' } }); }); };
const settle = async () => { await act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0)); }); };
/** The reads of a day that a photo asked for, apart from the seven days before that make the usual day. */
const reads = () => mockDaily.mock.calls.filter(([d]) => d === today).length;

beforeEach(() => {
  jest.clearAllMocks();
  jest.setSystemTime(T0);
  authEvents.emit('logout');
  mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
  mockDaily.mockResolvedValue({ data: { entries: [] } });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/assignments/me') return { data: { items: [], nextCursor: null } };
    if (url.startsWith('/me/meal-plan/today')) return { data: PLAN };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Reid' } };
    throw new Error(`unexpected GET ${url}`);
  });
});

describe('the photo in the place of the drawing', () => {
  it('first day: the photo of breakfast stands there, 52 by 52, and lunch without one keeps its drawing', async () => {
    await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1')) }), entry('2', 'lunch', 'Protein drink', '12:40')]);
    expect(button('Breakfast')).toBeTruthy();
    expect(button('Lunch')).toBeNull();
    expect(shown()).toBe(link('k1'));
    expect(screen.getAllByTestId('food-day-tile', H)).toHaveLength(2);
    // Another tap than the row's: the row still opens the food.
    await fireEvent.press(screen.getByTestId('food-day-first-breakfast'));
    expect(onEditFood).toHaveBeenCalledTimes(1);
  });

  it('a plan meal and a food beside the plan each show their own; an extra without a photo has nothing beside it', async () => {
    await show([entry('1', 'breakfast', 'Oats with berries', '08:05', { plan_slot_id: 'b', photo: photo(link('k1')) }),
      entry('2', 'snack', 'Flat white', '10:15', { photo: photo(link('k2')) }), entry('3', 'snack', 'Banana', '15:00')], { coached: true });
    await screen.findByTestId('food-day-slot-b');
    expect(button('Breakfast')).toBeTruthy();
    expect(button('Flat white')).toBeTruthy();
    expect(button('Banana')).toBeNull();
    expect(screen.getAllByTestId('meal-photo-image', H).map((i) => i.props.source.uri)).toEqual([link('k1'), link('k2')]);
    expect(within(screen.getByTestId('food-day-extra-3')).queryByTestId('food-day-tile', H)).toBeNull();
    expect(within(screen.getByTestId('food-day-extra-2')).getByTestId('food-day-tile', H)).toBeTruthy();
  });

  it('several foods with a photo in one meal: the newest', async () => {
    await show([entry('1', 'breakfast', 'Toast', '08:05', { photo: photo(link('old')) }), entry('2', 'breakfast', 'Eggs', '08:20', { photo: photo(link('new')) }),
      entry('3', 'breakfast', 'Coffee', '08:30')]);
    expect(shown()).toBe(link('new'));
  });

  it.each([[412, 1], [393, 1], [360, 1]])('%s wide at %sx text: it covers the drawing to the point and keeps off the name', async (width, fontScale) => {
    mockWindow = { ...mockWindow, width, fontScale };
    await show([entry('1', 'breakfast', 'Greek yogurt with berries', '08:05', { photo: photo(link('k1')) })]);
    const room = width - 2 * layout.gutter;
    const frames = phoneLayout(block(), fontScale, undefined, { width: room, height: -1 });
    const at = (part: unknown) => frames.get(part as Part)!;
    expect(at(picture())).toMatchObject({ x: room - 52, y: 8, width: 52, height: 52 });
    expect(at(screen.getByTestId('food-day-tile', H))).toMatchObject({ x: room - 52, y: 8, width: 52, height: 52 });
    const name = at(screen.getByText('Greek yogurt with berries'));
    expect(name.x + name.width).toBeLessThanOrEqual(room - 62);
  });

  it('large text, where no drawing fits beside the name: the photo has its own line under the words, on the dotted line', async () => {
    mockWindow = { ...mockWindow, width: 360, fontScale: 1.3 };
    await show([entry('1', 'breakfast', 'Greek yogurt with berries', '08:05', { photo: photo(link('k1')) })]);
    expect(screen.queryByTestId('food-day-tile', H)).toBeNull();
    const frames = phoneLayout(block(), 1.3, undefined, { width: 360 - 2 * layout.gutter, height: -1 });
    const name = frames.get(screen.getByText('Greek yogurt with berries') as unknown as Part)!;
    const at = frames.get(picture() as unknown as Part)!;
    expect(at).toMatchObject({ width: 52, height: 52 });
    expect(Math.abs(at.x - name.x)).toBeLessThan(1);
    expect(at.y).toBeGreaterThanOrEqual(name.y + name.height + 6);
    const line = screen.getByTestId('food-day-photo-line');
    expect(StyleSheet.flatten((line.children[0] as unknown as { children: Array<{ props: { style: ViewStyle } }> }).children[0].props.style).borderStyle).toBe('dotted');
  });
});

describe('a link that ran out, or a picture that does not load', () => {
  it('a day read with a link that ran out shows the drawing, and the day is asked for once', async () => {
    await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1'), -1) })]);
    await settle();
    expect(picture()).toBeNull();
    expect(button('Breakfast')).toBeNull();
    expect(screen.getByTestId('food-day-tile', H)).toBeTruthy();
    expect(reads()).toBe(1);
  });

  it('a picture that does not load leaves the drawing; the new link that comes back with it shows the photo', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockDaily.mockImplementation((d: string) => (d === today ? new Promise((r) => { answer = r; }) : Promise.resolve({ data: { entries: [] } })));
    await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1')) })]);
    await fails();
    expect(picture()).toBeNull();
    expect(screen.getByTestId('food-day-tile', H)).toBeTruthy();
    expect(reads()).toBe(1);
    await act(async () => { answer({ data: { entries: [entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1', 'b')) })] } }); });
    await waitFor(() => expect(shown()).toBe(link('k1', 'b')));
    // It fails again at once: the drawing, and no read after read.
    await fails();
    await settle();
    expect(picture()).toBeNull();
    expect(reads()).toBe(1);
  });

  it('no signal: the drawing, no word and no older page; the next read of the day brings the photo back', async () => {
    mockDaily.mockRejectedValue(new Error('Network Error'));
    const { again } = await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1')) })]);
    await fails();
    await settle();
    expect(picture()).toBeNull();
    expect(reads()).toBe(1);
    expect(screen.queryByText('Classic food log')).toBeNull();
    await again([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1', 'c')) })]);
    expect(shown()).toBe(link('k1', 'c'));
  });

  it('the server could not make a link: the drawing', async () => {
    await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(null) })]);
    await settle();
    expect(picture()).toBeNull();
    expect(screen.getByTestId('food-day-tile', H)).toBeTruthy();
  });

  it('a picture that stands keeps its link through the next reads, and past its time, so it does not load twice or go away', async () => {
    const { again } = await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1')) })]);
    await again([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1', 'b')) })]);
    expect(shown()).toBe(link('k1'));
    jest.setSystemTime(T0 + 20 * 60_000);
    await again([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1', 'b')) })]);
    expect(shown()).toBe(link('k1'));
    expect(reads()).toBe(0);
  });
});

describe('a photo that was just saved with its food', () => {
  it('shows as soon as the server has it, also when the read of the day began before', async () => {
    const { again } = await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: null })]);
    expect(picture()).toBeNull();
    await act(async () => { photoArrived('1', photo(link('k1'))); });
    expect(shown()).toBe(link('k1'));
    await again([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: null })]);
    expect(shown()).toBe(link('k1'));
    expect(reads()).toBe(0);
  });

  it('the next person who signs in sees nothing of it', async () => {
    await act(async () => { photoArrived('1', photo(link('k1'))); });
    await act(async () => { authEvents.emit('logout'); });
    await show([entry('1', 'breakfast', 'Greek yogurt', '08:05')]);
    expect(picture()).toBeNull();
  });
});

describe('large', () => {
  it('a tap opens the photo over the whole phone; Close photo closes it', async () => {
    await show([entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1')) })]);
    await fireEvent.press(button('Breakfast')!);
    const viewer = screen.getByTestId('chat-photo-viewer');
    expect(within(viewer).getByLabelText('Photo of Breakfast').props.source).toEqual({ uri: link('k1') });
    expect(onEditFood).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Close photo' }));
    expect(screen.queryByTestId('chat-photo-viewer')).toBeNull();
    await fireEvent.press(button('Breakfast')!);
    expect(screen.getByTestId('chat-photo-viewer')).toBeTruthy();
  });

  const food = entry('1', 'breakfast', 'Greek yogurt', '08:05', { photo: photo(link('k1')) });
  const renewed = (over: Partial<DailyLogEntry> = { photo: photo(link('k1', 'b'), 31) }) => ({ data: { entries: [{ ...food, ...over }] } });
  /** The read of this day waits until the test answers it; `lost` is a read without signal. */
  let answer: (v: unknown) => void; let lost: () => void;
  /** The day stood open for 16 minutes, so the link the page was read with ran out; then a tap on the photo. */
  const openedLate = async () => {
    mockDaily.mockImplementation((d: string) => (d === today ? new Promise((yes, no) => { answer = yes; lost = () => no(new Error('Network Error')); })
      : Promise.resolve({ data: { entries: [] } })));
    const { again } = await show([food]);
    jest.setSystemTime(T0 + 16 * 60_000);
    await again([food]);
    await fireEvent.press(button('Breakfast')!);
  };
  /** What the window shows: the photo, the app's loading sign, the sign of a missing photo. */
  const large = () => {
    const there = within(screen.getByTestId('chat-photo-viewer'));
    return { photo: (there.queryByTestId('chat-photo-full-0')?.props.source as { uri: string } | undefined)?.uri ?? null,
      loads: !!there.queryByTestId('chat-photo-loading-0'), missing: !!there.queryByTestId('icon-image-outline') };
  };

  it('after 15 minutes on the page a tap asks for a new link: it loads, without the sign of a missing photo, and then shows the photo', async () => {
    await openedLate();
    expect(reads()).toBe(1);
    expect(large()).toEqual({ photo: null, loads: true, missing: false });
    await act(async () => { answer(renewed()); });
    await waitFor(() => expect(large()).toEqual({ photo: link('k1', 'b'), loads: true, missing: false }));
    await act(async () => { screen.getByTestId('chat-photo-full-0').props.onLoad(); });
    expect(large()).toEqual({ photo: link('k1', 'b'), loads: false, missing: false });
    // The picture on the page did not go away meanwhile.
    expect(shown()).toBe(link('k1'));
  });

  it('closed and opened again while the link is still asked for: it loads, and the day is asked for once', async () => {
    await openedLate();
    await fireEvent.press(screen.getByRole('button', { name: 'Close photo' }));
    await fireEvent.press(button('Breakfast')!);
    expect(large()).toEqual({ photo: null, loads: true, missing: false });
    expect(reads()).toBe(1);
    await act(async () => { answer(renewed()); });
    await waitFor(() => expect(large().photo).toBe(link('k1', 'b')));
  });

  it('no signal at the tap: the sign of a missing photo; opened again at once with signal back, it asks again and shows the photo', async () => {
    await openedLate();
    await act(async () => { lost(); });
    await settle();
    expect(large()).toEqual({ photo: null, loads: false, missing: true });
    expect(reads()).toBe(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Close photo' }));
    await fireEvent.press(button('Breakfast')!);
    expect(reads()).toBe(2);
    expect(large()).toEqual({ photo: null, loads: true, missing: false });
    await act(async () => { answer(renewed()); });
    await waitFor(() => expect(large().photo).toBe(link('k1', 'b')));
  });

  it('it never loads without end: a read that brings no link, and a new link that does not load, end in the sign', async () => {
    await openedLate();
    await act(async () => { answer(renewed({ photo: null })); });
    await settle();
    expect(large()).toEqual({ photo: null, loads: false, missing: true });
    await act(async () => { photoArrived('1', photo(link('k1', 'c'), 31)); });
    expect(large()).toMatchObject({ photo: link('k1', 'c'), missing: false });
    await act(async () => { screen.getByTestId('chat-photo-full-0').props.onError(); });
    await settle();
    expect(large()).toEqual({ photo: null, loads: false, missing: true });
    expect(reads()).toBe(1);
  });
});
