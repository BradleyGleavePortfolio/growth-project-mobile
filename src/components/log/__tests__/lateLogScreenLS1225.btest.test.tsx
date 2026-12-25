import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogScreen from '../../../screens/client/LogScreen';
import { getTodayString } from '../../../utils/date';

let mockOnline = true;
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
const mockStore = {
  selectedDate: getTodayString(), foodLogs: [], hasLoadedDay: true,
  dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, waterOz: 0,
  isLoading: false, loadError: null, setSelectedDate: jest.fn(),
  loadDayData: jest.fn().mockResolvedValue(undefined),
  refreshShownDay: jest.fn().mockResolvedValue(undefined),
  logWater: jest.fn(), removeFoodLogLocally: jest.fn(),
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline,
}));
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({
    recentFoods: [], frequentFoods: [], lastMeals: {},
    loadBrowseFoods: jest.fn().mockResolvedValue(undefined),
  }),
}));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({
  notifyPendingFoodLogs: jest.fn().mockResolvedValue(0), syncFoodLogQueue: jest.fn(),
}));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => ({
      data: url.startsWith('/assignments/me') ? { items: [], nextCursor: null } : { assignments: [] },
    }),
  },
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: {
    logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn(),
    getDaily: jest.fn().mockResolvedValue({ data: { entries: [] } }),
  },
}));
jest.mock('../../../services/foodLogQueue', () => ({
  enqueue: jest.fn(), getQueueLength: jest.fn().mockResolvedValue(0),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

// LS lens, round 1 on growth-project-mobile#1225: the food is saved, the page reads the day again on a slow line, and the
// person signs out in that wait. The read ends when the next person is there.
import { act } from '@testing-library/react-native';
import { logApi, foodApi } from '../../../services/api';
import { track } from '../../../lib/analytics';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { runSessionWrite } from '../../../services/sessionFence';

it.each(['stays', 'signs out'])('a food typed by hand is saved, and the person %s while the day is read again', async (then) => {
  mockOnline = true;
  jest.mocked(track).mockClear();
  const felt = jest.spyOn(HapticService, 'success').mockImplementation(async () => undefined);
  jest.mocked(foodApi.create).mockResolvedValue({ data: { id: 'f1' } } as never);
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'e1' } } as never);
  const onSaved = jest.fn();
  let dayIsRead: () => void = () => undefined;
  mockStore.refreshShownDay.mockImplementation(() => new Promise<void>((r) => { dayIsRead = r; }));
  const view = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogScreen onSaved={onSaved} /></QueryClientProvider>);
  await fireEvent.press(await screen.findByTestId('food-day-first-manual'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Food name'), 'Soup');
  for (const box of screen.getAllByPlaceholderText('0')) await fireEvent.changeText(box, '5');
  await fireEvent.press(screen.getByTestId('manual-log-food'));
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(mockStore.refreshShownDay).toHaveBeenCalled();
  felt.mockClear();
  if (then === 'signs out') { await view.unmount(); await runSessionWrite(undefined, async () => undefined); }
  await act(async () => { dayIsRead(); await new Promise((r) => setTimeout(r, 30)); });
  const times = then === 'stays' ? 1 : 0;
  expect({ haptic: felt.mock.calls.length, event: jest.mocked(track).mock.calls.length, tellsTheApp: onSaved.mock.calls.length })
    .toEqual({ haptic: times, event: times, tellsTheApp: times });
  felt.mockRestore();
});
