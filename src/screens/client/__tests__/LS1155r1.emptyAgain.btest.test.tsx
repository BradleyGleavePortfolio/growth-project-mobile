/**
 * LS-1155-r1 C3 (the same on main; WORKOUT-C-M changes no request): "No workouts assigned" on Your workouts and on Your
 * weeks stays after the coach has assigned one. Both pages stay mounted under the You tab and read again on a pull only.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => '2026-11-18' }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
let mockRows: unknown[] = [];
jest.mock('../../../api/workoutBuilderApi', () => ({
  ...jest.requireActual('../../../api/workoutBuilderApi'),
  workoutBuilderApi: { listMyAssignments: jest.fn(async () => mockRows) },
}));

import ClientWorkoutViewerScreen from '../ClientWorkoutViewerScreen';
import YourWeeksScreen from '../workouts/YourWeeksScreen';

const assigned = { id: 'a', workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: '2026-11-19T00:00:00.000Z',
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'p', coach_id: 'coach', name: 'Upper body', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
    exercises: [{ id: 'r1', workout_plan_id: 'p', exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135,
      rest_seconds: 90, superset_group_id: null, notes: null }] } };
const Tab = createBottomTabNavigator();
const Other = () => <Text>Other tab</Text>;
afterEach(async () => { await cleanup(); mockRows = []; });

it.each([['Your workouts', ClientWorkoutViewerScreen], ['Your weeks', YourWeeksScreen]] as const)(
  '%s: a workout assigned while the client is on another tab is there on the way back', async (_name, Page) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = createNavigationContainerRef<any>();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, gcTime: Infinity } } });
    const view = await render(
      <QueryClientProvider client={client}><NavigationContainer ref={nav}>
        <Tab.Navigator screenOptions={{ headerShown: false }}>
          <Tab.Screen name="You" component={Page as React.ComponentType} />
          <Tab.Screen name="Home" component={Other} />
        </Tab.Navigator>
      </NavigationContainer></QueryClientProvider>,
    );
    expect(await view.findByText('No workouts assigned')).toBeTruthy();
    await act(async () => { nav.navigate('Home'); });
    mockRows = [assigned];
    await act(async () => { nav.navigate('You'); });
    await waitFor(() => expect(view.queryByText('No workouts assigned')).toBeNull());
    expect(view.getByText('Upper body')).toBeTruthy();
    client.clear();
  });
