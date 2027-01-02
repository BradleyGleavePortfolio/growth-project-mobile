/**
 * One client (Style C): the ring and the week stand on This week only, the other tabs have the name and the tabs; Logs is a
 * page of its own over the file (its suite: screens/coach/client-food). The real page; the tabs are labels.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import { coachApi } from '../services/api';
import { macrosApi } from '../api/macrosApi';
import { useCoachStore } from '../store/coachStore';

jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), mediumImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-test' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn() },
  coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn(), getClientWeek: jest.fn(), getClients: jest.fn() },
}));
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn() } }));
function mockMarker(id: string) {
  return () => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, id);
}
jest.mock('../screens/coach/client-detail/useNudgeGate', () => ({ useNudgeGate: () => ({ open: true, closed: false, by: null, reload: async () => undefined, close: () => false }) }));
jest.mock('../components/coach/useDraftLook', () => ({ useDraftLook: () => undefined }));
jest.mock('../screens/coach/client-detail/SummaryTab', () => ({ SummaryTab: mockMarker('summary-body') }));
jest.mock('../screens/coach/client-detail/WorkoutsTab', () => ({ WorkoutsTab: mockMarker('workouts-body') }));
jest.mock('../screens/coach/client-detail/TimelineTab', () => ({ TimelineTab: mockMarker('timeline-body') }));
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: mockMarker('progress-body') }));
jest.mock('../screens/coach/client-detail/HealthFitnessTab', () => ({ HealthFitnessTab: mockMarker('fitness-body') }));
jest.mock('../screens/coach/client-detail/SleepRecoveryTab', () => ({ SleepRecoveryTab: mockMarker('recovery-body') }));
jest.mock('../screens/coach/client-detail/WeeklySummaryTab', () => ({ WeeklySummaryTab: mockMarker('weekly-body') }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const DAY = '2026-10-07';
const meal = (id: string, calories = 410) => ({
  id, date: `${DAY}T00:00:00.000Z`, meal_type: 'breakfast', quantity_multiplier: 1,
  food_item: { name: `Food ${id}`, calories, protein_g: 18, carbs_g: 62, fat_g: 9 },
});
const meals = [meal('oats')];
const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
const navigation = { navigate: jest.fn(), goBack: jest.fn(), push: jest.fn(), isFocused: jest.fn(() => true), addListener: () => () => undefined };
const page = () => render(
  <QueryClientProvider client={qc}>
    <ClientDetailScreen navigation={navigation as never} route={{ key: 'k', name: 'ClientDetail', params: { clientId: 'client-test', clientName: 'Jordan Miles' } } as never} />
  </QueryClientProvider>,
);

beforeEach(() => {
  jest.clearAllMocks();
  qc.clear();
  navigation.isFocused.mockReturnValue(true);
  useCoachStore.getState().reset();
  (coachApi.getClientSummary as jest.Mock).mockResolvedValue({ data: { client_name: 'Jordan Miles', profile: {}, today: {} } });
  (coachApi.getClientTimeline as jest.Mock).mockImplementation(async () => ({ data: { meals, checkIns: [], weights: [] } }));
  (coachApi.getClientWeek as jest.Mock).mockResolvedValue({ data: { week_start: '2026-10-05', today: DAY, assignments: [{ id: 'a1', day: '2026-10-09' }] } });
  (coachApi.getClients as jest.Mock).mockResolvedValue({ data: [{ id: 'client-test', name: 'Jordan Miles', role: 'student', archived_at: null }] });
  (macrosApi.currentForClient as jest.Mock).mockResolvedValue({ data: null });
});

it('the ring and the week stand on This week only; every other tab has the name and the tabs', async () => {
  const view = await page();
  expect(await view.findByTestId('file-week')).toBeTruthy();
  for (const tab of ['summary', 'progress', 'healthFitness', 'sleepRecovery', 'workouts', 'timeline', 'weekly']) {
    await fireEvent.press(view.getByTestId(`file-tab-${tab}`));
    expect(view.queryByTestId('file-week')).toBeNull();
    expect(view.getByRole('header', { name: 'Jordan Miles' })).toBeTruthy();
    expect(view.getAllByRole('tab')).toHaveLength(9);
  }
  await fireEvent.press(view.getByTestId('file-tab-week'));
  expect(view.getByTestId('file-week')).toBeTruthy();
});

it('the first card of every tab keeps its space under the green top', async () => {
  const view = await page();
  await view.findByTestId('file-week');
  expect(view.queryByTestId('file-tab-space')).toBeNull(); // This week brings its own
  for (const tab of ['summary', 'progress', 'healthFitness', 'sleepRecovery', 'workouts', 'timeline', 'weekly']) {
    await fireEvent.press(view.getByTestId(`file-tab-${tab}`));
    expect(view.getByTestId('file-tab-space')).toHaveStyle({ height: 16 });
  }
});

it('a tab under another top starts at its first line; a tab under the same top stays where it was', async () => {
  const toTop = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: (at: object) => void }, 'scrollTo').mockImplementation(() => undefined);
  const starts = () => toTop.mock.calls.filter(([at]) => (at as { y?: number }).y === 0).length;
  const view = await page();
  await view.findByTestId('file-week');
  expect(starts()).toBe(0);
  await fireEvent.press(view.getByTestId('file-tab-progress'));
  expect(starts()).toBe(1);
  await fireEvent.press(view.getByTestId('file-tab-workouts'));
  expect(starts()).toBe(1);
  await fireEvent.press(view.getByTestId('file-tab-week'));
  expect(starts()).toBe(2);
  toTop.mockRestore();
});

it('FAST-FOOD-M: Logs opens the client\'s food over the file, on the client\'s own day, once; the tab that was open stays', async () => {
  const view = await page();
  await view.findByTestId('file-week');
  await fireEvent.press(view.getByTestId('file-tab-logs'));
  expect(navigation.push.mock.calls).toEqual([['ClientFood', { clientId: 'client-test', clientName: 'Jordan Miles', today: DAY }]]);
  navigation.isFocused.mockReturnValue(false); // the page is on its way: a second tap opens no second one
  await fireEvent.press(view.getByTestId('file-tab-logs'));
  await fireEvent.press(view.getByTestId('file-card-food'));
  expect(navigation.push).toHaveBeenCalledTimes(1);
  expect(view.getByTestId('file-week')).toBeTruthy();
  expect(view.getByTestId('file-tab-week').props.accessibilityState).toEqual({ selected: true });
});
