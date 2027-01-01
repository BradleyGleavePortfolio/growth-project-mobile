// FOOD-C2-MATCH-M: "Photo of a meal" on a first day opens the Add sheet for the next meal with its photo choice up at once
// (iPhone). On Android the picker keeps the place a photo was taken in the file, so nothing there speaks of a photo.
import React from 'react';
import { ActionSheetIOS, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../../../screens/client/LogScreen';
import { getTodayString } from '../../../utils/date';

jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
// The next meal follows the clock, so the clock stands in the morning; only Date is faked.
jest.useFakeTimers({ now: new Date(2026, 11, 4, 8, 15), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const mockStore = {
  selectedDate: getTodayString(), foodLogs: [] as unknown[], hasLoadedDay: true,
  dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 24, waterEntries: [{ id: 'w-0', amount_ml: 237, logged_at: '' }],
  isLoading: false, loadError: null, setSelectedDate: jest.fn(),
  loadDayData: jest.fn().mockResolvedValue(undefined), refreshShownDay: jest.fn().mockResolvedValue(undefined),
  logWater: jest.fn(), removeFoodLogLocally: jest.fn(), removeWaterEntry: jest.fn(),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
let mockOnline = true;
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
// No food of the week: the search box would take the keyboard by itself.
const mockLoad = jest.fn(async () => true);
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, loadBrowseFoods: mockLoad }),
}));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn().mockResolvedValue(0), syncFoodLogQueue: jest.fn() }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] } }) },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn().mockResolvedValue({ data: { entries: [] } }) },
}));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(), getQueueLength: jest.fn().mockResolvedValue(0) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

const realOS = Platform.OS;
const setOS = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
let menu: jest.SpyInstance;
const chosen = { answer: (_i: number) => undefined as void };
beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  menu = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => { chosen.answer = cb; });
});
afterEach(() => { menu.mockRestore(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

const open = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen /></QueryClientProvider>,
);
const sheet = () => screen.getByTestId('food-search-sheet');
/** The phone says the sheet stands. */
const stands = async () => { await act(async () => { sheet().props.onShow?.({ nativeEvent: {} }); }); };

describe('iPhone', () => {
  beforeEach(() => setOS('ios'));

  it('the button opens the sheet for the next meal and, once it stands, its photo choice, once', async () => {
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: 'Photo of a meal' }));
    expect(screen.getByLabelText(/^Add at .*, Breakfast$/)).toBeTruthy();
    expect(menu).not.toHaveBeenCalled();
    await stands();
    expect(menu).toHaveBeenCalledTimes(1);
    expect(menu.mock.calls[0][0]).toMatchObject({ options: ['Take photo', 'Choose from library', 'Cancel'] });
    // Cancel: the sheet stays, on its foods; its own button asks again.
    await act(async () => { chosen.answer(2); });
    expect(within(screen.getByTestId('food-tools')).getByRole('button', { name: 'Photo of a meal' })).toBeTruthy();
    // The phone may say again that the sheet stands (the app comes back to the front): it does not ask again.
    await stands();
    expect(menu).toHaveBeenCalledTimes(1);
  });

  it('every other way into the sheet asks for no photo, also right after one that did', async () => {
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: 'Photo of a meal' }));
    await stands();
    await act(async () => { chosen.answer(2); });
    await fireEvent.press(screen.getByLabelText('Close food search'));
    await fireEvent.press(screen.getByTestId('food-day-first-search'));
    await stands();
    expect(menu).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
  });
});

describe('Android, until a photo there can be read without its place', () => {
  beforeEach(() => setOS('android'));

  it('no word about a photo on the day or in the sheet, one button on each, and the sheet asks for none', async () => {
    await open();
    const tools = await screen.findByTestId('food-day-first-tools');
    expect(within(tools).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Enter manually']);
    expect(screen.queryByText(/photo/i, { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(screen.getByTestId('food-day-first-search'));
    await stands();
    expect(within(screen.getByTestId('food-tools')).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Quick add, enter a food manually']);
    expect(screen.queryByText(/photo/i, { includeHiddenElements: true })).toBeNull();
    expect(menu).not.toHaveBeenCalled();
  });
});

describe('water on the day', () => {
  it.each([[true, ['user', '', 8]], [false, ['user', '', 8, false]]])('online %s: + 8 oz is one glass, sent or saved on the phone', async (online, call) => {
    mockOnline = online;
    await open();
    await fireEvent.press(within(await screen.findByTestId('water-row')).getByLabelText('Add 8 ounces of water'));
    expect(mockStore.logWater.mock.calls).toEqual([call]);
    expect(screen.queryByTestId('water-section')).toBeNull();
  });
});
