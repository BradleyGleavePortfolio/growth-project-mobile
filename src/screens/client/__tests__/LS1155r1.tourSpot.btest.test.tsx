/**
 * LS-1155-r1 C1: the tour's light stays on the first exercise when the page under it changes its top.
 *
 * WORKOUT-C-M takes the title off a planned workout while the tour points at its first exercise on a short phone (or with
 * large text), so every exercise moves up by the height of the green top. TutorialTarget measures once, on layout, and a
 * phone sends no new layout event to a view whose own frame in its parent is the same (react-native
 * BaseViewEventEmitter.cpp, "If a particular frame was already dispatched to the JavaScript side, no other work is
 * required"). A client who skipped the tour, opened a workout, left it open under You and picked the tour up again on
 * Home sees the light 97 to 115 pt too low: on the second exercise (375 by 667 at 100 percent, 390 by 844 at 130). On
 * main the page does not change, so the light is right.
 */
import React from 'react';
import { Dimensions, PixelRatio } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, cleanup, render } from '@testing-library/react-native';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../tutorial/tutorialStore';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true } };
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat', row: 'Seated row' }, loading: false, bodyWeight: {} }) }));
const mockRow = (order: number, id: string) => ({ id: `r${order}`, workout_plan_id: 'p', exercise_external_id: id, order, sets: 3,
  reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null });
const mockWorkout = { id: 'a', workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: '2026-11-19T00:00:00.000Z',
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'p', coach_id: 'coach', name: 'Upper body', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '',
    archived_at: null, exercises: [mockRow(1, 'squat'), mockRow(2, 'row')] } };
jest.mock('../../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({ data: mockWorkout, isLoading: false, isError: false, isRefetching: false, refetch: async () => ({}) }),
}));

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
afterEach(async () => {
  await cleanup();
  methods.measureInWindow.mockReset();
  Dimensions.set(before);
  useTutorialStore.setState(useTutorialStore.getInitialState(), true);
});

it.each([
  // Where the first exercise stands on the real page: with the title, and with Back alone (measured in the app's web build).
  ['375 by 667, text 100 percent', { width: 375, height: 667, scale: 2, fontScale: 1 }, 223, 126],
  ['390 by 844, text 130 percent', { width: 390, height: 844, scale: 3, fontScale: 1.3 }, 272, 157],
  ['390 by 844, text 100 percent', { width: 390, height: 844, scale: 3, fontScale: 1 }, 250, 157],
])('%s: a tour picked up again lights the first exercise where it stands now', async (_name, window, withTitle, backAlone) => {
  jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(window.fontScale);
  Dimensions.set({ window, screen: screenSize });
  await tour('paused');
  const view = await render(
    <NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} initialParams={{ assignmentId: 'a' }} />
    </Stack.Navigator></NavigationContainer>,
  );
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
