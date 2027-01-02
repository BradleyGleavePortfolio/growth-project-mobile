/**
 * FASTING-TILE-M (#ALM-E94): the rings Home's Fasting tile, 5th in the grid as drawn (RINGS-TODAY-M), in every state.
 * HomeTiles renders with HomeTiles.offline.oww.test.tsx's mocks; GET /fasting/history answers
 * per case; the clock is fixed (18:00 local, the W4 row) and timers are fake.
 *   F1-F8 = W1-W8; F9 a fast across midnight; F10 the same across a zone change; F11 the minute clock (W2);
 *   O1 the order; N1 the tap; R1 pull and open refetch; X1 no write; U1 the seven other tiles as at base;
 *   C1 class-first: every row shape reads the target as the Fasting screen does (FastingScreen.tsx:92, :107).
 * FIX-1079-1 (#203-E152, OPERATOR RULING OR-1211-1): S1-S5 the Start fast button (W1 only), B1-B2 the green tile border.
 * FIX-1079-2 (#ALM-D98 op 2, #ALM-E107): the button also in W5 (a fast ended, no eating window open): S5 now W1 and W5
 * only, S6-S11.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, userEvent, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HomeTiles from '../HomeTiles';
import FastingScreen from '../../../../screens/client/FastingScreen';
import { layout, lightTokens, radius } from '../../../../theme/tokens';
import { HapticService } from '../../../../ui/haptics/haptics.service';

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
const mockWeighIns = jest.fn(async () => ({ data: { logs: [{ id: 'g-0', date: '2026-10-01T00:00:00.000Z', weight_lbs: 180 }] } }));
jest.mock('../../../../api/wearablesSamplesApi', () => ({ wearablesSamplesApi: { getSamples: async () => ({ series: [] }) } })); // no device
jest.mock('../../../../hooks/useApi', () => ({
  useHabits: () => ({ data: [], refetch: jest.fn() }),
  useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
}));
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => ({ data: undefined, isSuccess: false, refetch: jest.fn() }) }));
// Each open of Home (focus, foreground) calls the callback HomeTiles hands to useRefreshOnOpen.
const mockOpen: { refresh?: (why: string) => void } = {};
jest.mock('../../../../hooks/useRefreshOnOpen', () => ({ useRefreshOnOpen: (refresh: (why: string) => void) => { mockOpen.refresh = refresh; } }));
let mockWaits = false;
jest.mock('../../../../hooks/usePhysicianOk', () => ({ usePhysicianOk: () => ({ known: true, waits: mockWaits, haveIt: jest.fn(), ask: jest.fn() }) }));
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
  { ...jest.requireActual('../../../../services/api'), __esModule: true, weightApi: { getHistory: () => mockWeighIns() } },
  'fastingApi',
  { enumerable: true, get: () => (mockNoFastingApi ? undefined : mockFasting) },
));
jest.mock('../../../../components/FadeInView', () => {
  const R = require('react');
  const { View } = require('react-native');
  return ({ children }: { children: React.ReactNode }) => R.createElement(View, null, children);
});

const netinfo = jest.requireMock('@react-native-community/netinfo') as { __setState: (s: object) => void; __reset: () => void };
const day = { ready: true, carbs: 0, simple: false, waterOz: 16 };
const sleep = { value: '7.3 h', small: 'asleep', sub: '', progress: null, source: 'checkin' as const };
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
let client: QueryClient;
const tiles = (refreshing = false) => <QueryClientProvider client={client}><HomeTiles day={day} sleep={sleep} checkIn={null} refreshing={refreshing} noSource={false} /></QueryClientProvider>;
async function renderTiles(refreshing = false) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const v = await render(tiles(refreshing));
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
  mockWaits = false;
  mockOpen.refresh = undefined;
  jest.useFakeTimers({
    now: NOW,
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'hrtime', 'performance',
      'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'],
  });
});
afterEach(() => jest.useRealTimers());

it('F1 W1: no fast ever reads "Fasting" alone, with no sub and no bar; "Start fast" is the button\'s, not the tile\'s', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  expect(spoken(v)).toBe('Fasting');
  expect(barWidth(v)).toBeNull();
  // FIX-1079-1: the words moved from the tile's value to its Start fast button (S1), which sits beside the tile's own button.
  expect(within(v.getByTestId('home-tile-fasting')).queryByText('Start fast')).toBeNull();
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
  expect(v.getByTestId('home-tile-carbs')).toBeTruthy();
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

it('O1: eight tiles in the drawn order, Sleep beside Weight, Fasting beside Habits, Steps beside Check-in', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  const tile = /^home-tile-[a-z]+$/;
  expect(v.getAllByTestId(tile).map((t) => t.props.testID)).toEqual([
    'home-tile-carbs', 'home-tile-water', 'home-tile-sleep', 'home-tile-weight', 'home-tile-fasting', 'home-tile-habits', 'home-tile-steps', 'home-tile-checkin',
  ]);
  const rows = v.getByTestId('home-tiles').children.filter((c): c is Exclude<typeof c, string> => typeof c !== 'string');
  expect(rows.map((row) => within(row).queryAllByTestId(tile).map((t) => t.props.testID))).toEqual([
    ['home-tile-carbs', 'home-tile-water'], ['home-tile-sleep', 'home-tile-weight'], ['home-tile-fasting', 'home-tile-habits'], ['home-tile-steps', 'home-tile-checkin'],
  ]);
});

it.each<[string, Row[]]>([
  ['W1', []],
  ['W2', [older, running(14 * H + 50 * MIN)]],
])('N1 (%s): a tap opens the Fasting screen in the Home stack', async (_name, rows) => {
  mockFasting.getHistory.mockReturnValue(answer(rows));
  const v = await renderTiles();
  await fireEvent.press(v.getByTestId('home-tile-fasting'));
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith('Fast');
});

it('R1: each open of Home and each pull reads the fasts again', async () => {
  mockFasting.getHistory.mockReturnValueOnce(answer([]));
  const v = await renderTiles();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(1);
  expect(spoken(v)).toBe('Fasting');
  // A fast started on the Fasting screen shows on the next open of Home.
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  await act(async () => mockOpen.refresh?.('focus'));
  await settle();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(2);
  expect(spoken(v)).toBe('Fasting, 14 h 50 m of 16 h, 1 h 10 m left');
  await v.rerender(tiles(true));
  await settle();
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(3);
  expect(mockWeighIns).toHaveBeenCalledTimes(3); // the same refetchAll as every other tile read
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

it('U1: the seven other tiles read as they do without a fast; with nothing in them yet they say what a tap does (FIRST-WEEK-M)', async () => {
  mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  await act(async () => { await jest.advanceTimersByTimeAsync(20); }); // the query library tells of an answer by a timer
  const label = (id: string) => v.getByTestId(`home-tile-${id}`).props.accessibilityLabel;
  expect(['carbs', 'water', 'sleep', 'weight', 'habits', 'steps', 'checkin'].map(label)).toEqual([
    'Carbs, 0 g, Fat 0 g', 'Water, 16 of 64 oz', 'Sleep, 7.3 h asleep', 'Weight, 180.0 lb', 'Habits, Start with one', 'Steps, —', 'Check-in, Check in',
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

// FIX-1079-1 (#203-E152, OR-1211-1 R1): with no fast (W1) the tile's accessory is a green "Start fast" button. It sits
// beside the tile's own button (HomeTile.tsx: the accessory is outside its Pressable), so it is found by role and name
// on the whole tree. It opens the Fasting screen, as the tile does; the fast is started there (no write from Home).
const startButtons = (v: View) => v.queryAllByRole('button', { name: 'Start a fast' });
async function pressStart(v: View) {
  // userEvent presses as a finger does: a button with no press handler of its own does nothing (fireEvent would hand
  // the press up to the tile's onPress).
  await userEvent.setup().press(v.getByRole('button', { name: 'Start a fast' }));
  await settle();
}

it('S1 W1: one "Start a fast" button, labelled "Start fast", a pill in green outline at least 44 pt tall, outside the tile\'s own button', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  expect(startButtons(v)).toHaveLength(1);
  const pill = v.getByRole('button', { name: 'Start a fast' });
  expect(pill.props.testID).toBe('home-tile-fasting-start');
  const label = within(pill).getByText('Start fast');
  const look = StyleSheet.flatten(pill.props.style);
  // FIRST-WEEK-M: in outline, so that a fast does not call louder than the day's workout.
  expect([look.backgroundColor, look.borderColor, look.minHeight >= layout.touchMin, StyleSheet.flatten(label.props.style).color])
    .toEqual([lightTokens.bgSurface, lightTokens.accent, true, lightTokens.accentText]);
  expect(within(v.getByTestId('home-tile-fasting')).queryByRole('button', { name: 'Start a fast' })).toBeNull();
});

it('S2 W1: a press opens the Fasting screen in the Home stack, once', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  await pressStart(v);
  expect(mockNavigate.mock.calls).toEqual([['Fast']]);
});

it('S3 W1: a press gives one selection haptic, and no other', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  await pressStart(v);
  expect([jest.mocked(HapticService.selection).mock.calls.length, jest.mocked(HapticService.success).mock.calls.length,
    jest.mocked(HapticService.error).mock.calls.length]).toEqual([1, 0, 0]);
});

it('S4 W1: a press writes no fast and reads nothing more (the fast is started on the Fasting screen)', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  await pressStart(v);
  await act(async () => { jest.advanceTimersByTime(5 * MIN); });
  expect([mockFasting.start, mockFasting.end, mockFasting.deleteFast].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
  expect(mockFasting.getHistory).toHaveBeenCalledTimes(1);
});

const twoEnded = (end: number, protocol: string | null) => answer([older, ended('w', end - (16 * H + 5 * MIN), end, protocol)]);
it.each<[string, () => void]>([
  ['W2 fasting', () => mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]))],
  ['W3 target reached', () => mockFasting.getHistory.mockReturnValue(answer([older, running(16 * H + 20 * MIN)]))],
  ['W4 last fast, window open', () => mockFasting.getHistory.mockReturnValue(twoEnded(new Date(2026, 11, 10, 15, 40).getTime(), '16:8'))],
  ['W6 the read pending', () => mockFasting.getHistory.mockReturnValue(new Promise(() => undefined))],
  ['W7 the read failed', () => mockFasting.getHistory.mockRejectedValue(new Error('Request failed with status code 500'))],
  ['W7 offline, never read', () => {
    netinfo.__setState({ isConnected: false, isInternetReachable: false });
    mockFasting.getHistory.mockRejectedValue(new Error('Cannot reach server. Please check your connection and try again.'));
  }],
  ['W7 no fastingApi', () => { mockNoFastingApi = true; }],
])('S5 %s: no Start fast button (W1 and W5 only)', async (_name, arrange) => {
  arrange();
  const v = await renderTiles();
  expect([startButtons(v).length, v.queryByTestId('home-tile-fasting-start')]).toEqual([0, null]);
});

it('S5 W8: a failed refresh after a read keeps the running fast and shows no Start fast button', async () => {
  mockFasting.getHistory.mockReturnValueOnce(answer([older, running(14 * H + 50 * MIN)]));
  const v = await renderTiles();
  mockFasting.getHistory.mockRejectedValueOnce(new Error('Request failed with status code 503'));
  await act(async () => mockOpen.refresh?.('focus'));
  await settle();
  expect(spoken(v)).toBe('Fasting, 14 h 50 m of 16 h, 1 h 10 m left');
  expect([startButtons(v).length, v.queryByTestId('home-tile-fasting-start')]).toEqual([0, null]);
});

// FIX-1079-2 (#ALM-D98 op 2, #ALM-E107): the same Start fast button once a fast has ended and no eating window is open
// (W5: its "16:8" window closed, or a protocol with no eating hours). While the window is open (W4) there is none; the
// tile's own minute-or-hour clock redraws W4 as W5 when the window closes, with no new read.
const W4_END = new Date(2026, 11, 10, 15, 40).getTime();
const w5 = (end: number, protocol: string | null) => answer([older, ended('w5', end - (15 * H + 30 * MIN), end, protocol)]);
const pillFacts = (v: View) => startButtons(v).map((p) => [p.props.testID, within(p).queryAllByText('Start fast').length]);

it('S6 W5: a "16:8" fast that ended 9 h ago shows one Start fast button; the tile keeps its value, look and words', async () => {
  mockFasting.getHistory.mockReturnValue(w5(NOW - 9 * H, '16:8'));
  const v = await renderTiles();
  const look = StyleSheet.flatten(within(v.getByTestId('home-tile-fasting')).getByText('15 h 30 m').props.style);
  expect([pillFacts(v), spoken(v), look.fontSize, look.color])
    .toEqual([[['home-tile-fasting-start', 1]], 'Fasting, 15 h 30 m, Last fast.', 26, lightTokens.textPrimary]);
});

it.each<[string, string | null]>([
  ['no protocol', null],
  ['protocol "16" (no eating hours)', '16'],
])('S7 W5 with no window (%s), ended 1 h ago: one Start fast button', async (_name, protocol) => {
  mockFasting.getHistory.mockReturnValue(w5(NOW - H, protocol));
  const v = await renderTiles();
  expect([pillFacts(v), spoken(v)]).toEqual([[['home-tile-fasting-start', 1]], 'Fasting, 15 h 30 m, Last fast.']);
});

it('S8 W4: while the "16:8" window is open the tile says when it closes and shows no Start fast button', async () => {
  mockFasting.getHistory.mockReturnValue(twoEnded(W4_END, '16:8'));
  const v = await renderTiles();
  expect([startButtons(v).length, spoken(v)]).toEqual([0, 'Fasting, 16 h 5 m, Last fast. Window closes 11:40 pm.']);
});

it('S9 W4 to W5: the button shows when the window closes at 23:40, not a minute before, with no new read', async () => {
  mockFasting.getHistory.mockReturnValue(twoEnded(W4_END, '16:8'));
  const v = await renderTiles();
  // The tile's timer re-arms on each draw (at most an hour ahead), so the clock moves an hour per act.
  for (const step of [H, H, H, H, H, 39 * MIN]) await act(async () => { jest.advanceTimersByTime(step); });
  expect([startButtons(v).length, spoken(v).includes('Window closes 11:40 pm.')]).toEqual([0, true]);
  await act(async () => { jest.advanceTimersByTime(MIN); });
  expect([startButtons(v).length, spoken(v), mockFasting.getHistory.mock.calls.length])
    .toEqual([1, 'Fasting, 16 h 5 m, Last fast.', 1]);
});

it('S10 W5: a press opens the Fasting screen once, with one selection haptic, no write and no new read', async () => {
  mockFasting.getHistory.mockReturnValue(w5(NOW - 9 * H, '16:8'));
  const v = await renderTiles();
  expect(startButtons(v)).toHaveLength(1);
  await pressStart(v);
  await act(async () => { jest.advanceTimersByTime(5 * MIN); });
  expect([jest.mocked(HapticService.selection).mock.calls.length, jest.mocked(HapticService.success).mock.calls.length,
    jest.mocked(HapticService.error).mock.calls.length]).toEqual([1, 0, 0]);
  expect(mockNavigate.mock.calls).toEqual([['Fast']]);
  expect([mockFasting.start, mockFasting.end, mockFasting.deleteFast, mockFasting.getHistory].map((f) => f.mock.calls.length))
    .toEqual([0, 0, 0, 1]);
});

// The running fast wins over a "16:8" fast that ended before it began (its window closed an hour before this fast started).
const startedAgo = (elapsed: number) => NOW - elapsed;
const before = (elapsed: number) => ended('prev', startedAgo(elapsed) - 9 * H - 16 * H, startedAgo(elapsed) - 9 * H, '16:8');
it.each<[string, number, string]>([
  ['W2 fasting', 14 * H + 50 * MIN, 'Fasting, 14 h 50 m of 16 h, 1 h 10 m left'],
  ['W3 target reached', 16 * H + 20 * MIN, 'Fasting, 16 h 20 m of 16 h, Target reached'],
])('S11 %s after an ended "16:8" fast whose window closed: no Start fast button', async (_name, elapsed, words) => {
  mockFasting.getHistory.mockReturnValue(answer([before(elapsed), running(elapsed)]));
  const v = await renderTiles();
  expect([startButtons(v).length, spoken(v)]).toEqual([0, words]);
});

// FAST-OK (#CABO-E86): who waits for the physician's OK is offered no start; a running fast and an open window read as ever.
const LINE = 'Start once your physician gives you the OK.';
it.each<[string, () => unknown, string]>([
  ['W1', () => answer([]), `Fasting, ${LINE}`],
  ['W5', () => w5(NOW - 9 * H, '16:8'), `Fasting, 15 h 30 m, Last fast. ${LINE}`],
  ['W4', () => twoEnded(W4_END, '16:8'), 'Fasting, 16 h 5 m, Last fast. Window closes 11:40 pm.'],
  ['W2', () => answer([running(14 * H + 50 * MIN)]), 'Fasting, 14 h 50 m of 16 h, 1 h 10 m left'],
])('P1 %s while the OK is missing: no Start fast button, and the line where the button was', async (_name, rows, words) => {
  mockWaits = true;
  mockFasting.getHistory.mockReturnValue(rows());
  const v = await renderTiles();
  expect([startButtons(v).length, spoken(v)]).toEqual([0, words]);
});

// FIX-1079-1 (#203-E152, OR-1211-1 R2): every Home tile's border is the theme's green (sc.accent) at 1 pt, on the tile's
// outer View (HomeTile.tsx), the first host View above each tile's button; radius and minimum height stay.
const TILES = ['carbs', 'water', 'sleep', 'weight', 'fasting', 'habits', 'steps', 'checkin'];
const outerView = (v: View, id: string) => {
  let node = v.getByTestId(`home-tile-${id}`).parent;
  while (node && node.type !== 'View') node = node.parent;
  return StyleSheet.flatten(node?.props.style) ?? {};
};
it.each<[string, () => void]>([
  ['W1', () => mockFasting.getHistory.mockReturnValue(answer([]))],
  ['W2', () => mockFasting.getHistory.mockReturnValue(answer([older, running(14 * H + 50 * MIN)]))],
])('B1 (%s): each of the eight tiles has a 1 pt border in the theme green, radius 16 and its minimum height', async (_name, arrange) => {
  arrange();
  const v = await renderTiles();
  const each = (id: string) => { const s = outerView(v, id); return [id, s.borderWidth, s.borderColor, s.borderRadius, s.minHeight]; };
  expect(TILES.map(each)).toEqual(TILES.map((id) => [id, 1, lightTokens.accent, radius.card, 118]));
});

it('B2: the Water tile\'s "+ 8 oz" chip keeps its neutral border and surface', async () => {
  mockFasting.getHistory.mockReturnValue(answer([]));
  const v = await renderTiles();
  const chip = StyleSheet.flatten(v.getByTestId('home-tile-water-add').props.style);
  expect([chip.borderColor, chip.backgroundColor, chip.borderWidth]).toEqual([lightTokens.border, lightTokens.bgSurface, 1]);
});
