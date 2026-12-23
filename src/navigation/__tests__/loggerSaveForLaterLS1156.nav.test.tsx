/**
 * LS-1156 round 1 (LS lens): "Save for later" from a tab leaves the logger open behind that tab, with its done sets.
 * Red at 0f21f77a. The harness is loggerSaveForLater.nav.test.tsx's: the real ClientNavigator, the real live workout and
 * the real saved session.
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

const TUESDAY = {
  routineName: 'Tuesday lower', assignmentId: 'asg-tuesday',
  exercises: JSON.stringify([
    { exerciseId: 'seed:legs-001', exerciseName: 'Back Squat', sets: 3, reps: 5, restSec: 90, weightLbs: 135 },
  ]),
};
/** The logger with two done sets, left through a tab with "Save for later". */
async function savedThrough(tab: string) {
  const opened = await train();
  await act(async () => { fireEvent.press(opened.view.getByLabelText(tab)); });
  await answer('Save for later');
  expect(questions()).toHaveLength(1);
  return opened;
}

it('LS-B1: after Save for later opened Food, a press on Home opens Home and asks nothing', async () => {
  const { ref, view } = await savedThrough('Log food');
  expect(focusedTab(ref)).toBe('Log');
  await act(async () => { fireEvent.press(view.getByLabelText('Home')); });
  expect(questions()).toHaveLength(1);
  expect(focusedTab(ref)).toBe('Home');
});

it('LS-B1: tabs used five hours after Save for later do not start the workout clock again', async () => {
  const { ref, view } = await savedThrough('Log food');
  const now = Date.now;
  jest.spyOn(Date, 'now').mockImplementation(() => now() + 5 * 3_600_000);
  await act(async () => { fireEvent.press(view.getByLabelText('Home')); });
  if (questions().length > 1) await answer('Save for later');
  await openLogger(ref, view); // still open behind its tab, or opened again
  expect(view.getByLabelText(/^Workout time 0:/)).toBeTruthy();
});

it('LS-B2: Monday saved for later through Calendar, then Start on Tuesday: Monday\'s sets are not sent as Tuesday\'s', async () => {
  const { ref, view } = await savedThrough('Calendar');
  await openLogger(ref, view, TUESDAY); // as WorkoutAssignmentDetailScreen's Start workout does
  const done = view.queryByText('2 / 3 sets');
  if (!done) return; // Tuesday opened with its own sets: nothing of Monday's to send
  await act(async () => { fireEvent.press(view.getByTestId('finish-workout')); });
  const ask = (Alert.alert as jest.Mock).mock.calls.find((c) => c[0] === 'Finish workout?');
  await act(async () => { await ask[2].find((b: Button) => b.text === 'Finish').onPress(); });
  const { assignment, payload } = mockQueue.mock.calls[0][0];
  expect(payload.exercises[0]).toMatchObject({ exercise_name: 'Dumbbell Bench Press', weight_per_set: [40, 42.5] });
  expect([payload.workout_name, assignment.assignmentId]).toEqual(['Monday upper', 'asg-monday']);
});
