/**
 * LOGGER-WEEK-ONE-M: "Save for later" on the leave question. The real ClientNavigator (real tabs and native stacks), the
 * real live workout and the real saved session; other pages are shallow (trainRootReturn.test.tsx's harness). A mocked
 * navigator cannot show a second question, because its goBack never fires beforeRemove.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer, type NavigationState, type ParamListBase } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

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
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn() } }));
jest.mock('../../services/api', () => ({
  __esModule: true, default: { get: () => Promise.reject(new Error('offline')) }, workoutApi: { getAll: async () => ({ data: [] }) },
}));
const mockQueue = jest.fn();
jest.mock('../../offline', () => ({
  queueWorkout: (...a: unknown[]) => mockQueue(...a), settleQueuedWorkout: jest.fn(async () => undefined),
  releaseQueuedWorkout: jest.fn(async () => undefined), triggerSync: jest.fn(async () => undefined),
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
  if (modulePath.endsWith('/ActiveWorkoutScreen')) continue;
  jest.doMock(`../${modulePath}`, () => ({
    __esModule: true, default: function LeafScreen() { return <Text>{modulePath}</Text>; },
  }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));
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
  await act(async () => ref.navigate('WorkoutTab', { screen: 'ActiveWorkout', initial: false, params }));
  await waitFor(() => expect(view.getByTestId('live-set-count')).toBeTruthy());
}
async function train() {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(<NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>);
  await openLogger(ref, view);
  await act(async () => { fireEvent.changeText(view.getByLabelText('Workout notes'), 'Left shoulder tight'); });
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
  await AsyncStorage.clear();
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

it('L2: from a tab it saves and opens that tab; the logger is as it was on the way back, and the next Back asks', async () => {
  const { ref, view } = await train();
  await act(async () => { fireEvent.press(view.getByLabelText('Log food')); });
  expect(focusedTab(ref)).toBe('WorkoutTab');
  expect(questions()).toHaveLength(1);
  await answer('Save for later');
  expect(focusedTab(ref)).toBe('Log');
  expect(questions()).toHaveLength(1);
  expect((await saved()).workoutNotes).toBe('Left shoulder tight');
  await act(async () => { ref.navigate('WorkoutTab'); });
  expect(trainStack(ref)).toEqual(['WorkoutMain', 'ActiveWorkout']);
  await expectWhole(view);
  await act(async () => { ref.goBack(); });
  expect(questions()).toHaveLength(2);
  await act(async () => { fireEvent.press(view.getByLabelText('Leave workout')); });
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

it('L5: the clock stands still while the workout is saved for later, closed or behind another tab', async () => {
  const { ref, view } = await train();
  const now = Date.now;
  const hours = (n: number) => jest.spyOn(Date, 'now').mockImplementation(() => now() + n * 3_600_000);
  await act(async () => { fireEvent.press(view.getByLabelText('Log food')); });
  await answer('Save for later');
  hours(5);
  await act(async () => { ref.navigate('WorkoutTab'); });
  expect(view.getByLabelText(/^Workout time 0:/)).toBeTruthy();
  await act(async () => { ref.goBack(); });
  await answer('Save for later');
  hours(10);
  await openLogger(ref, view);
  await expectWhole(view);
  expect(view.getByLabelText(/^Workout time 0:/)).toBeTruthy();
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
