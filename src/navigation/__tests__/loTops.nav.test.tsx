import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Dimensions, StyleSheet, Text, type TextStyle, type ViewStyle } from 'react-native';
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
jest.mock('../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivers' }] }) }));
jest.mock('../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: [] }) }));
jest.mock('../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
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


it('LO: the summary over a running rest and back: green and a light clock all the way, the rest is over', async () => {
  const here = await logger();
  const { view, clock, page, ref } = here;
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
  expect(view.getByTestId('rest-timer')).toBeTruthy();
  await act(async () => { fireEvent.press(view.getByTestId('finish-workout')); });
  await waitFor(() => expect(view.getByTestId('workout-summary-c5')).toBeTruthy());
  expect(clock()).toEqual([GREEN, true]);
  expect([view.queryByTestId('workout-bar'), view.queryByTestId('rest-timer')]).toEqual([null, null]);
  await act(async () => { fireEvent.press(view.getByTestId('summary-back')); });
  await waitFor(() => expect(view.getByTestId('live-set-count')).toBeTruthy());
  greenBar(here, PHONES[0].insets, 'Leave workout');
  expect(view.queryByTestId('rest-timer')).toBeNull();
  // Two pages over it and away: every page gives its green back.
  await press(view, 'How to do Bench Press');
  expect([page(), clock()]).toEqual(['ExerciseDetail', [GREEN, true]]);
  await act(async () => ref.navigate('MoreTab'));
  expect(clock()).toEqual([STATUS_BAR_BONE, false]);
  await act(async () => ref.navigate('WorkoutTab'));
  expect(clock()).toEqual([GREEN, true]);
  await act(async () => ref.goBack());
  expect([page(), clock()]).toEqual(['ActiveWorkout', [GREEN, true]]);
});

it('LO: Edit workout after a refusal: Cancel still asks, Keep editing keeps, Discard goes, and the clock is dark again', async () => {
  const LOGGED = { id: 'w1', workout_name: 'Push A', notes: '', exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 2, weight_per_set: [135, 135], reps_per_set: [8, 8] }] };
  const { view, train, clock, page } = await app(PHONES[1]);
  await train('WorkoutHistoryEdit', { workout: JSON.stringify(LOGGED) });
  let answer: (e: unknown) => void = () => undefined;
  mockPut.mockImplementation(() => new Promise((_ok, no) => { answer = no; }));
  await act(async () => { fireEvent.changeText(view.getByLabelText('Set 2 reps'), '9'); });
  await press(view, 'Save workout changes');
  expect([view.getByLabelText('Save workout changes').props.accessibilityState, view.queryByText('Save changes')]).toEqual([expect.objectContaining({ busy: true, disabled: true }), null]);
  await press(view, 'Save workout changes');
  await press(view, 'Cancel workout editing');
  expect([mockPut.mock.calls.length, (Alert.alert as jest.Mock).mock.calls.length]).toEqual([1, 0]);
  await act(async () => { answer({ response: { status: 404, data: { code: 'WORKOUT_NOT_FOUND', message: 'Workout not found', next_step: 'This workout is no longer in your history. Remove it from this phone.' } } }); });
  expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Workout not saved');
  expect(view.getByText('Save changes')).toBeTruthy();
  await press(view, 'Cancel workout editing');
  const [title, , buttons] = (Alert.alert as jest.Mock).mock.calls[1];
  expect(title).toBe('Discard workout changes?');
  expect([page(), view.getByLabelText('Set 2 reps').props.value]).toEqual(['WorkoutHistoryEdit', '9']);
  await act(async () => { buttons[1].onPress(); });
  expect([page(), clock()]).toEqual(['WorkoutMain', [STATUS_BAR_BONE, false]]);
});

it.each([[375, 667, 1], [320, 568, 1], [320, 568, 1.3], [375, 667, 2]])('LO: Edit workout at %s by %s, text %s: under the bar two boxes are clear of a keyboard of 260', async (width, height, fontScale) => {
  const size = { width, height, scale: 2, fontScale };
  const before = Dimensions.get('window');
  Dimensions.set({ window: size, screen: size });
  const LOGGED = { id: 'w1', workout_name: 'Push A', notes: '', exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }] };
  const insets = { top: 20, bottom: 0, left: 0, right: 0 };
  const { view, train } = await app({ phone: 'small', frame: { x: 0, y: 0, width, height }, insets });
  await train('WorkoutHistoryEdit', { workout: JSON.stringify(LOGGED) });
  const find = (n: Part): Part | undefined => (n.props.testID === 'workout-history-edit-top' ? n : n.children?.flatMap((c) => (typeof c === 'string' ? [] : find(c) ?? []))[0]);
  const top = onPhone([find(view.toJSON() as unknown as Part)!], { ...size, insets }).filter(({ part }) => ['Cancel', 'Edit workout', 'Save changes'].includes(part.children?.join('') ?? '') || part.props.accessibilityLabel === 'Save workout changes').reduce((low, p) => ({ height: Math.max(low.height, p.y + p.height + 12) }), { height: 0 });
  await act(async () => Dimensions.set({ window: before, screen: before }));
  // eslint-disable-next-line no-console
  console.log(`edit bar ${width} at ${fontScale}: ${top.height}, room ${height - 260 - top.height}`);
  expect(height - 260 - top.height).toBeGreaterThan(2 * 44 * Math.max(1, fontScale * 0.8));
});
void Text;
