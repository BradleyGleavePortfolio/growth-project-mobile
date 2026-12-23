/**
 * WORKOUT-C-M, fix round 1 (LS C3, test of LS-1155-r1): Your workouts and Your weeks stay open under the You tab. They are
 * read again when the client comes back to them, with one request; "No workouts assigned" is said only after a finished
 * read; what stands on the page stays while it is read, and when that read fails.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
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
/** The query library tells the page one tick after an answer. */
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = (step: () => void) => act(async () => { step(); await tick(); await tick(); });
/** An answer that comes when the test says so. */
function held() {
  let answer!: (rows: unknown[]) => void;
  let fail!: () => void;
  const read = new Promise<unknown[]>((ok, no) => { answer = ok; fail = () => no(new Error('no connection')); });
  return { read, answer: (rows: unknown[]) => settle(() => answer(rows)), fail: () => settle(fail) };
}
const Tab = createBottomTabNavigator();
const Other = () => <Text>Other tab</Text>;
async function open(Page: unknown) {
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
  await waitFor(() => expect(view.queryByText('Loading...')).toBeNull());
  const go = (tab: string) => settle(() => nav.navigate(tab));
  const refresh = () => view.getByTestId(/^(assigned-workouts|your-weeks)-scroll$/).props.refreshControl.props;
  return { view, away: () => go('Home'), back: () => go('You'), refresh, pull: () => settle(() => refresh().onRefresh()) };
}
let toFront: () => Promise<void>;
beforeEach(() => {
  mockList.mockReset().mockResolvedValue([]);
  const listeners = new Set<(state: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, f: (state: string) => void) => {
    listeners.add(f);
    return { remove: () => listeners.delete(f) };
  }) as never);
  toFront = () => settle(() => listeners.forEach((f) => f('active')));
});
afterEach(async () => { await cleanup(); });

describe.each([['Your workouts', ClientWorkoutViewerScreen], ['Your weeks', YourWeeksScreen]] as const)('%s', (_name, Page) => {
  it('a workout assigned while the client is on another tab is there on the way back', async () => {
    const { view, away, back } = await open(Page);
    expect(view.getByText(EMPTY)).toBeTruthy();
    await away();
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-19')]);
    await back();
    await waitFor(() => expect(view.queryByText(EMPTY)).toBeNull());
    expect(view.getByText('Upper body')).toBeTruthy();
  });

  it('nothing assigned yet: one request on each return, and the sentence is not said until it is answered', async () => {
    const { view, away, back, refresh } = await open(Page);
    expect(mockList).toHaveBeenCalledTimes(1);
    await away();
    expect(mockList).toHaveBeenCalledTimes(1);
    let next = held();
    mockList.mockReturnValue(next.read);
    await back();
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByText('Loading...')).toBeTruthy();
    expect(refresh().refreshing).toBe(false); // the spinner answers a pull only
    await toFront(); // the app comes to the front while that read runs: no second one
    expect(mockList).toHaveBeenCalledTimes(2);
    await next.answer([]);
    expect(view.getByText(EMPTY)).toBeTruthy();

    next = held();
    mockList.mockReturnValue(next.read);
    await toFront();
    expect(mockList).toHaveBeenCalledTimes(3);
    expect(view.queryByText(EMPTY)).toBeNull();
    await next.fail();
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByText(FAILED)).toBeTruthy();
  });

  it('what stands on the page stays while it is read again, and when that read fails', async () => {
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-19')]);
    const { view, away, back, refresh, pull } = await open(Page);
    await away();
    const next = held();
    mockList.mockReturnValue(next.read);
    await back();
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(view.getByText('Upper body')).toBeTruthy();
    expect(refresh().refreshing).toBe(false);
    await next.fail();
    expect(view.getByText('Upper body')).toBeTruthy();
    expect(view.queryByText(FAILED)).toBeNull();

    const pulled = held(); // a pull after that failure: "Could not load" waits for the pull's own answer
    mockList.mockReturnValue(pulled.read);
    await pull();
    expect(refresh().refreshing).toBe(true);
    expect(view.getByText('Upper body')).toBeTruthy();
    expect(view.queryByText(FAILED)).toBeNull();
    await pulled.answer([assigned('Lower body', '2026-11-20')]);
    expect(view.getByText('Lower body')).toBeTruthy();
  });

  it('a pull shows its spinner, and says so when it fails, also after a quiet read', async () => {
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-19')]);
    const { view, away, back, refresh, pull } = await open(Page);
    await away();
    await back();
    const next = held();
    mockList.mockReturnValue(next.read);
    await pull();
    expect(refresh().refreshing).toBe(true);
    expect(view.getByText('Upper body')).toBeTruthy();
    await next.fail();
    expect(refresh().refreshing).toBe(false);
    expect(view.getByText(FAILED)).toBeTruthy();
  });
});

it('Your workouts, nothing in these three weeks: that sentence waits for the read too', async () => {
  const NOTHING = 'Nothing planned in the next three weeks.';
  mockList.mockResolvedValue([assigned('Far away', '2027-01-12')]);
  const { view, away, back } = await open(ClientWorkoutViewerScreen);
  expect(view.getByText(NOTHING)).toBeTruthy();
  await away();
  const next = held();
  mockList.mockReturnValue(next.read);
  await back();
  expect(view.queryByText(NOTHING)).toBeNull();
  expect(view.getByRole('button', { name: 'Full program' })).toBeTruthy();
  await next.answer([assigned('Far away', '2027-01-12'), assigned('Upper body', '2026-11-19')]);
  expect(view.queryByText(NOTHING)).toBeNull();
  expect(view.getByText('Upper body')).toBeTruthy();
});
