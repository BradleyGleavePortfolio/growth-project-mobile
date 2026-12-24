/**
 * WORKOUT-C-M, fix round 1 (LS C2 and LO C2, test of LS-1155-r1): "This workout did not load." at the largest text sizes
 * of an iPhone. The words are centred; taller than the room, they ran out at both ends: over Back, dark on the green, and
 * under the tab bar (320 by 568 at 276 and 310 percent). So the page scrolls, and Back stays above what scrolls.
 */
import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { cleanup, render, within } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: {}, loading: false, bodyWeight: {} }) }));
let mockWhy: unknown = null;
jest.mock('../../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({ data: undefined, isLoading: false, isError: true, failureReason: mockWhy, isRefetching: false, refetch: async () => ({}) }),
}));

import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
type Host = { type: unknown; parent: Host | null; props: { contentContainerStyle?: unknown } };
const scrollOf = (node: unknown) => {
  for (let n = node as Host | null; n; n = n.parent) if (n.type === 'RCTScrollView') return n;
  return null;
};
afterEach(async () => { await cleanup(); mockWhy = null; });
const open = () => render(
  <NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} initialParams={{ assignmentId: 'a' }} />
  </Stack.Navigator></NavigationContainer>,
);

it('a workout that did not load: words taller than the page scroll under the green bar, and Try again can be reached', async () => {
  const view = await open();
  const bar = view.getByTestId('workout-bar');
  expect(within(bar).getByRole('button', { name: 'Back' })).toBeTruthy(); // Back stays put above what scrolls
  expect(scrollOf(bar)).toBeNull();
  expect({ title: !!scrollOf(view.getByText('This workout did not load.')), tryAgain: !!scrollOf(view.getByTestId('assignment-retry')) })
    .toEqual({ title: true, tryAgain: true });
  // Shorter words stay in the middle of the page, as they were.
  const content = StyleSheet.flatten(scrollOf(view.getByTestId('assignment-retry'))?.props.contentContainerStyle as ViewStyle);
  expect([content.flexGrow, content.justifyContent]).toEqual([1, 'center']);
});

it('a workout that is gone: its words scroll under the green bar too, and Back stays put', async () => {
  mockWhy = { response: { status: 404 } };
  const view = await open();
  const words = scrollOf(view.getByText('This workout is no longer on your plan.'));
  expect(words).not.toBeNull();
  const content = StyleSheet.flatten(words?.props.contentContainerStyle as ViewStyle);
  expect([content.flexGrow, content.justifyContent]).toEqual([1, 'center']);
  const bar = view.getByTestId('workout-bar');
  expect(within(bar).getByRole('button', { name: 'Back' })).toBeTruthy();
  expect(scrollOf(bar)).toBeNull();
});
