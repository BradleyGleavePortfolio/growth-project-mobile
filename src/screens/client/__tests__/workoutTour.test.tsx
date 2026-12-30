/**
 * WORKOUT-C-M, fix round 1: the tour's third step ("Start with the first move") on a planned workout, Your workouts and
 * Your weeks. The light stands on the first exercise when the tour is picked up again over a page left open under You
 * (LS C1 of the first round, test of LS-1155-r1), and Roman's card never lies over Back (LO C1).
 */
import React from 'react';
import { Dimensions, PixelRatio, StyleSheet, type ViewStyle } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, cleanup, render, within } from '@testing-library/react-native';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../tutorial/tutorialStore';

jest.mock('../active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Svg: () => null, Path: () => null, Rect: () => null }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true } };
});
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => '2026-11-18' }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat', row: 'Seated row' }, loading: false, bodyWeight: {} }) }));
const mockRow = (order: number, id: string) => ({ id: `r${order}`, workout_plan_id: 'p', exercise_external_id: id, order, sets: 3,
  reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null });
const mockWorkout = { id: 'a', workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: '2026-11-19T00:00:00.000Z',
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'p', coach_id: 'coach', name: 'Upper body', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '',
    archived_at: null, exercises: [mockRow(1, 'squat'), mockRow(2, 'row')] } };
let mockRead: 'ready' | 'loading' | 'failed' = 'ready';
jest.mock('../../../hooks/useWorkoutBuilder', () => {
  const read = (data: unknown) => ({ data: mockRead === 'ready' ? data : undefined, isLoading: mockRead === 'loading',
    isError: mockRead === 'failed', isRefetching: false, refetch: async () => ({}) });
  return { useMyWorkoutAssignment: () => read(mockWorkout), useMyWorkoutAssignments: () => read([mockWorkout]) };
});

import TutorialOverlay from '../../../components/tutorial/TutorialOverlay';
import { layout } from '../../../theme/tokens';
import ClientWorkoutViewerScreen from '../ClientWorkoutViewerScreen';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';
import YourWeeksScreen from '../workouts/YourWeeksScreen';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
const methods = require('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
const flat = (node: { props: { style?: unknown } } | null) => (StyleSheet.flatten(node?.props.style as ViewStyle) ?? {}) as ViewStyle;
const screenSize = Dimensions.get('screen');
const before = { window: Dimensions.get('window'), screen: screenSize };
const setPhone = (width: number, height: number, fontScale: number) => {
  jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(fontScale);
  Dimensions.set({ window: { width, height, scale: 2, fontScale }, screen: screenSize });
};
const tour = (status: string) => act(async () => {
  const tutorial = { ...useTutorialStore.getState().tutorial, status, stepIndex: TUTORIAL_STEPS.findIndex((x) => x.id === 'first_exercise'), gateIndex: 0 };
  useTutorialStore.setState({ tutorial: tutorial as never });
});
const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
const open = (route = 'WorkoutAssignmentDetail') => render(
  <SafeAreaInsetsContext.Provider value={INSETS}>
    <NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName={route}>
      <Stack.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} initialParams={{ assignmentId: 'a' }} />
      <Stack.Screen name="ClientWorkoutViewer" component={ClientWorkoutViewerScreen} />
      <Stack.Screen name="YourWeeks" component={YourWeeksScreen} />
    </Stack.Navigator></NavigationContainer>
    <TutorialOverlay tabs={['Home', 'WorkoutTab', 'Log', 'MoreTab']} onNavigate={jest.fn()} />
  </SafeAreaInsetsContext.Provider>,
);
beforeEach(() => { mockRead = 'ready'; });
afterEach(async () => {
  await cleanup();
  methods.measureInWindow.mockReset();
  Dimensions.set(before);
  useTutorialStore.setState(useTutorialStore.getInitialState(), true);
});

it.each([
  // Where the first exercise stands on the real page: with the title, and with Back alone (measured in the app's web build).
  ['375 by 667, text 100 percent', 375, 667, 1, 223, 126],
  ['375 by 667, text 130 percent', 375, 667, 1.3, 245, 130],
  ['360 by 640, text 100 percent', 360, 640, 1, 227, 130],
  ['360 by 640, text 130 percent', 360, 640, 1.3, 249, 134],
  ['390 by 844, text 100 percent', 390, 844, 1, 250, 157],
  ['390 by 844, text 130 percent', 390, 844, 1.3, 272, 157],
])('%s: a tour picked up again lights the first exercise where it stands now', async (_name, width, height, fontScale, withTitle, backAlone) => {
  setPhone(width, height, fontScale);
  await tour('paused');
  const view = await open();
  const standsAt = () => (view.queryByTestId('workout-masthead') ? withTitle : backAlone);
  methods.measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(24, standsAt(), 327, 127));
  // The phone: a layout event for a view that is new. The exercise keeps its place in its own parent either way.
  let known: unknown = null;
  const layoutPass = () => act(async () => {
    const target = view.getByTestId('assignment-block-A').parent as unknown as { props: { onLayout?: () => void } };
    if (target !== known) target.props.onLayout?.();
    known = target;
  });

  await layoutPass();
  expect(view.getByText('Upper body')).toBeTruthy();
  expect(useTutorialStore.getState().targets['first-exercise']?.y).toBe(withTitle);

  await tour('active'); // "Pick up the quick tour" on Home, while this page is still open under You
  await layoutPass();
  expect(useTutorialStore.getState().targets['first-exercise']?.y).toBe(standsAt());
});

describe("Roman's card in that step never lies over Back", () => {
  it.each([
    ['a planned workout that loads', 'WorkoutAssignmentDetail', 'loading'],
    ['a planned workout that did not load', 'WorkoutAssignmentDetail', 'failed'],
    ['Your workouts', 'ClientWorkoutViewer', 'ready'],
    ['Your weeks', 'YourWeeks', 'ready'],
    ['a planned workout whose long name pushes the exercise past the middle', 'WorkoutAssignmentDetail', 'ready'],
  ] as const)('%s: the card stands under the Back row', async (_name, route, read) => {
    setPhone(390, 844, 1);
    mockRead = read;
    await tour('active');
    const view = await open(route);
    if (route === 'WorkoutAssignmentDetail' && read === 'ready') {
      methods.measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(24, 440, 342, 127));
      await act(async () => { (view.getByTestId('assignment-block-A').parent as unknown as { props: { onLayout: () => void } }).props.onLayout(); });
    }
    expect(view.getByTestId('tutorial-step-count').props.children).toBe('Step 3 of 7');
    // Back is the first 44 pt of the bar, and the bar starts at the page's own top padding less the gap it rises over.
    const bar = view.getByTestId('workout-bar');
    expect(within(bar).getByRole('button', { name: 'Back' })).toBeTruthy();
    const backEnds = Number(flat(bar.parent).paddingTop) + Number(flat(bar).marginTop) + layout.touchMin;
    expect(backEnds).toBe(INSETS.top + 44);
    expect(flat(view.getByTestId('tutorial-card-wrap')).top).toBe(backEnds + 12);
  });
});
