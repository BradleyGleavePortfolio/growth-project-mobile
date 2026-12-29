// Failing on purpose at f2b0b463 (review LS of growth-project-mobile#1328, round 1). Never merge this file as it is.
// B1: the server took a meal, only the re-read of the day got no answer: the page still offers the same meal in one tap, and that
// tap writes it a second time. Main shows the older food log there, which has no such button (the B1 cases are green at 6c2cb382).
// C1: a refused glass, then a saved one, with the time the server really gives a glass (its date at midnight UTC).
// Real page, real store; only the network is a stand-in.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { useClientStore } from '../../../store/clientStore';
import { addDays, getTodayString } from '../../../utils/date';

jest.useFakeTimers({ now: new Date('2026-11-05T17:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true, offlineFoodInDay: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
let mockUser: { id: string; coach_id?: string } | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2200, protein: 165, carbs: 230, fat: 70 }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ syncFoodLogQueue: jest.fn(), notifyPendingFoodLogs: jest.fn() }));
const mockOats = { id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5, serving_size_grams: 40, nutrient_basis: 'PER_100G', supports_volume_units: false };
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [mockOats], frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn(async () => false) }) }));
let mockGlasses: { queue: unknown[]; sent: unknown[] } = { queue: [], sent: [] };
jest.mock('../../../services/foodLogQueue', () => ({ ...jest.requireActual('../../../services/foodLogQueue'), readQueue: async () => [],
  readSent: async () => [], readWaterWeight: async () => mockGlasses, flush: async () => ({ flushed: 0, remaining: 0, parked: 0, days: [] }) }));
const mockGet = jest.fn();
const mockDaily = jest.fn();
const mockLog = jest.fn();
const mockWaterDay = jest.fn();
const mockWater = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  foodApi: { search: jest.fn(() => new Promise(() => {})), create: jest.fn(async () => ({ data: { id: 'made' } })) },
  logApi: { getDaily: (...a: unknown[]) => mockDaily(...a), logFood: (...a: unknown[]) => mockLog(...a), updateEntry: jest.fn(), deleteEntry: jest.fn() },
  waterApi: { getDaily: (...a: unknown[]) => mockWaterDay(...a), log: (...a: unknown[]) => mockWater(...a), deleteEntry: jest.fn() },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const entry = (date: string, meal: string, name: string, kcal: number, more: object = {}) => ({
  id: `${date}-${name}`, user_id: 'client', food_item_id: name, meal_type: meal, quantity_multiplier: 1, logged_at: `${date}T12:00:00`,
  food_item: { id: name, name, calories: kcal, protein_g: 10, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_SERVING', serving_size: '1 serving', tags: [] }, ...more,
});
type Entry = ReturnType<typeof entry>;
const answer = (entries: Entry[]) => ({ data: { entries, total_calories: entries.reduce((t, e) => t + e.food_item.calories, 0), total_protein_g: 10 * entries.length, total_carbs_g: 20 * entries.length, total_fat_g: 5 * entries.length } });
const PLAN = { daily_meal_plan: { id: 'p1', name: 'Lean week 2', notes: null, slots: [['b', 'breakfast', 'Oats with berries'], ['l', 'lunch', 'Chicken, rice, greens']]
  .map(([id, slot_label, name], order) => ({ id, slot_label, order, meal_template: { name, calories_kcal: 400, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } })) } };

let days: Record<string, Entry[]> = {};
let glasses: { id: string; amount_ml: number; logged_at: string }[] = [];
let planned = false;
beforeEach(() => {
  jest.clearAllMocks();
  jest.setSystemTime(new Date('2026-11-05T17:00:00'));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockUser = { id: 'client' };
  mockGlasses = { queue: [], sent: [] };
  days = {};
  glasses = [];
  planned = false;
  mockDaily.mockImplementation(async (date: string) => answer(days[date] ?? []));
  mockWaterDay.mockImplementation(async () => ({ data: { total_ml: glasses.reduce((t, g) => t + g.amount_ml, 0), logs: [...glasses] } }));
  // water.service.ts:16 of the server (live 127222cc and main): logged_at = new Date(data.date), the DAY at midnight UTC, never the clock.
  mockWater.mockImplementation(async ({ amount_ml, date }: { amount_ml: number; date: string }) => {
    const saved = { id: `w${glasses.length + 1}`, amount_ml, logged_at: new Date(date).toISOString() };
    glasses.push(saved);
    return { data: saved };
  });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/assignments/me') return { data: { items: [], nextCursor: null } };
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Reid' } };
    return { data: { date: today, assignments: planned ? [PLAN] : [] } };
  });
  mockLog.mockImplementation(async (b: { date: string; meal_type: string; plan_slot_id?: string }) => {
    (days[b.date] ??= []).push(entry(b.date, b.meal_type, `Logged ${mockLog.mock.calls.length}`, 400, { id: `row${mockLog.mock.calls.length}`, plan_slot_id: b.plan_slot_id }));
    return { data: { id: 'new' } };
  });
  useClientStore.getState().reset();
});
afterEach(() => jest.restoreAllMocks());

const open = async (date = today) => {
  useClientStore.getState().setSelectedDate(date);
  const view = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
  await waitFor(() => expect(screen.queryByTestId('food-day-loading')).toBeNull());
  return view;
};
const waterWords = () => String(screen.getByLabelText(/^Water, /).props.accessibilityLabel);
const refused = { id: 'q1', kind: 'water', createdAt: Date.parse('2026-11-05T14:00:00'), parkedAt: Date.parse('2026-11-05T15:00:00'), log: { date: today, amount_ml: 473 } };

describe('B1: the server took the meal, the re-read of the day got no answer', () => {
  const again = async () => {
    await screen.findByTestId('log-day-data-error');
    const button = screen.queryByTestId('food-day-primary');
    if (button) await act(async () => { fireEvent.press(button); });
  };

  it('a coach\'s plan: another tap never writes the meal a second time', async () => {
    mockUser = { id: 'client', coach_id: 'coach' };
    planned = true;
    await open();
    mockDaily.mockImplementation(async () => { throw noAnswer(); });
    await act(async () => { fireEvent.press(screen.getByTestId('food-day-primary')); });
    await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(1));
    await again();
    // Fix round 1: the breakfast counts as eaten, so the button that is left is the next meal's ("Up next, Lunch"): the meal under test
    // is told by its place in the plan. As it was written, this counted that lunch as a second breakfast.
    expect(new Set(mockLog.mock.calls.filter(([sent]) => sent.plan_slot_id === 'b').map(([sent]) => sent.client_uuid)).size).toBe(1);
  });

  it('a usual day: another tap never repeats the meal a second time', async () => {
    for (const i of [1, 2, 3]) { const d = addDays(today, -i); days[d] = [entry(d, 'breakfast', 'Eggs', 300), entry(d, 'breakfast', 'Toast', 120)]; }
    await open();
    const answers = mockDaily.getMockImplementation();
    mockDaily.mockImplementation(async (d: string) => { if (d === today) throw noAnswer(); return answers?.(d); });
    await act(async () => { fireEvent.press(screen.getByTestId('food-day-primary')); });
    await waitFor(() => expect(mockLog).toHaveBeenCalledTimes(2));
    await again();
    expect(new Set(mockLog.mock.calls.map(([sent]) => sent.client_uuid)).size).toBe(2);
  });
});

describe('C1: a refused glass, then a saved one', () => {
  it('the page is open: the saved glass brings the total back', async () => {
    mockGlasses = { queue: [refused], sent: [] };
    await open();
    expect(waterWords()).toMatch(/Couldn't log water/);
    await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
    await waitFor(() => expect(mockWater).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(waterWords()).toBe("Water, 8 of 100 ounces. Show today's water");
  });

  it('the page is opened again after it: the total stands', async () => {
    mockGlasses = { queue: [refused], sent: [] };
    glasses = [{ id: 'w1', amount_ml: 237, logged_at: new Date(today).toISOString() }];
    await open();
    expect(waterWords()).toBe("Water, 8 of 100 ounces. Show today's water");
  });
});
