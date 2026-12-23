/**
 * LS round 2 of growth-project-mobile#1155, tests that fail at 352e1515 (and on main): the tour's third step over a
 * workout left open and scrolled under You on a tall phone, and the same step seen on Home.
 */
import React from 'react';
import { Dimensions, PixelRatio } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, cleanup, render } from '@testing-library/react-native';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../tutorial/tutorialStore';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Svg: () => null, Path: () => null, Rect: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true } };
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
const mockWorkout = { id: 'a', workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: '2026-11-19T00:00:00.000Z', completed_at: null, skipped_at: null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'p', coach_id: 'coach', name: 'Upper body', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
    exercises: [{ id: 'r1', workout_plan_id: 'p', exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null }] } };
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignment: () => ({ data: mockWorkout, isLoading: false, isError: false, isRefetching: false, refetch: async () => ({}) }) }));
import TutorialOverlay from '../../../components/tutorial/TutorialOverlay';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
const methods = require('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
const screenSize = Dimensions.get('screen');
const before = { window: Dimensions.get('window'), screen: screenSize };
const tour = (status: string) => act(async () => {
  const tutorial = { ...useTutorialStore.getState().tutorial, status, stepIndex: TUTORIAL_STEPS.findIndex((x) => x.id === 'first_exercise'), gateIndex: 0 };
  useTutorialStore.setState({ tutorial: tutorial as never });
});
afterEach(async () => { await cleanup(); methods.measureInWindow.mockReset(); Dimensions.set(before); useTutorialStore.setState(useTutorialStore.getInitialState(), true); });

it('390 by 844, a page left scrolled by 138: the tour picked up again lights the first exercise where it stands now', async () => {
  jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(1);
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 }, screen: screenSize });
  await tour('paused');
  const view = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} initialParams={{ assignmentId: 'a' }} />
    </Stack.Navigator></NavigationContainer></SafeAreaInsetsContext.Provider>);
  let y = 370; // measured in the app's web build, a name of four lines
  methods.measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(24, y, 342, 71));
  let known: unknown = null; // the phone sends a layout event for a view that is new; a scroll sends none
  const layoutPass = () => act(async () => {
    const target = view.getByTestId('assignment-block-A').parent as unknown as { props: { onLayout?: () => void } };
    if (target !== known) target.props.onLayout?.();
    known = target;
  });
  await layoutPass();
  expect(useTutorialStore.getState().targets['first-exercise']?.y).toBe(370);
  y = 232; // the client scrolls, then goes to Home and taps "Pick up the quick tour"
  await tour('active');
  await layoutPass();
  expect(useTutorialStore.getState().targets['first-exercise']?.y).toBe(232);
});

it('the third step seen on Home, a workout left open under You: no light on a place of Home', async () => {
  await tour('active');
  await act(async () => { useTutorialStore.setState({ currentPath: ['Home', 'HomeMain'], targets: { 'first-exercise': { x: 24, y: 126, width: 327, height: 71 } } }); });
  const view = await render(<TutorialOverlay tabs={['Home', 'WorkoutTab', 'Log', 'MoreTab']} onNavigate={jest.fn()} />);
  expect(view.getByTestId('tutorial-step-count')).toBeTruthy();
  expect(view.queryByTestId('tutorial-spotlight', { includeHiddenElements: true })).toBeNull();
});
