/** LS round 1 attack on the green tops of WORKOUT-C-2-M, in the real navigator. */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Dimensions, Platform, StyleSheet, Text, type TextStyle, type ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';

const mockUser = { id: 'client-tops', role: 'client', coach_id: 'coach', profile: {} };
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active', openPlans: jest.fn(), messageCoach: jest.fn() }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: (p: Record<string, unknown>) => require('react').createElement('Ionicons', p) }));
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => require('react').createElement(require('react-native').Text, null, `icons-${style}`),
}));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false, clientTutorial: false, clientTrainV2: true },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: jest.fn() }) }));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn() } }));
let mockExercise: () => Promise<unknown>;
const mockGuidelines = jest.fn();
const mockPut = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    defaults: { baseURL: 'http://test.local/api' }, put: (...a: unknown[]) => mockPut(...a),
    get: (url: string) => (url.startsWith('/exercise-catalog/') ? mockExercise() : Promise.reject(new Error('offline'))),
  },
  workoutApi: { getAll: async () => ({ data: [] }) }, coachApi: { getMyGuidelines: () => mockGuidelines() },
}));
jest.mock('../../offline', () => ({
  queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(async () => undefined), releaseQueuedWorkout: jest.fn(async () => undefined),
  triggerSync: jest.fn(async () => undefined), workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../ui/skeletons/Skeleton', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return { Skeleton: () => createElement(View), SkeletonScreen: ({ testID = 'placeholder-rows' }: { testID?: string }) => createElement(View, { testID }) };
});
jest.mock('expo-video', () => ({
  useVideoPlayer: () => ({ loop: false, play: jest.fn(), addListener: () => ({ remove: () => undefined }) }), VideoView: 'VideoView',
}));
jest.mock('../../components/roman/RomanVoiceLogReadback', () => () => null);
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })), scheduleNotificationAsync: jest.fn(async () => 'rest-alert'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined), SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' }, setNotificationHandler: jest.fn(),
}));

const REAL = /\/(ActiveWorkoutScreen|ExerciseDetailScreen|WorkoutHistoryEditScreen|CoachGuidelinesScreen)$/;
const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const [, modulePath] of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (REAL.test(modulePath)) continue;
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));

import { REFUSAL_COPY } from '../../components/workout/RefusedWorkoutCard';
import { STATUS_BAR_BONE, StatusBarBand } from '../../components/StatusBarBand';
import { onPhone, type Part } from '../../testSupport/phoneScreen';
import { layout, lightTokens as sc, typography } from '../../theme/tokens';

const ClientNavigator = require('../ClientNavigator').default;

const GREEN = sc.surface.masthead;
const INK = sc.textOnAccent;
type Flat = ViewStyle & TextStyle;
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as Flat) ?? {}) as Flat;
type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
type View = Awaited<ReturnType<typeof render>>;

const PHONES = [
  { phone: 'an iPhone with a notch', frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  { phone: 'a short iPhone', frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
];
let qc: QueryClient;
async function app({ frame, insets } = PHONES[0]) {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame, insets }}>
      <QueryClientProvider client={qc}>
        <NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>
        <StatusBarBand />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  const train = (screen: string, params: object = {}) =>
    act(async () => ref.navigate('WorkoutTab', { screen, initial: false, pop: true, params: { ...params } }));
  /** What stands behind the phone's own clock, and whether the clock is light. */
  const clock = () => [flat(view.getByTestId('status-bar-band')).backgroundColor, !!view.queryByText('icons-light')];
  const page = () => ref.getCurrentRoute()?.name;
  /** What the native stack hands the phone for the bar of the page in front (coachForestBars.test.tsx). */
  const bar = () => (view.root as unknown as Host).queryAll((n) => n.props?.screenId === ref.getCurrentRoute()?.key)[0]
    .queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
  return { ref, view, train, clock, page, bar };
}
const press = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });

const COACH_DAY = {
  routineName: 'Monday upper', assignmentId: 'asg-monday',
  exercises: JSON.stringify([{ exerciseId: 'seed:push-011', exerciseName: 'Bench Press', sets: 3, reps: 10, restSec: 90, weightLbs: 40 }]),
};
const BENCH = {
  id: 'seed:push-011', slug: 'bench-press', name: 'Bench press', primaryMuscle: 'chest', category: 'chest', difficulty: '', secondaryMuscles: [],
  equipment: ['barbell'], instructions: ['Lie flat on the bench.'], playbackUrl: 'https://video.test/bench.m3u8', gifUrl: null,
};
async function logger(phone = PHONES[0]) {
  const here = await app(phone);
  await here.train('ActiveWorkout', COACH_DAY);
  await waitFor(() => expect(here.view.getByTestId('live-set-count')).toBeTruthy());
  return here;
}
/** The bar of a page of this file that draws its own: the green begins at the very top edge, under a light clock. */
function greenBar({ view, clock }: Awaited<ReturnType<typeof app>>, insets: { top: number }, back: string) {
  if (insets.top) expect(clock()).toEqual([GREEN, true]); // under the band for no connection that band stands there
  const bar = view.getByTestId('workout-bar');
  expect([flat(bar).backgroundColor, flat(bar).marginTop]).toEqual([GREEN, -layout.statusBarGap]);
  expect(flat((bar as unknown as { parent: { props: object } }).parent).paddingTop).toBe(insets.top + layout.statusBarGap);
  const strip = flat(view.getByTestId('workout-inset', { includeHiddenElements: true }));
  expect([strip.bottom, strip.height, strip.backgroundColor]).toEqual(['100%', insets.top, GREEN]);
  expect(within(bar).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([back]);
  return bar;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  mockExercise = async () => ({ data: BENCH });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });


void Dimensions; void REFUSAL_COPY; void onPhone; void typography; void layout;
const tickSet = (view: View, at = '0-0') => act(async () => { fireEvent.press(view.getByTestId(`set-done-${at}`)); });
const icons = (view: View) => view.queryAllByText(/^icons-/, { includeHiddenElements: true }).map((t) => t.children.join(''));

it('LS: the summary opens in a rest and closes again: green and light all the way, the rest is over, and the page after it is sand', async () => {
  const here = await logger();
  const { view, clock, ref, page } = here;
  await tickSet(view);
  expect(view.getByTestId('rest-timer')).toBeTruthy();
  await press(view, 'Finish workout');
  await waitFor(() => expect(view.getByTestId('workout-summary-c5')).toBeTruthy());
  expect(view.queryByTestId('workout-bar')).toBeNull();
  expect(clock()).toEqual([GREEN, true]);
  await act(async () => { fireEvent.press(view.getByTestId('summary-back')); });
  greenBar(here, PHONES[0].insets, 'Leave workout');
  expect(view.queryByTestId('rest-timer')).toBeNull();
  await act(async () => ref.navigate('MoreTab'));
  expect(clock()).toEqual([STATUS_BAR_BONE, false]);
  await act(async () => ref.navigate('WorkoutTab'));
  greenBar(here, PHONES[0].insets, 'Leave workout');
  await press(view, 'Leave workout');
  const buttons = (Alert.alert as jest.Mock).mock.calls.slice(-1)[0][2];
  await act(async () => { buttons.find((b: { text: string }) => b.text === 'Save for later').onPress(); });
  expect([page(), clock()]).toEqual(['WorkoutMain', [STATUS_BAR_BONE, false]]);
});

it('LS: the exercise page opened and closed three times, once left through another tab: no green is left behind', async () => {
  const here = await logger();
  const { view, clock, ref, page } = here;
  for (let i = 0; i < 3; i += 1) {
    await press(view, 'How to do Bench Press');
    await waitFor(() => expect(page()).toBe('ExerciseDetail'));
    expect(clock()).toEqual([GREEN, true]);
    if (i === 1) {
      await act(async () => ref.navigate('MoreTab'));
      expect(clock()).toEqual([STATUS_BAR_BONE, false]);
      await act(async () => ref.navigate('WorkoutTab'));
      expect(clock()).toEqual([GREEN, true]);
    }
    await act(async () => ref.goBack());
    expect(page()).toBe('ActiveWorkout');
    greenBar(here, PHONES[0].insets, 'Leave workout');
  }
  await act(async () => ref.navigate('MoreTab'));
  expect(clock()).toEqual([STATUS_BAR_BONE, false]);
});

describe('LS: Edit workout', () => {
  const LOGGED = { id: 'w1', workout_name: 'Push A', notes: '', exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }] };
  it('Cancel asks once something changed, also after a refused save; Keep editing keeps the page, Discard gives the sand top back', async () => {
    const { view, train, clock, page } = await app();
    await train('WorkoutHistoryEdit', { workout: JSON.stringify(LOGGED) });
    mockPut.mockRejectedValue({ response: { status: 404, data: { code: 'WORKOUT_NOT_FOUND', message: 'Workout not found', next_step: 'Gone.' } } });
    await act(async () => { fireEvent.changeText(view.getByLabelText('Set 1 weight in pounds'), '140'); });
    await press(view, 'Save workout changes');
    await press(view, 'Cancel workout editing');
    const last = (Alert.alert as jest.Mock).mock.calls.slice(-1)[0];
    expect(last[0]).toBe('Discard workout changes?');
    expect([page(), view.getByLabelText('Set 1 weight in pounds').props.value]).toEqual(['WorkoutHistoryEdit', '140']);
    await act(async () => { last[2][1].onPress(); });
    expect([page(), clock()]).toEqual(['WorkoutMain', [STATUS_BAR_BONE, false]]);
  });

  it.each<[string, unknown]>([
    ['401', { response: { status: 401, data: { message: 'Unauthorized' } } }], ['a page of a proxy', { response: { status: 502, data: '<html></html>' } }],
    ['a code with no next step', { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: ['x'] } } }], ['no body', { response: { status: 500 } }], ['nothing at all', undefined],
  ])('a failed save with %s: one alert, today\'s sentence, Save works again', async (_what, failure) => {
    const { view, train } = await app();
    await train('WorkoutHistoryEdit', { workout: JSON.stringify(LOGGED) });
    mockPut.mockRejectedValueOnce(failure);
    await press(view, 'Save workout changes');
    expect((Alert.alert as jest.Mock).mock.calls.map((c) => c[0])).toEqual(['Workout changes not saved']);
    expect(view.getByLabelText('Save workout changes').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
  });
});

/** Android only: React Native gives the window of a Modal the icons of the page under it (ReactModalHostView.kt, updateSystemAppearance). */
it('LS: on Android the phone\'s clock is dark over the sand sheet of Add exercise, and as the page has it after it', async () => {
  const before = Platform.OS;
  const { view } = await logger();
  try {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const page = icons(view).slice(-1); // nothing here is the app's own dark clock (App.tsx)
    await act(async () => { fireEvent.press(view.getByText('Add exercise')); });
    expect(view.getByPlaceholderText('Search exercises...')).toBeTruthy();
    expect(icons(view).slice(-1)).not.toEqual(['icons-light']); // light figures on sand cannot be read
    await press(view, 'Close');
    expect(icons(view).slice(-1)).toEqual(page);
  } finally { Object.defineProperty(Platform, 'OS', { configurable: true, value: before }); }
});
