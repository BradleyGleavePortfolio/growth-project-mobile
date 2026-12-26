jest.mock('../../screens/client/WorkoutHistoryEditScreen', () => jest.requireActual('../../screens/client/WorkoutHistoryEditScreen.lsmain'));
jest.mock('../../screens/client/ActiveWorkoutScreen', () => jest.requireActual('../../screens/client/ActiveWorkoutScreen.lsmain'));
/**
 * WORKOUT-C-2-M: what opens after Train is green at the top too: the live workout, the page of one exercise, Edit workout
 * and the coach's guidelines. The real ClientNavigator (real tabs and native stacks), the real pages and the real
 * status-bar band; the other pages are labels, and only transport and native storage are pretended.
 */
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
/** The clocks that are asked for, in the order they came: the phone shows the last one (react-native StatusBar, _propsStack). */
let mockClocks: string[][] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    const { createElement, useEffect } = require('react');
    useEffect(() => {
      const mine = [style];
      mockClocks.push(mine);
      return () => { mockClocks = mockClocks.filter((c) => c !== mine); };
    }, [style]);
    return createElement(require('react-native').Text, null, `icons-${style}`);
  },
}));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false, clientTutorial: false },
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

/** Where that band ends, 110 under the top of the screen, the page's own area begins (ScreenArea). */
const NO_SIGNAL = { phone: 'an iPhone under the band for no connection', frame: { x: 0, y: 110, width: 390, height: 734 }, insets: { top: 0, bottom: 34, left: 0, right: 0 } };
describe.each([...PHONES, NO_SIGNAL])('the live workout on $phone', (phone) => {
  it('its bar is the green of Train from the top edge: Leave workout, the clock in light figures, nothing else', async () => {
    const here = await logger(phone);
    const { view } = here;
    const bar = greenBar(here, phone.insets, 'Leave workout');
    const time = within(bar).getByLabelText(/^Workout time \d+:\d\d$/);
    expect(within(bar).getAllByText(/./)).toEqual([time]); // no title
    expect([flat(time).color, flat(time).fontVariant]).toEqual([INK, ['tabular-nums']]);
    // A straight lower edge with no rule.
    expect([flat(bar).borderBottomLeftRadius, flat(bar).borderBottomRightRadius, flat(bar).borderBottomWidth]).toEqual([undefined, undefined, undefined]);
    // "Block A of A" and "0 / 3 sets" stay on the sand under it and scroll.
    const scroll = view.getByTestId('active-workout-scroll');
    expect(within(scroll).getByTestId('live-block-line')).toBeTruthy();
    expect(within(scroll).getByTestId('live-set-count')).toBeTruthy();
    // No green lies behind the page, where a rest's foot on a small phone would let it out.
    expect(view.queryByTestId('workout-pull', { includeHiddenElements: true })).toBeNull();
  });
});

it('Leave workout asks the same question, and the clock of the phone is dark again on the page under it', async () => {
  const { view, clock, page } = await logger();
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
  await press(view, 'Leave workout');
  const [title, , buttons] = (Alert.alert as jest.Mock).mock.calls[0];
  expect([title, buttons.map((b: { text: string }) => b.text)]).toEqual(['Log this workout?', ['Keep training', 'Save for later', 'Finish and log']]);
  await act(async () => { buttons[1].onPress(); });
  expect([page(), clock()]).toEqual(['WorkoutMain', [STATUS_BAR_BONE, false]]);
});

it('a rest goes on while another tab is open, and that tab has its own top', async () => {
  const here = await logger();
  const { ref, view, clock, page } = here;
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
  expect(within(view.getByTestId('rest-timer')).getByText('1:30')).toBeTruthy();
  await act(async () => ref.navigate('MoreTab'));
  expect(clock()).toEqual([STATUS_BAR_BONE, false]);
  const later = Date.now() + 40_000;
  jest.spyOn(Date, 'now').mockImplementation(() => later);
  await act(async () => ref.navigate('WorkoutTab'));
  expect(page()).toBe('ActiveWorkout');
  greenBar(here, PHONES[0].insets, 'Leave workout');
  await waitFor(() => expect(within(view.getByTestId('rest-timer')).getByText('0:50')).toBeTruthy(), { timeout: 3000 });
});

describe('the sand sheet over the green workout', () => {
  const icons = () => mockClocks[mockClocks.length - 1]?.[0];
  const search = 'Search exercises...';
  const on = async (os: 'ios' | 'android', run: () => Promise<void>) => {
    const before = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    try { await run(); } finally { Object.defineProperty(Platform, 'OS', { configurable: true, value: before }); }
  };

  // Android gives the window of a sheet the clock of the page under it once, as it opens (ReactModalHostView.updateSystemAppearance).
  it.each([['Add exercise', 'Add exercise'], ['Swap Bench Press', 'Choose replacement']])('Android, %s: the clock is dark before the sheet opens, the sheet has its own sand under it, and after it the clock is light', async (door, title) => {
    const { view } = await logger();
    await on('android', async () => {
      expect(icons()).toBe('light');
      await act(async () => { fireEvent.press(view.queryByLabelText(door) ?? view.getByText(door)); });
      expect(icons()).toBe('dark');
      await waitFor(() => expect(view.getByPlaceholderText(search)).toBeTruthy());
      expect([icons(), view.getAllByText(title).length > 0]).toEqual(['dark', true]);
      const sheet = view.getByTestId('exercise-sheet');
      expect([flat(sheet).paddingTop, flat(sheet).paddingBottom, flat(sheet).backgroundColor]).toEqual([47, 34, sc.bgPrimary]);
      await press(view, 'Close');
      expect([icons(), view.queryByPlaceholderText(search)]).toEqual(['light', null]);
      await act(async () => { fireEvent.press(view.getByText('Add exercise')); });
      await press(view, 'Leave workout'); // the page is left before the sheet is there
    });
  });

  it('an iPhone keeps the green page behind the sheet: the clock stays light, and the sheet opens at once as it did', async () => {
    const { view } = await logger();
    await on('ios', async () => {
      await act(async () => { fireEvent.press(view.getByText('Add exercise')); });
      expect([icons(), !!view.getByPlaceholderText(search)]).toEqual(['light', true]);
      expect([flat(view.getByTestId('exercise-sheet')).paddingTop, flat(view.getByTestId('exercise-sheet')).paddingBottom]).toEqual([undefined, undefined]);
    });
  });
});

describe('the page of one exercise', () => {
  const GREEN_BAR = { backgroundColor: GREEN, color: INK, titleColor: INK, hideShadow: true, hidden: false, title: '' };

  it('stands over the running workout with the bar of Exercise Library, and after it the workout is where it was', async () => {
    const here = await logger();
    const { ref, view, clock, page, bar } = here;
    await act(async () => { fireEvent.changeText(view.getByTestId('set-weight-0-0'), '42.5'); });
    await act(async () => { fireEvent.press(view.getByTestId('set-done-0-2')); });
    await press(view, 'How to do Bench Press');
    await waitFor(() => expect(view.getByTestId('exercise-detail-screen')).toBeTruthy());
    expect(page()).toBe('ExerciseDetail');
    expect(bar()).toMatchObject(GREEN_BAR);
    expect(clock()).toEqual([GREEN, true]);
    // The play control stands on that green too.
    expect((view.getByTestId('exercise-detail-play') as unknown as Host).queryAll((n) => n.type === 'Ionicons')[0].props.color).toBe(INK);
    await act(async () => ref.goBack());
    expect(page()).toBe('ActiveWorkout');
    greenBar(here, PHONES[0].insets, 'Leave workout');
    expect(view.getByTestId('set-weight-0-0').props.value).toBe('42.5');
    expect(view.getByTestId('rest-timer')).toBeTruthy(); // its rest ran on
  });

  it.each<[string, () => Promise<unknown>, string]>([
    ['while it loads', () => new Promise(() => undefined), 'exercise-detail-loading'],
    ['with no details', () => Promise.reject({ response: { status: 404 } }), 'exercise-detail-missing'],
    ['when it did not load', () => Promise.reject(new Error('Network Error')), 'exercise-detail-error'],
  ])('%s: the same bar and the same light clock', async (_state, answer, testID) => {
    mockExercise = answer;
    const { view, train, clock, bar } = await app();
    await train('ExerciseDetail', { idOrSlug: 'bench-press' });
    await waitFor(() => expect(view.getByTestId(testID)).toBeTruthy());
    expect(bar()).toMatchObject(GREEN_BAR);
    expect(clock()).toEqual([GREEN, true]);
  });
});

describe('Edit workout', () => {
  const LOGGED = {
    id: 'w1', workout_name: 'Push A', notes: '',
    exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }],
  };
  const edit = async (phone = PHONES[0]) => {
    const here = await app(phone);
    await here.train('WorkoutHistoryEdit', { workout: JSON.stringify(LOGGED) });
    return here;
  };

  it.each(PHONES)('on $phone its bar is green, its words are light and Save changes is the one cream button', async (phone) => {
    const { view, clock } = await edit(phone);
    expect(clock()).toEqual([GREEN, true]);
    const top = view.getByTestId('workout-history-edit-top');
    expect([flat(top).backgroundColor, flat(top).paddingTop, flat(top).borderBottomWidth ?? 0]).toEqual([GREEN, phone.insets.top + layout.statusBarGap, 0]);
    expect(within(top).getAllByText(/./).map((t) => [t.children.join(''), flat(t).color])).toEqual([['Cancel', INK], ['Edit workout', INK], ['Save changes', GREEN]]);
    expect(flat(view.getByLabelText('Save workout changes')).backgroundColor).toBe(INK);
    expect(flat(view.getByLabelText('Cancel workout editing')).backgroundColor).toBeUndefined();
    // The page under it stays: its own ground, not the green.
    expect(flat((top as unknown as { parent: { props: object } }).parent).backgroundColor).toBe(sc.bgPrimary);
  });

  it.each([[390, 1], [360, 1], [320, 1], [390, 1.3], [320, 1.3], [375, 2]])('at %s wide with text of %s no word of its bar is cut or lies on another', async (width, fontScale) => {
    const size = { width, height: 667, scale: 3, fontScale };
    const before = Dimensions.get('window');
    Dimensions.set({ window: size, screen: size });
    const { view } = await edit();
    const find = (n: Part): Part | undefined => (n.props.testID === 'workout-history-edit-top' ? n : n.children?.flatMap((c) => (typeof c === 'string' ? [] : find(c) ?? []))[0]);
    const words = onPhone([find(view.toJSON() as unknown as Part)!], size).filter(({ part }) => part.type === 'Text');
    await act(async () => Dimensions.set({ window: before, screen: before }));
    expect(words.map((w) => w.part.children?.join('')).sort()).toEqual(['Cancel', 'Edit workout', 'Save changes']);
    for (const w of words) {
      expect([w.x >= 24, w.x + w.width <= width - 24, w.height < 16 * fontScale * 1.6]).toEqual([true, true, true]); // on one line each
      for (const o of words) if (o !== w) expect(o.x >= w.x + w.width || w.x >= o.x + o.width || o.y >= w.y + w.height || w.y >= o.y + o.height).toBe(true);
    }
  });

  const TODAY = ['Workout changes not saved', 'The entries stay on this screen. Check the connection, then tap Save changes again.'];
  const UPDATE = 'If an app update is waiting, install it, then send it again.';
  const GONE = 'This workout is no longer in your history. Remove it from this phone.';
  it.each<[string, unknown, string[]]>([
    ['the server refuses the numbers', { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: ['exercises.0.reps_per_set must be an array'], next_step: UPDATE } } },
      [REFUSAL_COPY.title, `${REFUSAL_COPY.invalid}\n\n${UPDATE}`]],
    ['the workout is gone from the server', { response: { status: 404, data: { code: 'WORKOUT_NOT_FOUND', message: 'Workout not found', next_step: GONE } } },
      [REFUSAL_COPY.title, `The server said:\n\u201cWorkout not found\u201d\n\n${GONE}`]],
    ['no answer comes', new Error('Network Error'), TODAY],
    ['an answer has no code', { response: { status: 500, data: { message: 'Internal server error' } } }, TODAY],
  ])('%s: the alert says so, and the entries stay', async (_why, failure, words) => {
    mockPut.mockRejectedValue(failure);
    const { view, page } = await edit();
    await act(async () => { fireEvent.changeText(view.getByLabelText('Set 1 weight in pounds'), '140'); });
    await act(async () => { fireEvent.changeText(view.getByLabelText('Workout notes'), 'Felt light'); });
    await press(view, 'Save workout changes');
    expect((Alert.alert as jest.Mock).mock.calls.map((c) => c.slice(0, 2))).toEqual([words]);
    expect(page()).toBe('WorkoutHistoryEdit');
    expect([view.getByLabelText('Set 1 weight in pounds').props.value, view.getByLabelText('Workout notes').props.value]).toEqual(['140', 'Felt light']);
    // Another tap sends the same again.
    await press(view, 'Save workout changes');
    expect(mockPut).toHaveBeenCalledTimes(2);
    expect(mockPut.mock.calls[1]).toEqual(mockPut.mock.calls[0]);
  });

  it.each<[string, unknown, number]>([
    ['the workout is gone: Train reads its list again, so its row goes by itself', { response: { status: 404, data: { code: 'WORKOUT_NOT_FOUND', message: 'Workout not found', next_step: GONE } } }, 1],
    ['the numbers were refused: the list is as it was', { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: 'x', next_step: UPDATE } } }, 0],
    ['no answer: the list is as it was', new Error('Network Error'), 0],
  ])('%s', async (_why, failure, reads) => {
    mockPut.mockRejectedValue(failure);
    const { view } = await edit();
    const again = jest.spyOn(qc, 'invalidateQueries');
    await press(view, 'Save workout changes');
    expect(again.mock.calls).toEqual(Array(reads).fill([{ queryKey: ['workouts'] }]));
  });
});

describe("the coach's guidelines", () => {
  const plan = Object.assign(new Error('402'), { response: { status: 402, data: { error: 'CLIENT_ENTITLEMENT_REQUIRED' } } });
  it.each<[string, () => Promise<unknown>, string | null]>([
    ['loading', () => new Promise(() => undefined), null],
    ['a text', async () => ({ data: { title: 'Training notes', description: 'Use a steady pace.' } }), 'Use a steady pace.'],
    ['none', async () => ({ data: null }), 'No guidelines yet'],
    ['could not load', () => Promise.reject(new Error('Network Error')), 'Could not load guidelines'],
    ['plan ended', () => Promise.reject(plan), 'Guidelines open with an active plan'],
  ])('%s: Back on the green, the serif title under it, then the page as it was', async (_state, answer, words) => {
    mockGuidelines.mockImplementation(answer);
    const here = await app();
    const { view, train, page } = here;
    await train('CoachGuidelines');
    if (words) await waitFor(() => expect(view.getByText(words)).toBeTruthy());
    else expect(view.getByTestId('placeholder-rows')).toBeTruthy();
    greenBar(here, PHONES[0].insets, 'Back');
    const mast = view.getByTestId('workout-masthead');
    expect(within(mast).getAllByText(/./).map((t) => t.children.join(''))).toEqual(['Coach guidelines']);
    const title = within(mast).getByRole('header');
    expect([flat(title).fontFamily, flat(title).color]).toEqual([typography.h1.fontFamily, INK]);
    expect(flat(mast.children[0] as never).backgroundColor).toBe(GREEN);
    if (words) expect(within(mast).queryByText(words)).toBeNull();
    await press(view, 'Back');
    expect(page()).toBe('WorkoutMain');
  });
});
