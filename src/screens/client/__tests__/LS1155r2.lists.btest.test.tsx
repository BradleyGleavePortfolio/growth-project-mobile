/**
 * LS round 2 of growth-project-mobile#1155, tests that fail at 352e1515: Your workouts and Your weeks when the page is
 * opened (not: come back to) with workouts on the phone and no connection, when it is opened anew soon after a read,
 * and when the app comes to the front while a pull runs. With `{ readFirstFocus: true }` on useRefreshOnOpen in
 * workoutWeeks.tsx all are green but the one with the pull.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => '2026-11-18' }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
const mockList = jest.fn();
jest.mock('../../../api/workoutBuilderApi', () => ({
  ...jest.requireActual('../../../api/workoutBuilderApi'),
  workoutBuilderApi: { listMyAssignments: () => mockList() },
}));

import ClientWorkoutViewerScreen from '../ClientWorkoutViewerScreen';
import YourWeeksScreen from '../workouts/YourWeeksScreen';

const assigned = (name: string, day: string) => ({ id: name, workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${day}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'p', coach_id: 'coach', name, type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
    exercises: [{ id: 'r1', workout_plan_id: 'p', exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135,
      rest_seconds: 90, superset_group_id: null, notes: null }] } });
const EMPTY = 'No workouts assigned';
const FAILED = 'Could not load your workouts. Pull to retry.';
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = (step: () => void) => act(async () => { step(); await tick(); await tick(); });
function held() {
  let answer!: (rows: unknown[]) => void; let fail!: () => void;
  const read = new Promise<unknown[]>((ok, no) => { answer = ok; fail = () => no(new Error('no connection')); });
  return { read, answer: (rows: unknown[]) => settle(() => answer(rows)), fail: () => settle(fail) };
}
const Tab = createBottomTabNavigator();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
const Menu = () => <Text>Menu</Text>;
const You = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="MoreIndex" component={Menu} />
    <Stack.Screen name="ClientWorkoutViewer" component={ClientWorkoutViewerScreen} />
    <Stack.Screen name="YourWeeks" component={YourWeeksScreen} />
    <Stack.Screen name="WorkoutAssignmentDetail" component={Menu} />
  </Stack.Navigator>
);
let listeners: Set<(state: string) => void>;
beforeEach(() => {
  mockList.mockReset().mockResolvedValue([]);
  listeners = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, f: (s: string) => void) => { listeners.add(f); return { remove: () => listeners.delete(f) }; }) as never);
});
afterEach(async () => { await cleanup(); });
const toFront = () => settle(() => listeners.forEach((f) => f('active')));
async function openApp(client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, gcTime: Infinity } } })) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nav = createNavigationContainerRef<any>();
  const view = await render(
    <QueryClientProvider client={client}><NavigationContainer ref={nav}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="You" component={You} /><Tab.Screen name="Home" component={Menu} />
      </Tab.Navigator></NavigationContainer></QueryClientProvider>);
  await waitFor(() => expect(nav.isReady()).toBe(true));
  const go = (f: () => void) => settle(f);
  return { view, nav, client, go };
}
const PAGES = ['ClientWorkoutViewer', 'YourWeeks'] as const;

describe.each(PAGES)('%s', (page) => {
  it('opened anew a minute after an empty read: a workout assigned since then is there', async () => {
    const { view, nav, go } = await openApp();
    await go(() => nav.navigate('You', { screen: page }));
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    await go(() => nav.goBack());
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-19')]);
    await go(() => nav.navigate('You', { screen: page }));
    await settle(() => undefined);
    expect({ reads: mockList.mock.calls.length, says: !!view.queryByText(EMPTY) }).toEqual({ reads: 2, says: false });
  });

  it('a pull, and the app comes to the front while it runs: the pull still says that it failed', async () => {
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-19')]);
    const { view, nav, go } = await openApp();
    await go(() => nav.navigate('You', { screen: page }));
    const next = held(); mockList.mockReturnValue(next.read);
    const refresh = () => view.getByTestId(/^(assigned-workouts|your-weeks)-scroll$/).props.refreshControl.props;
    await settle(() => refresh().onRefresh());
    await toFront();
    expect({ spinner: refresh().refreshing, reads: mockList.mock.calls.length }).toEqual({ spinner: true, reads: 2 });
    await next.fail();
    expect(view.queryByText(FAILED)).toBeTruthy();
  });

  it.each([['Train read them, then that read failed again', 'before'], ['the read of the page itself fails', 'during']])('no connection, workouts on the phone (%s): the page opens with them', async (_n, when) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, gcTime: Infinity } } });
    client.setQueryData(['assignments', 'me'], [assigned('Upper body', '2026-11-19')], when === 'during' ? { updatedAt: Date.now() - 6 * 60_000 } : undefined);
    mockList.mockRejectedValue(new Error('no connection'));
    const { view, nav, go } = await openApp(client);
    if (when === 'before') await act(async () => { await client.fetchQuery({ queryKey: ['assignments', 'me'], queryFn: () => mockList(), staleTime: 0 }).catch(() => undefined); });
    await go(() => nav.navigate('You', { screen: page }));
    await settle(() => undefined);
    expect({ workout: !!view.queryByText('Upper body'), failed: !!view.queryByText(FAILED) }).toEqual({ workout: true, failed: false });
  });
});
