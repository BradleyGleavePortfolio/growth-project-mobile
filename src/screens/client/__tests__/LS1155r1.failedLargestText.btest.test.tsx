/**
 * LS-1155-r1 C2: "This workout did not load." at the largest text sizes of an iPhone.
 *
 * The page does not scroll and its words are centred, so words taller than the room run out at both ends. The green bar
 * takes 58 pt of that room. On a screen of 320 by 568 (an iPhone SE with Display Zoom) at 276 and 312 percent text the
 * first line then stands on the green and over Back, dark on dark, and "Try again" is cut by the tab bar (measured in the
 * app's web build: the title from 36 pt, the bar down to 90 pt; Try again to 534 pt, the tab bar from 505 pt). On main
 * the title is clear of any bar and Try again is whole.
 */
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { cleanup, render, within } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: {}, loading: false, bodyWeight: {} }) }));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignment: () => ({ data: undefined, isLoading: false, isError: true, isRefetching: false, refetch: async () => ({}) }),
}));

import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
type Host = { type: unknown; parent: Host | null };
const scrolls = (node: unknown) => {
  for (let n = node as Host | null; n; n = n.parent) if (n.type === 'RCTScrollView') return true;
  return false;
};
afterEach(async () => { await cleanup(); });

it('a workout that did not load: words taller than the page scroll under the green bar, and Try again can be reached', async () => {
  const view = await render(
    <NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} initialParams={{ assignmentId: 'a' }} />
    </Stack.Navigator></NavigationContainer>,
  );
  const bar = view.getByTestId('workout-bar');
  expect(within(bar).getByRole('button', { name: 'Back' })).toBeTruthy(); // Back stays put above what scrolls
  expect(scrolls(bar)).toBe(false);
  expect({ title: scrolls(view.getByText('This workout did not load.')), tryAgain: scrolls(view.getByTestId('assignment-retry')) })
    .toEqual({ title: true, tryAgain: true });
});
