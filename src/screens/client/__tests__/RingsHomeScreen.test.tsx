import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { colors, lightTokens } from '../../../theme/tokens';
import { heardOfRoman } from '../../../testSupport/whatRomanIs';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { ROMAN_DISCLOSURE, ROMAN_DISCLOSURE_LINES } from '../../../components/roman/romanVoice';
import { getTodayString } from '../../../utils/date';
import type { WearableSamplesResponse } from '../../../api/wearablesSamplesApi';

const mockNavigate = jest.fn();
let mockTabs: unknown;
const mockHistory = jest.fn();
const mockAssignments = jest.fn();
let mockRomanChat = true;
let mockSleepData: WearableSamplesResponse | undefined;
let mockCheckIn: unknown = null;
let mockFitness: unknown;
const mockInsights = jest.fn((): { data?: unknown } => ({ data: undefined }));
const WATER_NOT_SAVED = '8 oz of water was not saved. Check the connection, then add it again.';
let mockSleepRead: 'ok' | 'failed' | 'pending' = 'ok';
let mockCheckInRead: 'ok' | 'failed' | 'pending' = 'ok';
// What GET /v1/wearables/connections answered (useQuery's shape); only a listed 'connected' row is a source.
const mockConnectionReads = {
  connected: { isSuccess: true, data: [{ provider: 'APPLE_HEALTHKIT', status: 'connected' }] },
  none: { isSuccess: true, data: [] },
  'disconnected or expired': { isSuccess: true, data: [{ provider: 'OURA', status: 'disconnected' }, { provider: 'WHOOP', status: 'expired' }] },
  loading: { isSuccess: false },
  failed: { isSuccess: false, isError: true },
};
let mockConnections: keyof typeof mockConnectionReads = 'connected';
const mockUser: { id: string; coach_id: string; profile: Record<string, unknown> } = { id: 'u1', coach_id: 'c1', profile: {} };
let mockUserRead = true;
// One day for the whole suite: over midnight the app rightly turns to the new day, and what is worked out here is then yesterday.
// Only the date is played, and it goes on; every timer is real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
const mockDay = {
  foodLogs: [], dailyTotals: { calories: 1030, protein: 73, carbs: 100, fat: 38 }, waterOz: 48, selectedDate: getTodayString(),
  hasLoadedDay: true, loadDayData: jest.fn(), loadProfile: jest.fn(), isLoading: false, loadError: null as string | null,
  logWater: jest.fn(async () => undefined), addWaterAgain: jest.fn(async () => undefined), serverWater: null as object | null,
};
jest.mock('../../../config/featureFlags', () => {
  // A getter in the object literal would be read once by the spread helper; define it after.
  const flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientHomeRings: true, c3StyleB: false };
  Object.defineProperty(flags, 'romanChat', { get: () => mockRomanChat });
  return { featureFlags: flags };
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockUserRead ? mockUser : null) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 1850, protein: 150, carbs: 200, fat: 60 }) }));
let mockBell = 0;
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => mockBell }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
jest.mock('../../../hooks/useWearableSamples', () => ({
  // Both Health reads (Sleep and Steps) answer, wait or fail together.
  useWearableSamples: (args: { bucket: string }) => ({
    data: args.bucket === 'HEALTH_FITNESS' ? mockFitness : mockSleepData,
    isSuccess: mockSleepRead === 'ok', isError: mockSleepRead === 'failed', refetch: jest.fn(),
  }),
}));
jest.mock('../../../hooks/useHolisticInsights', () => ({ useHolisticInsights: () => mockInsights() }));
const mockRead = (data: unknown) => ({ data, isSuccess: true, refetch: jest.fn() });
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => ({ ...mockConnectionReads[mockConnections], refetch: jest.fn() }) }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() })); // RingsHomeNotices.test
jest.mock('../../../hooks/useApi', () => ({
  ...jest.requireActual('../../../hooks/useApi'),
  useTodayCheckIn: () => ({ data: mockCheckIn, isSuccess: mockCheckInRead === 'ok', isError: mockCheckInRead === 'failed', refetch: jest.fn() }),
  useHabits: () => mockRead([{ id: 'h1', name: 'Water' }, { id: 'h2', name: 'Steps' }, { id: 'h3', name: 'Stretch' }]),
  useHabitLogs: () => mockRead([{ habit_id: 'h1', completed: true }, { habit_id: 'h2', completed: true }]),
}));
const { addDays } = jest.requireActual<typeof import('../../../utils/date')>('../../../utils/date');
const mockLine = [[-28, 180.4], [-2, 168.4]].map(([days, weight]) => ({ id: `w${days}`, date: addDays(getTodayString(), days), weight }));
jest.mock('../progress/weightReads', () => ({ useOneWeightAtHome: () => ({ line: mockLine, whole: true, askTyped: jest.fn(), again: jest.fn() }) }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => ({ getState: () => mockTabs }) }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url.includes('unread') ? { total: 1 } : { name: 'Jordan Lee' } }) },
  workoutApi: { getAll: () => mockHistory() },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../offline', () => ({ listUnsentCompletions: async () => [], listSentAssignments: async () => [], workoutSyncEvents: { on: jest.fn(), off: jest.fn() } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => ({
  __esModule: true,
  default: ({ part }: { part: string }) => require('react').createElement(require('react-native').Text, null, `coachless-slot-${part}`),
}));
// Today's Home sections; the notices sit in the rings Home's slot (RingsHomeNotices.test).
jest.mock('../../../components/home/ProfileNudge', () => () => null);
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../../components/PendingInviteBanner', () => () => null);
jest.mock('../../../components/join/FinishJoining', () => () => null);
import HomeScreen from '../HomeScreen';
import { queryClient } from '../../../services/queryClient';
import { HapticService } from '../../../ui/haptics/haptics.service';

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ exercise_external_id: `lift-${i}`, order: i + 1, sets: 3, reps_or_duration_seconds: 8 }));
const today = getTodayString();
/** A workout of the client's own, as the server stores it. */
const OWN = { id: 'w1', date: today, exercises: [{ exercise_name: 'Squat', sets_completed: 3 }, { exercise_name: 'Lunge', sets_completed: 2 }] };

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear(); // the list of workouts Home keeps lives on between the cases
  mockUserRead = true; mockBell = 0;
  mockUser.coach_id = 'c1'; mockUser.profile = {};
  mockRomanChat = true; mockSleepData = undefined; mockCheckIn = null; mockFitness = undefined;
  mockSleepRead = 'ok'; mockCheckInRead = 'ok';
  mockConnections = 'connected';
  Object.assign(mockDay, { loadError: null, hasLoadedDay: true, serverWater: null }); mockTabs = undefined;
  mockInsights.mockReturnValue({ data: undefined });
  mockHistory.mockResolvedValue({ data: [] });
  mockAssignments.mockResolvedValue([
    { id: 'a1', scheduled_for: today, completed_at: 'done', workout_plan: { name: 'Lower A' }, exercises: rows(5) },
    { id: 'a2', scheduled_for: today, completed_at: null, workout_plan: { name: 'Full Body A' }, exercises: rows(3) },
  ]);
});

it('every store profile built from production switches the flag on (ALL-ON-M); unset, it still defaults off', () => {
  const eas = require('../../../../eas.json') as { build: Record<string, { extends?: string; env?: Record<string, string> }> };
  const store = (name?: string): boolean => name === 'production' || (!!name && store(eas.build[name].extends));
  const envOf = (name?: string): Record<string, string> => (name ? { ...envOf(eas.build[name].extends), ...(eas.build[name].env ?? {}) } : {});
  const seen = Object.keys(eas.build).map((name) => `${store(name) ? 'store' : 'other'}:${envOf(name).EXPO_PUBLIC_FF_CLIENT_HOME_RINGS}`);
  expect(seen.sort()).toEqual(['other:undefined', 'other:undefined', 'store:true', 'store:true', 'store:true', 'store:true']);
  // Pins EXPO_PUBLIC_FF_CLIENT_HOME_RINGS off: this test checks the shipped default.
  const saved = process.env.EXPO_PUBLIC_FF_CLIENT_HOME_RINGS;
  delete process.env.EXPO_PUBLIC_FF_CLIENT_HOME_RINGS;
  try {
    jest.isolateModules(() => expect(jest.requireActual('../../../config/featureFlags').featureFlags.clientHomeRings).toBe(false));
  } finally {
    if (saved !== undefined) process.env.EXPO_PUBLIC_FF_CLIENT_HOME_RINGS = saved;
  }
});

it('coached: three dials with their own numbers and one forest button', async () => {
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Start Full Body A')).toBeTruthy();
  expect(screen.getByText('Message Jordan')).toBeTruthy();
  expect(screen.getByLabelText('Calories, 820 kcal left, 1,030 of 1,850. Opens Food')).toBeTruthy();
  expect(screen.getByLabelText('Protein, 77 g left, 73 of 150 g. Opens Food')).toBeTruthy();
  expect(screen.getByLabelText('Movements, 5 of 8 done, 2 workouts. Opens Train')).toBeTruthy();
  expect(screen.queryByText('Opens with a coach')).toBeNull();
  // The ring is a fixed 92 pt: its number and unit stop at 115% text; the label under it keeps growing.
  expect(screen.getByText('820').props.maxFontSizeMultiplier).toBe(1.15);
  expect(screen.getByText('kcal left').props.maxFontSizeMultiplier).toBe(1.15);
  expect(screen.getByText('Calories').props.maxFontSizeMultiplier).toBeUndefined();
  await fireEvent.press(screen.getByLabelText('Start Full Body A'));
  expect(mockNavigate).toHaveBeenCalledWith('WorkoutAssignmentDetail', { assignmentId: 'a2' });
});

// Every tap lands on a real screen: navigate() from Home resolves in the Home stack, then the tab bar.
const NAV = readFileSync(join(__dirname, '../../../navigation/ClientNavigator.tsx'), 'utf8');
const screensIn = (nav: string): Record<string, string> => Object.fromEntries(
  [...NAV.slice(NAV.indexOf(`<${nav}.Navigator`), NAV.indexOf(`</${nav}.Navigator>`))
    .matchAll(new RegExp(`<${nav}\\.Screen\\s+name="(\\w+)"(?:\\s+component=\\{(\\w+)\\})?`, 'g'))].map((m) => [m[1], m[2] ?? '']));
const TAB_STACK: Record<string, string> = { Home: 'HomeStackNav', WorkoutTab: 'WorkoutStackNav', Log: 'FoodStackNav', MoreTab: 'MoreStackNav' };
function lands([name, params]: readonly unknown[]): boolean {
  const nested = (params as { screen?: string } | undefined)?.screen;
  if (typeof name !== 'string') return false;
  if (name in screensIn('HomeStackNav')) return true;
  return name in screensIn('Tab') && (!nested || nested in screensIn(TAB_STACK[name] ?? ''));
}
function sleepData(day: string): WearableSamplesResponse {
  const start_at = `${day}T00:00:00.000Z`;
  const end_at = `${day}T23:59:59.999Z`;
  return {
    version: 1, user_id: 'u1', bucket: 'SLEEP_RECOVERY', window: { from: start_at, to: end_at },
    freshness: { providers: [] },
    series: [
      { metric: 'READINESS_SCORE', unit: 'score', provider_used: 'OURA', sample_count: 1,
        samples: [{ start_at, end_at, value: 78, provider: 'OURA' }] },
      { metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1,
        samples: [{ start_at, end_at, value: 440, provider: 'OURA' }] },
    ],
  };
}
// A bucket that names no provider and no sample, as the backend answers when the source synced only the other bucket.
const NOTHING: WearableSamplesResponse = { ...sleepData('2020-01-01'), series: [] };
const STEPS_TODAY = {
  series: [{ metric: 'STEPS', provider_used: 'APPLE_HEALTHKIT', sample_count: 1, samples: [],
    buckets: [{ bucket_start: `${getTodayString()}T00:00:00.000Z`, agg: 6412 }] }],
  freshness: { providers: [{ provider: 'APPLE_HEALTHKIT' }] },
};
const HEALTH = ['Health', { bucket: 'recovery' }] as const;
const FITNESS = ['Health', { bucket: 'fitness' }] as const;
const CONNECTIONS = ['WatchGuide'] as const; // WATCH-GUIDE-M: "Connect" asks for the watch first

// #RINGS-CONNECT: "Connect" and Connections only when the client's connections list none connected;
// a connected client with nothing for a dial or tile keeps "—" and opens Health (Recovery, or fitness for Steps).
// [state, connections, what Health returned, check-in hours, check-in read, the dial's or tile's spoken label, where the tap lands]
it.each([
  ['Calories', 'connected', 'nothing', null, 'ok', 'Calories, 820 kcal left, 1,030 of 1,850. Opens Food', ['Log', { screen: 'FoodDay', pop: true }]],
  ['Protein', 'connected', 'nothing', null, 'ok', 'Protein, 77 g left, 73 of 150 g. Opens Food', ['Log', { screen: 'FoodDay', pop: true }]],
  ['Movements', 'none', 'nothing', null, 'ok', 'Movements, 5 of 8 done, 2 workouts. Opens Train', ['WorkoutTab', { screen: 'WorkoutMain', pop: true }]],
  ['Sleep, connected, last night', 'connected', 'last night', null, 'ok', 'Sleep, 78% recovered, 7 h 20 m asleep', HEALTH],
  ['Sleep, connected, only an older night', 'connected', 'older night', null, 'ok', 'Sleep, —', HEALTH],
  ['Sleep, connected, no sleep in Health (steps only)', 'connected', 'steps today', null, 'ok', 'Sleep, —', HEALTH],
  ['Sleep, connected and the check-in', 'connected', 'nothing', 7.5, 'ok', 'Sleep, 7.5 h asleep', HEALTH],
  ['Sleep, connected, Health loading', 'connected', 'loading', null, 'ok', 'Sleep, —', HEALTH],
  ['Sleep, connected, Health failed', 'connected', 'failed', null, 'ok', 'Sleep, —', HEALTH],
  ['Sleep, connected, Health failed and the check-in', 'connected', 'failed', 6.5, 'ok', 'Sleep, 6.5 h asleep', HEALTH],
  // LEFT-CLIENT: with neither of the two one tile asks for both; with a number for one of them the other asks alone.
  ['Sleep and steps, no connection', 'none', 'nothing', null, 'ok', 'Sleep and steps, Connect', CONNECTIONS],
  ['Sleep and steps, only a disconnected or expired connection', 'disconnected or expired', 'nothing', null, 'ok', 'Sleep and steps, Connect', CONNECTIONS],
  ['Sleep, no connection, steps today still in Health', 'none', 'steps today', null, 'ok', 'Sleep, Connect', CONNECTIONS],
  ['Sleep, no connection, last night still in Health', 'none', 'last night', null, 'ok', 'Sleep, 78% recovered, 7 h 20 m asleep', HEALTH],
  ['Sleep, no connection and the check-in', 'none', 'nothing', 7.5, 'ok', 'Sleep, 7.5 h asleep', CONNECTIONS],
  ['Sleep, no connection, check-in loading', 'none', 'nothing', null, 'pending', 'Sleep, —', CONNECTIONS],
  ['Sleep, no connection, check-in failed', 'none', 'nothing', null, 'failed', 'Sleep, —', CONNECTIONS],
  ['Sleep, connections loading', 'loading', 'nothing', null, 'ok', 'Sleep, —', HEALTH],
  ['Sleep, connections failed', 'failed', 'nothing', null, 'ok', 'Sleep, —', HEALTH],
  ['Carbs', 'connected', 'nothing', null, 'ok', 'Carbs, 100 g of 200, Fat 38 g of 60', ['Log', { screen: 'FoodDay', pop: true }]],
  ['Water', 'connected', 'nothing', null, 'ok', 'Water, 48 of 100 oz', ['Log', { screen: 'FoodDay', pop: true }]],
  ['Weight', 'connected', 'nothing', null, 'ok', 'Weight, 168.4 lb, Trend down 1.2 lb in 30 days', ['Progress']],
  ['Habits', 'connected', 'nothing', null, 'ok', 'Habits, 2 of 3, Water and Steps done. Stretch open.', ['Habits']],
  ['Steps, connected, steps today', 'connected', 'steps today', null, 'ok', 'Steps, 6,412, Of 5,000, Apple Health', FITNESS],
  ['Steps, connected, no steps in Health (sleep only)', 'connected', 'last night', null, 'ok', 'Steps, —', FITNESS],
  ['Steps, connected, Health loading', 'connected', 'loading', null, 'ok', 'Steps, —', FITNESS],
  ['Steps, connected, Health failed', 'connected', 'failed', null, 'ok', 'Steps, —', FITNESS],
  ['Steps, no connection, the check-in has the sleep', 'none', 'nothing', 7.5, 'ok', 'Steps, Connect', CONNECTIONS],
  ['Steps, no connection, steps today still in Health', 'none', 'steps today', null, 'ok', 'Steps, 6,412, Of 5,000, Apple Health', FITNESS],
  ['Steps, no connection, Health loading', 'none', 'loading', null, 'ok', 'Steps, —', CONNECTIONS],
  ['Steps, no connection, Health failed', 'none', 'failed', null, 'ok', 'Steps, —', CONNECTIONS],
  ['Steps, connections loading', 'loading', 'nothing', null, 'ok', 'Steps, —', FITNESS],
  ['Steps, connections failed', 'failed', 'nothing', null, 'ok', 'Steps, —', FITNESS],
  ['Check-in', 'connected', 'nothing', null, 'ok', 'Check-in, Check in', ['Habits', { initialTab: 'checkin' }]],
] as const)('%s: the tap lands on a real screen, with a light haptic', async (_, connections, health, hours, checkInRead, label, to) => {
  mockConnections = connections;
  mockSleepRead = health === 'loading' ? 'pending' : health === 'failed' ? 'failed' : 'ok';
  mockSleepData = mockSleepRead !== 'ok' ? undefined
    : health === 'last night' ? sleepData(getTodayString()) : health === 'older night' ? sleepData('2020-01-01') : NOTHING;
  mockFitness = health === 'steps today' ? STEPS_TODAY : mockSleepRead === 'ok' ? NOTHING : undefined;
  mockCheckInRead = checkInRead; mockCheckIn = hours ? { sleep_hours: hours } : null;
  await render(<HomeScreen />);
  await screen.findByLabelText('Start Full Body A');
  await fireEvent.press(await screen.findByLabelText(label));
  expect(mockNavigate).toHaveBeenLastCalledWith(...to);
  expect(lands(to)).toBe(true);
  expect(HapticService.selection).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/coming soon/i)).toBeNull();
});

// WATCH-GUIDE-M: someone the guide connected is led on by the Sleep tile; nobody else's tile changes (the cases above).
it.each([
  ['no night yet', [], 0, 'Sleep, —', ['WatchGuide', { page: 'result', watch: 'galaxy' }]],
  ['the first night', [0], 1, 'Sleep, 7.2 h asleep, Your first night', ['WatchGuide', { page: 'result', watch: 'galaxy' }]],
  ['the second night', [0, 1], 1, 'Sleep, 7.2 h asleep', HEALTH],
  ['last night alone is missing', [1, 2], 9, 'Sleep, —', HEALTH],
  ['three nights are missing', [3, 4], 9, 'Sleep, —', ['WatchQuiet']],
] as const)('the Sleep tile after the guide, %s', async (_, nights, connectedAgo, label, to) => {
  const dayAgo = (n: number) => new Date(Date.parse(`${getTodayString()}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  await AsyncStorage.setItem('wearables_on_device:guide:u1', JSON.stringify({ watch: 'galaxy', at: 'connected', on: dayAgo(connectedAgo) }));
  mockConnections = 'connected';
  mockSleepRead = 'ok';
  mockSleepData = { series: [{ metric: 'SLEEP_TOTAL_MIN', provider_used: 'HEALTH_CONNECT', sample_count: nights.length,
    samples: nights.map((n) => ({ start_at: `${dayAgo(n)}T00:00:00.000Z`, end_at: `${dayAgo(n)}T23:59:59.999Z`, value: 432 })) }], freshness: { providers: [] } } as never;
  mockFitness = NOTHING;
  await render(<HomeScreen />);
  await fireEvent.press(await screen.findByLabelText(label));
  await AsyncStorage.removeItem('wearables_on_device:guide:u1');
  expect(mockNavigate).toHaveBeenLastCalledWith(...to);
  expect(lands(to)).toBe(true);
});

// BACK-TO-ORIGIN-M-2: the dial leads to Train's first page; work in hand there is not closed for it.
it.each([
  ['the live workout', ['WorkoutMain', 'ActiveWorkout'], ['WorkoutTab']],
  ['an exercise over the live workout', ['WorkoutMain', 'ActiveWorkout', 'ExerciseDetail'], ['WorkoutTab']],
  ['the chat', ['WorkoutMain', 'Messages'], ['WorkoutTab', { screen: 'WorkoutMain', pop: true }]],
])('Movements, with %s open in Train', async (_, open, to) => {
  mockTabs = { index: 0, routes: [{ name: 'Home' }, { name: 'WorkoutTab', state: { index: open.length - 1, routes: open.map((name) => ({ name })) } }] };
  await render(<HomeScreen />);
  await fireEvent.press(await screen.findByLabelText('Movements, 5 of 8 done, 2 workouts. Opens Train'));
  expect(mockNavigate.mock.calls).toEqual([to]);
});

it('opened from Home, Back lands on Home: the Home stack holds the same Health page and inner routes as You', () => {
  const home = screensIn('HomeStackNav');
  const you = screensIn('MoreStackNav');
  for (const name of ['Health', 'WearableMetricDetail', 'Connections']) expect([name, home[name]]).toEqual([name, you[name]]);
  expect(home.Health).toBe('WearablesShell');
});

it('with nothing connected "Connect" stands on Home once, in the place of Sleep, and Steps has no tile of its own', async () => {
  mockConnections = 'none';
  mockSleepData = NOTHING; mockFitness = NOTHING;
  await render(<HomeScreen />);
  await screen.findByLabelText('Sleep and steps, Connect');
  expect(screen.getAllByText('Connect')).toHaveLength(1);
  expect(screen.getAllByTestId(/^home-tile-[a-z]+$/).map((t) => t.props.testID)).toEqual([
    'home-tile-carbs', 'home-tile-water', 'home-tile-connect', 'home-tile-weight', 'home-tile-fasting', 'home-tile-habits', 'home-tile-checkin',
  ]);
});

it('Sleep with only an older night shows the existing dash, no number, never Connect', async () => {
  mockSleepData = sleepData('2020-01-01');
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Sleep, —')).toBeTruthy();
  expect(screen.queryByText('78%')).toBeNull();
  expect(screen.queryByText('7 h 20 m asleep')).toBeNull();
  expect(screen.queryByText('Connect')).toBeNull();
});

it('a number in a ring keeps the text limit (115%, so 130% never runs into the ring); Sleep reads whole in its tile', async () => {
  mockSleepData = sleepData(getTodayString());
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Sleep, 78% recovered, 7 h 20 m asleep')).toBeTruthy();
  expect(screen.getByTestId('home-dial-protein')).toHaveStyle({ minHeight: 44, width: '33%' });
  for (const words of ['77 g', 'left']) expect(screen.getByText(words).props.maxFontSizeMultiplier).toBe(1.15);
  expect(screen.getByText('77 g')).toHaveStyle({ fontVariant: ['lining-nums', 'tabular-nums'] });
});

it.each([
  ['history', () => mockHistory.mockRejectedValue(new Error('offline'))],
  ['assignments', () => mockAssignments.mockRejectedValue(new Error('offline'))],
] as const)('Movements shows "—", not a count, when the %s read failed', async (_, fail) => {
  mockAssignments.mockResolvedValue([]);
  mockHistory.mockResolvedValue({ data: [OWN] });
  fail();
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Movements, not loaded. Opens Train')).toBeTruthy();
});

it('coachless: Roman locked in the header opens his lock screen, not a chat; Join a coach once, under the tiles', async () => {
  mockUser.coach_id = '';
  mockAssignments.mockResolvedValue([]);
  mockHistory.mockResolvedValue({ data: [OWN] });
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Log lunch')).toBeTruthy(); // noon, and no workout is left (HOME-NEXT-STEP)
  expect(screen.getByLabelText('Roman. Opens with a coach')).toBeTruthy();
  expect(screen.getByText('coachless-slot-join')).toBeTruthy();
  expect(screen.getByLabelText('Movements, 2 done. Opens Train')).toBeTruthy();
  expect(screen.queryByText('Ask Roman')).toBeNull();
  expect(screen.queryByLabelText('Chat with Roman')).toBeNull();
  expect(screen.queryByText(/^Message /)).toBeNull();
  expect(screen.getAllByTestId('roman-locked-avatar')).toHaveLength(1); // in the header alone
  // RomanChatScreen renders the lock (JoinCoachState) for a client with no coach before any session opens.
  await fireEvent.press(screen.getByLabelText('Roman. Opens with a coach'));
  expect(mockNavigate).toHaveBeenCalledWith('RomanChat');
});

it('coachless with Roman chat off: no Roman at all, the same as a coached client, and no dead tap', async () => {
  mockUser.coach_id = ''; mockRomanChat = false;
  mockAssignments.mockResolvedValue([]);
  mockHistory.mockResolvedValue({ data: [OWN] });
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Log lunch')).toBeTruthy(); // noon, and no workout is left (HOME-NEXT-STEP)
  expect(screen.queryByLabelText('Roman. Opens with a coach')).toBeNull();
  expect(screen.queryByText('Opens with a coach')).toBeNull();
  expect(screen.queryByTestId('home-roman-locked')).toBeNull();
  expect(screen.getByTestId('home-leading-empty')).toBeTruthy();
});

it('a failed day read shows the quiet error with Try again and dashes, not zero totals', async () => {
  Object.assign(mockDay, { hasLoadedDay: false, loadError: 'Today could not load. Try again.' });
  await render(<HomeScreen />);
  expect(await screen.findByText('Today could not load. Try again.')).toBeTruthy();
  expect(screen.getByLabelText('Calories, not loaded. Opens Food')).toBeTruthy();
  // Water is unknown, so its chip is off and looks off: no dead tap.
  const chip = screen.getByLabelText('Add 8 ounces of water');
  expect(chip.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
  expect(StyleSheet.flatten(chip.props.style).opacity).toBe(0.4);
  await fireEvent.press(screen.getByTestId('home-day-data-error-retry'));
  expect(mockDay.loadDayData).toHaveBeenCalledTimes(2); // on mount, then Try again
  expect(mockDay.loadDayData).toHaveBeenLastCalledWith('u1', getTodayString());
});

// LAST-MENDS-2 (the walk, CLIENT 8).
it('a glass that was not saved leaves the known numbers, and Try again adds that glass', async () => {
  Object.assign(mockDay, { loadError: WATER_NOT_SAVED, serverWater: {} });
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Water, 48 of 100 oz')).toBeTruthy();
  expect(screen.getByLabelText('Calories, 820 kcal left, 1,030 of 1,850. Opens Food')).toBeTruthy();
  mockDay.loadDayData.mockClear();
  await fireEvent.press(screen.getByTestId('home-day-data-error-retry'));
  expect(mockDay.addWaterAgain).toHaveBeenCalledWith('u1', true);
  expect(mockDay.loadDayData).not.toHaveBeenCalled();
});

it('water that was never read stays a dash under the food that was', async () => {
  mockDay.loadError = 'Water data could not refresh. Check your connection and try again.';
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Water, — of 100 oz')).toBeTruthy();
  expect(screen.getByLabelText('Calories, 820 kcal left, 1,030 of 1,850. Opens Food')).toBeTruthy();
});

it('tiles show the real numbers: carbs with fat, water to the Food log goal, weight, habits, check-in', async () => {
  mockCheckIn = { mood: 4, energy: 3, sleep_hours: 7.5 };
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Water, 48 of 100 oz')).toBeTruthy();
  expect(screen.getByLabelText('Carbs, 100 g of 200, Fat 38 g of 60')).toBeTruthy();
  expect(screen.getByLabelText('Weight, 168.4 lb, Trend down 1.2 lb in 30 days')).toBeTruthy();
  expect(screen.getByTestId('home-tile-weight-trend')).toBeTruthy();
  expect(screen.getByLabelText('Habits, 2 of 3, Water and Steps done. Stretch open.')).toBeTruthy();
  expect(screen.getByLabelText('Check-in, Good, Energy normal, slept 7.5\u00a0h')).toBeTruthy();
});

it('the water chip adds 8 oz with a success haptic, and an error haptic when it was not saved', async () => {
  await render(<HomeScreen />);
  await screen.findByLabelText('Water, 48 of 100 oz');
  expect(StyleSheet.flatten(screen.getByLabelText('Add 8 ounces of water').props.style).minHeight).toBe(44);
  await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
  expect(mockDay.logWater).toHaveBeenCalledWith('u1', '', 8);
  await waitFor(() => expect(HapticService.success).toHaveBeenCalledTimes(1));
  expect(mockNavigate).not.toHaveBeenCalled();
  mockDay.logWater.mockImplementationOnce(async () => { mockDay.loadError = WATER_NOT_SAVED; });
  await fireEvent.press(screen.getByLabelText('Add 8 ounces of water'));
  await waitFor(() => expect(HapticService.error).toHaveBeenCalledTimes(1));
});

// HIDDEN-OUT-M: the sentence set workouts against the finance product, and only the server could wake it.
it("coached: Roman's line is Ask Roman, whatever insight the server has, and there is no header avatar", async () => {
  mockInsights.mockReturnValue({ data: { status: 'ok', insights: [{ text: 'Your savings rate rose.' }] } });
  await render(<HomeScreen />);
  await fireEvent.press(await screen.findByText('Ask Roman'));
  expect(mockNavigate).toHaveBeenCalledWith('RomanChat');
  expect(screen.queryByText('Your savings rate rose.')).toBeNull();
  expect(mockInsights).not.toHaveBeenCalled();
  expect(screen.queryByTestId('home-roman-avatar')).toBeNull();
});

it("coached with Roman chat off: no Roman's line, whatever insight the server has", async () => {
  mockRomanChat = false;
  mockInsights.mockReturnValue({ data: { status: 'ok', insights: [{ text: 'Your savings rate rose.' }] } });
  await render(<HomeScreen />);
  await screen.findByLabelText('Start Full Body A');
  expect(screen.queryByTestId('home-roman-line')).toBeNull();
});

it("coachless: no line of Roman's on the page and no insights read", async () => {
  mockUser.coach_id = '';
  await render(<HomeScreen />);
  await screen.findByLabelText('Start Full Body A');
  expect(screen.queryByTestId('home-roman-line')).toBeNull();
  expect(screen.queryByText('Roman works with a coach')).toBeNull();
  expect(mockInsights).not.toHaveBeenCalled();
});

// HOME-C-M (#ALM-E182): the look only. Everything down to the dials stands on one forest masthead; the rest on the page.
describe('the forest top of Style C', () => {
  const sc = lightTokens;
  const green = sc.surface.forestBand; // the page's one green (RingsHomeScreen)
  const cream = sc.textOnAccent;
  const flat = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
  const rgb = (c: string): number[] => (c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number));
  const alphaOf = (c: string): number => (c.startsWith('#') ? (c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1) : Number((c.match(/[\d.]+/g) ?? [])[3] ?? 1));
  const lum = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  /** react-native-svg hands the native ring a packed colour. */
  const ringColor = (stroke: unknown): string => {
    if (typeof stroke === 'string') return stroke;
    const n = (stroke as { payload: number }).payload >>> 0;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${(n >>> 24) / 255})`;
  };
  // On either forest of the theme, so the owner's choice of green never costs a word.
  const onGreen = (c: string): number => Math.min(...[sc.surface.masthead, sc.surface.forestBand].map((g) => {
    const mixed = rgb(c).map((v, i) => v * alphaOf(c) + rgb(g)[i] * (1 - alphaOf(c)));
    return (lum(mixed) + 0.05) / (lum(rgb(g)) + 0.05);
  }));

  it('one masthead from the top of the phone holds the actions, the date and the dials; the page over its foot holds the rest', async () => {
    await render(<HomeScreen />);
    await screen.findByLabelText('Start Full Body A');
    const head = within(screen.getByTestId('home-masthead'));
    for (const id of ['home-message-coach', 'home-notification-bell', 'home-date', 'home-dials']) expect(head.getByTestId(id)).toBeTruthy();
    expect(flat(screen.getByTestId('home-masthead')).backgroundColor).toBe(green);
    expect(flat(screen.getByTestId('home-ground')).backgroundColor).toBe(green);
    const page = within(screen.getByTestId('home-page'));
    for (const id of ['home-roman-line', 'home-tiles', 'home-notice-slot']) {
      expect(page.getByTestId(id)).toBeTruthy();
      expect(head.queryByTestId(id)).toBeNull();
    }
    expect(page.getByLabelText('Start Full Body A')).toBeTruthy();
    expect(flat(screen.getByTestId('home-page').children[0] as never)).toMatchObject({ backgroundColor: sc.bgPrimary, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -24 });
  });

  it('before the signed-in person is read the same green top stands there, so no page flashes ahead of Home', async () => {
    mockUserRead = false;
    await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}><StatusBarBand /><HomeScreen /></SafeAreaInsetsContext.Provider>);
    const waiting = screen.getByTestId('home-waiting', { includeHiddenElements: true });
    expect(flat(waiting).backgroundColor).toBe(green);
    expect(flat(screen.getByTestId('home-waiting-masthead', { includeHiddenElements: true })).backgroundColor).toBe(green);
    expect(flat(screen.getByTestId('status-bar-band')).backgroundColor).toBe(green);
    expect(screen.queryAllByText(/./, { includeHiddenElements: true })).toHaveLength(0); // no words
  });

  it('gives the phone\'s top strip the same green while Home is open, and gives it back when Home closes', async () => {
    const view = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}><StatusBarBand /><HomeScreen /></SafeAreaInsetsContext.Provider>);
    await screen.findByTestId('home-masthead');
    expect(flat(screen.getByTestId('status-bar-band')).backgroundColor).toBe(green);
    await view.rerender(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}><StatusBarBand /></SafeAreaInsetsContext.Provider>);
    expect(flat(screen.getByTestId('status-bar-band')).backgroundColor).toBe(sc.bgPrimary);
  });

  it('pull to refresh: a cream spinner, green above the masthead and the page colour only behind the lower half', async () => {
    await render(<HomeScreen />);
    await screen.findByTestId('home-dials');
    expect(screen.getByTestId('home-scroll').props.refreshControl.props.tintColor).toBe(cream);
    expect(flat(screen.getByTestId('home-page-behind'))).toMatchObject({ position: 'absolute', bottom: 0, height: '50%', backgroundColor: sc.bgPrimary });
    expect(flat(screen.getByTestId('home-page-behind')).top).toBeUndefined();
  });

  it.each([
    ['with data', () => undefined],
    ['nothing connected', () => { mockConnections = 'none'; }],
    ['a failed read', () => { mockDay.loadError = 'Today could not load. Try again.'; mockSleepRead = 'failed'; }],
    ['over the target', () => { mockDay.dailyTotals = { ...mockDay.dailyTotals, calories: 2400 }; }],
  ])('dials, %s: every word is 4.5:1 and every ring 3:1 on the green', async (_state, arrange) => {
    const totals = mockDay.dailyTotals;
    arrange();
    try {
      await render(<HomeScreen />);
      await screen.findByLabelText('Start Full Body A');
      const words = within(screen.getByTestId('home-dials')).getAllByText(/./);
      expect(words.length).toBeGreaterThanOrEqual(6);
      for (const word of words) expect(onGreen(String(flat(word).color))).toBeGreaterThanOrEqual(4.5);
      for (const dial of ['calories', 'protein', 'movements']) {
        const track = screen.getByTestId(`home-dial-${dial}-track`).props.stroke;
        expect(onGreen(String(ringColor(track)))).toBeGreaterThanOrEqual(3);
      }
    } finally { mockDay.dailyTotals = totals; }
  });

  it('the filled part of a ring is 3:1 on the green and on its own empty track', async () => {
    await render(<HomeScreen />);
    await screen.findByLabelText('Start Full Body A');
    for (const dial of ['calories', 'protein', 'movements']) {
      const [fill, track] = ['fill', 'track'].map((part) => onGreen(ringColor(screen.getByTestId(`home-dial-${dial}-${part}`).props.stroke)));
      expect(fill).toBeGreaterThanOrEqual(3);
      expect(fill / track).toBeGreaterThanOrEqual(3);
    }
  });

  it('the line under a dial keeps its two lines and stops growing at 160%, so "of" never ends in dots at 320 pt', async () => {
    await render(<HomeScreen />);
    expect((await screen.findByText('1,030 of 1,850')).props).toMatchObject({ numberOfLines: 2, maxFontSizeMultiplier: 1.6 });
  });

  it('a failed read keeps its place above the date, in a light card so its ink words read', async () => {
    mockDay.loadError = 'Today could not load. Try again.';
    await render(<HomeScreen />);
    await screen.findByText('Today could not load. Try again.');
    expect(within(screen.getByTestId('home-masthead')).getByTestId('home-day-data-error')).toBeTruthy();
    expect(flat(screen.getByTestId('home-day-data-error-card')).backgroundColor).toBe(sc.bgSurface);
  });

  it('the Message row is cream, with its count in cream beside the name; the locked Roman row too', async () => {
    const view = await render(<HomeScreen />);
    expect(flat(await screen.findByText('Message Jordan')).color).toBe(cream);
    expect(flat(await screen.findByLabelText('1 unread notifications')).backgroundColor).toBe(cream);
    // The count's round is a fixed 18 pt: its digits stop before the largest text sizes would cut them.
    expect(within(screen.getByLabelText('1 unread notifications')).getByText('1').props.maxFontSizeMultiplier).toBe(1.2);
    await view.unmount();
    mockUser.coach_id = '';
    await render(<HomeScreen />);
    expect(flat(await screen.findByText('Roman')).color).toBe(cream);
    expect(flat(screen.getByText('Opens with a coach')).color).toBe(sc.textOnMastheadMuted);
  });

  it('the bell shows its count, ink on cream', async () => {
    mockBell = 48;
    await render(<HomeScreen />);
    const count = within(await screen.findByTestId('home-notification-bell')).getByLabelText('48 unread notifications');
    expect(flat(count).backgroundColor).toBe(cream);
    expect(flat(within(count).getByText('48')).color).toBe(sc.textPrimary);
  });

  it('the lock on the locked Roman row is green on cream, never ink on the green', async () => {
    mockUser.coach_id = '';
    await render(<HomeScreen />);
    const face = within(await screen.findByTestId('home-roman-locked-header')).getByTestId('roman-locked-avatar');
    const lock = face.children[1] as never as { props: { style?: unknown }; children: { props: { style?: unknown } }[] };
    expect(flat(lock)).toMatchObject({ backgroundColor: cream, borderColor: green });
    expect(flat(lock.children[0]).color).toBe(green);
  });

  it('Ask Roman starts at the edge of its column, with a 44 pt touch area', async () => {
    await render(<HomeScreen />);
    const link = flat(await screen.findByTestId('home-ask-roman'));
    expect(Number(link.marginLeft) + Number(link.paddingHorizontal)).toBe(0);
    expect(link.minHeight).toBe(44);
  });

  it('what Roman is stands right under Ask Roman, and is heard with it, before the tap, once (ROMAN-NOTICE-M)', async () => {
    const page = await render(<HomeScreen />);
    const told = within(await screen.findByTestId('home-roman-line')).getByText(ROMAN_DISCLOSURE_LINES);
    expect(flat(told)).toMatchObject({ fontSize: 13, lineHeight: 18, color: lightTokens.textMuted });
    expect(heardOfRoman(page)).toEqual([`Ask Roman. ${ROMAN_DISCLOSURE}`]);
    expect(screen.getByTestId('home-ask-roman').props.accessibilityLabel).toBe(heardOfRoman(page)[0]);
  });

  it('a client with no coach has no Roman to ask, and no such line', async () => {
    mockUser.coach_id = '';
    const page = await render(<HomeScreen />);
    await screen.findByTestId('home-roman-locked-header');
    expect(screen.queryByTestId('home-roman-line')).toBeNull();
    expect(heardOfRoman(page)).toEqual([]);
  });

  it('small words on the white tiles are the ink grey of the owner\'s rule', async () => {
    await render(<HomeScreen />);
    await screen.findByLabelText('Water, 48 of 100 oz');
    const tiles = within(screen.getByTestId('home-tiles'));
    for (const word of ['Carbs', 'Water', 'Sleep', 'Trend down 1.2 lb in 30 days']) expect(flat(tiles.getByText(word)).color).toBe(colors.graphite);
  });
});

/**
 * ROMAN-NOTICE-M: Home laid out by the phone's own engine. What Roman is takes room over the day's button; where that would
 * push the button under the tab bar, the button comes first. So it stands whole wherever it did before, and on the smallest
 * phones at some sizes of the letters where it did not. The last row is the one where it still does not, as before.
 */
describe("the day's button on the smallest phones", () => {
  const real = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: real, screen: real }));
  it.each([
    ['320 by 568', [320, 568, 20, 0], [1, 1.15, 1.3], [], []],
    ['360 by 640', [360, 640, 24, 0], [1.3, 1.5, 1.8, 2], [1, 1.15], []],
    ['360 by 640, three buttons of Android', [360, 640, 24, 48], [1.15, 1.3, 1.5], [1], []],
    ['375 by 667', [375, 667, 20, 0], [1.5, 1.8, 2], [1, 1.15, 1.3], []],
    ['390 by 844', [390, 844, 47, 34], [1.8, 2], [1, 1.15, 1.3, 1.5], []],
    ['412 by 915', [412, 915, 24, 48], [], [1, 1.3, 1.5, 2], []],
    ['320 by 568, the largest letters', [320, 568, 20, 0], [2], [], [2]],
  ] as const)('%s: "Start" stands whole over the tab bar, and what Roman is stands with Ask Roman', async (_phone, [width, height, top, bottom], buttonFirst, romanFirst, cut) => {
    for (const fontScale of [...buttonFirst, ...romanFirst]) {
      const phone = { width, height, scale: 2, fontScale };
      Dimensions.set({ window: phone, screen: phone });
      const page = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><HomeScreen /></SafeAreaInsetsContext.Provider>);
      await waitFor(() => expect(screen.getAllByText(/^Start /).length).toBeGreaterThan(0));
      const all = onPhone([page.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const [ask, line, start] = ['home-ask-roman', 'roman-disclosure', 'home-continue-cta'].map((id) => all.find((p) => p.part.props.testID === id)!);
      const whole = start.y + start.height <= height - bottom - 64; // the tab bar
      expect([fontScale, start.y < ask.y, whole]).toEqual([fontScale, (buttonFirst as readonly number[]).includes(fontScale), !(cut as readonly number[]).includes(fontScale)]);
      expect([line.x + line.width <= width - 24, line.y > ask.y, line.y < ask.y + ask.height]).toEqual([true, true, true]);
      await page.unmount();
    }
  });
});
