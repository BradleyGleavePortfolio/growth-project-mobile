/**
 * LINE-MENU-M: Android's Back behind the dots, with a real navigator: it closes the page in front, one at a time, and only with none
 * left it asks about the workout. The real workout screen and its storage on a real stack; the other two pages are stubs.
 */
import React from 'react';
import { Alert, BackHandler, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import ActiveWorkoutScreen from '../../screens/client/ActiveWorkoutScreen';
import { loadActiveWorkoutSession } from '../../storage/activeWorkoutSession';

const mockUser = { id: 'line-menu-client', role: 'client', coach_id: 'coach', profile: {} };
jest.mock('../../screens/client/active-workout/line/lineSwitch', () => ({ LINE_PAGES: true }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: { romanChat: false } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../hooks/useApi', () => ({ useCreateWorkout: () => ({ mutate: jest.fn() }) }));
jest.mock('../../db/workoutDb', () => ({ getAllExercises: async () => [] }));
jest.mock('../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(), listMyAssignments: async () => [] } }));
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: () => Promise.reject(new Error('offline')) }, workoutApi: { getAll: async () => ({ data: [] }) } }));
jest.mock('../../offline', () => ({
  queueWorkout: jest.fn(), settleQueuedWorkout: jest.fn(), releaseQueuedWorkout: jest.fn(), triggerSync: jest.fn(), workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn(async () => undefined) }));

const Stack = createNativeStackNavigator();
const navigation = createNavigationContainerRef<ParamListBase>();
const Train = () => <Text>Train</Text>;
const HowTo = () => <Text>The exercise</Text>;
const exercises = JSON.stringify(['Leg Press', 'Calf Raise'].map((exerciseName, i) => ({ exerciseId: `own-${i}`, exerciseName, sets: 1, reps: 10, restSec: 0, weightLbs: 50, planOrder: i + 1 })));
let clock = 1_800_000_000_000;
let backs: Array<() => boolean | null | undefined> = [];
const tap = (testID: string) => act(async () => { clock += 1000; fireEvent.press(screen.getByTestId(testID)); });
/** The phone's own Back: the page that asked last is asked first; when none takes it, the navigator goes back. */
const back = () => act(async () => { if (![...backs].reverse().some((one) => one())) navigation.goBack(); });
const page = () => ['now', 'menu', 'list', 'sets', 'notes'].filter((name) => screen.queryByTestId(`line-${name}`)).join();
let qc: QueryClient;

beforeEach(async () => {
  await AsyncStorage.clear();
  backs = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, one: () => boolean) => {
    backs.push(one);
    return { remove: () => { backs = backs.filter((other) => other !== one); } };
  }) as never);
  await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={navigation}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="WorkoutMain" component={Train} />
          <Stack.Screen name="ActiveWorkout" component={ActiveWorkoutScreen} />
          <Stack.Screen name="ExerciseDetail" component={HowTo} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await act(async () => { navigation.navigate('ActiveWorkout', { routineName: 'Session A', assignmentId: 'asg', exercises }); });
  await waitFor(() => expect(page()).toBe('now'));
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); });

it('closes one page at a time, and with none left it asks about the workout', async () => {
  await tap('line-button'); // Leg Press is done
  await tap('line-dots');
  await tap('line-notes-row');
  await fireEvent.changeText(screen.getByTestId('line-note-field'), 'Slept badly');
  await back();
  expect(page()).toBe('now');
  await tap('line-dots');
  await back();
  expect(page()).toBe('now');
  await tap('line-dots');
  await tap('line-all');
  await tap('line-order');
  expect(screen.getByTestId('line-up-1')).toBeTruthy();
  await back();
  expect([page(), screen.queryByTestId('line-up-1')]).toEqual(['list', null]);
  await tap('line-entry-0');
  expect(page()).toBe('sets');
  await back();
  expect(page()).toBe('list');
  await tap('line-entry-0');
  await tap('line-set-0-0');
  expect(screen.getByText('Leg Press')).toBeTruthy();
  await back(); // from the set that was opened to the one that is next
  expect([page(), !!screen.getByText('Calf Raise')]).toEqual(['now', true]);
  expect(Alert.alert).not.toHaveBeenCalled();
  await back();
  expect((Alert.alert as jest.Mock).mock.calls.at(-1)[0]).toBe('Log this workout?');
  expect(navigation.getCurrentRoute()?.name).toBe('ActiveWorkout');
});

it('from "How to do it" of a set that was opened again it leads back to that set, not past it', async () => {
  await tap('line-button'); // Leg Press is done
  await tap('line-dots');
  await tap('line-all');
  await tap('line-entry-0');
  await tap('line-set-0-0');
  await tap('line-dots');
  await tap('line-how');
  expect(navigation.getCurrentRoute()?.name).toBe('ExerciseDetail');
  await back();
  expect([navigation.getCurrentRoute()?.name, page()]).toEqual(['ActiveWorkout', 'now']);
  expect(screen.getByText('Leg Press')).toBeTruthy();
});

it('from "How to do it" it leads back to the set, and the workout is as it was', async () => {
  await tap('line-dots');
  await tap('line-skip');
  await tap('line-dots');
  await tap('line-how');
  expect(navigation.getCurrentRoute()?.name).toBe('ExerciseDetail');
  await back();
  expect([navigation.getCurrentRoute()?.name, page()]).toEqual(['ActiveWorkout', 'now']);
  expect(screen.getByText('Calf Raise')).toBeTruthy();
  await back(); // nothing done: it closes without a question, and the skipped one is kept
  expect([navigation.getCurrentRoute()?.name, (Alert.alert as jest.Mock).mock.calls]).toEqual(['WorkoutMain', []]);
  const session = (await loadActiveWorkoutSession(mockUser.id))?.session;
  expect(session?.sessionExercises.map((e) => !!e.skipped)).toEqual([true, false]);
});
