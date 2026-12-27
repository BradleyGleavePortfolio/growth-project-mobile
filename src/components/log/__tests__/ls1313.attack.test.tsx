// Review seat: the real store, the real offline queue and the real page (switches on) against a made-up server.
import React from 'react';
import { ActionSheetIOS, Alert, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockFail = (status?: number) => Object.assign(new Error(status ? `HTTP ${status}` : 'Network Error'), status ? { response: { status, headers: {} } } : {});
type W = { id: string; key: string; date: string; amount_ml: number };
const mockServer = { water: [] as W[], posts: [] as { key: string; date: string; ml: number }[], refuse: 0 as number, hold: null as null | Promise<void>, entries: [] as Record<string, unknown>[], foods: [] as Record<string, unknown>[] };
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true, offlineFoodInDay: true } };
});
const mockUser = { id: 'member-1', coach_id: undefined as string | undefined };
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: jest.fn(() => ({ id: 'member-1' })) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
const mockNet = { online: true };
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockNet.online }));
jest.mock('../../../hooks/useFoodBrowse', () => ({ useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, loadBrowseFoods: jest.fn(async () => true) }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
const PLAN = (date: string) => ({ date, assignments: [{ daily_meal_plan: { id: 'p1', name: 'Lean week', notes: null, slots: [
  { id: 'b', slot_label: 'breakfast', order: 0, time_of_day: null, meal_template: { name: 'Coffee and toast', calories_kcal: 300, protein_g: 9, carbs_g: 20, fats_g: 5, items: [] } },
  { id: 'l', slot_label: 'lunch', order: 1, time_of_day: null, meal_template: { name: 'Chicken soup', calories_kcal: 400, protein_g: 30, carbs_g: 20, fats_g: 5, items: [] } }] } }] });
const mockPlan = PLAN;
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan/today') ? mockPlan('x') : url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { name: 'Sam Reid' } })) },
  foodApi: { search: jest.fn(), create: jest.fn(async () => ({ data: { id: 'new' } })) },
  logApi: { logFood: jest.fn(async () => ({ data: { id: 'e' } })), updateEntry: jest.fn(), deleteEntry: jest.fn(async () => ({ data: {} })),
    getDaily: jest.fn(async (d: string) => ({ data: { entries: mockServer.entries.filter((e) => e.d === d), total_calories: 0, total_protein_g: 0, total_carbs_g: 0, total_fat_g: 0 } })) },
  waterApi: {
    log: jest.fn(async (b: { amount_ml: number; date: string }, key: string) => {
      mockServer.posts.push({ key, date: b.date, ml: b.amount_ml });
      if (mockServer.hold) await mockServer.hold;
      if (mockServer.refuse) throw mockFail(mockServer.refuse);
      let r = mockServer.water.find((w) => w.key === key);
      if (!r) mockServer.water.push((r = { id: `w${mockServer.water.length + 1}`, key, date: b.date, amount_ml: b.amount_ml }));
      return { data: { id: r.id, amount_ml: r.amount_ml, logged_at: '' } };
    }),
    getDaily: jest.fn(async (d: string) => { const logs = mockServer.water.filter((w) => w.date === d); return { data: { total_ml: logs.reduce((t, l) => t + l.amount_ml, 0), logs } }; }),
    deleteEntry: jest.fn(async (id: string) => { mockServer.water = mockServer.water.filter((w) => w.id !== id); return { data: {} }; }),
  },
  weightApi: { log: jest.fn(), getHistory: jest.fn(async () => ({ data: { logs: [] } })), takeKeptKey: jest.fn() },
}));

import LogScreen from '../../../screens/client/LogScreen';
import { useClientStore } from '../../../store/clientStore';
import { syncFoodLogQueue } from '../../../services/foodLogSync';
import { addDays, getTodayString } from '../../../utils/date';

const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const line = () => within(screen.getByTestId('water-row')).getAllByRole('button')[0].props.accessibilityLabel as string;
const seen = () => { const b = within(screen.getByTestId('water-row')).getAllByRole('button')[0]; const t: string[] = []; const walk = (n: { children?: unknown[] }) => (n.children ?? []).forEach((c) => (typeof c === 'string' ? t.push(c) : walk(c as never))); walk(b as never); return t.join(' | '); };
const open = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const v = await render(<QueryClientProvider client={client}><LogScreen /></QueryClientProvider>);
  await screen.findByTestId('water-row');
  return v;
};
const tick = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const say = (...a: unknown[]) => process.stdout.write(`\nSEEN ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  await AsyncStorage.clear();
  Object.assign(mockServer, { water: [], posts: [], refuse: 0, hold: null, entries: [] });
  mockUser.coach_id = undefined; mockNet.online = true;
  useClientStore.getState().reset();
});
afterEach(() => { jest.useRealTimers(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

jest.setTimeout(90000);
it('A1 two taps at once on + 16 oz: two glasses, two keys, 32 oz, also after a new read', async () => {
  let go = () => undefined as void;
  mockServer.hold = new Promise<void>((r) => { go = r; });
  await open();
  const b = screen.getByLabelText('Add 16 ounces of water');
  await act(async () => { fireEvent.press(b); fireEvent.press(b); });
  expect(seen()).toBe('Water | 32 of 100 oz');
  await act(async () => { go(); });
  await tick();
  expect(new Set(mockServer.posts.map((p) => p.key)).size).toBe(2);
  expect(mockServer.water).toHaveLength(2);
  await act(async () => { await useClientStore.getState().refreshShownDay('member-1', getTodayString()); });
  expect(seen()).toBe('Water | 32 of 100 oz');
});

it('A2 the server refuses an add made in the open sheet: no glass counted, the page says so, Try again brings the day back', async () => {
  mockServer.water = [{ id: 'w0', key: 'k0', date: getTodayString(), amount_ml: 473 }];
  await open();
  await fireEvent.press(within(screen.getByTestId('water-row')).getAllByRole('button')[0]);
  mockServer.refuse = 500;
  await fireEvent.press(within(screen.getByTestId('water-sheet')).getByLabelText('Add 12 ounces of water'));
  await tick();
  say('A2 sheet', !!screen.queryByTestId('water-sheet'), 'row', !!screen.queryByTestId('water-row'), useClientStore.getState().loadError);
  expect(screen.getByText('12 oz of water was not saved. Check the connection, then add it again.')).toBeTruthy();
  expect(useClientStore.getState().waterOz).toBe(16);
  mockServer.refuse = 0;
  await fireEvent.press(screen.getByTestId('log-day-data-error-retry'));
  await screen.findByTestId('water-row');
  expect(screen.queryByTestId('water-sheet')).toBeNull();
  expect(seen()).toBe('Water | 16 of 100 oz');
});

it('A3 a glass refused after offline: what the row shows after later adds that worked', async () => {
  await open();
  mockNet.online = false;
  await screen.rerender(<QueryClientProvider client={new QueryClient()}><LogScreen /></QueryClientProvider>);
  await screen.findByTestId('water-row');
  await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
  await tick();
  say('A3 offline', seen(), '//', line());
  await fireEvent.press(screen.getByLabelText('Add 16 ounces of water'));
  await tick();
  say('A3 offline twice', seen());
  mockNet.online = true; mockServer.refuse = 403;
  await act(async () => { await syncFoodLogQueue(); });
  mockServer.refuse = 0;
  await screen.rerender(<QueryClientProvider client={new QueryClient()}><LogScreen /></QueryClientProvider>);
  await screen.findByTestId('water-row');
  say('A3 refused', seen());
  for (let i = 0; i < 3; i++) { await fireEvent.press(screen.getByLabelText('Add 8 ounces of water')); await tick(); say(`A3 good add ${i + 1}`, seen(), '// server', mockServer.water.length); }
});

it('A4 offline glasses, the signal comes back: one sum, then the total again, no glass twice', async () => {
  mockNet.online = false;
  await open();
  for (const l of ['Add 8 ounces of water', 'Add 8 ounces of water', 'Add 16 ounces of water']) { await fireEvent.press(screen.getByLabelText(l)); await tick(); }
  expect(seen()).toBe('Water | Saved offline. 32 oz of water will sync when you reconnect.');
  mockNet.online = true;
  await act(async () => { await syncFoodLogQueue(); });
  await tick();
  expect(mockServer.water.map((w) => w.amount_ml)).toEqual([237, 237, 473]);
  expect(seen()).toBe('Water | 32 of 100 oz');
});

it("A5 yesterday's page (a plan day): the glass goes to yesterday, the words say this day", async () => {
  mockUser.coach_id = 'c';
  await open();
  const y = addDays(getTodayString(), -1);
  await fireEvent.press(screen.getByLabelText('Previous day'));
  await waitFor(() => expect(screen.getByTestId('water-row')).toBeTruthy());
  await waitFor(() => expect(line()).toContain("Show this day's water"));
  await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
  await tick();
  expect(mockServer.posts.map((p) => p.date)).toEqual([y]);
  await fireEvent.press(screen.getByLabelText('Next day'));
  await waitFor(() => expect(line()).toContain("Water, 0 of 100 ounces. Show today's water"));
});

it('A6 left open past midnight: the add goes to the new day', async () => {
  mockUser.coach_id = 'c';
  jest.useFakeTimers({ now: new Date('2026-11-05T23:58:00'), advanceTimers: true });
  useClientStore.getState().reset();
  await open();
  await fireEvent.press(within(screen.getByTestId('water-row')).getAllByRole('button')[0]);
  jest.setSystemTime(new Date('2026-11-06T00:03:00'));
  await act(async () => { fireEvent.press(within(screen.getByTestId('water-sheet')).getByLabelText('Add 8 ounces of water')); await jest.advanceTimersByTimeAsync(50); });
  await act(async () => { await jest.advanceTimersByTimeAsync(200); });
  expect(mockServer.posts.map((p) => p.date)).toEqual(['2026-11-06']);
  say('A6 after midnight', seen(), '//', line(), 'sheet still open', !!screen.queryByTestId('water-sheet'));
});

it('A7 a double tap on Photo of a meal, and a sheet closed before it stands', async () => {
  setOS('ios');
  const menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  await open();
  const b = screen.getByRole('button', { name: 'Photo of a meal' });
  await act(async () => { fireEvent.press(b); fireEvent.press(b); });
  const stands = async () => { await act(async () => { screen.getByTestId('food-search-sheet', { includeHiddenElements: true }).props.onShow?.({ nativeEvent: {} }); }); };
  await stands();
  await stands();
  expect(menu).toHaveBeenCalledTimes(1);
  say('A7 hint on the day', b.props.accessibilityHint ?? 'none', '// in the sheet', within(screen.getByTestId('food-tools')).getByRole('button', { name: 'Photo of a meal' }).props.accessibilityHint);
  menu.mockRestore();
});

it('A8 a coffee logged with no signal, then synced: its drawing', async () => {
  const { enqueue } = jest.requireActual('../../../services/foodLogQueue');
  const d = getTodayString();
  const food = { id: 'f1', name: 'Coffee, brewed', calories: 2, protein_g: 0, carbs_g: 0, fat_g: 0, nutrient_basis: 'PER_100G', serving_size_grams: 240, tags: ['category:Beverages'], category: 'generic' };
  await enqueue({ kind: 'search', foodItemId: 'f1', shown: { name: food.name, calories: 2, protein_g: 0, carbs_g: 0, fat_g: 0 }, log: { date: d, meal_type: 'breakfast', quantity_multiplier: 2.4, original_quantity: 1, original_unit: 'serving' } });
  await open();
  const kinds = () => within(screen.getByTestId('food-day-first-breakfast')).queryAllByTestId(/^food-drawing-/, { includeHiddenElements: true }).map((x) => x.props.testID);
  say('A8 waiting', kinds());
  mockServer.entries = [{ d, id: 'e1', food_item_id: 'f1', user_id: 'member-1', meal_type: 'breakfast', quantity_multiplier: 2.4, original_quantity: 1, original_unit: 'serving', logged_at: `${d}T08:00:00`, food_item: food }];
  await AsyncStorage.clear();
  useClientStore.getState().reset();
  await act(async () => { await useClientStore.getState().loadDayData('member-1', d); });
  say('A8 synced', kinds());
});

it('A9 removing in the sheet: the words ask first, the row follows', async () => {
  mockServer.water = [{ id: 'w0', key: 'k0', date: getTodayString(), amount_ml: 473 }, { id: 'w1', key: 'k1', date: getTodayString(), amount_ml: 237 }];
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await open();
  await fireEvent.press(within(screen.getByTestId('water-row')).getAllByRole('button')[0]);
  await fireEvent.press(screen.getByTestId('remove-water-w0'));
  expect(alert.mock.calls[0][0]).toBe('Remove water entry?');
  await act(async () => { await (alert.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[]).find((x) => x.text === 'Remove')?.onPress?.(); });
  await tick();
  expect(seen()).toBe('Water | 8 of 100 oz');
  expect(screen.getByTestId('water-sheet')).toBeTruthy();
  alert.mockRestore();
});
void AppState;
