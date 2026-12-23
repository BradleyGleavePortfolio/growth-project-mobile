/**
 * LO-1156 round 1, B1 and B2. "Save for later" from a tab press opens the tab and leaves the logger mounted behind it.
 * B1: its tab guard goes on asking "Log this workout?" at every later tab press, from pages with no workout in front.
 * B2: starting another workout then hands the new workout's name and assignment to the old one's sets.
 * The tests hold whether the fix closes the logger or keeps it open and quiet.
 * Harness: loggerSaveForLater.nav.test.tsx (real ClientNavigator, real live workout, real saved session).
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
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

const press = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });

const WEDNESDAY = {
  routineName: 'Wednesday lower', assignmentId: 'asg-wednesday',
  exercises: JSON.stringify([
    { exerciseId: 'seed:legs-004', exerciseName: 'Leg Press', sets: 2, reps: 8, restSec: 90, weightLbs: 200 },
  ]),
};

it('B1a: after Save for later the client moves between the other tabs without being asked again', async () => {
  const { ref, view } = await train();
  await press(view, 'Log food');
  await answer('Save for later');
  expect(focusedTab(ref)).toBe('Log');
  expect(questions()).toHaveLength(1);
  await press(view, 'Home'); // the food page is in front; the workout is saved and nothing on it changed
  expect(questions()).toHaveLength(1);
  expect(focusedTab(ref)).toBe('Home');
});

it('B1b: the workout clock stands still from the first Save for later until the client is back in the workout', async () => {
  const { ref, view } = await train();
  const now = Date.now;
  const hours = (n: number) => jest.spyOn(Date, 'now').mockImplementation(() => now() + n * 3_600_000);
  await press(view, 'Log food');
  await answer('Save for later');
  hours(5);
  await press(view, 'Home');
  if (questions().length > 1) await answer('Save for later'); // the only answer that opens the tab
  expect(focusedTab(ref)).toBe('Home');
  hours(6);
  await openLogger(ref, view); // the way back Home's Resume workout takes
  expect(view.getByText('2 / 3 sets')).toBeTruthy();
  expect(view.getByLabelText(/^Workout time /).props.accessibilityLabel).toMatch(/^Workout time 0:/);
});

it('B2: sets saved for later stay with their own workout when another workout is opened from Calendar or You', async () => {
  const { ref, view } = await train();
  await press(view, 'Profile and more');
  await answer('Save for later');
  // WorkoutAssignmentDetailScreen, Start workout
  await openLogger(ref, view, WEDNESDAY);
  await act(async () => { for (const listener of [...appListeners]) listener('background'); }); // writes what is pending
  await waitFor(async () => expect(await saved()).toBeTruthy());
  const session = await saved();
  const done = session.sessionExercises.filter((e: { sets: { completed: boolean }[] }) => e.sets.some((s) => s.completed));
  expect(done.map((e: { exerciseName: string }) => e.exerciseName)).toEqual(['Dumbbell Bench Press']);
  expect([session.routineName, session.assignmentId]).toEqual(['Monday upper', 'asg-monday']);
});
