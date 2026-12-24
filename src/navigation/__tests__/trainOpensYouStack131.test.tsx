/**
 * BACK-TO-ORIGIN-M (before it m#542 B1, B-542-SOL-130-1, when these pages opened in You): Train opens coach workouts in
 * its own stack, over its first page. Back and a second tap on Train lead to Train, and You is not touched, so the You
 * menu (Settings, billing, sign out) is there when the client opens You for the first time.
 *
 * The real ClientNavigator (real tab and stack routers) and the real
 * WorkoutScreen; every other leaf screen is a stub that prints its module.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false, clientTutorial: false },
}));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
// One stable user object, as the real hook returns between renders.
const mockUser = { id: 'c1', email: 'c1@example.test', role: 'client', coach_id: 'coach' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => () => null);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

// WorkoutScreen's data: the same doubles as WorkoutScreen.calm130.test.tsx.
jest.mock('../../services/api', () => ({
  workoutApi: {
    getRoutines: async () => ({ data: [] }),
    getAll: async () => ({ data: [] }),
    getVolume: async () => ({ data: [] }),
    deleteWorkout: async () => ({}),
  },
}));
let mockAssignments: Array<{
  id: string; completed_at: string | null; workout_plan: { name: string }; snapshot?: { plan_name: string };
}> = [];
jest.mock('../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: mockAssignments, refetch: async () => ({}) }),
}));
jest.mock('../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../offline', () => ({
  countQueuedWorkouts: async () => 0,
  pushQueuedWorkouts: async () => undefined,
  workoutSyncEvents: { on: () => undefined, off: () => undefined },
  listRefusedWorkouts: async () => [],
  deadLetterEvents: { on: () => undefined, off: () => undefined },
}));
jest.mock('../../components/workout/WorkoutSyncCards', () => () => null);
jest.mock('../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);

// Stub every leaf screen except the Train tab's WorkoutScreen.
const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (modulePath === '../screens/client/WorkoutScreen') continue;
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function Screen({ onSaved, suspended }: { onSaved?: () => void; suspended?: boolean }) {
      return <Text testID="destination" onPress={onSaved} accessibilityState={{ disabled: suspended }}>{modulePath}</Text>;
    },
  }));
}
jest.doMock('../CommunityNavigator', () => ({
  __esModule: true, default: function Screen() { return <Text testID="destination">CommunityNavigator</Text>; },
}));
const ClientNavigator = require('../ClientNavigator').default;

type StateLike = { routes: Array<{ name: string; params?: object; state?: StateLike }> };
/** Route names in a tab's stack (empty while it has never mounted). */
const stackOf = (ref: { getRootState: () => unknown }, tab: string): string[] =>
  ((ref.getRootState() as StateLike).routes.find((r) => r.name === tab)?.state?.routes ?? []).map((r) => r.name);

async function openTrain() {
  const ref = createNavigationContainerRef();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  await fireEvent.press(view.getByLabelText('Train'));
  // The client has not opened You: its stack is not mounted yet.
  expect(stackOf(ref, 'MoreTab')).toEqual([]);
  return { ref, view };
}

beforeEach(() => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  mockAssignments = [];
});

describe('Train opens coach workouts over its own first page', () => {
  it('Workout plans: Train sits under the list; a second tap on Train returns to it, and You was not opened', async () => {
    mockAssignments = [
      { id: 'a0', completed_at: '2026-10-01T10:00:00Z', workout_plan: { name: 'Done a0' } },
      { id: 'a9', completed_at: '2026-10-02T10:00:00Z', workout_plan: { name: 'Done a9' } },
    ];
    const { ref, view } = await openTrain();
    await fireEvent.press(await view.findByLabelText('Workout plans'));
    await waitFor(() => expect(stackOf(ref, 'WorkoutTab')).toEqual(['WorkoutMain', 'ClientWorkoutViewer']));
    expect(view.getByText('../screens/client/ClientWorkoutViewerScreen')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('Train'));
    await waitFor(() => expect(stackOf(ref, 'WorkoutTab')).toEqual(['WorkoutMain']));
    expect(view.getByLabelText('Workout plans')).toBeTruthy();
    expect(stackOf(ref, 'MoreTab')).toEqual([]);
  });

  // From #1155 (both seats, 12-23): "Workout plans" opened on top of whatever was left open under You.
  it('Workout plans, with a page left open in You: the plans stand over Train alone, and You keeps its page', async () => {
    mockAssignments = [{ id: 'a0', completed_at: '2026-10-01T10:00:00Z', workout_plan: { name: 'Done a0' } }];
    const { ref, view } = await openTrain();
    await act(async () => (ref.navigate as (tab: string, params?: object) => void)('MoreTab', { screen: 'Membership', initial: false }));
    await fireEvent.press(view.getByLabelText('Train'));
    await fireEvent.press(await view.findByLabelText('Workout plans'));
    await waitFor(() => expect(stackOf(ref, 'WorkoutTab')).toEqual(['WorkoutMain', 'ClientWorkoutViewer']));
    expect(stackOf(ref, 'MoreTab')).toEqual(['MoreIndex', 'Membership']);
    await act(async () => ref.goBack());
    expect(ref.getCurrentRoute()?.name).toBe('WorkoutMain');
  });

  it('one pending coach workout: the detail opens over Train and Back returns to it', async () => {
    mockAssignments = [{ id: 'a1', completed_at: null, workout_plan: { name: 'Upper body A' } }];
    const { ref, view } = await openTrain();
    await fireEvent.press(await view.findByLabelText('Open assigned workout: Upper body A'));
    await waitFor(() => expect(stackOf(ref, 'WorkoutTab')).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']));
    expect(ref.getCurrentRoute()?.params).toEqual({ assignmentId: 'a1' });

    await act(async () => {
      ref.goBack();
    });
    await waitFor(() => expect(stackOf(ref, 'WorkoutTab')).toEqual(['WorkoutMain']));
    expect(view.getByLabelText('Open assigned workout: Upper body A')).toBeTruthy();
  });

  it('K3FIX-SNAPSHOT: the pending workout keeps its frozen name after the coach renames the plan', async () => {
    mockAssignments = [{ id: 'a1', completed_at: null, workout_plan: { name: 'Upper body A v2' }, snapshot: { plan_name: 'Upper body A' } }];
    const { view } = await openTrain();
    expect(await view.findByLabelText('Open assigned workout: Upper body A')).toBeTruthy();
    expect(view.getByText('Upper body A')).toBeTruthy();
    expect(view.queryByText('Upper body A v2')).toBeNull();
  });
});

describe('Day One save callbacks through the real client navigator', () => {
  it('suspends only the meal sheet while the saved note is visible', async () => {
    const ref = createNavigationContainerRef<Record<string, object | undefined>>();
    const view = await render(
      <NavigationContainer ref={ref}><ClientNavigator day1NoteVisible /></NavigationContainer>,
    );
    await act(async () => ref.navigate('Log'));
    expect((await view.findByText('../screens/client/LogScreen')).props.accessibilityState.disabled).toBe(true);
    await view.rerender(
      <NavigationContainer ref={ref}><ClientNavigator day1NoteVisible={false} /></NavigationContainer>,
    );
    expect(view.getByText('../screens/client/LogScreen').props.accessibilityState.disabled).toBe(false);
  });

  it.each([
    ['first_meal', 'Log', undefined, '../screens/client/LogScreen'],
    ['first_checkin', 'Home', { screen: 'Habits' }, '../screens/client/HabitsScreen'],
    ['logged_first_weight', 'MoreTab', { screen: 'Progress' }, '../screens/client/ProgressScreen'],
  ] as const)('%s forwards its save only while focused', async (winType, tab, params, modulePath) => {
    const ref = createNavigationContainerRef<Record<string, object | undefined>>();
    const onDay1Saved = jest.fn();
    const view = await render(
      <NavigationContainer ref={ref}><ClientNavigator onDay1Saved={onDay1Saved} /></NavigationContainer>,
    );
    await act(async () => ref.navigate(tab, params));
    const logger = await view.findByText(modulePath);
    expect(onDay1Saved).not.toHaveBeenCalled();
    const onSaved = logger.props.onPress;
    await fireEvent.press(logger);
    expect(onDay1Saved).toHaveBeenCalledTimes(1);
    expect(onDay1Saved).toHaveBeenCalledWith(winType);
    await act(async () => ref.navigate('Home', { screen: 'HomeMain' }));
    await view.findByText('../screens/client/HomeScreen');
    await act(async () => onSaved());
    expect(onDay1Saved).toHaveBeenCalledTimes(1);
  });
});
