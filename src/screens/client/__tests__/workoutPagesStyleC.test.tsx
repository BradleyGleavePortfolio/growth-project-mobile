/**
 * WORKOUT-C-M: a planned workout, Your workouts and Your weeks have the Train tab's green top (C2_today's masthead) in
 * every state. The real screens over a start page in a real stack, with the real status-bar band, on an iPhone with a
 * notch and on a short phone with large text.
 */
import React from 'react';
import { Dimensions, PixelRatio, StyleSheet, Text, type TextStyle, type ViewStyle } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, cleanup, render, within } from '@testing-library/react-native';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../tutorial/tutorialStore';

jest.mock('../active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('@expo/vector-icons', () => ({ Ionicons: (p: Record<string, unknown>) => require('react').createElement('Ionicons', p) }));
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => require('react').createElement(require('react-native').Text, null, `icons-${style}`),
}));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true, null] }));
jest.mock('../../../ui/skeletons/Skeleton', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return { Skeleton: () => createElement(View), SkeletonScreen: ({ count }: { count: number }) => createElement(View, { testID: `placeholder-rows-${count}` }) };
});
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true } };
});
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => '2026-11-18' }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', role: 'client' }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
type Read = 'ready' | 'loading' | 'failed' | 'gone';
let mockRead: Read = 'ready';
let mockAssignments: Array<{ id: string }> = [];
jest.mock('../../../hooks/useApi', () => ({ useWorkouts: () => ({ data: [] }) }));
jest.mock('../../../hooks/useWorkoutBuilder', () => {
  const read = (data: unknown) => ({ data: mockRead === 'ready' ? data : undefined, isLoading: mockRead === 'loading',
    isError: mockRead === 'failed' || mockRead === 'gone', failureReason: mockRead === 'gone' ? { response: { status: 404 } } : null,
    isRefetching: false, refetch: async () => ({}) });
  return {
    useMyWorkoutAssignments: () => read(mockAssignments),
    useMyWorkoutAssignment: (id: string) => read(mockAssignments.find((x) => x.id === id)),
  };
});

import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { layout, lightTokens as sc, radius, typography } from '../../../theme/tokens';
import ClientWorkoutViewerScreen from '../ClientWorkoutViewerScreen';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';
import YourWeeksScreen from '../workouts/YourWeeksScreen';

type Flat = ViewStyle & TextStyle;
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as Flat) ?? {}) as Flat;
const GREEN = sc.surface.masthead;
const w = (id: string, day: string, done: boolean) => ({
  id, workout_plan_id: id, client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${day}T00:00:00.000Z`,
  completed_at: done ? `${day}T18:00:00.000Z` : null, skipped_at: null, post_rpe: done ? 7 : null, post_notes: null,
  workout_plan: { id, coach_id: 'coach', name: id, type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null,
    exercises: [{ id: 'r1', workout_plan_id: id, exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8,
      weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: 'Pause at the bottom' }] },
});

const DEVICES = [
  { device: '390 wide, text 100%', insets: { top: 47, bottom: 34, left: 0, right: 0 }, fontScale: 1 },
  { device: '320 wide, text 130%', insets: { top: 20, bottom: 0, left: 0, right: 0 }, fontScale: 1.3 },
];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Stack = createNativeStackNavigator<any>();
const Start = () => <Text>Start</Text>;
async function open(name: string, params?: object, { insets, fontScale } = DEVICES[0]) {
  jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(fontScale);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nav = createNavigationContainerRef<any>();
  const view = await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Start" component={Start} />
          <Stack.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} />
          <Stack.Screen name="ClientWorkoutViewer" component={ClientWorkoutViewerScreen} />
          <Stack.Screen name="YourWeeks" component={YourWeeksScreen} />
        </Stack.Navigator>
      </NavigationContainer>
      <StatusBarBand />
    </SafeAreaInsetsContext.Provider>,
  );
  const go = (step: () => void) => act(async () => { step(); });
  const band = () => [flat(view.getByTestId('status-bar-band')).backgroundColor, !!view.queryByText('icons-light')];
  expect(band()).toEqual([STATUS_BAR_BONE, false]);
  await go(() => nav.navigate(name, params));
  return { view, band, go, nav };
}

beforeEach(() => {
  mockRead = 'ready';
  mockAssignments = [w('Upper body', '2026-11-19', false), w('Lower body', '2026-11-16', true), w('Push day', '2026-11-03', true)];
});
afterEach(async () => { await cleanup(); });

/** name, route, params, read, no workouts, the words on the green in order (null: only the Back row). */
const STATES: Array<[string, string, object | undefined, Read, boolean, string[] | null]> = [
  ['a planned workout, open', 'WorkoutAssignmentDetail', { assignmentId: 'Upper body' }, 'ready', false, ['Strength · Thu, Nov 19', 'Upper body', 'About 30 min · 1 exercise']],
  ['a planned workout, completed', 'WorkoutAssignmentDetail', { assignmentId: 'Lower body' }, 'ready', false, ['Strength · Mon, Nov 16', 'Lower body', 'About 30 min · 1 exercise', 'Completed · RPE 7']],
  ['a planned workout, loading', 'WorkoutAssignmentDetail', { assignmentId: 'Upper body' }, 'loading', false, []],
  ['a planned workout that did not load', 'WorkoutAssignmentDetail', { assignmentId: 'Upper body' }, 'failed', false, null],
  ['a planned workout that is gone', 'WorkoutAssignmentDetail', { assignmentId: 'Upper body' }, 'gone', false, null],
  ['Your workouts', 'ClientWorkoutViewer', undefined, 'ready', false, ['Train', 'Your workouts']],
  ['Your workouts for one week', 'ClientWorkoutViewer', { week: '2026-11-02' }, 'ready', false, ['Nov 2 to 8', 'Your workouts']],
  ['Your workouts, loading', 'ClientWorkoutViewer', undefined, 'loading', false, ['Train', 'Your workouts']],
  ['Your workouts, failed', 'ClientWorkoutViewer', undefined, 'failed', false, ['Train', 'Your workouts']],
  ['Your workouts, empty', 'ClientWorkoutViewer', undefined, 'ready', true, ['Train', 'Your workouts']],
  ['Your weeks', 'YourWeeks', undefined, 'ready', false, ['Train', 'Your weeks']],
  ['Your weeks, loading', 'YourWeeks', undefined, 'loading', false, ['Train', 'Your weeks']],
  ['Your weeks, failed', 'YourWeeks', undefined, 'failed', false, ['Train', 'Your weeks']],
  ['Your weeks, empty', 'YourWeeks', undefined, 'ready', true, ['Train', 'Your weeks']],
];

describe.each(DEVICES)('at $device', (device) => {
  it.each(STATES)('%s: the green reaches the top edge, the status bar is light, Back and the words stand on it', async (_n, route, params, read, empty, words) => {
    mockRead = read;
    if (empty) mockAssignments = [];
    const { view, band, go, nav } = await open(route, params, device);
    expect(band()).toEqual([GREEN, true]);

    const bar = view.getByTestId('workout-bar');
    expect(flat(bar).backgroundColor).toBe(GREEN);
    // Screen's own gap under the status bar is green too: the bar rises over it.
    expect(flat(bar).marginTop).toBe(-layout.statusBarGap);
    // And the page itself starts under the status bar, so Back never slides under the clock (LO C3).
    expect(flat(bar.parent as never).paddingTop).toBe(device.insets.top + layout.statusBarGap);
    expect(within(bar).getByRole('button', { name: 'Back' })).toBeTruthy();
    // The status bar's strip is green from the page itself too: no cream there while the page slides in.
    const strip = flat(view.getByTestId('workout-inset', { includeHiddenElements: true }));
    expect([strip.bottom, strip.height, strip.backgroundColor]).toEqual(['100%', device.insets.top, GREEN]);

    if (words === null) {
      expect(view.queryByTestId('workout-masthead')).toBeNull();
      expect(flat(bar).borderBottomLeftRadius).toBe(radius.sheet);
      expect(view.getByText(read === 'gone' ? 'This workout is no longer on your plan.' : 'This workout did not load.')).toBeTruthy();
    } else {
      const mast = view.getByTestId('workout-masthead');
      const ground = flat(mast.children[0] as never);
      expect([ground.backgroundColor, ground.borderBottomLeftRadius, ground.borderBottomRightRadius]).toEqual([GREEN, radius.sheet, radius.sheet]);
      expect(flat(mast).marginHorizontal).toBe(-layout.gutter); // edge to edge inside the page's gutter
      expect(within(mast).queryAllByText(/./).map((t) => t.children.join(''))).toEqual(words);
      if (words.length) {
        const title = within(mast).getByRole('header');
        expect(title.children.join('')).toBe(words[1]);
        expect([flat(title).fontFamily, flat(title).fontSize, flat(title).color]).toEqual([typography.h1.fontFamily, typography.h1.fontSize, sc.textOnAccent]);
        for (const word of words.filter((x) => x !== words[1])) expect(flat(within(mast).getByText(word)).color).toBe(sc.textOnMastheadMuted);
      }
    }
    await go(() => nav.goBack());
    expect(band()).toEqual([STATUS_BAR_BONE, false]);
  });
});

it('a planned workout, loading: the five placeholder rows stand under the green top (LO C3)', async () => {
  mockRead = 'loading';
  const { view } = await open('WorkoutAssignmentDetail', { assignmentId: 'Upper body' });
  expect(view.getAllByTestId(/^(workout-masthead|placeholder-rows-.*)$/).map((n) => n.props.testID)).toEqual(['workout-masthead', 'placeholder-rows-5']);
});

it('Your weeks over Your workouts: the status bar stays green from one page to the next and back', async () => {
  const { band, go, nav } = await open('ClientWorkoutViewer');
  await go(() => nav.navigate('YourWeeks'));
  expect(band()).toEqual([GREEN, true]);
  await go(() => nav.navigate('ClientWorkoutViewer', { week: '2026-11-02' }));
  expect(band()).toEqual([GREEN, true]);
  await go(() => nav.goBack());
  expect(band()).toEqual([GREEN, true]);
  await go(() => nav.goBack());
  expect(band()).toEqual([GREEN, true]);
});

it.each([
  ['assignment-detail-scroll', 'WorkoutAssignmentDetail', { assignmentId: 'Upper body' }],
  ['assigned-workouts-scroll', 'ClientWorkoutViewer', undefined],
  ['your-weeks-scroll', 'YourWeeks', undefined],
])('%s: a pull shows green with a light spinner, never the page colour', async (id, route, params) => {
  const { view } = await open(route, params);
  const scroll = view.getByTestId(id);
  const hidden = { includeHiddenElements: true };
  const pull = view.getByTestId('workout-pull', hidden);
  expect([flat(pull).position, flat(pull).top, flat(pull).backgroundColor]).toEqual(['absolute', '100%', GREEN]);
  // Taller than any pull, and short enough that a bounce at the foot of the page never comes to it.
  const third = Dimensions.get('window').height / 3;
  expect(Number(flat(pull).height)).toBeGreaterThan(third * 0.8);
  expect(Number(flat(pull).height)).toBeLessThan(third);
  // It lies behind the page, so the page itself must be opaque.
  const drawn = view.getAllByTestId(/^(workout-pull|.*-scroll)$/, hidden).map((n) => n.props.testID);
  expect(drawn).toEqual(['workout-pull', id]);
  expect((StyleSheet.flatten(scroll.props.contentContainerStyle) as Flat).backgroundColor).toBe(sc.bgPrimary);
  expect(scroll.props.refreshControl.props.tintColor).toBe(sc.textOnAccent);
});

it('Your weeks: the This week card, of the same green, stands 24 pt under the top', async () => {
  const { view } = await open('YourWeeks');
  const gap = Number(flat(view.getByTestId('workout-masthead')).marginBottom) + Number(flat(view.getByTestId('week-card')).marginTop);
  expect(gap).toBe(24);
});

it('a planned workout of a later day: Start early (TRAIN-DONE) stays pinned under the page, outside what scrolls', async () => {
  const { view } = await open('WorkoutAssignmentDetail', { assignmentId: 'Upper body' }, DEVICES[1]);
  expect(within(view.getByTestId('assignment-detail-footer')).getByText('Start early')).toBeTruthy();
  expect(within(view.getByTestId('assignment-detail-scroll')).queryByText('Start early')).toBeNull();
  expect(within(view.getByTestId('assignment-detail-scroll')).getByText('Pause at the bottom')).toBeTruthy();
});

describe('the tour points at the first exercise of a planned workout', () => {
  const screen = Dimensions.get('screen');
  const size = (width: number, height: number, fontScale: number) => ({ window: { width, height, scale: 2, fontScale }, screen });
  const before = { window: Dimensions.get('window'), screen };
  const step = (id: string, gateIndex: number, status = 'active') => {
    const tutorial = { ...useTutorialStore.getState().tutorial, status, stepIndex: TUTORIAL_STEPS.findIndex((x) => x.id === id), gateIndex };
    useTutorialStore.setState({ tutorial: tutorial as never });
  };
  afterEach(() => { Dimensions.set(before); useTutorialStore.setState(useTutorialStore.getInitialState(), true); });

  it.each([
    ['a short phone', size(320, 568, 1), 'first_exercise', 0, 'active', true],
    ['a short phone, the step before (it opens the page)', size(320, 568, 1), 'plan', 1, 'active', true],
    ['a phone with a home button and large text', size(375, 667, 1.3), 'first_exercise', 0, 'active', true],
    ['a tall phone', size(390, 844, 1), 'first_exercise', 0, 'active', false],
    ['a tall phone with large text', size(390, 844, 1.3), 'first_exercise', 0, 'active', true],
    ['a short phone, the tour points elsewhere', size(320, 568, 1), 'plan', 0, 'active', false],
    ['a short phone, the tour is over', size(320, 568, 1), 'first_exercise', 0, 'completed', false],
  ])('%s: room for it (%#)', async (_n, dims, id, gate, status, alone) => {
    Dimensions.set(dims);
    step(id, gate, status);
    for (const read of ['loading', 'ready'] as Read[]) {
      mockRead = read;
      const { view, band } = await open('WorkoutAssignmentDetail', { assignmentId: 'Upper body' });
      expect(band()).toEqual([GREEN, true]);
      expect(within(view.getByTestId('workout-bar')).getByRole('button', { name: 'Back' })).toBeTruthy();
      expect(view.queryByTestId('workout-masthead') === null).toBe(alone);
      expect(flat(view.getByTestId('workout-bar')).borderBottomLeftRadius).toBe(alone ? radius.sheet : undefined);
      if (read === 'ready') expect(view.getByTestId('assignment-block-A')).toBeTruthy();
      await view.unmount();
    }
  });

  it('the title comes back when the step is done', async () => {
    Dimensions.set(size(320, 568, 1));
    step('first_exercise', 0);
    const { view, go } = await open('WorkoutAssignmentDetail', { assignmentId: 'Upper body' });
    expect(view.queryByText('Upper body')).toBeNull();
    await go(() => step('first_meal', 0));
    expect(view.getByText('Upper body')).toBeTruthy();
  });
});

// FIRST-WEEK-M: a workout of a ready program has one name on every page, its own.
it.each(['ClientWorkoutViewer', 'YourWeeks'])('%s names a workout of a ready program by its own name', async (route) => {
  const { featureFlags } = jest.requireMock('../../../config/featureFlags') as { featureFlags: { clientTrainV2: boolean } };
  const was = featureFlags.clientTrainV2;
  featureFlags.clientTrainV2 = true;
  const long = 'Week 1 · Steady Foundations · Session A';
  mockAssignments = [w(long, '2026-11-19', false)];
  const { view } = await open(route);
  expect(view.getByText('Session A')).toBeTruthy();
  expect(view.queryByText(long)).toBeNull();
  expect(view.getByLabelText(/^Open workout Session A/)).toBeTruthy();
  featureFlags.clientTrainV2 = was;
});
