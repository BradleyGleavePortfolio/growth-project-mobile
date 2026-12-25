/** LO lens on LATE-ANSWERS-M: the real Log page. A food is added, the person signs out, the answer comes late. */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../LogScreen';
import { foodApi, logApi } from '../../../services/api';
import { secureStorage } from '../../../services/secureStorage';
import { authEvents } from '../../../utils/authEvents';
import { track } from '../../../lib/analytics';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { getTodayString } from '../../../utils/date';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
const mockStore = {
  selectedDate: getTodayString(), foodLogs: [], hasLoadedDay: true,
  dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0,
  isLoading: false, loadError: null, setSelectedDate: jest.fn(), loadDayData: jest.fn(async () => undefined),
  refreshShownDay: jest.fn(async (): Promise<void> => undefined), logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({
    recentFoods: [{ id: 'oats', name: 'Rolled oats', calories: 379, protein: 13, carbs: 68, fat: 6.5, serving_size_grams: 40, nutrient_basis: 'PER_100G', supports_volume_units: false }],
    frequentFoods: [], lastMeals: {}, addLogged: jest.fn(), loadBrowseFoods: jest.fn(async () => undefined),
  }),
}));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn(async () => 1), syncFoodLogQueue: jest.fn() }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] } }) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn(async () => ({ data: { entries: [] } })) },
}));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(), getQueueLength: jest.fn(async () => 0) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

type End = (good: boolean) => Promise<void>;
let waiting: Array<{ what: string; end: End }> = [];
const settle = (ms = 25) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const slow = (what: string, data: unknown) => () => new Promise((yes, no) => {
  waiting.push({ what, end: async (good) => { if (good) yes({ data }); else no(new Error('Network Error')); await settle(); } });
}) as never;
let box: jest.SpyInstance;
let felt: jest.SpyInstance[];
const heard = () => ({ boxes: box.mock.calls.length, felt: felt.reduce((n, f) => n + f.mock.calls.length, 0), counted: jest.mocked(track).mock.calls.length, read: mockStore.refreshShownDay.mock.calls.length });
const quiet = () => { box.mockClear(); felt.forEach((f) => f.mockClear()); jest.mocked(track).mockClear(); mockStore.refreshShownDay.mockClear(); };
const NOTHING = { boxes: 0, felt: 0, counted: 0, read: 0 };
const signsOut = () => act(async () => { await secureStorage.removeItem('supabase_token'); });

beforeEach(async () => {
  jest.clearAllMocks();
  waiting = [];
  mockStore.refreshShownDay.mockImplementation(async () => undefined);
  await secureStorage.setItem('supabase_token', 'jwt-client-A');
  jest.mocked(foodApi.create).mockImplementation(slow('food', { id: 'food-1' }));
  jest.mocked(logApi.logFood).mockImplementation(slow('log', { id: 'entry-1' }));
  box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  felt = (['success', 'error'] as const).map((k) => jest.spyOn(HapticService, k).mockImplementation(async () => undefined));
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>);
async function byHand() {
  await fireEvent.press((await screen.findAllByText('Add food'))[0]);
  await fireEvent.press(await screen.findByText('Quick add'));
  await fireEvent.changeText(screen.getByPlaceholderText('Food name'), 'Breakfast bowl');
  for (const [i, v] of ['400', '25', '45', '13'].entries()) await fireEvent.changeText(screen.getAllByPlaceholderText('0')[i], v);
  await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
  await settle();
}
async function searched() {
  await fireEvent.press((await screen.findAllByText('Add food'))[0]);
  await fireEvent.press(await screen.findByText('Rolled oats'));
  await settle();
  await fireEvent.press(screen.queryByTestId('quantity-log-food') ?? screen.getByRole('button', { name: 'Log food' }));
  await settle();
}

describe.each([['the page is still drawn', false], ['the page is gone', true]] as const)('signed out while the food is on its way, %s', (_how, gone) => {
  it.each([['typed by hand, the first request', byHand, 0], ['typed by hand, the second request', byHand, 1], ['searched, its one request', searched, 0]] as const)(
    '%s: a good or a bad answer raises, plays, counts and reads nothing', async (_what, add, after) => {
      for (const good of [true, false]) {
        await secureStorage.setItem('supabase_token', 'jwt-client-A');
        waiting = [];
        const view = await open();
        await add();
        if (after === 1) await waiting.shift()!.end(true);
        expect(waiting).toHaveLength(1);
        jest.mocked(logApi.logFood).mockClear();
        await signsOut();
        if (gone) await view.unmount();
        quiet();
        await waiting.shift()!.end(good);
        expect(heard()).toEqual(NOTHING);
        expect(logApi.logFood).not.toHaveBeenCalled(); // no second request
        await cleanup();
      }
    });
});

it('signed out in the read of the day after a good save: no box and no words, only the end of what had been saved', async () => {
  let day: () => void = () => undefined;
  mockStore.refreshShownDay.mockImplementation(() => new Promise<void>((yes) => { day = yes; }));
  const view = await open();
  await searched();
  await waiting.shift()!.end(true);
  await signsOut();
  await view.unmount();
  quiet();
  day();
  await settle();
  expect(heard().boxes).toBe(0);
  console.info(`LO: after the day read: ${JSON.stringify(heard())}`);
});

describe('one person', () => {
  it.each([['typed by hand', byHand, 2], ['searched', searched, 1]] as const)('%s, a coach code added in between: it ends as before, once', async (_what, add, requests) => {
    await open();
    await add();
    await act(async () => authEvents.emit());
    quiet();
    for (let i = 0; i < requests; i += 1) await waiting.shift()!.end(true);
    await waitFor(() => expect(heard()).toEqual({ boxes: 0, felt: 1, counted: 1, read: 1 }));
    expect(logApi.logFood).toHaveBeenCalledTimes(1);
  });
  it('typed by hand, lost at the first and then at the second request: each says so, the words stay, and Log food is free again', async () => {
    await open();
    await byHand();
    for (const lostAt of [0, 1]) {
      quiet();
      if (lostAt === 1) { await fireEvent.press(screen.getByRole('button', { name: 'Log food' })); await settle(); await waiting.shift()!.end(true); }
      await waiting.shift()!.end(false);
      expect(heard()).toEqual({ boxes: 1, felt: 1, counted: 0, read: 0 });
      expect(screen.getByPlaceholderText('Food name').props.value).toBe('Breakfast bowl');
      expect(screen.getByRole('button', { name: 'Log food' })).not.toBeDisabled();
    }
    quiet();
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    await settle();
    while (waiting.length) await waiting.shift()!.end(true);
    expect(heard()).toEqual({ boxes: 0, felt: 1, counted: 1, read: 1 });
  });
});
