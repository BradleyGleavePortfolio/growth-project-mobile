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



it.each([[344, 1], [345, 1], [360, 1.06], [360, 1.07], [375, 1.12], [390, 1.19], [390, 1.2], [412, 1.28], [430, 1.35], [430, 1.36]])('LO: the bar of Edit workout just before and after it breaks, %s wide, text %s', async (width, fontScale) => {
  const size = { width, height: 800, scale: 2, fontScale };
  const before = Dimensions.get('window');
  Dimensions.set({ window: size, screen: size });
  const LOGGED = { id: 'w1', workout_name: 'Push A', notes: '', exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }] };
  const insets = { top: 20, bottom: 0, left: 0, right: 0 };
  const { view, train } = await app({ phone: 'edge', frame: { x: 0, y: 0, width, height: 800 }, insets });
  await train('WorkoutHistoryEdit', { workout: JSON.stringify(LOGGED) });
  const find = (n: Part): Part | undefined => (n.props.testID === 'workout-history-edit-top' ? n : n.children?.flatMap((c) => (typeof c === 'string' ? [] : find(c) ?? []))[0]);
  const words = onPhone([find(view.toJSON() as unknown as Part)!], { ...size, insets }).filter(({ part }) => part.type === 'Text');
  await act(async () => Dimensions.set({ window: before, screen: before }));
  expect(words).toHaveLength(3);
  for (const w of words) {
    expect([w.x >= 24, w.x + w.width <= width - 24, w.height < 16 * fontScale * 1.6]).toEqual([true, true, true]);
    for (const o of words) if (o !== w) expect(o.x >= w.x + w.width || w.x >= o.x + o.width || o.y >= w.y + w.height || w.y >= o.y + o.height).toBe(true);
  }
});
it('LO: with the sheet of Add exercise open, which icons the page asks of the phone', async () => {
  const { view } = await logger();
  await act(async () => { fireEvent.press(view.getByText('Add exercise')); });
  await waitFor(() => expect(view.getByPlaceholderText('Search exercises...')).toBeTruthy());
  // eslint-disable-next-line no-console
  console.log(`icons with the sheet open: light ${!!view.queryByText('icons-light', { includeHiddenElements: true })}, dark ${!!view.queryByText('icons-dark', { includeHiddenElements: true })}`);
});
void waitFor; void press; void greenBar; void Alert; void Text;
