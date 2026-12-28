/**
 * LINE-START-M: every door to today's workout leads to the one page before it (Train, Home, the calendar, the list of workouts, a link), Start opens
 * its first set once, a workout under way goes on where it stopped, a missed day is logged on that day, and Back leads where
 * the client came from. The real ClientNavigator, those pages, the logger and its storage with the "Line by line" pages on; the
 * other pages are stubs (trainOneStart.nav.test.tsx's harness). Today is Wednesday 2026-11-25.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loadActiveWorkoutSession, saveActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { buildActiveWorkoutExercises } from '../../utils/workout/buildActiveWorkout';
import { routineSessionExercises } from '../../utils/workout/workoutLogging';
import { resolveAppLink } from '../incomingLinks';

const TODAY = '2026-11-25';
const [WED, MON] = ['0e8dfb2c-5f3e-4a7e-9a55-0c4ad57d0001', '0e8dfb2c-5f3e-4a7e-9a55-0c4ad57d0002'];
const mockUser = { id: 'line-start-client', role: 'client', coach_id: 'coach', profile: {} };
const mockList = jest.fn();
const mockOne = jest.fn();
const mockDay = { foodLogs: [], dailyTotals: {}, waterOz: 0, isLoading: false, loadError: null, selectedDate: '2026-11-25', hasLoadedDay: true, loadDayData: jest.fn(), loadProfile: jest.fn() };
jest.mock('../../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: true }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, CormorantGaramond_500Medium_Italic: 2, useFonts: () => [true] }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: { clientCalendar: true, clientCalendarV2: true, communityTab: true, romanChat: false, clientTutorial: false, clientTrainV2: true } }));
jest.mock('../../utils/date', () => ({ ...jest.requireActual('../../utils/date'), getTodayString: () => '2026-11-25', getLocalWeekStart: () => '2026-11-23' }));
jest.mock('../../hooks/useToday', () => { const day = new Date(2026, 10, 25); return { useToday: () => day }; }); // a date, as the real hook gives it
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../lib/userCache', () => ({ ...jest.requireActual('../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../hooks/useNetworkStatus', () => ({ ...jest.requireActual('../../hooks/useNetworkStatus'), useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }) }));
const mockRead = (data: unknown) => ({ data, isFetched: true, refetch: async () => undefined });
jest.mock('../../hooks/useCalendar', () => ({
  useMyCoaches: () => mockRead([{ coach_id: 'coach', name: 'Sam Rivera' }]), useMySessions: () => mockRead([]), usePastSessions: () => mockRead({ pages: [[]] }), useBookableTypes: () => [],
}));
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: jest.fn() }), useWorkouts: () => mockRead([]) }));
jest.mock('../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../store/clientStore', () => ({ useClientStore: () => mockDay }));
jest.mock('../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../lib/profileCompletion', () => ({ getProfileCompletion: () => ({ isComplete: true, missing: [], percentComplete: 100 }), summarizeMissing: () => '' }));
jest.mock('../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { bench: 'Bench Press', squat: 'Back Squat', row: 'Cable Row' }, loading: false, bodyWeight: {} }) }));
jest.mock('../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) }, checkInsApi: { list: async () => ({ data: [] }) },
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }) },
}));
jest.mock('../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: {
    listMyAssignments: () => mockList(), getMyAssignment: (id: string) => mockOne(id), completeMyAssignment: jest.fn(), updateMyAssignment: jest.fn(),
  },
}));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../offline', () => ({
  queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(),
  countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, listRefusedWorkouts: async () => [],
  workoutSyncEvents: { on: () => undefined, off: () => undefined }, deadLetterEvents: { on: () => undefined, off: () => undefined },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }) }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
for (const part of ['tutorial/PlanExplanationCard', 'tutorial/TutorialHomeSlot', 'tour/TourTip', 'community/UnreadBadge', 'home/HomeHeaderActions', 'home/HolisticInsightsTile', 'home/PushPermissionCard',
  'home/CoachIntroductionBanner', 'home/FullMacrosIntroCard', 'coachless/CoachlessHomeSlot', 'PendingInviteBanner', 'join/FinishJoining', 'renewal/RenewalHome']) {
  jest.doMock(`../../components/${part}`, () => ({ __esModule: true, default: () => null }));
}
jest.mock('../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (page: unknown) => page }));
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (page: unknown) => page }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn() },
}));

const REAL = ['/WorkoutScreen', '/ActiveWorkoutScreen', '/WorkoutAssignmentDetailScreen', '/HomeScreen', '/CalendarWeekScreen', '/ClientWorkoutViewerScreen'];
for (const match of fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (REAL.some((one) => modulePath.endsWith(one))) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: () => null }));
const ClientNavigator = require('../ClientNavigator').default;

const exercise = (id: string, order: number) => ({ exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 5, unit: 'reps', weight_lbs: 185, rest_seconds: 90, superset_group_id: null, notes: null });
const day = (id: string, date: string, name: string, first: string) => ({
  id, workout_plan_id: `p-${id}`, client_id: mockUser.id, assigned_by_coach_id: 'coach', scheduled_for: `${date}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, client_note: 'No rush today.', snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: name, plan_type: 'strength' }, workout_plan: { id: `p-${id}`, name, type: 'strength', duration_estimate_minutes: 50, exercises: [] },
  exercises: [exercise(first, 1), exercise('row', 2)],
});
/** Monday was missed; today has its own workout. */
const WEEK = [day(MON, '2026-11-23', 'Upper body', 'bench'), day(WED, TODAY, 'Full body A', 'squat')];

const navigation = createNavigationContainerRef<ParamListBase>();
type StateLike = { index?: number; routes: Array<{ name: string; params?: object; state?: StateLike }> };
const root = () => navigation.getRootState() as unknown as StateLike;
const tabNow = () => root().routes[root().index ?? 0].name;
const routesOf = (tab: string) => root().routes.find((r) => r.name === tab)?.state?.routes.map((r) => r.name) ?? [];
const open = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer></QueryClientProvider>);
};
let clock = 1_800_000_000_000;
/** A tap a moment after the one before: two on the big button within half a second are one. */
const tap = async (testID: string, after = 1000) => { clock += after; await act(async () => { fireEvent.press(screen.getByTestId(testID)); }); };
const saved = async () => (await loadActiveWorkoutSession(mockUser.id))?.session;
/** Today's workout as it was left: this many sets of the first exercise done. */
const begun = async (done: number) => {
  const exercisesJson = JSON.stringify(buildActiveWorkoutExercises({ exercises: WEEK[1].exercises as never }).map((one, i) => ({ ...one, exerciseName: ['Back Squat', 'Cable Row'][i] })));
  const sessionExercises = routineSessionExercises(exercisesJson);
  sessionExercises[0].sets.slice(0, done).forEach((set) => { set.completed = true; });
  await saveActiveWorkoutSession(mockUser.id, { routineName: 'Full body A', exercisesJson, sessionExercises, startedAtMs: clock, assignmentId: WED, idempotencyKey: 'k' });
};
beforeEach(async () => {
  await AsyncStorage.clear();
  mockList.mockReset().mockResolvedValue(WEEK);
  mockOne.mockReset().mockImplementation(async (id: string) => ({ data: (await mockList()).find((one: { id: string }) => one.id === id) }));
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

type Door = [name: string, tab: string, before: string[], go: () => Promise<void>];
const train = async () => { await fireEvent.press(screen.getByLabelText('Train')); await screen.findByTestId('train-start'); };
const DOORS: Door[] = [
  ['Train', 'WorkoutTab', ['WorkoutMain'], async () => { await train(); await tap('train-start'); }],
  ['Home', 'Home', ['HomeMain'], async () => { await fireEvent.press(await screen.findByLabelText('Start Full body A')); }],
  ['the calendar', 'CalendarTab', ['CalendarHome'], async () => { await fireEvent.press(screen.getByLabelText('Calendar')); await fireEvent.press(await screen.findByTestId(`week-workout-${WED}`)); }],
  ['the list of workouts', 'WorkoutTab', ['WorkoutMain', 'ClientWorkoutViewer'], async () => {
    await train();
    await act(async () => { navigation.navigate('WorkoutTab', { screen: 'ClientWorkoutViewer' }); });
    await fireEvent.press(await screen.findByLabelText('Open workout Full body A'));
  }],
  ['a link', 'MoreTab', ['MoreIndex'], async () => {
    const target = resolveAppLink(`workouts/${WED}`, 'student')!;
    await act(async () => { navigation.navigate(target.root, { screen: target.screen, params: target.params, initial: false }); });
  }],
];

describe.each(DOORS)('%s', (_name, tab, before, go) => {
  beforeEach(() => mockList.mockResolvedValue([WEEK[1]])); // Home leads with a missed day while there is one
  it('opens the page before the workout; Back leads where the client was', async () => {
    await open();
    await go();
    expect(await screen.findByTestId('line-start')).toBeTruthy();
    expect([screen.getByText('Full body A'), screen.getByText('2 exercises, about 50\u00a0min'), screen.getByText('Back Squat, 185\u00a0lb, 5\u00a0times')]).toHaveLength(3);
    expect([tabNow(), routesOf(tab)]).toEqual([tab, [...before, 'WorkoutAssignmentDetail']]);
    await tap('line-back');
    expect([tabNow(), routesOf(tab)]).toEqual([tab, before]);
    expect(await saved()).toBeUndefined();
  });

  it('Start opens the first set once, also on two fast taps', async () => {
    await open();
    await go();
    await screen.findByTestId('line-start');
    const button = screen.getByTestId('line-button');
    await act(async () => { fireEvent.press(button); clock += 120; fireEvent.press(button); });
    expect(await screen.findByTestId('line-now')).toBeTruthy();
    expect([screen.getByText('Set 1 of 3'), screen.getByText('Back Squat')]).toHaveLength(2);
    expect([tabNow(), routesOf('WorkoutTab')]).toEqual(['WorkoutTab', [...(tab === 'WorkoutTab' ? [...before, 'WorkoutAssignmentDetail'] : ['WorkoutMain']), 'ActiveWorkout']]);
    if (tab !== 'WorkoutTab') expect(routesOf(tab)).toEqual(before);
    await waitFor(async () => expect((await saved())?.assignmentId).toBe(WED), { timeout: 3000 });
  });
});

it('a tap slower than half a second on Start opens no second one either', async () => {
  await open();
  await DOORS[0][3]();
  await screen.findByTestId('line-start');
  const button = screen.getByTestId('line-button');
  await act(async () => { fireEvent.press(button); clock += 900; fireEvent.press(button); });
  await screen.findByTestId('line-now');
  expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
});

it('a workout under way: Train goes straight in, to the set where it stopped', async () => {
  await begun(1);
  await open();
  await train();
  await waitFor(() => expect(screen.getByTestId('train-start').props.accessibilityLabel).toBe('Resume workout'));
  await tap('train-start');
  expect(await screen.findByText('Set 2 of 3')).toBeTruthy();
  expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout']);
});

it('the page before a workout under way says "Resume workout" and opens the same set', async () => {
  await begun(2);
  await open();
  await DOORS[2][3]();
  await screen.findByTestId('line-start');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Resume workout' })).toBeTruthy());
  await tap('line-button');
  expect(await screen.findByText('Set 3 of 3')).toBeTruthy();
  expect((await saved())?.idempotencyKey).toBe('k');
});

it('a missed day goes straight to its first set and is saved on that day', async () => {
  await open();
  await train();
  await tap('missed-log');
  expect(await screen.findByText('Bench Press')).toBeTruthy();
  expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout']);
  await waitFor(async () => expect(await saved()).toMatchObject({ assignmentId: MON, logDay: '2026-11-23' }), { timeout: 3000 });
});

describe('Train hands the page the workout it shows; the page reads it again by itself', () => {
  const CHANGED = { ...WEEK[1], exercises: [exercise('bench', 1)] };
  type Answer = { resolve: (value: unknown) => void; reject: (error: unknown) => void };
  /** The page's own read answers when the test says so. */
  const slow = () => {
    const answer = {} as Answer;
    mockOne.mockImplementation(() => new Promise((resolve, reject) => { Object.assign(answer, { resolve, reject }); }));
    return answer;
  };
  const later = (ms: number) => act(async () => { await new Promise((done) => { setTimeout(done, ms); }); });
  const started = async () => JSON.parse((await saved())!.exercisesJson).map((one: { exerciseId: string }) => one.exerciseId);

  it('it stands at once, with Start, while both are read again', async () => {
    await open();
    await train();
    mockList.mockReturnValue(new Promise(() => undefined));
    await act(async () => { navigation.navigate('Home'); });
    await act(async () => { navigation.navigate('WorkoutTab', { screen: 'WorkoutMain' }); });
    await tap('train-start');
    expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']);
    expect([screen.getByText('Back Squat, 185\u00a0lb, 5\u00a0times'), screen.getByRole('button', { name: 'Start' })]).toHaveLength(2);
  });

  it('the coach changed it meanwhile: the page shows the change when it comes, and a Start that waited starts it', async () => {
    const answer = slow();
    await open();
    await train();
    await tap('train-start');
    expect(screen.getByText('Back Squat, 185\u00a0lb, 5\u00a0times')).toBeTruthy();
    await tap('line-button');
    await later(300);
    expect(routesOf('WorkoutTab')).not.toContain('ActiveWorkout');
    await act(async () => { answer.resolve({ data: CHANGED }); });
    expect(await screen.findByTestId('line-now')).toBeTruthy();
    expect(screen.getByText('Bench Press')).toBeTruthy();
    await waitFor(async () => expect(await started()).toEqual(['bench']), { timeout: 3000 });
  });

  it('the coach took it off meanwhile: a Start that waited starts nothing, and Train offers it no more', async () => {
    mockList.mockResolvedValue([WEEK[1]]);
    const answer = slow();
    await open();
    await train();
    await tap('train-start');
    await tap('line-button');
    mockList.mockRejectedValue(new Error('Network Error'));
    await act(async () => { answer.reject(Object.assign(new Error('gone'), { response: { status: 404 } })); });
    expect(await screen.findByTestId('assignment-gone')).toBeTruthy();
    await later(2300);
    expect([routesOf('WorkoutTab'), await saved()]).toEqual([['WorkoutMain', 'WorkoutAssignmentDetail'], undefined]);
    await act(async () => { navigation.goBack(); });
    expect(screen.queryByTestId('train-start')).toBeNull();
  }, 15_000);

  it('a newer copy the page has from another door is not put back to what Train still shows', async () => {
    await open();
    await train();
    clock += 60_000;
    mockOne.mockResolvedValue({ data: CHANGED });
    await DOORS[4][3]();
    expect(await screen.findByText('Bench Press, 185\u00a0lb, 5\u00a0times')).toBeTruthy();
    await tap('line-back');
    mockList.mockRejectedValue(new Error('Network Error'));
    mockOne.mockRejectedValue(new Error('Network Error'));
    await train();
    await tap('train-start');
    expect(await screen.findByText('Bench Press, 185\u00a0lb, 5\u00a0times')).toBeTruthy();
    expect(screen.queryByText(/^Back Squat/)).toBeNull();
  });
});
