/**
 * LINE-CLIPS-JOIN-M: the clip stands on the page before a workout and on the pages of a set, from the real screens in a real
 * navigator with the "Line by line" pages on: one player for all pages of an exercise, none behind the dots or on the last page,
 * and a tap opens "How to do it". Only the network, the phone's video part and the phone's storage are faked.
 */
import React from 'react';
import { Dimensions, StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { forgetPlayers, loads, players } from '../../../../../testSupport/fakeVideo';

let mockLine = true;
jest.mock('../lineSwitch', () => ({ get LINE_PAGES() { return mockLine; } }));
jest.mock('expo-video', () => jest.requireActual('../../../../../testSupport/fakeVideo').fakeVideo());
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: true, clientTutorial: false } }));
const mockUser = { id: 'client-line', role: 'client', coach_id: 'sam' };
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));
jest.mock('../../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'sam', name: 'Sam Rivera' }] }) }));
jest.mock('../../../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../../../../../components/share/ShareSheet', () => ({ __esModule: true, default: () => null, ShareLink: () => null }));
jest.mock('../../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: jest.fn(async () => null), saveActiveWorkoutSession: jest.fn(async () => undefined), clearActiveWorkoutSession: jest.fn(async () => undefined),
}));
jest.mock('../../../../../db/workoutDb', () => ({ getAllExercises: jest.fn(async () => []) }));
jest.mock('../../../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: jest.fn() }) }));
const mockWorkout = jest.fn();
jest.mock('../../../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { getMyAssignment: async () => ({ data: mockWorkout() }), completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: jest.fn(async () => []) },
}));
const mockRead = jest.fn();
jest.mock('../../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockRead(id) } }));
jest.mock('../../../../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) }, workoutApi: { getAll: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('../../../../../offline', () => ({
  queueWorkout: jest.fn(async () => ({ id: 'queued', alreadySynced: false })), settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined), triggerSync: jest.fn(async () => undefined), workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'denied' })), scheduleNotificationAsync: jest.fn(async () => 'rest'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined), SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

import ActiveWorkoutScreen from '../../../ActiveWorkoutScreen';
import WorkoutAssignmentDetailScreen from '../../../WorkoutAssignmentDetailScreen';
import { forgetFilms } from '../clipFilms';
import { lineWords } from '../lineWords';

const [SQUAT, ROW, NONE] = ['seed:legs-027', 'seed:pull-004', 'seed:legs-001'];
const NAMES: Record<string, string> = { [SQUAT]: 'Goblet Squat', [ROW]: 'Dumbbell Row', [NONE]: 'Back Squat' };
const link = (id: string) => (id === NONE ? null : `https://files.example/${id.replace('seed:', '')}.mp4?token=1`);
const row = (id: string, order: number, more: object = {}) => ({
  exercise_external_id: id, order, sets: 2, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 35, rest_seconds: 60, superset_group_id: null, notes: null, ...more,
});
const day = (...ids: string[]) => ({
  id: 'wed', workout_plan_id: 'p', client_id: 'client-line', assigned_by_coach_id: 'sam', scheduled_for: '2026-11-25T00:00:00.000Z', completed_at: null, skipped_at: null,
  post_rpe: null, post_notes: null, client_note: null, snapshot_source: true, roman_adjusted_sets: [], snapshot: { plan_name: 'Session A', plan_type: 'strength' },
  workout_plan: { id: 'p', name: 'Session A', type: 'strength', duration_estimate_minutes: 40, exercises: [] }, exercises: ids.map((id, i) => row(id, i + 1)),
});

const Tabs = createNativeStackNavigator<ParamListBase>();
const Train = createNativeStackNavigator<ParamListBase>();
const HowTo = () => <Text>How to do it</Text>;
const TrainStack = () => (
  <Train.Navigator screenOptions={{ headerShown: false }}>
    <Train.Screen name="WorkoutAssignmentDetail" component={WorkoutAssignmentDetailScreen} initialParams={{ assignmentId: 'wed' }} />
    <Train.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} />
    <Train.Screen name="ExerciseDetail" component={HowTo} />
  </Train.Navigator>
);
let nav = createNavigationContainerRef<ParamListBase>();
let client: QueryClient;
let clock = 1_900_000_000_000;

const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** The page before the workout. */
async function open(...ids: string[]) {
  mockWorkout.mockReturnValue(day(...ids));
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav}><Tabs.Navigator screenOptions={{ headerShown: false }}><Tabs.Screen name="WorkoutTab" component={TrainStack} /></Tabs.Navigator></NavigationContainer>
    </QueryClientProvider>,
  );
  await wait(50);
}
/** One tap, a second after what came before it: on the page in front, the last one drawn. */
async function tap(testID: string) {
  await wait(1000);
  await fireEvent.press(screen.getAllByTestId(testID, { includeHiddenElements: true }).at(-1)!);
  await wait(50);
}
const shown = (testID: string) => screen.queryAllByTestId(testID).length;
const pages = () => ['line-start', 'line-now', 'line-pair', 'line-rest', 'line-menu', 'line-list', 'line-done'].filter(shown).join();
/** The clip of the page in front: its exercise as a screen reader says it, and its player. */
const clip = () => {
  const [frame] = screen.queryAllByTestId('clip');
  if (!frame) return null;
  const [view] = screen.queryAllByTestId('clip-view', { includeHiddenElements: true });
  return { says: frame.props.accessibilityLabel as string, player: view?.props.player as unknown };
};
/** Its first picture stands there. */
async function pictured() {
  const [view] = screen.queryAllByTestId('clip-view', { includeHiddenElements: true });
  await act(async () => { (view.props.onFirstFrameRender as () => void)(); });
}
/** An answer about another exercise that the phone still has. */
const seenBefore = () => client.setQueryData(['exercises', 'by-id', 'seed:mob-009'], { id: 'seed:mob-009', video_url: link('seed:mob-009') });
const moving = () => players.filter((one) => one.playing);

beforeEach(() => {
  mockLine = true;
  const window = { width: 393, height: 852, scale: 3, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  clock += 86_400_000;
  jest.useFakeTimers({ now: clock });
  nav = createNavigationContainerRef<ParamListBase>();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockRead.mockReset().mockImplementation(async (id: string) => ({ data: { id, name: NAMES[id], video_url: link(id) } }));
  forgetPlayers();
  seenBefore(); // this phone knows that there are clips
});
afterEach(async () => { await cleanup(); forgetFilms(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('the page before a workout shows the clip of its first exercise, and it moves', async () => {
  await open(SQUAT, ROW);
  expect(pages()).toBe('line-start');
  expect(shown('line-clip')).toBe(1);
  await players[0].loaded();
  await pictured();
  expect(clip()).toEqual({ says: 'Goblet Squat, how it goes', player: players[0] });
  expect(players.map((one) => one.links)).toEqual([[link(SQUAT)]]);
  expect(moving()).toEqual([players[0]]);
});

it('a phone that has never seen a clip does not draw an empty frame to find out: the first one stands on the first set', async () => {
  client.clear();
  await open(SQUAT, ROW);
  expect([pages(), shown('line-clip')]).toEqual(['line-start', 0]);
  await players[0].loaded();
  expect(shown('line-clip')).toBe(0); // the words do not move
  await tap('line-button');
  expect([pages(), clip()?.player]).toEqual(['line-now', players[0]]);
  expect(loads).toEqual([link(SQUAT)]);
});

it('Start, the first set, its rest and the next set have one player: the clip is loaded once', async () => {
  await open(SQUAT, ROW);
  await players[0].loaded();
  await pictured();
  for (const page of ['line-now', 'line-rest', 'line-now', 'line-rest']) {
    await tap('line-button');
    expect(pages()).toBe(page);
    if (players.length > 1) break; // the rest after the last set: what comes next
    expect(clip()).toEqual({ says: 'Goblet Squat, how it goes', player: players[0] });
    await pictured();
    expect(moving()).toEqual([players[0]]);
  }
  expect(loads).toEqual([link(SQUAT)]);
  // On the rest after its last set stands the clip of what comes next, and the next page takes it over.
  expect(clip()!.says).toBe('Dumbbell Row, how it goes');
  await players[1].loaded();
  await pictured();
  expect(moving()).toEqual([players[1]]);
  await tap('line-button');
  expect([pages(), clip()]).toEqual(['line-now', { says: 'Dumbbell Row, how it goes', player: players[1] }]);
  expect(loads).toEqual([link(SQUAT), link(ROW)]);
});

it('with a clip the numbers are one line, without one they are large; the pages of both follow one another', async () => {
  await open(NONE, SQUAT);
  expect([shown('line-start'), shown('line-clip')]).toEqual([1, 0]);
  await tap('line-button');
  const size = () => StyleSheet.flatten(screen.getByText('35').props.style).fontSize as number;
  expect([pages(), shown('line-clip'), size() > 100]).toEqual(['line-now', 0, true]);
  await tap('line-button');
  await tap('line-button');
  await tap('line-button');
  expect([pages(), clip()?.says]).toEqual(['line-rest', 'Goblet Squat, how it goes']);
  await players[0].loaded();
  await pictured();
  await tap('line-button');
  expect([pages(), shown('line-clip'), size() > 100]).toEqual(['line-now', 1, false]);
});

/** What the server says about an exercise before the clips are put in, and when it does not answer. */
const before: Array<[string, () => Promise<unknown>]> = [
  ['says there is none', async () => ({ data: { video_url: null } })],
  ['is an older one that does not know of clips', async () => ({ data: {} })],
  ['does not know the exercise', async () => { throw Object.assign(new Error('HTTP 404'), { response: { status: 404 } }); }],
  ['is not reached', async () => { throw new Error('Network Error'); }],
];
it.each(before)('no clips yet, the server %s: a whole workout stands without one, with no empty frame at any moment', async (_what, answer) => {
  client.clear();
  mockRead.mockImplementation(answer);
  const frames: unknown[] = [];
  const look = () => frames.push(shown('line-clip'), clip(), players.length);
  await open(SQUAT, ROW);
  const seen = [pages()];
  for (let i = 0; i < 8; i += 1) {
    look(); // as it opens
    await wait(2000);
    look(); // and when an answer has had its time
    if (pages() === 'line-now') expect(StyleSheet.flatten(screen.getByText('35').props.style).fontSize).toBeGreaterThan(100); // the numbers take its place
    await tap('line-button');
    seen.push(pages());
  }
  look();
  expect(seen.join(' ')).toBe('line-start line-now line-rest line-now line-rest line-now line-rest line-now line-done');
  expect(frames).toEqual(Array.from({ length: 17 }, () => [0, null, 0]).flat());
});

it('behind the dots nothing plays; back on the set it goes on, with the same player', async () => {
  await open(SQUAT, ROW);
  await players[0].loaded();
  await pictured();
  await tap('line-button');
  await pictured();
  await tap('line-dots');
  expect([pages(), clip(), moving()]).toEqual(['line-menu', null, []]);
  await tap('line-cross');
  await pictured();
  expect([pages(), clip()?.player, moving()]).toEqual(['line-now', players[0], [players[0]]]);
  expect(loads).toEqual([link(SQUAT)]);
});

it.each([
  ['the dots', 'line-menu', async () => undefined, () => tap('line-cross'), 'line-rest'],
  ['the last page, opened early', 'line-done', async () => { await fireEvent.press(screen.getByText(lineWords.finish)); await wait(50); }, () => act(async () => nav.goBack()), 'line-now'],
])('a clip that has not shown its first picture yet does not run out of time behind %s: back from there it stands', async (_what, over, further, back, page) => {
  await open(SQUAT, ROW);
  await tap('line-button');
  await tap('line-button');
  await tap('line-dots'); // a second after the rest began
  await further();
  await wait(5000);
  expect(pages()).toBe(over);
  await players[0].loaded();
  await back();
  expect([pages(), shown('line-clip'), clip()?.player]).toEqual([page, 1, players[0]]);
  await pictured();
  expect(moving()).toEqual([players[0]]);
});

it('the last page has no clip, and nothing plays under it', async () => {
  await open(SQUAT);
  await players[0].loaded();
  await pictured();
  await tap('line-button');
  await tap('line-button');
  await tap('line-button');
  await pictured();
  expect(moving()).toEqual([players[0]]);
  await tap('line-button');
  expect([pages(), clip(), moving()]).toEqual(['line-done', null, []]);
});

it.each([['the page before a workout', 0], ['a set', 1], ['a rest', 2]])('a tap on the clip of %s opens "How to do it"; back, it goes on', async (_page, taps) => {
  await open(SQUAT, ROW);
  await players[0].loaded();
  for (let i = 0; i < taps; i += 1) await tap('line-button');
  await pictured();
  await tap('clip');
  expect(nav.getCurrentRoute()).toMatchObject({ name: 'ExerciseDetail', params: { idOrSlug: SQUAT } });
  expect(moving()).toEqual([]);
  await act(async () => nav.goBack());
  await wait(50);
  expect(moving()).toEqual([players[0]]);
  expect(loads).toEqual([link(SQUAT)]);
});

it('with the switch off, as it is in the code, no page asks for a clip', async () => {
  mockLine = false;
  await open(SQUAT, ROW);
  await tap('assignment-start');
  expect([nav.getCurrentRoute()?.name, players]).toEqual(['ActiveWorkout', []]);
});
