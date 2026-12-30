/**
 * LOGGER-WEEK-ONE-M: "Save for later" on the leave question, and one workout at a time in the logger. The real
 * ClientNavigator (real tabs and native stacks), the real live workout, the real saved session and the real "Workout in
 * progress" card on Train; other pages are shallow (trainRootReturn.test.tsx's harness). A mocked navigator cannot show a
 * second question, because its goBack never fires beforeRemove.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer, type NavigationState, type ParamListBase } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { bucketDateLocal } from '../../utils/date';

const mockUser = { id: 'client-save-later', role: 'client', coach_id: 'coach', profile: {} };
jest.mock('../../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, communityTab: true, romanChat: false, clientTutorial: false },
}));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
const mockMutate = jest.fn();
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: mockMutate }) }));
jest.mock('../../db/workoutDb', () => ({
  getAllExercises: async () => [{ id: 'seed:legs-004', name: 'Leg Press', muscle: 'legs', equipment: 'Machine' }],
}));
jest.mock('../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn() } }));
jest.mock('../../services/api', () => ({
  __esModule: true, default: { get: () => Promise.reject(new Error('offline')) }, workoutApi: { getAll: async () => ({ data: [] }) },
}));
const mockQueue = jest.fn();
jest.mock('../../offline', () => ({
  queueWorkout: (...a: unknown[]) => mockQueue(...a), settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined), triggerSync: jest.fn(async () => undefined),
  countQueuedWorkouts: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
  workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../components/roman/RomanVoiceLogReadback', () => () => null);
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (screen: unknown) => screen }));
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
const mockHeavy = jest.fn();
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: () => mockHeavy(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));
const mockSchedule = jest.fn(async () => 'rest-alert');
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  scheduleNotificationAsync: () => mockSchedule(),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
  setNotificationHandler: jest.fn(),
}));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  if (modulePath.endsWith('/ActiveWorkoutScreen') || modulePath.endsWith('/client/WorkoutScreen')) continue;
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));
// Train's root: only its "Workout in progress" card, the real one.
jest.doMock('../../screens/client/WorkoutScreen', () => ({ __esModule: true, default: function Train() {
  const Cards = require('../../components/workout/WorkoutSyncCards').default;
  return <Cards userId={mockUser.id} />;
} }));
const ClientNavigator = require('../ClientNavigator').default;

const COACH_DAY = {
  routineName: 'Monday upper', assignmentId: 'asg-monday',
  exercises: JSON.stringify([
    { exerciseId: 'seed:push-011', exerciseName: 'Dumbbell Bench Press', sets: 3, reps: 10, restSec: 90, weightLbs: 40 },
  ]),
};
type Ref = ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
type View = Awaited<ReturnType<typeof render>>;
type Button = { text: string; onPress?: () => void };
const questions = () => (Alert.alert as jest.Mock).mock.calls.filter((c) => c[0] === 'Log this workout?') as Array<[string, string, Button[]]>;
const answer = (text: string) => act(async () => {
  const button = questions().at(-1)![2].find((b) => b.text === text);
  if (!button) throw new Error(`no answer "${text}"`);
  button.onPress!();
});
const focusedTab = (ref: Ref) => ref.getRootState().routes[ref.getRootState().index].name;
const trainStack = (ref: Ref) =>
  (ref.getRootState().routes.find((r) => r.name === 'WorkoutTab')?.state as NavigationState | undefined)?.routes.map((r) => r.name);
const saved = async () => JSON.parse((await AsyncStorage.getItem(`active_workout_session:${mockUser.id}`)) ?? 'null');

async function openLogger(ref: Ref, view: View, params: object = COACH_DAY) {
  // As WorkoutAssignmentDetailScreen's Start does: every tap hands over new params.
  await act(async () => ref.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, pop: true, params: { ...params } }));
  await waitFor(() => expect(view.getByTestId('live-set-count')).toBeTruthy());
}
/** The logger just opened, nothing entered. */
async function started(params: object = COACH_DAY) {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  await openLogger(ref, view, params);
  return { ref, view };
}
const press = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });
const tap = (view: View, testID: string) => act(async () => { fireEvent.press(view.getByTestId(testID)); });
const note = (view: View, text: string) => act(async () => { fireEvent.changeText(view.getByLabelText('Workout notes'), text); });
/** The app goes to the background: what is pending is written at once. */
const writtenNow = () => act(async () => { [...appListeners].forEach((l) => l('background')); });
/** Only the clock is held, every timer runs: a workout is saved on the day it began and O1 reads the phone's day at the
 * end, so a run that crossed midnight between the two failed it (12-23 and 12-24). */
const HELD = Date.now();
const holdClock = () => jest.useFakeTimers({ now: HELD, doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate',
  'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
const hoursLater = (n: number) => jest.spyOn(Date, 'now').mockImplementation(() => HELD + n * 3_600_000);
async function finish(view: View) {
  await tap(view, 'finish-workout');
  const ask = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Finish workout?');
  await act(async () => { await ask[2].find((b: Button) => b.text === 'Finish').onPress(); });
}
/** What Finish put on its way to the coach. */
const sent = () => {
  const { payload, assignment } = mockQueue.mock.calls[0][0];
  return { name: payload.workout_name, assignment: assignment.assignmentId, date: payload.date,
    exercises: payload.exercises.map((e: { exercise_name: string }) => e.exercise_name) };
};
async function train() {
  const { ref, view } = await started();
  await note(view, 'Left shoulder tight');
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
  await act(async () => { fireEvent.changeText(view.getByTestId('set-weight-0-1'), '42.5'); });
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-1')); });
  expect(view.getByText('2 / 3 sets')).toBeTruthy();
  return { ref, view };
}
async function expectWhole(view: View) {
  await waitFor(() => expect(view.getByText('2 / 3 sets')).toBeTruthy());
  expect(view.getByLabelText('Set 1, 40 pounds, 10 reps. Change the numbers')).toBeTruthy();
  expect(view.getByLabelText('Set 2, 42.5 pounds, 10 reps. Change the numbers')).toBeTruthy();
  expect(view.getByLabelText('Workout notes').props.value).toBe('Left shoulder tight');
}

let appListeners: Array<(state: AppStateStatus) => void> = [];
beforeEach(async () => {
  jest.clearAllMocks();
  holdClock();
  await AsyncStorage.clear();
  mockQueue.mockResolvedValue({ id: 'queued', alreadySynced: false });
  appListeners = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appListeners.push(listener);
    return { remove: () => { appListeners = appListeners.filter((l) => l !== listener); } } as never;
  });
});
afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const WAYS: Array<[string, (ref: Ref, view: View) => void]> = [
  ['the Back arrow', (_ref, view) => { fireEvent.press(view.getByLabelText('Leave workout')); }],
  ['the Android back button', (ref) => { ref.goBack(); }],
];

it.each(WAYS)('L1: Save for later from %s asks once, closes the logger, and the workout opens again whole', async (_name, back) => {
  const { ref, view } = await train();
  await act(async () => { back(ref, view); });
  expect(questions()).toHaveLength(1);
  expect(questions()[0][2].map((b) => b.text)).toEqual(['Keep training', 'Save for later', 'Finish and log']);
  await answer('Save for later'); // within half a second of the last tick: nothing waits for the autosave
  expect(questions()).toHaveLength(1);
  expect(trainStack(ref)).toEqual(['WorkoutMain']);
  expect((await saved()).sessionExercises[0].sets.map((s: { weight: number; completed: boolean }) => [s.weight, s.completed]))
    .toEqual([[40, true], [42.5, true], [40, false]]);
  expect(mockMutate).not.toHaveBeenCalled();
  expect(mockQueue).not.toHaveBeenCalled();
  // From the same coach's workout, and from another door (Quick Workout): the saved one comes back.
  await openLogger(ref, view);
  await expectWhole(view);
  await act(async () => { back(ref, view); });
  await answer('Save for later');
  await openLogger(ref, view, { routineName: 'Quick Workout', exercises: '[]' });
  await expectWhole(view);
});

it('L2: from a tab it saves, closes the logger and opens that tab; no tab asks again, and the next Back in the workout does', async () => {
  const { ref, view } = await train();
  await press(view, 'Log food');
  expect(focusedTab(ref)).toBe('WorkoutTab');
  expect(questions()).toHaveLength(1);
  await answer('Save for later');
  expect(focusedTab(ref)).toBe('Log');
  expect(trainStack(ref)).toEqual(['WorkoutMain']);
  expect((await saved()).workoutNotes).toBe('Left shoulder tight');
  for (const [label, tab] of [['Home', 'Home'], ['Calendar', 'CalendarTab'], ['Profile and more', 'MoreTab'], ['Train', 'WorkoutTab'], ['Log food', 'Log']]) {
    await press(view, label);
    expect(focusedTab(ref)).toBe(tab);
  }
  expect(questions()).toHaveLength(1);
  await openLogger(ref, view);
  await expectWhole(view);
  await act(async () => { ref.goBack(); });
  expect(questions()).toHaveLength(2);
  await press(view, 'Leave workout');
  expect(questions()).toHaveLength(3);
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'ActiveWorkout']);
});

it('L3: a running rest ends with Save for later: no rest bar, buzz or alert from a page nobody sees', async () => {
  jest.useFakeTimers();
  const { ref, view } = await train();
  expect(view.getByTestId('rest-timer')).toBeTruthy();
  await act(async () => { fireEvent.press(view.getByLabelText('Log food')); });
  await answer('Save for later');
  await act(async () => { [...appListeners].forEach((l) => l('background')); await jest.advanceTimersByTimeAsync(0); });
  expect(mockSchedule).not.toHaveBeenCalled();
  await act(async () => { [...appListeners].forEach((l) => l('active')); await jest.advanceTimersByTimeAsync(120_000); });
  expect(mockHeavy).not.toHaveBeenCalled();
  await act(async () => { ref.navigate('WorkoutTab'); });
  expect(view.queryByTestId('rest-timer')).toBeNull();
});

it('L5: the clock stands still from the first Save for later until the client is back in the workout, whatever tab is used meanwhile', async () => {
  const { ref, view } = await train();
  await press(view, 'Log food');
  await answer('Save for later');
  hoursLater(5);
  await press(view, 'Home');
  expect(focusedTab(ref)).toBe('Home');
  hoursLater(6);
  await openLogger(ref, view);
  await expectWhole(view);
  expect(view.getByLabelText(/^Workout time 0:/)).toBeTruthy();
  await act(async () => { ref.goBack(); });
  await answer('Save for later');
  hoursLater(12);
  await openLogger(ref, view);
  await expectWhole(view);
  expect(view.getByLabelText(/^Workout time 0:/)).toBeTruthy();
});

const resumeFromHome = async (ref: Ref) => {
  const { routineName, exercisesJson, assignmentId } = await saved();
  // HomeScreen's Resume workout.
  await act(async () => ref.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, pop: true,
    params: { routineName, exercises: exercisesJson, assignmentId, resume: true } }));
};
it.each<[string, (ref: Ref, view: View) => Promise<void>]>([
  ['Home', async (ref) => resumeFromHome(ref)],
  ['the card on Train', async (_ref, view) => {
    await press(view, 'Train');
    await waitFor(() => expect(view.getByTestId('workout-resume-card')).toBeTruthy());
    await press(view, 'Resume workout: Monday upper');
  }],
  ['Start', async (ref, view) => openLogger(ref, view)],
])('L6: saved for later from a tab, the workout comes back once from %s: its name, sets, notes, and the rest over', async (_door, back) => {
  const { ref, view } = await train();
  await press(view, 'Log food');
  await answer('Save for later');
  await back(ref, view);
  await expectWhole(view);
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'ActiveWorkout']);
  expect(view.queryByTestId('rest-timer')).toBeNull();
  expect(questions()).toHaveLength(1);
  await finish(view);
  expect(sent()).toMatchObject({ name: 'Monday upper', assignment: 'asg-monday', exercises: ['Dumbbell Bench Press'] });
});

it.each<[string, (view: View) => Promise<void>, () => Promise<void>, string[]]>([
  ['sets done, Save for later: both close', async (view) => { await tap(view, 'set-done-0-0'); }, async () => answer('Save for later'), ['WorkoutMain']],
  ['a note, which asks nothing: both stay', async () => undefined, async () => undefined, ['WorkoutMain', 'ActiveWorkout', 'ExerciseDetail']],
])('L7: an exercise page open over the logger, a tab, then Resume ends with one logger (%s)', async (_name, work, leave, left) => {
  const { ref, view } = await started();
  await note(view, 'Left shoulder tight');
  await work(view);
  await press(view, 'How to do Dumbbell Bench Press');
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'ActiveWorkout', 'ExerciseDetail']);
  await press(view, 'Log food');
  await leave();
  expect(focusedTab(ref)).toBe('Log');
  expect(trainStack(ref)).toEqual(left);
  await writtenNow();
  await resumeFromHome(ref);
  await waitFor(() => expect(view.getAllByTestId('live-set-count')).toHaveLength(1));
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'ActiveWorkout']);
  expect(view.getByLabelText('Workout notes').props.value).toBe('Left shoulder tight');
});

it('L4: the question says what each answer does; one set, and every set done, read right', async () => {
  const { ref, view } = await train();
  await act(async () => { ref.goBack(); });
  const text = (n: string) => `${n} logged so far. Save for later to pick up where you left off, or finish now.`;
  expect(questions().at(-1)![1]).toBe(`${text('2 sets')} Finishing leaves out the sets you have not done.`);
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-2')); });
  await act(async () => { ref.goBack(); });
  expect(questions().at(-1)![1]).toBe(text('3 sets'));
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-2')); });
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-1')); });
  await act(async () => { ref.goBack(); });
  expect(questions().at(-1)![1]).toBe(`${text('1 set')} Finishing leaves out the sets you have not done.`);
  await answer('Finish and log');
  await waitFor(() => expect(mockQueue).toHaveBeenCalledTimes(1));
});

describe('one workout at a time: its exercises and the name, assignment and day they are saved under', () => {
  const MISSED = '2026-01-05';
  const WEDNESDAY = {
    routineName: 'Wednesday lower', assignmentId: 'asg-wednesday',
    exercises: JSON.stringify([{ exerciseId: 'seed:legs-001', exerciseName: 'Back Squat', sets: 2, reps: 5, restSec: 90, weightLbs: 135 }]),
  };
  const WORK: Array<[string, boolean, (view: View) => Promise<void>]> = [
    ['a set done', true, async (view) => tap(view, 'set-done-0-0')],
    ['only a note', false, async (view) => note(view, 'Left shoulder tight')],
    ['only a weight typed', false, async (view) => { await act(async () => { fireEvent.changeText(view.getByTestId('set-weight-0-0'), '45'); }); }],
    ['only an exercise added', false, async (view) => {
      await act(async () => { fireEvent.press(view.getByText('Add exercise')); });
      await act(async () => { fireEvent.press(view.getByText('Leg Press')); });
    }],
  ];
  /** Out of the logger, then Start on the workout: the assignment page (Calendar, You) or Train itself. */
  const throughTab = (tab: string) => async (ref: Ref, view: View, params: object, asks: boolean) => {
    await press(view, tab);
    if (asks) await answer('Save for later');
    await openLogger(ref, view, params);
  };
  const DOORS: Array<[string, (ref: Ref, view: View, params: object, asks: boolean) => Promise<void>, object?]> = [
    ['Calendar', throughTab('Calendar')],
    ['You', throughTab('Profile and more')],
    ['Train', throughTrain],
    ['the missed-day card on Train', throughTrain, { logDay: MISSED }],
    // A tapped notification opens another tab and asks nothing: the logger stays open behind it.
    ['a notification, then the workout\'s page', byNotification],
  ];
  async function byNotification(ref: Ref, view: View, params: object) {
    await act(async () => ref.navigate('Home'));
    await openLogger(ref, view, params);
  }
  async function throughTrain(ref: Ref, view: View, params: object, asks: boolean) {
    await press(view, 'Leave workout');
    if (asks) await answer('Save for later');
    expect(trainStack(ref)).toEqual(['WorkoutMain']);
    await act(async () => ref.navigate('ActiveWorkout', params));
    await waitFor(() => expect(view.getByTestId('live-set-count')).toBeTruthy());
  }
  const today = () => bucketDateLocal(new Date(Date.now())); // the phone's day: O2 sets its clock an hour on
  /** What is on the page, in the saved session, and sent by Finish: one and the same workout. */
  async function expectOne(ref: Ref, view: View, is: { name: string; assignment: string; json: string; exercises: string[]; day?: string }) {
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'ActiveWorkout']);
    await waitFor(() => expect(view.getByLabelText(`How to do ${is.exercises[0]}`)).toBeTruthy());
    await writtenNow();
    const session = await saved();
    expect({ name: session.routineName, assignment: session.assignmentId, json: session.exercisesJson, day: session.logDay,
      exercises: session.sessionExercises.map((e: { exerciseName: string }) => e.exerciseName) }).toEqual({ day: undefined, ...is });
    if (session.sessionExercises[0].sets[0].completed === false) await tap(view, 'set-done-0-0');
    await finish(view);
    expect(sent()).toEqual({ name: is.name, assignment: is.assignment, exercises: [is.exercises[0]], date: is.day ?? today() });
  }
  const MONDAY_IS = { name: 'Monday upper', assignment: 'asg-monday', json: COACH_DAY.exercises, exercises: ['Dumbbell Bench Press'] };

  it.each(DOORS.flatMap(([door, start, day]) => WORK.map(([what, asks, work]) => [what, door, start, day, asks, work] as const)))(
    'O1: %s, then another workout started from %s: the one in progress opens, as itself',
    async (what, _door, start, day, asks, work) => {
      const { ref, view } = await started();
      await work(view);
      await start(ref, view, { ...WEDNESDAY, ...day }, asks);
      const exercises = what === 'only an exercise added' ? ['Dumbbell Bench Press', 'Leg Press'] : MONDAY_IS.exercises;
      await expectOne(ref, view, { ...MONDAY_IS, exercises });
    },
  );

  it.each(DOORS.map(([door, start, day]) => [door, start, day] as const))('O2: untouched, then another workout started from %s: that one opens, with its own exercises, name and day, on a new clock', async (_door, start, day) => {
    const { ref, view } = await started();
    await writtenNow();
    const before = await saved();
    hoursLater(1);
    await start(ref, view, { ...WEDNESDAY, ...day }, false);
    await waitFor(() => expect(view.getByText('0 / 2 sets')).toBeTruthy());
    expect(view.getByLabelText(/^Workout time 0:0/)).toBeTruthy();
    await expectOne(ref, view, { name: 'Wednesday lower', assignment: 'asg-wednesday', json: WEDNESDAY.exercises, exercises: ['Back Squat'], ...(day ? { day: MISSED } : {}) });
    expect(mockQueue.mock.calls[0][0].assignment.input.idempotency_key).not.toBe(before.idempotencyKey);
  });

  // A coach who repeats a week: the same name and the same exercises, under another assignment.
  const NEXT_WEEK = { ...COACH_DAY, assignmentId: 'asg-monday-week-2' };
  it.each<[string, typeof throughTrain, object, boolean, { assignment?: string; day?: string }]>([
    ['untouched: next week\'s opens', byNotification, {}, false, { assignment: NEXT_WEEK.assignmentId }],
    ['untouched, next week\'s as a missed day: next week\'s opens, on that day', byNotification, { logDay: MISSED }, false, { assignment: NEXT_WEEK.assignmentId, day: MISSED }],
    ['a set done: this week\'s stays', byNotification, {}, true, {}],
    ['a set done, next week\'s as a missed day: this week\'s stays, on its own day', byNotification, { logDay: MISSED }, true, {}],
    ['a set done, saved for later, next week\'s as a missed day: the same', throughTrain, { logDay: MISSED }, true, {}],
  ])('O7: the same workout given again for next week, started over this week\'s (%s)', async (_name, start, day, done, is) => {
    const { ref, view } = await started();
    if (done) await tap(view, 'set-done-0-0');
    await start(ref, view, { ...NEXT_WEEK, ...day }, done);
    await expectOne(ref, view, { ...MONDAY_IS, ...is });
  });

  it('O6: untouched and reopened the next day, then another workout started: its clock and its start are now', async () => {
    await started();
    await writtenNow();
    const { startedAtMs } = await saved();
    await cleanup();
    hoursLater(20);
    const { ref, view } = await started(); // the hours in between are left out of the first one's clock
    await press(view, 'Calendar');
    await openLogger(ref, view, WEDNESDAY);
    await waitFor(() => expect(view.getByText('0 / 2 sets')).toBeTruthy());
    hoursLater(21);
    await act(async () => { [...appListeners].forEach((l) => l('active')); });
    expect(view.getByLabelText(/^Workout time 1:00:0/)).toBeTruthy();
    await tap(view, 'set-done-0-0');
    await finish(view);
    const { payload, assignment } = mockQueue.mock.calls[0][0];
    expect(payload.duration_minutes).toBe(60);
    expect(Math.round((Date.parse(assignment.input.started_at) - startedAtMs) / 3_600_000)).toBe(20);
  });

  it('O3: untouched but with the numbers of a set open: the next workout opens with every row closed, the same exercise too', async () => {
    const { ref, view } = await started();
    await tap(view, 'set-value-0-1');
    expect(view.getByTestId('set-weight-0-1')).toBeTruthy();
    await press(view, 'Calendar');
    await openLogger(ref, view, { ...COACH_DAY, routineName: 'Friday upper', assignmentId: 'asg-friday' });
    await waitFor(() => expect(view.getByTestId('set-value-0-1')).toBeTruthy());
    expect(view.queryByTestId('set-weight-0-1')).toBeNull();
  });

  it('O4: the same workout started again goes on as it is; untouched, it takes the exercises the coach has changed since', async () => {
    const changed = { ...COACH_DAY, exercises: COACH_DAY.exercises.replace('"sets":3', '"sets":4') };
    const { ref, view } = await started();
    await writtenNow();
    const began = (await saved()).startedAtMs;
    await press(view, 'Calendar');
    await openLogger(ref, view);
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
    await writtenNow();
    expect((await saved()).startedAtMs).toBe(began);
    await press(view, 'Calendar');
    await openLogger(ref, view, changed);
    await waitFor(() => expect(view.getByText('0 / 4 sets')).toBeTruthy());
    await note(view, 'Left shoulder tight');
    await press(view, 'Calendar');
    await openLogger(ref, view); // the first list again: this workout has its own by now
    expect(view.getByText('0 / 4 sets')).toBeTruthy();
    await expectOne(ref, view, { ...MONDAY_IS, json: changed.exercises });
  });

  it('O5: the workout in progress, started for a missed day, takes that day; another workout\'s day never moves it', async () => {
    const { ref, view } = await started();
    await note(view, 'Left shoulder tight');
    await press(view, 'Calendar');
    await openLogger(ref, view, { ...COACH_DAY, logDay: MISSED });
    await openLogger(ref, view, { ...WEDNESDAY, logDay: '2026-01-07' });
    await expectOne(ref, view, { ...MONDAY_IS, day: MISSED });
  });
});

// BACK-TO-ORIGIN-M: the workout's own page stands in Train's stack under the logger when it was opened from Train.
const fromItsPage = async () => {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  await act(async () => ref.navigate('WorkoutTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'asg-monday' }, initial: false }));
  await openLogger(ref, view);
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
  await act(async () => { fireEvent.press(view.getByTestId('set-done-0-0')); });
  return { ref, view };
};
type Answer = { onSuccess: (d: unknown) => void; onError: (e: unknown) => void };
it.each<[string, () => void]>([
  ['the server has it', () => mockMutate.mockImplementation((_body, answers: Answer) => answers.onSuccess({ id: 'srv-1' }))],
  ['the server has it and names no id', () => mockMutate.mockImplementation((_body, answers: Answer) => answers.onSuccess({}))],
  ['the server had it already', () => mockQueue.mockResolvedValue({ id: 'queued', alreadySynced: true })],
  ['there is no signal and it is saved on this phone alone', () => mockMutate.mockImplementation((_body, answers: Answer) => answers.onError(new Error('Network Error')))],
])("L6: Finish, when %s, leads to Train's first page and not to the page of the finished workout", async (_name, server) => {
  server();
  const { ref, view } = await fromItsPage();
  await finish(view);
  await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
  expect(focusedTab(ref)).toBe('WorkoutTab');
});

it('L7: Save for later leads back to the page the workout was started from', async () => {
  const { ref, view } = await fromItsPage();
  await press(view, 'Leave workout');
  await answer('Save for later');
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']);
});

// BACK-TO-ORIGIN-M-2. Android's Back is the navigator's own goBack.
const LEAVE_BY: [string, (ref: Ref, view: View) => Promise<void>, string][] = [
  ['the Leave arrow', (_ref, view) => press(view, 'Leave workout'), 'WorkoutTab'],
  ["Android's Back", (ref) => act(async () => ref.goBack()), 'WorkoutTab'],
  ['another tab', (_ref, view) => press(view, 'Calendar'), 'CalendarTab'],
];
const REFUSED = { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: 'weight must not be greater than 2000', next_step: 'Check the sets, then send it again.' } } };
it.each(LEAVE_BY)("L8: the server refused the finished workout, which is kept with its card on Train: Leave by %s leads to Train's first page, not to a Start of that workout", async (_way, leave, tab) => {
  mockMutate.mockImplementation((_body, answers: Answer) => answers.onError(REFUSED));
  const { ref, view } = await fromItsPage();
  await finish(view);
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
  await leave(ref, view);
  await answer('Leave');
  await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
  await waitFor(() => expect(focusedTab(ref)).toBe(tab));
});

describe("L9: the logger over a workout's page, taken over untouched by another workout started from another tab", () => {
  const TUESDAY = { routineName: 'Tuesday lower', assignmentId: 'asg-tuesday',
    exercises: JSON.stringify([{ exerciseId: 'seed:legs-004', exerciseName: 'Leg Press', sets: 2, reps: 8, restSec: 90, weightLbs: 200 }]) };
  const over = async (params: object) => {
    const ref = createNavigationContainerRef<ParamListBase>();
    const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
    await act(async () => ref.navigate('WorkoutTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'asg-monday' }, initial: false }));
    await openLogger(ref, view);
    await press(view, 'Home');
    await openLogger(ref, view, params);
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
    return { ref, view };
  };
  const back = LEAVE_BY.slice(0, 2);

  it.each(back)("untouched: %s leads to Train's first page, not to the page of the first workout", async (_way, leave) => {
    const { ref, view } = await over(TUESDAY);
    await leave(ref, view);
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
    expect(await saved()).toBeNull();
  });

  it.each(back)('with a note: the same by %s, and the note is kept', async (_way, leave) => {
    const { ref, view } = await over(TUESDAY);
    await note(view, 'Left knee');
    await leave(ref, view);
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
    expect((await saved()).workoutNotes).toBe('Left knee');
  });

  it.each(back)('with a set done: Save for later by %s does the same, asks once, and the workout is kept', async (_way, leave) => {
    const { ref, view } = await over(TUESDAY);
    await tap(view, 'set-done-0-0');
    await leave(ref, view);
    await answer('Save for later');
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
    expect(questions()).toHaveLength(1);
    expect((await saved()).assignmentId).toBe('asg-tuesday');
  });

  it.each(back)("a routine of the client's own started there: the same by %s", async (_way, leave) => {
    const { ref, view } = await over({ routineName: 'My legs', exercises: TUESDAY.exercises });
    await leave(ref, view);
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
  });

  it.each(back)('started from another tab over a page left open in Train, with no logger there yet: the same by %s', async (_way, leave) => {
    const ref = createNavigationContainerRef<ParamListBase>();
    const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
    await act(async () => ref.navigate('WorkoutTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'asg-monday' }, initial: false }));
    await press(view, 'Home');
    await openLogger(ref, view, TUESDAY);
    await leave(ref, view);
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain']));
  });

  it.each(back)('Start on that page, answered with the unfinished workout of before: %s leads back to that page, where the client was', async (_way, leave) => {
    const { ref, view } = await started(TUESDAY);
    await tap(view, 'set-done-0-0');
    await press(view, 'Leave workout');
    await answer('Save for later');
    await act(async () => ref.navigate('WorkoutTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'asg-monday' }, initial: false }));
    await openLogger(ref, view);
    await waitFor(() => expect(view.getByText('1 / 2 sets')).toBeTruthy());
    await leave(ref, view);
    await answer('Save for later');
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']));
  });

  it.each(back)('the same workout opened again: %s leads to its own page', async (_way, leave) => {
    const { ref, view } = await over(COACH_DAY);
    await leave(ref, view);
    await waitFor(() => expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']));
  });
});
