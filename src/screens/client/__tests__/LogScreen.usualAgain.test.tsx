// USUAL-AGAIN: every usual meal that is still to eat is one tap, one tap logs it once (two taps and no signal too), and Undo takes
// it out again. Real page, real store, real queue, real submitters; only the network is a stand-in and answers as the server does.
import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { useClientStore } from '../../../store/clientStore';
import { readQueue } from '../../../services/foodLogQueue';
import { syncFoodLogQueue } from '../../../services/foodLogSync';
import { addDays, getTodayString } from '../../../utils/date';

jest.useFakeTimers({ now: new Date('2026-11-05T09:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true, offlineFoodInDay: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client' }) }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => ({ id: 'client' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2200, protein: 165, carbs: 230, fat: 70 }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
let mockOnline = true;
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
const mockDaily = jest.fn();
const mockLog = jest.fn();
const mockDelete = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { items: [], nextCursor: null } })) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn() },
  logApi: { getDaily: (...a: unknown[]) => mockDaily(...a), logFood: (...a: unknown[]) => mockLog(...a), updateEntry: jest.fn(), deleteEntry: (...a: unknown[]) => mockDelete(...a) },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 0, logs: [] } })), log: jest.fn(), deleteEntry: jest.fn() },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const USUAL: [string, string, number, string][] = [
  ['breakfast', 'Eggs', 300, '08:00'], ['lunch', 'Lentil soup', 400, '12:30'], ['snack', 'Apple', 100, '15:30'],
  ['dinner', 'Salmon', 450, '18:30'], ['dinner', 'Rice', 200, '18:30'],
];
const stored = (id: string, date: string, meal: string, food: string, kcal: number, at = '12:00', more: object = {}) => ({
  id, user_id: 'client', food_item_id: food, meal_type: meal, quantity_multiplier: 1, logged_at: `${date}T${at}:00`, client_uuid: null as string | null,
  original_quantity: 1, original_unit: 'serving',
  food_item: { id: food, name: food, calories: kcal, protein_g: 20, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 serving', tags: [] }, ...more,
});
type Entry = ReturnType<typeof stored>;
const sum = (entries: Entry[], k: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') => entries.reduce((t, e) => t + e.food_item[k], 0);

const DINNER = ['dinner Rice', 'dinner Salmon'];
let days: Record<string, Entry[]> = {};
beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockOnline = true;
  days = Object.fromEntries([1, 2].map((ago) => [addDays(today, -ago), USUAL.map(([m, f, kcal, at], i) => stored(`old${ago}${i}`, addDays(today, -ago), m, f, kcal, at))]));
  mockDaily.mockImplementation(async (date: string) => {
    const e = days[date] ?? [];
    return { data: { entries: [...e], total_calories: sum(e, 'calories'), total_protein_g: sum(e, 'protein_g'), total_carbs_g: sum(e, 'carbs_g'), total_fat_g: sum(e, 'fat_g') } };
  });
  let made = 0;
  mockLog.mockImplementation(async (b: { date: string; meal_type: string; food_item_id: string; client_uuid: string; fills_usual_meal?: boolean }) => {
    const known = (days[b.date] ?? []).find((e) => e.client_uuid === b.client_uuid);
    if (known) return { data: known };
    made += 1;
    const row = stored(`row${made}`, b.date, b.meal_type, b.food_item_id, USUAL.find((u) => u[1] === b.food_item_id)?.[2] ?? 0, '09:00',
      { client_uuid: b.client_uuid, fills_usual_meal: b.fills_usual_meal === true });
    (days[b.date] ??= []).push(row);
    return { data: row };
  });
  mockDelete.mockImplementation(async (id: string) => {
    if (!Object.values(days).flat().some((e) => e.id === id)) throw Object.assign(new Error('gone'), { response: { status: 404 } });
    for (const d of Object.keys(days)) days[d] = days[d].filter((e) => e.id !== id);
  });
  useClientStore.getState().reset();
});
afterEach(() => jest.restoreAllMocks());

const open = async () => {
  useClientStore.getState().setSelectedDate(today);
  const view = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
  await screen.findByText('Your usual day');
  return view;
};
const press = async (id: string, times = 1) => { await act(async () => { const it = screen.getByTestId(id); for (let i = 0; i < times; i += 1) fireEvent.press(it); }); };
const eaten = () => useClientStore.getState().foodLogs.map((f) => `${f.mealType} ${f.foodName}`).sort();
const toast = () => screen.queryByTestId('food-again');
const line = async (words: string) => expect(await screen.findByText(words)).toBeTruthy();

it('every usual meal still to eat has its own tap, and that tap logs it to its own meal', async () => {
  await open();
  expect(screen.getByTestId('food-day-primary')).toBeTruthy(); // breakfast, up next
  for (const meal of ['lunch', 'snack', 'dinner']) expect(screen.getByLabelText(`Repeat yesterday's ${meal}`)).toBeTruthy();
  await press('food-day-repeat-dinner');
  await line('2 foods added to Dinner.');
  expect(mockLog.mock.calls.map(([b]) => [b.meal_type, b.food_item_id, b.date, b.fills_usual_meal])).toEqual([['dinner', 'Salmon', today, true], ['dinner', 'Rice', today, true]]);
  expect(eaten()).toEqual(DINNER);
  expect(screen.queryByTestId('food-day-repeat-dinner')).toBeNull();
  // The meal up next stays breakfast.
  expect(screen.getByText('UP NEXT, YOUR USUAL BREAKFAST')).toBeTruthy();
});

it.each([['up next, with a signal', 'food-day-primary', true, ['breakfast Eggs']], ['up next, without a signal', 'food-day-primary', false, ['breakfast Eggs']],
  ['further down, with a signal', 'food-day-repeat-dinner', true, DINNER], ['further down, without a signal', 'food-day-repeat-dinner', false, DINNER],
])('two taps before the page is drawn again log the meal once: %s', async (_what, button, online, foods) => {
  mockOnline = online;
  await open();
  await press(button, 2);
  await waitFor(() => expect(eaten()).toEqual(foods));
  expect(online ? mockLog.mock.calls : await readQueue()).toHaveLength(foods.length);
});

it('Undo takes the whole meal out again, and the meal is there to log once more', async () => {
  days[today] = [stored('mine', today, 'breakfast', 'Eggs', 300, '08:00')];
  await open();
  await press('food-day-repeat-dinner');
  await line('2 foods added to Dinner.');
  await press('food-again-action', 2);
  await line('Removed from Dinner.');
  expect(mockDelete.mock.calls.flat().sort()).toEqual(['row1', 'row2']);
  expect(eaten()).toEqual(['breakfast Eggs']);
  expect(useClientStore.getState().dailyTotals.calories).toBe(300);
  await press('food-day-repeat-dinner');
  await line('2 foods added to Dinner.');
  expect(days[today].map((e) => e.id)).toEqual(['mine', 'row3', 'row4']);
});

it('an Undo that did not get through says so, keeps the meal, and can be tried again', async () => {
  await open();
  await press('food-day-repeat-dinner');
  await line('2 foods added to Dinner.');
  mockDelete.mockRejectedValueOnce(noAnswer());
  await press('food-again-action');
  await line('That did not work. 1 food is still in Dinner.');
  expect(eaten()).toEqual(['dinner Salmon']);
  expect(screen.getByText('Try again')).toBeTruthy();
  await press('food-again-action');
  await line('Removed from Dinner.');
  expect(eaten()).toEqual([]);
  expect(days[today]).toEqual([]);
});

it('without a signal one tap is enough: no box to close, the meal waits on the phone, and Undo takes it back', async () => {
  mockOnline = false;
  await open();
  await press('food-day-repeat-dinner');
  await line('Saved offline. 2 foods added to Dinner.');
  // The meal's own row says what happens next.
  expect(screen.getByText('Saved offline. 2 foods will sync when you reconnect.')).toBeTruthy();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(eaten()).toEqual(DINNER);
  await press('food-again-action');
  await line('Removed from Dinner.');
  expect(eaten()).toEqual([]);
  expect(await readQueue()).toEqual([]);
  mockOnline = true;
  await act(async () => { await syncFoodLogQueue(); });
  expect(mockLog).not.toHaveBeenCalled();
  expect(mockDelete).not.toHaveBeenCalled();
});

it('the signal came back before Undo and the meal was sent: Undo takes it off the server too', async () => {
  mockOnline = false;
  await open();
  await press('food-day-repeat-dinner');
  await waitFor(() => expect(toast()).toBeTruthy());
  await act(async () => { await syncFoodLogQueue(); });
  expect(days[today]).toHaveLength(2);
  await press('food-again-action');
  await line('Removed from Dinner.');
  expect(days[today]).toEqual([]);
  await act(async () => { await useClientStore.getState().refreshShownDay('client', today); });
  expect(eaten()).toEqual([]);
});

it('the line goes by itself after a while, and its Undo waits for a client with a screen reader', async () => {
  const time = jest.spyOn(global, 'setTimeout');
  await open();
  await press('food-day-repeat-dinner');
  await line('2 foods added to Dinner.');
  const over = () => time.mock.calls.filter(([, ms]) => ms === 8000).at(-1)?.[0] as (() => void) | undefined;
  await act(async () => { over()?.(); });
  expect(toast()).toBeNull();
  expect(eaten()).toEqual(DINNER);
  await screen.unmount();
  time.mockClear();
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  days[today] = [];
  useClientStore.getState().reset();
  await open();
  await press('food-day-repeat-lunch');
  await line('1 food added to Lunch.');
  expect(over()).toBeUndefined();
  // Once there is nothing to undo, the line goes for everyone.
  await press('food-again-action');
  await line('Removed from Lunch.');
  await act(async () => { over()?.(); });
  expect(toast()).toBeNull();
});
