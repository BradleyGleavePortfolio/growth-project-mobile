/**
 * OFFLINE-WATER-WEIGHT-M (191-S5) on Home's tiles:
 *   W7: the water chip with no signal, on a day already read, queues the glass (the call site's network state, food's
 *       send decision) and the error haptic does not fire.
 *   G1: a weigh-in saved with no signal counts on the weight tile at once (joined by key; switch on).
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HomeTiles from '../HomeTiles';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { getTodayString } from '../../../../utils/date';
import { allAnswered } from '../../../../testSupport/answers';

const today = getTodayString();
const mockState = {
  loadError: null as string | null,
  logWater: jest.fn(async () => undefined),
  queuedWaterWeight: [] as object[],
  sentWaterWeight: [] as object[],
  showQueuedWaterWeight: jest.fn(),
};
jest.mock('../../../../store/clientStore', () => ({
  useClientStore: Object.assign((select?: (s: unknown) => unknown) => (select ? select(mockState) : mockState), {
    getState: () => mockState,
  }),
}));
const EARLIER = { id: 'g-0', date: '2026-10-01T00:00:00.000Z', weight_lbs: 180 };
let mockLogs: object[] = [];
const mockHistory = jest.fn(async (_days: number) => ({ data: { logs: mockLogs } }));
jest.mock('../../../../services/api', () => ({
  ...jest.requireActual('../../../../services/api'), __esModule: true,
  weightApi: { getHistory: (days: number) => mockHistory(days) }, fastingApi: { getHistory: async () => ({ data: [] }) },
}));
jest.mock('../../../../api/wearablesSamplesApi', () => ({ wearablesSamplesApi: { getSamples: async () => ({ series: [] }) } })); // no device
jest.mock('../../../../hooks/useApi', () => ({
  useHabits: () => ({ data: [], refetch: jest.fn() }),
  useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
}));
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => ({ data: undefined, isSuccess: false, refetch: jest.fn() }) }));
jest.mock('../../../../hooks/useRefreshOnOpen', () => ({ useRefreshOnOpen: jest.fn() }));
jest.mock('../../../../hooks/useSettings', () => ({ useSettings: () => ({ settings: { unit: 'lbs', waterGoalOz: 64 }, loaded: true }) }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1' }) }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, offlineFoodInDay: true } };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { success: jest.fn(), error: jest.fn() } }));
jest.mock('../../../../theme/ThemeProvider', () => {
  const tokens = require('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});

const netinfo = jest.requireMock('@react-native-community/netinfo') as { __setState: (s: object) => void; __reset: () => void };
const day = { ready: true, carbs: 0, simple: false, waterOz: 16 };
const sleep = { value: '—', small: '', sub: '', progress: null, source: 'unknown' as const };
const draw = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const page = () => <QueryClientProvider client={client}><HomeTiles day={day} sleep={sleep} checkIn={null} refreshing={false} noSource={false} /></QueryClientProvider>;
  const v = await render(page());
  await allAnswered(client);
  return { ...v, again: async () => { await v.rerender(page()); await allAnswered(client); } };
};

beforeEach(() => {
  jest.clearAllMocks();
  netinfo.__reset();
  mockState.loadError = null;
  mockLogs = [EARLIER];
  mockState.queuedWaterWeight = [];
  mockState.sentWaterWeight = [];
});

it('W7: the water chip with no signal queues the glass and fires no error haptic', async () => {
  const v = await draw();
  await act(async () => {
    netinfo.__setState({ isConnected: false, isInternetReachable: false });
  });
  await act(async () => {
    fireEvent.press(v.getByTestId('home-tile-water-add'));
  });
  expect(mockState.logWater).toHaveBeenCalledWith('u1', '', 8, false);
  expect(HapticService.error).not.toHaveBeenCalled();
  expect(HapticService.success).toHaveBeenCalledTimes(1);
});

it('W7: with a signal it is the online send, as main', async () => {
  const v = await draw();
  await act(async () => {
    fireEvent.press(v.getByTestId('home-tile-water-add'));
  });
  expect(mockState.logWater).toHaveBeenCalledWith('u1', '', 8);
});

it('G1: a weigh-in saved with no signal counts on the weight tile at once', async () => {
  mockState.queuedWaterWeight = [{ id: 'pfl_g1', createdAt: 1, kind: 'weight', log: { date: today, weight_lbs: 190.4 } }];
  const v = await draw();
  expect(v.getByTestId('home-tile-weight').props.accessibilityLabel).toMatch(/^Weight, 190\.4 lb/);
});

it('G2: once the history row carries its key, the weigh-in counts once (the phone copy is not added again)', async () => {
  const saved = { id: 'pfl_g1', createdAt: 1, kind: 'weight', log: { date: today, weight_lbs: 190.4 } };
  mockState.queuedWaterWeight = [saved];
  const v = await draw();
  expect(mockHistory).toHaveBeenCalledTimes(1);
  mockState.queuedWaterWeight = [];
  mockState.sentWaterWeight = [{ ...saved, sentAt: 2 }];
  mockLogs = [EARLIER, { id: 'g-1', date: `${today}T00:00:00.000Z`, weight_lbs: 190.4, client_uuid: 'pfl_g1' }];
  await v.again();
  expect(v.getByTestId('home-tile-weight').props.accessibilityLabel).toMatch(/^Weight, 190\.4 lb/);
  // A sent weigh-in makes the tile read again, and the read holding its key settles it.
  expect(mockHistory).toHaveBeenCalledTimes(2);
  await act(async () => undefined);
  expect(mockState.showQueuedWaterWeight).toHaveBeenCalledWith({ queue: [], sent: [] });
});
