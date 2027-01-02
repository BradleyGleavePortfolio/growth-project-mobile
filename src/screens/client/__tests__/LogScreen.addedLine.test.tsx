/**
 * LEFT-CLIENT (#CABO-E70): "... added to Breakfast." goes with the next food logged and when the client leaves the page,
 * and a screen reader says it once. Mocks as LogScreen.foodSpeed.switchOn.test.tsx. A change of the day took it away before.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform } from 'react-native';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosHeaders, type AxiosResponse } from 'axios';
import type { FoodLog } from '../../../types';
import type { SearchResult } from '../../../utils/log/types';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';
import { queuePastMeal } from '../../../utils/log/quickLog';
import { addDays, getTodayString } from '../../../utils/date';

// A fixed clock, never the real date (FIX-930R2 LO-930R2 B1 class). Only Date is faked (and keeps ticking).
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const mockToday = getTodayString();
const mockOats: SearchResult = {
  id: 'food-oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5,
  serving_size_grams: 40, nutrient_basis: 'PER_100G', supports_volume_units: false,
  last_quantity: 60, last_unit: 'g',
};
const mockBreakfast = {
  date: addDays(mockToday, -1),
  calories: 332.4,
  entries: [
    { foodItemId: 'food-oats', name: 'Rolled oats', calories: 227.4, quantityMultiplier: 0.6, originalQuantity: 60, originalUnit: 'g' },
    { foodItemId: 'food-banana', name: 'Banana', calories: 105, quantityMultiplier: 1.18, originalQuantity: 1, originalUnit: 'serving' },
  ],
};
const mockLog: FoodLog = {
  id: 'entry-1', userId: 'user', coachId: '', date: mockToday, mealType: 'lunch',
  foodName: 'Chicken breast', calories: 248, protein: 47, carbs: 0, fat: 5,
  quantity: 150, unit: 'g', originalQuantity: 150, originalUnit: 'g',
  quantityMultiplier: 1.5, createdAt: `${mockToday}T12:00:00Z`,
};
const mockStore = {
  selectedDate: mockToday, foodLogs: [mockLog], hasLoadedDay: true,
  dailyTotals: { calories: 248, protein: 47, carbs: 0, fat: 5 }, waterOz: 0,
  isLoading: false, loadError: null as string | null,
  setSelectedDate: jest.fn(), loadDayData: jest.fn().mockResolvedValue(undefined),
  // Like the store: reads the day again only while it is the day on screen.
  refreshShownDay: jest.fn((u: string, d: string): Promise<void> => (d === mockStore.selectedDate ? mockStore.loadDayData(u, d) : Promise.resolve())),
  logWater: jest.fn(),
  removeFoodLogLocally: jest.fn(),
};
const mockLoadBrowseFoods = jest.fn().mockResolvedValue(undefined);

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
let mockOnline = true;
const mockListeners: Record<string, () => void> = {};
jest.mock('@react-navigation/native', () => {
  const navigation = {
    navigate: jest.fn(),
    addListener: (event: string, heard: () => void) => { mockListeners[event] = heard; return () => { delete mockListeners[event]; }; },
  };
  return { useNavigation: () => navigation, useFocusEffect: jest.fn(), NavigationContext: jest.requireActual('react').createContext(navigation) };
});
jest.mock('../../../utils/log/quickLog', () => ({ ...jest.requireActual('../../../utils/log/quickLog'), queuePastMeal: jest.fn(async () => 2) }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline,
}));
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({
    recentFoods: [mockOats],
    frequentFoods: [mockOats],
    lastMeals: { breakfast: mockBreakfast },
    loadBrowseFoods: mockLoadBrowseFoods, addLogged: jest.fn(),
  }),
}));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  // The Style C day's own reads: the day's workout from Train (none) and the week before (nothing, so no usual day).
  default: { get: jest.fn(async () => ({ data: { items: [], nextCursor: null } })) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn(async () => ({ data: { entries: [] } })) },
}));
jest.mock('../../../services/foodLogQueue', () => ({ flush: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

const ok: AxiosResponse = { data: {}, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() } };
let client: QueryClient;
const tree = () => <QueryClientProvider client={client}><LogScreen /></QueryClientProvider>;
const show = () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(tree());
};

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.loadError = null;
  mockStore.isLoading = false;
  mockOnline = true;
  jest.mocked(logApi.logFood).mockResolvedValue(ok);
  jest.mocked(logApi.deleteEntry).mockResolvedValue(ok);
  // The catalog search never answers here: local matches must not wait for it.
  jest.mocked(foodApi.search).mockReturnValue(new Promise<never>(() => {}));
});

const ADDED = '2 foods added to Breakfast.';
async function repeatBreakfast() {
  await act(async () => { fireEvent.press(await screen.findByTestId('food-day-first-breakfast')); });
  await act(async () => { fireEvent.press(screen.getByLabelText("Repeat yesterday's breakfast: add all 2 foods")); });
}

it('the next food logged takes the line away, also one that waits on the phone with no signal', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = await show();
  await repeatBreakfast();
  expect(await screen.findByText(ADDED)).toBeTruthy();
  mockOnline = false;
  await view.rerender(tree());
  await repeatBreakfast();
  expect(queuePastMeal).toHaveBeenCalledTimes(1);
  // USUAL-AGAIN: one tap is enough there too: the line says it, with no box to close.
  expect(await screen.findByText('Saved offline. 2 foods added to Breakfast.')).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();
  expect(screen.queryByText(ADDED)).toBeNull();
});

it('leaving the page takes the line away', async () => {
  await show();
  await repeatBreakfast();
  expect(await screen.findByText(ADDED)).toBeTruthy();
  await act(async () => mockListeners.blur?.());
  expect(screen.queryByText(ADDED)).toBeNull();
});

it('a food that was only saved after the client left: its line is not there on the way back', async () => {
  await show();
  await act(async () => mockListeners.blur?.());
  await repeatBreakfast();
  await act(async () => mockListeners.focus?.());
  expect(screen.queryByText(ADDED)).toBeNull();
});

const spoken = (line: string) => {
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  return () => say.mock.calls.filter(([words]) => words === line);
};

it.each([['ios', 1], ['android', 0]] as const)('on %s the line is said %d times by the page itself; Android reads the live line', async (os, times) => {
  jest.replaceProperty(Platform, 'OS', os);
  const line = 'Rolled oats added to Breakfast.';
  const said = spoken(line);
  await show();
  await act(async () => { fireEvent.press(await screen.findByTestId('food-day-first-breakfast')); });
  await act(async () => { fireEvent.press(screen.getByText('Rolled oats')); });
  await act(async () => { fireEvent.press(screen.getByTestId('quantity-log-food')); });
  expect((await screen.findByText(line)).props.accessibilityLiveRegion).toBe('polite');
  expect(said()).toHaveLength(times);
});

// USUAL-AGAIN: a meal logged again says its line at the foot of the page, in the app's dark line with an Undo.
it.each(['ios', 'android'] as const)('on %s the line of a meal logged again is said once', async (os) => {
  jest.replaceProperty(Platform, 'OS', os);
  const said = spoken(ADDED);
  await show();
  await repeatBreakfast();
  expect(await screen.findByText(ADDED)).toBeTruthy();
  expect(said()).toHaveLength(1);
});
