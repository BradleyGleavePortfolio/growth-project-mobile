/**
 * LS-LINE-START-M-1, round 1 (growth-project-mobile#1321): Train's Start with no signal. The coach's exercises are on the
 * phone (the list Train draws); the read of the one workout has no answer. Today Start opens the first set at once. With the
 * "Line by line" pages on, the page before the workout asks the server again and has nothing to show. The harness is
 * lineStart.nav.test.tsx's: the real navigator, Train, the page, the logger and its storage. Today is Wednesday 2026-11-25.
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
const WED = '0e8dfb2c-5f3e-4a7e-9a55-0c4ad57d0001';
const mockUser = { id: 'line-start-client', role: 'client', coach_id: 'coach', profile: {} };
const mockList = jest.fn();
const mockOne = jest.fn();
const mockDay = { foodLogs: [], dailyTotals: {}, waterOz: 0, isLoading: false, loadError: null, selectedDate: '2026-11-25', hasLoadedDay: true, loadDayData: jest.fn(), loadProfile: jest.fn() };
let mockLine = true;
jest.mock('../../screens/client/active-workout/line/lineSwitch', () => ({ get LINE_PAGES() { return mockLine; } }));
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
const ROW = day(WED, TODAY, 'Full body A', 'squat');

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
beforeEach(async () => {
  mockLine = true;
  mockOne.mockReset();
  await AsyncStorage.clear();
  mockList.mockReset().mockResolvedValue([ROW]);
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

const train = async () => { await fireEvent.press(screen.getByLabelText('Train')); await screen.findByTestId('train-start'); };
const onTrain = async () => {
  await open();
  await train();
  expect(screen.getByRole('button', { name: 'Start workout' })).toBeTruthy(); // the coach's exercises are on the phone and drawn
};
/** The read of the one workout: refused by the air, waiting for ever, or told that the coach took it off. */
const noSignal = () => mockOne.mockImplementation(async () => { throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); });
const noAnswer = () => mockOne.mockImplementation(() => new Promise(() => undefined));

it.each([['no signal', noSignal], ['a weak signal, no answer yet', noAnswer]])('switch off, today: %s, Start on Train opens the first set', async (_what, net) => {
  mockLine = false;
  net();
  await onTrain();
  await tap('train-start');
  expect(routesOf('WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout']);
  await waitFor(async () => expect((await saved())?.assignmentId).toBe(WED), { timeout: 3000 });
});

it.each([['no signal', noSignal], ['a weak signal, no answer yet', noAnswer]])('switch on: %s, Start on Train still leads to the first set', async (_what, net) => {
  net();
  await onTrain();
  await tap('train-start');
  await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
  expect(screen.queryByText('This workout did not load.')).toBeNull();
  expect(await screen.findByTestId('line-start')).toBeTruthy();
  await tap('line-button');
  // The page's own Start waits two seconds at most for a read that runs, then goes on with what is on the phone.
  expect(await screen.findByTestId('line-now', {}, { timeout: 4000 })).toBeTruthy();
  await waitFor(async () => expect((await saved())?.assignmentId).toBe(WED), { timeout: 3000 });
}, 15000);

// Green today; a mend that hands the kept workout over must keep it so.
it('switch on: a workout the coach took off meanwhile offers no Start', async () => {
  mockOne.mockImplementation(async () => { throw Object.assign(new Error('gone'), { response: { status: 404 } }); });
  await onTrain();
  await tap('train-start');
  expect(await screen.findByTestId('assignment-gone')).toBeTruthy();
  expect(screen.queryByTestId('line-start')).toBeNull();
});

// NO-SIGNAL-WORKOUT: the other doors. The workout was never opened before, and the signal is gone.
it.each([['no signal', noSignal], ['a weak signal, no answer yet', noAnswer]])('%s: a workout opened from Workout plans shows what Train shows, and starts', async (_what, net) => {
  net();
  await onTrain();
  await tap('workout-all-coach-workouts');
  await act(async () => { fireEvent.press(await screen.findByLabelText('Open workout Full body A')); });
  expect(await screen.findByTestId('line-start')).toBeTruthy();
  expect(screen.queryByText('This workout did not load.')).toBeNull();
  await tap('line-button');
  expect(await screen.findByTestId('line-now', {}, { timeout: 4000 })).toBeTruthy();
}, 15000);
