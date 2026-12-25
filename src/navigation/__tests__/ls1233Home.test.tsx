// B1 / B-524-SOL-129-1: keep the lazy tab roots below Home's workout targets.
// Real ClientNavigator, Home, assignment detail and ActiveWorkout; other leaves are shallow.
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Text } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type ParamListBase,
} from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadActiveWorkoutSession, saveActiveWorkoutSession } from '../../storage/activeWorkoutSession';
import { getTodayString } from '../../utils/date';
import type { EntitlementStatus } from '../../entitlements/EntitlementProvider';

const mockUser = { id: 'home-entry-client', role: 'client', coach_id: 'coach', profile: {} };
const mockAssignments = jest.fn();
const mockAssignment = {
  id: 'pending-assignment', completed_at: null, post_rpe: null,
  workout_plan: {
    id: 'plan-130', name: 'Foundations', type: 'strength', duration_estimate_minutes: 30,
    exercises: [{
      id: 'prescribed-push', exercise_external_id: 'push', order: 1, sets: 3,
      reps_or_duration_seconds: 8, weight_lbs: null, rest_seconds: 60, notes: null,
    }],
  },
};
let mockDetail: unknown = mockAssignment;
const mockDay = {
  foodLogs: [], dailyTotals: {}, waterOz: 0, isLoading: false, loadError: null,
  selectedDate: getTodayString(), hasLoadedDay: true,
  loadDayData: jest.fn(), loadProfile: jest.fn(),
};
const mockEntitlement = {
  entitlementActive: true,
  confirmedActive: true,
  status: 'active' as EntitlementStatus,
};
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => mockEntitlement,
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
const mockSend = jest.fn();
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: mockSend }) }));
jest.mock('../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({
    data: mockDetail, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(),
  }),
}));
jest.mock('../../hooks/useExerciseNames', () => ({
  useExerciseNames: () => ({ names: { push: 'Push-up' }, loading: false }),
}));
jest.mock('../../store/clientStore', () => ({ useClientStore: () => mockDay }));
jest.mock('../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
let mockDone: unknown[] = [];
jest.mock('../../services/api', () => ({ workoutApi: { getAll: async () => ({ data: mockDone }) } }));
jest.mock('../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { listMyAssignments: () => mockAssignments(), completeMyAssignment: jest.fn() },
}));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../offline', () => ({
  queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(),
  releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(),
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../lib/profileCompletion', () => ({
  getProfileCompletion: () => ({ isComplete: true, missing: [], percentComplete: 100 }),
  summarizeMissing: () => '',
}));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../components/home/HomeHeaderActions', () => () => null);
jest.mock('../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../components/PendingInviteBanner', () => () => null);
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (['/HomeScreen', '/ActiveWorkoutScreen', '/WorkoutAssignmentDetailScreen']
    .some((screen) => modulePath.endsWith(screen))) continue;
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({
  __esModule: true, default: function Community() { return null; },
}));
const ClientNavigator = require('../ClientNavigator').default;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockAssignments.mockResolvedValue([]);
  mockDetail = mockAssignment;
  mockDone = [];
  Object.assign(mockEntitlement, { entitlementActive: true, confirmedActive: true, status: 'active' });
});

// B1 (owner ruling 10-08 23:5x): no client is locked out of basic functions,
// so a coached client without a package goes from Home straight into Food.
// BACK-TO-ORIGIN-M-2.
type Nav = ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
const pages = (navigation: Nav, tab: string) =>
  navigation.getRootState().routes.find((route) => route.name === tab)?.state?.routes.map((route) => route.name);
const app = async () => {
  const navigation = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={navigation}><ClientNavigator /></NavigationContainer>);
  const go = (to: string, params?: object) => act(async () => { navigation.navigate(to, params); });
  return { navigation, view, go };
};
const PAGE = { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'pending-assignment' }, initial: false };

const left = async (steps: [string, object?][]) => {
  mockDone = [{ id: 'w1', date: getTodayString(), workout_name: 'Foundations' }];
  const at = await app();
  for (const [screen, params] of steps) await at.go('WorkoutTab', { screen, params, initial: false });
  await at.go('Home');
  return at;
};
describe('LS: Open Train', () => {
  it('A1 a chat over the page of a workout: one tap, Train first page; a later Start there opens one logger', async () => {
    const { navigation, view, go } = await left([['WorkoutAssignmentDetail', { assignmentId: 'pending-assignment' }], ['Messages']]);
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'Messages']);
    const button = await view.findByLabelText('Open Train');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    expect([navigation.getCurrentRoute()?.name, pages(navigation, 'WorkoutTab')]).toEqual(['WorkoutMain', ['WorkoutMain']]);
    await act(async () => navigation.goBack()); // Android's Back: the tab before
    expect(navigation.getCurrentRoute()?.name).toBe('HomeMain');
    await go('WorkoutTab');
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain']);
  });
  it('A2 an exercise page over a live workout with work in it: nothing closes, nothing is lost', async () => {
    const exercises = '[{"exerciseId":"push","exerciseName":"Push-up","sets":3,"reps":8}]';
    const unread = jest.spyOn(jest.requireActual<typeof import('../../storage/activeWorkoutSession')>('../../storage/activeWorkoutSession'), 'loadActiveWorkoutSession').mockResolvedValue(null);
    const { navigation, view, go } = await left([['ActiveWorkout', { routineName: 'Foundations', assignmentId: 'pending-assignment', exercises }]]);
    await go('WorkoutTab');
    await act(async () => { fireEvent.changeText(view.getByLabelText('Workout notes'), 'Left knee'); });
    await go('WorkoutTab', { screen: 'ExerciseDetail', params: { idOrSlug: 'push' }, initial: false });
    await go('Home');
    await fireEvent.press(await view.findByLabelText('Open Train'));
    unread.mockRestore();
    expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'ActiveWorkout', 'ExerciseDetail']);
    expect(view.getByLabelText('Workout notes', { includeHiddenElements: true }).props.value).toBe('Left knee');
  });
});
it.each(['Home', 'CalendarTab', 'MoreTab'])('LS A3 Start in %s over the same page left open in Train: three taps, one logger, the tab keeps the rest', async (tab) => {
  const { navigation, view, go } = await app();
  await go('WorkoutTab', PAGE);
  await go(tab, PAGE);
  const starts = view.getAllByTestId('assignment-start', { includeHiddenElements: true });
  expect(starts).toHaveLength(2);
  const front = view.getByTestId('assignment-start');
  await act(async () => { fireEvent.press(front); fireEvent.press(front); fireEvent.press(front); });
  expect(pages(navigation, tab)).toEqual([{ Home: 'HomeMain', CalendarTab: 'CalendarHome', MoreTab: 'MoreIndex' }[tab]]);
  expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
  await fireEvent.press(view.getByLabelText('Leave workout'));
  await waitFor(() => expect(pages(navigation, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']));
});
