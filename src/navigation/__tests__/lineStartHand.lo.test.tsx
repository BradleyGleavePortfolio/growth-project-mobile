/**
 * LO seat, growth-project-mobile#1321 round 2: what Train hands to the page before the workout. Train has today's workout and draws it, then the signal is gone: the gym in the
 * basement. Today Start opens the workout from what is on the phone (CLIENT-FRESH-READ-M). With the "Line by line" pages on it
 * opens the page before the workout, which has to have it too. The harness is lineStart.nav.test.tsx's: the real navigator,
 * pages, logger and storage.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';

const TODAY = '2026-11-25';
const [WED, MON] = ['0e8dfb2c-5f3e-4a7e-9a55-0c4ad57d0001', '0e8dfb2c-5f3e-4a7e-9a55-0c4ad57d0002'];
const mockUser = { id: 'line-start-client', role: 'client', coach_id: 'coach', profile: {} };
const mockList = jest.fn();
const mockDay = { foodLogs: [], dailyTotals: {}, waterOz: 0, isLoading: false, loadError: null, selectedDate: '2026-11-25', hasLoadedDay: true, loadDayData: jest.fn(), loadProfile: jest.fn() };
let mockLine = true;
jest.mock('../../screens/client/active-workout/line/lineSwitch', () => ({ get LINE_PAGES() { return mockLine; } }));
/** GET /assignments/:id, the workout's own read. */
const mockOne = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, CormorantGaramond_500Medium_Italic: 2, useFonts: () => [true] }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: { clientCalendar: true, clientCalendarV2: true, communityTab: true, romanChat: false, clientTutorial: false, clientTrainV2: true } }));
jest.mock('../../utils/date', () => ({ ...jest.requireActual('../../utils/date'), getTodayString: () => '2026-11-25', getLocalWeekStart: () => '2026-11-23' }));
jest.mock('../../hooks/useToday', () => ({ useToday: () => '2026-11-25' }));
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
let client: QueryClient;
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer></QueryClientProvider>);
};
let clock = 1_800_000_000_000;
/** A tap a moment after the one before: two on the big button within half a second are one. */
const tap = async (testID: string, after = 1000) => { clock += after; await act(async () => { fireEvent.press(screen.getByTestId(testID)); }); };
const saved = async () => (await loadActiveWorkoutSession(mockUser.id))?.session;
beforeEach(async () => {
  await AsyncStorage.clear();
  mockList.mockReset().mockResolvedValue(WEEK);
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });


const NO_CONNECTION = Object.assign(new Error('Network Error'), { isAxiosError: true });
const train = async () => { await fireEvent.press(screen.getByLabelText('Train')); await screen.findByTestId('train-start'); };
/** Train is open with today's workout on it, read a moment ago; from now on nothing answers. */
const noSignal = (how: 'fails' | 'hangs') => {
  const answer = () => (how === 'fails' ? Promise.reject(NO_CONNECTION) : new Promise(() => undefined));
  mockList.mockImplementation(answer);
  mockOne.mockImplementation(answer);
};
const pause = (ms: number) => act(async () => { await new Promise((done) => { setTimeout(done, ms); }); });
const start = async (on: boolean) => {
  await tap('train-start');
  if (on) {
    await pause(2500);
    expect([screen.queryByText('This workout did not load.'), !!screen.queryByTestId('line-start')]).toEqual([null, true]);
    await tap('line-button');
    await pause(2500);
  }
  await waitFor(async () => expect((await saved())?.assignmentId).toBe(WED), { timeout: 5000 });
  expect(routesOf('WorkoutTab').at(-1)).toBe('ActiveWorkout');
};


const NOT_FOUND = Object.assign(new Error('gone'), { response: { status: 404 } });
const own = () => client.getQueryState(['assignments', WED]);
const list = () => client.getQueryState(['assignments', 'me']);
const at = () => routesOf('WorkoutTab').at(-1);

it('switch off: Start writes no copy of its own on the phone', async () => {
  mockLine = false;
  await open();
  await train();
  await tap('train-start');
  await pause(300);
  expect([at(), own()]).toEqual(['ActiveWorkout', undefined]);
});

describe('switch on', () => {
  beforeEach(() => { mockLine = true; mockList.mockResolvedValue([WEEK[1]]); mockOne.mockResolvedValue({ data: WEEK[1] }); });

  it('the copy is as old as the list, and the page stands in the same moment', async () => {
    await open();
    await train();
    noSignal('hangs');
    clock += 3_600_000;
    await tap('train-start');
    expect([!!screen.queryByTestId('line-start'), screen.queryByText('This workout did not load.')]).toEqual([true, null]);
    expect(own()?.dataUpdatedAt).toBe(list()?.dataUpdatedAt);
    expect(mockOne).toHaveBeenCalledTimes(1);
  });

  it('closed again, a link opens it without a signal too', async () => {
    await open();
    await train();
    noSignal('fails');
    await tap('train-start');
    await tap('line-back');
    await act(async () => { navigation.navigate('Home', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: WED } }); });
    await pause(500);
    expect([!!screen.queryByTestId('line-start'), screen.queryByText('This workout did not load.')]).toEqual([true, null]);
  });

  it('gone, and back on the plan later (paid again, or put back): Train offers it, and its page opens without a signal', async () => {
    await open();
    await train();
    mockOne.mockRejectedValue(NOT_FOUND);
    await tap('train-start');
    expect(await screen.findByTestId('assignment-gone')).toBeTruthy();
    clock += 60_000;
    await act(async () => { navigation.goBack(); });
    await act(async () => { await client.refetchQueries({ queryKey: ['assignments', 'me'] }); });
    await screen.findByTestId('train-start');
    noSignal('fails');
    await start(true);
  }, 30_000);

  it('done on another phone meanwhile: a Start that waited starts nothing, the page says it is done', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockOne.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    await open();
    await train();
    await tap('train-start');
    await tap('line-button');
    await act(async () => { answer({ data: { ...WEEK[1], completed_at: '2026-11-25T10:00:00.000Z', post_rpe: 6 } }); });
    await pause(2400);
    expect([at(), await saved(), screen.queryByTestId('line-button'), !!screen.queryByText(/^Completed/)]).toEqual(['WorkoutAssignmentDetail', undefined, null, true]);
  }, 30_000);

  it('a server that refuses for a moment (500) does not take the workout away', async () => {
    await open();
    await train();
    mockOne.mockRejectedValue(Object.assign(new Error('no'), { response: { status: 500 } }));
    mockList.mockRejectedValue(Object.assign(new Error('no'), { response: { status: 500 } }));
    await start(true);
  }, 30_000);

  it('two quick taps on Train open one page; two on Start one workout', async () => {
    await open();
    await train();
    noSignal('hangs');
    await act(async () => { fireEvent.press(screen.getByTestId('train-start')); fireEvent.press(screen.getByTestId('train-start')); });
    expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']);
    await tap('line-button');
    await act(async () => { fireEvent.press(screen.getByTestId('line-button')); });
    await pause(2500);
    expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
  }, 30_000);

  it('without exercises, no signal: the page opens from Train', async () => {
    mockList.mockResolvedValue([{ ...WEEK[1], exercises: [] }]);
    mockOne.mockResolvedValue({ data: { ...WEEK[1], exercises: [] } });
    await open();
    await train();
    noSignal('fails');
    await tap('train-start');
    expect([!!screen.queryByTestId('line-start'), screen.queryByText(/exercise/i), screen.queryByText(/min/)]).toEqual([true, null, null]);
    await tap('line-button');
    await pause(500);
    expect(at()).toBe('ActiveWorkout');
  }, 30_000);
});
