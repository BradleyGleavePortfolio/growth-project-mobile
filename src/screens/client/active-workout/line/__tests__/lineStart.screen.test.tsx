/**
 * LINE-START-M: the page before a workout with the "Line by line" pages on: its words and their order, the list of all
 * exercises behind the dots, and today's page for every state the drawing does not have. The real screen over the app's own
 * query client, beside a pretend server (clientSeesChange.test.tsx's harness). Today is Wednesday 2026-11-25.
 */
import React from 'react';
import { BackHandler, Dimensions, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';

let mockLine = true;
jest.mock('../lineSwitch', () => ({ get LINE_PAGES() { return mockLine; } }));
const mockNavigate = jest.fn();
const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigation = { navigate: (...a: unknown[]) => mockNavigate(...a), goBack: () => mockBack(), isFocused: () => true, addListener: () => () => undefined, getParent: () => ({ navigate: (...a: unknown[]) => mockNavigate(...a) }) };
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => navigation,
    useRoute: () => ({ key: 'day', params: { assignmentId: 'wed' } }),
    useFocusEffect: (cb: () => void | (() => void)) => { R.useEffect(() => cb(), [cb]); },
  };
});
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { clientTrainV2: true, clientTutorial: false, romanChat: false } }));
const mockUser = { id: 'client-a', role: 'client', coach_id: 'sam' };
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockCoachless = false;
jest.mock('../../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
let mockCoaches: unknown = [];
jest.mock('../../../../../hooks/useCalendar', () => ({ useMyCoaches: (on: boolean) => ({ data: on ? mockCoaches : undefined }) }));
const mockRead = jest.fn();
jest.mock('../../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { getMyAssignment: () => mockRead() } }));
const mockName = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockName(id) } }));
jest.mock('../../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, CormorantGaramond_500Medium_Italic: 2, useFonts: () => [true] }));

import { QueryClientProvider } from '@tanstack/react-query';
import { featureFlags } from '../../../../../config/featureFlags';
import { queryClient } from '../../../../../services/queryClient';
import { saveActiveWorkoutSession } from '../../../../../storage/activeWorkoutSession';
import { TUTORIAL_STEPS } from '../../../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../../../tutorial/tutorialStore';
import { buildActiveWorkoutExercises } from '../../../../../utils/workout/buildActiveWorkout';
import { routineSessionExercises } from '../../../../../utils/workout/workoutLogging';
import WorkoutAssignmentDetailScreen from '../../../WorkoutAssignmentDetailScreen';

const flags = featureFlags as { clientTutorial: boolean };
type Extra = Record<string, unknown>;
// Numbers, as an imported plan has them: each name comes from the server or not at all.
const NAMES = ['wall slide', 'goblet squat', 'dumbbell row', 'push-up', 'romanian deadlift', 'side plank', 'lat pulldown', 'calf raise', 'walking lunge'];
const row = (order: number, extra: Extra = {}) => ({
  exercise_external_id: `900${order}`, order, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 35, rest_seconds: 60, superset_group_id: null, notes: null, ...extra,
});
const WALL = row(1, { sets: 1, reps_or_duration_seconds: 6, weight_lbs: null });
const EIGHT = [WALL, ...[2, 3, 4, 5, 6, 7, 8].map((order) => row(order))];
const NOTE = 'Take it easy on the shoulders today.';
const day = (exercises: unknown[], extra: Extra = {}, minutes: number | null = 40, name = 'Session A') => ({
  id: 'wed', workout_plan_id: 'p', client_id: 'client-a', assigned_by_coach_id: 'sam', scheduled_for: '2026-11-25T00:00:00.000Z',
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, client_note: NOTE, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: 'p', name, type: 'strength', duration_estimate_minutes: minutes, exercises: [] }, exercises, ...extra,
});
/** What the coach changed on the day, as the server says it. */
const told = (rows: unknown, extra: Extra = {}) => ({ coach_changes: { by: 'sam', note_by: null, rows, removed: [], ...extra } });
/** One day with everything a list can hold. */
const EVERYTHING = day([
  WALL,
  row(2, { superset_group_id: 'x', rest_seconds: 45, notes: 'Heels down.' }), row(3, { superset_group_id: 'x', rest_seconds: 90, sets: 4 }),
  row(4, { weight_lbs: null, rest_seconds: null, notes: 'RPE 2. Go slow.' }), row(5, { weight_lbs: 12.5, rest_seconds: 0 }),
  row(6, { unit: 'seconds', reps_or_duration_seconds: 40, weight_lbs: null, rest_seconds: 120, notes: 'SECONDS. Breathe slowly.' }), row(7),
], told([{ order: 2, was: { reps_or_duration_seconds: 12 } }, { order: 3, was: { sets: 3 } }, { order: 4, was: { exercise_external_id: '9008' } }, { order: 5, was: { rest_seconds: 60 } }, { order: 7, added: true }], { removed: ['9009'] }));

type Node = { type?: string; props?: Extra; children?: Array<Node | string> | null };
const texts = (n: Node | Node[] | string | null | undefined): string[] => (
  typeof n === 'string' ? [n] : Array.isArray(n) ? n.flatMap(texts) : !n ? [] : n.type === 'Text' ? [(n.children ?? []).flatMap(texts).join('')] : (n.children ?? []).flatMap(texts));
let view: Awaited<ReturnType<typeof render>>;
/** Every line on the screen from top to bottom, with a plain space for each hard one. */
const lines = () => texts(view.toJSON() as unknown as Node).map((line) => line.replace(/\u00a0/g, ' '));
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const open = async (answer: unknown) => {
  if (answer) mockRead.mockImplementation(async () => ({ data: answer }));
  view = await render(<QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider>);
  await pass(5);
};
const close = async () => { await cleanup(); queryClient.clear(); };
const tap = (testID: string) => act(async () => { fireEvent.press(view.getByTestId(testID)); jest.setSystemTime(Date.now() + 600); });
const setPhone = (width: number, height: number, fontScale = 1) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
};
let back: Array<() => boolean> = [];

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-11-25T12:00:00') });
  [mockLine, mockCoachless, mockCoaches, flags.clientTutorial] = [true, false, [{ coach_id: 'sam', name: 'Sam Rivera' }], false];
  mockNavigate.mockReset();
  mockBack.mockReset();
  mockRead.mockReset();
  mockName.mockReset().mockImplementation(async (id: string) => ({ data: { id, name: NAMES[Number(id) - 9001] } }));
  back = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_name, handler) => {
    back.push(handler as () => boolean);
    return { remove: () => { back = back.filter((one) => one !== handler); } } as ReturnType<typeof BackHandler.addEventListener>;
  });
  setPhone(393, 852);
  await AsyncStorage.clear();
});
afterEach(async () => { await close(); useTutorialStore.setState(useTutorialStore.getInitialState(), true); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('the words, from top to bottom', () => {
  it('as drawn, on dark green, and nothing else', async () => {
    await open(day(EIGHT));
    expect(lines()).toEqual(['Session A', '8 exercises, about 40 min', NOTE, 'Sam', 'Wall Slide, 6 times', 'Start']);
    expect(StyleSheet.flatten(view.getByTestId('line-start').props.style)).toMatchObject({ backgroundColor: '#1E2F25' });
    expect([view.getByRole('button', { name: 'Back' }), view.getByRole('button', { name: 'More' }), view.getByRole('button', { name: 'Start' })]).toHaveLength(3);
    await tap('line-back');
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  const only = (first: Extra, extra: Extra = {}, minutes: number | null = 40) => day([row(2, first), row(3)], extra, minutes);
  it.each<[string, unknown, string[]]>([
    ['no note: its place closes, and nobody signs', day(EIGHT, { client_note: '  ' }), ['Session A', '8 exercises, about 40 min', 'Wall Slide, 6 times', 'Start']],
    ['a note of a coach who is not the client\'s now is not signed', day(EIGHT, told([], { note_by: 'alex' })), ['Session A', '8 exercises, about 40 min', NOTE, 'Wall Slide, 6 times', 'Start']],
    ['a note keeps the lines the coach wrote', day(EIGHT, { client_note: ' Easy today.\nNo rush. ' }), ['Session A', '8 exercises, about 40 min', 'Easy today.\nNo rush.', 'Sam', 'Wall Slide, 6 times', 'Start']],
    ['no minutes: no guess', day(EIGHT, {}, null), ['Session A', '8 exercises', NOTE, 'Sam', 'Wall Slide, 6 times', 'Start']],
    ['one exercise', day([WALL], {}, 5), ['Session A', '1 exercise, about 5 min', NOTE, 'Sam', 'Wall Slide, 6 times', 'Start']],
    ['the coach changed the exercises of the day: the plan\'s minutes are not said', day(EIGHT, told([{ order: 8, added: true }])), ['Session A', '8 exercises', NOTE, 'Sam', 'Wall Slide, 6 times', 'Start']],
    ['a weight', only({}), ['Session A', '2 exercises, about 40 min', NOTE, 'Sam', 'Goblet Squat, 35 lb, 10 times', 'Start']],
    ['body weight', only({ weight_lbs: 0 }), ['Session A', '2 exercises, about 40 min', NOTE, 'Sam', 'Goblet Squat, 10 times', 'Start']],
    ['once', only({ weight_lbs: 225, reps_or_duration_seconds: 1 }), ['Session A', '2 exercises, about 40 min', NOTE, 'Sam', 'Goblet Squat, 225 lb, 1 time', 'Start']],
    ['seconds', only({ weight_lbs: null, unit: 'seconds', reps_or_duration_seconds: 40 }), ['Session A', '2 exercises, about 40 min', NOTE, 'Sam', 'Goblet Squat, 40 sec', 'Start']],
    ['a superset first: its first exercise', day([row(2, { superset_group_id: 'x' }), row(3, { superset_group_id: 'x' })]), ['Session A', '2 exercises, about 40 min', NOTE, 'Sam', 'Goblet Squat, 35 lb, 10 times', 'Start']],
    ['a name from sign-up is the workout\'s own part of it', day(EIGHT, {}, 40, 'Week 1 · Foundations · Session A'), ['Session A', '8 exercises, about 40 min', NOTE, 'Sam', 'Wall Slide, 6 times', 'Start']],
['no exercises yet: nothing of exercises or minutes', day([]), ['Session A', NOTE, 'Sam', 'Start']],
  ])('%s', async (_what, answer, words) => {
    await open(answer);
    expect(lines()).toEqual(words);
  });

  // TRAIN-DONE: the workout of another day is never started by mistake.
  it.each([
    ['2026-11-26', 'Planned for tomorrow, Thursday, Nov 26'],
    ['2026-11-29', 'Planned for Sunday, Nov 29'],
  ])('a workout of a later day says which, and its button starts it early: %s', async (date, words) => {
    await open(day(EIGHT, { scheduled_for: `${date}T00:00:00.000Z` }));
    expect(lines()).toEqual(['Session A', words, '8 exercises, about 40 min', NOTE, 'Sam', 'Wall Slide, 6 times', 'Start early']);
  });

  it('without a coach nothing speaks for one', async () => {
    mockCoachless = true;
    await open(day(EIGHT));
    expect(lines()).toEqual(['Session A', '8 exercises, about 40 min', 'Wall Slide, 6 times', 'Start']);
  });

  it('a screen reader hears the pounds and the times', async () => {
    await open(day([row(2), row(3)]));
    expect(view.getByLabelText('Goblet Squat, 35 pounds, 10 times')).toBeTruthy();
    expect(view.getByRole('header', { name: 'Session A' })).toBeTruthy();
  });

  it('while the names are read the button says so and starts nothing', async () => {
    mockName.mockReturnValue(new Promise(() => undefined));
    await open(day(EIGHT));
    expect(view.getByRole('button', { name: 'Loading exercise names' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    await pass(2100); // two seconds at most, then the words of the id stand
    expect(view.getByRole('button', { name: 'Start' })).toBeTruthy();
  });
});

describe('all exercises', () => {
  it.each(['line-dots', 'line-label'])('%s opens them; the cross and Android\'s Back close them, and Back then leaves', async (door) => {
    await open(day(EIGHT));
    expect(back).toHaveLength(0);
    await tap(door);
    expect(lines()[0]).toBe('All exercises');
    expect(view.getByRole('header', { name: 'All exercises' })).toBeTruthy();
    expect(view.queryByTestId('line-button')).toBeNull();
    expect(StyleSheet.flatten(view.getByTestId('line-start-list').props.style)).toMatchObject({ backgroundColor: '#FFFDF8' });
    await tap('line-cross');
    expect(lines()[0]).toBe('Session A');
    await tap(door);
    await act(async () => { expect(back[0]()).toBe(true); });
    expect(lines()[0]).toBe('Session A');
    expect(back).toHaveLength(0);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('they say word for word what today\'s page says: letters, sets, weight, rest, notes, the coach\'s changes, what was taken out', async () => {
    mockLine = false;
    await open(EVERYTHING);
    await pass(5);
    const today = lines();
    const said = view.queryAllByTestId(/^assignment-adjusted-/).map((mark) => mark.props.accessibilityLabel);
    await close();
    mockLine = true;
    await open(EVERYTHING);
    await pass(5);
    await tap('line-dots');
    const list = lines();
    // One set is "1 set" here; today's page says "1 sets".
    expect(list.slice(1)).toEqual(today.slice(today.indexOf('Exercises') + 1, today.indexOf('Start workout') < 0 ? undefined : today.indexOf('Start workout')).map((line) => line.replace(/^1 sets/, '1 set')));
    expect(list).toEqual(expect.arrayContaining([
      'A', 'Wall Slide', '1 set × 6 reps · rest 1:00', 'B', 'Goblet Squat + Dumbbell Row', 'Superset · 4 rounds · rest 1:30', '3 sets × 10 reps · 35 lb', 'Heels down.',
      'Changed by Sam · was 3 × 12', 'Changed by Sam · 4 sets, was 3', 'Changed by Sam · was Calf Raise', '3 sets × 10 reps · 12.5 lb · no rest', '3 sets × 40 sec · rest 2:00', 'Breathe slowly.', 'Added by Sam', 'Sam took out Walking Lunge.',
    ]));
    // Where there is no room a line turns after a dot, never inside a number.
    const facts = texts(view.toJSON() as unknown as Node).filter((line) => /^(\d+\s*sets?\s|Superset)|×/.test(line));
    expect([facts.length, facts.filter((line) => / ·|\d |rest | ×/.test(line))]).toEqual([9, []]);
    expect(list.filter((line) => /^[A-Z]$/.test(line))).toEqual(['A', 'B', 'C', 'D', 'E', 'F']); // a superset is one entry
    expect(said).toHaveLength(5);
    for (const words of said) expect(view.getByLabelText(String(words))).toBeTruthy();
  });
});

describe('a workout under way', () => {
  const started = async (before: unknown[]) => {
    const seeds = buildActiveWorkoutExercises({ exercises: before as never }).map((one) => ({ ...one, exerciseName: `Begun ${one.planOrder}` }));
    const exercisesJson = JSON.stringify(seeds);
    const sessionExercises = routineSessionExercises(exercisesJson);
    sessionExercises[0].sets[0].completed = true;
    await saveActiveWorkoutSession(mockUser.id, { routineName: 'Session A', exercisesJson, sessionExercises, startedAtMs: Date.now(), assignmentId: 'wed', idempotencyKey: 'k' });
  };

  it('the button says "Resume workout" and opens the saved sets', async () => {
    await started(EIGHT);
    await open(day(EIGHT));
    expect(lines().at(-1)).toBe('Resume workout');
    await tap('line-button');
    expect(mockNavigate.mock.calls[0]).toMatchObject(['WorkoutTab', { screen: 'ActiveWorkout', params: { assignmentId: 'wed', resume: true } }]);
  });

  it('the coach changed it since: what it began with, no note, no minutes, and the list says so first', async () => {
    await started([row(2), row(3)]);
    await open(day(EIGHT));
    expect(lines()).toEqual(['Session A', '2 exercises', 'Begun 2, 35 lb, 10 times', 'Resume workout']);
    await tap('line-dots');
    expect(lines().slice(0, 2)).toEqual(['All exercises', 'Sam changed this workout after you started. You finish it as it began.']);
  });
});

describe('what the drawing does not have is today\'s page', () => {
  const failed = (status?: number) => async () => { throw Object.assign(new Error('no'), status ? { response: { status } } : {}); };
  const STATES: Array<[string, () => void, string]> = [
    ['it loads', () => { mockRead.mockReturnValue(new Promise(() => undefined)); }, 'workout-bar'],
    ['the coach took it off', () => { mockRead.mockImplementation(failed(404)); }, 'assignment-gone'],
    ['it did not load', () => { mockRead.mockImplementation(failed()); }, 'assignment-retry'],
    ['it is done', () => { mockRead.mockImplementation(async () => ({ data: day(EIGHT, { completed_at: '2026-11-25T10:00:00.000Z', post_rpe: 6 }) })); }, 'assignment-detail'],
  ];
  it.each(STATES)('%s', async (_what, server, there) => {
    const drawn: string[] = [];
    for (mockLine of [false, true]) {
      server();
      await open(null);
      await pass(20_000);
      expect(view.getByTestId(there)).toBeTruthy();
      expect(view.queryByTestId('line-start')).toBeNull();
      // The foot aside: with no tab bar under it the page keeps clear of the phone's own buttons itself (below).
      drawn.push(JSON.stringify(view.toJSON(), (key, value) => (key === 'refreshControl' || key === 'paddingBottom' ? undefined : value)));
      await close();
    }
    expect(drawn[1]).toBe(drawn[0]);
  });

  it.each(STATES)('%s: no tab bar stands under it, so its end is clear of the three buttons of an Android phone', async (_what, server) => {
    const feet: number[] = [];
    for (mockLine of [false, true]) {
      server();
      view = await render(
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, bottom: 48, left: 0, right: 0 } }}>
          <QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider>
        </SafeAreaProvider>,
      );
      await pass(20_000);
      const drawn = JSON.stringify(view.toJSON(), (key, value) => (key === 'refreshControl' ? undefined : value));
      feet.push(Math.max(...[...drawn.matchAll(/"paddingBottom":([\d.]+)/g)].map((one) => Number(one[1]))));
      await close();
    }
    expect([feet[0] < 48, feet[1] >= 48]).toEqual([true, true]);
  });
});

it('a pull reads the workout again, and what is new stands there', async () => {
  await open(day(EIGHT));
  const reads = mockRead.mock.calls.length;
  mockRead.mockImplementation(async () => ({ data: day(EIGHT, { client_note: 'New words.' }) }));
  await act(async () => { view.getByTestId('line-middle').props.refreshControl.props.onRefresh(); });
  await pass(5);
  expect(mockRead).toHaveBeenCalledTimes(reads + 1);
  expect(lines()).toContain('New words.');
});

describe('the tour points at the first exercise', () => {
  const tour = (status: string) => act(async () => {
    const tutorial = { ...useTutorialStore.getState().tutorial, status, stepIndex: TUTORIAL_STEPS.findIndex((step) => step.id === 'first_exercise'), gateIndex: 0 };
    useTutorialStore.setState({ tutorial: tutorial as never });
  });
  const methods = require('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
  const light = () => useTutorialStore.getState().targets['first-exercise'];
  afterEach(() => { methods.measureInWindow.mockReset(); });

  it.each([['a phone with room keeps the title', 393, 852, 1, true], ['a short one shows the exercise alone', 375, 667, 1, false], ['so does large text', 393, 852, 1.3, false]])('%s; the note steps aside', async (_what, width, height, scale, title) => {
    flags.clientTutorial = true;
    setPhone(width, height, scale);
    methods.measureInWindow.mockImplementation((cb: (x: number, y: number, w: number, h: number) => void) => cb(24, 400, width - 48, 40));
    await tour('paused');
    await open(day(EIGHT));
    expect(lines()).toContain(NOTE);
    expect(light()).toBeFalsy();
    await tour('active');
    expect(lines()).toEqual([...(title ? ['Session A', '8 exercises, about 40 min'] : []), 'Wall Slide, 6 times', 'Start']);
    const boxes = view.root!.queryAll((node) => typeof node.props.onLayout === 'function' && node.props.collapsable === false);
    expect(boxes).toHaveLength(1);
    expect(StyleSheet.flatten(boxes[0].props.style)).toMatchObject({ position: 'absolute', left: 24, right: 24 });
    await act(async () => { boxes[0].props.onLayout(); });
    expect(light()).toMatchObject({ x: 24, y: 400 });
    await tour('paused');
    expect(light()).toBeFalsy();
    expect(lines()).toContain(NOTE);
  });
});
