/** LO seat, growth-project-mobile#1321 round 1: the pages that stay today's have no tab bar under them with the switch on; what stands at their foot clears the phone's own bar (harness: lineStart.screen.test.tsx). */
import React from 'react';
import { BackHandler, Dimensions, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

let mockLine = true;
jest.mock('../lineSwitch', () => ({ get LINE_PAGES() { return mockLine; } }));
const mockNavigate = jest.fn();
const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigation = { navigate: (...a: unknown[]) => mockNavigate(...a), goBack: () => mockBack(), addListener: () => () => undefined, getParent: () => ({ navigate: (...a: unknown[]) => mockNavigate(...a) }) };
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
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../../../testSupport/phoneScreen';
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


const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const EDGES: Array<[string, number, number, number, number]> = [['a phone with a home line', 393, 852, 59, 34], ['Android with a gesture line', 412, 915, 24, 24], ['Android with three buttons', 412, 915, 24, 48]];
/** Two lines longer than the phone, so that its end is what a scroll shows last. */
const long = day([...EIGHT, ...[9, 10, 11, 12].map((order) => row(order))], { completed_at: '2026-11-25T10:00:00.000Z', post_rpe: 6 });
it.each(EDGES)('a workout that is done: its last line clears the foot of %s', async (_name, width, height, top, bottom) => {
  const window = { width, height, scale: 3, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  mockRead.mockImplementation(async () => ({ data: long }));
  view = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider></SafeAreaProvider>);
  await pass(50);
  const json = view.toJSON() as unknown as Part;
  const all = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale: 1, insets: { top, bottom, left: 0, right: 0 } });
  const area = all.find((one) => one.part.props.testID === 'assignment-detail-scroll')!;
  const content = all[all.indexOf(area) + 1];
  const texts = all.filter((one) => one.part.type === 'Text' && words(one.part));
  const last = texts[texts.length - 1];
  // Scrolled to its end: how far the last line stands over the edge of the glass.
  const over = content.y + content.height - last.y - last.height + (height - area.y - area.height);
  expect([words(last.part), over >= bottom, Math.round(over)]).toEqual([words(last.part), true, Math.round(over)]);
});

const FIVE: Array<[number, number, number, number, number]> = [[393, 852, 59, 34, 1], [440, 956, 62, 34, 1], [412, 915, 24, 48, 1], [360, 780, 24, 24, 1.3], [375, 667, 20, 0, 1.3]];
const laid = async (answer: unknown, [width, height, top, bottom, fontScale]: [number, number, number, number, number]) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  mockRead.mockImplementation(async () => ({ data: answer }));
  view = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider></SafeAreaProvider>);
  await pass(50);
  const json = view.toJSON() as unknown as Part;
  return onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
};
it.each(FIVE)('round 2, a workout without exercises on %s x %s: the name and Start stand where they stand with eight, nothing lies over another', async (...phone) => {
  const seen: Array<[number[], number[]]> = [];
  for (const exercises of [EIGHT, []]) {
    const all = await laid(day(exercises), phone);
    const at = (test: (one: (typeof all)[number]) => boolean) => { const one = all.find(test)!; return [one.x, one.y, one.width, one.height].map(Math.round); };
    seen.push([at((one) => one.part.type === 'Text' && words(one.part) === 'Session A'), at((one) => one.part.props.testID === 'line-button')]);
    const rows = all.filter((one) => one.part.type === 'Text' && words(one.part));
    rows.forEach((one, i) => { if (i) expect(one.y).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].height - 0.5); });
    await close();
  }
  expect(seen[1]).toEqual(seen[0]);
});
it('round 2, a workout without exercises: the dots open its empty list, and the cross leads back', async () => {
  await open(day([]));
  expect(lines()).toEqual(['Session A', NOTE, 'Sam', 'Start']);
  await tap('line-dots');
  expect(lines()).toEqual(['All exercises']);
  await tap('line-cross');
  expect(lines()).toEqual(['Session A', NOTE, 'Sam', 'Start']);
});
it.each([['gone', 404], ['did not load', undefined]])('round 2, %s: all its words stand on the glass, over three buttons', async (_name, status) => {
  const window = { width: 412, height: 915, scale: 3, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  mockRead.mockImplementation(async () => { throw Object.assign(new Error('no'), status ? { response: { status } } : {}); });
  view = await render(<SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 48, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 412, height: 915 } }}><QueryClientProvider client={queryClient}><WorkoutAssignmentDetailScreen /></QueryClientProvider></SafeAreaProvider>);
  await pass(20_000);
  const json = view.toJSON() as unknown as Part;
  const rows = onPhone(Array.isArray(json) ? json : [json], { width: 412, height: 915, fontScale: 1, insets: { top: 24, bottom: 48, left: 0, right: 0 } }).filter((one) => one.part.type === 'Text' && words(one.part));
  expect(rows.length).toBeGreaterThan(0);
  rows.forEach((one) => expect(one.y + one.height).toBeLessThanOrEqual(915 - 48));
});
