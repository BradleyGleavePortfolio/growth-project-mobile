/**
 * FASTING-TILE-M (#ALM-E94): the rings Home's Fasting tile, 4th in the grid as drawn (coached.html:162), in every state.
 * HomeTiles renders bare with HomeTiles.offline.oww.test.tsx's mocks (no QueryClient); GET /fasting/history answers
 * per case; the clock is fixed (18:00 local, the W4 row) and timers are fake.
 *   F1-F8 = W1-W8; F9 a fast across midnight; F10 the same across a zone change; F11 the minute clock (W2);
 *   O1 the order; N1 the tap; R1 pull and open refetch; X1 no write; U1 the six other tiles as at base;
 *   C1 class-first: every row shape reads the target as the Fasting screen does (FastingScreen.tsx:92, :107).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import HomeTiles from '../HomeTiles';
import FastingScreen from '../../../../screens/client/FastingScreen';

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
const mockWeight = { isSuccess: true, data: { logs: [{ id: 'g-0', date: '2026-10-01T00:00:00.000Z', weight_lbs: 180 }] }, refetch: jest.fn() };
jest.mock('../../../../hooks/useApi', () => ({
  useWeightHistory: () => mockWeight,
  useHabits: () => ({ data: [], refetch: jest.fn() }),
  useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
}));
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => ({ data: undefined, isSuccess: false, refetch: jest.fn() }) }));
// Each open of Home (focus, foreground) calls the callback HomeTiles hands to useRefreshOnOpen.
const mockOpen: { refresh?: (why: string) => void } = {};
jest.mock('../../../../hooks/useRefreshOnOpen', () => ({ useRefreshOnOpen: (refresh: (why: string) => void) => { mockOpen.refresh = refresh; } }));
jest.mock('../../../../hooks/useSettings', () => ({ useSettings: () => ({ settings: { unit: 'lbs', waterGoalOz: 64 }, loaded: true }) }));
// One user object, as the app's cache holds it (the Fasting screen reads again whenever it changes).
const mockUser = { id: 'u1' };
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, offlineFoodInDay: true } };
});
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock('../../../../theme/ThemeProvider', () => {
  const tokens = require('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});
// The real services/api, with fastingApi answering per case; mockNoFastingApi drops it (as Home tests that mock services/api).
const mockFasting = { getHistory: jest.fn(), start: jest.fn(), end: jest.fn(), deleteFast: jest.fn() };
let mockNoFastingApi = false;
jest.mock('../../../../services/api', () => Object.defineProperty(
  { ...jest.requireActual('../../../../services/api'), __esModule: true },
  'fastingApi',
  { enumerable: true, get: () => (mockNoFastingApi ? undefined : mockFasting) },
));
jest.mock('../../../../components/FadeInView', () => {
  const R = require('react');
  const { View } = require('react-native');
  return ({ children }: { children: React.ReactNode }) => R.createElement(View, null, children);
});

const netinfo = jest.requireMock('@react-native-community/netinfo') as { __setState: (s: object) => void; __reset: () => void };
const day = { ready: true, protein: 0, simple: false, waterOz: 16 };
const MIN = 60_000;
const H = 60 * MIN;
// 18:00 local on 12-10 (W4's "now"); every instant below is built in local time, so each case reads the same in any zone.
const NOW = new Date(2026, 11, 10, 18, 0).getTime();
const iso = (ms: number) => new Date(ms).toISOString();
type Row = { id: string; start_time?: string; end_time?: string | null; protocol?: string | null; [k: string]: unknown };
const running = (elapsed: number, extra: Partial<Row> = {}): Row => ({ id: 'run', start_time: iso(NOW - elapsed), end_time: null, protocol: '16:8', ...extra });
const ended = (id: string, start: number, end: number, protocol: string | null): Row => ({ id, start_time: iso(start), end_time: iso(end), protocol });
// An older ended fast, fed FIRST: the running and the last fast are picked by rule, never by array order.
const older = ended('older', NOW - 3 * 24 * H, NOW - 3 * 24 * H + 16 * H, '16:8');
const answer = (rows: Row[]) => Promise.resolve({ data: rows });

const settle = () => act(async () => undefined);
async function renderTiles(refreshing = false) {
  const v = await render(<HomeTiles day={day} checkIn={null} refreshing={refreshing} noSource={false} />);
  await settle();
  await settle();
  return v;
}
type View = Awaited<ReturnType<typeof renderTiles>>;
const spoken = (v: View) => v.getByTestId('home-tile-fasting').props.accessibilityLabel as string;
const barWidth = (v: View) => {
  const bar = v.queryByTestId('home-tile-fasting-bar');
  return bar ? StyleSheet.flatten(bar.props.style).width : null;
};

beforeEach(() => {
  jest.clearAllMocks();
  netinfo.__reset();
  mockNoFastingApi = false;
  mockOpen.refresh = undefined;
  jest.useFakeTimers({
    now: NOW,
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'hrtime', 'performance',
      'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'],
  });
});
afterEach(() => jest.useRealTimers());

it('F1 W1: no fast ever reads "Start fast" as a prompt, with no sub and no bar', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, Start fast');
  expect(barWidth(v)).toBeNull();
  // The prompt face (HomeTile's prompt style, as Steps' "Connect"), not the serif number.
  expect(StyleSheet.flatten(within(v.getByTestId('home-tile-fasting')).getByText('Start fast').props.style).fontSize).toBe(15);
});

it('F2 W2: fasting 14 h 50 m of 16 h reads the time, "of 16 h", a 93% bar and the time left', async () => {
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 14 h 50 m of 16 h, 1 h 10 m left');
  expect(barWidth(v)).toBe('93%');
});

it('F3 W3: fasting 16 h 20 m of 16 h reads "Target reached" with a full bar', async () => {
  mockFasting.getHistory.mockReturnValue(answer([older, running(16 * H + 20 * MIN)]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 16 h 20 m of 16 h, Target reached');
  expect(barWidth(v)).toBe('100%');
});

it('F4 W4: a 16 h 5 m "16:8" fast ended 15:40, at 18:00, reads the last fast and when its window closes', async () => {
  const end = new Date(2026, 11, 10, 15, 40).getTime();
  mockFasting.getHistory.mockReturnValue(answer([older, ended('w4', end - (16 * H + 5 * MIN), end, '16:8')]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 16 h 5 m, Last fast. Window closes 11:40 pm.');
  expect(barWidth(v)).toBeNull();
});

it.each<[string, number, string | null]>([
  ['no protocol, ended 1 h ago', NOW - H, null],
  ['protocol "16" (no eating hours), ended 1 h ago', NOW - H, '16'],
  ['"16:8", ended 9 h ago (its window closed)', NOW - 9 * H, '16:8'],
])('F5 W5: %s reads the last fast\'s length and "Last fast." alone, never an invented window', async (_name, end, protocol) => {
  mockFasting.getHistory.mockReturnValue(answer([older, ended('w5', end - (15 * H + 30 * MIN), end, protocol)]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 15 h 30 m, Last fast.');
  expect(barWidth(v)).toBeNull();
});

it('F6 W6: while the read is pending the tile reads "—", with no sub and no bar', async () => {
  mockFasting.getHistory.mockReturnValue(new Promise(() => undefined));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, —');
  expect(barWidth(v)).toBeNull();
});

it.each<[string, () => void]>([
  ['the read failed', () => mockFasting.getHistory.mockRejectedValue(new Error('Request failed with status code 500'))],
  ['offline, never read', () => {
    netinfo.__setState({ isConnected: false, isInternetReachable: false });
    mockFasting.getHistory.mockRejectedValue(new Error('Cannot reach server. Please check your connection and try again.'));
  }],
  ['no fastingApi', () => { mockNoFastingApi = true; }],
])('F7 W7: %s: the tile reads "—" and Home still renders', async (_name, arrange) => {
  arrange();
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, —');
  expect(barWidth(v)).toBeNull();
  expect(v.getByTestId('home-tile-protein')).toBeTruthy();
  expect(v.getByTestId('home-tile-checkin')).toBeTruthy();
});

it('F8 W8: a failed refresh after a read keeps the rows, read against the clock now', async () => {
  mockFasting.getHistory.mockReturnValueOnce(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 14 h 50 m of 16 h, 1 h 10 m left');
  mockFasting.getHistory.mockRejectedValueOnce(new Error('Request failed with status code 503'));
  jest.setSystemTime(NOW + 5 * MIN); // the clock moves without a minute tick; the refresh's answer redraws the tile
  await act(async () => mockOpen.refresh?.('focus'));
  await settle();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(2);
  expect(spoken(v)).toBe('Fasting, 14 h 55 m of 16 h, 1 h 5 m left');
});

it('F9: a fast from 20:00 to 06:05 the next morning reads 10 h 5 m (elapsed is an instant, never a clock difference)', async () => {
  jest.setSystemTime(new Date(2026, 11, 10, 6, 5));
  mockFasting.getHistory.mockReturnValue(answer([{ id: 'night', start_time: iso(new Date(2026, 11, 9, 20, 0).getTime()), end_time: null, protocol: '16:8' }]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 10 h 5 m of 16 h, 5 h 55 m left');
});

it('F10: the same fast started 20:00 in New York and read at 03:05 in Los Angeles reads 10 h 5 m', async () => {
  jest.setSystemTime(new Date('2026-12-10T03:05:00-08:00'));
  mockFasting.getHistory.mockReturnValue(answer([{ id: 'trip', start_time: '2026-12-09T20:00:00-05:00', end_time: null, protocol: '16:8' }]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 10 h 5 m of 16 h, 5 h 55 m left');
});

it('F11: the running fast ticks each minute (+60 s moves W2)', async () => {
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting, 14 h 50 m of 16 h, 1 h 10 m left');
  await act(async () => { jest.advanceTimersByTime(60_000); });
  expect(spoken(v)).toBe('Fasting, 14 h 51 m of 16 h, 1 h 9 m left');
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(1); // the clock redraws; it never reads again
});

it('O1: seven tiles in the drawn order, Fasting 4th beside Weight, Check-in alone in the last row', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  const tile = /^home-tile-[a-z]+$/;
  expect(v.getAllByTestId(tile).map((t) => t.props.testID)).toEqual([
    'home-tile-protein', 'home-tile-water', 'home-tile-weight', 'home-tile-fasting', 'home-tile-habits', 'home-tile-steps', 'home-tile-checkin',
  ]);
  const rows = v.getByTestId('home-tiles').children.filter((c): c is Exclude<typeof c, string> => typeof c !== 'string');
  expect(rows.map((row) => within(row).queryAllByTestId(tile).map((t) => t.props.testID))).toEqual([
    ['home-tile-protein', 'home-tile-water'], ['home-tile-weight', 'home-tile-fasting'], ['home-tile-habits', 'home-tile-steps'], ['home-tile-checkin'],
  ]);
});

it.each<[string, Row[]]>([
  ['W1', []],
  ['W2', [older, running(14 * H + 50 * MIN)]],
])('N1 (%s): a tap opens the Fasting screen in the More stack', async (_name, rows) => {
  mockFasting.getHistory.mockReturnValue(answer(rows));
  const v = await renderTiles();
  await fireEvent.press(v.getByTestId('home-tile-fasting'));
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'Fast', initial: false });
});

it('R1: each open of Home and each pull reads the fasts again', async () => {
  mockFasting.getHistory.mockReturnValueOnce(answer([]));
  const v = await renderTiles();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(1);
  expect(spoken(v)).toBe('Fasting, Start fast');
  // A fast started on the Fasting screen shows on the next open of Home.
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  await act(async () => mockOpen.refresh?.('focus'));
  await settle();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(2);
  expect(spoken(v)).toBe('Fasting, 14 h 50 m of 16 h, 1 h 10 m left');
  await v.rerender(<HomeTiles day={day} checkIn={null} refreshing noSource={false} />);
  await settle();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(3);
  expect(mockWeight.refetch).toHaveBeenCalledTimes(2); // the same refetchAll as every other tile read
});

it('X1: no tap, open or minute tick writes a fast (start, end and remove stay on the Fasting screen)', async () => {
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  for (const tile of v.getAllByTestId(/^home-tile-[a-z]+$/)) await fireEvent.press(tile);
  await act(async () => mockOpen.refresh?.('foreground'));
  await act(async () => { jest.advanceTimersByTime(5 * MIN); });
  expect(mockFasting.start).not.toHaveBeenCalled();
  expect(mockFasting.end).not.toHaveBeenCalled();
  expect(mockFasting.deleteFast).not.toHaveBeenCalled();
});

it('U1: the six other tiles read as at base', async () => {
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  const label = (id: string) => v.getByTestId(`home-tile-${id}`).props.accessibilityLabel;
  expect(['protein', 'water', 'weight', 'habits', 'steps', 'checkin'].map(label)).toEqual([
    'Protein, 0 g, Carbs 0 g, Fat 0 g', 'Water, 16 of 64 oz', 'Weight, 180 lb', 'Habits, —', 'Steps, —', 'Check-in, —',
  ]);
});

// Class-first (R24): every phone reader of the running fast and its target uses the Fasting screen's rule. The
// shapes the two writers send (FastingScreen.tsx:197 "{h}:{24-h}", WidgetsScreen.tsx:51 "16:8") and the legacy
// fields (:86, :92) are read the same by the tile and by the Fasting screen itself, two hours into the fast.
it.each<[string, number, Partial<Row>]>([
  ['"16:8" (Fasting screen and Widgets)', 16, { protocol: '16:8' }],
  ['"12:12"', 12, { protocol: '12:12' }],
  ['"18:6"', 18, { protocol: '18:6' }],
  ['"20:4"', 20, { protocol: '20:4' }],
  ['"24:0" (24h)', 24, { protocol: '24:0' }],
  ['"16" (no eating hours)', 16, { protocol: '16' }],
  ['no protocol', 16, { protocol: null }],
  ['legacy target_hours', 18, { protocol: null, target_hours: 18 }],
  ['legacy camelCase startTime and targetHours', 20, { protocol: undefined, start_time: undefined, startTime: iso(NOW - 2 * H), targetHours: 20 }],
])('C1 class-first: %s reads "of %i h" on the tile and on the Fasting screen', async (_name, hours, shape) => {
  mockFasting.getHistory.mockReturnValue(answer([running(2 * H, shape)]));
  const v = await renderTiles();
  expect(spoken(v)).toBe(`Fasting, 2 h of ${hours} h, ${hours - 2} h left`);
  await v.unmount();
  const s = await render(<FastingScreen />);
  await settle();
  expect(within(s.getByTestId('fasting-timer')).getByText(`of ${hours} h`)).toBeTruthy();
});
