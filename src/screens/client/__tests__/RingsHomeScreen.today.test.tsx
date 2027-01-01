/**
 * RINGS-TODAY-M: Home's three rings, Calories, Protein and Movements, the first three tiles, and when Home reads the
 * movements again. The real Home over stand-ins for the server, the phone's queue and the workout under way; the logger
 * and the real queue are in src/__tests__/ringsTodayM.home.test.tsx, the count's own rules in movements.test.ts.
 */
import React from 'react';
import { AppState, StyleSheet, type AppStateStatus } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Part } from '../../../testSupport/phoneLayout';
import { addDays, getTodayString } from '../../../utils/date';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';

const mockNavigate = jest.fn();
const mockHistory = jest.fn();
const mockAssignments = jest.fn();
const mockActive = jest.fn();
const mockUnsent = jest.fn();
const mockSentSince = jest.fn();
let mockMode = 'full';
let mockSource = true;
let mockTargets: Record<string, number> | null;
const mockUser = { id: 'u1', coach_id: 'c1', profile: {} };
const mockDay = {
  foodLogs: [], dailyTotals: {} as Record<string, number>, waterOz: 67, selectedDate: '', hasLoadedDay: true,
  loadDayData: jest.fn(async () => undefined), loadProfile: jest.fn(async () => undefined), isLoading: false, loadError: null as string | null,
};
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientHomeRings: true, romanChat: true },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => mockTargets }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
const mockRead = (data: unknown) => ({ data, isSuccess: true, isError: false, refetch: jest.fn() });
jest.mock('../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => mockRead(undefined) }));
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => mockRead(mockSource ? [{ status: 'connected' }] : []) }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
jest.mock('../../../hooks/useHolisticInsights', () => ({ useHolisticInsights: () => ({ data: undefined }) }));
let mockCheckIn: unknown;
jest.mock('../../../hooks/useApi', () => ({
  ...jest.requireActual('../../../hooks/useApi'),
  useTodayCheckIn: () => mockRead(mockCheckIn), useHabits: () => mockRead([]), useHabitLogs: () => mockRead([]),
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => mockMode }));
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
  __esModule: true, default: { get: async () => ({ data: { name: 'Sam Carter' } }) }, workoutApi: { getAll: () => mockHistory() },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => mockActive() }));
jest.mock('../../../offline', () => {
  const EventEmitter = require('eventemitter3');
  return { listUnsentCompletions: () => mockUnsent(), listSentAssignments: () => mockSentSince(), workoutSyncEvents: new EventEmitter() };
});
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/home/ProfileNudge', () => () => null);
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/renewal/RenewalHome', () => () => null);
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../../components/PendingInviteBanner', () => () => null);
jest.mock('../../../components/join/FinishJoining', () => () => null);
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => () => null);

import HomeScreen from '../HomeScreen';
import { workoutSyncEvents } from '../../../offline';
import { queryClient } from '../../../services/queryClient';

const LIFTS = ['bench-press', 'barbell-row', 'overhead-press', 'lat-pulldown', 'leg-press', 'calf-raise', 'plank', 'face-pull', 'hip-thrust', 'step-up', 'dip', 'curl'];
const rows = (n: number, from = 0) => LIFTS.slice(from, from + n).map((exercise_external_id, i) => ({
  exercise_external_id, order: i + 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null,
}));
const given = (id: string, n: number, extra: Record<string, unknown> = {}) => ({
  id, client_id: 'u1', scheduled_for: getTodayString(), completed_at: null, skipped_at: null, snapshot_source: true, snapshot: { plan_name: `Workout ${id}`, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name: `Workout ${id}`, exercises: [] }, exercises: rows(n), ...extra,
});
/** The workout under way with the first `done` exercises marked. */
function underWay(id: string, n: number, done: number, startedAtMs = Date.now() - 60_000) {
  const exercisesJson = JSON.stringify(buildActiveWorkoutExercises({ exercises: rows(n) } as never));
  const sessionExercises = routineSessionExercises(exercisesJson).map((e, i) => (i < done ? { ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) } : e));
  return { isStale: false, session: { version: 1, startedAtMs, updatedAtMs: startedAtMs, routineName: `Workout ${id}`, exercisesJson, assignmentId: id, idempotencyKey: 'k', sessionExercises } };
}
const finished = (id: string, n: number, done: number) => {
  const { session } = underWay(id, n, done);
  return {
    key: `u1:${session.startedAtMs}`, day: getTodayString(), assignmentId: id, serverId: null, refused: false, exercises: [],
    payload: { exercises: session.sessionExercises.map((e) => ({ exerciseName: e.exerciseName, workoutPlanExerciseId: null, sets: e.sets.map((s) => ({ status: s.completed ? 'completed' : 'skipped' })) })) },
  };
};

const focus = (on: boolean) => act(async () => { mockFocused = on; mockVisits.forEach((bump) => bump()); });
const foreground = () => act(async () => { [...appState].forEach((h) => h('active')); });
const movements = (words: string) => `Movements, ${words}. Opens Train`;
const sees = (label: string) => waitFor(() => expect(screen.getByLabelText(label)).toBeTruthy());
const offline = () => { mockAssignments.mockRejectedValue(new Error('offline')); mockHistory.mockRejectedValue(new Error('offline')); };

// One day for every case: over midnight Home rightly turns to the new day, and what a case gave it is then yesterday's.
// Only the date is played, and it goes on; every timer is real, but where a case plays a clock of its own.
const oneDay = () => jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance',
  'requestAnimationFrame', 'cancelAnimationFrame'] });
beforeEach(() => {
  oneDay();
  jest.clearAllMocks();
  queryClient.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.add(handler as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  mockFocused = true; mockMode = 'full'; mockSource = true; mockCheckIn = { sleep_hours: 7.3 };
  mockTargets = { calories: 2200, protein: 165, carbs: 230, fat: 70 };
  Object.assign(mockDay, { dailyTotals: { calories: 1030, protein: 66, carbs: 132, fat: 23 }, selectedDate: getTodayString(), hasLoadedDay: true, loadError: null });
  mockHistory.mockResolvedValue({ data: [] });
  mockAssignments.mockResolvedValue([given('A', 8)]);
  mockActive.mockResolvedValue(null);
  mockUnsent.mockResolvedValue([]);
  mockSentSince.mockResolvedValue([]);
});
afterEach(() => { jest.useRealTimers(); queryClient.clear(); });

describe('the three rings', () => {
  it('Calories, Protein and Movements, each with its number, its words and its tap', async () => {
    mockActive.mockResolvedValue(underWay('A', 8, 3));
    await render(<HomeScreen />);
    await sees(movements('3 of 8 done'));
    const dials = screen.getByTestId('home-dials').children as unknown as Part[];
    expect(dials.map((d) => d.props.testID)).toEqual(['home-dial-calories', 'home-dial-protein', 'home-dial-movements']);
    for (const words of ['Calories', '1,170', 'kcal left', '1,030 of 2,200', 'Protein', '99 g', 'left', '66 of 165 g', 'Movements', '3 of 8', 'done']) expect(screen.getByText(words)).toBeTruthy();
    // Figures of one height: the serif's own zero reads like the letter o.
    for (const figure of ['1,170', '99 g', '3 of 8']) expect(StyleSheet.flatten(screen.getByText(figure).props.style).fontVariant).toEqual(['lining-nums', 'tabular-nums']);
    for (const [label, to] of [
      ['Calories, 1,170 kcal left, 1,030 of 2,200. Opens Food', ['Log', { screen: 'FoodDay', pop: true }]],
      ['Protein, 99 g left, 66 of 165 g. Opens Food', ['Log', { screen: 'FoodDay', pop: true }]],
      [movements('3 of 8 done'), ['WorkoutTab', { screen: 'WorkoutMain', pop: true }]],
    ] as const) {
      await fireEvent.press(screen.getByLabelText(label));
      expect(mockNavigate).toHaveBeenLastCalledWith(...to);
    }
    expect(screen.getByLabelText('Resume workout')).toBeTruthy();
    for (const gone of ['Food', 'Train', 'This week', 'workouts']) expect(screen.queryByText(gone)).toBeNull();
  });

  it('two workouts, one finished and not sent: 8 of 12, and the button starts the second', async () => {
    mockAssignments.mockResolvedValue([given('A', 8), given('B', 4)]);
    mockUnsent.mockResolvedValue([finished('A', 8, 8)]);
    await render(<HomeScreen />);
    await sees(movements('8 of 12 done, 2 workouts'));
    await fireEvent.press(await screen.findByLabelText('Start Workout B'));
    expect(mockNavigate).toHaveBeenLastCalledWith('WorkoutAssignmentDetail', { assignmentId: 'B' });
  });

  it('two workouts, one finished and sent: the button starts the second too', async () => {
    mockAssignments.mockResolvedValue([given('A', 8, { completed_at: `${getTodayString()}T12:00:00Z` }), given('B', 4)]);
    mockHistory.mockResolvedValue({ data: [{ id: 'w1', date: getTodayString(), exercises: [] }] });
    await render(<HomeScreen />);
    await sees(movements('8 of 12 done, 2 workouts'));
    expect(screen.getByLabelText('Start Workout B')).toBeTruthy();
  });

  it("today's one workout is finished: the button never offers tomorrow's", async () => {
    mockAssignments.mockResolvedValue([given('A', 8), given('T', 4, { scheduled_for: addDays(getTodayString(), 1) })]);
    mockUnsent.mockResolvedValue([finished('A', 8, 8)]);
    await render(<HomeScreen />);
    await sees(movements('8 of 8 done'));
    expect(screen.getByLabelText('Log lunch')).toBeTruthy(); // noon (HOME-NEXT-STEP)
  });

  it('a rest day, and a client without a plan', async () => {
    mockAssignments.mockResolvedValue([given('T', 4, { scheduled_for: addDays(getTodayString(), 1) })]);
    const { unmount } = await render(<HomeScreen />);
    await sees(movements('Rest day'));
    expect(screen.queryByTestId('home-dial-movements-fill')).toBeNull();
    await unmount();
    mockAssignments.mockResolvedValue([]);
    mockTargets = null;
    await render(<HomeScreen />);
    await sees(movements('0 done'));
    expect(screen.getByLabelText('Calories, 1,030 kcal. Opens Food')).toBeTruthy();
    expect(screen.getByLabelText('Protein, 66 g eaten. Opens Food')).toBeTruthy();
  });

  it('nothing read yet: three dashes and three empty rings', async () => {
    mockDay.hasLoadedDay = false;
    mockAssignments.mockReturnValue(new Promise(() => undefined));
    await render(<HomeScreen />);
    for (const label of ['Calories, not loaded. Opens Food', 'Protein, not loaded. Opens Food', movements('not loaded')]) await sees(label);
    for (const dial of ['calories', 'protein', 'movements']) expect(screen.queryByTestId(`home-dial-${dial}-fill`)).toBeNull();
  });
});

describe('a read that failed', () => {
  it.each([
    ["the coach's workouts", () => mockAssignments.mockRejectedValue(new Error('offline'))],
    ["the phone's own", () => mockUnsent.mockRejectedValue(new Error('no database'))],
  ])('%s: a dash, never "0 of 8"', async (_what, fail) => {
    fail();
    await render(<HomeScreen />);
    await waitFor(() => expect(screen.queryByTestId('cta-skeleton')).toBeNull());
    expect(screen.getByLabelText(movements('not loaded'))).toBeTruthy();
    expect(screen.queryByText('0 of 8')).toBeNull();
  });

  it('after a good one the ring keeps 3 of 8, and still moves by the phone alone', async () => {
    mockActive.mockResolvedValue(underWay('A', 8, 3));
    await render(<HomeScreen />);
    await sees(movements('3 of 8 done'));
    offline();
    await foreground();
    await waitFor(() => expect(mockAssignments).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(screen.getByLabelText(movements('3 of 8 done'))).toBeTruthy();
    mockActive.mockResolvedValue(underWay('A', 8, 4));
    await focus(false);
    await focus(true);
    await sees(movements('4 of 8 done'));
  });

  it("the phone's own fails after a good one: the number stays", async () => {
    mockUnsent.mockResolvedValue([finished('A', 8, 5)]);
    await render(<HomeScreen />);
    await sees(movements('5 of 8 done'));
    mockUnsent.mockRejectedValue(new Error('no database'));
    await foreground();
    await waitFor(() => expect(mockUnsent.mock.calls.length).toBeGreaterThan(1));
    await act(async () => undefined);
    expect(screen.getByLabelText(movements('5 of 8 done'))).toBeTruthy();
  });
});

describe('opened again with no signal: the list this phone keeps from today', () => {
  const LIST = ['assignments', 'me'];
  const keep = (list: unknown[], at = Date.now()) => queryClient.setQueryData(LIST, list, { updatedAt: at });
  beforeEach(offline);

  it('counts the workout under way at once, and an open one as soon as the server has not answered', async () => {
    let fail: (e: Error) => void = () => undefined;
    mockAssignments.mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
    keep([given('A', 8), given('B', 4)]);
    mockActive.mockResolvedValue(underWay('A', 8, 3));
    await render(<HomeScreen />);
    await waitFor(() => expect(mockAssignments).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.getByLabelText(movements('not loaded'))).toBeTruthy(); // the server may still say that B is done
    await act(async () => { fail(new Error('offline')); });
    await sees(movements('3 of 12 done, 2 workouts'));
    expect(screen.getByLabelText('Resume workout')).toBeTruthy();
  });

  it.each([
    ['read yesterday', () => keep([given('A', 8)], Date.now() - 24 * 60 * 60_000)],
    ["another person's", () => keep([given('A', 8, { client_id: 'u2' })])],
    ['sent from here since', () => { keep([given('A', 8)]); mockSentSince.mockResolvedValue(['A']); }],
    ['what was sent cannot be read', () => { keep([given('A', 8)]); mockSentSince.mockRejectedValue(new Error('no database')); }],
    ['what waits cannot be read', () => { keep([given('A', 8)]); mockUnsent.mockRejectedValue(new Error('no database')); }],
  ])('a dash, never "0 of 8": %s', async (_why, kept) => {
    kept();
    await render(<HomeScreen />);
    await waitFor(() => expect(screen.queryByTestId('cta-skeleton')).toBeNull());
    await act(async () => undefined);
    expect(screen.getByLabelText(movements('not loaded'))).toBeTruthy();
    expect(screen.queryByText('0 of 8')).toBeNull();
  });

  it('the button is as it was: the kept list starts no workout', async () => {
    keep([given('A', 8)]);
    await render(<HomeScreen />);
    await sees(movements('0 of 8 done'));
    expect(screen.getByLabelText('Open Train')).toBeTruthy();
  });

  it('Home puts its good read in the kept list and holds it, past the ten minutes an unused read stays', async () => {
    jest.useFakeTimers({ now: Date.now() }); // from noon on: in the last half hour of a day the new one begins meanwhile, and Home rightly reads it
    mockAssignments.mockResolvedValue([given('A', 8)]);
    mockHistory.mockResolvedValue({ data: [] });
    await render(<HomeScreen />);
    await sees(movements('0 of 8 done'));
    await act(async () => { await jest.advanceTimersByTimeAsync(30 * 60_000); });
    expect(queryClient.getQueryData(LIST)).toMatchObject([{ id: 'A', client_id: 'u1' }]);
    expect(mockAssignments).toHaveBeenCalledTimes(1); // held, and never asked for by itself
  });
});

describe('when Home reads again', () => {
  it('back on Home the number moves at once, while the server still thinks', async () => {
    await render(<HomeScreen />);
    await sees(movements('0 of 8 done'));
    await focus(false);
    mockActive.mockResolvedValue(underWay('A', 8, 1));
    mockAssignments.mockReturnValue(new Promise(() => undefined));
    mockHistory.mockReturnValue(new Promise(() => undefined));
    await focus(true);
    await sees(movements('1 of 8 done'));
    expect(screen.getByLabelText('Resume workout')).toBeTruthy();
  });

  it('a set marked right before leaving the logger, written down a moment later', async () => {
    await render(<HomeScreen />);
    await sees(movements('0 of 8 done'));
    await focus(false);
    await focus(true); // the logger has not written yet
    mockActive.mockResolvedValue(underWay('A', 8, 1));
    await waitFor(() => expect(screen.getByLabelText(movements('1 of 8 done'))).toBeTruthy(), { timeout: 3000 });
  });

  it('the finished workout is sent while Home is open: the number stays through it', async () => {
    mockUnsent.mockResolvedValue([finished('A', 8, 6)]);
    await render(<HomeScreen />);
    await sees(movements('6 of 8 done'));
    const seen: string[] = [];
    const watch = () => seen.push(screen.getByTestId('home-dial-movements').props.accessibilityLabel as string);
    // Sent: no longer on the phone, and the server's list is a moment behind.
    let answer: (rows: unknown[]) => void = () => undefined;
    mockUnsent.mockResolvedValue([]);
    mockAssignments.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await act(async () => { workoutSyncEvents.emit('synced', { count: 1 }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    watch();
    await waitFor(() => expect(mockAssignments).toHaveBeenCalledTimes(2));
    await act(async () => { answer([given('A', 8, { completed_at: `${getTodayString()}T12:00:00Z`, completion_payload: finished('A', 8, 6).payload })]); });
    watch();
    expect(seen).toEqual([movements('6 of 8 done'), movements('6 of 8 done')]);
    // Settled on the server's word: the next reads show it alone.
    mockAssignments.mockResolvedValue([given('A', 8, { completed_at: `${getTodayString()}T12:00:00Z`, completion_payload: finished('A', 8, 7).payload })]);
    await foreground();
    await sees(movements('7 of 8 done'));
  });

  it('a finished workout comes to the phone while Home is open: the number moves without a new visit', async () => {
    await render(<HomeScreen />);
    await sees(movements('0 of 8 done'));
    await act(async () => { await new Promise((r) => setTimeout(r, 800)); }); // past the second look of this visit
    mockUnsent.mockResolvedValue([finished('A', 8, 8)]);
    await act(async () => { workoutSyncEvents.emit('queued', { count: 1 }); });
    await sees(movements('8 of 8 done'));
  });

  it('another person on this phone never sees the number of the one before', async () => {
    mockActive.mockResolvedValue(underWay('A', 8, 3));
    const view = await render(<HomeScreen />);
    await sees(movements('3 of 8 done'));
    mockActive.mockReturnValue(new Promise(() => undefined)); // not one of the new person's reads has answered yet
    mockUser.id = 'u2';
    try {
      await view.rerender(<HomeScreen />);
      await sees(movements('not loaded'));
    } finally {
      mockUser.id = 'u1';
    }
  });
});

describe('over midnight', () => {
  const clock = (at: Date) => jest.useFakeTimers({ now: at });
  const late = new Date(2026, 4, 2, 23, 59, 0);
  /** Two steps: what Home still does of itself after it opened, and then the night with nothing else to wake it. */
  const wait = async () => { for (const ms of [2000, 2 * 60_000]) await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };

  it('Home left open turns to the new day by itself: the day is read, and the count starts anew', async () => {
    clock(late);
    mockDay.selectedDate = '2026-05-02';
    const lists = () => [given('A', 8, { scheduled_for: '2026-05-02' }), given('B', 5, { scheduled_for: '2026-05-03' })];
    mockAssignments.mockImplementation(async () => lists());
    mockUnsent.mockImplementation(async () => [{ ...finished('A', 8, 8), day: '2026-05-02' }]);
    await render(<HomeScreen />);
    await sees(movements('8 of 8 done'));
    await wait();
    await sees(movements('0 of 5 done'));
    expect(mockDay.loadDayData).toHaveBeenLastCalledWith('u1', '2026-05-03');
  });

  it('the new day is not read yet: a dash, not the day before', async () => {
    clock(late);
    mockDay.selectedDate = '2026-05-02';
    mockAssignments.mockImplementation(async () => [given('A', 8, { scheduled_for: '2026-05-02' })]);
    mockActive.mockResolvedValue(underWay('A', 8, 3, late.getTime() - 60_000));
    await render(<HomeScreen />);
    await sees(movements('3 of 8 done'));
    mockActive.mockReturnValue(new Promise(() => undefined)); // not one read of the new day has answered yet
    await wait();
    await sees(movements('not loaded'));
  });
});

describe('the tiles', () => {
  const tiles = () => screen.getAllByTestId(/^home-tile-[a-z]+$/).map((t) => t.props.testID as string);

  it('Carbs first, with Fat under its bar; Sleep third, after Water', async () => {
    await render(<HomeScreen />);
    await sees('Carbs, 132 g of 230, Fat 23 g of 70');
    expect(tiles().slice(0, 4)).toEqual(['home-tile-carbs', 'home-tile-water', 'home-tile-sleep', 'home-tile-weight']);
    expect(tiles()).toHaveLength(8);
    expect(screen.getByLabelText('Sleep, 7.3 h asleep')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-tile-carbs'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Log', { screen: 'FoodDay', pop: true });
    await fireEvent.press(screen.getByTestId('home-tile-sleep'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Health', { bucket: 'recovery' });
  });

  it('the simple start: no Carbs tile, calories and protein in their rings', async () => {
    mockMode = 'simple';
    await render(<HomeScreen />);
    await sees('Protein, 99 g left, 66 of 165 g. Opens Food');
    expect(tiles().slice(0, 2)).toEqual(['home-tile-water', 'home-tile-sleep']);
    expect(screen.queryByText(/Carbs|Fat/)).toBeNull();
  });

  it('Sleep and steps with nothing connected and no hours: one Connect, and its tap', async () => {
    mockSource = false; mockCheckIn = null;
    await render(<HomeScreen />);
    await fireEvent.press(await screen.findByLabelText('Sleep and steps, Connect'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Connections');
  });
});

describe('on a 360 wide phone with 130 percent text', () => {
  beforeAll(() => buildPhoneLayout(), 120_000);
  afterAll(() => removePhoneLayout());
  const parts = (root: Part): Part[] => [root, ...root.children.flatMap((c) => (typeof c === 'string' ? [] : parts(c as Part)))];
  const words = (p: Part) => p.children.filter((c) => typeof c === 'string').join('');
  /** The ring's clear middle at this height off its center: inside the 7 pt stroke (HomeDial, radius 40). */
  const clear = (off: number) => 2 * Math.sqrt(36.5 ** 2 - off ** 2);

  it.each([[1], [1.3]])('text size %s: the numbers and words stand inside the rings, each label on one line', async (fontScale) => {
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 360, height: 780, scale: 3, fontScale });
    mockAssignments.mockResolvedValue([given('A', 8), given('B', 4)]);
    mockUnsent.mockResolvedValue([finished('A', 8, 8)]);
    mockDay.dailyTotals = { calories: 0, protein: 0 };
    await render(<HomeScreen />);
    await sees(movements('8 of 12 done, 2 workouts'));
    const row = screen.getByTestId('home-dials') as unknown as Part;
    const frames = phoneLayout(row, fontScale, undefined, { width: 360 - 48, height: 400 });
    for (const dial of row.children as Part[]) {
      const at = frames.get(dial)!;
      const [value, unit, label] = parts(dial).filter((p) => frames.get(p)?.needs !== undefined);
      const ring = { x: at.x + at.width / 2, y: at.y + 46 };
      for (const text of [value, unit]) {
        const f = frames.get(text)!;
        const middle = Math.abs(f.y + f.height / 2 - ring.y);
        expect([words(text), f.needs! <= clear(middle)]).toEqual([words(text), true]);
        expect(f.needs!).toBeLessThanOrEqual(f.width + 0.01);
      }
      const name = frames.get(label)!;
      expect(['CALORIES', 'PROTEIN', 'MOVEMENTS']).toContain(words(label).toUpperCase());
      expect(name.needs!).toBeLessThanOrEqual(at.width);
      expect(name.height).toBeLessThanOrEqual(24 * fontScale);
    }
  });
});
