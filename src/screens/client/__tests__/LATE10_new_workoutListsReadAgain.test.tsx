import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
/**
 * WORKOUT-C-M, fix round 1 (LS C3, test of LS-1155-r1): Your workouts and Your weeks stay open under the You tab. They are
 * read again when the client comes back to them, with one request; "No workouts assigned" is said only after a finished
 * read; what stands on the page stays while it is read, and when that read fails.
 * CLIENT-FRESH-READ-M, fix round 1 (tests of LS-1155-r2): the same when a page is opened; and a week whose workouts were
 * moved away while its page stood open.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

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
import { drawn } from '../../../testSupport/answers';
import YourWeeksScreen from '../workouts/YourWeeksScreen';

const assigned = (name: string, day: string) => ({ id: name, workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${day}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null,
  workout_plan: { id: 'p', coach_id: 'coach', name, type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
    exercises: [{ id: 'r1', workout_plan_id: 'p', exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135,
      rest_seconds: 90, superset_group_id: null, notes: null }] } });
const EMPTY = 'No workouts assigned';
const FAILED = 'Could not load your workouts. Pull to retry.';
let client: QueryClient;
/** A step, and the page after it: what was answered is drawn, a held read is still out. */
const settle = async (step: () => void) => { await act(async () => step()); await drawn(client); };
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
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, gcTime: Infinity } } });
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
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
const Menu = () => <Text>You menu</Text>;
const Lists = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="MoreIndex" component={Menu} />
    <Stack.Screen name="ClientWorkoutViewer" component={ClientWorkoutViewerScreen} />
    <Stack.Screen name="YourWeeks" component={YourWeeksScreen} />
  </Stack.Navigator>
);
/** The You menu in front, both pages one tap away; `phone`: the workouts on the phone, read `minutes` ago. */
async function openMenu(phone?: unknown[], minutes = 0) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nav = createNavigationContainerRef<any>();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, gcTime: Infinity } } });
  if (phone) client.setQueryData(['assignments', 'me'], phone, { updatedAt: Date.now() - minutes * 60_000 });
  const view = await render(<QueryClientProvider client={client}><NavigationContainer ref={nav}><Lists /></NavigationContainer></QueryClientProvider>);
  await waitFor(() => expect(nav.isReady()).toBe(true));
  return { view, go: (page: string, params?: object) => settle(() => nav.navigate(page, params)), back: () => settle(() => nav.goBack()) };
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

describe.each(['ClientWorkoutViewer', 'YourWeeks'])('%s, when it is opened', (page) => {
  it('a minute after an empty read: one read, and a workout assigned since then is there', async () => {
    const { view, go, back } = await openMenu();
    await go(page);
    await waitFor(() => expect(view.getByText(EMPTY)).toBeTruthy());
    await back();
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-19')]);
    await go(page);
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(view.getByText('Upper body')).toBeTruthy();
    expect(view.queryByText(EMPTY)).toBeNull();
  });

  it.each([['nothing', undefined, 0], ['workouts read a minute ago', 'Upper body', 1], ['workouts read an hour ago', 'Upper body', 60]])(
    'with %s on the phone: one request, no spinner, and what is there stays until the answer', async (_what, name, minutes) => {
      const next = held();
      mockList.mockReturnValue(next.read);
      const { view, go } = await openMenu(name ? [assigned(name, '2026-11-19')] : undefined, minutes);
      await go(page);
      await toFront();
      expect(mockList).toHaveBeenCalledTimes(1);
      expect(view.getByTestId(/^(assigned-workouts|your-weeks)-scroll$/).props.refreshControl.props.refreshing).toBe(false);
      expect(!!view.queryByText('Upper body')).toBe(!!name);
      expect(view.queryByText(EMPTY)).toBeNull();
      await next.answer([assigned('Lower body', '2026-11-20')]);
      expect(view.getByText('Lower body')).toBeTruthy();
    });

  it.each([['an earlier read failed too', 'before', 0], ['the read of the page itself fails', 'during', 6]])(
    'no connection, workouts on the phone (%s): the page opens with them and keeps them', async (_how, when, minutes) => {
      mockList.mockRejectedValue(new Error('no connection'));
      const { view, go } = await openMenu([assigned('Upper body', '2026-11-19')], minutes);
      if (when === 'before') await act(async () => { await client.fetchQuery({ queryKey: ['assignments', 'me'], queryFn: () => mockList(), staleTime: 0 }).catch(() => undefined); });
      await go(page);
      await settle(() => undefined);
      expect(view.getByText('Upper body')).toBeTruthy();
      expect(view.queryByText(FAILED)).toBeNull();
    });
});

describe('one week opened from Your weeks, its one workout moved to the next week meanwhile', () => {
  const SECOND = 'Assigned workouts appear here when available.';
  const openedWeek = async () => {
    mockList.mockResolvedValue([assigned('Upper body', '2026-11-26')]);
    const opened = await openMenu();
    await opened.go('YourWeeks');
    await fireEvent.press(await opened.view.findByTestId('coming-2026-11-23'));
    expect(await opened.view.findByRole('button', { name: 'Open workout Upper body' })).toBeTruthy();
    const next = held();
    mockList.mockReturnValue(next.read);
    await toFront();
    expect(opened.view.getByRole('button', { name: 'Open workout Upper body' })).toBeTruthy(); // it stays until the answer
    return { ...opened, next };
  };

  it('says that no workout is assigned, after the read only, and Back leads to Your weeks', async () => {
    const { view, next, back } = await openedWeek();
    await next.answer([assigned('Upper body', '2026-12-03')]);
    expect(view.queryByRole('button', { name: 'Open workout Upper body' })).toBeNull();
    expect([view.getByText(EMPTY), view.getByText(SECOND)]).toHaveLength(2);
    expect(view.queryByText(/Nothing planned/)).toBeNull();

    const again = held();
    mockList.mockReturnValue(again.read);
    await toFront();
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByText('Loading...')).toBeTruthy();
    await again.fail(); // that read did not finish: the page does not say what it does not know
    expect(view.queryByText(EMPTY)).toBeNull();
    expect(view.getByText(FAILED)).toBeTruthy();

    mockList.mockResolvedValue([assigned('Upper body', '2026-12-03')]);
    await toFront();
    expect(view.getByText(EMPTY)).toBeTruthy();
    const buttons = view.getAllByRole('button', { name: 'Back' });
    await fireEvent.press(buttons[buttons.length - 1]);
    expect(await view.findByTestId('coming-2026-11-30')).toBeTruthy();
    expect(view.queryByText(EMPTY)).toBeNull();
    await back();
    expect(view.getByText('You menu')).toBeTruthy();
  });
});
