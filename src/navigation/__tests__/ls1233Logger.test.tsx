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

const resumeFromHome = async (ref: Ref) => {
  const { routineName, exercisesJson, assignmentId } = await saved();
  // HomeScreen's Resume workout.
  await act(async () => ref.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, pop: true,
    params: { routineName, exercises: exercisesJson, assignmentId, resume: true } }));
};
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
const REFUSED = { response: { status: 400, data: { code: 'WORKOUT_INVALID', message: 'weight must not be greater than 2000', next_step: 'Check the sets, then send it again.' } } };
const refuse = () => mockMutate.mockImplementation((_body, answers: Answer) => answers.onError(REFUSED));
const TUESDAY = { routineName: 'Tuesday lower', assignmentId: 'asg-tuesday',
  exercises: JSON.stringify([{ exerciseId: 'seed:legs-004', exerciseName: 'Leg Press', sets: 2, reps: 8, restSec: 90, weightLbs: 200 }]) };
const OWN = { routineName: 'My legs', exercises: TUESDAY.exercises };
/** Train holds these pages, the client goes Home, and Start there opens the logger over them. */
const over = async (pages: [string, object?][], params: object = TUESDAY) => {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  for (const [screen, p] of pages) await act(async () => ref.navigate('WorkoutTab', { screen, params: p, initial: false }));
  await press(view, 'Home');
  await openLogger(ref, view, params);
  return { ref, view };
};
const MONDAY_PAGE: [string, object] = ['WorkoutAssignmentDetail', { assignmentId: 'asg-monday' }];
const twice = (view: View, label: string) => act(async () => { const b = view.getByLabelText(label); fireEvent.press(b); fireEvent.press(b); });
const rest = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

describe('LS: two fast taps on the Leave arrow of an untouched logger', () => {
  it('A1 started from Home, nothing else in Train: the client stays in Train', async () => {
    const { ref, view } = await over([]);
    await twice(view, 'Leave workout'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain']]);
  });
  it('A2 over its own page: that page stays', async () => {
    const { ref, view } = await over([MONDAY_PAGE], COACH_DAY);
    await twice(view, 'Leave workout'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain', 'WorkoutAssignmentDetail']]);
  });
  it("A3 over another workout's page: Train's first page, in Train", async () => {
    const { ref, view } = await over([MONDAY_PAGE]);
    await twice(view, 'Leave workout'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain']]);
  });
  it('A4 with a note (kept), over its own page', async () => {
    const { ref, view } = await over([MONDAY_PAGE], COACH_DAY);
    await note(view, 'Left knee');
    await twice(view, 'Leave workout'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain', 'WorkoutAssignmentDetail']]);
    expect((await saved()).workoutNotes).toBe('Left knee');
  });
});

describe('LS: refused, then Leave', () => {
  const refused = async (pages: [string, object?][], params: object) => {
    refuse();
    const at = await over(pages, params);
    await tap(at.view, 'set-done-0-0');
    await finish(at.view);
    return at;
  };
  it.each<[string, [string, object?][], object]>([
    ['a workout of the coach, nothing under it', [], TUESDAY],
    ["over another workout's page", [MONDAY_PAGE], TUESDAY],
    ['over the chat left open in Train', [['Messages']], TUESDAY],
    ["a routine of the client's own over a workout's page", [MONDAY_PAGE], OWN],
    ["over the chat over a workout's page", [MONDAY_PAGE, ['Messages']], TUESDAY],
  ])('B1 %s: by the arrow, by Android, by a tab, by a second tap on Train', async (_n, pages, params) => {
    for (const way of ['arrow', 'android', 'tab', 'train'] as const) {
      const { ref, view } = await refused(pages, params);
      (Alert.alert as jest.Mock).mockClear();
      if (way === 'arrow') await press(view, 'Leave workout');
      if (way === 'android') await act(async () => ref.goBack());
      if (way === 'tab') await press(view, 'Log food');
      if (way === 'train') { await press(view, 'Train'); await rest(); }
      expect([way, questions().length]).toEqual([way, 1]);
      await answer('Leave'); await rest();
      expect([way, focusedTab(ref), trainStack(ref)]).toEqual([way, way === 'tab' ? 'Log' : 'WorkoutTab', ['WorkoutMain']]);
      expect(questions()).toHaveLength(1);
      expect(await saved()).toBeNull();
      await cleanup();
      await AsyncStorage.clear();
    }
  });
  it('B2 the answer comes while the client is in another tab: the logger waits in Train, and its Leave ends on the first page', async () => {
    let refuseNow: () => void = () => undefined;
    mockMutate.mockImplementation((_b, answers: Answer) => { refuseNow = () => answers.onError(REFUSED); });
    const { ref, view } = await over([MONDAY_PAGE], COACH_DAY);
    await tap(view, 'set-done-0-0');
    await finish(view);
    await press(view, 'Home');
    expect(focusedTab(ref)).toBe('Home');
    await act(async () => refuseNow());
    expect(focusedTab(ref)).toBe('Home');
    await press(view, 'Train');
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
    await press(view, 'Leave workout');
    await answer('Leave'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain']]);
    expect(mockMutate).toHaveBeenCalledTimes(1);
  });
  it('B3 Keep training, then Finish accepted: one more send, Train first page, no question', async () => {
    const { ref, view } = await refused([MONDAY_PAGE], COACH_DAY);
    await press(view, 'Leave workout');
    expect(questions().at(-1)![2].map((b) => b.text)).toContain('Keep training');
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout']);
    mockMutate.mockImplementation((_b, answers: Answer) => answers.onSuccess({ id: 'srv' }));
    await finish(view); await rest();
    expect(trainStack(ref)).toEqual(['WorkoutMain']);
    expect(mockMutate).toHaveBeenCalledTimes(2);
    expect(new Set(mockQueue.mock.calls.map(([q]) => q.clientKey)).size).toBe(1);
  });
});

describe('LS: where a logger leads that Start opened elsewhere', () => {
  it('C1 the workout left untouched by a tab press, taken over by the one of the page under it: back to that page', async () => {
    const { ref, view } = await over([MONDAY_PAGE]);
    await press(view, 'Home');
    await openLogger(ref, view, COACH_DAY);
    await press(view, 'Leave workout'); await rest();
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']);
  });
  it('C2 a workout with work in it stays when another is started over it, and Leave leads to its own page', async () => {
    const { ref, view } = await over([MONDAY_PAGE], COACH_DAY);
    await note(view, 'Left knee');
    await press(view, 'Home');
    await openLogger(ref, view, TUESDAY);
    expect(view.getByText('0 / 3 sets')).toBeTruthy();
    await press(view, 'Leave workout'); await rest();
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail']);
    expect((await saved())).toMatchObject({ assignmentId: 'asg-monday', workoutNotes: 'Left knee' });
  });
  it('C3 Resume from Home over the page of another workout: Save for later, Train first page, then Resume again whole', async () => {
    const { ref, view } = await started(TUESDAY);
    await tap(view, 'set-done-0-0');
    await press(view, 'Leave workout'); await answer('Save for later');
    await act(async () => ref.navigate('WorkoutTab', { screen: MONDAY_PAGE[0], params: MONDAY_PAGE[1], initial: false }));
    await press(view, 'Home');
    await resumeFromHome(ref);
    await waitFor(() => expect(view.getByText('1 / 2 sets')).toBeTruthy());
    await press(view, 'Leave workout'); await answer('Save for later'); await rest();
    expect(trainStack(ref)).toEqual(['WorkoutMain']);
    await resumeFromHome(ref);
    await waitFor(() => expect(view.getByText('1 / 2 sets')).toBeTruthy());
    expect(mockQueue).not.toHaveBeenCalled();
  });
  it("C4 an exercise page over the logger over another workout's page, a tab, Save for later: all close, the tab opens, nothing is sent", async () => {
    const { ref, view } = await over([MONDAY_PAGE]);
    await tap(view, 'set-done-0-0');
    await press(view, 'How to do Leg Press');
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'WorkoutAssignmentDetail', 'ActiveWorkout', 'ExerciseDetail']);
    await press(view, 'Calendar');
    await answer('Save for later'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['CalendarTab', ['WorkoutMain']]);
    expect((await saved()).assignmentId).toBe('asg-tuesday');
    expect(mockQueue).not.toHaveBeenCalled();
  });
  it('C5 over the chat left open in Train (Start from Home): Leave', async () => {
    const { ref, view } = await over([['Messages']]);
    await press(view, 'Leave workout'); await rest();
    expect(trainStack(ref)).toEqual(['WorkoutMain', 'Messages']); // as on main: the page that was open there
  });
  it('C6 a second tap on Train in an untouched logger, and in one with a set done', async () => {
    const { ref, view } = await over([MONDAY_PAGE], COACH_DAY);
    await press(view, 'Train'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain']]);
    await openLogger(ref, view, COACH_DAY);
    await tap(view, 'set-done-0-0');
    await press(view, 'Train'); await rest();
    await answer('Save for later'); await rest();
    expect([focusedTab(ref), trainStack(ref)]).toEqual(['WorkoutTab', ['WorkoutMain']]);
    expect((await saved()).assignmentId).toBe('asg-monday');
  });
});
