/**
 * WORKOUT-C-M: a planned workout, Your workouts and Your weeks have a Back button in every state they can be in, and
 * it leads where the client came from. The three real screens in the real ClientNavigator (the harness of
 * StyleLogging.r3.flow.test.tsx); every other leaf screen is a stub that prints its module.
 */
import React from 'react';
import { AppState, StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

const mockFlags: Record<string, boolean> = { clientCalendar: true, communityTab: true, romanChat: false, clientTutorial: false, clientTrainV2: true };
jest.mock('../active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => '2026-11-18' }));
jest.mock('../../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
const mockUser = { id: 'c1', email: 'c1@example.test', role: 'client', coach_id: 'coach' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../../components/community/UnreadBadge', () => () => null);
jest.mock('../../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), lightImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn() },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
jest.mock('../../../services/api', () => ({
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }), getVolume: async () => ({ data: [] }), deleteWorkout: async () => ({}) },
}));
type Read = 'ready' | 'loading' | 'failed' | 'gone';
let mockRead: Read = 'ready';
let mockAssignments: Array<{ id: string }> = [];
jest.mock('../../../hooks/useApi', () => ({ useWorkouts: () => ({ data: [] }) }));
jest.mock('../../../hooks/useWorkoutBuilder', () => {
  const read = (data: unknown) => ({ data: mockRead === 'ready' ? data : undefined, isLoading: mockRead === 'loading',
    isError: mockRead === 'failed' || mockRead === 'gone', failureReason: mockRead === 'gone' ? { response: { status: 404 } } : null,
    isRefetching: false, refetch: async () => ({}) });
  return {
    useMyWorkoutAssignments: () => read(mockAssignments),
    useMyWorkoutAssignment: (id: string) => read(mockAssignments.find((x) => x.id === id)),
  };
});
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: {}, loading: false, bodyWeight: {} }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../offline', () => ({
  countQueuedWorkouts: async () => 0,
  pushQueuedWorkouts: async () => undefined,
  workoutSyncEvents: { on: () => undefined, off: () => undefined },
  listRefusedWorkouts: async () => [],
  deadLetterEvents: { on: () => undefined, off: () => undefined },
}));
jest.mock('../../../components/workout/WorkoutSyncCards', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);

const NAV = path.join(__dirname, '..', '..', '..', 'navigation', 'ClientNavigator.tsx');
const REAL = ['../screens/client/WorkoutScreen', '../screens/client/ClientWorkoutViewerScreen',
  '../screens/client/workouts/YourWeeksScreen', '../screens/client/WorkoutAssignmentDetailScreen'];
for (const match of fs.readFileSync(NAV, 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (REAL.includes(modulePath)) continue;
  jest.doMock(`../../../navigation/${modulePath}`, () => ({
    __esModule: true, default: function Screen() { return <Text testID="destination">{modulePath}</Text>; },
  }));
}
jest.doMock('../../../navigation/CommunityNavigator', () => ({ __esModule: true, default: function Screen() { return null; } }));
const ClientNavigator = require('../../../navigation/ClientNavigator').default;
const { resolveAppLink } = require('../../../navigation/incomingLinks');

const LINKED = '3f0c1d52-6a1b-4a2e-9a43-0d5b7f6c8e21';
function w(id: string, day: string, done: boolean) {
  return { id, workout_plan_id: id, client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${day}T00:00:00.000Z`,
    completed_at: done ? `${day}T18:00:00.000Z` : null, skipped_at: null, post_rpe: done ? 7 : null, post_notes: null,
    workout_plan: { id, coach_id: 'coach', name: id, type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
      exercises: [{ id: 'r1', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8,
        weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null }] } };
}

type StateLike = { routes: Array<{ name: string; state?: StateLike }> };
async function open() {
  const ref = createNavigationContainerRef();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  const stack = (tab = 'MoreTab') => ((ref.getRootState() as unknown as StateLike).routes.find((r) => r.name === tab)?.state?.routes ?? []).map((r) => r.name);
  const go = async (tab: string, params: object) => {
    await act(async () => { (ref.navigate as unknown as (tab: string, params: object) => void)(tab, params); });
  };
  /** The page on top is drawn last. */
  const back = async () => {
    const all = view.getAllByRole('button', { name: 'Back' });
    await act(async () => { fireEvent.press(all[all.length - 1]); });
  };
  return { view, stack, go, back };
}

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  mockRead = 'ready';
  // Today Wednesday 18 November 2026: one open this week, one done this week, one done two weeks ago.
  mockAssignments = [w('Open this week', '2026-11-19', false), w('Done this week', '2026-11-16', true), w('Done earlier', '2026-11-03', true),
    w(LINKED, '2026-11-20', false)];
});
afterEach(async () => { await cleanup(); });

const PAGES: Array<[string, string, object | undefined, Read, boolean]> = [
  ['a planned workout, open', 'WorkoutAssignmentDetail', { assignmentId: 'Open this week' }, 'ready', false],
  ['a planned workout, completed', 'WorkoutAssignmentDetail', { assignmentId: 'Done this week' }, 'ready', false],
  ['a planned workout, loading', 'WorkoutAssignmentDetail', { assignmentId: 'Open this week' }, 'loading', false],
  ['a planned workout that did not load', 'WorkoutAssignmentDetail', { assignmentId: 'Open this week' }, 'failed', false],
  ['a planned workout that is not there', 'WorkoutAssignmentDetail', { assignmentId: 'gone' }, 'ready', false],
  ['a planned workout the coach took off the plan', 'WorkoutAssignmentDetail', { assignmentId: 'Open this week' }, 'gone', false],
  ['Your workouts', 'ClientWorkoutViewer', undefined, 'ready', false],
  ['Your workouts for one week', 'ClientWorkoutViewer', { week: '2026-11-02' }, 'ready', false],
  ['Your workouts, loading', 'ClientWorkoutViewer', undefined, 'loading', false],
  ['Your workouts, failed', 'ClientWorkoutViewer', undefined, 'failed', false],
  ['Your workouts, empty', 'ClientWorkoutViewer', undefined, 'ready', true],
  ['Your weeks', 'YourWeeks', undefined, 'ready', false],
  ['Your weeks, loading', 'YourWeeks', undefined, 'loading', false],
  ['Your weeks, failed', 'YourWeeks', undefined, 'failed', false],
  ['Your weeks, empty', 'YourWeeks', undefined, 'ready', true],
];

describe('A. Back is there in every state', () => {
  it.each(PAGES)('%s: one Back of 44 by 44 pt, and it leads out', async (_name, screen, params, read, empty) => {
    mockRead = read;
    if (empty) mockAssignments = [];
    const { view, stack, go, back } = await open();
    await go('MoreTab', { screen, ...(params ? { params } : {}), initial: false });
    await waitFor(() => expect(stack()).toEqual(['MoreIndex', screen]));
    const buttons = view.getAllByRole('button', { name: 'Back' });
    expect(buttons).toHaveLength(1);
    const { width, height } = StyleSheet.flatten(buttons[0].props.style);
    expect([width, height]).toEqual([44, 44]);
    expect(view.queryAllByText('This workout is no longer on your plan.')).toHaveLength(read === 'gone' ? 1 : 0);
    await back();
    await waitFor(() => expect(stack()).toEqual(['MoreIndex']));
  });
});

describe('B. Back leads where the client came from', () => {
  it('Train > Workout plans > Full program > a week > a workout: Back four times leads up one page at a time', async () => {
    const { view, stack, back } = await open();
    await fireEvent.press(view.getByLabelText('Train'));
    await fireEvent.press(await view.findByLabelText('Workout plans'));
    await fireEvent.press(await view.findByRole('button', { name: 'Full program' }));
    await fireEvent.press(await view.findByTestId('earlier-2026-11-02'));
    await fireEvent.press(await view.findByRole('button', { name: 'Open workout Done earlier' }));
    const deep = ['WorkoutMain', 'ClientWorkoutViewer', 'YourWeeks', 'ClientWorkoutViewer', 'WorkoutAssignmentDetail'];
    await waitFor(() => expect(stack('WorkoutTab')).toEqual(deep));
    for (let left = 4; left > 0; left -= 1) {
      await back();
      await waitFor(() => expect(stack('WorkoutTab')).toEqual(deep.slice(0, left)));
    }
    expect(stack()).toEqual([]); // You was never opened
  });

  it.each([['', 'ready'], [', while it loads', 'loading'], [', when it does not load', 'failed'], [', when it is gone', 'gone']] as const)(
    'a link from a message opens the workout over the You menu, and Back leads to that menu%s', async (_state, read) => {
      mockRead = read;
      const target = resolveAppLink(`workouts/${LINKED}`, 'student');
      expect(target).toEqual({ root: 'MoreTab', screen: 'WorkoutAssignmentDetail', params: { assignmentId: LINKED }, initial: false });
      const { view, stack, go, back } = await open();
      const { root, ...rest } = target;
      await go(root, rest);
      await waitFor(() => expect(stack()).toEqual(['MoreIndex', 'WorkoutAssignmentDetail']));
      await back();
      await waitFor(() => expect(stack()).toEqual(['MoreIndex']));
      expect(view.getByText('../screens/client/MoreScreen')).toBeTruthy();
    });

  it('a delivered item opens the workout over the list of items, and Back leads to that list', async () => {
    const { stack, go, back } = await open();
    await go('MoreTab', { screen: 'Deliverables', initial: false });
    await go('MoreTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'Open this week' } });
    await waitFor(() => expect(stack()).toEqual(['MoreIndex', 'Deliverables', 'WorkoutAssignmentDetail']));
    await back();
    await waitFor(() => expect(stack()).toEqual(['MoreIndex', 'Deliverables']));
  });
});
