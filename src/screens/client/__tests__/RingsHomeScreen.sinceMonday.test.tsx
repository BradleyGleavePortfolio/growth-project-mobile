/**
 * SINCE-MONDAY: the first day back after a week away. The real Home over stand-ins for the server and the phone's queue;
 * the phone's own memory of the last open is real (prefsStorage), and so are the cards of a failed payment and of "Renew now".
 */
import React from 'react';
import { AppState, Dimensions, type AppStateStatus } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { addDays, getTodayString } from '../../../utils/date';
import { prefsStorage } from '../../../storage/mmkv';
import { drawn } from '../../../testSupport/answers';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { normalizeDunningStatus, type ClientDunningStatus } from '../../../entitlements/dunning/dunningApi';
import { readRenewal, type Renewal } from '../../../lib/planRenewal';

const mockNavigate = jest.fn();
const mockHistory = jest.fn();
const mockAssignments = jest.fn();
const mockActive = jest.fn();
const mockUnsent = jest.fn();
const mockSentSince = jest.fn();
let mockWrote = 0;
let mockAskOpen = false;
let mockRenewal: Renewal | undefined;
const mockDunning = { status: null as ClientDunningStatus | null, locked: false, updateCard: jest.fn(), messageCoach: jest.fn() };
const mockUser: { id: string; coach_id: string | null; profile: object } = { id: 'u1', coach_id: 'c1', profile: {} };
const mockDay = {
  foodLogs: [] as { mealType: string }[], dailyTotals: {} as Record<string, number>, waterOz: 67, selectedDate: '', hasLoadedDay: true,
  loadDayData: jest.fn(async () => undefined), loadProfile: jest.fn(async () => undefined), isLoading: false, loadError: null as string | null,
};
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientHomeRings: true, romanChat: true },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2200, protein: 165, carbs: 230, fat: 70 }) }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
const mockRead = (data: unknown) => ({ data, isSuccess: true, isError: false, refetch: jest.fn() });
jest.mock('../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => mockRead(undefined) }));
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => mockRead([{ status: 'connected' }]) }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
jest.mock('../../../hooks/useHolisticInsights', () => ({ useHolisticInsights: () => ({ data: undefined }) }));
jest.mock('../../../hooks/useApi', () => ({
  ...jest.requireActual('../../../hooks/useApi'),
  useTodayCheckIn: () => mockRead(null), useHabits: () => mockRead([]), useHabitLogs: () => mockRead([]),
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', renewal: mockRenewal, refreshEntitlement: jest.fn() }) }));
jest.mock('../../../entitlements/dunning/DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
let mockFocused = true;
const mockVisits = new Set<() => void>();
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => ({ getState: () => undefined }) }),
  // As React Navigation runs it: while focused, and cleaned up on blur.
  useFocusEffect: (cb: () => void | (() => void)) => {
    const R = require('react');
    const [visit, setVisit] = R.useState(0);
    R.useEffect(() => {
      const bump = () => setVisit((n: number) => n + 1);
      mockVisits.add(bump);
      return () => { mockVisits.delete(bump); };
    }, []);
    R.useEffect(() => (mockFocused ? cb() : undefined), [cb, visit]);
  },
}));
const appState = new Set<(s: AppStateStatus) => void>();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: async (url: string) => ({ data: url === '/messages/unread-count' ? { total: mockWrote } : { name: 'Sam Carter' } }) }, workoutApi: { getAll: () => mockHistory() },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => mockActive() }));
jest.mock('../../../offline', () => {
  const EventEmitter = require('eventemitter3');
  return { listUnsentCompletions: () => mockUnsent(), listSentAssignments: () => mockSentSince(), workoutSyncEvents: new EventEmitter() };
});
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/home/ProfileNudge', () => () => null);
// The ask for alerts: answered, unless a case leaves it open.
jest.mock('../../../components/home/PushPermissionCard', () => ({ onDue }: { onDue?: (due: boolean) => void }) => {
  require('react').useEffect(() => onDue?.(mockAskOpen), [onDue]);
  return null;
});
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/PackageSelectionSheet', () => () => null);
jest.mock('../../../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getPurchases: async () => ({ ok: true, data: [] }), getPackages: async () => ({ ok: true, data: [] }) } }));
jest.mock('../../../components/PendingInviteBanner', () => () => null);
jest.mock('../../../components/join/FinishJoining', () => () => null);
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => () => null);

import HomeScreen from '../HomeScreen';
import { queryClient } from '../../../services/queryClient';

const LIFTS = ['bench-press', 'barbell-row', 'overhead-press', 'lat-pulldown', 'leg-press', 'calf-raise', 'plank', 'face-pull', 'hip-thrust', 'step-up', 'dip', 'curl'];
const rows = (n: number, from = 0) => LIFTS.slice(from, from + n).map((exercise_external_id, i) => ({
  exercise_external_id, order: i + 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null,
}));
const given = (id: string, n: number, extra: Record<string, unknown> = {}) => ({
  id, client_id: 'u1', scheduled_for: getTodayString(), completed_at: null, skipped_at: null, snapshot_source: true, snapshot: { plan_name: `Workout ${id}`, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name: `Workout ${id}`, exercises: [] }, exercises: rows(n), ...extra,
});
const DAY = 86_400_000;
const NOON = new Date('2026-11-05T12:00:00').getTime();
const homeSeenKey = (user: string) => `home_seen:${user}`; // where the phone keeps it
const LINE = 'Nothing to make up. Just the next step.';
/** The last time this person had Home open on this phone. */
const lastOpen = (daysAgo: number, user = 'u1') => prefsStorage.set(homeSeenKey(user), JSON.stringify({ at: NOON - daysAgo * DAY }));
const startOfToday = () => new Date().setHours(0, 0, 0, 0);
const clock = (at: number) => jest.useFakeTimers({ now: at, advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
const appSays = (...states: AppStateStatus[]) => act(async () => { for (const state of states) [...appState].forEach((h) => h(state)); });
const foreground = () => appSays('background', 'active');
/** Another page comes over Home, or the person is back on it. */
const onHome = (focused: boolean) => act(async () => { mockFocused = focused; [...mockVisits].forEach((bump) => bump()); });
/** Home as it stands once the phone's own store has answered and was told of this visit. */
const home = async (visit = true) => {
  const view = await render(<HomeScreen />);
  await screen.findByTestId('home-continue-cta');
  const told = async () => (JSON.parse((await prefsStorage.getStringAsync(homeSeenKey(mockUser.id))) ?? '{}') as { at?: number }).at ?? 0;
  if (visit) await waitFor(async () => expect(await told()).toBeGreaterThanOrEqual(startOfToday()));
  await drawn();
  return view;
};
const quiet = () => {
  expect(screen.queryByText(LINE)).toBeNull();
  expect(screen.queryByText(/^Since /)).toBeNull();
  expect(screen.queryByText(/wrote to you/)).toBeNull();
};

beforeEach(async () => {
  clock(NOON);
  jest.clearAllMocks();
  queryClient.clear();
  await prefsStorage.clearNamespace();
  appState.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.add(handler as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  AppState.currentState = 'active';
  mockWrote = 0; mockAskOpen = false; mockFocused = true;
  mockRenewal = undefined; mockDunning.status = null;
  mockUser.id = 'u1'; mockUser.coach_id = 'c1';
  Object.assign(mockDay, { foodLogs: [], dailyTotals: {}, selectedDate: getTodayString(), hasLoadedDay: true, loadError: null });
  mockHistory.mockResolvedValue({ data: [] });
  mockAssignments.mockResolvedValue([
    given('Old', 3, { scheduled_for: addDays(getTodayString(), -4) }), given('A', 3), given('B', 3, { scheduled_for: addDays(getTodayString(), 2) }),
  ]);
  mockActive.mockResolvedValue(null);
  mockUnsent.mockResolvedValue([]);
  mockSentSince.mockResolvedValue([]);
});
afterEach(() => { jest.useRealTimers(); queryClient.clear(); });

describe('the first day back after a week away', () => {
  it('Home says since when, that nothing is to be made up, and what is next; it counts nothing that was missed', async () => {
    await lastOpen(8);
    mockWrote = 2;
    await home();
    expect(await screen.findByText('Since Wednesday, October 28')).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
    // Over the one button, what waits under it, and then Roman's line.
    expect(screen.getAllByTestId(/^(since-monday|home-continue-cta|since-messages|since-next|home-roman-line)$/).map((part) => part.props.testID))
      .toEqual(['since-monday', 'home-continue-cta', 'since-messages', 'since-next', 'home-roman-line']);
    expect(screen.getByLabelText('Start Workout A')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Sam wrote to you'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Messages');
    await fireEvent.press(screen.getByLabelText('Next: Saturday, Nov 7, Workout B'));
    expect(mockNavigate).toHaveBeenLastCalledWith('WorkoutAssignmentDetail', { assignmentId: 'B' });
    for (const guilt of [/missed/i, /streak/i, /behind/i, /Workout Old/]) expect(screen.queryByText(guilt)).toBeNull();
  });

  it('exactly a week is a week', async () => {
    await lastOpen(7);
    await home();
    expect(await screen.findByText('Since Thursday, October 29')).toBeTruthy();
  });

  it.each([['six days', 6], ['yesterday', 1]])('%s is not a week: Home is as ever', async (_words, days) => {
    await lastOpen(days);
    mockWrote = 2;
    await home();
    quiet();
  });

  it('the first open on a phone says nothing, and another person on it does not get this one\'s day', async () => {
    await home();
    quiet();
    await lastOpen(9, 'u2');
    await foreground();
    quiet();
  });

  it('is for the one visit: once Home was left for a step, it is as ever', async () => {
    await lastOpen(8);
    mockWrote = 2;
    await home();
    expect(await screen.findByText(LINE)).toBeTruthy();
    await onHome(false);
    await onHome(true);
    await drawn();
    quiet();
  });

  it('is gone when the app was left, and when it is opened anew that day', async () => {
    await lastOpen(8);
    const first = await home();
    expect(await screen.findByText(LINE)).toBeTruthy();
    clock(NOON + 5 * 3_600_000);
    await foreground();
    await drawn();
    quiet();
    await first.unmount();
    await home();
    quiet();
  });

  it('a glance at the phone\'s own notifications is the same visit: it stays', async () => {
    await lastOpen(8);
    await home();
    expect(await screen.findByText(LINE)).toBeTruthy();
    await appSays('inactive', 'active');
    await drawn();
    expect(screen.getByText('Since Wednesday, October 28')).toBeTruthy();
  });

  it('the app that was left open for the week says it too, on the return to it', async () => {
    await home();
    quiet();
    clock(NOON + 9 * DAY);
    mockDay.selectedDate = getTodayString();
    await foreground();
    expect(await screen.findByText('Since Thursday, November 5')).toBeTruthy();
  });

  it('a push that wakes the app with nobody there is no visit', async () => {
    await lastOpen(8);
    AppState.currentState = 'background';
    await home(false);
    quiet();
    AppState.currentState = 'active';
    await foreground();
    expect(await screen.findByText('Since Wednesday, October 28')).toBeTruthy();
  });

  it('waits until the ask for alerts is answered: one thing at a time', async () => {
    await lastOpen(8);
    mockAskOpen = true;
    await home();
    quiet();
  });

  const NO_DEBT = { enabled: true, state: 'none', lock_waived: false, plan_closed: false };
  it.each([
    ['a payment failed', 'Your payment did not go through', () => {
      mockDunning.status = normalizeDunningStatus({ ...NO_DEBT, state: 'past_due', kind: 'payment', purchase_id: 'p1', amount_cents: 4900, currency: 'usd' });
    }],
    ['a plan ended unpaid', 'Strength has ended', () => {
      mockDunning.status = normalizeDunningStatus({ ...NO_DEBT, ended_unpaid: { purchase_id: 'p1', plan_name: 'Strength', coach_name: 'Sam', amount_cents: 4900, currency: 'usd', failed_at: '2026-10-05T17:00:00.000Z', ended_at: '2026-10-19T17:00:00.000Z', kept_plan_name: null } });
    }],
    ['a plan ended, "Renew now"', 'Renew now', () => {
      mockRenewal = readRenewal({ renewal: { state: 'ended', ended_at: '2026-10-30T10:00:00.000Z', popup_due: false, popup_step: null, banner_due: true, coach: { id: 'c1', first_name: 'Sam' }, house_coach: null } });
    }],
  ])('%s while the person was away: that card stands alone', async (_words, title, set) => {
    await lastOpen(8);
    mockWrote = 2;
    set();
    await home();
    expect(await screen.findByText(title)).toBeTruthy();
    quiet();
  });

  it('the button that names the next workout is not said twice', async () => {
    await lastOpen(8);
    // With every meal logged the button names the next workout.
    mockDay.foodLogs = ['breakfast', 'lunch', 'dinner'].map((mealType) => ({ mealType }));
    mockAssignments.mockResolvedValue([given('B', 3, { scheduled_for: addDays(getTodayString(), 2) })]);
    await home();
    expect(within(screen.getByTestId('home-continue-cta')).getByText('Next: Saturday, Nov 7, Workout B')).toBeTruthy();
    expect(screen.queryByTestId('since-next')).toBeNull();
    expect(screen.getByText(LINE)).toBeTruthy();
  });

  it('a client with no coach gets the same calm line', async () => {
    mockUser.coach_id = null;
    await lastOpen(20);
    await home();
    expect(await screen.findByText('Since Friday, October 16')).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
  });
});

describe('on the phone itself', () => {
  const real = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: real, screen: real }));
  it.each([
    ['360 by 640', [360, 640, 24, 0], [1, 1.15, 1.3]],
    ['360 by 640, three buttons of Android', [360, 640, 24, 48], [1, 1.15, 1.3]],
    ['360 by 780, three buttons of Android', [360, 780, 24, 48], [1, 1.3, 1.5]],
    ['375 by 667', [375, 667, 20, 0], [1, 1.3, 1.5]],
    ['390 by 844', [390, 844, 47, 34], [1, 1.5, 2]],
  ] as const)('%s: the button stands whole over the tab bar', async (_phone, [width, height, top, bottom], sizes) => {
    for (const fontScale of sizes) {
      await lastOpen(8);
      const phone = { width, height, scale: 2, fontScale };
      Dimensions.set({ window: phone, screen: phone });
      const page = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><HomeScreen /></SafeAreaInsetsContext.Provider>);
      await screen.findByText(LINE);
      await screen.findByTestId('home-continue-cta');
      const all = onPhone([page.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      const [line, start] = ['since-monday', 'home-continue-cta'].map((id) => all.find((p) => p.part.props.testID === id)!);
      // 64: the tab bar.
      expect([fontScale, line.y + line.height <= start.y, start.y + start.height <= height - bottom - 64]).toEqual([fontScale, true, true]);
      await page.unmount();
    }
  });
});
